# Name-holder petitions: protocol and security notes

Technical companion to `petition.mjs` (the rules) and `namesig/src/lib.rs` (the signature). Experimental, not
audited. Testnet is where it has been exercised.

## 1. What a signature is, and what it is not

A unified address carries an Orchard receiver `(d, pk_d)` with `g_d = DiversifyHash(d)` and `pk_d = [ivk] g_d`.
That is a discrete-logarithm key pair with base `g_d`, secret `ivk` and public key `pk_d`. A petition signature is
a Schnorr signature with that pair:

```
k = H("ZNP1_Nonce______", random32 || ivk || message)       (hedged: a broken RNG alone does not reuse k)
R = [k] g_d
c = H("ZNP1_Challenge__", R || g_d || pk_d || message)      (H = BLAKE2b-512, length-prefixed parts, reduced mod q)
s = k + c * ivk
signature = base64url(R || s), 86 characters
verify: [s] g_d - [c] pk_d == R, and R is not the identity
```

The message is a fixed text with the petition id, the network, the name, the whole address and the height
(`statement` in `petition.mjs`). The author signs a text with another first line, so one kind of signature never
passes for the other.

What a valid signature shows: whoever made it knew `ivk` for that receiver at signing time. `ivk` is derived from
the full viewing key, so:

- **Anyone holding the wallet's full or incoming viewing key can sign.** A viewing key shared with an accountant,
  an exchange or a block explorer is enough. The signature is not proof of spend authority.
- It does not prove a unique person (one person can hold many names), and it reveals the address of the name, which
  the registry publishes anyway.
- It reveals nothing else about `ivk`: Schnorr is zero-knowledge for the secret under the usual random-oracle
  assumptions, and a different address of the same wallet (another `d`) cannot be linked to it by the signature.

### Could it be signed with the spending key instead?

Not without a zero-knowledge proof, and not within this engine:

1. The spend authorization key `ak` is not part of the address. An address holds only `(d, pk_d)`, and
   `ivk = Commit^ivk(ak, nk)` hides `ak`. A RedPallas signature by `ask` verifies against `ak` (or a randomized
   `rk`), and nothing public ties `ak` to the name's address.
2. Publishing `ak` and `nk` would tie them, but together with `rivk` they are the full viewing key: every signer
   would expose their transaction history.
3. Tying `rk` to the address privately needs a proof of the Orchard "spend authority" and "diversified address
   integrity" relations, a Halo 2 circuit of its own. That is a separate scheme, not something this kit can add.
4. Zingo PC 3.1.1's engine (`native.node`, prebuilt) exposes `get_ufvk` and `get_seed` to the main process but no
   signing with `ask`. Deriving `ask` from the seed in JavaScript would move the most sensitive secret of the
   wallet into the main process heap for a petition: rejected.

So the kit keeps the viewing-key signature, and the README states its limit.

## 2. Heights

| Quantity                                  | Source                                                                         |
| ----------------------------------------- | ------------------------------------------------------------------------------ |
| `opens`, signature `height`               | the chain tip of the wallet's own server (`info_server().latest_block_height`) |
| fallback when that server does not answer | the registry's `synced_height`                                                 |
| `mined` (block the memo arrived in)       | the collector's wallet, from its own scan of the chain                         |
| holder of a name at a height              | the registry's event history (`events`)                                        |

Rules (`signingHeight` and `checkList`):

- A wallet on another network than the petition does not sign.
- If the registry has indexed more than `SERVER_LAG = 50` blocks beyond the wallet's server, the wallet does not sign:
  its server is behind, and the payment could reach a block more than `MAX_DELAY` blocks after the height it names.
- A signature counts only if `opens <= height <= closes` (both ends included).
- With `mined` known: `height - 1 <= mined <= height + MAX_DELAY` (`MAX_DELAY = 100`, about 40 minutes). One block
  of slack below, because the signer's server may be one block ahead of the chain the collector sees.
  Below: "sent before the height it names". Above: "sent too late".
- With the chain tip known (the wallet), a height above it is "signed in the future".
- A height above the registry's `synced_height` is **pending**: who held the name then is not known yet. It is
  neither counted nor refused, and the screens say to check again later. Before this rule, a registry that lagged
  behind the chain made every fresh signature look "signed in the future".
- The registry's `synced_height` must be a positive safe integer; anything else is an error, not a height.

The boundaries are tested in `test/petition.test.mjs` ("time limits", "waits for the registry",
"names the chain height") and through `public/petitions.js` in `test/wallet.test.mjs`.

### Author state and totals

