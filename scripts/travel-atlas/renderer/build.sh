#!/bin/sh
set -eu
cd "$(dirname "$0")"
build=$(mktemp -d)
trap 'rm -f "$build/aircraft.o" "$build/eyelids.o" "$build/aircraft.wasm"; rmdir "$build"' EXIT
for source in aircraft eyelids; do
  "${CXX:-clang++}" --target=wasm32 -std=c++17 -O3 -Wall -Wextra -Werror \
    -fno-exceptions -fno-rtti -nostdlib -c "$source.cpp" -o "$build/$source.o"
done
"${WASM_LD:-wasm-ld}" --no-entry --strip-all --export-memory \
  "$build/aircraft.o" "$build/eyelids.o" -o "$build/aircraft.wasm"
wasm-validate "$build/aircraft.wasm"
install -m 644 "$build/aircraft.wasm" ../../../public/travel-atlas/aircraft.wasm
