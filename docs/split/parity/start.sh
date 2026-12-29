#!/bin/bash
# Starts one dev server per app from the baseline clone; process ids go to pids.txt.
cd /Users/barry/code/sentinel-split/baseline; parity=/Users/barry/code/sentinel-split/parity; : > $parity/pids.txt
grep -v '^#' $parity/apps.sh | while IFS='|' read -r app port components; do
  SENTINEL_COMPONENTS="$components" nohup backend/.venv/bin/sentinel dev --port $port --data-directory $parity/data/$app > $parity/logs/$app.log 2>&1 < /dev/null &
  echo "$app $!" >> $parity/pids.txt
done
