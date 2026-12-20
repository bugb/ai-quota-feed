const MAX_BYTES = 16 * 1024;
const KEY = "feed";

function reply(status, body = null, extra = {}) {
  return new Response(body, {
    status,
    headers: { "cache-control": "no-store", "x-robots-tag": "noindex", ...extra },
  });
}

// Hash both values first, so that the compare takes the same time for all lengths.
async function same(a, b) {
  const encoder = new TextEncoder();
  const [x, y] = await Promise.all(
    [a, b].map((value) => crypto.subtle.digest("SHA-256", encoder.encode(value))),
  );
  return crypto.subtle.timingSafeEqual(x, y);
}

// Returns null if the body is larger than the limit.
async function readBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size >= MAX_BYTES) return null;
    chunks.push(chunk);
  }
  return new Blob(chunks).text();
}

function isFeed(text) {
  try {
    const doc = JSON.parse(text);
    return typeof doc?.updated === "number" && Array.isArray(doc.meters);
  } catch {
    return false;
  }
}

export default {
  async fetch(request, env) {
    const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
    const { success } = await env.LIMITER.limit({ key: ip });
    if (!success) return reply(429);

    const { READ_PATH: path = "", WRITE_TOKEN: token = "" } = env;
    if (path.length < 32 || token.length < 32) return reply(404);
    if (!(await same(new URL(request.url).pathname, `/${path}`))) return reply(404);

    if (request.method === "GET") {
      const stored = await env.FEED.get(KEY);
      return stored === null
        ? reply(404)
        : reply(200, stored, { "content-type": "application/json" });
    }
    if (request.method === "PUT") {
      const header = request.headers.get("authorization") ?? "";
      if (!(await same(header, `Bearer ${token}`))) return reply(401);
      const text = await readBody(request);
      if (text === null) return reply(413);
      if (!isFeed(text)) return reply(400);
      await env.FEED.put(KEY, text);
      return reply(204);
    }
    return reply(404);
  },
};
