# Zingo Petitions · one signature per Zcash name

**Zcash Build Weekend Kazakhstan 2026**
**Category:** II — Identity, Access & Communication · **Challenge:** Zingo Labs × Zcash Names
Experimental fork of Zingo PC 3.1.1, not an official Zingo release.

**Demo video:** [t.me/zcashkz/595/1762](https://t.me/zcashkz/595/1762) · [Live testnet evidence](docs/evidence/README.md) · [Protocol and trust model](petition-kit/PROTOCOL.md)

## For judges: start here

**Quick check (~5 min, no funds, no wallet).** Needs only Node.js 22 and a copy of this repository ([Installation](#4-installation), steps 1–3). No `npm install`.

1. Run `node demo/offline.mjs`. Alice creates a petition, Bob signs it. The script uses the real wallet handlers and the compiled Rust signature code. It ends with `PASS | No transaction was sent.`
2. Run `node petition-kit/serve.mjs`. It prints `http://127.0.0.1:8080/web/`. Open that address in a browser.
3. Click **Show a real one from testnet**. Expect: “Written by almatymeetup.zec, confirmed by that name's signature”, **Valid signatures: 2** (almatymeetup.zec and astanavoter.zec). This step needs internet: the page asks the public name registry.
4. Click **Open a file** and choose our own signed list from the live run: [`docs/evidence/Petition 1 - signed list.json`](<docs/evidence/Petition 1 - signed list.json>) (all files: [docs/evidence/README.md](docs/evidence/README.md)). Expect: “Written by johnwallet.zec, confirmed by that name's signature”, **Valid signatures: 2**, rows for danglertheguy.zec and johnwallet.zec. Needs internet.
5. Expand **Try the offline signing lab** and try the buttons ([table in 5A](#a-offline-verifier)). Stop the server with Ctrl+C.

**Full live check (~30–60 min, testnet funds).** Two wallets, two names, one petition, a real signature on Testnet: see [5B. Desktop testnet exercise](#b-desktop-testnet-exercise).

## 1. Team

| Member | Role |
|---|---|
| Amanbaiuly Abussagit | Development lead, AI-assisted implementation and review, product idea |
| Bissen Abilmansur | Technical lead, QA engineer |
| Kunsakov Ansar | Developer, tester, demonstrator |

## 2. Project Description

**Problem.** A community organizer wants to count support for a proposal. They do not want to ask members for phone numbers or identity documents.

**Users.** Organizers and members of Zcash communities who already hold Zcash Names (for example `alice.zec`), and anyone who wants to check a published result.

**How it works.** The author writes a petition in the wallet. Name holders sign it. Each signature travels to the author as an encrypted memo. The author publishes a signed list. Anyone can check that list on their own computer. **One name is not one person.**

- **Names:** resolve names and display them in history, dashboard and confirmation using a local copy of the public registry. An ordinary lookup does not send the name or address to the resolver.
- **Petitions:** bind the proposal, collection address, network and opening/closing heights to an ID. A name holder signs the ID, network, name, address and block height. The receiving wallet can export a JSON list for checking.
- **Testnet registration:** estimate the price, prepare a ZNS claim and pass it to the usual send flow. The name/address relationship will be public.
- **Verifier:** check the author's signature and historical ownership before showing a total. Each valid name counts once. The checker withholds the total if the author is invalid or the registry has not indexed the opening block.

## 3. Zcash Integration

**Tools.** Zingo PC 3.1.1 and zingolib provide the wallet. `zcashname-sdk` 0.19.0 reads the Zcash Name Service (ZNS) registry at `light.zcash.me`. Our experimental Orchard signature library runs in Rust/WebAssembly. It uses a component derived from the viewing key of a unified address ([ZIP 316](https://zips.z.cash/zip-0316)).

**On-chain flow.** On **Testnet**, the wallet prepares a zero-TAZ shielded payment with a signed `ZNP1` memo ([ZIP 302](https://zips.z.cash/zip-0302)); a network fee applies. The user reviews and sends it through Zingo. Creating and signing petitions and purchasing names are disabled on mainnet. This restriction does **not** disable the base wallet's normal transfers.

**What stays private, and who has access:**

| Data | Who can see it and when |
|---|---|
| Name lookups | `zcashname-sdk` 0.19.0 fetches the full list, only while the Names or Petitions screen is open or when you type a name in Send, at most every 30 seconds. History, Dashboard and Send review use the list already downloaded. The registry sees IP and timing, not the selected name. Opening an external profile is different. Registry requests do not use Nym. |
| Name history | Online checks request full event pages from `light.zcash.me`. The registry is trusted for content and indexed height; the verifier does not run an independent Zcash node. |
| Viewing key | The signing path uses it in Electron's main process. It is not put in a petition, memo or export. Zingo's separate backup flow can reveal it after authorization. A holder of the relevant viewing key can sign; this does not demonstrate spending authority. |
| Support for a proposal | The sender and recipient and their relevant viewing-key holders can see the memo. A published list links names, heights and possibly transaction IDs. **Not a secret ballot.** |
| Saved proposals | Encrypted in the local profile, separated by wallet and network. An unlocked wallet or a holder of the full viewing key and local data can access them. Exported JSON is plaintext. Forgetting a proposal does not erase exports, backups or memos. |
| Price | Only when you select **Get the ZEC price**, the wallet contacts Kraken, Coinbase Exchange, Gemini and Bitfinex directly (not via Nym). Each can see your connection IP address, request time and the ZEC/USD pair, not your proposed name or wallet address. |

## 4. Installation

### Prerequisites

| What | How to get it | Check |
|---|---|---|
| Node.js 22 | Official installer from [nodejs.org](https://nodejs.org/) (LTS 22.x). Tested on 22.22.2 and 22.24.0. | `node -v` prints `v22.…` |
| Git | [git-scm.com](https://git-scm.com/) (macOS: `xcode-select --install` also works) | `git --version` prints `git version …` |
| Disk space | About 1 GB for the desktop app (dependencies and the engine download) | |
| Internet | To download dependencies and the Zingo engine | |

The Quick check needs only Node.js and the repository (steps 1–3 below). Steps 4–5 are for the desktop app.

**Windows tips (we hit both):**
- After installing Node.js or Git, **close PowerShell and open it again**. Otherwise `node` or `git` is “not recognized”.
- If PowerShell says running scripts is disabled when you run `npx`, type **`npx.cmd`** instead of `npx`. Nothing else changes.

### Steps

**1. Get the code.** Same command on Windows (PowerShell), macOS and Linux:

```sh
git clone -c core.autocrlf=false https://github.com/AmanbaiulyAbussagit/zingo-petitions.git
cd zingo-petitions
```

Success: a `zingo-petitions` folder with this README inside.

**2. Check the commit.**

```sh
git rev-parse HEAD
```

Success: a 40-character hash. It must match the commit hash in our submission. If you received a ZIP instead, the ZIP is the source of truth.

**3. Check Node.js.** `node -v` must print `v22.…`. This is enough for the [Quick check](#for-judges-start-here) and [5A](#a-offline-verifier).

**4. Install the desktop app's dependencies** (from the repository root):

| macOS / Linux | Windows (PowerShell) |
|---|---|
| `npx --yes yarn@1.22.22 setup` | `npx.cmd --yes yarn@1.22.22 setup` |

Success: the last line is `Done in …s.` with no `error` line. On a fresh clone this takes several minutes.

**5. Download the wallet engine:**

```sh
node demo/setup.mjs
```

It downloads the matching official Zingo PC 3.1.1 release from GitHub (`zingo-pc-3.1.1-210`, 200–300 MB; the Windows x64 file is 287 MB) and checks its SHA-256. Success: it prints `Downloading the official Zingo PC 3.1.1 (200 to 300 MB)...` and then `Ready. Now run: node demo/run.mjs`. On a second run the download is skipped and only the `Ready` line appears.

No Rust compiler or paid API key is needed. Keep the OS sandbox enabled. On Linux, use a graphical desktop with the usual Electron libraries. **Never use an existing funded wallet in this experimental build.**

## 5. Running the Project

### A. Offline verifier

```sh
node demo/offline.mjs
```

Expected output (checked on 20 December 2026, Windows, Node 22.24.0):

```
OFFLINE SIMULATION | synthetic ZNS and delivery | real WASM signatures
1. Alice created: Host a Zcash meetup in Almaty
2. Index at 999, opens at 1000: signing blocked.
3. Index caught up. Bob signed: 138-byte memo.
4. Export checked: author verified; 1 name counted.
5. Repeated signature rejected. Total remains one.
6. Edited text: invalid author, no verified total.
PASS | No transaction was sent.
```

Then start the verifier page:

```sh
node petition-kit/serve.mjs
```

It prints `http://127.0.0.1:8080/web/`. Open [127.0.0.1:8080/web/](http://127.0.0.1:8080/web/), expand **Try the offline signing lab** and try the buttons below. The local server serves only the verifier files. Stop with Ctrl+C. English, Kazakh and Russian are available.

| Action | Expected result |
|---|---|
| Original | Alice confirmed, Bob counted once |
| Registry lag | Opening at 1000, index at 999: author pending, no total |
| Repeat signature | Total stays one, one duplicate rejected |
| Edit petition | “Free” becomes “paid”: author invalid, no total |
| Show a made-up one with forgeries | Three valid, four rejected |
| Show a real one from testnet (needs internet) | Author almatymeetup.zec confirmed, **Valid signatures: 2** |
| Open a file → `docs/evidence/Petition 1 - signed list.json` (needs internet) | Author johnwallet.zec confirmed, **Valid signatures: 2** (danglertheguy.zec, johnwallet.zec) |

The lab samples do not contact a registry. `node demo/offline.mjs --fixture` regenerates the workshop **example** with fresh signatures for development. Ordinary imported files cannot select a simulated registry. **Open a file** and **Show a real one from testnet** need a working registry. `almaty-meetup.json` is our earlier version's testnet example; on 20 December 2026 we re-checked it against the live registry with the same code the page uses: author verified, 2 valid, 0 rejected.

### B. Desktop testnet exercise

You need two Testnet wallets, test coins, and two registered names. Use throwaway wallets only. Do not write down or share any seed phrase or viewing key.

1. **Start the app.** Run `node demo/run.mjs`. It prints `Building the page, the first time takes about a minute...`, then the wallet window opens. The first start can take several minutes. **Keep the terminal open**: closing it closes the app. Wallets and settings live in `demo/data`, never in an installed Zingo PC.
2. **Create wallet 1.** Click **Create new wallet**. Under **Network** choose **Testnet** (not Mainnet). Never use a wallet with real funds.
3. **Get test coins.** Open **Receive**, click **Copy address** (it starts with `utest1…`). Paste it at the faucet [faucet.testnet.valargroup.dev](https://faucet.testnet.valargroup.dev). The faucet gives coins once a day per IP address. If you hit the limit, the organizers suggest trying from another IP.
4. **Register a name.** Open **Names**. Type a name of lowercase letters and digits; 10 or more characters gives the lowest price. Click **Get the ZEC price**. The wallet asks Kraken, Coinbase Exchange, Gemini and Bitfinex. It needs **at least 2 of the 4** with fresh trades (at most 5 minutes old) that agree within 5%. The price is valid for at most 60 seconds. Click **Continue to payment**, check the amount on **Confirm Transaction**, and send. Do not change the memo. The name shows as **Waiting** until the registry lists it, usually a few minutes after the payment is in a block.
5. **Create wallet 2.** Menu **Wallet → Add new Wallet**, choose **Testnet**, get coins (step 3) and register a second name (step 4).
6. **Wallet 1: create a petition.** Open **Petitions → New petition**, fill in **Title** and **Text**, click **Create**. Wait until the author shows **Confirmed** (the registry must index the opening block). Click **Save petition file** and send the JSON file to wallet 2 (any way you like; in this demo both wallets are on one computer).
7. **Wallet 2: sign.** Switch to wallet 2. **Petitions → Open a file**, choose the JSON. Check the author (**Confirmed**) and the text. Choose your name under **Sign as** and click **Sign and continue to sending**. Review the 0 TAZ payment with the `ZNP1` memo and the fee, then send it **right away**: the signature must reach a block within 100 blocks (about 40 minutes) of the block it names.
8. **Wallet 1: see the signature.** After the payment is mined and synced, wallet 1 shows **Valid signatures: 1** and “Arrived in block … : seen by this wallet”. Repeat step 7 with another name for 2. Click **Save the signed list** and open that file in the verifier page (5A, **Open a file**).
9. **Why wallet 2 shows 0.** Only the author's wallet receives signatures: they are encrypted memos to the author's address. Every other wallet shows 0 until the author publishes the signed list. This is by design, for privacy. It is not a bug. Compare [wallet 2](<docs/evidence/Signature delivered (2nd wallet).png>) (0) with [the author's wallet](<docs/evidence/Valid signatures.png>) (2).

A wallet switch alone does not share stored petitions: transfer the JSON explicitly.

**Live run (19–20 December 2026, Testnet, Windows).** Wallet 1 registered stepler.zec and johnwallet.zec; wallet 2 registered danglertheguy.zec. stepler.zec created the first test petitions; johnwallet.zec created “Petition 1”. danglertheguy.zec and johnwallet.zec signed it; the author's wallet shows 2 valid signatures observed in its own blocks. Name claim TXID: `c4110053761e00692e0ca8f330ad4fd27b3417920edc905b277a3780275c18df`. Signature TXID (danglertheguy.zec, wallet 2): `67cdeb47af050a6541398c6e5ecdf313e0e6ba85a5d6d190a265d608d8fe89ed`. Evidence (signed list, petition file, screenshots): [docs/evidence/](docs/evidence/README.md).

### Troubleshooting

| Problem | What to do |
|---|---|
| PowerShell: running scripts is disabled (for `npx`) | Use `npx.cmd` instead of `npx`. |
| `node` or `git` is not recognized | Close PowerShell and open it again after installing. |
| Faucet says you already received coins | The faucet allows one request per day per IP. Try later or from another IP. |
| “No reliable quote” | Fewer than 2 of the 4 exchanges gave a fresh trade (at most 5 minutes old) that agrees within 5%. The message lists each exchange's problem. Retry in a moment. |
| Petition author shows “Waiting for the opening block” | The registry has not indexed that block yet. Wait a few minutes. |
| Second wallet shows 0 signatures | Expected. Only the author's wallet receives signatures. See step 9 above. |
| `tsc` fails: cannot find module `../swap/swapKitSecrets` | Run `node scripts/generate-swapkit-secrets.js` (or `node demo/setup.mjs`) first. |
| App window is not full screen | Click the window's maximize button, or press Win+↑ on Windows. |
| `The wallet is not set up yet` from `demo/run.mjs` | Run installation steps 4 and 5 first. |

## 6. Testing

From the repository root. Results below are from 20 December 2026 on Windows 11, Node 22.24.0.

| Command | Expected result | Needs |
|---|---|---|
| `node demo/offline.mjs` | Six numbered steps, then `PASS \| No transaction was sent.` | Node only |
| `cd petition-kit`, then `node --test`, then `cd ..` | `# tests 34`, `# pass 34`, `# fail 0`. Covers encryption, delayed index, duplicate rejection and the offline server. | Node only |
| `node scripts/test.js --watchAll=false --maxWorkers=2` | `Test Suites: 184 passed, 184 total` and `Tests: 2234 passed, 2234 total` (about 1 minute). Includes upstream Zingo tests. | Steps 4–5 |
| `node scripts/generate-swapkit-secrets.js`, then `npx --no-install tsc --noEmit` | No output and exit code 0 (no type errors). Without the first command tsc fails with `TS2307` on `swapKitSecrets`. `demo/setup.mjs` already runs the first command. | Step 4 |
| `npx --yes yarn@1.22.22 script:build` (Windows: `npx.cmd`) | Last line `Done in …s.` (30 s on our machine). Optimized renderer in `build/` and the copied native engine; not a signed installer. | Steps 4–5 |
| `cargo test --locked --manifest-path petition-kit/namesig/Cargo.toml` | `2 passed; 0 failed; 1 ignored` (the ignored one is the upstream fixture generator). | Rust 1.100.1; only for working on the signature library |

**Rebuild WASM (only to check the committed WebAssembly; not needed to run anything).** On Linux, install Rust 1.100.1, the `wasm32-unknown-unknown` target and [wasm-bindgen CLI 0.2.130](https://github.com/wasm-bindgen/wasm-bindgen/releases/tag/0.2.130). Run `bash petition-kit/build-wasm.sh`, then `git diff --exit-code -- petition-kit/pkg`. Expected: no diff. Two clean local target directories produced SHA-256 `4052d62034e28d1e7762065c293624be3222cd24be60afee70bc307fa8167ed7` for `namesig_bg.wasm`. The [CI workflow](.github/workflows/petitions.yml) runs the offline checks and compares the rebuild with the committed package.

## 7. Project Limitations

- Experimental, unaudited signature scheme; not a production election or financial authorization system. Name ownership depends on the history the registry serves. An unsupported or inconsistent history is not a trustworthy positive result.
- The public file can omit signatures or misstate arrival blocks. It cannot independently prove memo delivery or completeness. The collecting wallet distinguishes its own observations from file claims. Never disclose your wallet's viewing key as a receipt.
- Petitions are shared as JSON files because there is no server. This keeps private who opened what, but it is less convenient than a link.
- Limits: 2,000,000 bytes per JSON import/export, 5,000 signatures per list and 50,000 history events. Use **Open a file** to re-import trusted exports from older versions. Legacy shared records are not attributed to another wallet, migrated or scrubbed automatically; protect the old profile.
- Registration requires **at least two independent ZEC/USD trades** from Kraken, Coinbase Exchange, Gemini or Bitfinex. Trades must be at most 300 seconds old; timestamps over 30 seconds ahead are rejected. The wallet averages the largest group whose highest price is at most 1.05 times its lowest (ties favor the smallest spread). It shows the contributing exchanges or, on failure, per-exchange diagnostics. No single-source or cached balance fallback. The estimate expires after at most 60 seconds or when the oldest included trade expires, and includes a 3% buffer. It does not guarantee the mint’s price or reserve a name. Review the amount again before sending. Renewal, transfer, release and unlock-code purchases are not implemented.
- During our live test, Coinbase returned a stale ZEC price and was not reachable from Kazakhstan. That is why the quote now uses “2 of 4 exchanges”.
- Registry requests (the names list and name history) do not go through Nym. The app says so on the Names and Petitions screens.
- New Names and Petitions screens include Kazakh. Untranslated wallet screens use fallback text. No signed desktop installers are provided.
- Tested platforms: on Windows the full live testnet round trip passed ([5B](#b-desktop-testnet-exercise)). On Linux the production build passed and an isolated GUI smoke test reached onboarding.

### Known trust assumptions

- **Viewing key, not spend authority.** The signature proves knowledge of the incoming viewing key (ivk) behind the name's address, not spend authority. Anyone holding the wallet's viewing key can sign. Proving spend authority privately needs a zero-knowledge proof (see [PROTOCOL.md](petition-kit/PROTOCOL.md)); this is future work. The app warns before signing.
- **The registry.** Name ownership history comes from the ZNS registry (`light.zcash.me`). A dishonest registry could add or remove counts but cannot forge signatures. Independent checking via lightwalletd is future work.
- **The offline demo simulates some parts.** It uses real signature verification but simulates registry events and memo delivery, so judges can test without funds. The live round trip is documented in [5B](#b-desktop-testnet-exercise).

### Attribution and prior work

**What is whose.** Zingo PC is by Zingo Labs, MIT licence, see [LICENSE](LICENSE); its own description is in [README.zingo-pc.md](README.zingo-pc.md). The base is release `zingo-pc-3.1.1-210`, commit `f41bb77c68e77f292a023a5dc93b7614e275ae7b`. Our code is under the same MIT licence:

- `petition-kit/`: the petition rules, the signature library (Rust, WebAssembly) and the checking page
- `public/names.js`, `public/petitions.js`: the main-process part
- `src/components/names/`, `src/components/petitions/`, `src/utils/useZnsNames.ts`, `src/utils/sendOrders.ts`: the screens
- `demo/`: setup and start scripts
- changes in the Zingo PC source under `src/` and `public/`

Other reused parts: `zcashname-sdk` 0.19.0 for the registry, and the open-source dependencies listed in `package.json` and `petition-kit/namesig/Cargo.toml`, each under its own licence.

**When it was made.** `petition-kit` was started on 17 December 2026, before the hackathon began, and the wallet screens on the night of 17 to 18 December. Our earlier version of this project is [SteplerThePartisan/zingo-petitions](https://github.com/SteplerThePartisan/zingo-petitions/tree/b1b8249a5cf03f540bc6a9e3cd6a69b4522445d2).

**AI disclosure.** Claude Code wrote most of the initial code, tests and documentation in our earlier version. OpenAI assistance was used for this revision’s validation and privacy fixes, tests, verifier lab, documentation and offline demo. Claude Code was used for the last registry-request change and for this README. The team directed, reviewed and tested the work. No AI service is called by the petition flow.

## 8. Demo

- **Video:** [t.me/zcashkz/595/1762](https://t.me/zcashkz/595/1762) (Telegram post).
- **Live testnet evidence:** [docs/evidence/](docs/evidence/README.md): signed list, petition file, screenshots and TXIDs.
- **Try it yourself in ~5 minutes:** follow [For judges: start here](#for-judges-start-here). Run `node demo/offline.mjs`, then the [verifier page](#a-offline-verifier). These examples exercise real signature verification while simulating registry events and memo delivery. No funds or wallet connection are required.
