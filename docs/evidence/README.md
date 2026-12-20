# Evidence: live Testnet run

**When:** 19–20 December 2026 · **Network:** Zcash Testnet · **OS:** Windows · **App:** this repository, started with `node demo/run.mjs`

| Wallet | Names |
|---|---|
| Wallet 1 (petition author) | `johnwallet.zec`, `stepler.zec` |
| Wallet 2 (signer) | `danglertheguy.zec` |

**Result.** stepler.zec created the first test petitions. johnwallet.zec created “Petition 1”. danglertheguy.zec (wallet 2) and johnwallet.zec (wallet 1) signed it. The author's wallet shows **Valid signatures: 2**, both seen in its own blocks. Steps to repeat: [README, section 5B](../../README.md#b-desktop-testnet-exercise).

## Transactions (Testnet)

| What | TXID |
|---|---|
| Name claim (ZNS name purchase) | `c4110053761e00692e0ca8f330ad4fd27b3417920edc905b277a3780275c18df` |
| Petition signature by danglertheguy.zec (wallet 2, 0 TAZ payment with `ZNP1` memo) | `67cdeb47af050a6541398c6e5ecdf313e0e6ba85a5d6d190a265d608d8fe89ed` |

The signed list also names the transaction of johnwallet.zec's own signature: `367997849b5c78e461be7d04d6a625529c6ba5788684fca464fed64e43f6c44a`.

## Files

| File | What it shows |
|---|---|
| [petition-a4cf827e.json](petition-a4cf827e.json) | The petition file “Petition 1” by johnwallet.zec, saved with **Save petition file**, before any signature. Opens from block 4766367, closes at block 4776735. |
| [Petition 1 - signed list.json](<Petition 1 - signed list.json>) | The signed list, saved by the author with **Save the signed list**. Two signatures: danglertheguy.zec (signed at block 4766368, arrived in 4766370) and johnwallet.zec (signed at 4766372, arrived in 4766373). |
| [Valid signatures.png](<Valid signatures.png>) | Wallet 1 (johnwallet.zec), Petitions screen: **Valid signatures: 2**, both “seen by this wallet”, and the viewing-key warning above the Sign button. |
| [Signature delivered (2nd wallet).png](<Signature delivered (2nd wallet).png>) | Wallet 2 (danglertheguy.zec): author johnwallet.zec **Confirmed**, “Signature delivered: danglertheguy.zec”. This wallet shows **Valid signatures: 0**: only the author's wallet receives signatures (by design, see README 5B step 9). |
| [Available Name.png](<Available Name.png>) | Wallet 1, Names screen: “Names of this wallet” lists johnwallet.zec and stepler.zec on Testnet. |
| [History.png](History.png) | Wallet 1, History: confirmed Testnet transactions of 19–20 December, including the name-claim (`c4110053…`) and signature (`67cdeb47…`, `36799784…`) transactions above. |
| [TXID.txt](TXID.txt) | The two TXIDs above, as the team wrote them down. |

## How to check the signed list yourself

Run `node petition-kit/serve.mjs`, open `http://127.0.0.1:8080/web/`, click **Open a file** and choose `Petition 1 - signed list.json`. Expect: “Written by johnwallet.zec, confirmed by that name's signature” and **Valid signatures: 2**. This needs internet, because the page asks the public name registry. We checked this on 20 December 2026 with the same code the page uses: author verified, 2 valid, 0 rejected.

## Privacy check

We checked these files on 20 December 2026. They contain no seed phrase, viewing key, spending key, password or wallet file. Names, the unified address (`utest1…`), petition IDs, signatures and TXIDs are public by design.
