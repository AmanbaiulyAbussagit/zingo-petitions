// Name-holder petitions for Zcash Names: the rules, without any user interface.
//
// The same file runs in the Electron main process (await import) and in the browser page.
// `lib` is the namesig WebAssembly module: { petition_id, sign, verify, owns }.
//
// A signature is a Schnorr signature by the shielded address the name points to. It travels to the creator as
// an encrypted memo. The creator publishes the list, and anyone can check it against the public name registry.
//
// A petition file: { petition, author, signatures: [{ name, height, sig, txid?, mined? }] }. `author` is the
// creator's own signature, so that nobody can write a petition in somebody else's name.

export const MAX_FILE_BYTES = 2_000_000;
export const MAX_SIGNATURES = 5000;
const MAX_EVENTS = 50000;
export const PREFIX = "ZNP1";
const NAME = /^[a-z0-9]{1,63}$/;
const ID = /^[0-9a-f]{32}$/;
const SIG = /^[A-Za-z0-9_-]{86}$/;
const TXID = /^[0-9a-f]{64}$/;
/** A signature must reach the chain within this many blocks (about 40 minutes) of the height it names. */
export const MAX_DELAY = 100;
/** Since NU7 there is a block every 25 seconds (ZIP 218). */
export const BLOCKS_PER_DAY = 3456;
/**
 * How far the wallet's server may be behind the name registry when a signature is made. Past this, the payment
 * that carries the signature could reach a block more than MAX_DELAY blocks after the height the signature names.
 */
export const SERVER_LAG = MAX_DELAY / 2;

// Only text: String(undefined) would turn a missing title into the word "undefined".
const clean = (text) => (typeof text === "string" ? text.normalize("NFC").replace(/\r\n?/g, "\n").trim() : "");
const isHeight = (value) => Number.isSafeInteger(value) && value > 0;
// A file can hold anything where a text belongs, and a pattern alone would accept ["alice"] for "alice".
const isName = (value) => typeof value === "string" && NAME.test(value);
export const isSignature = (value) => typeof value === "string" && SIG.test(value);

/** Checks the fields and returns the petition with nothing else in it. Throws a sentence a person can read. */
export function petition({ v = 1, network, title, text, creator, collect, opens, closes }) {
  if (v !== 1) throw new Error("Unsupported petition version.");
  const p = { v: 1, network, title: clean(title), text: clean(text), creator, collect, opens, closes };
  if (p.network !== "main" && p.network !== "test") throw new Error("Choose mainnet or testnet.");
  if (!p.title || p.title.length > 120) throw new Error("The title needs 1 to 120 characters.");
  if (!p.text || p.text.length > 4000) throw new Error("The text needs 1 to 4000 characters.");
  if (!isName(p.creator)) throw new Error("The creator needs a Zcash name.");
  if (typeof p.collect !== "string" || !p.collect.startsWith(p.network === "main" ? "u1" : "utest1"))
    throw new Error("The address for signatures must be a unified address on the same network.");
  if (!isHeight(p.opens) || !isHeight(p.closes) || p.closes <= p.opens)
    throw new Error("The petition must close after it opens.");
  return p;
}

/** One exact text for one petition: the key order and the spacing never change. */
export const canonical = (p) =>
  JSON.stringify([p.v, p.network, p.title, p.text, p.creator, p.collect, p.opens, p.closes]);

export const petitionId = (p, lib) => lib.petition_id(canonical(p));

const lines = (kind, { id, network, name, address, height }) =>
  [kind, `petition: ${id}`, `network: ${network}`, `name: ${name}`, `address: ${address}`, `height: ${height}`].join(
    "\n",
  );

/** The exact text a name holder signs. */
export const statement = (fields) => lines("Zcash name petition", fields);

/** What the author signs. Another first line, so that one kind of signature can never pass for the other. */
const authorStatement = (p, lib) =>
  lines("Zcash name petition, written by", {
    id: petitionId(p, lib),
    network: p.network,
    name: p.creator,
    address: p.collect,
    height: p.opens,
  });

/** The author's signature under a petition. `ufvk` is the viewing key behind `p.collect`. */
export const signAuthor = (p, ufvk, lib) => lib.sign(ufvk, p.collect, authorStatement(p, lib));

/** Check the opening height before consulting history: the last indexed owner may already have changed.
 * Only the bundled, offline examples run without an index height. */
export async function authorState(p, author, { lib, eventsOf, tip, chainTip }) {
  if (!isSignature(author) || !lib.verify(p.collect, authorStatement(p, lib), author)) return "invalid";
  if ((tip !== undefined && p.opens > tip) || (chainTip !== undefined && p.opens > chainTip)) return "pending";
  return holderAt(await eventsOf(p.creator), p.opens) === p.collect ? "verified" : "invalid";
}

const NETWORKS = { main: "main", mainnet: "main", test: "test", testnet: "test", regtest: "regtest" };

