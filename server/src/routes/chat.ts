import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, type AuthedRequest } from '../lib/auth.js';
import {
  deleteChatSession,
  getChatSession,
  listChatSessions,
  runGenieAgent,
  saveChatSession,
  type ChatMessageRecord,
} from '../services/agent.js';

export const chatRouter = Router();
chatRouter.use(requireAuth);

chatRouter.get('/sessions', async (req: AuthedRequest, res, next) => {
  try {
    const sessions = await listChatSessions(req.user!.id);
    res.json({ sessions });
  } catch (err) {
    next(err);
  }
});

chatRouter.get('/sessions/:id', async (req: AuthedRequest, res, next) => {
  try {
    const session = await getChatSession(req.user!.id, String(req.params.id));
    if (!session) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Chat session not found.' });
      return;
    }
    res.json(session);
  } catch (err) {
    next(err);
  }
});

chatRouter.delete('/sessions/:id', async (req: AuthedRequest, res, next) => {
  try {
    await deleteChatSession(req.user!.id, String(req.params.id));
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

const chatBodySchema = z.object({
  message: z.string().min(1).max(2000),
  session_id: z.string().optional().nullable(),
});

/** SSE streaming chat endpoint powered by Genie + in-process MCP tools (M4 + G1). */
chatRouter.post('/', async (req: AuthedRequest, res, next) => {
  try {
    const parsed = chatBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'VALIDATION_ERROR', message: 'A non-empty message is required.' });
      return;
    }

    const user = req.user!;
    const existing = parsed.data.session_id
      ? await getChatSession(user.id, parsed.data.session_id)
      : null;
    const history: ChatMessageRecord[] = existing?.messages || [];

    const userMsgRecord: ChatMessageRecord = {
      id: `msg_${crypto.randomBytes(5).toString('hex')}`,
      role: 'user',
      content: parsed.data.message.trim(),
      createdAt: new Date().toISOString(),
    };

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeEvent = (event: string, data: Record<string, unknown>) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const result = await runGenieAgent(user, history, parsed.data.message.trim(), (evt) => {
      writeEvent(evt.type, evt.data);
    });

    const assistantRecord: ChatMessageRecord = {
      id: `msg_${crypto.randomBytes(5).toString('hex')}`,
      role: 'assistant',
      content: result.reply,
      toolCalls: result.toolCalls,
      preview: result.preview,
      order: result.order,
      createdAt: new Date().toISOString(),
    };

    const updatedHistory = [...history, userMsgRecord, assistantRecord];
    const savedSessionId = await saveChatSession(
      user.id,
      existing?.id || null,
      existing?.title || parsed.data.message.trim(),
      updatedHistory
    );

    writeEvent('done', {
      session_id: savedSessionId,
      message: assistantRecord,
      metrics: {
        mode: result.mode,
        provider: result.provider,
        model: result.model,
        tool_call_count: result.toolCalls.length,
        latency_ms: result.latencyMs,
        input_tokens: result.inputTokens,
        output_tokens: result.outputTokens,
        estimated_cost_usd: result.estimatedCostUsd,
      },
    });
    res.end();
  } catch (err) {
    if (!res.headersSent) {
      next(err);
      return;
    }
    res.write(
      `event: error\ndata: ${JSON.stringify({
        message: err instanceof Error ? err.message : 'Agent error',
      })}\n\n`
    );
    res.end();
  }
});
