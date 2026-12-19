#!/usr/bin/env bash
# Run with Rust 1.100.1, wasm32-unknown-unknown installed and wasm-bindgen-cli 0.2.130.
set -euo pipefail
cd "$(dirname "$0")/namesig"
[[ $(rustc --version) == 'rustc 1.100.1 '* ]] || { echo 'Use Rust 1.100.1' >&2; exit 1; }
[[ $(wasm-bindgen --version) == 'wasm-bindgen 0.2.130' ]] || { echo 'Use wasm-bindgen 0.2.130' >&2; exit 1; }
export CARGO_TARGET_DIR="${CARGO_TARGET_DIR:-$PWD/target}"
# Source paths appear in panic strings; never embed the developer's home directory.
export CARGO_ENCODED_RUSTFLAGS="--remap-path-prefix=${CARGO_HOME:-$HOME/.cargo}=/cargo"$'\x1f'"--remap-path-prefix=$PWD=/namesig"$'\x1f'"--remap-path-prefix=$CARGO_TARGET_DIR=/target"
cargo build --locked --release --target wasm32-unknown-unknown
wasm-bindgen --target web --out-dir "${OUT_DIR:-../pkg}" "$CARGO_TARGET_DIR/wasm32-unknown-unknown/release/namesig.wasm"
