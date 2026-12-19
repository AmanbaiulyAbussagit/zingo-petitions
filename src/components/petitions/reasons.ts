import type { Translate } from "../../i18n/i18n";

/** What petition-kit and the main process say, in their words, and the text of this app for it. */
const KNOWN: Record<string, string> = {
  "the signature is not by the holder of the name": "petitions.reason-holder",
  "nobody held this name then": "petitions.reason-nobody",
  "sent too late": "petitions.reason-late",
  "sent before the height it names": "petitions.reason-early",
  "the name registry has not reached this height yet": "petitions.reason-pending",
  "The wallet's server is behind the chain. Choose another server, then sign.": "petitions.reason-server-behind",
  "The wallet is on another network than the petition.": "petitions.reason-network",
  "Neither the wallet's server nor the name registry gave a block height.": "petitions.reason-no-height",
  "The name registry did not say how far it has indexed.": "petitions.reason-registry-height",
  "signed in the future": "petitions.reason-future",
  "signed while the petition was not open": "petitions.reason-closed",
  "The petition is not open.": "petitions.reason-closed",
  "this name has already signed": "petitions.reason-twice",
  "Waiting for the opening block.": "petitions.author-pending",
  "Testnet only.": "petitions.test-only",
  "Storage unavailable.": "petitions.storage-error",
  "Invalid signature list size.": "petitions.size-limit",
  malformed: "petitions.reason-malformed",
  "The author is not confirmed.": "petitions.author-bad",
  "This wallet does not hold the name.": "petitions.reason-not-yours",
  "Nobody holds this name.": "petitions.reason-not-yours",
  "This is not a petition file.": "petitions.reason-file",
  "The name registry did not answer.": "names.offline",
};

/** The sentence in the user's language, or as it came when it is none of the known ones. */
export const reasonText = (t: Translate, reason: string): string => (KNOWN[reason] ? t(KNOWN[reason]) : reason);
