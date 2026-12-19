export type PetitionType = {
  v: 1;
  network: "main" | "test";
  title: string;
  text: string;
  creator: string;
  /** The address signatures are sent to. */
  collect: string;
  /** Block heights between which signatures count. */
  opens: number;
  closes: number;
};

export type SignatureType = { name: string; height: number; sig: string; txid?: string; mined?: number };

/** A petition kept in this wallet's settings, with its author's signature and the ones its file brought. */
export type SavedPetition = { id: string; petition: PetitionType; author?: string; signatures: SignatureType[] };

export type TallyType = {
  /** Does the author's signature show that the holder of that name wrote the petition? */
  author: boolean;
  authorState: "pending" | "verified" | "invalid";
  /** "wallet": this wallet found the memo in a block itself. "file": only the petition file says so. */
  valid: (SignatureType & { address: string; source?: "wallet" | "file" })[];
  rejected: { name: string; height: number; reason: string }[];
  /** Signatures above the height the registry has indexed: not counted yet, not refused either. */
  pending: { name: string; height: number; reason: string }[];
  /** The height the name registry has indexed up to. */
  registryTip?: number;
};
