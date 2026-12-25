#!/usr/bin/env bash
# Install CtrlPen for this Linux user. Safe to run again to update it.
# Optional: --name 'AX4 Plotter' --preset ax4 --yes, to answer the questions beforehand.
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
source=$(cd "$here/../.." && pwd)
home=${XDG_DATA_HOME:-$HOME/.local/share}/ctrlpen
helper=$home/helper
apps=${XDG_DATA_HOME:-$HOME/.local/share}/applications
autostart=${XDG_CONFIG_HOME:-$HOME/.config}/autostart
name='' preset='' yes=''
while [ $# -gt 0 ]; do
  case $1 in
    --name) name=${2?}; shift 2 ;;
    --preset) preset=${2?}; shift 2 ;;
    --yes) yes=1; shift ;;
    *) echo "Unknown option: $1" >&2; exit 1 ;;
  esac
done
fail() { echo "$*" >&2; exit 1; }

[ "$(id -u)" -ne 0 ] || fail 'Run this as yourself, not as root. It asks for your password only if CUPS needs it.'
[ -f "$source/dist/index.html" ] || fail "The app is not built: $source/dist is missing. Run 'npm run build' first."
command -v lpadmin >/dev/null || [ -x /usr/sbin/lpadmin ] || fail 'CUPS is not installed. Install the package "cups" first.'
export PATH=$HOME/.local/bin:$PATH:/usr/sbin

if ! command -v uv >/dev/null; then
  command -v curl >/dev/null || fail 'CtrlPen needs uv. Install it from https://docs.astral.sh/uv/ and run this again.'
  answer=y
  [ -n "$yes" ] || read -rp 'CtrlPen needs uv, a free tool that runs its print helper. Download it now from astral.sh? [Y/n] ' answer
  case ${answer:-y} in [yYsS]*) ;; *) fail 'uv was not installed. Get it from https://docs.astral.sh/uv/ and run this again.' ;; esac
  # To a file first: a download that breaks off must not run by half.
  script=$(mktemp)
  curl -LsSf https://astral.sh/uv/install.sh -o "$script" && sh "$script"
  rm -f "$script"
  command -v uv >/dev/null || fail 'uv could not be installed. Get it from https://docs.astral.sh/uv/ and run this again.'
fi

[ ! -x "$home/ctrlpen" ] || "$home/ctrlpen" stop
mkdir -p "$home" "$helper" "$apps" "$autostart" "$HOME/.local/bin"
rm -rf "$home/app" "$helper/src"
cp -r "$source/dist" "$home/app"
# Keep .venv when updating, so only what changed is downloaded.
cp -r "$here/../src" "$here/../pyproject.toml" "$here/../uv.lock" "$here/../README.md" "$here/../LICENSE" "$helper/"
uv sync --project "$helper" --no-dev --frozen --no-editable --reinstall-package pen-printer --quiet || fail 'uv could not install the print helper.'
install -m 755 "$here/ctrlpen" "$home/ctrlpen"
ln -sf "$home/ctrlpen" "$HOME/.local/bin/ctrlpen"

entry() { # what to run, extra lines
  printf '[Desktop Entry]\nType=Application\nName=CtrlPen\nComment=Print to a pen plotter\nIcon=%s\nExec="%s" %s\n%s\n' \
    "$home/app/pwa-192x192.png" "$home/ctrlpen" "$1" "$2"
}
entry open 'Categories=Graphics;Printing;' >"$apps/ctrlpen.desktop"
# Part of the desktop session, not a system service, because it opens the browser.
entry run 'NoDisplay=true' >"$autostart/ctrlpen.desktop"

"$home/ctrlpen" start
if [ -z "$("$home/ctrlpen" list)" ]; then
  [ -n "$name" ] || read -rp 'Name for your plotter in the print dialog (for example AX4 Plotter): ' name
  [ -n "$preset" ] || read -rp 'Machine preset (ax4, 4xidraw, eleksdraw, grbl-plotter, axidraw-v3): ' preset
  "$home/ctrlpen" add --name "$name" --preset "$preset"
fi

echo 'CtrlPen is installed and waiting for prints. To open it yourself, look for CtrlPen in the applications menu.'
for group in dialout uucp; do
  if getent group "$group" >/dev/null && ! id -nG "$(id -un)" | grep -qw "$group"; then
    echo "To let the browser use the plotter's USB port, run this once, then log out and in again:"
    echo "  sudo usermod -aG $group $(id -un)"
    break
  elif getent group "$group" >/dev/null; then break; fi
done