A bad or missing author signature is `invalid`. If the signature verifies but the index has not reached `opens` (or a known chain tip precedes it), the result is `pending`. Historical ownership must then agree before the author becomes `verified`. Only the latter yields a non-null `count`. The signer refreshes this check at payment preparation, even if the screen had previously accepted the author. The synthetic lab uses only bundled histories; imported files never supply trusted registry events. The wallet permits new proposals and signing only on testnet.

## 3. What the chain can and cannot confirm

The signature travels as the encrypted memo of a shielded payment to the petition's `collect` address. Only a holder
of that address's viewing key can see the memo.

- **In the wallet that collects**, a counted signature is marked `source: "wallet"`: this wallet found the memo in a
  block itself, and `mined` is its own observation. Memos not yet in a block are counted as "on the way" and are not
  checked, since their arrival block is part of the check.
- **In a list from a file** (the public page, or another wallet), `txid` and `mined` are the claim of whoever wrote
  the file (`source: "file"`). Anybody can look the `txid` up on a block explorer and see a transaction at that
  height, but nobody else can see that its memo carried this signature: a shielded memo cannot be verified publicly.
  The page checks the claimed `mined` against the 100-block rule and says whose claim it is.
- What a file can never forge: the signatures themselves, and who held each name (asked of the registry).
  What its author can do: leave signatures out, and state arrival blocks the reader cannot check.
- Do not publish a personal viewing key for auditing. Independent delivery and completeness proofs are not implemented.

## 4. The name registry

- Names: the wallet downloads the whole list (`zcashname-sdk` 0.19, `resolve` with no parameters) only on
  the Names and Petitions screens or when a name is typed in Send, at most every 30 seconds (the SDK client's
  own never-ending timer is made inert), and looks names and addresses up in memory. `verify()` checks the
  registry's viewing key against the SDK's.
  No request carries a name or an address. The SDK's `reverseLookup`, `resolveNameOnServer` and `events({ name })`
  would, and are not used.
- Petitions: the checker downloads the whole event history (pages of 500) and the `status`. Same property.
- The registry still sees the IP address, the times of the downloads, and that this client uses Zcash Names.
- Trust: the registry decides who held a name when. A lying registry can make signatures count or not count. It
  cannot forge a signature.

### Nym

Zingo PC 3.1.1 runs a Nym mixnet transport for the wallet's own traffic and exposes `mixnet_fetch(url, timeout)` to
the main process. Routing the registry through it was examined and **not done**:

- `mixnet_fetch` takes only a URL: it sends GET requests. The registry is JSON-RPC over POST. A POST through the
  mixnet needs a change in the Rust engine (zingolib and `native/`), which this project does not rebuild: it ships
  the official prebuilt engine.
- The local list already removes the name and the address from every request. What Nym would add is hiding the
  IP address and the timing of the list downloads from the registry.
- Doing it right needs either a POST-capable `mixnet_fetch` in the engine, or a GET endpoint that serves the whole
  list. Neither exists today, so there is no Nym option in the names code.

## 5. Zcash.me profiles

`zcashname-sdk` 0.19 has no profile API, and no documented public API for Zcash.me profiles was found. Not
implemented.

## 6. The wallet's main process

- The petition handler reads `get_ufvk` in the main process for `namesig`; it never sends that key to the screen. Zingo’s separately authorized key backup UI is outside this flow.
  The screen receives petitions, ids, signatures, memos and heights.
- Every IPC input is checked: petition fields by `petition()` (text fields must be strings), files up to 2,000,000
  UTF-8 bytes, lists of up to 5,000 signatures. Malformed requests answer `{ ok: false, reason }`; they never throw
  into Electron. The save dialog writes only what `serialize` produces, never text from the screen.
- Window, preload and CSP are Zingo's: `contextIsolation`, `sandbox`, no Node in the renderer, `connect-src 'self'`,
  and the sender of every IPC call is checked (`public/ipcSender.js`). This project adds channels to the preload
  allowlist and nothing else.

### Local storage

The main process derives separate per-network encryption keys and opaque bucket tags from the active full viewing key. It reuses Zingo’s authenticated `encryptV2`/`decryptV2` routines and rejects writes carrying a previous wallet’s tag. A full viewing key plus the local profile can unlock the saved proposals. The encrypted bucket size and existence are visible. Plaintext exports, legacy records and ordinary wallet history are not covered. Changing wallets unmounts the list; old shared records must be exported and re-imported deliberately.

## 7. The local page server

`node serve.mjs` serves the checking page on 127.0.0.1 only. It answers only requests whose `Host` is
`127.0.0.1:<port>` or `localhost:<port>` (a page elsewhere that rebinds its own domain to 127.0.0.1 is refused),
only GET and HEAD, and only the page's files: `web/*.{html,css,mjs,json}`, `pkg/namesig.js`,
`pkg/namesig_bg.wasm` and `petition.mjs`. Tests: `test/serve.test.mjs`.
