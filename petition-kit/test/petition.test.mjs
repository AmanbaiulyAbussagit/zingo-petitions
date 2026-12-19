// node --test      (no network, no Rust: uses the ready WebAssembly file)
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import init, * as lib from "../pkg/namesig.js";
import * as zp from "../petition.mjs";
import { REASONS, TEXTS } from "../web/texts.mjs";

await init({ module_or_path: readFileSync(new URL("../pkg/namesig_bg.wasm", import.meta.url)) });

// Three test wallets made for this file. They hold nothing.
const { alice, bob, carol } = JSON.parse(readFileSync(new URL("./wallets.json", import.meta.url)));
const fields = {
  network: "test",
  title: "Accept ZEC in the campus café",
  text: "Біз студенттерміз.\nМы просим принимать ZEC.",
  creator: "alice",
  collect: alice.address,
  opens: 1000,
  closes: 2000,
};
const p = zp.petition(fields);
const id = zp.petitionId(p, lib);
const claim = (wallet, height, n = 1) => ({ id: n, action: "claim", address: wallet.address, height });
const history = { alice: [claim(alice, 900)], bob: [claim(bob, 950)], carol: [claim(carol, 1100)] };
const world = { lib, tip: 3000, eventsOf: async (name) => history[name] ?? [] };
const sign = (name, wallet, height) =>
  zp.signPetition({ petition: p, name, address: wallet.address, height, ufvk: wallet.ufvk }, lib);
const reasons = (result) => result.rejected.map((r) => `${r.name}: ${r.reason}`);

test("three name holders sign and the list checks out", async () => {
  const signatures = [sign("bob", bob, 1010), sign("alice", alice, 1005), sign("carol", carol, 1200)];
  const result = await zp.checkList({ petition: p, signatures }, world);
  assert.deepEqual(
    result.valid.map((v) => v.name),
    ["alice", "bob", "carol"],
  );
  assert.deepEqual(result.rejected, []);
  assert.equal(result.id, id);
});

test("one name counts once, even if it signs again", async () => {
  const signatures = [sign("alice", alice, 1005), sign("alice", alice, 1500)];
  const result = await zp.checkList({ petition: p, signatures }, world);
  assert.equal(result.valid.length, 1);
  assert.deepEqual(reasons(result), ["alice: this name has already signed"]);
});

test("a stranger cannot sign for a name", async () => {
  // Bob signs with his own address and claims to be alice; then he replays his signature under her name.
  const forged = { ...sign("bob", bob, 1010), name: "alice" };
  const honest = sign("bob", bob, 1010);
  const result = await zp.checkList({ petition: p, signatures: [forged, honest] }, world);
  assert.deepEqual(
    result.valid.map((v) => v.name),
    ["bob"],
  );
  assert.deepEqual(reasons(result), ["alice: the signature is not by the holder of the name"]);
  assert.throws(() =>
    zp.signPetition({ petition: p, name: "alice", address: alice.address, height: 1010, ufvk: bob.ufvk }, lib),
  );
});

test("a signature for one petition is worthless for another", async () => {
  const other = zp.petition({ ...fields, title: "Something else" });
  assert.notEqual(zp.petitionId(other, lib), id);
  const result = await zp.checkList({ petition: other, signatures: [sign("alice", alice, 1005)] }, world);
  assert.equal(result.valid.length, 0);
});

test("ownership counts at the moment of signing", async () => {
  // The name moves from alice to bob at 1300. Alice signed before, so her signature stands.
  const moved = {
    ...world,
    eventsOf: async () => [claim(alice, 900), { id: 2, action: "update", address: bob.address, height: 1300 }],
  };
  const before = await zp.checkList({ petition: p, signatures: [sign("alice", alice, 1250)] }, moved);
  assert.equal(before.valid.length, 1);
  const after = await zp.checkList({ petition: p, signatures: [sign("alice", alice, 1350)] }, moved);
  assert.deepEqual(reasons(after), ["alice: the signature is not by the holder of the name"]);
  const released = {
    ...world,
    eventsOf: async () => [claim(alice, 900), { id: 2, action: "release", address: alice.address, height: 1100 }],
  };
  assert.deepEqual(reasons(await zp.checkList({ petition: p, signatures: [sign("alice", alice, 1200)] }, released)), [
    "alice: nobody held this name then",
  ]);
  assert.deepEqual(reasons(await zp.checkList({ petition: p, signatures: [sign("carol", carol, 1050)] }, world)), [
    "carol: nobody held this name then",
  ]);
});

