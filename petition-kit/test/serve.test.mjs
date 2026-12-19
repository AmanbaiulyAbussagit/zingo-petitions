// node --test
// The local server of the checking page: what it serves, and what it refuses.
import test from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import { createApp } from "../serve.mjs";

const server = createApp();
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();
test.after(() => server.close());

/** A raw request, so that the path and the Host header arrive exactly as written. */
const ask = (path, { method = "GET", host = `127.0.0.1:${port}` } = {}) =>
  new Promise((resolve, reject) => {
    // host null: no Host header at all.
    const headers = host === null ? {} : { host };
    const req = request({ host: "127.0.0.1", port, method, path, headers, setHost: false }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () =>
        resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) }),
      );
    });
    req.on("error", reject);
    req.end();
  });

test("serves the page and the two files it imports, with their types", async () => {
  for (const [path, type] of [
    ["/web/", "text/html; charset=utf-8"],
    ["/web/page.mjs", "text/javascript; charset=utf-8"],
    ["/web/style.css", "text/css; charset=utf-8"],
    ["/web/almaty-meetup.json", "application/json; charset=utf-8"],
    ["/petition.mjs", "text/javascript; charset=utf-8"],
    ["/pkg/namesig.js", "text/javascript; charset=utf-8"],
    ["/pkg/namesig_bg.wasm", "application/wasm"],
  ]) {
    const answer = await ask(path);
    assert.equal(answer.status, 200, path);
    assert.equal(answer.headers["content-type"], type, path);
    assert.equal(answer.headers["x-content-type-options"], "nosniff", path);
    assert.ok(answer.body.length > 0, path);
  }
  assert.equal((await ask("/web/", { host: `localhost:${port}` })).status, 200);
  const root = await ask("/");
  assert.deepEqual([root.status, root.headers.location], [302, "/web/"]);
  const head = await ask("/web/", { method: "HEAD" });
  assert.deepEqual([head.status, head.body.length], [200, 0]);
});

test("refuses another Host: a rebound domain name cannot read the page", async () => {
  for (const host of ["evil.example", `evil.example:${port}`, "127.0.0.1", `127.0.0.1:${port + 1}`, "", null]) {
    const answer = await ask("/web/", { host });
    // Without any Host, Node itself answers 400 before the page is reached.
    assert.equal(answer.status, host === null ? 400 : 421, String(host));
    assert.doesNotMatch(answer.body.toString(), /<html/i, String(host));
  }
});

test("serves nothing outside the page: no traversal, no sources, no tests", async () => {
  for (const path of [
    "/../package.json",
    "/web/../../package.json",
    "/web/%2e%2e/%2e%2e/package.json",
    "/web/..%2f..%2fpackage.json",
    "/web/..%5c..%5cpackage.json",
    "/%2e%2e%5cpetition.mjs",
    "/test/wallets.json",
    "/test/petition.test.mjs",
    "/namesig/src/lib.rs",
    "/namesig/Cargo.toml",
    "/serve.mjs",
    "/package.json",
    "/pkg/namesig.d.ts",
    "/web/.hidden.json",
    "/web/index.html%00.json",
    "/web/index.html::$DATA",
    "/web/sub/page.mjs",
    "/node_modules/x/index.js",
    "/C:/Windows/win.ini",
    "//etc/passwd",
  ]) {
    const answer = await ask(path);
    assert.equal(answer.status, 404, path);
    assert.equal(answer.body.toString(), "Not found.\n", path);
  }
  assert.equal((await ask("/web/%E0%A4%A")).status, 400);
});

test("only reads: other methods are refused", async () => {
  for (const method of ["POST", "PUT", "DELETE", "OPTIONS", "TRACE"]) {
    const answer = await ask("/web/", { method });
    assert.deepEqual([answer.status, answer.headers.allow], [405, "GET, HEAD"], method);
  }
});
