import { randomUUID } from 'node:crypto';

/** The only place that decides the request ID. Task 5 replaces it with the trace ID. */
export function createRequestId(): string {
  return randomUUID();
}