test("nobody can write a petition in somebody else's name", async () => {
  const author = async (petition, signature, over = {}) =>
    (await zp.checkList({ petition, author: signature, signatures: [] }, { ...world, ...over })).author;
  const honest = zp.signAuthor(p, alice.ufvk, lib);
  assert.equal(await author(p, honest), true);

  // Bob names alice as the author. He can collect at his own address, or leave hers; he cannot sign as her.
  const bobs = zp.petition({ ...fields, collect: bob.address });
  assert.equal(await author(bobs, zp.signAuthor(bobs, bob.ufvk, lib)), false);
  assert.throws(() => zp.signAuthor(p, bob.ufvk, lib), /does not own/);
  for (const missing of [undefined, null, "", "hello", "A".repeat(86)]) assert.equal(await author(p, missing), false);
  // Her signature under another petition, or as a supporter of this one, says nothing about who wrote this one.
  assert.equal(await author(zp.petition({ ...fields, text: "Else" }), honest), false);
  assert.equal(await author(p, sign("alice", alice, p.opens).sig), false);
  const asSigner = [{ name: "alice", height: p.opens, sig: honest }];
  assert.deepEqual(reasons(await zp.checkList({ petition: p, signatures: asSigner }, world)), [
    "alice: the signature is not by the holder of the name",
  ]);

  // She held the name when the petition opened. Selling it later changes nothing, buying it later does not help.
  const sold = { id: 2, action: "sale", address: bob.address, height: p.opens + 1 };
  assert.equal(await author(p, honest, { eventsOf: async () => [claim(alice, 900), sold] }), true);
  assert.equal(await author(p, honest, { eventsOf: async () => [claim(alice, p.opens + 1)] }), false);
});

test("time limits", async () => {
  assert.throws(() => sign("alice", alice, 999), /not open/);
  assert.throws(() => sign("alice", alice, 2001), /not open/);
  // The first and the last block of the petition count.
  for (const height of [1000, 2000]) {
    const result = await zp.checkList({ petition: p, signatures: [sign("alice", alice, height)] }, world);
    assert.deepEqual([result.valid.length, reasons(result)], [1, []], `height ${height}`);
  }
  // The payment reaches a block from one before the signature's height to MAX_DELAY after it, both ends included.
  const arriving = (mined) =>
    zp.checkList({ petition: p, signatures: [{ ...sign("alice", alice, 1005), mined }] }, world);
  for (const mined of [1004, 1005, 1006, 1005 + zp.MAX_DELAY]) {
    const result = await arriving(mined);
    assert.deepEqual([result.valid.length, reasons(result)], [1, []], `mined ${mined}`);
  }
  assert.deepEqual(reasons(await arriving(1005 + zp.MAX_DELAY + 1)), ["alice: sent too late"]);
  assert.deepEqual(reasons(await arriving(1003)), ["alice: sent before the height it names"]);
  // A block above the chain's tip does not exist yet. The tip itself does.
  const at1005 = { petition: p, signatures: [sign("alice", alice, 1005)] };
  assert.deepEqual(reasons(await zp.checkList(at1005, { ...world, chainTip: 1004 })), ["alice: signed in the future"]);
  assert.deepEqual((await zp.checkList(at1005, { ...world, chainTip: 1005 })).valid.length, 1);
});

