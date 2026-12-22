#!/usr/bin/env bash
# Every check: the files and data, the timing, the screen and the phone page in the computer's own Chrome.
#   pip install fonttools brotli pillow      (Node 22 or newer and Chrome; nothing else to install)
set -uo pipefail
cd "$(dirname "$0")/.."
bad=0
python3 tests/check.py || bad=1
node tests/logic.cjs || bad=1
node tests/phone.test.mjs || bad=1
node tests/page.test.mjs || bad=1
exit $bad
