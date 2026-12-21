# Nebula

Workspace de produtividade local-first descrito em [`PRD.md`](./PRD.md).
Este repositório está na **Etapa 2 da Fase 1**: gestão de projectos (universos), onboarding, tema global com override por projecto, árvore real de ficheiros, índice em memória de `[[wikilinks]]`/`#tags` e inspector com links, backlinks e tags.

## Pré-requisitos

- Node.js `>= 22.17` (desenvolvido com Node 22.24)
- pnpm `>= 12` (desenvolvido com pnpm 12.29; pode ser ativado com `corepack enable`)

## Instalação e desenvolvimento

```bash
pnpm install
pnpm dev
```

`pnpm dev` sobe os dois processos em paralelo, com prefixos `[server]` e `[ui]` em cada linha:

- **UI (Vite):** http://localhost:5173
- **API local:** http://127.0.0.1:8787

O script `scripts/dev.mjs` não usa dependências externas: encerra os dois serviços juntos com `Ctrl+C`, faz o mesmo se um deles cair e não deixa processos órfãos.

### Scripts da raiz

| Comando | O que faz |
| --- | --- |
| `pnpm dev` | Sobe servidor e UI em paralelo com saída identificada |
| `pnpm dev:server` | Sobe somente a API local (`tsx watch`) |
| `pnpm dev:ui` | Sobe somente a UI (`vite dev`) |
| `pnpm check` | `tsc --noEmit` em shared/core/server e `svelte-check` na UI |
| `pnpm test` | Testes de shared, core-indexer e API local com `node:test` |
| `pnpm build` | Gera a SPA estática em `packages/ui/build` |
| `pnpm desktop:dev` | Abre o app desktop Tauri v2 em desenvolvimento (Linux) |
| `pnpm desktop:build` | Gera os pacotes Linux AppImage, `.deb` e `.rpm` em `apps/desktop/src-tauri/target/release/bundle` |
| `pnpm desktop:sidecar` | Gera apenas o sidecar Node do servidor desktop |
| `pnpm desktop:smoke` | Valida o sidecar isoladamente (token, CORS, escrita e disco) |

