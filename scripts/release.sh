#!/bin/sh
# Lança uma versão nova: npm run release -- patch|minor|major
#   patch (0.2.0 → 0.2.1): correções
#   minor (0.2.0 → 0.3.0): recursos novos
#   major (0.2.0 → 1.0.0): mudanças que quebram o que já existia
# O que estiver em "## Não lançado" no CHANGELOG.md vira a versão nova. O script sobe a versão no
# package.json, compila o app, faz o commit e a tag vX.Y.Z, manda para o GitHub e cria o release com
# essas notas e o app anexado. É desse release que o Baton instalado se atualiza.
set -e
cd "$(dirname "$0")/.."

kind=${1:-}
case "$kind" in
  patch | minor | major) ;;
  *)
    echo "Uso: npm run release -- patch|minor|major" >&2
    exit 1
    ;;
esac

[ "$(git branch --show-current)" = master ] || { echo "Lance a versão a partir da master." >&2; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "Há mudanças sem commit: faça o commit antes." >&2; exit 1; }
[ "$(uname -s)" = Darwin ] || { echo "Lance a versão num Mac: o release leva o app compilado." >&2; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "Entre no GitHub antes: gh auth login" >&2; exit 1; }
git pull --ff-only --quiet

notes=$(awk '/^## Não lançado/{on=1; next} /^## /{on=0} on' CHANGELOG.md | sed '/./,$!d')
[ -n "$notes" ] || { echo "A seção \"## Não lançado\" do CHANGELOG.md está vazia: escreva o que mudou." >&2; exit 1; }

npm run --silent typecheck

# Até o commit, qualquer falha (como a compilação) desfaz a troca de versão.
trap 'git checkout --quiet HEAD -- package.json package-lock.json CHANGELOG.md' EXIT
trap 'exit 1' INT TERM
version=$(npm version "$kind" --no-git-tag-version | tr -d v)
today=$(date +%Y-%m-%d)
perl -0pi -e "s/^## Não lançado\n/## Não lançado\n\n## $version ($today)\n/m" CHANGELOG.md

sh scripts/build-mac.sh
app=$(ls -d dist/mac*/Baton.app | head -1)
# O atualizador (src/main/updater.ts) procura o zip por este final de nome: -<arquitetura>-mac.zip
zip="dist/Baton-$version-$(node -p process.arch)-mac.zip"
rm -f "$zip"
ditto -c -k --keepParent "$app" "$zip"

git add package.json package-lock.json CHANGELOG.md
git commit --quiet -m "Versão $version"
trap - EXIT INT TERM
git tag -a "v$version" -m "Versão $version"
git push --quiet origin master "v$version"

printf '%s\n' "$notes" | gh release create "v$version" "$zip" --title "Baton $version" --notes-file - >/dev/null
echo "Release no GitHub: $(gh release view "v$version" --json url -q .url)"
echo "Versão $version lançada. O Baton instalado avisa em até 4 horas (ou em Baton → Procurar atualizações…)."
