import { ValueTransferClass, ValueTransferKindEnum, ValueTransferStatusEnum } from "../appstate";

/** The mint records a paid name within minutes. A name that is not there after an hour was refused. */
const WAIT_SECONDS = 60 * 60;

/** Added to the price: the rate may move before the mint sees the payment, and a short payment buys nothing. */
const MARGIN = 1.03;

/** The names this wallet paid for that the registry does not list yet. A memo that arrives from others says nothing. */
export function waitingClaims(
  transfers: ValueTransferClass[],
  registered: ReadonlySet<string>,
  nowSeconds: number,
): string[] {
  const waiting = new Set<string>();
  for (const vt of transfers) {
    if (vt.type !== ValueTransferKindEnum.sent || vt.status === ValueTransferStatusEnum.failed) continue;
    if (nowSeconds - vt.time > WAIT_SECONDS) continue;
    for (const memo of vt.memos ?? []) {
      const name = /^ZNS:claim:(?:\d{6}:)?(?:\d{1,2}y|forever):([a-z0-9]{1,63}):/.exec(memo)?.[1];
      if (name && !registered.has(name)) waiting.add(name);
    }
  }
  return [...waiting];
}

/** The payment for `usd`, in ZEC, rounded up to four decimals. */
export const priceInZec = (usd: number, usdPerZec: number): number =>
  Math.ceil(Number(((usd / usdPerZec) * MARGIN * 10000).toFixed(6))) / 10000;
