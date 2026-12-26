import { config } from '../config.js';
import { redis } from '../redis.js';

export type Task = 'ask' | 'moderation' | 'commentary' | 'commentary-lines' | 'summary';
interface Model { provider: 'groq' | 'gemini'; name: string }

const groq = (name: string): Model => ({ provider: 'groq', name });
const gemini = (name: string): Model => ({ provider: 'gemini', name });
const LITE = [gemini('gemini-3.1-flash-lite'), gemini('gemini-3.5-flash-lite')];

/**
 * Groq's free tier allows 100 requests a day PER MODEL, so each task leads with a different
 * model, and one busy feature cannot starve another. Gemini is the fallback for all of them.
 */
const MODELS: Record<Task, Model[]> = {
  ask: [groq('openai/gpt-oss-120b'), groq('openai/gpt-oss-20b'), ...LITE],
  moderation: [groq('openai/gpt-oss-safeguard-20b'), groq('openai/gpt-oss-20b'), ...LITE],
  commentary: [groq('qwen/qwen3.8-27b')],
  'commentary-lines': [...LITE, groq('qwen/qwen3.8-27b')],
  summary: [...LITE, groq('openai/gpt-oss-120b')],
};

/** Calls allowed per day. When a budget runs out, the feature uses its non-AI fallback. */
const DAILY_LIMIT: Record<Task, number> = {
  ask: 600, moderation: 400, commentary: 80, 'commentary-lines': 60, summary: 60,
};

/**
 * Groq counts the reply length we ALLOW against its 8,000 tokens a minute, not the length we get,
 * so these are kept tight.
 */
const MAX_TOKENS: Record<Task, number> = {
  ask: 350, moderation: 250, commentary: 80, 'commentary-lines': 800, summary: 500,
};

const coolingUntil = new Map<string, number>();

async function withinBudget(task: Task): Promise<boolean> {
  const key = `llm:${new Date().toISOString().slice(0, 10)}:${task}`;
  const used = await redis.incr(key);
  if (used === 1) await redis.expire(key, 2 * 86_400);
  return used <= DAILY_LIMIT[task];
}

interface Request { task: Task; system: string; input: unknown; timeoutMs: number }

async function callModel(model: Model, { task, system, input }: Request, signal: AbortSignal): Promise<Response> {
  const user = JSON.stringify(input);
  if (model.provider === 'groq') {
    return fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST', signal,
      headers: { authorization: `Bearer ${config.GROQ_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        model: model.name, temperature: 0.4, max_completion_tokens: MAX_TOKENS[task],
        response_format: { type: 'json_object' },
        ...(model.name.includes('gpt-oss') && { reasoning_effort: 'low' }),
        ...(model.name.startsWith('qwen') && { reasoning_effort: 'none' }),
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
    });
  }
  return fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model.name}:generateContent`, {
    method: 'POST', signal,
    headers: { 'x-goog-api-key': config.GEMINI_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: user }] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: MAX_TOKENS[task], responseMimeType: 'application/json' },
    }),
  });
}

function textOf(model: Model, body: any): string {
  return model.provider === 'groq'
    ? body.choices[0].message.content
    : body.candidates[0].content.parts.map((part: { text?: string }) => part.text ?? '').join('');
}

/**
 * Asks for a JSON object. Tries each model for the task until one answers or time runs out.
 * Returns null instead of throwing: every caller must have a plan for "no AI right now".
 */
export async function askLlm(request: Request): Promise<unknown | null> {
  const deadline = Date.now() + request.timeoutMs;
  for (const model of MODELS[request.task]) {
    const key = model.provider === 'groq' ? config.GROQ_API_KEY : config.GEMINI_API_KEY;
    const remaining = deadline - Date.now();
    if (remaining < 300) break;
    if (!key || (coolingUntil.get(model.name) ?? 0) > Date.now()) continue;
    try {
      if (!(await withinBudget(request.task))) return null;
      const response = await callModel(model, request, AbortSignal.timeout(remaining));
      if (!response.ok) {
        // Out of quota or overloaded: leave this model alone for a while.
        const retryAfter = Number(response.headers.get('retry-after')) || 60;
        coolingUntil.set(model.name, Date.now() + Math.min(retryAfter, 3600) * 1000);
        const reason = (await response.text()).replace(/\s+/g, ' ').slice(0, 300);
        console.warn(`llm: ${request.task} ${model.name} HTTP ${response.status} ${reason}`);
        continue;
      }
      return JSON.parse(textOf(model, await response.json()));
    } catch (err) {
      console.warn(`llm: ${request.task} ${model.name} ${(err as Error).name}`);
    }
  }
  return null;
}