test("a signature above the registry's height waits for the registry: neither counted nor refused", async () => {
  const at1005 = { petition: p, signatures: [sign("alice", alice, 1005)] };
  const waiting = await zp.checkList(at1005, { ...world, tip: 1004, chainTip: 1010 });
  assert.deepEqual([waiting.valid, waiting.rejected], [[], []]);
  assert.deepEqual(waiting.pending, [
    { name: "alice", height: 1005, reason: "the name registry has not reached this height yet" },
  ]);
  const indexed = await zp.checkList(at1005, { ...world, tip: 1005, chainTip: 1010 });
  assert.deepEqual([indexed.valid.map((v) => v.name), indexed.pending], [["alice"], []]);
  // The registry can only make it wait; a forgery is refused whatever the registry's height.
  const forged = { ...sign("bob", bob, 1005), name: "alice" };
  const both = await zp.checkList({ petition: p, signatures: [forged] }, { ...world, tip: 1005 });
  assert.deepEqual(reasons(both), ["alice: the signature is not by the holder of the name"]);
});

test("a new signature names the chain height of the wallet's server, not the registry's", () => {
  const chain = { height: 5000, network: "test" };
  const at = (registryTip, network = "test", seen = chain) => zp.signingHeight({ network, chain: seen, registryTip });
  // The registry has indexed up to 4800: the wallet's height counts, and the registry has 200 blocks to go.
  assert.deepEqual(at(4800), { height: 5000, from: "wallet", registryBehind: 200 });
  assert.deepEqual(at(5000 + zp.SERVER_LAG), { height: 5000, from: "wallet", registryBehind: 0 });
  // A server further behind than that could make the signature arrive too late.
  assert.throws(() => at(5001 + zp.SERVER_LAG), /server is behind/);
  // Without an answer from the wallet's server, the registry's height is the best there is.
  assert.deepEqual(at(4800, "test", null), { height: 4800, from: "registry", registryBehind: 0 });
  assert.equal(at(4800, "test", { height: 0 }).from, "registry");
  assert.throws(() => at(undefined, "test", null), /block height/);
  assert.throws(() => at("4800", "test", null), /block height/);
  // A wallet on another network does not sign.
  assert.throws(() => at(4800, "main"), /another network/);
  assert.equal(at(undefined, "test", { height: 5000, network: "testnet" }).height, 5000);
});

test("a registry that does not give its height is not believed", async () => {
  for (const synced_height of ["4800", -1, 1.5, null, undefined]) {
    const server = async () => ({ ok: true, json: async () => ({ result: { synced_height } }) });
    await assert.rejects(zp.registry("test", server).tip(), /did not say/, String(synced_height));
  }
  const server = async () => ({ ok: true, json: async () => ({ result: { synced_height: 4800 } }) });
  assert.equal(await zp.registry("test", server).tip(), 4800);
});

test("the memo fits and survives padding; other memos are ignored", () => {
  const signature = sign("alice", alice, 1005);
  const memo = zp.encodeMemo(signature);
  assert.ok(Buffer.byteLength(memo) <= 200, `memo is ${Buffer.byteLength(memo)} bytes`);
  assert.deepEqual(zp.decodeMemo(memo.padEnd(512, "\0")), signature);
  for (const other of ["", "hello", "ZNS:claim:1y:alice:utest1", memo + ":x", memo.replace("sign", "SIGN")])
    assert.equal(zp.decodeMemo(other), null);
});

test("memos from a wallet become a list", () => {
  const alices = sign("alice", alice, 1005);
  const other = zp.signPetition(
    {
      petition: zp.petition({ ...fields, title: "Else" }),
      name: "bob",
      address: bob.address,
      height: 1010,
      ufvk: bob.ufvk,
    },
    lib,
  );
  const received = [
    { memos: ["hello"], txid: "t1", mined: 1004 },
    { memos: [zp.encodeMemo(alices)], txid: "t2", mined: 1006 },
    { memos: [zp.encodeMemo(alices)], txid: "t3", mined: 1007 },
    { memos: [zp.encodeMemo(other)], txid: "t4", mined: 1011 },
    { txid: "t5" },
  ];
  const withReply = [{ memos: [`${zp.encodeMemo(alices)}\nReply to: \n${bob.address}`], txid: "t6", mined: 1008 }];
  assert.equal(zp.collect(p, withReply, lib)[0].sig, alices.sig);
  const { id: _, ...signature } = alices;
  assert.deepEqual(zp.collect(p, received, lib), [{ ...signature, txid: "t2", mined: 1006 }]);
});

