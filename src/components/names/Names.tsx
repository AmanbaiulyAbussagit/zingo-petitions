import React, { useContext, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AtSignIcon } from "lucide-react";
import { ContextApp } from "../../context/ContextAppState";
import { ServerChainNameEnum } from "../appstate";
import { ipcRenderer } from "../../electronBridge";
import routes from "../../constants/routes.json";
import { useI18n } from "../../i18n/i18n";
import { ZcashURITarget } from "../../utils/uris";
import { useZnsNames } from "../../utils/useZnsNames";
import { formatDateTime } from "../../utils/dates";
import Screen from "../ui/Screen";
import { Card } from "../ui/Card";
import TextField, { type FieldTone } from "../ui/TextField";
import Button from "../ui/Button";
import AlertBanner from "../ui/AlertBanner";
import { EmptyState } from "../ui/EmptyState";
import ListRow from "../ui/ListRow";
import { StatusPill } from "../ui/Badge";
import { DetailList, DetailRow } from "../ui/DetailList";
import { priceInZec, waitingClaims } from "./claims";
import styles from "./Names.module.css";

type Quote = { ok: true; available: boolean; usdPerYear: number } | { ok: false; reason: string };

type Rate = { usdPerZec: number; fetchedAt: number; expiresAt: number; sources: string[] };
type PriceCheck = { name: string } & (
  | { status: "fresh"; price: number }
  | { status: "unavailable" | "invalid" | "stale" | "future" }
);
type RateAnswer = ({ ok: true } & Rate) | { ok: false; reason: string; diagnostics: PriceCheck[] };

type NamesProps = {
  renameWallet: (id: number, alias: string) => Promise<void>;
};

