import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

export const CONFIG = {
  port: Number(process.env.PORT || 3000),
  dbPath: process.env.DB_PATH
    ? path.resolve(PROJECT_ROOT, process.env.DB_PATH)
    : path.resolve(PROJECT_ROOT, 'data', 'twiggy.sqlite'),
  datasetDir: path.resolve(PROJECT_ROOT, 'data', 'raw', 'twiggy_genie_v1'),
  orderStepSeconds: Math.max(2, Number(process.env.ORDER_STEP_SECONDS || 12)),
  confirmationTtlSeconds: Math.max(30, Number(process.env.CONFIRMATION_TTL_SECONDS || 300)),
  highValueThreshold: Number(process.env.HIGH_VALUE_THRESHOLD || 2000),
  sessionTtlHours: Number(process.env.SESSION_TTL_HOURS || 72),
  publicBaseUrl: process.env.PUBLIC_BASE_URL || `http://localhost:${Number(process.env.PORT || 3000)}`,
};

export interface LlmConfig {
  provider: 'custom' | 'gemini' | 'groq' | 'openrouter' | 'openai' | 'none';
  apiKey: string;
  baseUrl: string;
  model: string;
  /** Approximate cost per 1M tokens in USD for eval reporting */
  inputCostPer1M: number;
  outputCostPer1M: number;
}

export function resolveLlmConfig(): LlmConfig {
  if (process.env.LLM_API_KEY) {
    return {
      provider: 'custom',
      apiKey: process.env.LLM_API_KEY,
      baseUrl: (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
      model: process.env.LLM_MODEL || 'gpt-4o-mini',
      inputCostPer1M: Number(process.env.LLM_INPUT_COST_PER_1M || 0.15),
      outputCostPer1M: Number(process.env.LLM_OUTPUT_COST_PER_1M || 0.6),
    };
  }
  if (process.env.GROQ_API_KEY) {
    return {
      provider: 'groq',
      apiKey: process.env.GROQ_API_KEY,
      baseUrl: (process.env.LLM_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/+$/, ''),
      model: process.env.LLM_MODEL || 'openai/gpt-oss-120b',
      inputCostPer1M: Number(process.env.LLM_INPUT_COST_PER_1M || 0.15),
      outputCostPer1M: Number(process.env.LLM_OUTPUT_COST_PER_1M || 0.6),
    };
  }
  if (process.env.GEMINI_API_KEY) {
    return {
      provider: 'gemini',
      apiKey: process.env.GEMINI_API_KEY,
      baseUrl: (process.env.LLM_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta/openai').replace(/\/+$/, ''),
      model: process.env.LLM_MODEL || 'gemini-2.5-flash',
      inputCostPer1M: 0.15,
      outputCostPer1M: 0.6,
    };
  }
  if (process.env.OPENROUTER_API_KEY) {
    return {
      provider: 'openrouter',
      apiKey: process.env.OPENROUTER_API_KEY,
      baseUrl: (process.env.LLM_BASE_URL || 'https://openrouter.ai/api/v1').replace(/\/+$/, ''),
      model: process.env.LLM_MODEL || 'google/gemini-2.5-flash',
      inputCostPer1M: 0.15,
      outputCostPer1M: 0.6,
    };
  }
  if (process.env.OPENAI_API_KEY) {
    return {
      provider: 'openai',
      apiKey: process.env.OPENAI_API_KEY,
      baseUrl: (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
      model: process.env.LLM_MODEL || 'gpt-4o-mini',
      inputCostPer1M: 0.15,
      outputCostPer1M: 0.6,
    };
  }
  return {
    provider: 'none',
    apiKey: '',
    baseUrl: '',
    model: 'deterministic-guardrail-agent',
    inputCostPer1M: 0,
    outputCostPer1M: 0,
  };
}
