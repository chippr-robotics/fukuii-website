#!/bin/sh
# Run by the nginx image's entrypoint before nginx starts. Keeps the issue API running beside nginx. If it stops, the
# site is unaffected and the report page offers GitHub instead.
(
    while true; do
        su -s /bin/sh nobody -c 'exec node /app/server/server.js' || true
        echo "issue API stopped; restarting in 5 s" >&2
        sleep 5
    done
) &
