#!/bin/sh
# Seeds the database, starts NodeGoat with coverage on, runs the app tests, writes coverage/lcov.info.
# Exits non-zero when a test fails.
cd "$(dirname "$0")/../.."
rm -rf .nyc_output coverage
PATH="$PWD/node_modules/.bin:$PATH"; LOGS="$(mktemp -d)"; export PATH NW_PID_FILE="$LOGS/server.pid"
nyc --silent grunt db-reset > "$LOGS/seed.log" 2>&1
nyc --silent --no-clean node -r ./test/app/stop.js server.js > "$LOGS/server.log" 2>&1 &
i=0; until node -e 'require("http").get("http://localhost:4000/login",r=>process.exit(r.statusCode==200?0:1)).on("error",()=>process.exit(1))'; do i=$((i+1)); [ $i -gt 30 ] && { echo "server did not start"; tail -5 "$LOGS/server.log"; exit 2; }; sleep 1; done
# The demo users that artifacts/db-reset.js puts in the fresh database
BASE_URL=http://localhost:4000 ADMIN_PW=Admin_123 USER1_PW=User1_123 USER2_PW=User2_123 mocha --timeout 20000 test/app/*.test.js; rc=$?
[ $rc -ne 0 ] && rc=1 # mocha exits with the number of failed tests
kill -TERM "$(cat $LOGS/server.pid)"
sleep 2
nyc report --reporter=lcov --reporter=text
rm -rf .nyc_output
exit $rc
