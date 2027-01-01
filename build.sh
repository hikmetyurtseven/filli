#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "1/2 - Filli arayuzu (gemiui / React) derleniyor..."
cd "$ROOT_DIR/ui"
npm run build

echo "2/2 - Filli v1.0.1 Rust cekirdegi derleniyor..."
cd "$ROOT_DIR"
cargo build --release --bin filli

echo "Hazir: $ROOT_DIR/target/release/filli"
