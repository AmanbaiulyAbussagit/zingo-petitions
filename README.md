# Zingo Petitions · one signature per Zcash name

**Zcash Build Weekend Kazakhstan 2026** · **IV — Governance & Coordination**
Optional challenge: **Zingo × Zcash Name Service** · Experimental fork of Zingo PC 3.1.1, not an official Zingo release.

[Run the offline demo](#a-offline-verifier) · [Protocol and trust model](petition-kit/PROTOCOL.md)

**Try it with Node.js 22, no install, wallet, keys or network:** from the source directory run `node demo/offline.mjs`.
Alice proposes a free Zcash workshop in Almaty. Bob signs it. The script uses the actual wallet handlers and compiled Rust verification code. Registry events, wallet identities and memo delivery are simulated. It does not broadcast a transaction.

## 1. Team

This repository is maintained under [@AmanbaiulyAbussagit](https://github.com/AmanbaiulyAbussagit). It is a modified snapshot of [Zingo Petitions by @SteplerThePartisan](https://github.com/SteplerThePartisan/zingo-petitions/tree/b1b8249a5cf03f540bc6a9e3cd6a69b4522445d2). See the attribution below for upstream work.

## 2. Project Description

A community organizer wants to count support without asking members for phone numbers or identity documents. People who already hold Zcash Names can sign a specific proposal. Anyone can check a published list locally. **One name is not one person.**

- **Names:** resolve names and display them in history, dashboard and confirmation using a local copy of the public registry. An ordinary lookup does not send the name or address to the resolver.
- **Petitions:** bind the proposal, collection address, network and opening/closing heights to an ID. A name holder signs the ID, network, name, address and block height. The receiving wallet can export a JSON list for checking.
- **Testnet registration:** estimate the price, prepare a ZNS claim and pass it to the usual send flow. The name/address relationship will be public.
- **Verifier:** check the author's signature and historical ownership before showing a total. Each valid name counts once. The checker withholds the total if the author is invalid or the registry has not indexed the opening block.

## 3. Zcash Integration

Zingo PC and zingolib provide wallet access. The experimental Orchard signature library runs in Rust/WebAssembly. It uses a component derived from the viewing key of a unified address ([ZIP 316](https://zips.z.cash/zip-0316)). On **Testnet**, the wallet prepares a zero-TAZ shielded payment with a signed `ZNP1` memo ([ZIP 302](https://zips.z.cash/zip-0302)); a network fee applies. The user reviews and sends it through Zingo. Creating and signing petitions and purchasing names are disabled on mainnet. This restriction does **not** disable the base wallet's normal transfers.

| Data | Who can see it and when |
|---|---|
| Name lookups | `zcashname-sdk` 0.19.0 fetches the full list, only while the Names or Petitions screen is open or when you type a name in Send, at most every 30 seconds. History, Dashboard and Send review use the list already downloaded. The registry sees IP and timing, not the selected name. Opening an external profile is different. Registry requests do not use Nym. |
| Name history | Online checks request full event pages from `light.zcash.me`. The registry is trusted for content and indexed height; the verifier does not run an independent Zcash node. |
| Viewing key | The signing path uses it in Electron's main process. It is not put in a petition, memo or export. Zingo's separate backup flow can reveal it after authorization. A holder of the relevant viewing key can sign; this does not demonstrate spending authority. |
| Support for a proposal | The sender and recipient and their relevant viewing-key holders can see the memo. A published list links names, heights and possibly transaction IDs. **Not a secret ballot.** |
| Saved proposals | Encrypted in the local profile, separated by wallet and network. An unlocked wallet or a holder of the full viewing key and local data can access them. Exported JSON is plaintext. Forgetting a proposal does not erase exports, backups or memos. |
| Price | Only when you select **Get the ZEC price**, the wallet contacts Kraken, Coinbase Exchange, Gemini and Bitfinex directly (not via Nym). Each can see your connection IP address, request time and the ZEC/USD pair, not your proposed name or wallet address. |

## 4. Installation

For the offline demo and verifier, extract this revision and use Node.js 22 (tested on 22.22.2). **No `npm install` needed.** The checkout or ZIP containing this README is the source of truth. For a published branch, first check its hash against the submission:

```sh
git clone -c core.autocrlf=false https://github.com/AmanbaiulyAbussagit/zingo-petitions.git
cd zingo-petitions
git rev-parse HEAD
```

For the desktop app only, use a supported graphical desktop with Electron dependencies. Run from the repository root:

```sh
npx --yes yarn@1.22.22 setup
node demo/setup.mjs
```

The second command downloads the matching official Zingo PC 3.1.1 engine (200–300 MB) and checks SHA-256. No Rust compiler or paid API key is required for this path. Keep the OS sandbox enabled. Never use an existing funded wallet in this experimental build.

## 5. Running the Project

### A. Offline verifier

```sh
node demo/offline.mjs
node petition-kit/serve.mjs
```

Open [127.0.0.1:8080/web/](http://127.0.0.1:8080/web/), expand **Try the offline signing lab** and try the buttons below. The local server serves only the verifier files. Stop with Ctrl+C. English, Kazakh and Russian are available.

| Action | Expected result |
|---|---|
| Original | Alice confirmed, Bob counted once |
| Registry lag | Opening at 1000, index at 999: author pending, no total |
| Repeat signature | Total stays one, one duplicate rejected |
| Edit petition | “Free” becomes “paid”: author invalid, no total |
| Show a made-up one with forgeries | Three valid, four rejected |

These built-in samples do not contact a registry. `node demo/offline.mjs --fixture` regenerates the workshop **example** with fresh signatures for development. Ordinary imported files cannot select a simulated registry. **Open a file** and **Show a real one from testnet** need a working registry. `almaty-meetup.json` is the original project's testnet example; its live delivery was not independently reproduced for this release.

### B. Desktop testnet exercise (separate from the offline demo)

```sh
node demo/run.mjs
```

1. Create a throwaway **Testnet** wallet. Use **Add new Wallet** to create a second Testnet wallet in this demo profile (`demo/data`). Do not record any secrets.
2. Sync both wallets, obtain test coins from a testnet faucet if needed, and use two distinct registered testnet names. To register a name, try ten or more letters under **Names**. Check the price and public address before continuing to the normal payment confirmation. Wait for indexing.
3. In the first wallet, create a petition. Wait until its opening block is indexed. Save the petition JSON and open it in the second wallet. Confirm the author's identity and text, sign and review the zero-TAZ payment, recipient, memo and fee. Never use real funds.
4. After mining and sync, check the first wallet for a locally observed signature. Save the signed list and open it in the browser. Expect one counted name. Repeat with another name for two. A wallet switch alone does not share stored petitions: transfer the JSON explicitly.

The testnet exercise depends on external services and is not asserted to have run in the offline checks below.

## 6. Testing

From the repository root:

| Command | Expected result |
|---|---|
| `node demo/offline.mjs` | Six checks, ending with `PASS` and no transaction |
| `cd petition-kit` then `node --test` | 34 passing checks, including encryption, delayed index, duplicate rejection and offline server. Return to the root afterwards. |
| `node scripts/test.js --watchAll=false --maxWorkers=2` | 2,222 tests in 184 suites after wallet setup, including upstream Zingo tests |
| `npx --no-install tsc --noEmit` | No type errors |
| `npx --yes yarn@1.22.22 script:build` | Optimized renderer and copied native engine, not a signed installer |
| `cargo test --locked --manifest-path petition-kit/namesig/Cargo.toml` | 2 tests pass; the upstream fixture generator is intentionally ignored |

**Rebuild WASM on Linux:** install Rust 1.100.1, the `wasm32-unknown-unknown` target and [wasm-bindgen CLI 0.2.130](https://github.com/wasm-bindgen/wasm-bindgen/releases/tag/0.2.130). Run `bash petition-kit/build-wasm.sh` then `git diff --exit-code -- petition-kit/pkg`. Two clean local target directories produced SHA-256 `4052d62034e28d1e7762065c293624be3222cd24be60afee70bc307fa8167ed7` for `namesig_bg.wasm`. The new [CI workflow](.github/workflows/petitions.yml) runs offline checks and compares the rebuild with the committed package.

## 7. Project Limitations

- Experimental, unaudited signature scheme; not a production election or financial authorization system. Name ownership depends on the history the registry serves. An unsupported or inconsistent history is not a trustworthy positive result.
- The public file can omit signatures or misstate arrival blocks. It cannot independently prove memo delivery or completeness. The collecting wallet distinguishes its own observations from file claims. Never disclose your wallet's viewing key as a receipt.
- Limits: 2,000,000 bytes per JSON import/export, 5,000 signatures per list and 50,000 history events. Use **Open a file** to re-import trusted exports from older versions. Legacy shared records are not attributed to another wallet, migrated or scrubbed automatically; protect the old profile.
- Registration requires **at least two independent ZEC/USD trades** from Kraken, Coinbase Exchange, Gemini or Bitfinex. Trades must be at most 300 seconds old; timestamps over 30 seconds ahead are rejected. The wallet averages the largest group whose highest price is at most 1.05 times its lowest (ties favor the smallest spread). It shows the contributing exchanges or, on failure, per-exchange diagnostics. No single-source or cached balance fallback. The estimate expires after at most 60 seconds or when the oldest included trade expires, and includes a 3% buffer. It does not guarantee the mint’s price or reserve a name. Review the amount again before sending. Renewal, transfer, release and unlock-code purchases are not implemented.
- New Names and Petitions screens include Kazakh. Untranslated wallet screens use fallback text. No signed desktop installers are provided. On Linux the production build passed; an isolated GUI smoke test reached onboarding, not a live testnet round trip.

### Attribution and prior work

**What is whose.** Zingo PC is by Zingo Labs, MIT licence, see [LICENSE](LICENSE); its own description is in [README.zingo-pc.md](README.zingo-pc.md). The base is release `zingo-pc-3.1.1-210`, commit `f41bb77c68e77f292a023a5dc93b7614e275ae7b`. Our code is under the same licence:

- `petition-kit/`: the petition rules, the signature library (Rust, WebAssembly) and the checking page
- `public/names.js`, `public/petitions.js`: the main-process part
- `src/components/names/`, `src/components/petitions/`, `src/utils/useZnsNames.ts`, `src/utils/sendOrders.ts`: the screens
- `demo/`: setup and start scripts
- changes in the Zingo PC source under `src/` and `public/`

**When it was made.** `petition-kit` was started on 17 December 2026, before the hackathon began, and the wallet screens on the night of 17 to 18 December.

**AI disclosure.** The original project credits Claude Code with most of the initial code, tests and documentation. OpenAI assistance was used for this revision’s validation and privacy fixes, tests, verifier lab, documentation and offline demo. No AI service is called by the petition flow.

## 8. Demo

Run `node demo/offline.mjs` or [try the interactive verifier](#a-offline-verifier). These examples exercise real signature verification while simulating registry events and memo delivery. No funds or wallet connection are required.
