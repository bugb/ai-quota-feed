import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";

// Test values only. They are not the real secrets.
const PATH = "p".repeat(64);
const TOKEN = "t".repeat(64);
const PORT = 8791;
const BASE = `http://127.0.0.1:${PORT}`;
const DOC = JSON.stringify({ updated: 1, meters: [], errors: {} });

const state = mkdtempSync(join(tmpdir(), "quota-worker-"));
let server;

const put = (body, token = TOKEN, path = PATH) =>
  fetch(`${BASE}/${path}`, {
    method: "PUT",
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body,
  });

before(async () => {
  server = spawn(
    "node_modules/.bin/wrangler",
    ["dev", "--port", String(PORT), "--persist-to", state,
      "--var", `READ_PATH:${PATH}`, "--var", `WRITE_TOKEN:${TOKEN}`],
    { stdio: "ignore", detached: true },
  );
  for (let i = 0; i < 120; i++) {
    try {
      await fetch(`${BASE}/`);
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error("wrangler dev did not start");
});

after(() => {
  process.kill(-server.pid, "SIGTERM");
  rmSync(state, { recursive: true, force: true });
});

test("GET before the first PUT is 404", async () => {
  assert.equal((await fetch(`${BASE}/${PATH}`)).status, 404);
});

test("PUT with no token or a wrong token is 401", async () => {
  assert.equal((await put(DOC, null)).status, 401);
  assert.equal((await put(DOC, "x".repeat(64))).status, 401);
});

test("GET returns the last PUT", async () => {
  assert.equal((await put(DOC)).status, 204);
  const newer = JSON.stringify({ updated: 2, meters: [], errors: {} });
  assert.equal((await put(newer)).status, 204);
  const response = await fetch(`${BASE}/${PATH}`);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), newer);
  assert.equal(response.headers.get("content-type"), "application/json");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-robots-tag"), "noindex");
});

test("PUT rejects a bad body", async () => {
  assert.equal((await put("not json")).status, 400);
  assert.equal((await put('{"updated":1}')).status, 400);
  assert.equal((await put("x".repeat(20000))).status, 413);
});

test("wrong path and wrong method are the same empty 404", async () => {
  for (const response of [
    await fetch(`${BASE}/wrong`),
    await fetch(`${BASE}/${PATH}/`),
    await put(DOC, TOKEN, "wrong"),
    await fetch(`${BASE}/${PATH}`, { method: "DELETE" }),
    await fetch(`${BASE}/${PATH}`, { method: "POST", body: DOC }),
  ]) {
    assert.equal(response.status, 404);
    assert.equal(await response.text(), "");
    assert.equal(response.headers.get("x-robots-tag"), "noindex");
  }
});

// Keep this test last: it uses all of the limit.
test("the rate limit is active", async () => {
  const statuses = [];
  for (let i = 0; i < 40; i++) statuses.push((await fetch(`${BASE}/wrong`)).status);
  assert.ok(statuses.includes(429));
});
