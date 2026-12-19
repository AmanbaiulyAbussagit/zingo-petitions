//! A Schnorr signature by the holder of a shielded address.
//!
//! An Orchard receiver is `(d, pk_d)` with `pk_d = [ivk] g_d` and `g_d = DiversifyHash(d)`. That is a key pair:
//! the secret is `ivk`, the base point is `g_d`, the public key is `pk_d`. So the address itself is enough to
//! check a signature, and nobody has to publish a viewing key.
//!
//! LIMIT: `ivk` is part of the viewing key. Anyone the owner gave a full viewing key to can sign as well.
//! For a petition that is acceptable, and the README says so. It is NOT proof of spend authority.
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use blake2b_simd::Params;
use ff::{FromUniformBytes, PrimeField};
use group::{Group, GroupEncoding};
use orchard::keys::FullViewingKey;
use pasta_curves::{arithmetic::CurveExt, pallas};
use wasm_bindgen::prelude::*;
use zcash_address::unified::{self, Container, Encoding};

type Result<T> = std::result::Result<T, String>;

/// The Orchard receiver of a unified address, as a public key.
struct Receiver {
    raw: [u8; 43],
    g_d: pallas::Point,
    pk_d: pallas::Point,
}

fn receiver(address: &str) -> Result<Receiver> {
    let (_, _, address) = unified::Address::decode(address.trim()).map_err(|_| "not a unified address")?;
    let raw = address
        .items()
        .into_iter()
        .find_map(|item| match item {
            unified::Receiver::Orchard(raw) => Some(raw),
            _ => None,
        })
        .ok_or("the address has no Orchard receiver")?;
    let pk_d: [u8; 32] = raw[11..].try_into().expect("43 - 11 = 32");
    let pk_d = Option::<pallas::Point>::from(pallas::Point::from_bytes(&pk_d)).ok_or("broken address")?;
    if bool::from(pk_d.is_identity()) {
        return Err("broken address".into());
    }
    // DiversifyHash^Orchard, protocol specification section 5.4.1.6.
    let hash = pallas::Point::hash_to_curve("z.cash:Orchard-gd");
    let g_d = hash(&raw[..11]);
    let g_d = if bool::from(g_d.is_identity()) { hash(&[]) } else { g_d };
    Ok(Receiver { raw, g_d, pk_d })
}

/// The incoming viewing key behind `receiver`, if this full viewing key owns it.
fn secret(ufvk: &str, receiver: &Receiver) -> Result<pallas::Scalar> {
    let (_, _, ufvk) = unified::Ufvk::decode(ufvk.trim()).map_err(|_| "not a unified full viewing key")?;
    let fvk = ufvk
        .items()
        .into_iter()
        .find_map(|item| match item {
            unified::Fvk::Orchard(raw) => FullViewingKey::from_bytes(&raw),
            _ => None,
        })
        .ok_or("the viewing key has no Orchard part")?;
    let address = Option::from(orchard::Address::from_raw_address_bytes(&receiver.raw)).ok_or("broken address")?;
    let scope = fvk.scope_for_address(&address).ok_or("this wallet does not own the address")?;
    let ivk: [u8; 32] = fvk.to_ivk(scope).to_bytes()[32..].try_into().expect("dk, then ivk");
    Option::from(pallas::Scalar::from_repr(ivk)).ok_or_else(|| "broken viewing key".into())
}

fn scalar(personal: &[u8; 16], parts: &[&[u8]]) -> pallas::Scalar {
    let mut state = Params::new().hash_length(64).personal(personal).to_state();
    for part in parts {
        state.update(&(part.len() as u64).to_le_bytes()).update(part);
    }
    pallas::Scalar::from_uniform_bytes(state.finalize().as_array())
}

fn challenge(r: &[u8; 32], receiver: &Receiver, message: &str) -> pallas::Scalar {
    let (g_d, pk_d) = (receiver.g_d.to_bytes(), receiver.pk_d.to_bytes());
    scalar(b"ZNP1_Challenge__", &[r, &g_d, &pk_d, message.as_bytes()])
}

pub fn sign_message(ufvk: &str, address: &str, message: &str) -> Result<String> {
    let receiver = receiver(address)?;
    let ivk = secret(ufvk, &receiver)?;
    let mut random = [0u8; 32];
    getrandom::fill(&mut random).map_err(|_| "no random numbers")?;
    // The nonce depends on the key and the message too, so a bad random source alone cannot leak the key.
    let nonce = scalar(b"ZNP1_Nonce______", &[&random, &ivk.to_repr(), message.as_bytes()]);
    let r = (receiver.g_d * nonce).to_bytes();
    let s = nonce + challenge(&r, &receiver, message) * ivk;
    Ok(URL_SAFE_NO_PAD.encode([r, s.to_repr()].concat()))
}

pub fn verify_message(address: &str, message: &str, signature: &str) -> bool {
    let check = || -> Option<bool> {
        let receiver = receiver(address).ok()?;
        let bytes: [u8; 64] = URL_SAFE_NO_PAD.decode(signature).ok()?.try_into().ok()?;
        let r: [u8; 32] = bytes[..32].try_into().ok()?;
        let s = Option::<pallas::Scalar>::from(pallas::Scalar::from_repr(bytes[32..].try_into().ok()?))?;
        let expected = receiver.g_d * s - receiver.pk_d * challenge(&r, &receiver, message);
        Some(!bool::from(expected.is_identity()) && expected.to_bytes() == r)
    };
    check().unwrap_or(false)
}

