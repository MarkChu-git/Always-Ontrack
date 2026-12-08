#!/usr/bin/env bash
# Model-check every TLA+ run listed in formal/tla/runs.tsv.
#
#   scripts/formal/run-tla.sh            all runs
#   scripts/formal/run-tla.sh Journal    only runs whose id contains "Journal"
#   scripts/formal/run-tla.sh --record   also rewrite formal/tla/RESULTS.md
#
# A run passes when TLC's verdict equals the manifest's expectation:
#   pass              TLC finds no error
#   violate:<Name>    TLC reports that property <Name> is violated
# So a faithful model that breaks, a mutant that survives, and a recorded
# finding that stops reproducing all fail this script.
set -uo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
tla="$root/formal/tla"
record=0
filter=""
for arg in "$@"; do
  case "$arg" in
    --record) record=1 ;;
    *) filter="$arg" ;;
  esac
done
jar="$("$root/scripts/formal/tla-jar.sh")" || exit 1
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
failures=0
rows=""
total_start=$(date +%s)

while IFS=$'\t' read -r id spec base overrides expect note; do
  case "$id" in ''|\#*) continue ;; esac
  if [ -n "$filter" ] && [[ "$id" != *"$filter"* ]]; then continue; fi
  cfg="$work/$id.cfg"
  cp "$tla/$base" "$cfg"
  if [ "$overrides" != "-" ]; then
    IFS=',' read -ra items <<< "$overrides"
    for item in "${items[@]}"; do
      case "$item" in
        +I:*) echo "INVARIANT ${item#+I:}" >> "$cfg" ;;
        +P:*) echo "PROPERTY ${item#+P:}" >> "$cfg" ;;
        -P:*) sed -i -E "s/^(PROPERTIES.*) ${item#-P:}( |$)/\1\2/" "$cfg" ;;
        -I:*) sed -i -E "s/^(INVARIANTS.*) ${item#-I:}( |$)/\1\2/" "$cfg" ;;
        *=*)
          key="${item%%=*}"; value="${item#*=}"
          if ! grep -qE "^[[:space:]]*${key}[[:space:]]*=" "$cfg"; then
            echo "run $id: constant $key is not in $base" >&2; failures=$((failures + 1)); continue 2
          fi
          sed -i -E "s|^([[:space:]]*${key}[[:space:]]*=).*|\1 ${value}|" "$cfg" ;;
        *) echo "run $id: bad override $item" >&2; failures=$((failures + 1)); continue 2 ;;
      esac
    done
  fi
  out="$work/$id.out"
  start=$(date +%s.%N)
  (cd "$tla" && java -XX:+UseParallelGC -cp "$jar" tlc2.TLC -workers auto \
      -metadir "$work/meta-$id" -config "$cfg" "$spec.tla") > "$out" 2>&1
  end=$(date +%s.%N)
  secs=$(awk -v s="$start" -v e="$end" 'BEGIN { printf "%.1f", e - s }')
  states=$(grep -E "^[0-9,]+ states generated, [0-9,]+ distinct" "$out" | tail -1 \
           | sed -E 's/^([0-9,]+) states generated, ([0-9,]+) distinct.*/\2/')
  depth=$(grep -E "depth of the complete state graph search is" "$out" | sed -E 's/.* is ([0-9]+)\..*/\1/')
  if grep -q "Model checking completed. No error has been found." "$out"; then
    verdict="pass"
  elif violated=$(grep -oE "(Invariant|Action property) [A-Za-z0-9_]+ is violated" "$out" | head -1) && [ -n "$violated" ]; then
    verdict="violate:$(echo "$violated" | awk '{ print $(NF-2) }')"
  elif grep -q "Temporal properties were violated" "$out"; then
    verdict="violate:temporal"
  else
    verdict="error"
  fi
  if [ "$verdict" = "$expect" ]; then
    status="ok"
  else
    status="FAIL"
    failures=$((failures + 1))
    echo "---- $id: expected $expect, got $verdict ----" >&2
    grep -v "^Picked up" "$out" | tail -60 >&2
  fi
  printf '%-4s %-44s expect=%-34s got=%-34s states=%-9s depth=%-4s %ss\n' \
    "$status" "$id" "$expect" "$verdict" "${states:--}" "${depth:--}" "$secs"
  rows+="| \`$id\` | $expect | $verdict | ${states:--} | ${depth:--} | ${secs}s | $note |"$'\n'
  if [ -n "${TLA_KEEP_TRACES:-}" ]; then mkdir -p "$TLA_KEEP_TRACES"; cp "$out" "$TLA_KEEP_TRACES/$id.out"; fi
done < "$tla/runs.tsv"

total=$(( $(date +%s) - total_start ))
if [ "$record" = 1 ] && [ -z "$filter" ] && [ "$failures" = 0 ]; then
  {
    echo "# TLC results"
    echo
    echo "Written by \`scripts/formal/run-tla.sh --record\` (TLC 2.19, tla2tools v1.7.4)."
    echo "States are distinct states; a violated run stops at its first counterexample."
    echo
    echo "| run | expected | TLC verdict | distinct states | depth | time | what it shows |"
    echo "| --- | --- | --- | --- | --- | --- | --- |"
    printf '%s' "$rows"
    echo
    echo "Total wall time: ${total}s."
  } > "$tla/RESULTS.md"
fi
echo "tla: $failures failing run(s), ${total}s"
[ "$failures" = 0 ]
