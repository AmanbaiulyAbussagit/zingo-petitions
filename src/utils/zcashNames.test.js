/**
 * @jest-environment node
 *
 * The main process side of Zcash Names and petitions: public/names.js and public/petitions.js.
 */
const { createNames } = require("../../public/names");
const { createPetitions } = require("../../public/petitions");

const UA = "utest1alice";
const makeNames = ({ verify = async () => {}, list = [["alice", UA]], fetchImpl, timeoutMs } = {}) => {
  const asked = [];
  class ZNS {
    constructor(options) {
      this.options = options;
      this.names = new Map(list.map(([name, address]) => [name, { name, address, expiresAt: "0", extra: 1 }]));
    }
    verify = jest.fn(verify);
    async resolveName(name) {
      asked.push(name);
      return this.names.get(name) ?? null;
    }
  }
  const loadSdk = () => ({
    ZNS,
    annualUsd: (name) => (name.length >= 10 ? 18 : 100),
    buildClaimMemo: ({ name, ua, term }) => `ZNS:claim:${term.years}y:${name}:${ua}`,
    ZNS_NETWORKS: { testnet: { treasuryAddress: "utest1treasury" }, mainnet: { treasuryAddress: "u1treasury" } },
  });
  return { names: createNames({ loadSdk, fetchImpl, timeoutMs }), asked };
};