/**
 * The height a new signature (or a new petition) names: the chain tip of the wallet's server, `chain` =
 * { height, network }. The registry indexes names, and its synced height can lag behind the chain; a signature
 * that names an old height may reach its block more than MAX_DELAY blocks later and not count. The registry's
 * height is used only when the wallet's server did not answer.
 *
 * Returns { height, from: "wallet" | "registry", registryBehind }: how many blocks the registry has yet to index
 * before it can confirm the signature. Throws a sentence when a signature made now could not count.
 */
export function signingHeight({ network, chain, registryTip }) {
  const registry = isHeight(registryTip) ? registryTip : undefined;
  if (!chain || !isHeight(chain.height)) {
    if (registry === undefined)
      throw new Error("Neither the wallet's server nor the name registry gave a block height.");
    return { height: registry, from: "registry", registryBehind: 0 };
  }
  const on = NETWORKS[String(chain.network).toLowerCase()];
  if (chain.network !== undefined && on !== network)
    throw new Error("The wallet is on another network than the petition.");
  if (registry !== undefined && registry - chain.height > SERVER_LAG)
    throw new Error("The wallet's server is behind the chain. Choose another server, then sign.");
  return {
    height: chain.height,
    from: "wallet",
    registryBehind: Math.max(0, chain.height - (registry ?? chain.height)),
  };
}

/** The height of `chain` ({ height, network } from a wallet's server) when it is on `network`, else undefined. */
export const chainHeightOn = (network, chain) =>
  chain &&
  isHeight(chain.height) &&
  (chain.network === undefined || NETWORKS[String(chain.network).toLowerCase()] === network)
    ? chain.height
    : undefined;

/** Signs. `ufvk` stays in this process: only the signature leaves it. */
export function signPetition({ petition: p, name, address, height, ufvk }, lib) {
  const id = petitionId(p, lib);
  if (!isName(name)) throw new Error("Not a Zcash name.");
  if (!isHeight(height) || height < p.opens || height > p.closes) throw new Error("The petition is not open.");
  const sig = lib.sign(ufvk, address, statement({ id, network: p.network, name, address, height }));
  return { id, name, height, sig };
}

/** The memo that carries a signature. At most 200 of the 512 bytes a memo can hold. */
export const encodeMemo = ({ id, name, height, sig }) => [PREFIX, "sign", id, name, height, sig].join(":");

/** Reads a memo. Returns null for anything that is not a petition signature. */
export function decodeMemo(memo) {
  const parts = String(memo).replace(/\0+$/, "").trim().split(":");
  if (parts.length !== 6 || parts[0] !== PREFIX || parts[1] !== "sign") return null;
  const [, , id, name, heightText, sig] = parts;
  const height = /^[1-9]\d{0,9}$/.test(heightText) ? Number(heightText) : NaN;
  return ID.test(id) && NAME.test(name) && isHeight(height) && SIG.test(sig) ? { id, name, height, sig } : null;
}

/**
 * Who held the name at `height`, from the registry's history of that name.
 * `events`: [{ action, address, height, id }] in any order. Returns an address or null.
 */
export function holderAt(events, height) {
  const past = events.filter((e) => e.height <= height).sort((a, b) => a.height - b.height || a.id - b.id);
  const last = past.at(-1);
  return !last || last.action === "release" ? null : last.address;
}

/** Does an entry of a list have the fields of a signature, and nothing strange in them? */
const isEntry = (s) =>
  s !== null &&
  typeof s === "object" &&
  isName(s.name) &&
  isHeight(s.height) &&
  isSignature(s.sig) &&
  (s.mined === undefined || isHeight(s.mined)) &&
  (s.txid === undefined || (typeof s.txid === "string" && TXID.test(s.txid)));

/**
 * Checks a published list. Nothing in it is trusted: every signature is checked again, and the registry is
 * asked who held each name when it signed.
 *
 * `eventsOf(name)` returns the registry's history of a name. `tip` is the height the registry has indexed up
 * to: who held a name at a later height is not known yet, so such a signature is pending, neither counted nor
 * refused. `chainTip`, when the caller knows it from a chain server, is the current block height: a signature
 * that names a later block is refused.
 *
 * `mined` is the block the payment that carried a signature reached, as the collector reports it. It must be
 * between one block before the signature's height (the signer's server may be one block ahead of the collector's)
 * and MAX_DELAY blocks after it. Without `mined` the arrival is not checked.
 *
 * Returns { id, author: true or false, valid: [...], rejected: [{ name, height, reason }], pending: [same] }.
 */
