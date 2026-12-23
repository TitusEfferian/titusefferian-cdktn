#!/usr/bin/env bash
# Plans or deploys the stacks, and writes the result as Markdown for the PR comment.
# Usage: COMMIT=<sha> infra.sh plan|deploy <markdown file>
set -euo pipefail

out=$2
run=$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID/attempts/$GITHUB_RUN_ATTEMPT
tmp=$(mktemp -d)
max=60000 # GitHub rejects comments over 65,536 characters
failed=0
rows=()

cdktn() { npx cdktn "$@" 2>&1 | tee "$tmp/log"; }

# The error in CDKTN's log, without the stack trace after it.
error_excerpt() {
  awk '/^([^ ]+  )?Error: /{on=1} /Invoking Terraform CLI failed/{exit} on' "$tmp/log" > "$tmp/error"
  [ -s "$tmp/error" ] || tail -n 30 "$tmp/log" > "$tmp/error"
  head -n 100 "$tmp/error"
}

# Turns `terraform show -json` into "1 to add, 2 to change". That JSON has secrets in plain
# text: only ever pipe it in here, never save or print it.
count_changes='
  . as $plan
  | [.resource_changes[]? | select(.mode == "managed") | .change] as $changes
  | def count(f): $changes | map(select(f)) | length | select(. > 0);
  [
    (count(.importing) | "\(.) to import"),
    (count(.actions == ["create"]) | "\(.) to add"),
    (count(.actions == ["update"]) | "\(.) to change"),
    (count(.actions | sort == ["create", "delete"]) | "⚠️ **\(.) to replace**"),
    (count(.actions == ["delete"]) | "⚠️ **\(.) to destroy**")
  ]
  | if . != [] then join(", ")
    elif $plan.applyable then "Only outputs or state"
    else "No changes" end'

header() { # title, table columns
  printf '### %s\n\nCommit %s · [See the run](%s)\n\n' "$1" "$COMMIT" "$run"
  printf '%s\n' "$2" "$(sed -E 's/[^|]+/ --- /g' <<< "$2")" "${rows[@]}"
}

# A collapsible block with a file's text, cut to fit in the given number of bytes.
details() { # title, file, bytes, [open]
  local file=$2 room=$(($3 - 500)) fence='```' note=
  if (($(wc -c < "$file") > room)); then
    head -c "$room" "$file" | sed '$d' > "$tmp/cut" # sed drops the last, partial line
    file=$tmp/cut
    note=$'\n'"✂️ Too long for a comment. [The run]($run) has the rest."$'\n'
  fi
  while grep -qF "$fence" "$file"; do fence+='`'; done
  printf '\n<details%s><summary>%s</summary>\n\n%s\n' "${4:+ $4}" "$1" "$fence"
  cat "$file"
  printf '\n%s\n%s\n</details>\n' "$fence" "$note"
}

plan() {
  local dir stack by changes left
  local stacks=(cdktf.out/stacks/*)
  for dir in "${stacks[@]}"; do
    stack=${dir##*/}
    case $stack in live-*) by="CI on merge" ;; *) by="by hand" ;; esac
    if cdktn diff "$stack" --skip-synth &&
      terraform -chdir="$dir" show -no-color plan > "$tmp/$stack.txt" &&
      changes=$(terraform -chdir="$dir" show -json plan | jq -r "$count_changes"); then
      rows+=("| \`$stack\` | ✅ Planned | $changes | $by |")
    else
      failed=1
      error_excerpt > "$tmp/$stack.txt"
      rows+=("| \`$stack\` | ❌ Plan failed | — | $by |")
    fi
  done

  local title="✅ Terraform plan"
  ((failed)) && title="❌ Terraform plan failed"
  header "$title" "| Stack | Result | Changes | Deployed |" > "$out"
  left=${#stacks[@]}
  for dir in "${stacks[@]}"; do
    stack=${dir##*/}
    # Each plan may use an equal share of what the ones before it left over.
    details "<code>$stack</code>" "$tmp/$stack.txt" $(((max - $(wc -c < "$out")) / left)) >> "$out"
    left=$((left - 1))
  done
}

deploy() {
  local dir stack counts
  cdktn deploy 'live-*' --auto-approve || failed=1
  for dir in cdktf.out/stacks/live-*; do
    stack=${dir##*/}
    # Stacks deploy at the same time. A line without a stack name belongs to the last one named.
    counts=$(awk -v stack="$stack" '
      /^live-[^ ]+  / { current = $1 }
      current == stack && sub(/.*Apply complete! Resources: /, "") { sub(/\.$/, ""); print; exit }
    ' "$tmp/log")
    if [ -n "$counts" ]; then
      rows+=("| \`$stack\` | ✅ Deployed | $counts |")
    elif ((failed)); then
      rows+=("| \`$stack\` | ❌ Not finished | — |")
    else
      rows+=("| \`$stack\` | ✅ Deployed | See the run |")
    fi
  done

  if ((failed)); then
    header "❌ Deploy failed" "| Stack | Result | Changes |" > "$out"
    printf '\nAnything changed before the error stays changed.\n' >> "$out"
    error_excerpt > "$tmp/excerpt"
    details "Error" "$tmp/excerpt" $((max - $(wc -c < "$out"))) open >> "$out"
  else
    header "✅ Deployed" "| Stack | Result | Changes |" > "$out"
  fi
}

"$1"
exit "$failed"
