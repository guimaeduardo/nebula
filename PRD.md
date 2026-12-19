# PRD — Workspace de Produtividade Local-First (Fase 1)

## 1. Visão Geral
Aplicativo web local-first de organização e produtividade inspirado no Obsidian, porém simplificado e direto. Focado em leveza, fluidez e baixo atrito, organizando tudo em Projetos (Universos) isolados que podem cruzar conexões no Gráfico de nós.

- Fase 1 (escopo atual): Uso local/offline com arquivos em disco (.md e .json).
- Fase 2 (futuro — fora do escopo agora): Empacotamento desktop (Tauri) e versão self-hosted via Docker no Ubuntu Server.

## 2. Organização e Onboarding
- Primeira execução:
  1. Escolher a pasta raiz do workspace.
  2. Criar o primeiro Projeto (nome, cor/ícone opcional e opção "Criar com exemplo pronto").
  3. Escolher o tema inicial.
- Estrutura em disco:
  workspace/
  ├── settings.json
  └── projetos/
      └── <slug-do-projeto>/
          ├── project.json
          ├── notas/               # arquivos .md
          ├── anexos/              # imagens referenciadas por caminho relativo
          ├── boards/
          │   ├── *.kanban.json
          │   └── *.board.json
          └── grafos/
              └── *.graph.json

## 3. Layout e Navegação (3 colunas colapsáveis)
- Barra Superior (minimalista): botão de colapsar sidebar esquerda, seletor de Projeto (Universo), abas/título atual, atalho de busca rápida (Ctrl+K), botões para Gráfico/Calendário, seletor de Tema e colapsar sidebar direita.
- Barra Esquerda (Navegação + Criação + Pomodoro):
  - Ações rápidas: + Nota, + Kanban, + Board.
  - Árvore de arquivos do projeto atual e lista de #tags clicáveis.
  - Pomodoro fixo no rodapé: timer compacto (25:00, play/pause, tarefa vinculada). Quando a barra esquerda é colapsada, vira um pill discreto flutuante ou sobe para a barra superior.
- Área Central: exibe a ferramenta ativa (Nota, Kanban, Canvas, Calendário ou Gráfico). Suporta modo foco/zen (Ctrl+\).
- Barra Direita (Inspetor contextual):
  - Em Notas: links de saída (outgoing), links de entrada (backlinks com trecho) e tags do arquivo.
  - Em Kanban/Canvas: tags do board, itens vinculados e propriedades do bloco selecionado.

## 4. Módulos Funcionais

### 4.1 Notas (Markdown Live Preview)
- Oculta símbolos Markdown (**, #, - [ ]) fora da linha ativa e revela ao focar a linha.
- [[ abre [[]] com cursor no centro e autocomplete de notas/boards do projeto.
- Auto-fechamento de pares (**, *, `, ~~, ").
- Enter continua listas (- [ ], - , 1. ); Enter em linha vazia encerra.
- Selecionar texto + digitar marcador (*, **, `, [) envolve a seleção sem sobrescrever.
- Menu de botão direito na seleção: Negrito, Itálico, [[Link]], #tag, "Extrair para nova nota", "Enviar para Kanban".

### 4.2 Kanban
- Colunas arrastáveis e movimentação fluida de cards (animação GPU via transform: translate3d + atualização otimista com debounce na gravação).
- Card colapsado (padrão): exibe apenas título e status do checklist (0/7, 3/7, etc.).
- Card expandido (modal/painel): título, descrição (Markdown básico + [[links]]), checklist interativo (adicionar com Enter, marcar, remover), #tags, data opcional, vínculo com nota .md e botão "Focar (Pomodoro)".

### 4.3 Canvas (Board de tamanho fixo)
- Não é infinito: dimensão pré-estabelecida (ex.: 1920x1080 ou 2400x1600) com rolagem normal.
- Blocos posicionáveis de texto livre, imagem (salva em anexos/), ou referência a nota/card.
- Setas SVG conectando blocos por ID (recalculadas automaticamente ao mover blocos).
- Suporte a #tags em blocos.

### 4.4 Calendário
- Visão mensal/semanal agregando automaticamente: notas com data, cards do Kanban com prazo (dueDate) e sessões concluídas do Pomodoro.
- Clique no dia permite criar nota diária ou card já com aquela data.

### 4.5 Pomodoro
- Ciclos configuráveis (padrão 25 / 5 / 15 min).
- Pode rodar solto ou vinculado a uma nota/card. Sessões concluídas são registradas no histórico do item e aparecem no Calendário.

### 4.6 Gráfico de Nós
- Renderizado em Canvas 2D com física (d3-force) e resfriamento (alpha decay) para manter fluidez.
- Padrão: exibe apenas nós e conexões do projeto atual.
- Modo Multi-Projeto: seletor permite combinar 2+ projetos, diferenciando visualmente cada universo por cor/contorno e permitindo salvar a visão em grafos/*.graph.json.

## 5. Temas
- 6 temas pré-estabelecidos via CSS Custom Properties (data-theme): Escuro, Claro, Azul, Verde, Vermelho e Amarelo.
- Configurável globalmente, com suporte a override opcional por projeto.

## 6. Schemas JSON Principais

boards/tarefas.kanban.json:
{
  "id": "kanban-1",
  "title": "Tarefas do Projeto",
  "columns": [
    { "id": "col-todo", "title": "A fazer", "cardIds": ["card-1"] }
  ],
  "cards": {
    "card-1": {
      "id": "card-1",
      "title": "Configurar backup",
      "description": "Ver [[Estratégia de backup]]",
      "tags": ["infra"],
      "dueDate": "2026-12-20",
      "checklist": [
        { "id": "c1", "text": "Definir pasta", "done": true },
        { "id": "c2", "text": "Testar restauração", "done": false }
      ],
      "linkedNote": "notas/estrategia-de-backup.md"
    }
  }
}

boards/mapa.board.json:
{
  "id": "board-1",
  "title": "Mapa de Ideias",
  "width": 1920,
  "height": 1080,
  "blocks": [
    { "id": "b1", "type": "text", "x": 120, "y": 140, "w": 260, "h": 140, "content": "Ideia central", "tags": ["mvp"] },
    { "id": "b2", "type": "note-ref", "x": 480, "y": 140, "w": 240, "h": 100, "ref": "notas/arquitetura.md", "tags": [] }
  ],
  "edges": [
    { "id": "e1", "from": "b1", "to": "b2", "label": "" }
  ]
}

## 7. Ordem de Implementação (Fase 1)
1. Scaffold do monorepo + StorageAdapter local + layout de 3 colunas + 6 temas.
2. Projetos (onboarding/seletor) + árvore de arquivos + índice em memória ([[links]], backlinks, #tags).
3. Editor de Notas (CodeMirror 6 Live Preview + atalhos + barra direita).
4. Kanban (drag-and-drop fluido + cards colapsados 0/7 + modal/drawer).
5. Pomodoro fixo na sidebar + vínculo com notas/cards.
6. Canvas fixo (blocos + imagens + setas SVG).
7. Calendário unificado.
8. Gráfico de nós (Canvas 2D + modo multi-projeto).