Para conferir o build com a API ligada, rode `pnpm --filter @nebula/ui preview` (http://localhost:4173); o proxy de `/api` também está configurado no preview.

### Desktop Linux (Tauri v2)

O app desktop consome a mesma SPA (`packages/ui/build`) e inicia o servidor
Node existente como sidecar, com o workspace em
`~/.local/share/com.guimaeduardo.nebula/workspace`. O frontend não recebe
permissões de shell/filesystem/HTTP amplo: o acesso ao disco continua passando
pelo `StorageAdapter` e pela API local autenticada por token efêmero.

Requisitos adicionais (Rust, bibliotecas WebKitGTK, sidecar e formato dos
pacotes) e detalhes de integridade estão em
[`apps/desktop/README.md`](./apps/desktop/README.md). Os fluxos web acima não
dependem de Rust nem do sidecar.

## Variáveis de ambiente

| Variável | Padrão | Onde é usada |
| --- | --- | --- |
| `NEBULA_WORKSPACE` | `./workspace` na raiz do monorepo | Diretório raiz do workspace no servidor |
| `PORT` | `8787` | Porta da API local (bind fixo em `127.0.0.1`) |
| `NEBULA_SERVER_URL` | `http://127.0.0.1:8787` | Destino do proxy `/api` no Vite |

Se alterar `PORT`, informe a mesma porta em `NEBULA_SERVER_URL` ao subir a UI. A pasta `workspace/` é criada automaticamente e já está no `.gitignore`.

A raiz do workspace é definida no servidor por `NEBULA_WORKSPACE`; o onboarding mostra o caminho ligado, mas não inclui um selector nativo de pastas nesta etapa.

## Estrutura

```text
packages/
  shared/         tipos, schemas, parser de [[wikilinks]]/#tags, slugs e settings
  core-indexer/   índice em memória: links, backlinks, tags e título dos ficheiros
  ui/             SvelteKit 3 em modo SPA (adapter-static) + Svelte 5 + Vite
apps/
  server/         API HTTP leve com Hono + fs/promises
  desktop/        Invólucro Tauri v2 (Linux) + scripts do sidecar
scripts/
  dev.mjs         executor dos dois serviços em paralelo
```

## Dados em disco

```text
workspace/
├── settings.json
└── projetos/
    └── <slug>/
        ├── project.json
        ├── notas/            # *.md
        ├── anexos/
        ├── boards/
        │   ├── *.kanban.json
        │   └── *.board.json
        └── grafos/
```

### `settings.json`

```json
{
  "version": 1,
  "theme": "blue",
  "activeProject": "meu-projeto"
}
```

- `theme` é o tema global (`dark`, `light`, `blue`, `green`, `red`, `yellow`).
- `activeProject` guarda o último projecto aberto para o reabrir no arranque.
- Se o ficheiro não existir, o tema válido em `localStorage` é usado como fallback e gravado no primeiro save.
- Se o servidor estiver indisponível, o tema em cache no `localStorage` continua aplicado.

### `project.json`

```json
{
  "version": 1,
  "name": "Meu projeto",
  "icon": "🚀",
  "color": "#58a6ff",
  "theme": null,
  "createdAt": "2026-12-19T15:00:00.000Z"
}
```

O slug é o nome da pasta e não muda ao editar o nome. `theme: null` herda o tema global; um tema fixo funciona como override. Com override activo, o selector de tema da barra superior altera o tema do projecto; com herança, altera o tema global. O override pode ser removido nas definições do projecto.

### Estrutura de um projecto

- O onboarding cria o primeiro projecto; sem projectos o ecrã inicial é dedicado a essa criação.
- “Criar com exemplo pronto” gera três notas ligadas entre si, um kanban e um board de exemplo.
- Projectos existentes podem ser seleccionados no selector da barra superior ou no ecrã de escolha quando `activeProject` não é válido.
- Nome, ícone, cor e tema podem ser editados nas definições do projecto. Apagar ou renomear a pasta do projecto fica fora do âmbito desta etapa.
- Pastas sem `project.json` válido são ignoradas e assinaladas como aviso, nunca alteradas automaticamente.

## StorageAdapter e API local

- Contrato: `packages/ui/src/lib/storage/StorageAdapter.ts`
- Implementação HTTP: `packages/ui/src/lib/storage/LocalAdapter.ts` — único arquivo da UI que chama `fetch`
- Injeção: `src/routes/+layout.svelte` cria o `LocalAdapter` e o disponibiliza via contexto Svelte (`getStorageAdapter()`)

Operações: `list`, `readText`, `writeText`, `deleteFile`, `readJson`, `writeJson`, `ensureDirectory` e `getWorkspaceInfo`. Erros são normalizados em `StorageError` (`invalid_path`, `unsupported_file`, `not_found`, `unavailable`, `invalid_json`, etc.).

| Método | Rota | Descrição |
| --- | --- | --- |
| `GET` | `/api/health` | Status e raiz do workspace |
| `GET` | `/api/files?path=` | Lista filhos diretos (pastas, `.md` e `.json`) |
| `GET` | `/api/file?path=` | Lê o conteúdo de texto |
| `PUT` | `/api/file?path=` | Grava `{ "content": "..." }` |
| `DELETE` | `/api/file?path=` | Exclui o arquivo |
| `PUT` | `/api/directory?path=` | Cria o diretório e intermediários; idempotente |

Garantias do servidor:

- Somente `.md` e `.json` (sem diferenciar maiúsculas das minúsculas) são aceites pela API de ficheiros.
- Caminhos são relativos, em formato POSIX; absolutos, `..`, `\`, caracteres de controlo e links simbólicos são rejeitados.
- Escrita atómica (arquivo temporário na mesma pasta + `rename`) e criação de diretórios intermediários.
- `PUT /api/directory` usa as mesmas validações, rejeita caminhos que sejam ficheiros e permite materializar pastas vazias.
- Respostas de erro seguem `{ "error": { "code": "...", "message": "..." } }`.

## Árvore, índice e inspector

- A barra esquerda lista `notas/**/*.md`, `boards/**/*.kanban.json` e `boards/**/*.board.json` do projecto activo, preservando subpastas.
- `+ Nota`, `+ Kanban` e `+ Board` criam ficheiros mínimos válidos via `StorageAdapter` e seleccionam-nos de imediato:
  - `notas/nova-nota.md` com `# Nova nota`;
  - `boards/novo-kanban.kanban.json` com uma coluna “A fazer”;
  - `boards/novo-board.board.json` com 1920×1080 e `blocks`/`edges` vazios.
- O parser em `@nebula/shared` extrai `[[Alvo#Secção|Rótulo]]` e `#tag` (Unicode, normalizadas para minúsculas), ignorando blocos/trechos de código, títulos Markdown, URLs e tags escapadas.
- `@nebula/core-indexer` resolve links por caminho, título ou nome-base, sem distinguir maiúsculas nem acentos; links órfãos ou ambíguos ficam assinalados. Backlinks incluem trecho e contexto (por exemplo, o card ou bloco de origem).
- Kanban e board contribuem com as descrições/conteúdo e os respectivos arrays `tags`. JSON inválido aparece na árvore com aviso, sem quebrar o índice.
- Clicar numa tag (barra esquerda ou inspector) filtra os ficheiros; clicar novamente ou em “limpar” remove o filtro.
- A nota seleccionada usa uma `<textarea>` temporária: o índice actualiza imediatamente e o disco após ~500 ms sem edição. O editor CodeMirror 6 fica para a Etapa 3.

## Temas

Os seis temas (`dark`, `light`, `blue`, `green`, `red`, `yellow`) ficam em `packages/ui/src/lib/themes/themes.css`, aplicados por `data-theme` no elemento `<html>`. O tema efectivo é cacheado em `localStorage` (`nebula.theme`) para o script de pré-pintura em `app.html`; a fonte da verdade é `settings.json`, com override opcional em `project.json`.

## Escopo desta etapa

Implementado: monorepo, API de ficheiros e directórios, `StorageAdapter`/`LocalAdapter`, layout de três colunas colapsáveis, onboarding e gestão de projectos, tema global e override por projecto, árvore real, criação de notas/kanban/board, parser e índice em memória, inspector com links/backlinks/tags e área temporária de edição de notas.

Fora do escopo: editor CodeMirror 6, edição de Kanban e Canvas, Calendário, Pomodoro funcional, Gráfico, watcher de ficheiros, apagar/renomear projectos, autenticação, Docker e sync.
