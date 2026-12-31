#!/bin/sh
# 사용법: sh tools/bump-version.sh [버전]
# index.html의 ?v= 값과 sw.js VERSION을 한 번에 올린다. 인자 없으면 날짜+시각.
set -e
cd "$(dirname "$0")/.."
V="${1:-$(date +%Y%m%d%H%M)}"
python3 - "$V" <<'PYEOF'
import pathlib, re, sys
v = sys.argv[1]
h = pathlib.Path('index.html'); s = h.read_text()
s = re.sub(r'\?v=[A-Za-z0-9]+', '?v=' + v, s); h.write_text(s)
sw = pathlib.Path('sw.js'); t = sw.read_text()
m = re.search(r"taste-v(\d+)", t)
n = int(m.group(1)) + 1 if m else 1
t = re.sub(r"taste-v\d+", f"taste-v{n}", t); sw.write_text(t)
print(f"version ?v={v}, sw taste-v{n}")
PYEOF
