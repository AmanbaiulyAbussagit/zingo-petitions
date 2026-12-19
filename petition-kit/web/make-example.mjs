// node web/make-example.mjs
// Writes web/example.json: a petition with made-up names, three honest signatures and four that must not count.
import { readFileSync, writeFileSync } from "node:fs";
import init, * as lib from "../pkg/namesig.js";
import * as zp from "../petition.mjs";

await init({ module_or_path: readFileSync(new URL("../pkg/namesig_bg.wasm", import.meta.url)) });
const { alice, bob, carol } = JSON.parse(readFileSync(new URL("../test/wallets.json", import.meta.url)));
const petition = zp.petition({
  network: "test",
  title: "Accept ZEC in the campus café",
  text: "We are students of the university. We ask the café to accept Zcash next to cards.\nEach signature belongs to the holder of a Zcash name.",
  creator: "alice",
  collect: alice.address,
  opens: 1000,
  closes: 2000,
});
const sign = (name, { address, ufvk }, height) => {
  const { id, ...signature } = zp.signPetition({ petition, name, address, height, ufvk }, lib);
  return signature;
};
const claim = ({ address }, height) => [{ id: 1, action: "claim", address, height }];
const list = {
  petition,
  author: zp.signAuthor(petition, alice.ufvk, lib),
  signatures: [
    sign("alice", alice, 1005),
    sign("bob", bob, 1010),
    sign("carol", carol, 1200),
    // Bob again.
    sign("bob", bob, 1500),
    // Carol's signature under a name of somebody else.
    { ...sign("carol", carol, 1300), name: "dana" },
    // Signed at block 1350, but it reached the chain at block 1600.
    { ...sign("erlan", bob, 1350), mined: 1600 },
    // Signed fifty blocks before the name was bought.
    sign("aigul", carol, 1400),
  ],
  registry: {
    alice: claim(alice, 900),
    bob: claim(bob, 950),
    carol: claim(carol, 1100),
    dana: claim(alice, 980),
    erlan: claim(bob, 990),
    aigul: claim(carol, 1450),
  },
};
writeFileSync(new URL("./example.json", import.meta.url), `${JSON.stringify(list, null, 2)}\n`);
