import type { IncomingMessage, ServerResponse } from 'node:http';

// Password-reset links carry a one-use secret in the path, not just the query.
export function safeLogPath(url?: string): string {
  return (url ?? '/').split('?')[0].replace(/(\/reset-password\/)[^/]+/i, '$1[REDACTED]');
}

type RequestWithIdentity = IncomingMessage & {
  id?: string | number;
  user?: { id?: unknown };
};

export function requestLogFields(
  request: IncomingMessage,
  response: ServerResponse,
  latencyMs: unknown,
): {
  requestId: string | number | null;
  method: string;
  path: string;
  statusCode: number;
  latencyMs: number | null;
  userId: string | null;
} {
  const identifiedRequest = request as RequestWithIdentity;
  const requestId = identifiedRequest.id ?? identifiedRequest.headers['x-request-id'];
  return {
    requestId: typeof requestId === 'string' || typeof requestId === 'number'
      ? requestId
      : null,
    method: identifiedRequest.method ?? 'UNKNOWN',
    path: safeLogPath(identifiedRequest.url),
    statusCode: response.statusCode,
    latencyMs: typeof latencyMs === 'number' ? latencyMs : null,
    userId: typeof identifiedRequest.user?.id === 'string'
      ? identifiedRequest.user.id
      : null,
  };
}
