// Name-holder petitions in the main process. The rules are in petition-kit/petition.mjs, which the public
// checking page uses too; this file adds the wallet: whose name it is, and the viewing key that signs.
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");

const KIT = path.join(__dirname, "..", "petition-kit");
/** A petition file is a few kilobytes, a list of thousands of signatures under a megabyte. */
const MAX_FILE_BYTES = 2_000_000;
const testnetOnly = (network) => {
  if (network !== "test") throw new Error("Testnet only.");
};

async function loadKit() {
  const [rules, lib, wasm] = await Promise.all([
    import(pathToFileURL(path.join(KIT, "petition.mjs")).href),
    import(pathToFileURL(path.join(KIT, "pkg", "namesig.js")).href),
    fs.promises.readFile(path.join(KIT, "pkg", "namesig_bg.wasm")),
  ]);
  await lib.default({ module_or_path: wasm });
  return { rules, lib };
}

/**
 * `getChain` answers { height, network } from the wallet's server: the chain tip the wallet sees. Signatures
 * name that height, not the registry's, which can lag behind the chain. Without it, the registry's height is used.
 */
function createPetitions({ names, getUfvk, getChain = async () => null, load = loadKit }) {
  let loading = null;
  const kit = () =>
    (loading ??= load().catch((error) => {
      loading = null;
      throw error;
    }));

  /** Answers { ok, ... } or { ok: false, reason } with a sentence: Electron would wrap a thrown error in its own words. */
  const answer = (run) => async (request) => {
    try {
      return { ok: true, ...(await run(request, await kit())) };
    } catch (error) {
      return { ok: false, reason: error.message };
    }
  };

  const parse = (raw, { rules, lib }) => {
    const petition = rules.petition(raw ?? {});
    return { petition, id: rules.petitionId(petition, lib) };
  };

  /** The chain as the wallet's server sees it, or null when the server did not answer. */
  const chain = () => getChain().catch(() => null);

  /** The height a signature made now names, from the wallet's server and the registry. */
  const heightNow = async (network, rules) => {
    const [seen, registryTip] = await Promise.all([
      chain(),
      rules
        .registry(network)
        .tip()
        .catch(() => undefined),
    ]);
    return rules.signingHeight({ network, chain: seen, registryTip });
  };

  const ownerOf = async (name, network) => {
    const found = await names.resolve(name, network);
    if (found.ok) return found.address;
    throw new Error(found.reason === "not-found" ? "Nobody holds this name." : "The name registry did not answer.");
  };

  return {
    /** A new petition, open from now for `days`, signed by its author. Signatures go to the address of that name. */
    create: answer(async ({ network, title, text, creator, days }, { rules, lib }) => {
      testnetOnly(network);
      if (![1, 3, 7, 30].includes(days)) throw new Error("Invalid duration.");
      const collect = await ownerOf(creator, network);
      const ufvk = await getUfvk();
      if (!lib.owns(ufvk, collect)) throw new Error("This wallet does not hold the name.");
      const { height: opens } = await heightNow(network, rules);
      const closes = opens + Math.round(Number(days) * rules.BLOCKS_PER_DAY);
      const made = parse({ network, title, text, creator, collect, opens, closes }, { rules, lib });
      return { ...made, author: rules.signAuthor(made.petition, ufvk, lib) };
    }),

    /** Reads the text of a petition file. */
    read: answer(async (text, loaded) => {
      if (typeof text !== "string" || Buffer.byteLength(text, "utf8") > MAX_FILE_BYTES)
        throw new Error("This is not a petition file.");
      let file;
      try {
        file = JSON.parse(text);
      } catch {
        throw new Error("This is not a petition file.");
      }
      const { petition, id } = parse(file?.petition ?? file, loaded);
      const signatures = file?.signatures ?? [];
      if (!Array.isArray(signatures) || signatures.length > loaded.rules.MAX_SIGNATURES)
        throw new Error("This is not a petition file.");
      const author = loaded.rules.isSignature(file?.author) ? file.author : "";
      return { petition, id, author, signatures: signatures.filter((s) => s && typeof s === "object") };
    }),

    /** Signs as `name`. Answers with the payment that carries the signature; nothing is sent here. */
    sign: answer(async ({ petition: raw, author, name }, { rules, lib }) => {
      const { petition } = parse(raw, { rules, lib });
      testnetOnly(petition.network);
      const { eventsOf, tip } = rules.registry(petition.network);
      // Re-check at the signing boundary. A previous tally, cached screen or caller cannot authorize a signature.
      const [registryTip, seen] = await Promise.all([tip(), chain()]);
      const { height, from, registryBehind } = rules.signingHeight({
        network: petition.network,
        chain: seen,
        registryTip,
      });
      const state = await rules.authorState(petition, author, { lib, eventsOf, tip: registryTip, chainTip: height });
      if (state === "pending") throw new Error("Waiting for the opening block.");
      if (state !== "verified") throw new Error("The author is not confirmed.");
      const address = await ownerOf(name, petition.network);
      const ufvk = await getUfvk();
      if (!lib.owns(ufvk, address)) throw new Error("This wallet does not hold the name.");
      const signature = rules.signPetition({ petition, name, address, height, ufvk }, lib);
      return { to: petition.collect, memo: rules.encodeMemo(signature), height, from, registryBehind };
    }),

    /**
     * Finds the signatures among the memos this wallet received and checks every one. A counted signature says
     * where it came from: "wallet" when this wallet found its memo in a block itself, "file" when only the
     * petition file says so (its `txid` and `mined` are then the claim of whoever wrote the file).
     */
    tally: answer(async ({ petition: raw, author, received, signatures = [] }, { rules, lib }) => {
      const { petition } = parse(raw, { rules, lib });
      const collected = rules.collect(petition, Array.isArray(received) ? received : [], lib);
      const known = new Set(collected.map(rules.signatureKey));
      const others = (Array.isArray(signatures) ? signatures : []).filter(
        (s) => s && typeof s === "object" && !known.has(rules.signatureKey(s)),
      );
      const { tip, eventsOf } = rules.registry(petition.network);
      const [registryTip, seen] = await Promise.all([tip(), chain()]);
      // A server on another network says nothing about this petition's chain.
      const chainTip = rules.chainHeightOn(petition.network, seen);
      const checked = await rules.checkList(
        { petition, author, signatures: [...collected, ...others] },
        { lib, eventsOf, tip: registryTip, chainTip },
      );
      const source = (s) => (known.has(rules.signatureKey(s)) ? "wallet" : "file");
      return {
        ...checked,
        valid: checked.valid.map((s) => ({ ...s, source: source(s) })),
        registryTip,
        chainTip,
      };
    }),

    /** The text of a petition file: the petition, its author's signature and the others, and nothing else. */
    serialize: async ({ petition: raw, author, signatures = [] } = {}) => {
      if (!Array.isArray(signatures)) throw new Error("Malformed signature.");
      const loaded = await kit();
      const { petition, id } = parse(raw, loaded);
      const list = signatures.map(({ name, height, sig, txid, mined }) => {
        if (!loaded.rules.decodeMemo(loaded.rules.encodeMemo({ id, name, height, sig })))
          throw new Error("Malformed signature.");
        return {
          name,
          height,
          sig,
          ...(/^[0-9a-f]{64}$/.test(txid) && { txid }),
          ...(Number.isSafeInteger(mined) && { mined }),
        };
      });
      const by = loaded.rules.isSignature(author) && { author };
      const data = `${JSON.stringify({ petition, ...by, signatures: list }, null, 2)}\n`;
      if (list.length > loaded.rules.MAX_SIGNATURES || Buffer.byteLength(data) > MAX_FILE_BYTES)
        throw new Error("Invalid signature list size.");
      return data;
    },
  };
}

module.exports = { createPetitions };
