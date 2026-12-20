// Zcash Names, looked up on this computer.
//
// zcashname-sdk downloads the whole list of names, the same request from every client. Finding the address
// of a name, or the names of an address, then needs no request at all, so the registry never learns who this
// wallet pays. The SDK's own `reverseLookup`, `resolveNameOnServer` and `events({ name })` do tell it, and
// must not be used here.
//
// The SDK client also downloads the list on construction and then every 30 seconds for ever, with no way to
// stop it. That would show the registry this computer's IP address every 30 seconds, outside the mixnet, for
// every wallet. So the client used here ignores those calls and downloads only when a lookup asks for it,
// and at most once per LIST_MAX_AGE_MS.

const NETWORKS = { main: "mainnet", test: "testnet" };
const NAME = /^[a-z0-9]{1,63}$/;
const LOOKUP_TIMEOUT_MS = 8000;
const REQUEST_TIMEOUT_MS = 15000;
const LIST_MAX_AGE_MS = 30_000;

/** The SDK's client, downloading only when `download()` is called. */
function onDemand(ZNS) {
  const sdkSync = ZNS.prototype.sync;
  return class OnDemandZNS extends ZNS {
    // Called by the SDK's constructor and by its never-ending 30-second timer: do nothing.
    sync() {}
    /** One download of the whole list (joined with one already running). Never rejects. */
    async download() {
      if (typeof sdkSync === "function") sdkSync.call(this);
      await this.syncing;
    }
  };
}

// One last trade per independent ZEC/USD market. Never use the local receipt time as a trade time.
const MAX_AGE_MS = 300_000;
const PRICE_TIMEOUT_MS = 6_000;
const PRICE_SOURCES = [
  {
    name: "Kraken",
    url: "https://api.kraken.com/0/public/Trades?pair=XZECZUSD&count=1",
    read: (j) => {
      const trade = j.result.XZECZUSD.at(-1);
      return [trade[0], trade[2] * 1000];
    },
  },
  {
    name: "Coinbase",
    url: "https://api.exchange.coinbase.com/products/ZEC-USD/ticker",
    read: (j) => [j.price, Date.parse(j.time)],
  },
  {
    name: "Gemini",
    url: "https://api.gemini.com/v1/trades/zecusd?limit_trades=1",
    read: ([trade]) => [trade.price, trade.timestampms],
  },
  {
    name: "Bitfinex",
    url: "https://api-pub.bitfinex.com/v2/trades/tZECUSD/hist?limit=1",
    read: ([trade]) => [trade[3], trade[1]],
  },
];

async function fetchTrade({ name, url, read }, fetchImpl) {
  const signal = AbortSignal.timeout(PRICE_TIMEOUT_MS);
  let response;
  try {
    response = await fetchImpl(url, { signal, redirect: "error", credentials: "omit" });
  } catch {
    return { name, status: "unavailable" };
  }
  if (!response.ok) return { name, status: "unavailable" };
  try {
    const [raw, time] = read(await response.json());
    const price = typeof raw === "string" ? Number(raw) : raw;
    if (!Number.isFinite(price) || price <= 1 || price >= 1_000_000 || !Number.isFinite(time) || time <= 0)
      return { name, status: "invalid" };
    return { name, price, time };
  } catch {
    return { name, status: signal.aborted ? "unavailable" : "invalid" };
  }
}

// Use the largest group whose extremes agree (not a chain of adjacent 5% steps).
// Prefer the tightest spread when equally many markets agree.
function agreeingGroup(fresh) {
  const sorted = [...fresh].sort((a, b) => a.price - b.price);
  let best = [];
  let bestSpread = Infinity;
  for (let low = 0; low < sorted.length - 1; low++) {
    for (let high = low + 1; high < sorted.length; high++) {
      const spread = sorted[high].price / sorted[low].price;
      if (spread > 1.05) break;
      const size = high - low + 1;
      if (size > best.length || (size === best.length && spread < bestSpread)) {
        best = sorted.slice(low, high + 1);
        bestSpread = spread;
      }
    }
  }
  return best;
}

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
      // Created on the first lookup of this network, never at start-up.
      const ZNS = onDemand(loadSdk().ZNS);
      books.set(chain, { client: new ZNS({ network, timeout: REQUEST_TIMEOUT_MS }), checked: null, fetchedAt: 0 });
    }
    return books.get(chain);
  }

  /** Download the list unless the last good one is younger than LIST_MAX_AGE_MS. */
  async function fresh(entry) {
    if (entry.client.names && Date.now() - entry.fetchedAt < LIST_MAX_AGE_MS) return;
    await entry.client.download();
    if (entry.client.names) entry.fetchedAt = Date.now();
  }

  /** The registration of `name` or null. Throws when there is no list that can be trusted. */
  async function find(entry, name) {
    // One check per run that this endpoint serves the registry this SDK knows. A failed one is tried again.
    entry.checked ??= entry.client.verify().catch((error) => {
      entry.checked = null;
      throw error;
    });
    const lookup = fresh(entry).then(() => entry.client.resolveName(name));
    const [registration] = await withDeadline(Promise.all([lookup, entry.checked]), timeoutMs);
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

  /** Only an explicit request may contact the exchanges. A failed refresh invalidates the last price. */
  async function rate() {
    latestRate = undefined;
    const trades = await Promise.all(PRICE_SOURCES.map((source) => fetchTrade(source, fetchImpl)));
    // Evaluate all timestamps together, after the slowest response.
    const now = Date.now();
    const fresh = [];
    const diagnostics = trades.map((trade) => {
      const { name, price, time } = trade;
      if (trade.status) return trade;
      if (time > now + 30_000) return { name, status: "future" };
      if (now - time > MAX_AGE_MS) return { name, status: "stale" };
      fresh.push(trade);
      return { name, status: "fresh", price };
    });
    const group = agreeingGroup(fresh);
    if (group.length < 2) {
      const expired = diagnostics.some(({ status }) => status === "stale" || status === "future");
      return { ok: false, reason: fresh.length >= 2 ? "spread" : expired ? "stale" : "network", diagnostics };
    }
    latestRate = {
      usdPerZec: group.reduce((sum, trade) => sum + trade.price, 0) / group.length,
      sources: fresh.filter((trade) => group.includes(trade)).map((trade) => trade.name),
      fetchedAt: now,
      // Expire at the first millisecond outside the inclusive 300 s trade window.
      expiresAt: Math.min(now + 60_000, ...group.map(({ time }) => Math.floor(time) + MAX_AGE_MS + 1)),
    };
    return { ok: true, ...latestRate };
  }

  return { resolve, all, quote, claim, rate };
}

module.exports = { createNames };
