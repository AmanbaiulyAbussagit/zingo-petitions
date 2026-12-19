// node --test
// The whole way through the wallet's own code (public/petitions.js) with real signatures: write a petition, send the
// file, sign it in another wallet, collect the memos, save the list, check the list. Only the registry is replaced.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import init, * as lib from "../pkg/namesig.js";
import { BLOCKS_PER_DAY, checkList, registry } from "../petition.mjs";

await init({ module_or_path: readFileSync(new URL("../pkg/namesig_bg.wasm", import.meta.url)) });
const { createPetitions } = createRequire(import.meta.url)("../../public/petitions.js");
const { alice, bob, carol } = JSON.parse(readFileSync(new URL("./wallets.json", import.meta.url)));

// Alice and bob hold the names alice and bob.
const holders = { alice, bob };
const events = Object.entries(holders).map(([name, { address }], i) => ({
  id: i + 1,
  name,
  action: "claim",
  address,
  height: 900,
}));
let height = 1000;
globalThis.fetch = async (_url, { body }) => {
  const { method } = JSON.parse(body);
  const result = method === "status" ? { synced_height: height } : { total: events.length, events };
  return { ok: true, json: async () => ({ result }) };
};
const names = {
  resolve: async (name) =>
    holders[name] ? { ok: true, address: holders[name].address } : { ok: false, reason: "not-found" },
};
const walletOf = ({ ufvk }) => createPetitions({ names, getUfvk: async () => ufvk });
const text = { network: "test", title: "Trees", text: "Plant them.", days: 3 };

test("from a new petition to a list that anyone can check", async () => {
  const author = walletOf(alice);
  const made = await author.create({ ...text, creator: "alice" });
  assert.equal(made.ok, true, made.reason);
  assert.equal(made.petition.closes - made.petition.opens, 3 * BLOCKS_PER_DAY);

  // The file travels to bob.
  const file = await author.serialize(made);
  const opened = await walletOf(bob).read(file);
  assert.deepEqual([opened.id, opened.author], [made.id, made.author]);

  // Both sign, one block after the other. The payments go to alice, and the memos arrive a little later.
  height = 1010;
  const received = [];
  for (const [name, wallet, petition] of [
    ["alice", alice, made],
    ["bob", bob, opened],
  ]) {
    height += 1;
    const { ok, to, memo } = await walletOf(wallet).sign({ ...petition, name });
    assert.ok(ok);
    assert.equal(to, alice.address);
    received.push({ memos: [memo], txid: name.length.toString().repeat(64), mined: 1014 });
  }

  height = 1020;
  const tally = await author.tally({ ...made, received });
  assert.deepEqual([tally.author, tally.valid.map((v) => v.name), tally.rejected], [true, ["alice", "bob"], []]);

  // The saved list says the same to somebody who has nothing but the file and the registry.
  const list = JSON.parse(await author.serialize({ ...made, signatures: tally.valid }));
  const { tip, eventsOf } = registry("test");
  const checked = await checkList(list, { lib, eventsOf, tip: await tip() });
  assert.deepEqual([checked.author, checked.valid.map((v) => v.name)], [true, ["alice", "bob"]]);
});

test("signatures name the height of the wallet's server, and wait while the registry catches up", async () => {
  height = 1000; // the registry has indexed up to here; the chain is further
  const on = (wallet, tip, network = "test") =>
    createPetitions({ names, getUfvk: async () => wallet.ufvk, getChain: async () => ({ height: tip, network }) });
  const made = await on(alice, 1200).create({ ...text, creator: "alice" });
  assert.equal(made.petition.opens, 1200);

  const waiting = await on(alice, 1210).tally({ ...made, received: [] });
  assert.deepEqual([waiting.authorState, waiting.author, waiting.count], ["pending", false, null]);
  assert.deepEqual(await on(bob, 1210).sign({ ...made, name: "bob" }), {
    ok: false,
    reason: "Waiting for the opening block.",
  });
  height = 1200; // opening indexed, signer not yet indexed
  const signed = await on(bob, 1210).sign({ ...made, name: "bob" });
  assert.deepEqual([signed.ok, signed.height, signed.from, signed.registryBehind], [true, 1210, "wallet", 10]);
  const received = [{ memos: [signed.memo], txid: "b".repeat(64), mined: 1211 }];

  // The registry does not know who held "bob" at block 1210 yet: the signature waits, it is not refused.
  const early = await on(alice, 1215).tally({ ...made, received });
  assert.deepEqual([early.valid, early.rejected], [[], []]);
  assert.deepEqual(
    early.pending.map((s) => [s.name, s.height]),
    [["bob", 1210]],
  );
  assert.equal(early.registryTip, 1200);

  height = 1215;
  const later = await on(alice, 1215).tally({ ...made, received });
  assert.deepEqual(
    later.valid.map((s) => [s.name, s.source, s.mined]),
    [["bob", "wallet", 1211]],
  );
  // The same signature, known only from a file: the arrival block is then the file's word.
  const fromFile = await on(carol, 1215).tally({ ...made, received: [], signatures: later.valid });
  assert.deepEqual(
    fromFile.valid.map((s) => [s.name, s.source]),
    [["bob", "file"]],
  );
  // A wallet whose server is on another network does not judge heights by it.
  const elsewhere = await on(carol, 5, "main").tally({ ...made, received: [], signatures: later.valid });
  assert.deepEqual([elsewhere.valid.length, elsewhere.rejected], [1, []]);
});

