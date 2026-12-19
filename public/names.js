// Zcash Names, looked up on this computer.
//
// zcashname-sdk downloads the whole list of names and refreshes it every 30 seconds, the same request from
// every client. Finding the address of a name, or the names of an address, then needs no request at all, so
// the registry never learns who this wallet pays. The SDK's own `reverseLookup`, `resolveNameOnServer` and
// `events({ name })` do tell it, and must not be used here.

const NETWORKS = { main: "mainnet", test: "testnet" };
const NAME = /^[a-z0-9]{1,63}$/;
const LOOKUP_TIMEOUT_MS = 8000;
const REQUEST_TIMEOUT_MS = 15000;

// Two exchanges the mint asks as well (zns-mint, pricing.rs).
const PRICE_SOURCES = [
  [
    "https://api.kraken.com/0/public/Trades?pair=XZECZUSD&count=1",
    (j) => {
      const trade = j.result.XZECZUSD.at(-1);
      return [trade[0], trade[2] * 1000];
    },
  ],
  ["https://api.exchange.coinbase.com/products/ZEC-USD/ticker", (j) => [j.price, Date.parse(j.time)]],
];

const withDeadline = async (promise, ms) => {
  let timer;
  const deadline = new Promise((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("The name list did not arrive in time.")), ms);
  });
  try {
    return await Promise.race([promise, deadline]);
  } finally {
    clearTimeout(timer);
  }
};

function createNames({
  loadSdk = () => require("zcashname-sdk"),
  fetchImpl = (...args) => fetch(...args),
  timeoutMs = LOOKUP_TIMEOUT_MS,
} = {}) {
  const books = new Map();

  /** The list of one network, or null where there are no names (regtest). */
  function book(chain) {
    const network = Object.hasOwn(NETWORKS, chain) ? NETWORKS[chain] : null;
    if (!network) return null;
    if (!books.has(chain)) {
      const { ZNS } = loadSdk();
      books.set(chain, { client: new ZNS({ network, timeout: REQUEST_TIMEOUT_MS }), checked: null });
    }
    return books.get(chain);
  }

  /** The registration of `name` or null. Throws when there is no list that can be trusted. */
  async function find(entry, name) {
    // One check per run that this endpoint serves the registry this SDK knows. A failed one is tried again.
    entry.checked ??= entry.client.verify().catch((error) => {
      entry.checked = null;
      throw error;
    });
    const [registration] = await withDeadline(Promise.all([entry.client.resolveName(name), entry.checked]), timeoutMs);
    return registration;
  }

  async function resolve(name, chain) {
    if (typeof name !== "string" || !NAME.test(name)) return { ok: false, reason: "invalid-name" };
    const entry = book(chain);
    if (!entry) return { ok: false, reason: "unsupported-chain" };
    try {
      const registration = await find(entry, name);
      return registration ? { ok: true, address: registration.address } : { ok: false, reason: "not-found" };
    } catch {
      return { ok: false, reason: "network" };
    }
  }

  /** Every name with its address: what the renderer needs to find the names of an address by itself. */
  async function all(chain) {
    const entry = book(chain);
    if (!entry) return { ok: false, reason: "unsupported-chain" };
    try {
      await find(entry, "a"); // waits for the first download; which name is asked does not matter
      return {
        ok: true,
        names: [...entry.client.names.values()].map(({ name, address, expiresAt }) => ({ name, address, expiresAt })),
      };
    } catch {
      return { ok: false, reason: "network" };
    }
  }

  /** Is the name free, and what does a year cost? */
  async function quote(name, chain) {
    const found = await resolve(name, chain);
    if (!found.ok && found.reason !== "not-found") return found;
    return { ok: true, available: !found.ok, usdPerYear: loadSdk().annualUsd(name) };
  }

  let latestRate;
  /** Re-check the reviewed name and price immediately before handing off to Send. */
  async function claim(request) {
    const { name, chain, address } = request ?? {};
    if (chain !== "test") return { ok: false, reason: "test-only" };
    const quoted = await quote(name, chain);
    if (!quoted.ok) return quoted;
    if (!quoted.available) return { ok: false, reason: "taken" };
    if (typeof address !== "string" || !address.startsWith("utest1")) return { ok: false, reason: "invalid-address" };
    if (
      !latestRate ||
      latestRate.fetchedAt !== request.fetchedAt ||
      latestRate.expiresAt <= Date.now() ||
      latestRate.fetchedAt > Date.now() ||
      quoted.usdPerYear !== request.usd
    )
      return { ok: false, reason: "expired" };
    const { buildClaimMemo, ZNS_NETWORKS } = loadSdk();
    try {
      return {
        ok: true,
        to: ZNS_NETWORKS[NETWORKS[chain]].treasuryAddress,
        memo: buildClaimMemo({ name, ua: address, term: { years: 1 } }),
        usd: quoted.usdPerYear,
        usdPerZec: latestRate.usdPerZec,
      };
    } catch {
      return { ok: false, reason: "invalid-address" };
    }
  }

  /** Consent is explicit. A disconnected exchange or a stale/outlying trade is not a price. */
  async function rate() {
    latestRate = undefined;
    try {
      const [a, b] = await Promise.all(
        PRICE_SOURCES.map(async ([url, read]) => {
          const response = await fetchImpl(url, {
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            redirect: "error",
            credentials: "omit",
          });
          if (!response.ok) throw Error();
          const [raw, time] = read(await response.json());
          const price = Number(raw);
          if (!(price > 1 && price < 1_000_000) || !Number.isFinite(time)) throw Error();
          return { price, time };
        }),
      );
      const now = Date.now();
      if ([a, b].some(({ time }) => now - time > 300000 || time - now > 30000)) return { ok: false, reason: "stale" };
      if (Math.max(a.price, b.price) / Math.min(a.price, b.price) > 1.05) return { ok: false, reason: "spread" };
      latestRate = {
        usdPerZec: (a.price + b.price) / 2,
        fetchedAt: now,
        expiresAt: Math.min(now + 60000, a.time + 300000, b.time + 300000),
      };
      return { ok: true, ...latestRate };
    } catch {
      return { ok: false, reason: "network" };
    }
  }

  return { resolve, all, quote, claim, rate };
}

module.exports = { createNames };