describe("names", () => {
  it("resolves a name from the list", async () => {
    const { names } = makeNames();
    expect(await names.resolve("alice", "test")).toEqual({ ok: true, address: UA });
    expect(await names.resolve("nobody", "test")).toEqual({ ok: false, reason: "not-found" });
  });

  it("refuses what is not a name and networks without names", async () => {
    const { names, asked } = makeNames();
    for (const bad of ["", "Alice", "a b", "a".repeat(64), null, {}])
      expect(await names.resolve(bad, "test")).toEqual({ ok: false, reason: "invalid-name" });
    expect(await names.resolve("alice", "regtest")).toEqual({ ok: false, reason: "unsupported-chain" });
    expect(await names.resolve("alice", "toString")).toEqual({ ok: false, reason: "unsupported-chain" });
    expect(asked).toEqual([]);
  });

  it("answers nothing from a registry that fails its check, and tries again", async () => {
    let calls = 0;
    const { names } = makeNames({
      verify: async () => {
        calls += 1;
        if (calls === 1) throw new Error("wrong key");
      },
    });
    expect(await names.resolve("alice", "test")).toEqual({ ok: false, reason: "network" });
    expect(await names.resolve("alice", "test")).toEqual({ ok: true, address: UA });
    await names.resolve("alice", "test");
    expect(calls).toBe(2);
  });

  it("does not wait for ever", async () => {
    const { names } = makeNames({ verify: () => new Promise(() => {}), timeoutMs: 10 });
    expect(await names.resolve("alice", "test")).toEqual({ ok: false, reason: "network" });
  });

  it("with the real SDK, contacts the registry only when a lookup asks, never on a timer", async () => {
    const { ZNS_NETWORKS } = require("zcashname-sdk");
    const methods = [];
    const realFetch = global.fetch;
    global.fetch = jest.fn(async (_url, { body }) => {
      const { method } = JSON.parse(body);
      methods.push(method);
      const result =
        method === "status"
          ? { viewing_key: ZNS_NETWORKS.testnet.viewingKey }
          : [{ name: "alice", address: UA, last_action: "claim", expires_at: "0" }];
      return { ok: true, json: async () => ({ result }) };
    });
    jest.useFakeTimers();
    const settle = async () => {
      for (let i = 0; i < 20; i++) await Promise.resolve();
    };
    try {
      const names = createNames();
      jest.advanceTimersByTime(120_000);
      await settle();
      expect(methods).toEqual([]); // nothing before the first lookup

      expect(await names.resolve("alice", "test")).toEqual({ ok: true, address: UA });
      expect(methods.sort()).toEqual(["resolve", "status"]);

      jest.advanceTimersByTime(120_000); // the SDK's own 30-second timer fires four times
      await settle();
      expect(methods).toHaveLength(2);

      expect(await names.all("test")).toMatchObject({ ok: true }); // list older than 30 s: one download
      expect(methods.filter((m) => m === "resolve")).toHaveLength(2);
      expect(await names.resolve("alice", "test")).toEqual({ ok: true, address: UA }); // fresh: none
      expect(methods.filter((m) => m === "resolve")).toHaveLength(2);
    } finally {
      jest.useRealTimers();
      global.fetch = realFetch;
    }
  });

  it("hands over the whole list with only what the screens use", async () => {
    const { names } = makeNames();
    expect(await names.all("test")).toEqual({ ok: true, names: [{ name: "alice", address: UA, expiresAt: "0" }] });
  });

  // Match by host and represent the native timestamp units of each exchange.
  const feed = (prices) => async (url) => {
    const host = new URL(url).hostname;
    const name = {
      "api.kraken.com": "Kraken",
      "api.exchange.coinbase.com": "Coinbase",
      "api.gemini.com": "Gemini",
      "api-pub.bitfinex.com": "Bitfinex",
    }[host];
    const entry = prices[name];
    if (entry === "down") throw new Error("unreachable");
    if (!entry) return { ok: false, status: 503 };
    const [price, age = 0] = entry;
    const time = Date.now() - age;
    const data = {
      Kraken: { result: { XZECZUSD: [[price, "0.5", time / 1000]] } },
      Coinbase: { price, time: new Date(time).toISOString() },
      Gemini: [{ timestampms: time, price }],
      Bitfinex: [[1234, time, -0.01, price]],
    };
    return { ok: true, json: async () => data[name] };
  };
  const quote = (prices) => makeNames({ fetchImpl: feed(prices) }).names.rate();
  it("only offers an available testnet name at a current, reviewed price", async () => {
    const { names } = makeNames({ fetchImpl: feed({ Kraken: [690], Coinbase: [700] }) });
    const rate = await names.rate();
    expect(rate).toMatchObject({ ok: true, usdPerZec: 695 });
    const req = { name: "almatyvoter", chain: "test", address: UA, usd: 18, fetchedAt: rate.fetchedAt };
    expect(await names.claim(req)).toEqual({
      ok: true,
      to: "utest1treasury",
      memo: `ZNS:claim:1y:almatyvoter:${UA}`,
      usd: 18,
      usdPerZec: 695,
    });
    for (const [change, reason] of [
      [{ name: "alice" }, "taken"],
      [{ chain: "main" }, "test-only"],
      [{ address: null }, "invalid-address"],
      [{ usd: 100 }, "expired"],
    ]) {
      expect(await names.claim({ ...req, ...change })).toEqual({ ok: false, reason });
    }
    const clock = jest.spyOn(Date, "now").mockReturnValue(rate.fetchedAt + 60001);
    try {
      expect(await names.claim(req)).toEqual({ ok: false, reason: "expired" });
    } finally {
      clock.mockRestore();
    }
  });
  it("still quotes from two agreeing markets without Coinbase or a fresh fourth price", async () => {
    const fetchImpl = jest.fn(feed({ Kraken: [690], Coinbase: "down", Gemini: [700], Bitfinex: [10, 301000] }));
    expect(await makeNames({ fetchImpl }).names.rate()).toMatchObject({
      ok: true,
      usdPerZec: 695,
      sources: ["Kraken", "Gemini"],
    });
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    for (const [, options] of fetchImpl.mock.calls) {
      expect(options).toMatchObject({ credentials: "omit", redirect: "error" });
      expect(options.signal).toBeDefined();
    }
  });

  it("can quote from Gemini and Bitfinex alone", async () => {
    expect(await quote({ Gemini: ["100"], Bitfinex: [105] })).toMatchObject({
      ok: true,
      usdPerZec: 102.5,
      sources: ["Gemini", "Bitfinex"],
    });
  });

  it("never quotes a single surviving market and invalidates the previous price", async () => {
    const prices = { Kraken: [700], Coinbase: [701] };
    const { names } = makeNames({ fetchImpl: feed(prices) });
    const previous = await names.rate();
    expect(previous.ok).toBe(true);
    prices.Coinbase = "down";
    expect(await names.rate()).toMatchObject({ ok: false, reason: "network" });
    expect(
      await names.claim({ name: "almatyvoter", chain: "test", address: UA, usd: 18, fetchedAt: previous.fetchedAt }),
    ).toEqual({ ok: false, reason: "expired" });
  });

  it("reports every unavailable, invalid and stale source separately", async () => {
    expect(await quote({ Kraken: [700], Coinbase: [700, 301000], Bitfinex: ["bad"] })).toEqual({
      ok: false,
      reason: "stale",
      diagnostics: [
        { name: "Kraken", status: "fresh", price: 700 },
        { name: "Coinbase", status: "stale" },
        { name: "Gemini", status: "unavailable" },
        { name: "Bitfinex", status: "invalid" },
      ],
    });
  });

  it("excludes outliers and never chains prices with extremes over 5% apart", async () => {
    expect(await quote({ Kraken: [100], Coinbase: [102], Gemini: [101], Bitfinex: [70] })).toMatchObject({
      ok: true,
      usdPerZec: 101,
      sources: ["Kraken", "Coinbase", "Gemini"],
    });
    expect(await quote({ Kraken: [100], Coinbase: [105], Gemini: [108] })).toMatchObject({
      ok: true,
      usdPerZec: 106.5,
      sources: ["Coinbase", "Gemini"],
    });
  });

  it("expires with the oldest included price, ignoring a stale fourth quote", async () => {
    const now = 1797700000000;
    const clock = jest.spyOn(Date, "now").mockReturnValue(now);
    try {
      const rate = await quote({ Kraken: [700, 299000], Gemini: [701], Bitfinex: [700, 300001] });
      expect(rate.ok).toBe(true);
      expect(rate.expiresAt).toBeGreaterThan(now);
      expect(rate.expiresAt).toBeLessThanOrEqual(now + 1001);
      expect((await quote({ Kraken: [700], Gemini: [700, 300000] })).ok).toBe(true);
      expect((await quote({ Kraken: [700], Gemini: [700, 300001] })).ok).toBe(false);
    } finally {
      clock.mockRestore();
    }
  });

  it("refuses missing, stale, future, malformed or divergent quotes", async () => {
    for (const [prices, reason] of [
      [{ Kraken: [100], Coinbase: [105.01] }, "spread"],
      [{ Kraken: [700, 301000], Coinbase: [700] }, "stale"],
      [{ Kraken: [700], Coinbase: [700, -50000] }, "stale"],
      [{ Kraken: [700], Coinbase: ["bad"] }, "network"],
      [{}, "network"],
    ]) {
      expect(await quote(prices)).toMatchObject({ ok: false, reason });
    }
  });
});

