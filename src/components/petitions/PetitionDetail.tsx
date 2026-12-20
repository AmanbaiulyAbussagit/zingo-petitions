import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { DownloadIcon, RefreshCwIcon } from "lucide-react";
import { ContextApp } from "../../context/ContextAppState";
import { ValueTransferClass, ValueTransferKindEnum, ValueTransferStatusEnum } from "../appstate";
import { ipcRenderer } from "../../electronBridge";
import routes from "../../constants/routes.json";
import { useI18n } from "../../i18n/i18n";
import { ZcashURITarget } from "../../utils/uris";
import { useZnsNames } from "../../utils/useZnsNames";
import { formatDateTime } from "../../utils/dates";
import { Card } from "../ui/Card";
import Button from "../ui/Button";
import AlertBanner from "../ui/AlertBanner";
import ListRow from "../ui/ListRow";
import Select from "../ui/Select";
import { StatusPill } from "../ui/Badge";
import { DetailList, DetailRow } from "../ui/DetailList";
import CopyInline from "../ui/CopyInline";
import type { SavedPetition, SignatureType, TallyType } from "./petitionTypes";
import { reasonText } from "./reasons";
import styles from "../names/Names.module.css";

const ARRIVES: ValueTransferKindEnum[] = [ValueTransferKindEnum.received, ValueTransferKindEnum.memoToSelf];

/** The petition memos that reached this wallet in a block: where signatures arrive. */
const receivedMemos = (transfers: ValueTransferClass[]) =>
  transfers
    .filter((vt) => ARRIVES.includes(vt.type) && vt.confirmations > 0 && vt.memos?.some((m) => m.startsWith("ZNP1:")))
    .map((vt) => ({ memos: vt.memos, txid: vt.txid, mined: vt.blockheight }));

/**
 * How many signatures of petition `id` reached this wallet but are not in a block yet. They are not checked: the
 * block a signature arrives in is part of its check.
 */
const memosOnTheWay = (transfers: ValueTransferClass[], id: string): number =>
  transfers.filter(
    (vt) =>
      ARRIVES.includes(vt.type) &&
      !(vt.confirmations > 0) &&
      vt.status !== ValueTransferStatusEnum.failed &&
      vt.memos?.some((m) => m.startsWith(`ZNP1:sign:${id}:`)),
  ).length;

const LEAVES: ValueTransferKindEnum[] = [ValueTransferKindEnum.sent, ValueTransferKindEnum.memoToSelf];
/** Blocks a signature has to arrive in: MAX_DELAY in petition-kit/petition.mjs. */
const MAX_DELAY = 100;
/** ZIP 218. Only for showing about when a petition closes: what counts is the block. */
const SECONDS_PER_BLOCK = 25;

/**
 * The names this wallet has sent a signature of this petition for, and whether that payment is in a block. Only its
 * own transfers say so: a memo that arrives can claim any name. A signature that came too late does not count, so
 * its name may sign again.
 */
const sentNames = (transfers: ValueTransferClass[], id: string): Map<string, boolean> => {
  const sent = new Map<string, boolean>();
  for (const vt of transfers) {
    if (!LEAVES.includes(vt.type) || vt.status === ValueTransferStatusEnum.failed) continue;
    for (const memo of vt.memos ?? []) {
      const [prefix, action, petition, name, height] = memo.split(":");
      if (prefix !== "ZNP1" || action !== "sign" || petition !== id) continue;
      const inBlock = vt.confirmations > 0;
      if (!inBlock || vt.blockheight <= Number(height) + MAX_DELAY) sent.set(name, inBlock || !!sent.get(name));
    }
  }
  return sent;
};

type PetitionDetailProps = { saved: SavedPetition; onForget: () => void };

