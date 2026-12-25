#!/usr/bin/env bash
# Try the Linux download on a clean machine with CUPS running: install, print, update, uninstall.
# Never on your own: it uninstalls CtrlPen at the end.
set -euo pipefail
archive=$(realpath "$1")
home=$HOME/.local/share/ctrlpen
export PATH=$HOME/.local/bin:$PATH:/usr/sbin
[ ! -e "$home" ] || { echo 'CtrlPen is already on this computer. This test would remove it.'; exit 1; }
work=$(mktemp -d)
fail() { echo "FAILED: $1"; cat "$home/helper.log" 2>/dev/null; lpstat -t || true; sudo tail -40 /var/log/cups/error_log 2>/dev/null; exit 1; }
check() { local what=$1; shift; if "$@"; then echo "ok: $what"; else fail "$what"; fi; }
within() { for _ in $(seq "$1"); do if eval "$2"; then return 0; fi; sleep 1; done; return 1; }

tar -xzf "$archive" -C "$work"
check 'installs' "$work"/*/install.sh --name 'Test Plotter' --preset ax4 --yes
check 'the plotter is listed' grep -q '"test-plotter"' "$home/plotters.json"
check 'CUPS has the printer' lpstat -p Test_Plotter
check 'it is in the menu and starts with the session' test -s "$HOME/.local/share/applications/ctrlpen.desktop" -a -s "$HOME/.config/autostart/ctrlpen.desktop"

printf 'Hello plotter\n' >"$work/hello.txt"
lp -d Test_Plotter -t 'Hello' "$work/hello.txt"
lp -d Test_Plotter -t 'Again' "$work/hello.txt"
check 'two quick prints are both converted' within 40 '[ "$(ls "$home"/jobs/*/page-1.kgz 2>/dev/null | wc -l)" -eq 2 ]'
check 'with their names' eval 'cat "$home"/jobs/*/job.json | grep -q "\"name\": \"Hello\"" && cat "$home"/jobs/*/job.json | grep -q "\"name\": \"Again\""'
check 'on A4, with nothing lost' eval '[ "$(grep -l "\"warnings\": \[\]" "$home"/jobs/*/job.json | wc -l)" -eq 2 ] && grep -qE "\"widthMm\": (210|209\.99)" "$home"/jobs/*/job.json'
check 'CUPS is done with them' within 20 '[ -z "$(lpstat -o)" ]'

ctrlpen stop
lp -d Test_Plotter -t 'Later' "$work/hello.txt"
sleep 3
ctrlpen start
check 'a print made while the helper was off arrives later' within 60 '[ "$(ls "$home"/jobs/*/page-1.kgz | wc -l)" -eq 3 ]'

before=$(cat "$home/plotters.json")
check 'updates without asking again' eval '"$work"/*/install.sh </dev/null'
check 'the update keeps the plotter' test "$(cat "$home/plotters.json")" = "$before"
check 'uninstalls' ctrlpen uninstall
check 'the files are gone' test ! -e "$home"
check 'and the printer' eval '! lpstat -p Test_Plotter 2>/dev/null'
