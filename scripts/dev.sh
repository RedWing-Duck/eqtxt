#!/bin/bash
set -e
cd -- "$(dirname -- "$0")/.."
export PATH=/home/john/.config/nvm/versions/node/v24.22.2/bin:$PATH
exec npm run dev -- --port 5173 --strictPort
