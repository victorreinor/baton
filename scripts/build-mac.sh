#!/bin/sh
# Compila o Baton e deixa o app em dist/mac*/Baton.app. A última linha da saída é o caminho dele.
# Sem certificado da Apple: o app leva uma assinatura local (ad-hoc).
set -e
cd "$(dirname "$0")/.."

rm -rf dist/mac*
npx electron-vite build
CSC_IDENTITY_AUTO_DISCOVERY=false npx electron-builder --mac dir

app=$(ls -d dist/mac*/Baton.app | head -1)
codesign --force --deep --sign - "$app"
codesign --verify --deep --strict "$app"
echo "$app"
