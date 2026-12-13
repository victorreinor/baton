<div align="center">

<img src="docs/icon.png" width="112" height="112" alt="Ícone do Baton: uma batuta de maestro com o rastro do gesto em azul, âmbar e verde">

# Baton

### Reja várias sessões do Claude Code sem perder nenhuma de vista.

Um terminal feito para quem roda o Claude em vários projetos ao mesmo tempo.<br>
Cada aba mostra se o Claude está **🔵 trabalhando**, **🟡 esperando você** ou **🟢 terminou**, e você pula direto para a que precisa de você.

[![Versão](https://img.shields.io/github/v/release/victorreinor/baton?label=vers%C3%A3o&color=6ea8fe)](https://github.com/victorreinor/baton/releases)
![macOS](https://img.shields.io/badge/macOS-testado-111?logo=apple)
![Linux](https://img.shields.io/badge/Linux-em%20breve-555?logo=linux&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white)
![Status](https://img.shields.io/badge/status-protótipo-f5b544)

[Recursos](#-recursos) · [Instalar](#-instalar) · [Ligar o status do Claude](#-ligar-o-status-do-claude) · [Atalhos](#%EF%B8%8F-atalhos) · [Próximos passos](#-próximos-passos)

<br>

<img src="docs/hero.svg" alt="Ilustração do Baton: barra lateral com abas agrupadas por projeto e o status de cada sessão do Claude, terminal no meio e o arquivo clicado aberto no editor ao lado" width="100%">

</div>

<br>

## Por que o Baton?

Com três ou quatro sessões do Claude abertas, a rotina vira ficar trocando de janela para ver qual terminou, qual está parada esperando uma permissão e qual ainda está trabalhando. O Baton junta todas numa janela só, agrupadas por projeto, com o status de cada uma à vista. Quando uma para, ele avisa. Um <kbd>⌘J</kbd> leva você até ela.

E continua sendo o seu terminal: o mesmo `zsh`, o mesmo tema, os mesmos aliases.

<table>
  <tr>
    <td width="33%" valign="top">
      <h3>🎼 Tudo à vista</h3>
      Abas na lateral, agrupadas sozinhas pelo repositório git, com a branch ao lado. Cada sessão do Claude mostra o status, há quanto tempo está assim e quanto do contexto já usou.
    </td>
    <td width="33%" valign="top">
      <h3>🔔 Avisa quando é sua vez</h3>
      Notificação, ícone pulando no Dock e contador de sessões esperando você. <kbd>⌘J</kbd> pula para a próxima que precisa de você.
    </td>
    <td width="33%" valign="top">
      <h3>📝 Clicou, abriu</h3>
      Um clique em <code>src/app.ts:42</code> abre o arquivo no editor ao lado, já na linha. Funciona até com o Claude em tela cheia.
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <h3>⚡ Paleta de comandos</h3>
      <kbd>⌘K</kbd> e algumas letras levam a qualquer aba, grupo ou ação. A busca ignora acentos.
    </td>
    <td width="33%" valign="top">
      <h3>⏪ Conversas antigas</h3>
      <kbd>⌘⇧T</kbd> lista as conversas do Claude na pasta da aba e reabre qualquer uma com <code>claude --resume</code>.
    </td>
    <td width="33%" valign="top">
      <h3>📊 Cotas no rodapé</h3>
      Modelo, effort e contexto em cada aba; as cotas de 5 horas e de 7 dias da conta sempre na barra lateral.
    </td>
  </tr>
</table>

## ✨ Recursos

### Sessões do Claude

- **Status em cada aba.** *trabalhando* (azul), *esperando você* (âmbar) ou *terminou* (verde), com um cronômetro: há quanto tempo o Claude está trabalhando, há quanto está esperando você ou quanto durou a última rodada. Quando uma sessão para e você está em outra aba ou em outro app, chega uma notificação, o ícone pula no Dock e mostra quantas estão esperando você.
- **Próxima sessão esperando você** (<kbd>⌘J</kbd>). Pula para a próxima aba em que o Claude está esperando você; sem nenhuma, para a próxima que terminou.
- **Retomar conversas antigas** (<kbd>⌘⇧T</kbd>). Lista as conversas do Claude na pasta da aba (nome do `/rename` ou título gerado, branch e quando foi) e reabre com `claude --resume` numa aba nova. A que já está aberta numa aba só é ativada.
- **Modelo, effort, contexto e cotas.** Cada aba do Claude mostra o modelo, o effort, o contexto usado e a duração da sessão. As cotas de 5 horas e 7 dias da conta ficam no rodapé da barra lateral.
- **Várias contas do Claude.** Trabalho e pessoal ao mesmo tempo, cada aba com o seu login. Veja [Contas do Claude](#-contas-do-claude).
- **Nome da sessão na aba.** Numa aba com o Claude, o nome é o da sessão (o que você der com `/rename`, ou o título que o Claude cria sozinho); nas outras, o programa que está rodando (`vim`, `python`…). Um nome dado com dois cliques na aba tem prioridade. Nome comprido rola como letreiro na aba ativa e na que está sob o mouse.

### Abas e organização

- **Agrupadas sozinhas.** Cada aba fica no grupo do repositório git em que está, com a branch ao lado: deu `cd mordor-2`, ela passa para o grupo **mordor-2**. Fora de um repositório, o grupo é a própria pasta. Grupo sem abas some.
- **Paleta de comandos** (<kbd>⌘K</kbd>). Digite parte do nome de uma aba, de um grupo ou de uma ação e pule direto para ela.
- **Tela dividida** (<kbd>⌘D</kbd>). Duas abas lado a lado; clicar num lado o torna o ativo. Arrastar uma aba da barra lateral para o terminal também abre as duas lado a lado.
- **Foco entre painéis** (<kbd>⌘⌥←</kbd> e <kbd>⌘⌥→</kbd>). Passa o teclado entre os lados da tela dividida e o editor, dando a volta: mexeu no arquivo, <kbd>⌘⌥←</kbd> volta ao terminal sem tocar no mouse.
- **Abas fechadas** (<kbd>⌘⌥T</kbd>). Fechou sem querer? As últimas 20 abas fechadas ficam guardadas com a pasta, o nome e a conversa do Claude; reabrir volta na mesma pasta e na mesma conversa.
- **Arrastar para reordenar** abas dentro de um grupo e os próprios grupos.
- **Abas restauradas.** Ao reabrir o app, as abas voltam como estavam, cada uma na última pasta em que estava. Uma aba nova (<kbd>⌘T</kbd>) abre na mesma pasta da aba atual.
- **Confirmação antes de fechar.** <kbd>⌘W</kbd> pergunta antes de fechar a aba e <kbd>⌘Q</kbd> antes de sair, avisando se algum Claude ainda está trabalhando. Dá para desligar nas configurações ou marcando "Não perguntar de novo".

### Terminal e editor

- **Seu terminal de sempre.** Cada aba roda o seu shell de login (`zsh -l`), então o oh-my-zsh, o tema, os aliases e os plugins entram do jeito que estão.
- **Caminho clicável.** Um clique em `src/app.ts:42` abre o arquivo no editor embutido (Monaco, o mesmo do VS Code) já na linha certa. Funciona também com o Claude Code em tela cheia, que captura o mouse: o clique num link é do Baton, e os outros cliques continuam indo para o Claude. Se o Claude mudar o arquivo enquanto ele está aberto, o editor recarrega sozinho. Links `https://` abrem no navegador, inclusive os que o próprio Claude Code imprime.
- **Buscar no terminal** (<kbd>⌘F</kbd>). Marca todas as ocorrências na saída, mostra a contagem ("3 de 12"), deixa um tracinho na barra de rolagem onde cada uma está e começa pela mais recente: <kbd>Enter</kbd> sobe, <kbd>⇧Enter</kbd> desce, <kbd>Esc</kbd> fecha. Dá para diferenciar maiúsculas, buscar só a palavra inteira ou usar expressão regular. Com texto selecionado, o ⌘F já busca por ele; no editor, o ⌘F é a busca do próprio editor.
- **Arrastar arquivos** do Finder para o terminal cola os caminhos, o que é útil para mandar arquivos ao Claude.

### Visual

- **Janela transparente e desfocada.** Dá para ajustar a opacidade, a cor do fundo e a intensidade do desfoque do que está atrás da janela, como no Terminal do macOS. O texto continua nítido.
- **Temas** escuro, claro ou o do sistema.
- **Leve.** Renderização por WebGL só na aba visível, e o editor só é carregado quando você abre o primeiro arquivo.

## 🚀 Instalar

Precisa do Node 22 ou mais novo e das Command Line Tools da Apple (`xcode-select --install`), porque o `node-pty` é compilado na instalação.

```sh
git clone git@github.com:victorreinor/baton.git
cd baton
npm install
npm run install:mac   # instala em Aplicativos (Spotlight, Launchpad e Dock)
```

Feche o Baton antes de rodar o `install:mac`; rode de novo para atualizar.

<details>
<summary><b>Outras formas de rodar</b></summary>

<br>

```sh
npm run build && npm start   # versão compilada, sem instalar
npm run dev                  # com recarga automática, para mexer no código
npm run dist:mac             # gera dist/Baton-<versão>.dmg
npm run dist:linux           # gera AppImage e .deb
```

</details>

## 🔌 Ligar o status do Claude

Abra **Configurações** (<kbd>⌘</kbd> <kbd>,</kbd>) e, em **Claude Code**, clique em **Ativar integração** (ou **Atualizar integração**, se você ativou numa versão anterior). Pronto: as abas passam a mostrar o status de cada sessão.

<details>
<summary><b>O que a integração muda e como funciona</b></summary>

<br>

A integração adiciona hooks em `~/.claude/settings.json` e passa a sua barra de status por `~/.claude/baton/statusline.sh`, que manda uma cópia do JSON dela para a aba e roda a sua barra original sem mudança. Antes, o arquivo é copiado para `settings.json.baton-backup`. Os hooks de outras ferramentas continuam lá.

Cada aba recebe `BATON_TAB_ID`, `BATON_PORT` e `BATON_TOKEN` no ambiente. Os hooks mandam o evento do Claude (`UserPromptSubmit`, `PostToolUse`, `PermissionRequest`, `Notification`, `Stop`, `SessionEnd`) para um servidor HTTP do Baton que só escuta em `127.0.0.1`. Fora do Baton essas variáveis não existem, e o hook sai sem fazer nada.

Para desfazer, clique em **Remover integração**: os hooks saem e a sua barra de status volta a ser a original.

</details>

## 👥 Contas do Claude

Em **Configurações** → **Contas do Claude**, clique em **Adicionar conta** e depois em **Entrar**, que abre uma aba com o `/login` daquela conta. A conta que você já usa é a padrão.

- **Por pasta.** Adicione pastas a uma conta (ou clique com o botão direito no grupo → **Conta desta pasta**): as abas abertas nelas, e nas pastas abaixo, já começam nessa conta.
- **Por aba.** O botão com o nome da conta, no cabeçalho, troca a conta da aba. Trocar reabre o terminal na mesma pasta, porque o ambiente de um shell não muda depois de aberto.
- **Troca rápida** (<kbd>⌘⇧A</kbd>, ou <kbd>Ctrl+Shift+A</kbd> no Linux). Passa a aba para a próxima conta, sem logout. Com o Claude aberto, ele volta na mesma conversa, que é copiada para o histórico da conta nova. Dá para desligar em **Continuar a conversa ao trocar de conta**.
- **Aviso.** Se a aba estiver numa conta diferente da marcada para a pasta, o cabeçalho avisa.

<details>
<summary><b>Como funciona</b></summary>

<br>

Cada conta extra é uma pasta de configuração (por exemplo, `~/.claude-pessoal`), passada ao shell da aba em `CLAUDE_CONFIG_DIR`. Por isso login, histórico, `CLAUDE.md`, skills e MCPs são separados por conta. A conta padrão usa `~/.claude`, sem a variável. A integração de status é instalada em todas.

Se o seu `.zshrc` exporta `CLAUDE_CONFIG_DIR`, ele passa por cima da escolha do Baton. Uma `ANTHROPIC_API_KEY` no ambiente também pode ter prioridade sobre o login.

Remover uma conta não apaga a pasta dela.

</details>

## ⌨️ Atalhos

Os que você vai usar o tempo todo:

| | macOS | Linux |
|---|---|---|
| Paleta de comandos | <kbd>⌘K</kbd> | <kbd>Ctrl+Shift+P</kbd> |
| Próxima sessão esperando você | <kbd>⌘J</kbd> | <kbd>Ctrl+Shift+J</kbd> |
| Retomar conversa do Claude | <kbd>⌘⇧T</kbd> | <kbd>Ctrl+Shift+Alt+T</kbd> |
| Dividir ou juntar a tela | <kbd>⌘D</kbd> | <kbd>Ctrl+Shift+D</kbd> |
| Focar o painel à esquerda / à direita | <kbd>⌘⌥←</kbd> / <kbd>⌘⌥→</kbd> | <kbd>Ctrl+Alt+←</kbd> / <kbd>Ctrl+Alt+→</kbd> |
| Buscar no terminal (ou no editor, com o foco nele) | <kbd>⌘F</kbd> | <kbd>Ctrl+Shift+F</kbd> |

<details>
<summary><b>Todos os atalhos</b></summary>

<br>

| Ação | macOS | Linux |
|---|---|---|
| Nova aba | <kbd>⌘T</kbd> | <kbd>Ctrl+Shift+T</kbd> |
| Fechar aba | <kbd>⌘W</kbd> | <kbd>Ctrl+Shift+W</kbd> |
| Reabrir aba fechada | <kbd>⌘⌥T</kbd> | pela paleta (<kbd>Ctrl+Shift+P</kbd>) |
| Ir para a aba 1–9 | <kbd>⌘1</kbd>–<kbd>⌘9</kbd> | <kbd>Alt+1</kbd>–<kbd>Alt+9</kbd> |
| Próxima / anterior | <kbd>⌘⇧]</kbd> / <kbd>⌘⇧[</kbd> ou <kbd>Ctrl+Tab</kbd> | <kbd>Ctrl+PgDn</kbd> / <kbd>Ctrl+PgUp</kbd> |
| Renomear aba | <kbd>⌘⇧R</kbd> ou dois cliques | <kbd>Ctrl+Shift+R</kbd> |
| Abrir pasta numa aba nova | <kbd>⌘⇧O</kbd> | <kbd>Ctrl+Shift+O</kbd> |
| Mostrar ou esconder a barra lateral | <kbd>⌘B</kbd> | <kbd>Ctrl+Shift+B</kbd> |
| Mostrar ou esconder o editor | <kbd>⌘E</kbd> | <kbd>Ctrl+Shift+E</kbd> |
| Salvar no editor | <kbd>⌘S</kbd> | <kbd>Ctrl+S</kbd> |
| Fechar o arquivo do editor (com o foco nele) | <kbd>⌘W</kbd> | <kbd>Ctrl+Shift+W</kbd> |
| Fechar aba ou arquivo | clique com o botão do meio | clique com o botão do meio |
| Ocorrência anterior / próxima | <kbd>⌘G</kbd> / <kbd>⌘⇧G</kbd> | <kbd>F3</kbd> / <kbd>Shift+F3</kbd> |
| Limpar terminal | <kbd>⌘⇧K</kbd> | <kbd>Ctrl+Shift+K</kbd> |
| Tamanho da fonte | <kbd>⌘=</kbd> / <kbd>⌘-</kbd> / <kbd>⌘0</kbd> | <kbd>Ctrl+=</kbd> / <kbd>Ctrl+-</kbd> / <kbd>Ctrl+0</kbd> |
| Configurações | <kbd>⌘,</kbd> | <kbd>Ctrl+,</kbd> |

No terminal do Mac também valem <kbd>⌘←</kbd>/<kbd>⌘→</kbd> (início e fim da linha), <kbd>⌥←</kbd>/<kbd>⌥→</kbd> (palavra), <kbd>⌘⌫</kbd> (apaga a linha) e <kbd>⇧↩</kbd> (nova linha no Claude Code).

</details>

## 🛠️ Como é feito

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

### Versões

O que mudou em cada versão fica no [CHANGELOG.md](CHANGELOG.md), e a versão do app aparece no rodapé das configurações. Para lançar uma, escreva as mudanças em **Não lançado** no CHANGELOG e rode:

```sh
npm run release -- minor   # ou patch (correções) / major
```

O script sobe a versão, faz o commit e a tag `vX.Y.Z`, manda para o GitHub e cria o release com as notas do CHANGELOG.

## 🧭 Próximos passos

- [x] Buscar no terminal (⌘F) em tudo o que já passou pela aba
- [ ] Testar e ajustar no Ubuntu
- [ ] Painel com o diff do que o Claude mudou
- [ ] Restaurar o conteúdo das abas, não só as pastas
- [ ] Pasta de trabalho separada (git worktree) para cada tarefa
- [ ] Reabrir o app com as sessões do Claude retomadas: o Baton já sabe qual conversa estava em cada aba, então pode rodar `claude --resume` sozinho
- [ ] Biblioteca de prompts: guardar os prompts mais usados e mandar pela paleta para a aba atual
- [ ] Mandar o mesmo prompt para várias abas de uma vez (o mesmo ajuste em vários repositórios)
- [ ] Status do CI na barra lateral, ao lado da branch de cada grupo: rodando, passou ou quebrou
- [ ] Aviso no celular quando uma sessão fica esperando você

<br>

<div align="center">
<sub>Feito para reger o Claude Code, uma aba de cada vez. 🎼</sub>
</div>
