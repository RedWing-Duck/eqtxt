#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ -d /home/john/.config/nvm/versions/node/v24.22.2/bin ]]; then
  export PATH=/home/john/.config/nvm/versions/node/v24.22.2/bin:$PATH
fi
command -v firefox-esr >/dev/null || { echo 'Firefox ESR is required.' >&2; exit 1; }
: "${MATHBRIDGE_BIDI_PORT:=9226}"
export MATHBRIDGE_BIDI_PORT
[[ "$MATHBRIDGE_BIDI_PORT" =~ ^[0-9]+$ ]] || { echo 'Invalid loopback BiDi port.' >&2; exit 1; }
profile=$(mktemp -d "$PWD/.firefox-chat-XXXXXX")
firefox_pid=''
cleanup() {
  if [[ -n "$firefox_pid" ]]; then kill "$firefox_pid" 2>/dev/null || true; wait "$firefox_pid" 2>/dev/null || true; fi
  rm -rf -- "$profile"
}
trap cleanup EXIT INT TERM
firefox-esr --no-remote --profile "$profile" --remote-debugging-port "$MATHBRIDGE_BIDI_PORT" > "$profile/startup.log" 2>&1 &
firefox_pid=$!
ready=false
for ((attempt=0; attempt<100; attempt++)); do
  if grep -q 'WebDriver BiDi listening' "$profile/startup.log"; then ready=true; break; fi
  if ! kill -0 "$firefox_pid" 2>/dev/null; then break; fi
  sleep 0.2
done
if [[ "$ready" != true ]]; then cat "$profile/startup.log" >&2; exit 1; fi
node "${MATHBRIDGE_FIREFOX_TEST:-tests/firefox-chat.mjs}"
