import init, * as lib from "../pkg/namesig.js";
import { checkList, petition, registry, MAX_FILE_BYTES, MAX_SIGNATURES } from "../petition.mjs";
import { REASONS, TEXTS } from "./texts.mjs";

const $ = (id) => document.getElementById(id);
const ready = init();
ready.catch(() => {}); // `check` reports it

// ---- Language ----

const LANGUAGES = ["en", "kk", "ru"];
const known = (name) => LANGUAGES.find((l) => l === name?.toLowerCase().split("-")[0]);
let language = known(localStorage.getItem("language")) ?? navigator.languages.map(known).find(Boolean) ?? "en";
const say = (words) => words[LANGUAGES.indexOf(language)];
const t = (key) => say(TEXTS[key]);

// ---- The answer ----

/** What is on the screen: { status, error?, result? }. Kept so that it can be shown again in another language. */
let shown = {};

const row = (cells) => {
  const tr = document.createElement("tr");
  for (const [text, className = ""] of cells) {
    const td = document.createElement("td");
    td.textContent = text; // textContent: a petition is a stranger's text and must never become markup
    td.className = className;
    tr.append(td);
  }
  return tr;
};
const short = (address) => `${address.slice(0, 14)}…${address.slice(-8)}`;

function showResult({ petition: p, id, author, authorState, count, valid, rejected, pending = [], tip, sample }) {
  $("simulation").hidden = !sample;
  $("title").textContent = p.title;
  $("text").textContent = p.text;
  const mark = document.createElement("span");
  mark.className = author ? "good" : "bad";
  mark.textContent = t(author ? "author-good" : authorState === "pending" ? "author-pending" : "author-bad");
  $("author").replaceChildren(`${t("author")} ${p.creator}.zec, `, mark);
  $("period").textContent = t("period").replace("{from}", p.opens).replace("{to}", p.closes);
  $("total").hidden = !author;
  $("no-total").hidden = author;
  $("count").textContent = count ?? "";
  $("source").textContent =
    tip && !sample ? `${p.network === "main" ? "Mainnet" : "Testnet"} · ${t("source").replace("{tip}", tip)}` : "";
  $("source").hidden = !tip || !!sample;
  if (!author) valid = [];
  const cells = (v) => [
    [`${v.name}.zec`],
    [v.height, "number"],
    [v.mined ?? "—", "number"],
    [short(v.address), "address"],
  ];
  $("valid").hidden = !valid.length;
  $("valid").tBodies[0].replaceChildren(...valid.map((v) => row(cells(v))));
  $("arrived-note").hidden = !valid.length;
  const reason = (r) => (REASONS[r.reason] ? say(REASONS[r.reason]) : r.reason);
  $("pending").hidden = !pending.length;
  $("pending")
    .querySelector("tbody")
    .replaceChildren(...pending.map((r) => row([[`${r.name}.zec`], [r.height, "number"]])));
  $("pending-note").textContent = t("pending-note").replace("{tip}", tip ?? "?");
  $("refused").hidden = !rejected.length;
  $("refused")
    .querySelector("tbody")
    .replaceChildren(...rejected.map((r) => row([[`${r.name}.zec`], [reason(r)]])));
  $("id").textContent = id;
}

function show(next = shown) {
  shown = next;
  for (const button of document.querySelectorAll("#lab button"))
    button.setAttribute("aria-pressed", String(button.id === shown.result?.sample));
  document.documentElement.lang = language;
  document.title = t("headline");
  for (const element of document.querySelectorAll("[data-t]")) element.textContent = t(element.dataset.t);
  for (const button of document.querySelectorAll("[data-language]"))
    button.setAttribute("aria-pressed", String(button.dataset.language === language));
  $("status").textContent = shown.status ? t(shown.status) : "";
  $("status").className = shown.status?.startsWith("e-") ? "error" : "";
  $("sheet").hidden = !shown.result;
  if (shown.result) showResult(shown.result);
}

// ---- Checking ----

let last = 0;

/** `sample` is the small registry of the made-up example. An opened file can never bring its own. */
async function check(read, sample) {
  last += 1;
  const mine = last;
  const answer = (next) => mine === last && show(next); // a newer file may have been opened meanwhile
  answer({ status: "checking" });

  let list;
  try {
    list = await read();
    petition(list.petition);
    list.signatures ??= [];
    if (list.signatures.length > MAX_SIGNATURES) return answer({ status: "e-limit" });
    if (!Array.isArray(list.signatures)) throw new Error("not a list");
  } catch {
    return answer({ status: "e-file" });
  }
  try {
    await ready;
  } catch {
    return answer({ status: "e-page" });
  }
  try {
    const { tip, eventsOf } = sample
      ? {
          tip: async () => (sample === "behind" ? list.petition.opens - 1 : undefined),
          eventsOf: async (name) => list.registry[name] ?? [],
        }
      : registry(list.petition.network);
    const height = await tip();
    const result = await checkList(list, { lib, eventsOf, tip: height });
    answer({ status: sample ? "by-sample" : "by-registry", result: { ...result, tip: height, sample } });
  } catch {
    answer({ status: "e-registry" });
  }
}

const fetched = (file) => async () => (await fetch(file)).json();
$("real").onclick = () => check(fetched("./almaty-meetup.json"));
$("made-up").onclick = () => check(fetched("./example.json"), true);
for (const button of document.querySelectorAll("#lab button")) {
  button.onclick = () =>
    check(async () => {
      const list = await fetched("./workshop.json")();
      if (button.id === "repeat") list.signatures.push(list.signatures[0]);
      if (button.id === "alter") list.petition.text = "Please host a paid monthly workshop.";
      return list;
    }, button.id);
}
$("file").onchange = ({ target }) => {
  const [file] = target.files;
  if (file?.size > MAX_FILE_BYTES) {
    last += 1;
    show({ status: "e-limit" });
  } else if (file) check(async () => JSON.parse(await file.text()));
  target.value = ""; // so that the same file can be opened again after a change
};
for (const button of document.querySelectorAll("[data-language]"))
  button.onclick = () => {
    language = button.dataset.language;
    localStorage.setItem("language", language);
    show();
  };
show();