/// 86 base64url characters, so the signature fits in a memo. Throws if the wallet does not own the address.
#[wasm_bindgen]
pub fn sign(ufvk: &str, address: &str, message: &str) -> std::result::Result<String, JsError> {
    sign_message(ufvk, address, message).map_err(|e| JsError::new(&e))
}

#[wasm_bindgen]
pub fn verify(address: &str, message: &str, signature: &str) -> bool {
    verify_message(address, message, signature)
}

/// Does this viewing key own the address?
#[wasm_bindgen]
pub fn owns(ufvk: &str, address: &str) -> bool {
    receiver(address).and_then(|receiver| secret(ufvk, &receiver)).is_ok()
}

/// The id of a petition: 32 hex characters, the hash of its canonical text.
#[wasm_bindgen]
pub fn petition_id(canonical: &str) -> String {
    let hash = Params::new().hash_length(16).personal(b"ZNP1_PetitionId_").hash(canonical.as_bytes());
    hash.to_hex().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use orchard::keys::{Scope, SpendingKey};
    use zcash_address::unified::{Fvk, Receiver as UaReceiver, Revision, Uitem};
    use zcash_protocol::consensus::NetworkType::Test;

    /// A wallet made from one byte: (viewing key, address number `index`).
    fn wallet(key: u8, index: u32, scope: Scope) -> (String, String) {
        let fvk = FullViewingKey::from(&SpendingKey::from_bytes([key; 32]).unwrap());
        let raw = fvk.address_at(index, scope).to_raw_address_bytes();
        let ufvk = unified::Ufvk::try_from_items(Revision::R0, vec![Uitem::Data(Fvk::Orchard(fvk.to_bytes()))]);
        let ua = unified::Address::try_from_items(Revision::R0, vec![Uitem::Data(UaReceiver::Orchard(raw))]);
        (ufvk.unwrap().encode(&Test), ua.unwrap().encode(&Test))
    }

    #[test]
    fn every_address_of_the_wallet_can_sign() {
        for (index, scope) in [(0, Scope::External), (12_345, Scope::External), (0, Scope::Internal)] {
            let (ufvk, address) = wallet(7, index, scope);
            let signature = sign_message(&ufvk, &address, "қол қоямын").unwrap();
            assert_eq!(signature.len(), 86);
            assert!(owns(&ufvk, &address));
            assert!(verify_message(&address, "қол қоямын", &signature));
        }
    }

    #[test]
    fn changes_are_rejected() {
        let (ufvk, address) = wallet(7, 0, Scope::External);
        let (other_ufvk, other_address) = wallet(9, 0, Scope::External);
        let (_, sibling) = wallet(7, 1, Scope::External);
        let signature = sign_message(&ufvk, &address, "yes").unwrap();
        assert!(!verify_message(&address, "no", &signature));
        assert!(!verify_message(&other_address, "yes", &signature));
        assert!(!verify_message(&sibling, "yes", &signature));
        assert!(!owns(&other_ufvk, &address));
        assert_eq!(sign_message(&other_ufvk, &address, "yes").unwrap_err(), "this wallet does not own the address");
        let bytes = URL_SAFE_NO_PAD.decode(&signature).unwrap();
        for position in [0, 31, 32, 63] {
            let mut bad = bytes.clone();
            bad[position] ^= 1;
            assert!(!verify_message(&address, "yes", &URL_SAFE_NO_PAD.encode(bad)), "byte {position}");
        }
        for text in ["", "AAAA", &"A".repeat(86), &"_".repeat(86)] {
            assert!(!verify_message(&address, "yes", text));
        }
    }
}

/// Prints the wallets that the JavaScript tests use: cargo test print_wallets -- --ignored --nocapture
#[cfg(test)]
#[test]
#[ignore]
fn print_wallets() {
    use orchard::keys::{Scope, SpendingKey};
    use zcash_address::unified::{Fvk, Receiver as UaReceiver, Revision, Uitem};
    let mut out = Vec::new();
    for (name, key) in [("alice", 1u8), ("bob", 2), ("carol", 3)] {
        let fvk = FullViewingKey::from(&SpendingKey::from_bytes([key; 32]).unwrap());
        let raw = fvk.address_at(0u32, Scope::External).to_raw_address_bytes();
        let ufvk = unified::Ufvk::try_from_items(Revision::R0, vec![Uitem::Data(Fvk::Orchard(fvk.to_bytes()))]);
        let ua = unified::Address::try_from_items(Revision::R0, vec![Uitem::Data(UaReceiver::Orchard(raw))]);
        let test = zcash_protocol::consensus::NetworkType::Test;
        out.push(format!(
            "  \"{name}\": {{\n    \"address\": \"{}\",\n    \"ufvk\": \"{}\"\n  }}",
            ua.unwrap().encode(&test),
            ufvk.unwrap().encode(&test)
        ));
    }
    println!("{{\n{}\n}}", out.join(",\n"));
}
