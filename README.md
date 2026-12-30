<div align="center">

<img src="docs/icon.png" width="112" height="112" alt="Ícone do Baton: uma batuta de maestro com o rastro do gesto em azul, âmbar e verde">

# Baton

### Reja várias sessões do Claude Code sem perder nenhuma de vista.

Um terminal feito para quem roda o Claude em vários projetos ao mesmo tempo.<br>
Cada aba mostra se o Claude está **🔵 trabalhando**, **🟡 esperando você** ou **🟢 terminou**, e um clique em qualquer caminho que ele escreve abre o arquivo ao lado.

[![Versão](https://img.shields.io/github/v/release/victorreinor/baton?label=vers%C3%A3o&color=6ea8fe)](https://github.com/victorreinor/baton/releases)
![macOS](https://img.shields.io/badge/macOS-testado-111?logo=apple)
![Linux](https://img.shields.io/badge/Linux-em%20teste-555?logo=linux&logoColor=white)
![Electron](https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white)
![Status](https://img.shields.io/badge/status-protótipo-f5b544)

[Por quê](#-por-que-o-baton) · [Primeiros passos](#-primeiros-passos) · [Clicou, abriu](#-clicou-abriu) · [Status do Claude](#-ligar-o-status-do-claude) · [Contas](#-contas-do-claude) · [Atalhos](#-atalhos) · [Problemas comuns](#-problemas-comuns)

<br>

<img src="docs/screenshots/editor.png" alt="O Baton aberto: barra lateral com quatro sessões do Claude em projetos diferentes e o status de cada uma, o terminal no meio e o arquivo orders.ts aberto no editor ao lado, na linha que o Claude citou" width="100%">

</div>

<br>

## 🎼 Por que o Baton?

Com três ou quatro sessões do Claude abertas, a rotina vira esta:

- você troca de janela para ver qual terminou, qual está parada esperando uma permissão e qual ainda trabalha;
- o Claude escreve `src/routes/orders.ts:9` e você copia o caminho, abre o editor, procura o arquivo, vai até a linha;
- no fim do dia, ninguém sabe mais qual conversa era de qual projeto.

O Baton junta tudo numa janela só, agrupado por projeto, com o status de cada sessão à vista. Quando uma para, ele avisa. Um <kbd>⌘J</kbd> leva você até ela. E o caminho que o Claude escreve vira um link.

E continua sendo o seu terminal: o mesmo `zsh`, o mesmo tema, os mesmos aliases. Ele não substitui o Claude Code nem muda o jeito de usá-lo; só dá um lugar para olhar.

<table>
  <tr>
    <td width="33%" valign="top">
      <h3>🎼 Tudo à vista</h3>
      Abas na lateral, agrupadas sozinhas pelo repositório git, com a branch ao lado. Cada sessão mostra o status, há quanto tempo está assim e quanto do contexto já usou.
    </td>
    <td width="33%" valign="top">
      <h3>🔔 Avisa quando é sua vez</h3>
      Notificação, ícone pulando no Dock e contador de sessões esperando você. <kbd>⌘J</kbd> pula para a próxima que precisa de você.
    </td>
    <td width="33%" valign="top">
      <h3>🔗 Caminho vira link</h3>
      Caminho vira arquivo no editor ao lado (já na linha), pasta vira Finder e endereço vira navegador. Funciona até com o Claude em tela cheia.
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
      <h3>👥 Várias contas</h3>
      Trabalho e pessoal ao mesmo tempo, cada aba com o seu login, e <kbd>⌘⇧A</kbd> troca a conta sem perder a conversa.
    </td>
  </tr>
</table>

## 🚀 Primeiros passos

**O que você precisa**

- macOS (é onde o Baton é testado). No Linux há pacotes, mas o suporte ainda está em teste.
- [Claude Code](https://claude.com/claude-code) instalado, com o comando `claude` funcionando no seu terminal. Sem ele o Baton ainda é um bom terminal, mas não há o que mostrar de status.
- Node 22 ou mais novo e as Command Line Tools da Apple (`xcode-select --install`), porque o `node-pty` é compilado na instalação.

**1. Instale**

```sh
git clone git@github.com:victorreinor/baton.git
cd baton
npm install
npm run install:mac   # compila e instala em Aplicativos (Spotlight, Launchpad e Dock)
```

Feche o Baton antes de rodar o `install:mac`. O app é assinado só localmente (ad-hoc), o que basta nesta máquina. Daí em diante ele se atualiza sozinho: quando sai uma versão, um cartão no pé da barra lateral mostra o que mudou e instala com um clique.

**2. Abra e use como um terminal**

Cada aba é o seu shell de login (`zsh -l`), então tudo o que você já tem continua lá. <kbd>⌘T</kbd> abre uma aba na mesma pasta da atual; <kbd>⌘⇧O</kbd> abre uma pasta numa aba nova. As abas se agrupam sozinhas pelo repositório git em que estão.

**3. Ligue o status do Claude**

Abra **Configurações** (<kbd>⌘,</kbd>) → **Claude Code** → **Ativar integração**. É um clique, dá para desfazer, e está explicado [mais abaixo](#-ligar-o-status-do-claude).

**4. Rode o `claude` numa aba**

Mande um pedido. A aba vira 🔵 enquanto ele trabalha, 🟡 se ele pedir uma permissão e 🟢 quando terminar. Vá para outra aba ou outro app: quando ele parar, o Baton avisa.

<details>
<summary><b>Outras formas de rodar</b></summary>

<br>

```sh
npm run build && npm start   # versão compilada, sem instalar
npm run dev                  # com recarga automática, para mexer no código
npm run dist:mac             # gera dist/Baton-<versão>.dmg
npm run dist:linux           # gera AppImage e .deb
```

Para testar sem mexer nas abas do dia a dia, abra uma segunda instância com dados próprios:

```sh
BATON_USER_DATA=/tmp/baton-test npx electron . --remote-debugging-port=9334
```

</details>

## 👀 Tudo à vista

<table>
  <tr>
    <td width="36%" valign="top">
      <img src="docs/screenshots/barra-lateral.png" alt="Barra lateral do Baton com quatro abas: refatorar pedidos trabalhando, corrigir testes esperando você, novo checkout terminou e migrar para expo trabalhando">
    </td>
    <td valign="top">

A barra lateral é o painel de controle. Cada aba do Claude mostra:

- **o status**: 🔵 *trabalhando*, 🟡 *esperando você* (pediu permissão ou fez uma pergunta) ou 🟢 *terminou*;
- **um cronômetro**: há quanto tempo está trabalhando, há quanto espera por você ou quanto durou a última rodada;
- **o contexto usado** (`34% ctx`), para você saber quando uma conversa está enchendo;
- **o nome da sessão**: o que você der com `/rename`, ou o título que o Claude cria sozinho. Dois cliques na aba dão um nome só seu.

Se o Claude terminar deixando um agente ou shell rodando em segundo plano, a aba diz "agente rodando" (ou "2 shells rodando") em vez de "terminou", e o aviso só chega quando tudo acaba.

No cabeçalho ficam o modelo, o effort, o contexto e a duração da sessão. No rodapé da barra lateral, as cotas de **5 horas** e de **7 dias** da conta.

</td>
  </tr>
</table>

Quando uma sessão para e você está em outra aba ou em outro app, chega uma notificação, o ícone pula no Dock e mostra quantas estão esperando você. <kbd>⌘J</kbd> pula para a próxima aba esperando (sem nenhuma, para a próxima que terminou).

## 📝 Clicou, abriu

O Claude passa o dia escrevendo caminhos, pastas e endereços. No Baton, tudo isso é clicável: passe o mouse, e o que for um link fica sublinhado, com uma dica do que vai acontecer.

<div align="center">
<img src="docs/screenshots/link-hover.png" alt="Terminal do Baton com o caminho src/routes/orders.ts:9 sublinhado e a dica 'Clique para abrir no editor'" width="90%">
</div>

<br>

| O que está no terminal | O que acontece ao clicar |
|---|---|
| `src/routes/orders.ts:9` (arquivo de texto, com linha e coluna opcionais) | Abre no **editor ao lado**, já na linha 9 |
| `docs/fluxo-pedido.png` (PNG, JPG, GIF, WebP, AVIF, BMP, ICO) | Mostra a **imagem** no painel, com o tamanho em pixels |
| `out/coverage/` (uma pasta) | Abre a pasta no **Finder** |
| `http://localhost:3000/health`, `https://…` | Abre no **navegador** |
| PDF, vídeo, áudio, HEIC/TIFF, Word, Excel, PowerPoint, Pages, Numbers, Keynote | Abre no **app padrão** do sistema |
| Links que o próprio Claude Code imprime (OSC 8) | Mesma regra: `https` no navegador, arquivo no editor, pasta no Finder |

Alguns detalhes que fazem diferença:

- **Só vira link o que existe.** O Baton confere o caminho no disco antes de sublinhar, então um texto que só parece caminho não atrapalha. Caminhos relativos são procurados a partir da pasta atual do shell e da pasta do projeto.
- **Funciona com o Claude em tela cheia.** Programas que capturam o mouse normalmente "roubam" todos os cliques. O Baton separa: o clique sobre um link é dele, e todos os outros continuam indo para o Claude.
- **Só o que é seguro abre fora do Baton.** A lista de tipos que vão para o app padrão é fechada de propósito: clicar num caminho nunca executa um programa.

### O editor ao lado

Um clique abre o painel do editor à direita, com o [Monaco](https://microsoft.github.io/monaco-editor/), o mesmo editor do VS Code: cores por linguagem, minimapa, busca (<kbd>⌘F</kbd> com o foco nele) e abas para vários arquivos.

<div align="center">
<img src="docs/screenshots/editor-imagem.png" alt="Painel do editor mostrando a imagem fluxo-pedido.png ao lado de orders.ts, com o tamanho de 900 por 420 pixels no rodapé" width="90%">
</div>

<br>

- **Edita e salva** (<kbd>⌘S</kbd>); uma bolinha na aba avisa o que ainda não foi salvo.
- **Acompanha o Claude.** Se ele mudar o arquivo enquanto está aberto, o editor recarrega sozinho. Se você tinha edições suas ainda não salvas, aparece "Mudou no disco" com um botão **Recarregar**, e nada é perdido.
- **Imagens sempre atuais.** Refez um print? O painel mostra a versão que está no disco.
- **O botão ↗** do painel mostra o arquivo no Finder.
- **Você manda no tamanho.** Arraste a divisória para alargar ou estreitar; <kbd>⌘E</kbd> mostra e esconde o painel.
- **Leve.** O Monaco só é carregado na primeira vez que você abre um arquivo.

O editor não pretende ser o seu editor principal: é para dar uma olhada, ajustar uma linha e voltar ao terminal sem tirar a mão do teclado. <kbd>⌘⌥←</kbd> e <kbd>⌘⌥→</kbd> passam o foco entre os painéis, dando a volta.

## ⚡ Paleta de comandos

<kbd>⌘K</kbd> abre a paleta. Digite parte do nome de uma aba, de um grupo ou de uma ação e pule direto para ela. A busca ignora acentos, e cada aba mostra o status ao lado, então dá para achar "a que está esperando" pelo nome do projeto.

<div align="center">
<img src="docs/screenshots/paleta.png" alt="Paleta de comandos do Baton filtrando por 'checkout', com a aba novo checkout e o grupo aurora-web como resultados" width="90%">
</div>

## 🔌 Ligar o status do Claude

O status das abas vem de dentro do próprio Claude Code, não de adivinhação. Para ligar, abra **Configurações** (<kbd>⌘,</kbd>) → **Claude Code** e clique em **Ativar integração** (ou **Atualizar integração**, se você ativou numa versão anterior).

<div align="center">
<img src="docs/screenshots/integracao.png" alt="Seção Claude Code das configurações com 'Integração ativa' e o botão Remover integração" width="60%">
</div>

<br>

Se o status não aparecer numa sessão que já estava aberta antes de você ativar, feche e abra o `claude` de novo nessa aba.

<details>
<summary><b>O que a integração muda e como funciona</b></summary>

<br>

A integração adiciona hooks em `~/.claude/settings.json` e passa a sua barra de status por `~/.claude/baton/statusline.sh`, que manda uma cópia do JSON dela para a aba e roda a sua barra original sem mudança. Antes, o arquivo é copiado para `settings.json.baton-backup`. Os hooks de outras ferramentas continuam lá.

Cada aba recebe `BATON_TAB_ID`, `BATON_PORT` e `BATON_TOKEN` no ambiente. Os hooks mandam o evento do Claude (`UserPromptSubmit`, `PostToolUse`, `PermissionRequest`, `Notification`, `Stop`, `SessionEnd`) para um servidor HTTP do Baton que só escuta em `127.0.0.1`. Fora do Baton essas variáveis não existem, e o hook sai sem fazer nada.

Para desfazer, clique em **Remover integração**: os hooks saem e a sua barra de status volta a ser a original. A instalação e a remoção só mexem nas entradas marcadas com `BATON_TAB_ID`.

</details>

## 👥 Contas do Claude

Trabalho e pessoal ao mesmo tempo, cada um com o seu login, histórico, `CLAUDE.md`, skills e MCPs. Em **Configurações** → **Contas do Claude**, clique em **Adicionar conta** e depois em **Entrar**, que abre uma aba com o `/login` daquela conta. A conta que você já usa é a padrão.

<div align="center">
<img src="docs/screenshots/contas.png" alt="Seção Contas do Claude das configurações com as contas Principal (padrão) e Pessoal, cada uma com cor, pasta de dados e pastas associadas" width="60%">
</div>

<br>

- **Por pasta.** Adicione pastas a uma conta (ou clique com o botão direito no grupo → **Conta desta pasta**): as abas abertas nelas, e nas pastas abaixo, já começam nessa conta.
- **Por aba.** O botão com o nome da conta, no cabeçalho, troca a conta da aba. Trocar reabre o terminal na mesma pasta, porque o ambiente de um shell não muda depois de aberto.
- **Troca rápida** (<kbd>⌘⇧A</kbd>, ou <kbd>Ctrl+Shift+A</kbd> no Linux). Passa a aba para a próxima conta, sem logout. Com o Claude aberto, ele volta na mesma conversa, que é copiada para o histórico da conta nova. Dá para desligar em **Continuar a conversa ao trocar de conta**.
- **Aviso.** Se a aba estiver numa conta diferente da marcada para a pasta, o cabeçalho avisa.
- **Cota certa.** As cotas de 5 horas e 7 dias do rodapé são as da conta da aba ativa.

<details>
<summary><b>Como funciona</b></summary>

<br>

Cada conta extra é uma pasta de configuração (por exemplo, `~/.claude-pessoal`), passada ao shell da aba em `CLAUDE_CONFIG_DIR`. Por isso login, histórico, `CLAUDE.md`, skills e MCPs são separados por conta. A conta padrão usa `~/.claude`, sem a variável (definir `~/.claude` explicitamente não é o mesmo que deixar sem). A integração de status é instalada em todas.

Se o seu `.zshrc` exporta `CLAUDE_CONFIG_DIR`, ele passa por cima da escolha do Baton. Uma `ANTHROPIC_API_KEY` no ambiente também pode ter prioridade sobre o login.

Remover uma conta não apaga a pasta dela.

</details>

## ✨ Mais recursos

### Abas e organização

- **Agrupadas sozinhas.** Cada aba fica no grupo do repositório git em que está, com a branch ao lado: deu `cd mordor-2`, ela passa para o grupo **mordor-2**. Fora de um repositório, o grupo é a própria pasta. Grupo sem abas some.
- **Tela dividida** (<kbd>⌘D</kbd>). Duas abas lado a lado; clicar num lado o torna o ativo. Arrastar uma aba da barra lateral para o terminal também abre as duas lado a lado.
- **Retomar conversas antigas** (<kbd>⌘⇧T</kbd>). Lista as conversas do Claude na pasta da aba (nome do `/rename` ou título gerado, branch e quando foi) e reabre com `claude --resume` numa aba nova. A que já está aberta numa aba só é ativada.
- **Abas fechadas** (<kbd>⌘⌥T</kbd>). Fechou sem querer? As últimas 20 abas fechadas ficam guardadas com a pasta, o nome e a conversa do Claude; reabrir volta na mesma pasta e na mesma conversa.
- **Abas restauradas.** Ao reabrir o app, as abas voltam como estavam, cada uma na última pasta em que estava.
- **Arrastar para reordenar** abas dentro de um grupo e os próprios grupos.
- **Confirmação antes de fechar.** <kbd>⌘W</kbd> pergunta antes de fechar a aba e <kbd>⌘Q</kbd> antes de sair, avisando se algum Claude ainda está trabalhando. Dá para desligar nas configurações ou marcando "Não perguntar de novo".

### Terminal

- **Seu terminal de sempre.** Cada aba roda o seu shell de login (`zsh -l`), então o oh-my-zsh, o tema, os aliases e os plugins entram do jeito que estão.
- **Buscar no terminal** (<kbd>⌘F</kbd>). Marca todas as ocorrências na saída, mostra a contagem ("3 de 12"), deixa um tracinho na barra de rolagem onde cada uma está e começa pela mais recente: <kbd>Enter</kbd> sobe, <kbd>⇧Enter</kbd> desce, <kbd>Esc</kbd> fecha. Dá para diferenciar maiúsculas, buscar só a palavra inteira ou usar expressão regular. Com texto selecionado, o ⌘F já busca por ele.
- **Arrastar arquivos** do Finder para o terminal cola os caminhos, o que é útil para mandar arquivos ao Claude.

### Visual

- **Janela transparente e desfocada.** Dá para ajustar a opacidade, a cor do fundo e a intensidade do desfoque do que está atrás da janela, como no Terminal do macOS. O texto continua nítido.
- **Temas** escuro, claro ou o do sistema.
- **Fonte e espaçamento** ajustáveis (<kbd>⌘=</kbd>, <kbd>⌘-</kbd> e <kbd>⌘0</kbd> para o tamanho).

## 🎹 Atalhos

Os que você vai usar o tempo todo:

| | macOS | Linux |
|---|---|---|
| Paleta de comandos | <kbd>⌘K</kbd> | <kbd>Ctrl+Shift+P</kbd> |
| Próxima sessão esperando você | <kbd>⌘J</kbd> | <kbd>Ctrl+Shift+J</kbd> |
| Retomar conversa do Claude | <kbd>⌘⇧T</kbd> | <kbd>Ctrl+Shift+Alt+T</kbd> |
| Trocar a conta da aba | <kbd>⌘⇧A</kbd> | <kbd>Ctrl+Shift+A</kbd> |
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

No Mac, <kbd>⌘</kbd> + tecla nunca chega ao shell: os atalhos são do app. No Linux, os atalhos levam <kbd>Shift</kbd> justamente para não tomar <kbd>Ctrl+T</kbd>, <kbd>Ctrl+W</kbd> e companhia do terminal.

</details>

## 🧠 Por que foi feito assim

- **Hooks do Claude em vez de ler a tela.** O Claude Code avisa por conta própria quando começa, pede permissão ou termina. Ouvir esses eventos é exato; tentar adivinhar o estado pelo texto do terminal quebraria a cada atualização dele.
- **Um servidor local, fechado.** Os eventos chegam a um servidor HTTP que só escuta em `127.0.0.1` e exige um token que muda a cada abertura. As variáveis `BATON_*` só existem no ambiente das abas do Baton: fora dele, o hook não faz nada e nunca atrapalha o Claude.
- **O seu shell, não um novo.** Cada aba é um `zsh -l` de verdade. O Baton não tem um "modo Baton" para aprender: o que funcionava no seu terminal funciona aqui.
- **Editor embutido.** Quem trabalha com o Claude lê caminhos o tempo todo. Abrir o arquivo ao lado, na linha certa e atualizando sozinho, evita o ciclo de copiar o caminho e trocar de app.
- **Leve de propósito.** Sem framework de UI. O terminal usa WebGL só na aba visível, e o Monaco só carrega quando você abre o primeiro arquivo. Animação contínua faz uma janela transparente redesenhar a 60 fps (medido: 5 a 10% de CPU com o app parado), então o Baton usa só animações em passos ou que terminam.
- **Conta é pasta.** Cada conta do Claude é um `CLAUDE_CONFIG_DIR` próprio. Nada é misturado nem reimplementado: o Baton só decide com qual pasta cada shell abre.

## 🛟 Problemas comuns

<details>
<summary><b>As abas não mostram o status do Claude</b></summary>

<br>

Confira se a integração está ativa em **Configurações** → **Claude Code**. Em sessões que já estavam abertas antes de ativar, feche e abra o `claude` de novo na aba. Se a integração foi ativada numa versão antiga do Baton, clique em **Atualizar integração**. Fora do Baton (num terminal comum) o status não aparece, de propósito.

</details>

<details>
<summary><b>O caminho no terminal não vira link</b></summary>

<br>

O Baton só sublinha o que existe no disco. Caminhos relativos são procurados a partir da pasta atual da aba e da pasta do projeto; se o Claude rodou o comando em outra pasta, o arquivo pode não ser achado. Passe o mouse um instante sobre o texto antes de clicar: a checagem do caminho é feita nessa hora.

</details>

<details>
<summary><b>O terminal não abre depois de atualizar o Electron</b></summary>

<br>

O `node-pty` é nativo e precisa ser recompilado para a versão do Electron. O `postinstall` já faz isso; se mesmo assim o terminal não abrir, rode `npm run rebuild`.

</details>

<details>
<summary><b>O Claude entrou na conta errada</b></summary>

<br>

Se o seu `.zshrc` exporta `CLAUDE_CONFIG_DIR`, ele passa por cima da conta escolhida no Baton. Uma `ANTHROPIC_API_KEY` no ambiente também pode ter prioridade sobre o login. Tire essas variáveis do `.zshrc` (ou deixe-as só na conta padrão).

</details>

<details>
<summary><b>Compilei com o app aberto e algo ficou estranho</b></summary>

<br>

Compilar troca os arquivos de `out/` por baixo do app que está rodando. Rodando do código (`npm start` ou `npm run dev`), o Monaco é carregado logo depois da abertura para que uma janela já aberta não perca o editor; no app instalado ele só carrega ao abrir o primeiro arquivo. O resto do código só muda reabrindo o app.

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
  main/       processo principal: janela, shells (pty.ts), hooks do Claude (hooks.ts), contas, arquivos, menu
  preload/    a ponte segura entre a janela e o processo principal
  renderer/   a interface: barra lateral, terminal, editor, paleta, configurações
  shared/     tipos usados pelos dois lados
```

As configurações e as abas ficam em `~/Library/Application Support/Baton/` (macOS) ou `~/.config/Baton/` (Linux).

<details>
<summary><b>Comandos de desenvolvimento</b></summary>

<br>

| Comando | O que faz |
|---|---|
| `npm run dev` | abre com recarga automática |
| `npm run build && npm start` | compila e abre a versão compilada |
| `npm run typecheck` | TypeScript sem emitir |
| `npm run install:mac` | compila, assina localmente e instala em `/Applications/Baton.app` (usa as mesmas abas e configurações do `npm start`) |
| `npm run icon` | gera `build/icon.icns`, `build/icons/*.png` e `docs/icon.png` a partir de `build/icon.svg` |
| `npm run rebuild` | recompila o `node-pty` para a versão do Electron |

</details>

### Versões

O que mudou em cada versão fica no [CHANGELOG.md](CHANGELOG.md), e a versão do app aparece no rodapé das configurações. Para lançar uma, escreva as mudanças em **Não lançado** no CHANGELOG e rode:

```sh
npm run release -- minor   # ou patch (correções) / major
```

O script sobe a versão, compila o app, faz o commit e a tag `vX.Y.Z`, manda para o GitHub e cria o release com as notas do CHANGELOG e o app anexado. Precisa de um Mac, do `gh` logado, da `master` limpa e do "Não lançado" preenchido.

O Baton instalado procura versões novas no GitHub ao abrir e a cada 4 horas. Ao atualizar, ele baixa o app do release, confere o SHA-256 e a assinatura, troca o `Baton.app` ao sair e reabre; se a troca falhar, a versão antiga volta. O release leva só a arquitetura do Mac em que foi feito.

## 🧭 Próximos passos

- [x] Buscar no terminal (⌘F) em tudo o que já passou pela aba
- [x] Várias contas do Claude, com troca rápida por aba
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
