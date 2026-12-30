# Baton

Terminal em Electron para orquestrar sessões do Claude Code. Interface e textos em pt-BR; identificadores em inglês.

## Comandos

- `npm run build && npm start`: compila e abre a versão compilada.
- `npm run dev`: abre com recarga automática.
- `npm run typecheck`: TypeScript sem emitir.
- `npm run install:mac`: compila, assina localmente (ad-hoc) e instala em `/Applications/Baton.app`. O app instalado usa as mesmas abas e configurações do `npm start`.
- `npm run release -- patch|minor|major`: lança uma versão (sobe o package.json, move o "Não lançado" do `CHANGELOG.md` para a versão nova, compila, commit, tag `vX.Y.Z`, push e release no GitHub com o app anexado). Precisa da master limpa e do "Não lançado" preenchido.
- `npm run icon`: gera `build/icon.icns`, `build/icons/*.png` e `docs/icon.png` a partir de `build/icon.svg`.
- `BATON_USER_DATA=/tmp/baton-test npx electron . --remote-debugging-port=9334`: segunda instância com dados próprios, para testar sem mexer nas abas do dia a dia.

## Armadilhas

- `node-pty` é nativo: o `postinstall` recompila para a versão do Electron. Se o terminal não abrir depois de atualizar o Electron, rode `npm run rebuild`.
- O Monaco só é importado por `exports` do pacote: use `monaco-editor/editor/...` e `monaco-editor/language/...`, nunca `monaco-editor/esm/vs/...`.
- Compilar com o app aberto troca os arquivos de `out/`. Rodando do código (`npm start`/`npm run dev`), o Monaco é pré-carregado logo depois da abertura para que uma janela já aberta não perca o editor; no app instalado ele só carrega ao abrir o primeiro arquivo (economiza ~80 MB). O resto do código só muda reabrindo o app.
- Com o mouse capturado pelo programa (Claude Code em tela cheia), o xterm não ativa links; `terminal.ts` intercepta o clique sobre um link já encontrado (`linkCache`).
- Um contexto WebGL por aba visível; a aba escondida descarta o seu (o Chromium limita uns 16 contextos).
- Os hooks do Claude ficam em `~/.claude/settings.json`, marcados pela string `BATON_TAB_ID`. A instalação e a remoção só mexem nas entradas com essa marca.
- Contas do Claude: a padrão nunca define `CLAUDE_CONFIG_DIR` (definir `~/.claude` explicitamente não é o mesmo que deixar sem). As outras são pastas passadas ao shell no spawn; trocar a conta de uma aba reinicia o terminal dela.
- No Mac, `⌘ + tecla` nunca chega ao shell (`handleKey` em `terminal.ts`); os atalhos do app são do menu (`menu.ts`). No Linux, os atalhos levam `Shift` para não roubar `Ctrl+T`, `Ctrl+W` etc. do terminal.
- Atualização (`updater.ts`): sem certificado da Apple o Squirrel não funciona, então o app baixa `Baton-<versão>-<arch>-mac.zip` do release, confere e troca o próprio `.app` ao sair. O nome do zip em `release.sh` e o filtro em `updater.ts` andam juntos. Só procura sozinho no app instalado; `BATON_UPDATE_URL` aponta para uma lista de releases falsa, para testar.
- Animação contínua (spinner liso, letreiro sem fim) faz a janela transparente redesenhar a 60 fps: medido, 5 a 10% de CPU com o app parado. Use `steps()` ou animação que termina.
