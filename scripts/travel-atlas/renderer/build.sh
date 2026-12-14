#!/bin/sh
set -eu
cd "$(dirname "$0")"
obj=$(mktemp)
trap 'rm -f "$obj"' EXIT
"${CXX:-clang++}" --target=wasm32 -std=c++17 -O3 -Wall -Wextra -Werror \
  -fno-exceptions -fno-rtti -nostdlib -c aircraft.cpp -o "$obj"
"${WASM_LD:-wasm-ld}" --no-entry --strip-all --export-memory "$obj" \
  -o ../../../public/travel-atlas/aircraft.wasm
chmod 644 ../../../public/travel-atlas/aircraft.wasm
wasm-validate ../../../public/travel-atlas/aircraft.wasm
