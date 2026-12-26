# Changelog

Todas as alterações notáveis do **Exploreio** serão documentadas neste arquivo.

O formato segue [Keep a Changelog](https://keepachangelog.com/pt-BR/1.0.0/),
e este projeto adere ao [Versionamento Semântico](https://semver.org/lang/pt-BR/).

---

## [0.11.2] - 2026-12-26

### Corrigido
- **Clipboard Linux (`y`) — Sessões X11, Wayland, WSL e `tmux`:** detecta o tipo de sessão em `src/tui/clipboard.ts` para priorizar `xclip`/`xsel` em X11, `wl-copy` em Wayland e `clip.exe` em WSL; adiciona fallback `tmux load-buffer -w -` e encapsulamento DCS passthrough (`\x1bPtmux;...`) para OSC 52 dentro do `tmux`; atualiza os toasts em `src/tui/app.ts` para indicar explicitamente quando a cópia usa fallback OSC 52 e orientar a instalação de `xclip`/`xsel` (X11) ou `wl-clipboard` (Wayland) (#45, #46).

## [0.11.1] - 2026-12-01

### Corrigido
- **Mindio Web (`Shift + B`) — Travamento ao reabrir grafo no navegador:** adiciona `closeMindioWebServerSafely()` com timeout *fail-safe* de `1000ms` e guarda de reentrância (`mindioWebOpening`) em `src/tui/app.ts`, além de atualizar `@leosdc/mindio` para `^0.1.1` (encerramento imediato de sockets HTTP `keep-alive`), impedindo travamento em `"Iniciando grafo Mindio no navegador (localhost)..."` após fechar uma aba anterior.

## [0.11.0] - 2026-12-01

### Adicionado
- **Grafo de Arquitetura Interativo (`@leosdc/mindio`) (`M` e `B`):** integra [`@leosdc/mindio`](https://github.com/Leosdc/mindio) como dependência direta para mapear dependências, domínios e impacto do projeto com **$0 de tokens** (Camada 1 local); pressione **`M`** no Navegador para abrir o grafo interativo no terminal (e `Enter`/`e` para abrir qualquer nó direto no Leitor) ou **`B`** para abrir o visualizador web interativo em `localhost` protegido por token de sessão (#38, #39).

## [0.10.0] - 2026-11-30

### Adicionado
- **Operações de Sistema de Arquivos estilo Yazi (`Space`, `Y`/`C`, `x`, `p`, `u`, `r`, `d`):** multi-seleção de arquivos e pastas com `Space`, clipboard interno para **copiar** (`Y`/`C`) e **mover/recortar** (`x`) entre diretórios e **colar** (`p`) com proteção contra sobrescrita, bloqueio de loop recursivo e fallback cross-device (`EXDEV`); renomeação segura cross-OS (`renameEntrySafe`) e exclusão segura individual ou em lote (`deleteEntriesSafe`) com confirmação explícita e indicadores visuais (`●`, `⧉`, `✂`) nos 3 temas oficiais (#34, #35).
- **Modal de Ajuda em 5 Guias (`?`):** refatoração da ajuda interativa para `src/tui/helpModal.ts` com 5 guias (`1:Navegador`, `2:Arquivos`, `3:Leitor`, `4:Editor Vim`, `5:Git & Binds`), navegação por numerais (`1`–`5`), setas (`←`/`→`, `h`/`l`) e `Tab`/`Shift+Tab`, abertura contextualizada e leitura dinâmica de keybinds customizados (#34, #35).

## [0.9.0] - 2026-11-29

### Adicionado
- **Atualização em Tempo Real de Diretórios & Preview (`DirectoryWatcher`):** observador nativo baseado em `node:fs` (`src/fs/watcher.ts`) monitorando em tempo real o diretório atual, o diretório pai e a subpasta selecionada em preview (`recursive: false`, `persistent: false`, máximo de 3 watchers), com `debounce` (150 ms) e `maxWait` (600 ms) contra rajadas, preservação do item selecionado pelo nome, fallback seguro para diretório ancestral se a pasta aberta for removida externamente e pausa/adiamento inteligente durante modais e outras views (#30, #31).

## [0.8.0] - 2026-11-28

### Adicionado
- **Keybinds Dedicados de Criação de Arquivos, Pastas, Seletor de Extensões & Duplicação Cross-OS (`n`, `N`/`m`, `c`):** novo modal interativo (`src/tui/createEntryModal.ts`) com seletor rápido de extensões (`Tab`/`Shift+Tab`/`↑`/`↓`), escrita livre de extensão customizada (sem duplicar extensão já digitada), preview em tempo real e toggle `Ctrl+E` para criar e já abrir no Editor Vim; criação recursiva de pastas aninhadas cross-OS (`a/b/c`), duplicação segura com sugestão incremental sem colisão e validação multiplataforma (`Windows`, `macOS`, `Linux`) em `src/fs/explorer.ts` (#26, #27).

## [0.7.0] - 2026-11-27

### Adicionado
- **Customização de Keybinds, Config Base & Painel Interativo (`K` ou `Ctrl+K`):** motor tipado de keybinds (`src/config/keybinds.ts`) cobrindo `global`, `browser`, `reader` e `git` com detecção de conflitos e persistência fail-safe em `~/.exploreiorc.json`, arquivo de configuração base versionado (`exploreiorc.example.json`), flags CLI `--init-config [--force]` e `--config <arquivo>`, **Painel Interativo de Edição de Binds** na TUI (`src/tui/keybindsView.ts`) nos 3 temas oficiais e ajuda dinâmica (`?` e `--help`) exibindo os atalhos efetivos do usuário (#23, #24).

## [0.6.1] - 2026-11-27

### Corrigido
- **Painel Git — Listagem de Branches (`branches: 0`):** corrige o separador de formato do `git branch -a --format` de `%x1f` para `%1f` (sintaxe `for-each-ref`), filtra symrefs `refs/remotes/*/HEAD` via `%(refname)` e amplia a suíte de testes unitários e de integração (#20, #21).

## [0.6.0] - 2026-11-27

### Adicionado
- **Painel Git & GitHub Nativo (`Tab` ou `Ctrl+G`):** tela dedicada em 2 painéis com 4 abas (**Status & Commits Parados**, **Árvore de Commits** com trilhos Unicode coloridos, **Branches** e **GitHub PRs/Issues/Actions via `gh` CLI**), diff/`git show` ao vivo, barra de ações rápidas, **Paleta Interativa de Comandos Rápidos (`?`)** identificando o repositório (`git pull`, `git push`, `git fetch`, `git commit`, `git branch`, `git add -A`, `git stash`) e badge discreto no cabeçalho do navegador (`⎇ branch ↑N ↓M ●K`), respeitando os 3 temas oficiais (`midnight`, `parchment`, `nord`) (#17, #18).

## [0.5.0] - 2026-11-26

### Adicionado
- **Atalho Fullscreen (`o` / `F`):** abre o arquivo selecionado em um novo terminal em tela cheia (ideal para uso em painéis splitados) e atualiza a dependência `@leosdc/termaid` para `^0.3.0` (`timeline` e `gitGraph`).

## [0.4.0] - 2026-11-25

### Alterado
- **Renderizador Mermaid atualizado para o motor 2D `@leosdc/termaid`:** substitui o layout linear anterior pelo motor 2D completo (Sugiyama layering, redução de cruzamentos, roteamento ortogonal de arestas no `Grid2D`, subgraphs reais e back-edges laterais) em arquivos `.mmd`/`.mermaid` e blocos ```` ```mermaid ```` embutidos em `.md`, removendo o parser duplicado interno (#13, #14).

## [0.3.0] - 2026-11-25

### Adicionado
- **Interpretador e Renderizador Nativo de Mermaid (`.mmd`, `.mermaid` e blocos ```` ```mermaid ```` em Markdown):** parser AST zero-dependências (`src/renderers/mermaidParser.ts`) e motor de layout Unicode/ANSI multi-tema (`src/renderers/mermaid.ts`) com suporte a `flowchart`/`graph` (`TD`/`TB`/`LR`/`RL`/`BT`, formas de nós, rótulos de arestas, `subgraph` e detecção segura de ciclos), `sequenceDiagram` (lifelines, setas, notas, blocos `alt`/`else`/`loop` e modo compacto), `stateDiagram-v2`, `classDiagram` e `erDiagram`, com degradação segura (fail-safe), limites anti-OOM e sanitização anti-ANSI-injection nos 3 temas oficiais (#8, #9).

## [0.2.0] - 2026-11-25

### Adicionado
- **Editor Modal Estilo Vim Nativo (`e` no Navegador/Leitor, `E` no JSON Tree):** suporte completo aos modos `NORMAL`, `INSERT`, `VISUAL`, `VISUAL LINE`, `COMMAND` e `SEARCH`, motions (`hjkl`, `w/b/e`, `0/^/$`, `gg/G`, `Ctrl+d/u`, contagem numérica), operadores (`i/I/a/A/o/O`, `x`, `dd`, `yy`, `p/P`, `r`, `J`, `D`, `C`, `cc`, `u`/`Ctrl+r`), comandos (`:w`, `:q`, `:wq`, `:x`, `:q!`, `:<linha>`, `:set nu/nonu`), preservação de EOL (`\r\n`/`\n`), sanitização anti-ANSI-injection e conformidade total com os 3 temas oficiais (#4, #5).
- **Preparação para publicação no npm (`exploreio`):** adição dos metadados `repository`, `homepage` e `bugs` no `package.json` e atualização das instruções de instalação global (`npm install -g exploreio` / `npx exploreio`) no `README.md`.

## [0.1.1] - 2026-11-24

### Documentação
- Adicionada seção de dicas de uso em split no **Windows Terminal** (`Alt + Shift + +`, `Alt + Shift + -`, `Alt + Shift + ←/→/↑/↓`, `Alt + ←/→/↑/↓` e `Ctrl + Shift + W`) e detalhamento do comportamento responsivo de painéis (`≥ 96` colunas: 3 painéis; `60–95` colunas: 2 painéis) no `README.md` (#1).

## [0.1.0] - 2026-11-24

### Adicionado
- Motor TUI 3 painéis estilo Yazi (`Pai | Atual | Preview Rico`) com buffer duplo ANSI sem flicker e suporte a roda do mouse SGR (`src/tui/`).
- Modo Leitor Fullscreen nativo no prompt com alternância `Tab` e busca interna (`/`, `n`/`N`) para Markdown rico, JSON Tree interativo/Pretty, HTML Reader/Source, Código-Fonte (syntax highlighting) e Binários (assinatura + Hex Dump).
- 3 temas oficiais de terminal (`midnight`, `parchment`, `nord`) com detecção Truecolor e fallback ANSI 256 (`src/themes/palette.ts`).
- Cópia rápida de caminho completo selecionado (`y`) para arquivos e pastas via `stdin` sem shell + fallback OSC 52 (`src/tui/clipboard.ts`).
- Modo CLI direto (`exploreio -p <arquivo>`), assistente de instalação global (`npm run setup` para `exploreio` e `exp`) e suíte de testes unitários (`node --test`).
