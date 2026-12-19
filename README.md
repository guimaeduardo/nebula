# Nebula

Workspace de produtividade local-first descrito em [`PRD.md`](./PRD.md).
Este repositório está na **Etapa 1 da Fase 1**: scaffold do monorepo, storage local via servidor próprio, layout base de três colunas e seis temas.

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
| `pnpm test` | Testes da API local com `node:test` |
| `pnpm build` | Gera a SPA estática em `packages/ui/build` |

Para conferir o build com a API ligada, rode `pnpm --filter @nebula/ui preview` (http://localhost:4173); o proxy de `/api` também está configurado no preview.

## Variáveis de ambiente

| Variável | Padrão | Onde é usada |
| --- | --- | --- |
| `NEBULA_WORKSPACE` | `./workspace` na raiz do monorepo | Diretório raiz do workspace no servidor |
| `PORT` | `8787` | Porta da API local (bind fixo em `127.0.0.1`) |
| `NEBULA_SERVER_URL` | `http://127.0.0.1:8787` | Destino do proxy `/api` no Vite |

Se alterar `PORT`, informe a mesma porta em `NEBULA_SERVER_URL` ao subir a UI. A pasta `workspace/` é criada automaticamente e já está no `.gitignore`.

## Estrutura

```text
packages/
  shared/         tipos, contratos da API e identificadores dos temas
  core-indexer/   scaffold do índice em memória (lógica na Etapa 2)
  ui/             SvelteKit 3 em modo SPA (adapter-static) + Svelte 5 + Vite
apps/
  server/         API HTTP leve com Hono + fs/promises
scripts/
  dev.mjs         executor dos dois serviços em paralelo
```

### StorageAdapter e LocalAdapter

- Contrato: `packages/ui/src/lib/storage/StorageAdapter.ts`
- Implementação HTTP: `packages/ui/src/lib/storage/LocalAdapter.ts` — único arquivo da UI que chama `fetch`
- Injeção: `src/routes/+layout.svelte` cria o `LocalAdapter` e o disponibiliza via contexto Svelte (`getStorageAdapter()`)

Operações: `list`, `readText`, `writeText`, `deleteFile`, `readJson` e `writeJson`. Erros são normalizados em `StorageError` (`invalid_path`, `unsupported_file`, `not_found`, `unavailable`, `invalid_json`, etc.).

### API local

| Método | Rota | Descrição |
| --- | --- | --- |
| `GET` | `/api/health` | Status e raiz do workspace |
| `GET` | `/api/files?path=` | Lista filhos diretos (pastas, `.md` e `.json`) |
| `GET` | `/api/file?path=` | Lê o conteúdo de texto |
| `PUT` | `/api/file?path=` | Grava `{ "content": "..." }` |
| `DELETE` | `/api/file?path=` | Exclui o arquivo |

Garantias do servidor:

- Somente `.md` e `.json` (sem diferenciar maiúsculas/minúsculas) são aceitos pela API.
- Caminhos são relativos, em formato POSIX; absolutos, `..`, `\`, caracteres de controle e links simbólicos são rejeitados.
- Escrita atômica (arquivo temporário na mesma pasta + `rename`) e criação de diretórios intermediários.
- Respostas de erro seguem `{ "error": { "code": "...", "message": "..." } }`.

### Temas

Os seis temas (`dark`, `light`, `blue`, `green`, `red`, `yellow`) ficam em `packages/ui/src/lib/themes/themes.css`, aplicados por `data-theme` no elemento `<html>`. A escolha é feita na barra superior e persistida em `localStorage` (`nebula.theme`); um script inline em `app.html` aplica o tema antes do primeiro paint. A migração para `settings.json` e o override por projeto ficam para a Etapa 2.

## Escopo desta etapa

Implementado: monorepo, API de arquivos, `StorageAdapter`/`LocalAdapter`, layout de três colunas colapsáveis, barra superior, Pomodoro placeholder fixo no rodapé (e pill quando a esquerda está colapsada), inspetor contextual placeholder, responsividade com overlays abaixo de 880px e os seis temas.

Fora do escopo: editor Markdown, Kanban, Canvas, Calendário, Gráfico, Pomodoro funcional, índice em memória, onboarding/seletor de projetos, árvore real de arquivos, file watcher, autenticação, Docker e sync.
