// Two synthetic wallets, the actual Zingo petition handlers, and no external requests.
// This process has no connection to a wallet's userData or to live ZNS.
import { readFile, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { checkList, registry } from "../petition-kit/petition.mjs";
import init, * as lib from "../petition-kit/pkg/namesig.js";

const fixture = (path) => readFile(new URL(`../petition-kit/${path}`, import.meta.url));
const { createPetitions } = createRequire(import.meta.url)("../public/petitions.js");
const { alice, bob } = JSON.parse(await fixture("test/wallets.json"));
const holders = { alice, bob };
const events = Object.entries(holders).map(([name, { address }], i) => ({
  id: i + 1,
  name,
  address,
  action: "claim",
  height: 900,
}));
let tip = 999;
const local = async (_url, { body }) => {
  const { method } = JSON.parse(body);
  assert.ok(method === "status" || method === "events");
  const result = method === "status" ? { synced_height: tip } : { events, total: events.length };
  return { ok: true, json: async () => ({ result }) };
};
const wallet = (person) =>
  createPetitions({
    getUfvk: async () => person.ufvk,
    getChain: async () => ({ height: 1000, network: "test" }),
    names: { resolve: async (name) => ({ ok: true, address: holders[name].address }) },
  });

console.log("OFFLINE SIMULATION | synthetic ZNS and delivery | real WASM signatures");
const original = globalThis.fetch;
globalThis.fetch = local;
try {
  await init({ module_or_path: await fixture("pkg/namesig_bg.wasm") });
  const first = wallet(alice),
    second = wallet(bob);
  const made = await first.create({
    network: "test",
    title: "Host a Zcash meetup in Almaty",
    text: "Please host a free monthly workshop.",
    creator: "alice",
    days: 3,
  });
  assert.ok(made.ok, made.reason);
  console.log(`1. Alice created: ${made.petition.title}`);
  const opened = await second.read(await first.serialize(made));
  const sign = () => second.sign({ ...opened, name: "bob" });
  assert.equal((await sign()).reason, "Waiting for the opening block.");
  console.log(`2. Index at ${tip}, opens at ${made.petition.opens}: signing blocked.`);
  tip = 1000;
  const signed = await sign();
  assert.ok(signed.ok, signed.reason);
  assert.equal(signed.to, alice.address);
  console.log(`3. Index caught up. Bob signed: ${Buffer.byteLength(signed.memo)}-byte memo.`);
  const report = await first.tally({ ...made, received: [{ mined: 1000, memos: [signed.memo] }] });
  assert.equal(report.count, 1);
  const file = JSON.parse(await first.serialize({ ...made, signatures: report.valid }));
  if (process.argv.includes("--fixture")) {
    // Public example only: no viewing keys or wallet state are written.
    const data = { ...file, registry: { alice: [events[0]], bob: [events[1]] } };
    await writeFile(
      new URL("../petition-kit/web/workshop.json", import.meta.url),
      JSON.stringify(data, null, 2) + "\n",
    );
  }
  const verify = async (list) => {
    const { eventsOf, tip } = registry("test", local);
    return checkList(list, { lib, eventsOf, tip: await tip() });
  };
  const checked = await verify(file);
  assert.equal(checked.authorState, "verified");
  assert.equal(checked.valid[0].name, "bob");
  console.log(`4. Export checked: author ${checked.authorState}; ${checked.count} name counted.`);
  const replay = await verify({ ...file, signatures: file.signatures.concat(file.signatures) });
  assert.equal(replay.count, 1);
  assert.equal(replay.rejected.length, 1);
  console.log("5. Repeated signature rejected. Total remains one.");
  const edited = await verify({ ...file, petition: { ...file.petition, text: "Changed text" } });
  assert.equal(edited.count, null);
  assert.equal(edited.authorState, "invalid");
  console.log("6. Edited text: invalid author, no verified total.");
  console.log("PASS | No transaction was sent.");
} finally {
  globalThis.fetch = original;
}
