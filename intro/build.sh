#!/usr/bin/env bash
# 인트로를 three.js와 함께 한 파일로 묶는다: intro/intro.js → assets/intro.js
# 처음 한 번: (cd intro && npm install three esbuild)
set -e
cd "$(dirname "$0")"
npx esbuild intro.js --bundle --format=esm --minify --target=es2020 --legal-comments=eof --outfile=../assets/intro.js