test("the wallet refuses to sign when the signature could not count", async () => {
  height = 1000;
  const made = await walletOf(alice).create({ ...text, creator: "alice" });
  const on = (chain) => createPetitions({ names, getUfvk: async () => bob.ufvk, getChain: async () => chain });
  assert.deepEqual(await on({ height: 1100, network: "main" }).sign({ ...made, name: "bob" }), {
    ok: false,
    reason: "The wallet is on another network than the petition.",
  });
  // The wallet's server is 60 blocks behind the registry: the payment could reach a block too late.
  height = 1160;
  assert.deepEqual(await on({ height: 1100, network: "test" }).sign({ ...made, name: "bob" }), {
    ok: false,
    reason: "The wallet's server is behind the chain. Choose another server, then sign.",
  });
  // No answer from the wallet's server: the registry's height, as before.
  const fallback = createPetitions({
    names,
    getUfvk: async () => bob.ufvk,
    getChain: async () => {
      throw new Error("offline");
    },
  });
  const signed = await fallback.sign({ ...made, name: "bob" });
  assert.deepEqual([signed.ok, signed.height, signed.from], [true, 1160, "registry"]);
});

test("what the screen sends cannot crash the main process", async () => {
  const wallet = walletOf(alice);
  const notAFile = { ok: false, reason: "This is not a petition file." };
  // Not text, not JSON, or too long: refused before anything reads it.
  for (const text of [undefined, null, 7, {}, "", "{", "x".repeat(2_000_001)])
    assert.deepEqual(await wallet.read(text), notAFile, String(text).slice(0, 20));
  // JSON, but not a petition: the rules say what is missing.
  for (const text of ["[]", "null", "{}"])
    assert.deepEqual(await wallet.read(text), { ok: false, reason: "Choose mainnet or testnet." }, text);
  assert.deepEqual(await wallet.read('{"petition":{"network":"main"}}'), {
    ok: false,
    reason: "The title needs 1 to 120 characters.",
  });
  for (const request of [undefined, null, {}, { petition: 7 }, { petition: {}, received: "x", signatures: "y" }]) {
    for (const action of ["create", "sign", "tally"]) {
      const answer = await wallet[action](request);
      assert.equal(answer.ok, false, `${action} ${JSON.stringify(request)}`);
      assert.equal(typeof answer.reason, "string");
    }
  }
  await assert.rejects(wallet.serialize({ petition: {}, signatures: "x" }), /Malformed/);
});

test("a file with strange entries does not break the count", async () => {
  const author = walletOf(alice);
  const made = await author.create({ ...text, creator: "alice" });
  const file = { petition: made.petition, author: { toString: 1 }, signatures: [null, 7, { name: { toString: 1 } }] };
  const { ok, author: by, signatures } = await author.read(JSON.stringify(file));
  assert.deepEqual([ok, by, signatures.length], [true, "", 1]);
  const { memo } = await author.sign({ ...made, name: "alice" });
  const tally = await author.tally({ ...made, received: [{ memos: [memo], mined: height + 1 }], signatures });
  assert.deepEqual([tally.ok, tally.valid.length, tally.rejected.length], [true, 1, 1]);
});

test("the wallet does not sign a petition whose author is not confirmed", async () => {
  const made = await walletOf(alice).create({ ...text, creator: "alice" });
  const forged = { ...made.petition, text: "Cut them down." };
  for (const request of [
    { petition: forged, author: made.author },
    { petition: made.petition },
    { petition: made.petition, author: "A".repeat(86) },
  ])
    assert.deepEqual(await walletOf(bob).sign({ ...request, name: "bob" }), {
      ok: false,
      reason: "The author is not confirmed.",
    });
  assert.equal((await walletOf(bob).sign({ ...made, name: "bob" })).ok, true);
});

test("the wallet signs and writes only with a name it holds", async () => {
  const stranger = walletOf(carol);
  const refusal = { ok: false, reason: "This wallet does not hold the name." };
  assert.deepEqual(await stranger.create({ ...text, creator: "alice" }), refusal);
  const made = await walletOf(alice).create({ ...text, creator: "alice" });
  assert.deepEqual(await stranger.sign({ ...made, name: "bob" }), refusal);
  assert.equal((await stranger.sign({ ...made, name: "nobody" })).reason, "Nobody holds this name.");
});

test("a release during registry lag never authorizes payment, even when the old owner signed", async () => {
  height = 999;
  const on = (w) =>
    createPetitions({ names, getUfvk: async () => w.ufvk, getChain: async () => ({ network: "test", height: 1000 }) });
  const made = await on(alice).create({ ...text, creator: "alice" });
  const sign = () => on(bob).sign({ ...made, name: "bob" });
  assert.deepEqual(await sign(), { ok: false, reason: "Waiting for the opening block." });
  height = 1000;
  events.push({ id: 3, height, name: "alice", action: "release" });
  try {
    const result = await on(bob).tally({ ...made, received: [] });
    assert.deepEqual([result.authorState, result.count], ["invalid", null]);
    assert.deepEqual(await sign(), { ok: false, reason: "The author is not confirmed." });
  } finally {
    events.pop();
  }
});

test("experimental signing is testnet only", async () => {
  const wallet = walletOf(alice);
  const made = await wallet.create({ ...text, creator: "alice" });
  const denied = { ok: false, reason: "Testnet only." };
  assert.deepEqual(await wallet.create({ ...text, creator: "alice", network: "main" }), denied);
  assert.deepEqual(
    await wallet.sign({
      ...made,
      petition: { ...made.petition, network: "main", collect: "u1example" },
      name: "alice",
    }),
    denied,
  );
});
