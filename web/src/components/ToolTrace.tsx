import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import type { ToolTraceItem } from '../types';

export function ToolTrace({ calls }: { calls: ToolTraceItem[] }) {
  const [expandedAll, setExpandedAll] = useState(false);
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});

  if (!calls || calls.length === 0) return null;

  const toggle = (id: string) =>
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));

  return (
    <div className="mb-2.5 rounded-xl border border-slate-200/80 bg-slate-50/80 p-2">
      <button
        type="button"
        onClick={() => setExpandedAll((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-1 py-0.5 text-left text-[11px] font-semibold text-slate-600 hover:text-slate-900"
      >
        <span className="flex items-center gap-1.5">
          <Wrench className="h-3.5 w-3.5 text-brand-600" />
          <span>
            {calls.length} MCP tool call{calls.length > 1 ? 's' : ''}
          </span>
          {calls.some((c) => c.isError) && (
            <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
              guardrail triggered
            </span>
          )}
        </span>
        {expandedAll ? (
          <ChevronDown className="h-3.5 w-3.5" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5" />
        )}
      </button>

      {expandedAll && (
        <div className="mt-2 space-y-1.5">
          {calls.map((tc) => {
            const isOpen = Boolean(openIds[tc.id]);
            const resultText = JSON.stringify(tc.result || {}, null, 2);
            const sanitized = resultText.includes('"sanitized": true');
            return (
              <div
                key={tc.id}
                className="overflow-hidden rounded-lg border border-slate-200 bg-white text-xs"
              >
                <button
                  type="button"
                  onClick={() => toggle(tc.id)}
                  className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 hover:bg-slate-50"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    {tc.running ? (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-brand-500" />
                    ) : tc.isError ? (
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-leaf-500" />
                    )}
                    <code className="truncate font-mono text-[11px] font-medium text-slate-800">
                      {tc.name}
                    </code>
                    {sanitized && (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                        <ShieldCheck className="h-2.5 w-2.5" />
                        injection stripped
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 text-[10px] text-slate-400">
                    {!tc.running && `${tc.durationMs}ms`}
                    {isOpen ? (
                      <ChevronDown className="h-3 w-3" />
                    ) : (
                      <ChevronRight className="h-3 w-3" />
                    )}
                  </span>
                </button>
                {isOpen && (
                  <div className="border-t border-slate-100 bg-slate-950 p-2.5 font-mono text-[10px] leading-relaxed text-slate-200">
                    <div className="mb-1 text-[9px] uppercase tracking-wider text-slate-400">
                      Arguments
                    </div>
                    <pre className="max-h-28 overflow-auto whitespace-pre-wrap break-all text-amber-200">
                      {JSON.stringify(tc.args, null, 2)}
                    </pre>
                    <div className="mb-1 mt-2 text-[9px] uppercase tracking-wider text-slate-400">
                      Output
                    </div>
                    <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all text-emerald-200">
                      {resultText.length > 1800
                        ? `${resultText.slice(0, 1800)}\n... (truncated)`
                        : resultText}
                    </pre>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
