import React, { useContext, useMemo, useState } from "react";
import { ContextApp } from "../../context/ContextAppState";
import { ipcRenderer } from "../../electronBridge";
import { useI18n } from "../../i18n/i18n";
import { useZnsNames } from "../../utils/useZnsNames";
import { Card } from "../ui/Card";
import Button from "../ui/Button";
import AlertBanner from "../ui/AlertBanner";
import Select from "../ui/Select";
import TextField, { TextArea } from "../ui/TextField";
import type { SavedPetition } from "./petitionTypes";
import { reasonText } from "./reasons";
import styles from "../names/Names.module.css";

const DAYS = [1, 3, 7, 30];

const NewPetition: React.FC<{ onCreated: (petition: SavedPetition) => Promise<void> }> = ({ onCreated }) => {
  const { t } = useI18n();
  const { currentWallet, addressesUnified } = useContext(ContextApp);
  const { names } = useZnsNames({ download: true });
  const own = useMemo(() => {
    const addresses = new Set(addressesUnified.map((a) => a.encoded_address));
    return (names ?? []).filter((n) => addresses.has(n.address)).map((n) => n.name);
  }, [names, addressesUnified]);

  const [title, setTitle] = useState<string>("");
  const [text, setText] = useState<string>("");
  const [picked, setPicked] = useState<string>("");
  const [days, setDays] = useState<number>(3);
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const creator = picked || own[0] || "";

  const create = async () => {
    setBusy(true);
    setError("");
    const network = currentWallet?.chain_name;
    const answer = await ipcRenderer
      .invoke("petition:create", { network, title, text, creator, days })
      .catch(() => null);
    setBusy(false);
    if (answer?.ok)
      await onCreated({ id: answer.id, petition: answer.petition, author: answer.author, signatures: [] });
    else setError(answer?.reason ?? "Storage unavailable.");
  };

  return (
    <Card className={styles.column}>
      {names !== null && own.length === 0 && <AlertBanner tone="warning">{t("petitions.need-name")}</AlertBanner>}
      <TextField
        label={t("petitions.field-title")}
        value={title}
        maxLength={120}
        onChange={(e) => setTitle(e.target.value)}
      />
      <TextArea
        label={t("petitions.field-text")}
        value={text}
        rows={6}
        maxLength={4000}
        onChange={(e) => setText(e.target.value)}
      />
      <Select
        label={t("petitions.field-creator")}
        value={creator}
        onChange={(e) => setPicked(e.target.value)}
        options={own.map((n) => ({ value: n, label: `${n}.zec` }))}
      />
      <Select
        label={t("petitions.field-days")}
        value={String(days)}
        onChange={(e) => setDays(Number(e.target.value))}
        options={DAYS.map((d) => ({ value: String(d), label: t("petitions.days", { n: d }) }))}
      />
      <p className={styles.note}>{t("petitions.new-note")}</p>
      {!!error && <AlertBanner tone="danger">{reasonText(t, error)}</AlertBanner>}
      <div className={styles.actions}>
        <Button variant="primary" busy={busy} disabled={!title.trim() || !text.trim() || !creator} onClick={create}>
          {t("petitions.create")}
        </Button>
      </div>
    </Card>
  );
};

export default NewPetition;
