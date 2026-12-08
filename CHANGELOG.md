# Mudanças

As versões seguem o [versionamento semântico](https://semver.org/lang/pt-BR/): `patch` para correções, `minor` para recursos novos, `major` para o que quebra o que já existia. Para lançar uma, escreva o que mudou em **Não lançado** e rode `npm run release -- patch|minor|major`.

## Não lançado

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
