#!/bin/sh
# Lança uma versão nova: npm run release -- patch|minor|major
#   patch (0.2.0 → 0.2.1): correções
#   minor (0.2.0 → 0.3.0): recursos novos
#   major (0.2.0 → 1.0.0): mudanças que quebram o que já existia
# O que estiver em "## Não lançado" no CHANGELOG.md vira a versão nova. O script sobe a versão no
# package.json, faz o commit e a tag vX.Y.Z, manda para o GitHub e cria o release com essas notas.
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
git pull --ff-only --quiet

notes=$(awk '/^## Não lançado/{on=1; next} /^## /{on=0} on' CHANGELOG.md | sed '/./,$!d')
[ -n "$notes" ] || { echo "A seção \"## Não lançado\" do CHANGELOG.md está vazia: escreva o que mudou." >&2; exit 1; }

npm run --silent typecheck

version=$(npm version "$kind" --no-git-tag-version | tr -d v)
today=$(date +%Y-%m-%d)
perl -0pi -e "s/^## Não lançado\n/## Não lançado\n\n## $version ($today)\n/m" CHANGELOG.md

git add package.json package-lock.json CHANGELOG.md
git commit --quiet -m "Versão $version"
git tag -a "v$version" -m "Versão $version"
git push --quiet origin master "v$version"

if command -v gh >/dev/null 2>&1; then
  printf '%s\n' "$notes" | gh release create "v$version" --title "Baton $version" --notes-file - >/dev/null
  echo "Release no GitHub: $(gh release view "v$version" --json url -q .url)"
fi
echo "Versão $version lançada. Para atualizar o app instalado: npm run install:mac"