export async function checkList({ petition: raw, author, signatures = [] }, { lib, eventsOf, tip, chainTip }) {
  if (!Array.isArray(signatures) || signatures.length > MAX_SIGNATURES) throw new Error("Invalid signature list size.");
  const p = petition(raw);
  const id = petitionId(p, lib);
  const valid = [];
  const rejected = [];
  const pending = [];
  const seen = new Set();
  // The earliest signature of a name counts; the order in the file does not matter.
  const ordered = signatures.filter(isEntry).sort((a, b) => a.height - b.height || (a.sig < b.sig ? -1 : 1));
  for (const { name, height, sig, mined, txid } of ordered) {
    const reject = (reason) => rejected.push({ name, height, reason });
    if (height < p.opens || height > p.closes) reject("signed while the petition was not open");
    else if (chainTip !== undefined && height > chainTip) reject("signed in the future");
    else if (mined !== undefined && mined < height - 1) reject("sent before the height it names");
    else if (mined !== undefined && mined > height + MAX_DELAY) reject("sent too late");
    else if (seen.has(name)) reject("this name has already signed");
    else if (tip !== undefined && height > tip)
      pending.push({ name, height, reason: "the name registry has not reached this height yet" });
    else {
      const address = holderAt(await eventsOf(name), height);
      if (!address) reject("nobody held this name then");
      else if (!lib.verify(address, statement({ id, network: p.network, name, address, height }), sig))
        reject("the signature is not by the holder of the name");
      else {
        seen.add(name);
        valid.push({ name, address, height, sig, ...(txid && { txid }), ...(mined && { mined }) });
      }
    }
  }
  for (const entry of signatures) {
    if (isEntry(entry)) continue;
    rejected.push({ name: isName(entry?.name) ? entry.name : "?", height: 0, reason: "malformed" });
  }
  // Keep signature diagnostics even if authorship fails, but never report an endorsed total in that case.
  const state = await authorState(p, author, { lib, eventsOf, tip, chainTip });
  return {
    id,
    petition: p,
    author: state === "verified",
    authorState: state,
    count: state === "verified" ? valid.length : null,
    valid,
    rejected,
    pending,
  };
}

/**
 * Two entries are the same signature only if all of this matches. Comparing `sig` alone would let anyone
 * remove a signature from the count by sending a copy of it under another name.
 */
export const signatureKey = ({ name, height, sig }) => JSON.stringify([name, height, sig]);

/**
 * Turns the memos a wallet received into a list. `received`: [{ memos, txid, mined }].
 * Memos about anything else, and signatures for other petitions, are left out.
 */
export function collect(p, received, lib) {
  const id = petitionId(p, lib);
  const signatures = new Map();
  for (const { memos, txid, mined } of received) {
    for (const memo of memos ?? []) {
      // Some wallets add a reply address on the lines below.
      const found = decodeMemo(String(memo).split("\n", 1)[0]);
      if (found?.id !== id) continue;
      const { name, height, sig } = found;
      // The first arrival counts: a copy that somebody sends again later must not make it look late.
      const before = signatures.get(signatureKey(found));
      if (!before || mined < before.mined) signatures.set(signatureKey(found), { name, height, sig, txid, mined });
    }
  }
  return [...signatures.values()];
}

const REGISTRY = { main: "https://light.zcash.me/zns-mainnet", test: "https://light.zcash.me/zns-testnet" };

/**
 * Asks the public registry. Any web page may do it: the server allows every origin.
 * The whole history is downloaded (bounded by MAX_EVENTS), so the registry never learns which names are being checked.
 */
export function registry(network, fetchImpl = fetch) {
  if (!Object.hasOwn(REGISTRY, network)) throw new Error("Unsupported registry network.");
  const call = async (method, params) => {
    const answer = await fetchImpl(REGISTRY[network], {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(15000),
      redirect: "error",
      credentials: "omit",
    });
    if (!answer.ok) throw new Error(`The name registry answered ${answer.status}.`);
    const { result, error } = await answer.json();
    if (error) throw new Error(`The name registry says: ${error.message}`);
    return result;
  };
  let history;
  const download = async () => {
    const byName = new Map();
    const ids = new Set();
    let total;
    for (let offset = 0; ; ) {
      const page = await call("events", { limit: 500, offset });
      total ??= page?.total;
      if (
        !Number.isSafeInteger(total) ||
        total < 0 ||
        total > MAX_EVENTS ||
        page.total !== total ||
        !Array.isArray(page.events) ||
        page.events.length > 500 ||
        page.events.length > total - offset ||
        (offset < total && !page.events.length)
      )
        throw new Error("Incomplete registry history.");
      for (const event of page.events) {
        // A changing page boundary must not turn a partial history into a positive verdict.
        if (
          !isHeight(event?.id) ||
          ids.has(event.id) ||
          !isHeight(event.height) ||
          !isName(event.name) ||
          !["claim", "update", "sale", "list", "auction", "delist", "release"].includes(event.action) ||
          (event.action !== "release" && typeof event.address !== "string")
        )
          throw new Error("Invalid registry event.");
        ids.add(event.id);
        if (!byName.has(event.name)) byName.set(event.name, []);
        byName.get(event.name).push(event);
      }
      offset += page.events.length;
      if (offset === total) return byName;
    }
  };
  return {
    tip: async () => {
      const height = (await call("status", {}))?.synced_height;
      // A text or a negative number would make every comparison with it false, and every height look known.
      if (!isHeight(height)) throw new Error("The name registry did not say how far it has indexed.");
      return height;
    },
    eventsOf: async (name) => {
      history ??= download();
      return (await history).get(name) ?? [];
    },
  };
}