test("a copied signature cannot push the real one out of the count", async () => {
  const { id: _, ...alices } = sign("alice", alice, 1005);
  const [real, copy, late] = ["a", "b", "c"].map((digit) => digit.repeat(64));
  const honest = { memos: [zp.encodeMemo({ id, ...alices })], txid: real, mined: 1006 };
  // The newest transfer comes first in a wallet's history, so the attacker's copies are read before it.
  const renamed = { memos: [zp.encodeMemo({ id, ...alices, name: "bob" })], txid: copy, mined: 1010 };
  const resent = { memos: [zp.encodeMemo({ id, ...alices })], txid: late, mined: 1900 };
  for (const received of [
    [renamed, resent, honest],
    [honest, resent, renamed],
  ]) {
    const result = await zp.checkList({ petition: p, signatures: zp.collect(p, received, lib) }, world);
    assert.deepEqual(
      result.valid.map((v) => [v.name, v.txid]),
      [["alice", real]],
    );
    assert.deepEqual(reasons(result), ["bob: the signature is not by the holder of the name"]);
  }
});

test("the registry is never told which name is checked", async () => {
  const events = Array.from({ length: 501 }, (_, i) => ({
    id: i + 1,
    name: i ? `name${i}` : "alice",
    action: "claim",
    address: alice.address,
    height: 900,
  }));
  const bodies = [];
  const server = async (_url, { body }) => {
    bodies.push(body);
    const { params } = JSON.parse(body);
    return {
      ok: true,
      json: async () => ({
        result: { total: events.length, events: events.slice(params.offset, params.offset + params.limit) },
      }),
    };
  };
  const { eventsOf } = zp.registry("test", server);
  const [alices, last, nobody] = await Promise.all([eventsOf("alice"), eventsOf("name500"), eventsOf("secretname")]);
  assert.deepEqual([alices.length, last.length, nobody.length], [1, 1, 0]);
  assert.equal(bodies.length, 2);
  assert.ok(!bodies.join().includes("alice") && !bodies.join().includes("secretname"));
});

