import { ADAPTERS } from './adapters';
import { PROVIDERS } from './providers';
import { connection } from './settings';
import { AiError, type CallOptions, type ModelReply, type ModelRequest } from './types';

/** One call to the person's provider with their key. Throws `AiError('blocked')` when AI is not set up; nothing is sent then. */
export async function callModel(request: Omit<ModelRequest, 'model'>, options: CallOptions = {}): Promise<ModelReply> {
  const ready = await connection();
  if (!ready.ok) throw new AiError('blocked', null, ready.reason);
  const adapter = ADAPTERS[PROVIDERS[ready.provider].adapter];
  return adapter.complete(ready.conn, { ...request, model: ready.conn.model }, { timeoutMs: 90_000, ...options });
}

/** Pulls the first JSON object out of a model answer (models wrap it in ```json fences or a sentence). */
export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(body.slice(start, end + 1));
  } catch {
    return null;
  }
}
