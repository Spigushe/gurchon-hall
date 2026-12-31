#!/usr/bin/env bash
# Copies to this computer the SQLite backups of gurchon-hall taken on the VPS
# (Lot 12, D3, P6 of docs/lots/12-consolidation/plan.md). To be run in WSL, with
# the ssh key of the playbook.
#
# The VPS keeps fourteen days of copies (one per night, one before each
# deployment, in ~/backups/gurchon-hall). This script lists those copies over ssh
# and fetches with scp the ones missing from ops/sauvegardes/ (ignored by git;
# --destination for another directory). It never deletes anything, neither here nor
# on the server: this computer keeps everything, it is the second copy. A copy is
# first written under a hidden name (.NAME.part), then renamed if its size is the
# one the server announced, so an interrupted copy is tried again on the next run.
# The server also writes its copies under a hidden name (scripts/compare_db.py
# backup): running this script during the nightly backup never takes a
# half-written copy.
#
# Usage, from any directory:
#   bash ops/fetch_backups.sh
#   bash ops/fetch_backups.sh --dry-run           # says what would be copied, writes nothing
#   bash ops/fetch_backups.sh --environment staging   # into ops/sauvegardes/staging/
#   bash ops/fetch_backups.sh --destination <directory>
#   bash ops/fetch_backups.sh --remote user@host
#
# By default, the host and the user come from ops/hosts.ini (the inventory of the
# playbook). ssh runs in BatchMode: without a usable key, the script fails instead
# of waiting for a password, which suits cron. Scheduling and restoring:
# docs/reference/deploiement.md, section on backups and restoring.
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
destination=""
environment="production"
remote=""
dry_run=false
# Same pattern as the server (vtes-<date>.db, vtes-avant-deploiement-<date>.db): a
# name that does not match is neither copied nor passed to scp.
name_pattern='^vtes-[A-Za-z0-9-]+\.db$'

usage() {
    sed -n '2,27p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
}

while [[ $# -gt 0 ]]; do
    case "$1" in
        --destination) destination="$2"; shift 2 ;;
        --environment) environment="$2"; shift 2 ;;
        --remote) remote="$2"; shift 2 ;;
        --dry-run) dry_run=true; shift ;;
        -h|--help) usage; exit 0 ;;
        *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
    esac
done

case "$environment" in
    production) remote_dir="backups/gurchon-hall" ;;
    staging) remote_dir="backups/gurchon-hall-staging" ;;
    *) echo "--environment is production or staging, not '$environment'." >&2; exit 2 ;;
esac

inventory_remote() {
    local line host user token
    while IFS= read -r line || [[ -n "$line" ]]; do
        line="${line#"${line%%[![:space:]]*}"}"
        [[ -z "$line" || "$line" == \#* || "$line" == \;* || "$line" == \[* ]] && continue
        read -r -a tokens <<< "$line"
        host="${tokens[0]}"
        user=""
        for token in "${tokens[@]}"; do
            case "$token" in
                ansible_host=*) host="${token#ansible_host=}" ;;
                ansible_user=*) user="${token#ansible_user=}" ;;
            esac
        done
        if [[ -n "$user" ]]; then echo "$user@$host"; else echo "$host"; fi
        return 0
    done < "$script_dir/hosts.ini"
    echo "No host in $script_dir/hosts.ini." >&2
    return 1
}

[[ -n "$remote" ]] || remote="$(inventory_remote)"
if [[ -z "$destination" ]]; then
    destination="$script_dir/sauvegardes"
    [[ "$environment" == staging ]] && destination="$destination/staging"
fi

# GNU find on the VPS: size and name, one copy per line. Copies being written
# (.vtes-*.db.part) do not match the pattern.
if ! listing="$(ssh -o BatchMode=yes "$remote" \
        "find $remote_dir -maxdepth 1 -type f -name 'vtes-*.db' -printf '%s %f\n'")"; then
    echo "ssh $remote failed: missing key, unreachable host or missing directory $remote_dir." >&2
    exit 1
fi

names=()
sizes=()
while read -r size name; do
    [[ -z "${size:-}" ]] && continue
    if [[ ! "$size" =~ ^[0-9]+$ || ! "$name" =~ $name_pattern ]]; then
        echo "Line ignored: $size $name" >&2
        continue
    fi
    names+=("$name")
    sizes+=("$size")
done < <(printf '%s\n' "$listing" | sort -k2)

missing=()
for i in "${!names[@]}"; do
    [[ -e "$destination/${names[$i]}" ]] || missing+=("$i")
done

echo "$remote:$remote_dir -> $destination"
echo "${#names[@]} copies on the server, $(( ${#names[@]} - ${#missing[@]} )) already here, ${#missing[@]} to copy."
if $dry_run; then
    for i in "${missing[@]}"; do
        echo "  to copy: ${names[$i]} (${sizes[$i]} bytes)"
    done
    exit 0
fi

umask 077
mkdir -p "$destination"
cd "$destination"
failures=0
for i in "${missing[@]}"; do
    name="${names[$i]}"
    partial=".$name.part"
    rm -f -- "$partial"
    if ! scp -B -q -p "$remote:$remote_dir/$name" "$partial"; then
        rm -f -- "$partial"
        echo "scp of $name failed." >&2
        failures=$((failures + 1))
        continue
    fi
    received="$(wc -c < "$partial" | tr -d '[:space:]')"
    if [[ "$received" != "${sizes[$i]}" ]]; then
        rm -f -- "$partial"
        echo "$name: $received bytes received, ${sizes[$i]} announced by the server." >&2
        failures=$((failures + 1))
        continue
    fi
    chmod 600 -- "$partial"
    mv -n -- "$partial" "$name"
    echo "  copied: $name"
done

if [[ $failures -gt 0 ]]; then
    echo "$failures copies not fetched; they will be tried again on the next run." >&2
    exit 1
fi
echo "Done."