/** One petition: its text, signing it, and the list of signatures for the wallet that collects them. */
const PetitionDetail: React.FC<PetitionDetailProps> = ({ saved, onForget }) => {
  const { t, language } = useI18n();
  const navigate = useNavigate();
  const { addressesUnified, valueTransfers, info, readOnly, setSendTo } = useContext(ContextApp);
  const { names, failed } = useZnsNames({ download: true });
  const { id, petition, author, signatures } = saved;

  const [tally, setTally] = useState<TallyType | null>(null);
  const [checking, setChecking] = useState<boolean>(false);
  const [picked, setPicked] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const [savedTo, setSavedTo] = useState<string>("");

  const addresses = useMemo(() => new Set(addressesUnified.map((a) => a.encoded_address)), [addressesUnified]);
  // As text, so a refreshed history with the same memos in it does not start another check.
  const received: string = useMemo(() => JSON.stringify(receivedMemos(valueTransfers)), [valueTransfers]);

  const lastCheck = useRef<number>(0);
  const check = useCallback(async () => {
    lastCheck.current += 1;
    const mine = lastCheck.current;
    setChecking(true);
    setTally(null);
    const request = { petition, author, received: JSON.parse(received), signatures };
    const answer = await ipcRenderer.invoke("petition:tally", request).catch(() => null);
    // A newer check knows more memos. An older one that answers after it must not take its place.
    if (mine !== lastCheck.current) return;
    setChecking(false);
    if (answer?.ok)
      setTally({
        author: answer.author,
        authorState: answer.authorState,
        valid: answer.valid,
        rejected: answer.rejected,
        pending: answer.pending ?? [],
        registryTip: answer.registryTip,
      });
    setError(answer?.ok ? "" : (answer?.reason ?? "The name registry did not answer."));
  }, [petition, author, received, signatures]);
  useEffect(() => {
    check();
  }, [check]);

  const waitingForIndex = tally?.authorState === "pending" || !!tally?.pending.length;
  useEffect(() => {
    if (!waitingForIndex) return;
    const timer = setTimeout(check, 30000);
    return () => clearTimeout(timer);
  }, [waitingForIndex, check]);

  const counted = new Set(tally?.valid.map((v) => v.name));
  const onTheWay = useMemo(() => memosOnTheWay(valueTransfers, id), [valueTransfers, id]);
  /** Where the block a signature arrived in comes from: this wallet's own view of the chain, or the file. */
  const arrival = (v: TallyType["valid"][number]) => {
    if (v.source === "wallet" && v.mined) return t("petitions.in-wallet", { n: v.mined });
    return v.mined ? t("petitions.in-file", { n: v.mined }) : t("petitions.in-file-unknown");
  };
  const sent = useMemo(() => sentNames(valueTransfers, id), [valueTransfers, id]);
  const mine = (names ?? []).filter((n) => addresses.has(n.address)).map((n) => n.name);
  const uncounted = mine.filter((n) => !counted.has(n));
  const own = uncounted.filter((n) => !sent.has(n));
  const list = (inBlock: boolean) =>
    uncounted
      .filter((n) => sent.get(n) === inBlock)
      .map((n) => `${n}.zec`)
      .join(", ");
  const [waiting, delivered] = [list(false), list(true)];
  const name = own.includes(picked) ? picked : (own[0] ?? "");
  const left = petition.closes - info.latestBlock;
  let closes: string = String(petition.closes);
  if (left < 0) closes = t("petitions.closed");
  else if (info.latestBlock > 0) {
    const date = formatDateTime(Date.now() / 1000 + left * SECONDS_PER_BLOCK, language);
    closes = t("petitions.block", { n: petition.closes, date });
  }

  const sign = async () => {
    setBusy(true);
    setError("");
    const answer = await ipcRenderer.invoke("petition:sign", { petition, author, name }).catch(() => null);
    setBusy(false);
    if (!answer?.ok) {
      setError(answer?.reason ?? "Storage unavailable.");
      return;
    }
    // The signature travels as the memo of a payment of nothing, through the usual confirmation.
    const payment = new ZcashURITarget(answer.to, 0, answer.memo);
    payment.label = t("petitions.send-label", { name: `${name}.zec` });
    payment.message = petition.title;
    setSendTo(payment);
    navigate(routes.SEND);
  };

  const save = async (list: SignatureType[], suffix: string) => {
    setSavedTo("");
    const answer = await ipcRenderer
      .invoke("petition:save", {
        list: { petition, author, signatures: list },
        suggestedName: `petition-${id.slice(0, 8)}${suffix}.json`,
      })
      .catch(() => ({ ok: false, reason: "Storage unavailable." }));
    if (answer?.ok) setSavedTo(answer.filePath);
    else if (answer && answer.reason !== "cancelled") setError(answer.reason);
  };

  return (
    <>
      <Card className={styles.column}>
        <h2 className={styles.heading}>{petition.title}</h2>
        <p className={styles.body}>{petition.text}</p>
        <DetailList>
          <DetailRow
            label={t("petitions.creator")}
            value={
              <>
                {petition.creator}.zec{" "}
                {tally?.author && <StatusPill tone="accent">{t("petitions.author-ok")}</StatusPill>}
              </>
            }
          />
          <DetailRow label={t("petitions.closes")} value={closes} />
          <DetailRow
            label={t("petitions.id")}
            mono
            value={
              <CopyInline value={id} display={`${id.slice(0, 8)}…${id.slice(-8)}`} label={t("petitions.id")} mono />
            }
          />
        </DetailList>
        {tally?.authorState === "pending" ? (
          <AlertBanner tone="warning">
            {t("petitions.author-pending")} {t("petitions.pending-note", { n: tally.registryTip ?? "?" })}
          </AlertBanner>
        ) : (
          tally?.author === false && <AlertBanner tone="danger">{t("petitions.author-bad")}</AlertBanner>
        )}
        <p className={styles.note}>{t("petitions.share-note")}</p>
        <div className={styles.actions}>
          <Button
            variant="secondary"
            size="small"
            disabled={!tally?.author}
            icon={DownloadIcon}
            onClick={() => save([], "")}
          >
            {t("petitions.save-file")}
          </Button>
          <Button variant="dangerText" size="small" onClick={onForget}>
            {t("petitions.forget")}
          </Button>
        </div>
      </Card>

      {!readOnly && petition.network === "test" && left >= 0 && tally?.author === true && (
        <Card className={styles.column}>
          <h2 className={styles.heading}>{t("petitions.sign-title")}</h2>
          {!!waiting && <p className={styles.body}>{t("petitions.sent", { names: waiting })}</p>}
          {!!delivered && <p className={styles.body}>{t("petitions.delivered", { names: delivered })}</p>}
          {names === null && failed && <p className={styles.note}>{t("names.offline")}</p>}
          {names !== null && own.length === 0 && (
            <p className={styles.note}>{t(mine.length > 0 ? "petitions.no-more-names" : "petitions.need-name")}</p>
          )}
          {own.length > 0 && (
            <>
              <Select
                label={t("petitions.sign-as")}
                value={name}
                onChange={(e) => setPicked(e.target.value)}
                options={own.map((n) => ({ value: n, label: `${n}.zec` }))}
              />
              <p className={styles.note}>{t("petitions.sign-note")}</p>
              <AlertBanner tone="warning">{t("petitions.key-note")}</AlertBanner>
              <div className={styles.actions}>
                <Button variant="primary" busy={busy} disabled={!tally} onClick={sign}>
                  {t("petitions.sign")}
                </Button>
              </div>
            </>
          )}
        </Card>
      )}

      {!!error && <AlertBanner tone="danger">{reasonText(t, error)}</AlertBanner>}
      {!!savedTo && <AlertBanner tone="info">{t("petitions.saved", { path: savedTo })}</AlertBanner>}

      {
        <Card className={styles.column}>
          {/* Before the first answer there is no count: "0" would be a verdict. */}
          <h2 className={styles.heading} aria-busy={!tally && checking}>
            {tally
              ? tally.author
                ? t("petitions.valid", { n: tally.valid.length })
                : t("petitions.no-total")
              : checking
                ? t("petitions.checking")
                : ""}
          </h2>
          {tally?.author &&
            tally.valid.map((v) => (
              <ListRow
                key={v.name}
                title={`${v.name}.zec`}
                subtitle={`${t("petitions.signed-at", { n: v.height })} · ${arrival(v)}`}
                trailing={<StatusPill tone="accent">{t("petitions.ok")}</StatusPill>}
              />
            ))}
          {!!tally?.pending.length && (
            <>
              <h3 className={styles.heading}>{t("petitions.pending", { n: tally.pending.length })}</h3>
              {tally.pending.map((r, i) => (
                <ListRow
                  key={`pending-${r.name}-${i}`}
                  title={`${r.name}.zec`}
                  subtitle={t("petitions.signed-at", { n: r.height })}
                  trailing={<StatusPill tone="warning">{t("petitions.reason-pending")}</StatusPill>}
                />
              ))}
              <p className={styles.note}>{t("petitions.pending-note", { n: tally.registryTip ?? "?" })}</p>
            </>
          )}
          {addresses.has(petition.collect) && onTheWay > 0 && (
            <p className={styles.note}>{t("petitions.on-the-way", { n: onTheWay })}</p>
          )}
          {tally?.rejected.map((r, i) => (
            <ListRow
              key={`${r.name}-${i}`}
              title={`${r.name}.zec`}
              subtitle={reasonText(t, r.reason)}
              trailing={<StatusPill tone="danger">{t("petitions.not-counted")}</StatusPill>}
            />
          ))}
          {tally?.author && (
            <p className={styles.note}>
              {t("petitions.proof", {
                seen: tally.valid.filter((v) => v.source === "wallet").length,
                n: tally.valid.length,
              })}
            </p>
          )}
          <p className={styles.note}>{t("petitions.tally-note")}</p>
          <div className={styles.actions}>
            <Button
              variant="primary"
              icon={DownloadIcon}
              disabled={!tally?.author || !tally.valid.length}
              onClick={() => save(tally?.valid ?? [], "-signed")}
            >
              {t("petitions.save-list")}
            </Button>
            <Button variant="quiet" icon={RefreshCwIcon} busy={checking} onClick={check}>
              {t("petitions.check-again")}
            </Button>
          </div>
        </Card>
      }
    </>
  );
};

export default PetitionDetail;
