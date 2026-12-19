// The renderer never chooses a bucket or gets the encryption key. Wallet IDs can be reused;
// bind to the currently open wallet's viewing key, not its alias or position in the list.
const crypto = require("node:crypto");
const { encryptV2, decryptV2 } = require("./swapCrypto");

function createPetitionStore(settings, getUfvk) {
  return async ({ chain, fingerprint, value } = {}) => {
    try {
      const ufvk = await getUfvk();
      if (typeof ufvk !== "string" || ufvk.length < 16 || !["test", "main"].includes(chain)) throw Error();
      // A separate opaque tag for this feature and chain, not a substring of the viewing key.
      const owner = crypto
        .createHmac("sha256", ufvk)
        .update(`zingo-pc/petitions/bucket/${chain}`)
        .digest("hex")
        .slice(0, 32);
      const bucket = `petitionVault.${chain}.${owner}`;
      const key = Buffer.from(crypto.hkdfSync("sha256", Buffer.from(ufvk), "zingo-pc/petitions/v1", chain, 32));
      if (value === undefined) {
        const blob = settings.getSync(bucket);
        const records = blob === undefined ? [] : JSON.parse(decryptV2(Buffer.from(blob, "base64"), key));
        if (!Array.isArray(records) || records.some((p) => p?.petition?.network !== chain)) throw Error();
        return { ok: true, fingerprint: owner, records };
      }
      if (fingerprint !== owner || !Array.isArray(value) || value.some((p) => p?.petition?.network !== chain))
        throw Error();
      const text = JSON.stringify(value);
      if (Buffer.byteLength(text) > 16_000_000) throw Error();
      if (value.length) settings.setSync(bucket, encryptV2(text, key).toString("base64"));
      else settings.unsetSync(bucket);
      return { ok: true };
    } catch {
      // Don't replace an unreadable vault with an empty one, or log its contents.
      return { ok: false };
    }
  };
}
module.exports = { createPetitionStore };