test("the page and the wallet have words for every reason", () => {
  const source = readFileSync(new URL("../petition.mjs", import.meta.url), "utf8");
  const given = [...source.matchAll(/reject\("([^"]+)"\)|reason: "([^"]+)"/g)].map((m) => m[1] ?? m[2]);
  assert.equal(new Set(given).size, 9);
  assert.deepEqual(new Set(given), new Set(Object.keys(REASONS)));
  const wallet = readFileSync(new URL("../../src/components/petitions/reasons.ts", import.meta.url), "utf8");
  for (const reason of given) assert.ok(wallet.includes(`"${reason}":`) || wallet.includes(`  ${reason}:`), reason);
  for (const words of [...Object.values(REASONS), ...Object.values(TEXTS)])
    assert.ok(words.length === 3 && words.every(Boolean));
  const page = readFileSync(new URL("../web/index.html", import.meta.url), "utf8");
  for (const [, key] of page.matchAll(/data-t="([^"]+)"/g)) assert.ok(TEXTS[key], key);
});

test("the two files on the checking page are what their buttons say", async () => {
  const open = (name) => JSON.parse(readFileSync(new URL(`../web/${name}`, import.meta.url)));
  const made = open("example.json");
  const sample = { lib, eventsOf: async (name) => made.registry[name] ?? [] };
  const result = await zp.checkList(made, sample);
  assert.equal(result.author, true);
  assert.deepEqual(
    result.valid.map((v) => v.name),
    ["alice", "bob", "carol"],
  );
  assert.deepEqual(reasons(result), [
    "dana: the signature is not by the holder of the name",
    "erlan: sent too late",
    "aigul: nobody held this name then",
    "bob: this name has already signed",
  ]);
  // The real one. These are the two lines of the testnet registry that it depends on, as of 18 December 2026.
  const real = open("almaty-meetup.json");
  const registered = {
    almatymeetup: { id: 16, action: "claim", address: real.petition.collect, height: 4756701 },
    astanavoter: {
      id: 15,
      action: "claim",
      address:
        "utest13f9c2252m6mjqc0yc4m4vhtrqupnp2edy9qj37crawasjnwyfumpajup7khnf6ycctqyhfd94vnfwwuht2l2g9hc03wr3l4d8gt3d6nx",
      height: 4756439,
    },
  };
  const eventsOf = async (name) => (registered[name] ? [registered[name]] : []);
  const checked = await zp.checkList(real, { lib, eventsOf });
  assert.deepEqual(
    [checked.author, checked.valid.map((v) => v.name), checked.rejected],
    [true, ["almatymeetup", "astanavoter"], []],
  );
  // One changed word, and nothing fits any more.
  const changed = { ...real, petition: { ...real.petition, text: real.petition.text.replace("a free", "a paid") } };
  const tampered = await zp.checkList(changed, { lib, eventsOf });
  assert.deepEqual([tampered.author, tampered.valid.length, tampered.rejected.length], [false, 0, 2]);
});

test("strange values in a list cannot stop the honest signatures from being counted", async () => {
  const honest = sign("alice", alice, 1005);
  const trap = { toString: 1 };
  const strange = [
    null,
    "text",
    {},
    { ...honest, name: ["alice"] },
    { ...honest, name: trap },
    { ...honest, height: "1005" },
    { ...honest, height: trap },
    { ...honest, sig: trap },
    { ...honest, mined: trap },
    { ...honest, txid: "not a txid" },
  ];
  const result = await zp.checkList({ petition: p, author: trap, signatures: [...strange, honest] }, world);
  assert.deepEqual(
    result.valid.map((v) => v.name),
    ["alice"],
  );
  assert.equal(result.author, false);
  assert.equal(result.rejected.length, strange.length);
  assert.ok(result.rejected.every((r) => r.reason === "malformed" && typeof r.name === "string"));
  for (const entry of strange.slice(2)) assert.doesNotThrow(() => zp.signatureKey(entry));
  for (const creator of [["alice"], trap, undefined]) assert.throws(() => zp.petition({ ...fields, creator }));
});

test("a petition with bad fields is refused", () => {
  for (const change of [
    { title: "" },
    { title: undefined },
    { title: 12345 },
    { title: ["Trees"] },
    { title: "x".repeat(121) },
    { text: "" },
    { text: undefined },
    { text: { toString: () => "Plant." } },
    { creator: "Alice!" },
    { closes: 1000 },
    { network: "regtest" },
    { collect: "u1main" },
  ])
    assert.throws(() => zp.petition({ ...fields, ...change }));
  // Copying through Windows must not change the id.
  assert.equal(zp.petitionId(zp.petition({ ...fields, text: fields.text.replace("\n", "\r\n") }), lib), id);
});

test("an unconfirmed author cannot produce a public total even for valid signatures", async () => {
  const signatures = [sign("alice", alice, 1000)];
  const result = await zp.checkList({ petition: p, signatures }, world);
  assert.deepEqual([result.authorState, result.count, result.valid.length], ["invalid", null, 1]);
  const author = zp.signAuthor(p, alice.ufvk, lib);
  const ok = await zp.checkList({ petition: p, signatures, author }, world);
  assert.deepEqual([ok.authorState, ok.count], ["verified", 1]);
});

test("unknown formats, incomplete pagination and over-limit lists are not accepted", async () => {
  assert.throws(() => zp.petition({ ...p, v: 2 }), /version/);
  await assert.rejects(zp.checkList({ petition: p, signatures: Array(zp.MAX_SIGNATURES + 1) }, world), /size/);
  const event = { ...claim(alice, 900), name: "alice" };
  for (const result of [
    { events: [], total: 5 },
    { events: [event, event], total: 2 },
    { events: [event], total: 1000000 },
  ]) {
    const server = async () => ({ ok: true, json: async () => ({ result }) });
    await assert.rejects(zp.registry("test", server).eventsOf("alice"), /registry/);
  }
});
