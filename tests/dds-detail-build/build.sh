#!/usr/bin/env bash
# Build the isolated local detailed-analysis DDS from pinned upstream.
# Usage: source emsdk_env.sh (Emscripten 5.0.7); bash tests/dds-detail-build/build.sh /path/to/clean/dds
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
out="$(cd "$here/../../dds" && pwd)"
src="$(cd "${1:?DDS checkout required}" && pwd)"
test "$(git -C "$src" rev-parse HEAD)" = '70e33a4bb63214cda40b7471a214c5ea07b47662'
test -z "$(git -C "$src" status --porcelain --untracked-files=no)"
em++ --version | head -n 1 | grep -F '5.0.7'
mapfile -t units < <(find "$src/library/src" -name '*.cpp' -print | sort)
em++ -O3 -flto -std=c++20 -fexceptions -fwasm-exceptions -I"$src" -I"$src/library/src" "${units[@]}" "$here/dds_detail.cpp" -sWASM=1 -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=67108864 -sSTACK_SIZE=8388608 -sMODULARIZE=1 -sEXPORT_NAME=createDdsDetailModule '-sEXPORTED_FUNCTIONS=["_mvt_dds_solve_position","_malloc","_free"]' '-sEXPORTED_RUNTIME_METHODS=["ccall","getValue","setValue"]' -sENVIRONMENT=web,worker,node --no-entry -o "$out/dds_detail_v1.js"
python3 "$src/web/patch_web_wasm.py" "$out/dds_detail_v1.js"
