import React, { useContext, useEffect, useRef, useState } from "react";
import { FileUpIcon, PlusIcon, ScrollTextIcon } from "lucide-react";
import { ContextApp } from "../../context/ContextAppState";
import { ServerChainNameEnum } from "../appstate";
import { ipcRenderer } from "../../electronBridge";
import { useI18n } from "../../i18n/i18n";
import Screen from "../ui/Screen";
import { Card } from "../ui/Card";
import Button from "../ui/Button";
import AlertBanner from "../ui/AlertBanner";
import { EmptyState } from "../ui/EmptyState";
import ListRow from "../ui/ListRow";
import NewPetition from "./NewPetition";
import PetitionDetail from "./PetitionDetail";
import type { SavedPetition, SignatureType } from "./petitionTypes";
import { reasonText } from "./reasons";
import styles from "../names/Names.module.css";

type View = { kind: "list" } | { kind: "new" } | { kind: "open"; id: string };

/** Petitions signed by the holders of Zcash Names: write one, open one from a file, sign, collect. */
const Petitions: React.FC = () => {
  const { currentWallet } = useContext(ContextApp);
  return <WalletPetitions key={`${currentWallet?.chain_name}:${currentWallet?.id}`} />;
};

const WalletPetitions: React.FC = () => {
  const { t } = useI18n();
  const { currentWallet, readOnly } = useContext(ContextApp);
  const chain = currentWallet?.chain_name;
  /** Null until the settings are read: saving before that would drop what they hold. */
  const [saved, setSaved] = useState<SavedPetition[] | null>(null);
  const [view, setView] = useState<View>({ kind: "list" });
  const [error, setError] = useState<string>("");
  const fingerprint = useRef("");
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    if (chain !== "test" && chain !== "main") return;
    (async () => {
      const result = await ipcRenderer.invoke("petition:store", { chain }).catch(() => null);
      if (cancelled) return;
      if (!result?.ok) return setError("Storage unavailable.");
      fingerprint.current = result.fingerprint;
      setSaved(result.records);
    })();
    return () => {
      cancelled = true;
    };
  }, [chain]);

  const store = async (next: SavedPetition[], show: View) => {
    const result = await ipcRenderer
      .invoke("petition:store", { chain, fingerprint: fingerprint.current, value: next })
      .catch(() => null);
    if (!result?.ok) return setError("Storage unavailable.");
    setError("");
    setSaved(next);
    setView(show);
  };

  /** Keeps the petition, or adds the signatures a newer file brought to the one already kept. */
  const keep = async (incoming: SavedPetition) => {
    const all = saved ?? [];
    const old = all.find((p) => p.id === incoming.id);
    const before = old?.signatures ?? [];
    // The whole entry, not only `sig`: a copied signature under another name must not push out the real one.
    const key = (s: SignatureType) => JSON.stringify([s.name, s.height, s.sig, s.mined, s.txid]);
    const known = new Set(before.map(key));
    const author = incoming.author || old?.author;
    const merged = {
      ...incoming,
      author,
      signatures: [...before, ...incoming.signatures.filter((s) => !known.has(key(s)))],
    };
    if (merged.signatures.length > 5000) return setError("Invalid signature list size.");
    await store([merged, ...all.filter((p) => p.id !== incoming.id)], { kind: "open", id: incoming.id });
  };

  const openFile = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    if (file.size > 2_000_000) return setError("Invalid signature list size.");
    const answer = await file
      .text()
      .then((text) => ipcRenderer.invoke("petition:read", text))
      .catch(() => null);
    if (!answer?.ok) setError(answer?.reason ?? "This is not a petition file.");
    else if (answer.petition.network !== chain) setError(t("petitions.other-network"));
    else await keep({ id: answer.id, petition: answer.petition, author: answer.author, signatures: answer.signatures });
  };

  if (chain === ServerChainNameEnum.regtestChainName) {
    return (
      <Screen title={t("petitions.title")}>
        <Card>
          <EmptyState icon={ScrollTextIcon} title={t("names.regtest")} />
        </Card>
      </Screen>
    );
  }

  const open = view.kind === "open" ? saved?.find((p) => p.id === view.id) : undefined;
  const here = (saved ?? []).filter((p) => p.petition.network === chain);
  const back = (
    <Button variant="quiet" size="small" onClick={() => setView({ kind: "list" })}>
      {t("petitions.back")}
    </Button>
  );

  if (view.kind === "new") {
    return (
      <Screen title={t("petitions.new")} aside={back}>
        {!!error && <AlertBanner tone="danger">{reasonText(t, error)}</AlertBanner>}
        <NewPetition onCreated={keep} />
      </Screen>
    );
  }
  if (open) {
    return (
      <Screen title={t("petitions.title")} aside={back}>
        {!!error && <AlertBanner tone="danger">{reasonText(t, error)}</AlertBanner>}
        <PetitionDetail
          key={open.id}
          saved={open}
          onForget={() =>
            store(
              (saved ?? []).filter((p) => p.id !== open.id),
              { kind: "list" },
            )
          }
        />
      </Screen>
    );
  }
  return (
    <Screen title={t("petitions.title")}>
      <p className={styles.note}>{t("petitions.test-only")}</p>
      <p className={styles.note}>{t("names.direct-note")}</p>
      <div className={styles.actions}>
        {!readOnly && chain === "test" && (
          <Button variant="primary" icon={PlusIcon} disabled={!saved} onClick={() => setView({ kind: "new" })}>
            {t("petitions.new")}
          </Button>
        )}
        <Button variant="secondary" icon={FileUpIcon} disabled={!saved} onClick={() => fileInput.current?.click()}>
          {t("petitions.open-file")}
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          data-testid="petition-file"
          hidden
          onChange={(e) => {
            openFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {!!error && <AlertBanner tone="danger">{reasonText(t, error)}</AlertBanner>}
      <Card className={styles.column}>
        {here.length === 0 ? (
          <EmptyState icon={ScrollTextIcon} title={t("petitions.none-title")}>
            {t("petitions.none-text")}
          </EmptyState>
        ) : (
          here.map((p) => (
            <ListRow
              key={p.id}
              title={p.petition.title}
              subtitle={t("petitions.by", { name: `${p.petition.creator}.zec` })}
              onClick={() => setView({ kind: "open", id: p.id })}
            />
          ))
        )}
      </Card>
    </Screen>
  );
};

export default Petitions;
