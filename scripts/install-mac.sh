#!/bin/sh
# Compila o Baton e instala em /Applications, para abrir pelo Spotlight, Launchpad e Dock.
# Sem certificado da Apple: o app leva uma assinatura local (ad-hoc), que basta nesta máquina.
set -e
cd "$(dirname "$0")/.."

sh scripts/build-mac.sh
app=$(ls -d dist/mac*/Baton.app | head -1)

if pgrep -xq Baton; then
  echo "Feche o Baton antes de instalar (⌘Q) e rode de novo." >&2
  exit 1
fi
rm -rf /Applications/Baton.app
ditto "$app" /Applications/Baton.app
xattr -cr /Applications/Baton.app
mdimport /Applications/Baton.app
echo "Baton $(node -p "require('./package.json').version") instalado em /Applications/Baton.app"
