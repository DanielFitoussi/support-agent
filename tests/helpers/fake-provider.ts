import type { IncomingHttpHeaders, ServerResponse } from 'node:http';
import { listen } from './http';

interface ReceivedRequest {
  method?: string;
  url?: string;
  headers: IncomingHttpHeaders;
  body: any;
}

/** A successful response in the provider's format. */
export const completion = (changes: object = {}) => ({
  id: 'chatcmpl-1',
  object: 'chat.completion',
  model: 'reported-model',
  choices: [
    {
      index: 0,
      message: { role: 'assistant', content: 'provider-answer', reasoning: 'provider-reasoning' },
      finish_reason: 'stop',
    },
  ],
  usage: { prompt_tokens: 12, completion_tokens: 34, total_tokens: 46 },
  ...changes,
});

export function sendJson(res: ServerResponse, body: unknown, status = 200): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

const succeed = (res: ServerResponse) => sendJson(res, completion());

/** A small local HTTP server that plays the model provider. */
export async function startFakeProvider() {
  const requests: ReceivedRequest[] = [];
  let respond = succeed;
  let cancelled = 0;

  const server = await listen((req, res) => {
    let text = '';
    req.on('data', (chunk) => (text += chunk));
    req.on('end', () => {
      requests.push({ method: req.method, url: req.url, headers: req.headers, body: JSON.parse(text) });
      respond(res);
    });
    res.on('close', () => {
      if (!res.writableFinished) cancelled += 1;
    });
  });

  return {
    baseUrl: `${server.url}/v1`,
    requests,
    /** How many calls were cut before the response was complete. */
    cancelled: () => cancelled,
    respondWith: (handler: (res: ServerResponse) => void) => (respond = handler),
    reset() {
      respond = succeed;
      requests.length = 0;
      cancelled = 0;
    },
    close: server.close,
  };
}
