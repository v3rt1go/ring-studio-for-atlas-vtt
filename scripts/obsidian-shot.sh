#!/bin/sh
# Screenshots the test vault's Obsidian window as it is on screen. A window in the background does not repaint, so
# `obsidian dev:screenshot` alone returns an old frame: bring Obsidian to the front, take it, give focus back.
# Usage: npm run shot -- /absolute/path.png   (default: ./obsidian-shot.png)
set -eu
out="${1:-$PWD/obsidian-shot.png}"
front=$(osascript -e 'tell application "System Events" to get name of first application process whose frontmost is true')
trap 'open -a "$front"' EXIT
open -a Obsidian
sleep 1.5
obsidian vault=test-vault dev:screenshot path="$out" >/dev/null
echo "$out"
