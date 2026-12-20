// The whole list of Zcash Names, for screens that need to know what an address is called.
//
// The main process keeps the list and hands it over complete, so finding the names of an address is a lookup
// in memory: nobody is asked about the people this wallet pays.
//
// Only screens about names (Names, Petitions) download the list, with `{ download: true }`. Every other
// screen (History, Dashboard, Send confirmation) uses the list those screens left behind, if any, and never
// contacts the registry: those requests do not go through the mixnet.
import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ContextApp } from "../context/ContextAppState";
import { ServerChainNameEnum } from "../components/appstate";
import { ipcRenderer } from "../electronBridge";

export type ZnsName = { name: string; address: string; expiresAt: string };

const REFRESH_MS = 30 * 1000;
const NONE: ReadonlyMap<string, string[]> = new Map();
/** Kept between screens, so a list opens with its names in place. */
const lists = new Map<ServerChainNameEnum, ZnsName[]>();

const byAddress = (names: ZnsName[]): ReadonlyMap<string, string[]> => {
  const found = new Map<string, string[]>();
  for (const { name, address } of names) found.set(address, [...(found.get(address) ?? []), name]);
  return found;
};

export type ZnsNames = {
  /** Every registered name; null until the list has arrived. */
  names: ZnsName[] | null;
  /** The latest download failed: the names may be out of date. */
  failed: boolean;
  /** "alice.zec", or "alice.zec +2" for an address with three names. Empty when it has none. */
  nameOf: (address?: string) => string;
};

export function useZnsNames({ download = false }: { download?: boolean } = {}): ZnsNames {
  const { currentWallet } = useContext(ContextApp);
  const chain = currentWallet?.chain_name;
  const [names, setNames] = useState<ZnsName[] | null>(chain ? (lists.get(chain) ?? null) : null);
  const [failed, setFailed] = useState<boolean>(false);

  useEffect(() => {
    setNames(chain ? (lists.get(chain) ?? null) : null);
    setFailed(false);
    if (!download || !chain || chain === ServerChainNameEnum.regtestChainName) return;
    let cancelled = false;
    const refresh = async () => {
      const answer = await ipcRenderer.invoke("zns:names", chain).catch(() => null);
      if (cancelled) return;
      if (answer?.ok) {
        lists.set(chain, answer.names);
        setNames(answer.names);
      }
      setFailed(!answer?.ok);
    };
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [chain, download]);

  const index = useMemo(() => (names ? byAddress(names) : NONE), [names]);
  const nameOf = useCallback(
    (address?: string): string => {
      const found = address ? index.get(address) : undefined;
      if (!found) return "";
      return found.length === 1 ? `${found[0]}.zec` : `${found[0]}.zec +${found.length - 1}`;
    },
    [index],
  );
  return { names, failed, nameOf };
}

/** Test-only: forget every list. */
export const _clearZnsNamesForTests = (): void => lists.clear();
