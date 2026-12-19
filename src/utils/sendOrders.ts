import { ToAddrClass } from "../components/appstate";

/** What a memo orders: a name, or a signature under a petition. The rest of such a memo changes with every try. */
const orderOf = (memo: string): string | undefined => /^(?:ZNS:claim|ZNP1:sign):[^:]*:[^:]*/.exec(memo)?.[0];

/**
 * What waits on the Send page once more payments arrive. They add up. But to order the same name or to sign the
 * same petition again replaces the try that was never sent, so that nobody pays for one thing twice.
 */
export const withIncoming = (waiting: ToAddrClass[], incoming: ToAddrClass[]): ToAddrClass[] => {
  const orders = new Set(incoming.map((to) => orderOf(to.memo)));
  orders.delete(undefined);
  return [...waiting.filter((to) => ToAddrClass.hasContent(to) && !orders.has(orderOf(to.memo))), ...incoming];
};
