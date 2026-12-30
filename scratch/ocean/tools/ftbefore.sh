#!/bin/sh
# usage (from scratch/ocean): sh tools/ftbefore.sh <arguments of tools/ft.sh>
# One frame-time run of the renderer as it was at d7d4a3e0, so that a before and an after run can
# stand back to back (REPORT.md section 21). The tree must be committed; the files come back at exit.
files="scene.ts src/water.shade.ts src/scene.shade.ts src/glitter.shade.ts src/noise.shade.ts"
git diff --quiet HEAD -- $files || { echo "ftbefore: commit these files first"; exit 1; }
trap 'git checkout -q HEAD -- $files' EXIT
git checkout -q d7d4a3e0 -- $files
sh tools/ft.sh "$@"