describe("petitions", () => {
  const PETITION = { network: "test", title: "T", creator: "alice", collect: UA };
  const AUTHOR = "author-viewkey";
  const setup = ({ owns = true, resolved = { ok: true, address: UA }, getChain } = {}) => {
    const rules = {
      petition: (p) => {
        if (!p.title) throw new Error("No title.");
        return p;
      },
      petitionId: () => "id1",
      registry: () => ({ tip: async () => 1000, eventsOf: async () => [] }),
      signPetition: ({ name, height, ufvk }) => ({ id: "id1", name, height, sig: `sig-${ufvk}` }),
      encodeMemo: (s) => `ZNP1:${s.name}:${s.sig}`,
      decodeMemo: (m) => !m.includes("bad"),
      BLOCKS_PER_DAY: 3456,
      // As petition-kit/petition.mjs: the wallet's height when its server answers, else the registry's.
      signingHeight: ({ chain, registryTip }) =>
        chain
          ? { height: chain.height, from: "wallet", registryBehind: Math.max(0, chain.height - registryTip) }
          : { height: registryTip, from: "registry", registryBehind: 0 },
      chainHeightOn: (_network, chain) => chain?.height,
      signAuthor: (p, ufvk) => `author-${ufvk}`,
      isSignature: (s) => typeof s === "string" && s.startsWith("author-"),
      authorState: jest.fn(async (_p, author) => (author === "author-viewkey" ? "verified" : "invalid")),
      signatureKey: ({ name, height, sig }) => `${name}:${height}:${sig}`,
      collect: () => [{ name: "bob", height: 1, sig: "s1", txid: "a".repeat(64) }],
      checkList: jest.fn(async ({ petition, signatures }) => ({
        id: "id1",
        petition,
        valid: signatures,
        rejected: [],
      })),
    };
    const lib = { owns: jest.fn(() => owns) };
    const petitions = createPetitions({
      names: { resolve: async () => resolved },
      getUfvk: async () => "viewkey",
      getChain,
      load: async () => ({ rules, lib }),
    });
    return { petitions, rules };
  };

  it("opens a petition now and closes it after the days asked for", async () => {
    const { petitions } = setup();
    const made = await petitions.create({ network: "test", title: "T", text: "x", creator: "alice", days: 3 });
    expect(made).toMatchObject({
      ok: true,
      id: "id1",
      author: "author-viewkey",
      petition: { collect: UA, opens: 1000, closes: 1000 + 3 * 3456 }, // a block every 25 seconds
    });
  });

  it("creates and signs only with a name of this wallet", async () => {
    const { petitions } = setup({ owns: false });
    const refusal = { ok: false, reason: "This wallet does not hold the name." };
    expect(await petitions.create({ network: "test", title: "T", creator: "alice", days: 1 })).toEqual(refusal);
    expect(await petitions.sign({ petition: PETITION, author: AUTHOR, name: "alice" })).toEqual(refusal);
    const gone = setup({ resolved: { ok: false, reason: "not-found" } }).petitions;
    expect((await gone.sign({ petition: PETITION, author: AUTHOR, name: "alice" })).reason).toBe(
      "Nobody holds this name.",
    );
  });

  it("puts the signature in the memo of a payment to the creator", async () => {
    const { petitions } = setup();
    expect(await petitions.sign({ petition: PETITION, author: AUTHOR, name: "bob" })).toEqual({
      ok: true,
      to: UA,
      memo: "ZNP1:bob:sig-viewkey",
      height: 1000,
      from: "registry",
      registryBehind: 0,
    });
  });

  it("names the height of the wallet's server when it answers, and the registry's when it does not", async () => {
    const ahead = setup({ getChain: async () => ({ height: 1040, network: "test" }) });
    expect(await ahead.petitions.sign({ petition: PETITION, author: AUTHOR, name: "bob" })).toMatchObject({
      ok: true,
      height: 1040,
      from: "wallet",
      registryBehind: 40,
    });
    const made = await ahead.petitions.create({ network: "test", title: "T", text: "x", creator: "alice", days: 1 });
    expect(made.petition.opens).toBe(1040);
    const offline = setup({
      getChain: async () => {
        throw new Error("no server");
      },
    });
    expect(await offline.petitions.sign({ petition: PETITION, author: AUTHOR, name: "bob" })).toMatchObject({
      height: 1000,
      from: "registry",
    });
    // The tally hands the chain's height to the rules, so a block that does not exist yet is refused there.
    await ahead.petitions.tally({ petition: PETITION, received: [] });
    expect(ahead.rules.checkList).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ tip: 1000, chainTip: 1040 }),
    );
  });

  it("does not sign for an author who did not sign", async () => {
    const { petitions } = setup();
    const refusal = { ok: false, reason: "The author is not confirmed." };
    expect(await petitions.sign({ petition: PETITION, name: "bob" })).toEqual(refusal);
    expect(await petitions.sign({ petition: PETITION, author: "author-other", name: "bob" })).toEqual(refusal);
  });

  it("reads a bare petition and a signed list, and refuses other files", async () => {
    const { petitions } = setup();
    expect(await petitions.read(JSON.stringify(PETITION))).toMatchObject({ author: "", signatures: [] });
    const list = { petition: PETITION, author: AUTHOR, signatures: [{ name: "bob" }] };
    expect(await petitions.read(JSON.stringify(list))).toMatchObject({ author: AUTHOR, signatures: [{ name: "bob" }] });
    expect(await petitions.read(JSON.stringify({ ...list, author: { toString: "x" } }))).toMatchObject({ author: "" });
    expect((await petitions.read("hello")).reason).toBe("This is not a petition file.");
    expect((await petitions.read("null")).ok).toBe(false);
  });

  it("counts a signature that came by memo and by file once", async () => {
    const { petitions } = setup();
    const signatures = [
      { name: "bob", height: 1, sig: "s1" },
      { name: "eve", height: 2, sig: "s2" },
      // Bob's signature copied under another name: rejected later, but it must not replace Bob's.
      { name: "mallory", height: 1, sig: "s1" },
    ];
    const { valid } = await petitions.tally({ petition: PETITION, received: [], signatures });
    expect(valid.map((v) => v.name)).toEqual(["bob", "eve", "mallory"]);
    // Bob's came in a memo this wallet saw; the others only in the file.
    expect(valid.map((v) => v.source)).toEqual(["wallet", "file", "file"]);
  });

  it("writes only the fields of a signature to a file", async () => {
    const { petitions } = setup();
    const signature = { name: "bob", height: 1, sig: "s1", txid: "not a txid", mined: 5, address: UA };
    const text = await petitions.serialize({ petition: PETITION, signatures: [signature] });
    expect(JSON.parse(text).signatures).toEqual([{ name: "bob", height: 1, sig: "s1", mined: 5 }]);
    expect(Object.keys(JSON.parse(text))).toEqual(["petition", "signatures"]);
    const signed = await petitions.serialize({ petition: PETITION, author: AUTHOR, signatures: [] });
    expect(JSON.parse(signed)).toEqual({ petition: PETITION, author: AUTHOR, signatures: [] });
    await expect(
      petitions.serialize({ petition: PETITION, signatures: [{ name: "bad", height: 1, sig: "" }] }),
    ).rejects.toThrow("Malformed");
  });
});
