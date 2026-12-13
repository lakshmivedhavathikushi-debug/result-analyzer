#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then echo "Node.js is not installed. Download the LTS version from https://nodejs.org"; read -r -p "Press Enter to close"; exit 1; fi
echo "Starting Result Analyzer... keep this window open."
node server/server.js
