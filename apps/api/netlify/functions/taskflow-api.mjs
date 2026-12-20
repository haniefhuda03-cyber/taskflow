import { isIP } from "node:net";
import { configureRuntime } from "../../netlify/runtime.mjs";

export const config = { path: ["/api/v1/*", "/health/*"] };

// One loopback-only Nest instance per warm function. Keep native Express
// request handling, including Better Auth cookies and binary photo responses.
let starting;
async function start() {
  const { createHttpApp } = await import("../src/http-app.js");
  const app = await createHttpApp();
  const server = await app.listen(0, "127.0.0.1");
  server.unref();
  return "http://127.0.0.1:" + server.address().port;
}

export default async function handle(request, context) {
  const url = new URL(request.url);
  if (!configureRuntime(context) || url.origin !== process.env.BETTER_AUTH_URL ||
      !/^\/(api\/v1|health)\//.test(url.pathname)) {
    return new Response(null, { status: 404 });
  }
  if (!isIP(context.ip)) return new Response(null, { status: 400 });
  starting ??= start().catch(error => {
    starting = undefined;
    throw error;
  });
  // Only the platform supplies the client IP. Never forward proxy headers,
  // the Netlify invocation metadata or a client-specified destination.
  const headers = new Headers({
    "x-forwarded-for": context.ip,
    "x-forwarded-proto": "https",
    "x-forwarded-host": url.host,
  });
  for (const key of ["accept", "authorization", "content-type", "cookie", "origin",
    "referer", "user-agent", "x-request-id", "access-control-request-headers",
    "access-control-request-method"]) {
    if (request.headers.has(key)) headers.set(key, request.headers.get(key));
  }
  const result = await fetch((await starting) + url.pathname + url.search, {
    method: request.method, headers, redirect: "manual",
    body: request.body ? await request.arrayBuffer() : undefined,
    signal: request.signal,
  });
  const outgoing = new Headers(result.headers);
  for (const key of ["connection", "keep-alive", "transfer-encoding", "content-length"]) {
    outgoing.delete(key);
  }
  outgoing.set("cache-control", "private, no-store");
  return new Response(result.body, { status: result.status, headers: outgoing });
}
