# Baton

Terminal em Electron para orquestrar sessões do Claude Code. Interface e textos em pt-BR; identificadores em inglês.

## Comandos

- `npm run build && npm start`: compila e abre a versão compilada.
- `npm run dev`: abre com recarga automática.
- `npm run typecheck`: TypeScript sem emitir.
- `npm run install:mac`: compila, assina localmente (ad-hoc) e instala em `/Applications/Baton.app`. O app instalado usa as mesmas abas e configurações do `npm start`.
- `npm run icon`: gera `build/icon.icns`, `build/icons/*.png` e `docs/icon.png` a partir de `build/icon.svg`.
- `BATON_USER_DATA=/tmp/baton-test npx electron . --remote-debugging-port=9334`: segunda instância com dados próprios, para testar sem mexer nas abas do dia a dia.

## Armadilhas

- `node-pty` é nativo: o `postinstall` recompila para a versão do Electron. Se o terminal não abrir depois de atualizar o Electron, rode `npm run rebuild`.
- O Monaco só é importado por `exports` do pacote: use `monaco-editor/editor/...` e `monaco-editor/language/...`, nunca `monaco-editor/esm/vs/...`.
- Compilar com o app aberto troca os arquivos de `out/`. O Monaco é pré-carregado logo depois da abertura para que uma janela já aberta não perca o editor, mas o resto do código só muda reabrindo o app.
- Com o mouse capturado pelo programa (Claude Code em tela cheia), o xterm não ativa links; `terminal.ts` intercepta o clique sobre um link já encontrado (`linkCache`).
- Um contexto WebGL por aba visível; a aba escondida descarta o seu (o Chromium limita uns 16 contextos).
- Os hooks do Claude ficam em `~/.claude/settings.json`, marcados pela string `BATON_TAB_ID`. A instalação e a remoção só mexem nas entradas com essa marca.
- No Mac, `⌘ + tecla` nunca chega ao shell (`handleKey` em `terminal.ts`); os atalhos do app são do menu (`menu.ts`). No Linux, os atalhos levam `Shift` para não roubar `Ctrl+T`, `Ctrl+W` etc. do terminal.