/** Zcash Names: the ones this wallet holds, and buying a new one. */
const Names: React.FC<NamesProps> = ({ renameWallet }) => {
  const { t, language } = useI18n();
  const navigate = useNavigate();
  const { currentWallet, addressesUnified, valueTransfers, info, readOnly, setSendTo } = useContext(ContextApp);
  const { names, failed } = useZnsNames({ download: true });
  const chain = currentWallet?.chain_name;

  const [typed, setTyped] = useState<string>("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [rate, setRate] = useState<Rate | null>(null);
  useEffect(() => {
    if (!rate) return;
    const timer = setTimeout(() => setRate(null), Math.max(0, rate.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [rate]);
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<React.ReactNode>(null);

  const name = typed
    .trim()
    .toLowerCase()
    .replace(/\.(zec|zcash)$/, "");
  const full = `${name}.zec`;

  // Answered from the list on this computer, so asking on every keystroke tells nobody anything.
  useEffect(() => {
    setQuote(null);
    setError("");
    if (!name || !chain) return;
    let cancelled = false;
    (async () => {
      const answer: Quote | undefined = await ipcRenderer
        .invoke("zns:quote", name, chain)
        .catch(() => ({ ok: false as const, reason: "network" }));
      if (!cancelled && answer) setQuote(answer);
    })();
    return () => {
      cancelled = true;
    };
  }, [name, chain]);

  const own = useMemo(() => {
    const addresses = new Set(addressesUnified.map((a) => a.encoded_address));
    return (names ?? []).filter((n) => addresses.has(n.address));
  }, [names, addressesUnified]);
  const waiting = useMemo(
    () => (names ? waitingClaims(valueTransfers, new Set(names.map((n) => n.name)), Date.now() / 1000) : []),
    [names, valueTransfers],
  );

  const ordered: boolean = waiting.includes(name);

  // A cached wallet balance conversion has no trade timestamp. Never reuse it for payment.
  const usdPerZec = rate?.usdPerZec ?? 0;
  const usdPerYear: number = quote?.ok && quote.available && !ordered ? quote.usdPerYear : 0;
  const amount: number = usdPerYear > 0 && usdPerZec > 0 ? priceInZec(usdPerYear, usdPerZec) : 0;

  let tone: FieldTone = "neutral";
  let help: string = t("names.search-help");
  if (ordered) {
    help = t("names.waiting-text");
  } else if (quote?.ok) {
    tone = quote.available ? "valid" : "invalid";
    help = t(quote.available ? "names.free" : "names.taken", { name: full });
  } else if (quote) {
    tone = "invalid";
    help = t(quote.reason === "invalid-name" ? "names.invalid" : "names.offline");
  }

  const askPrice = async () => {
    setBusy(true);
    setError("");
    const answer: RateAnswer | null = await ipcRenderer.invoke("zns:rate").catch(() => null);
    if (answer?.ok && answer.expiresAt > Date.now()) {
      setRate(answer);
    } else {
      setRate(null);
      const failure = answer && !answer.ok ? answer : null;
      setError(
        <>
          {t(failure?.reason === "spread" ? "names.rate-spread" : "names.unsafe-rate")}
          {failure?.diagnostics?.map((check) => (
            <div key={check.name}>
              {check.name}:{" "}
              {check.status === "fresh" ? `$${check.price.toFixed(2)}/ZEC` : t(`names.rate-${check.status}`)}
            </div>
          ))}
        </>,
      );
    }
    setBusy(false);
  };

  const buy = async () => {
    setBusy(true);
    setError("");
    const address = addressesUnified[0]?.encoded_address;
    const answer = await ipcRenderer
      .invoke("zns:claim", {
        name,
        chain,
        address,
        usd: usdPerYear,
        fetchedAt: rate?.fetchedAt,
      })
      .catch(() => null);
    setBusy(false);
    if (!answer?.ok) {
      setRate(null);
      setError(
        answer?.reason === "taken"
          ? t("names.taken", { name: full })
          : t(answer?.reason === "expired" ? "names.unsafe-rate" : "names.offline"),
      );
      return;
    }
    if (
      !rate ||
      rate.expiresAt <= Date.now() ||
      answer.usd !== usdPerYear ||
      answer.usdPerZec !== usdPerZec ||
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      setRate(null);
      setError(t("names.unsafe-rate"));
      return;
    }
    const payment = new ZcashURITarget(answer.to, amount, answer.memo);
    payment.label = "Zcash Names";
    payment.message = full;
    setSendTo(payment);
    navigate(routes.SEND);
  };

  if (chain === ServerChainNameEnum.regtestChainName) {
    return (
      <Screen title={t("names.title")}>
        <Card>
          <EmptyState icon={AtSignIcon} title={t("names.regtest")} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen title={t("names.title")}>
      {failed && <AlertBanner tone="warning">{t("names.offline")}</AlertBanner>}
      <p className={styles.note}>{t("names.direct-note")}</p>

      <Card className={styles.column}>
        <h2 className={styles.heading}>{t("names.mine")}</h2>
        {own.length === 0 && waiting.length === 0 && (
          <EmptyState icon={AtSignIcon} title={t("names.none-title")}>
            {t("names.none-text")}
          </EmptyState>
        )}
        {own.map((n) => {
          const alias = `${n.name}.zec`;
          const until = Number(n.expiresAt);
          return (
            <ListRow
              key={n.name}
              title={alias}
              subtitle={until ? t("names.until", { date: formatDateTime(until, language) }) : t("names.forever")}
              trailing={
                currentWallet?.alias === alias ? (
                  <StatusPill tone="accent">{t("names.is-wallet-name")}</StatusPill>
                ) : (
                  <Button
                    variant="secondary"
                    size="small"
                    onClick={() => currentWallet && renameWallet(currentWallet.id, alias)}
                  >
                    {t("names.use")}
                  </Button>
                )
              }
            />
          );
        })}
        {waiting.map((n) => (
          <ListRow
            key={n}
            title={`${n}.zec`}
            subtitle={t("names.waiting-text")}
            trailing={<StatusPill tone="warning">{t("names.waiting")}</StatusPill>}
          />
        ))}
      </Card>

      <p className={styles.note}>{t("petitions.test-only")}</p>
      {!readOnly && chain === "test" && (
        <Card className={styles.column}>
          <h2 className={styles.heading}>{t("names.buy-title")}</h2>
          <TextField
            label={t("names.search")}
            placeholder="alice"
            disabled={busy}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            tone={tone}
            help={help}
            maxLength={70}
            spellCheck={false}
            autoComplete="off"
          />
          {usdPerYear > 0 && (
            <>
              <DetailList>
                <DetailRow label={t("names.price")} value={`$${usdPerYear}`} />
                {amount > 0 && <DetailRow label={t("names.to-pay")} value={`${amount} ${info.currencyName}`} />}
                <DetailRow
                  label={t("names.points-to")}
                  mono
                  stack
                  value={addressesUnified[0]?.encoded_address ?? "—"}
                />
              </DetailList>
              {rate && (
                <p className={styles.note}>
                  {t("names.rate-source", {
                    sources: rate.sources.join(" + "),
                    price: rate.usdPerZec.toFixed(2),
                    time: new Date(rate.fetchedAt).toLocaleTimeString(language),
                  })}
                </p>
              )}
              <p className={styles.note}>{t("names.public-note")}</p>
              <p className={styles.note}>{amount > 0 ? t("names.pay-note") : t("names.price-note")}</p>
              <div className={styles.actions}>
                {amount > 0 ? (
                  <Button variant="primary" busy={busy} disabled={!addressesUnified[0]} onClick={buy}>
                    {t("names.buy")}
                  </Button>
                ) : (
                  <Button variant="primary" busy={busy} onClick={askPrice}>
                    {t("names.ask-price")}
                  </Button>
                )}
              </div>
            </>
          )}
          {!!error && <AlertBanner tone="danger">{error}</AlertBanner>}
          <p className={styles.note}>{t("names.private-note")}</p>
        </Card>
      )}
    </Screen>
  );
};

export default Names;
