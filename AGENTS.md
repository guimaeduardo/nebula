# AGENTS.md — Instruções Técnicas do Projeto

## Objetivo
Construir a Fase 1 do workspace de produtividade local-first descrito em PRD.md, priorizando leveza, fluidez e código modular (preparado para futura adaptação Docker/self-hosted sem reescrever a UI).

## Stack Definida
- Frontend: Svelte (SvelteKit em modo SPA) + TypeScript + Vite
- Editor Markdown: CodeMirror 6 (decorações Live Preview + keymaps customizados)
- Gráfico de nós: Canvas 2D + d3-force (com resfriamento/alpha decay)
- Canvas fixo: DOM/CSS (position: absolute + transform: translate3d) + camada <svg> para setas
- Drag-and-drop (Kanban): Pointer Events nativos ou lib leve, com GPU transform e update otimista
- Estilos/Temas: CSS Custom Properties via data-theme (dark, light, blue, green, red, yellow)
- Backend local (API de arquivos): Node.js leve (Fastify ou Hono) ou serviço mínimo lendo/gravando a pasta workspace/

## Estrutura de Pastas Alvo
- packages/shared/ — tipos TypeScript, schemas JSON e parser de [[wikilinks]] e #tags
- packages/core-indexer/ — índice em memória (notas, backlinks, tags, datas, arestas do grafo)
- packages/ui/ — frontend Svelte:
  - src/lib/storage/ — interface StorageAdapter + implementações (LocalAdapter, futuro HttpAdapter)
  - src/lib/themes/ — tokens CSS dos 6 temas
  - src/modules/ — notes/, kanban/, canvas/, calendar/, pomodoro/, graph/
- apps/server/ — servidor local que expõe CRUD de arquivos .md/.json e file watcher

## Regras de Arquitetura (Obrigatórias)
1. Abstração de Storage: nenhum componente de UI pode acessar filesystem ou chamar fetch diretamente. Toda leitura/escrita passa pela interface StorageAdapter.
2. Fonte da verdade em disco: dados sempre em .md (notas) e .json (projetos, kanban, board, grafos). Nunca trancar dados do usuário em banco proprietário.
3. Atualização otimista + debounce: edições de nota, drag-and-drop no Kanban e movimentação de blocos no Canvas atualizam o estado local imediatamente e persistem em disco com debounce curto.
4. Performance:
   - Lazy loading para módulos pesados (graph/, canvas/).
   - Evitar SVG/DOM para o gráfico de nós — usar Canvas 2D.
   - Evitar reflows em animações de arraste — usar transform: translate3d.
5. Escopo da Fase 1: não implementar Docker, autenticação, sync em nuvem ou CRDT agora. Mantenha apenas o desacoplamento via StorageAdapter para facilitar a Fase 2.

## Fluxo de Trabalho do Agente
- Trabalhe em etapas pequenas, uma por tarefa.
- Antes de adicionar qualquer biblioteca nova, verifique se ela é realmente necessária e leve.
- Ao concluir cada etapa, rode checagem de tipos/build (pnpm build ou equivalente) e informe resumidamente os arquivos criados/alterados e como testar.
