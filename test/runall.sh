#!/bin/bash
# Runs the maintained suites (3 at a time) and prints one summary line per suite.
# usage: ./runall.sh [outdir] [suite...]
OUT=${1:-/tmp/claude-0/-home-claude/82e4117e-3441-59d5-9fb9-4e4b0005f9db/scratchpad/v28/run}; shift
SUITES=${@:-run2rules run4rules run5rules run6rules run7rules run8rules run9rules run10rules run11rules run12rules run13rules run15rules run16 run17 run18 run19 run20 run21 run22 run23 run24 run25 run26 run27 run28 run29 run30 run31 run32 run33 run34 run35 run36 gen-check monkey run3final run14final explore}
mkdir -p "$OUT"; cd "$(dirname "$0")"
one() { f=$1; [ -f "$f.js" ] || { echo "== $f: (no such suite)"; return; }; timeout 600 node "$f.js" > "$OUT/$f.log" 2>&1; rc=$?; ok=$(grep -c '^ok ' "$OUT/$f.log"); fail=$(grep -c '^FAIL' "$OUT/$f.log"); crash=$(grep -c 'CRASH' "$OUT/$f.log"); echo "== $f: ok=$ok fail=$fail crash=$crash rc=$rc"; }
export -f one; export OUT
printf '%s\n' $SUITES | xargs -P 3 -I{} bash -c 'one {}'
