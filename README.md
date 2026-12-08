<div align="center">

<img src="docs/icon.png" width="128" height="128" alt="Ícone do Baton: uma batuta de maestro com o rastro do gesto em azul, âmbar e verde">

# Baton

**Um terminal para reger várias sessões do Claude Code ao mesmo tempo. As abas ficam numa barra lateral, agrupadas por projeto, e cada uma mostra se o Claude está trabalhando, esperando você ou já terminou. Clique num caminho de arquivo e ele abre num editor ali do lado.**

![Electron](https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white)
![macOS](https://img.shields.io/badge/macOS-testado-111?logo=apple)
![Linux](https://img.shields.io/badge/Linux-em%20breve-555?logo=linux&logoColor=white)
![Status](https://img.shields.io/badge/status-protótipo-f5b544)

</div>

## O que ele faz

- **Seu terminal de sempre.** Cada aba roda o seu shell de login (`zsh -l`), então o oh-my-zsh, o tema, os aliases e os plugins entram do jeito que estão.
- **Abas na lateral, agrupadas sozinhas.** Cada aba fica no grupo do repositório git em que está, com a branch ao lado: deu `cd mordor-2`, ela passa para o grupo **mordor-2**. Fora de um repositório, o grupo é a própria pasta. Grupo sem abas some. A aba ativa fica bem destacada, e o nome dela aparece grande no topo. Numa aba com o Claude, o nome é o da sessão (o que você der com `/rename`, ou o título que o Claude cria sozinho); nas outras, o programa que está rodando (`vim`, `python`…). Um nome dado com dois cliques na aba tem prioridade. Nome comprido rola como letreiro na aba ativa e na que está sob o mouse.
- **Status do Claude em cada aba.** *trabalhando* (azul), *esperando você* (âmbar) ou *terminou* (verde). Quando uma sessão para e você está em outra aba ou em outro app, chega uma notificação, o ícone pula no Dock e mostra quantas estão esperando você.
- **Buscar no terminal** (<kbd>⌘F</kbd>). Marca todas as ocorrências na saída, mostra a contagem ("3 de 12"), deixa um tracinho na barra de rolagem onde cada uma está e começa pela mais recente: <kbd>Enter</kbd> sobe, <kbd>⇧Enter</kbd> desce, <kbd>Esc</kbd> fecha. Dá para diferenciar maiúsculas, buscar só a palavra inteira ou usar expressão regular. Com texto selecionado, o ⌘F já busca por ele; no editor, o ⌘F é a busca do próprio editor.
- **Paleta de comandos** (<kbd>⌘K</kbd>). Digite parte do nome de uma aba, de um grupo ou de uma ação e pule direto para ela. A busca ignora acentos.
- **Próxima sessão esperando você** (<kbd>⌘J</kbd>). Pula para a próxima aba em que o Claude está esperando você; sem nenhuma, para a próxima que terminou.
- **Retomar conversas antigas** (<kbd>⌘⇧T</kbd>). Lista as conversas do Claude na pasta da aba (nome do `/rename` ou título gerado, branch e quando foi) e reabre com `claude --resume` numa aba nova. A que já está aberta numa aba só é ativada.
- **Modelo, effort, contexto e cotas.** Cada aba do Claude mostra o modelo, o effort, o contexto usado e a duração da sessão. As cotas de 5 horas e 7 dias da conta ficam no rodapé da barra lateral. Na barra lateral, a aba mostra também há quanto tempo o Claude está trabalhando, esperando você ou quanto durou a última rodada.
- **Tela dividida** (<kbd>⌘D</kbd>). Duas abas lado a lado; clicar num lado o torna o ativo. Arrastar uma aba da barra lateral para o terminal também abre as duas lado a lado.
- **Arrastar para reordenar** abas dentro de um grupo e os próprios grupos.
- **Temas** escuro, claro ou o do sistema.
- **Caminho clicável.** Um clique em `src/app.ts:42` abre o arquivo no editor embutido (Monaco, o mesmo do VS Code) já na linha certa. Funciona também com o Claude Code em tela cheia, que captura o mouse: o clique num link é do Baton, e os outros cliques continuam indo para o Claude. Se o Claude mudar o arquivo enquanto ele está aberto, o editor recarrega sozinho. Links `https://` abrem no navegador, inclusive os que o próprio Claude Code imprime.
- **Janela transparente e desfocada.** Dá para ajustar a opacidade, a cor do fundo e a intensidade do desfoque do que está atrás da janela, como no Terminal do macOS. O texto continua nítido.
- **Arrastar arquivos** do Finder para o terminal cola os caminhos, o que é útil para mandar arquivos ao Claude.
- **Confirmação antes de fechar.** <kbd>⌘W</kbd> pergunta antes de fechar a aba e <kbd>⌘Q</kbd> antes de sair, avisando se algum Claude ainda está trabalhando. Dá para desligar nas configurações ou marcando "Não perguntar de novo".
- **Abas restauradas.** Ao reabrir o app, as abas voltam como estavam, cada uma na última pasta em que estava. Uma aba nova (<kbd>⌘T</kbd>) abre na mesma pasta da aba atual.

## Rodar

Precisa do Node 22 ou mais novo e das Command Line Tools da Apple (`xcode-select --install`), porque o `node-pty` é compilado na instalação.

```sh
git clone git@github.com:victorreinor/baton.git
cd baton
npm install
npm run build && npm start   # versão compilada
npm run dev                  # com recarga automática, para mexer no código
```

Para instalar no Mac, em Aplicativos (aparece no Spotlight, no Launchpad e no Dock):

```sh
npm run install:mac   # feche o Baton antes; rode de novo para atualizar
```

Para gerar o instalador:

```sh
npm run dist:mac     # dist/Baton-<versão>.dmg
npm run dist:linux   # AppImage e .deb
```

### Versões

O que mudou em cada versão fica no [CHANGELOG.md](CHANGELOG.md), e a versão do app aparece no rodapé das configurações. Para lançar uma, escreva as mudanças em **Não lançado** no CHANGELOG e rode:

```sh
npm run release -- minor   # ou patch (correções) / major
```

O script sobe a versão, faz o commit e a tag `vX.Y.Z`, manda para o GitHub e cria o release com as notas do CHANGELOG.

## Ligar o status do Claude

Abra **Configurações** (<kbd>⌘</kbd> <kbd>,</kbd>) e, em **Claude Code**, clique em **Ativar integração** (ou **Atualizar integração**, se você ativou numa versão anterior). Isso adiciona hooks em `~/.claude/settings.json` e passa a sua barra de status por `~/.claude/baton/statusline.sh`, que manda uma cópia do JSON dela para a aba e roda a sua barra original sem mudança. Antes, o arquivo é copiado para `settings.json.baton-backup`. Os hooks de outras ferramentas continuam lá.

Como funciona: cada aba recebe `BATON_TAB_ID`, `BATON_PORT` e `BATON_TOKEN` no ambiente. Os hooks mandam o evento do Claude (`UserPromptSubmit`, `PostToolUse`, `PermissionRequest`, `Notification`, `Stop`, `SessionEnd`) para um servidor HTTP do Baton que só escuta em `127.0.0.1`. Fora do Baton essas variáveis não existem, e o hook sai sem fazer nada.

Para desfazer, clique em **Remover integração**: os hooks saem e a sua barra de status volta a ser a original.

## Atalhos

| Ação | macOS | Linux |
|---|---|---|
| Paleta de comandos | <kbd>⌘K</kbd> | <kbd>Ctrl+Shift+P</kbd> |
| Próxima sessão esperando você | <kbd>⌘J</kbd> | <kbd>Ctrl+Shift+J</kbd> |
| Retomar conversa do Claude | <kbd>⌘⇧T</kbd> | <kbd>Ctrl+Shift+Alt+T</kbd> |
| Dividir ou juntar a tela | <kbd>⌘D</kbd> | <kbd>Ctrl+Shift+D</kbd> |
| Nova aba | <kbd>⌘T</kbd> | <kbd>Ctrl+Shift+T</kbd> |
| Fechar aba | <kbd>⌘W</kbd> | <kbd>Ctrl+Shift+W</kbd> |
| Ir para a aba 1–9 | <kbd>⌘1</kbd>–<kbd>⌘9</kbd> | <kbd>Alt+1</kbd>–<kbd>Alt+9</kbd> |
| Próxima / anterior | <kbd>⌘⇧]</kbd> / <kbd>⌘⇧[</kbd> ou <kbd>Ctrl+Tab</kbd> | <kbd>Ctrl+PgDn</kbd> / <kbd>Ctrl+PgUp</kbd> |
| Renomear aba | <kbd>⌘⇧R</kbd> ou dois cliques | <kbd>Ctrl+Shift+R</kbd> |
| Abrir pasta numa aba nova | <kbd>⌘⇧O</kbd> | <kbd>Ctrl+Shift+O</kbd> |
| Mostrar ou esconder a barra lateral | <kbd>⌘B</kbd> | <kbd>Ctrl+Shift+B</kbd> |
| Mostrar ou esconder o editor | <kbd>⌘E</kbd> | <kbd>Ctrl+Shift+E</kbd> |
| Salvar no editor | <kbd>⌘S</kbd> | <kbd>Ctrl+S</kbd> |
| Fechar o arquivo do editor (com o foco nele) | <kbd>⌘W</kbd> | <kbd>Ctrl+Shift+W</kbd> |
| Fechar aba ou arquivo | clique com o botão do meio | clique com o botão do meio |
| Buscar no terminal (ou no editor, com o foco nele) | <kbd>⌘F</kbd> | <kbd>Ctrl+Shift+F</kbd> |
| Ocorrência anterior / próxima | <kbd>⌘G</kbd> / <kbd>⌘⇧G</kbd> | <kbd>F3</kbd> / <kbd>Shift+F3</kbd> |
| Limpar terminal | <kbd>⌘⇧K</kbd> | <kbd>Ctrl+Shift+K</kbd> |
| Tamanho da fonte | <kbd>⌘=</kbd> / <kbd>⌘-</kbd> / <kbd>⌘0</kbd> | <kbd>Ctrl+=</kbd> / <kbd>Ctrl+-</kbd> / <kbd>Ctrl+0</kbd> |
| Configurações | <kbd>⌘,</kbd> | <kbd>Ctrl+,</kbd> |

No terminal do Mac também valem <kbd>⌘←</kbd>/<kbd>⌘→</kbd> (início e fim da linha), <kbd>⌥←</kbd>/<kbd>⌥→</kbd> (palavra), <kbd>⌘⌫</kbd> (apaga a linha) e <kbd>⇧↩</kbd> (nova linha no Claude Code).

## Como é feito

| Peça | Escolha |
|---|---|
| App | Electron 45 + electron-vite, TypeScript sem framework de UI |
| Terminal | xterm.js 6 com renderização por WebGL (só na aba visível) |
| Shell | node-pty no processo principal, com a saída em lotes de 5 ms |
| Editor | Monaco, carregado só na primeira vez que um arquivo é aberto |

```
src/
  main/       processo principal: janela, shells (pty.ts), hooks do Claude (hooks.ts), arquivos, menu
  preload/    a ponte segura entre a janela e o processo principal
  renderer/   a interface: barra lateral, terminal, editor, configurações
  shared/     tipos usados pelos dois lados
```

As configurações e as abas ficam em `~/Library/Application Support/Baton/` (macOS) ou `~/.config/Baton/` (Linux).

## Próximos passos

- [ ] Testar e ajustar no Ubuntu
- [ ] Painel com o diff do que o Claude mudou
- [ ] Restaurar o conteúdo das abas, não só as pastas
- [ ] Pasta de trabalho separada (git worktree) para cada tarefa
- [ ] Reabrir o app com as sessões do Claude retomadas: o Baton já sabe qual conversa estava em cada aba, então pode rodar `claude --resume` sozinho
- [x] Buscar no terminal (⌘F) em tudo o que já passou pela aba
- [ ] Biblioteca de prompts: guardar os prompts mais usados e mandar pela paleta para a aba atual
- [ ] Mandar o mesmo prompt para várias abas de uma vez (o mesmo ajuste em vários repositórios)
- [ ] Status do CI na barra lateral, ao lado da branch de cada grupo: rodando, passou ou quebrou
- [ ] Aviso no celular quando uma sessão fica esperando você
