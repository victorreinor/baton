# Mudanças

As versões seguem o [versionamento semântico](https://semver.org/lang/pt-BR/): `patch` para correções, `minor` para recursos novos, `major` para o que quebra o que já existia. Para lançar uma, escreva o que mudou em **Não lançado** e rode `npm run release -- patch|minor|major`.

## Não lançado

## 0.6.5 (2027-01-01)

- A divisão entre o terminal e o editor volta a ser arrastável quando a janela está menor do que na última vez em que você a ajustou. Antes, a barra sumia e o editor passava da borda da janela.

## 0.6.4 (2026-12-31)

- Ao aceitar um pedido de permissão, a aba volta para "trabalhando" na hora. Antes, ficava em "esperando você" até o comando terminar (e, se ele falhasse, até o passo seguinte do Claude).

## 0.6.3 (2026-12-31)

- Publicar um artifact não deixa mais a aba presa em "tarefa rodando": o Claude Code fica observando os comentários dele, e o Baton contava isso como trabalho. Agora a aba mostra "terminou" e o aviso chega na hora.
- O cabeçalho mostra um status só, igual ao da barra lateral: "2 shells rodando" enquanto houver algo em segundo plano, e "terminou" quando acabar.

## 0.6.2 (2026-12-30)

- Trocar de aba não acumula mais memória de vídeo nem deixa cursores escondidos piscando: antes, o app ficava mais pesado a cada troca (num teste com 32 trocas, de 1,1 GB para 225 MB).
- Abas escondidas, e a janela minimizada ou coberta, recebem a saída uma vez por segundo. Ao aparecer, a aba atualiza na hora.

## 0.6.1 (2026-12-29)

- Menos CPU enquanto o Claude escreve: a saída contínua do terminal é redesenhada até 8 vezes por segundo (4 com o Baton fora de foco), em vez de a cada pedaço que chega. Ao digitar ou rolar, a resposta continua imediata.
- O ícone de "trabalhando" gira mais devagar, com metade dos redesenhos.

## 0.6.0 (2026-12-29)

- O Baton avisa quando sai uma versão nova: um cartão no pé da barra lateral mostra o que mudou, baixa a atualização e reinicia o app já atualizado. Também dá para procurar em **Baton → Procurar atualizações…**, na paleta e no rodapé das configurações.
- Várias contas do Claude, cada uma com o próprio login: em **Configurações → Contas do Claude**, adicione uma conta (por exemplo, pessoal além da do trabalho) e clique em **Entrar**. Cada aba abre numa conta, escolhida pela pasta, e dá para trocar pelo botão do cabeçalho.
- <kbd>⌘⇧A</kbd> troca a conta da aba sem logout: o Claude volta na conta nova, na mesma conversa (dá para desligar nas configurações).
- Retomar e reabrir conversas usam a conta em que cada uma está, e as cotas do rodapé são as da conta da aba ativa.
- O fundo padrão do tema escuro passa a ser `#1e1f29`, um cinza-azulado. Quem escolheu outra cor nas configurações continua com ela.
- No Mac, a janela não tem mais sombra: com o fundo transparente, ela fazia a GPU gastar bem mais enquanto o Claude trabalhava.

## 0.5.0 (2026-12-11)

- Quando o Claude termina deixando um agente ou shell rodando em segundo plano, a aba mostra "agente rodando" (ou "2 shells rodando", "3 tarefas rodando") em vez de só "terminou". O aviso de que terminou só chega quando tudo acaba.
- Caminhos de pasta no terminal (como `/Users/voce/projeto/out/`) viram links: clicar abre a pasta no Finder.

## 0.4.0 (2026-12-10)

- Imagens (PNG, JPG, GIF, WebP, AVIF, BMP, ICO) abrem no painel do editor, com o tamanho em pixels no rodapé e atualização quando o arquivo muda no disco.
- PDF, vídeo, áudio, HEIC/TIFF e documentos do Office/iWork abrem no app padrão do sistema ao clicar no caminho.

## 0.3.1 (2026-12-09)

- Foco entre painéis passa a ser ⌘⌥← e ⌘⌥→ (era ⌘< e ⌘>, que não funcionava no teclado brasileiro e se confundia com atalhos do terminal e do editor).

## 0.3.0 (2026-12-09)

- Abas fechadas (⌘⌥T): o Baton guarda as últimas 20 abas fechadas, com a pasta, o nome e a conversa do Claude. Reabrir volta na mesma pasta e, se o Claude estava aberto, na mesma conversa (`claude --resume`).
- Foco entre painéis (⌘< e ⌘>): passa o teclado entre os dois lados da tela dividida e o editor, dando a volta, inclusive de dentro do editor.

## 0.2.0 (2026-12-08)

Primeira versão marcada. Reúne tudo o que o Baton faz até aqui:

- Busca no terminal (⌘F): marca todas as ocorrências, mostra a contagem, deixa um tracinho na barra de rolagem onde cada uma está e tem opções de maiúsculas, palavra inteira e expressão regular. ⌘G e ⌘⇧G andam entre elas.
- O ícone pula no Dock quando uma sessão do Claude para e você está em outro app.
- Versão do app no rodapé das configurações.
- Abas agrupadas sozinhas pelo repositório git, com a branch ao lado; aba do Claude com o nome da sessão.
- Status do Claude em cada aba (trabalhando, esperando você, terminou), com notificação e contador no Dock.
- Paleta de comandos (⌘K), próxima sessão esperando você (⌘J), retomar conversas antigas (⌘⇧T) e tela dividida (⌘D).
- Editor de arquivos embutido, links e caminhos clicáveis mesmo com o Claude em tela cheia.
- Barra lateral recolhível (⌘B), temas claro e escuro, opacidade e desfoque ajustáveis.
- Instalação no Mac com `npm run install:mac`.
