# Nebula Desktop (Linux / Windows · Tauri v2)

Invólucro desktop do Nebula. A UI continua sendo o build estático de
`packages/ui` (`packages/ui/build`); a persistência usa o mesmo servidor Node
do monorepo, empacotado como sidecar (Node SEA) e iniciado exclusivamente pelo
Rust.

## Comandos

| Comando | O que faz |
| --- | --- |
| `pnpm desktop:dev` | Gera o sidecar se necessário e abre o Tauri apontando para o Vite em `http://localhost:5173` |
| `pnpm desktop:build` | Gera a SPA, o sidecar e os pacotes Linux (`appimage`, `deb`, `rpm`) |
| `pnpm --filter @nebula/desktop tauri build --bundles nsis` | Gera o instalador NSIS no Windows |
| `pnpm desktop:sidecar` | Gera somente o executável do sidecar em `apps/desktop/src-tauri/binaries` |
| `pnpm desktop:smoke` | Testa o sidecar isoladamente: autenticação, CORS, escrita e persistência em disco |

Os comandos web existentes (`pnpm dev`, `pnpm test`, `pnpm check`, `pnpm build`)
não dependem de Rust nem do sidecar.

## Pré-requisitos

Além de Node.js `>= 22.17` e pnpm `>= 12`:

- Rust stable com Cargo e o alvo da arquitetura da máquina (por exemplo,
  `x86_64-unknown-linux-gnu`). O `Cargo.lock` fica em `src-tauri/`.
- Dependências nativas do Tauri v2 no Linux.

  Debian/Ubuntu:

  ```bash
  sudo apt install build-essential pkg-config libwebkit2gtk-4.1-dev \
    libgtk-3-dev librsvg2-dev libsoup-3.0-dev libssl-dev
  ```

  Fedora/RHEL:

  ```bash
  sudo dnf install gcc gcc-c++ make pkgconf-pkg-config webkit2gtk4.1-devel \
    gtk3-devel librsvg2-devel libsoup3-devel openssl-devel
  ```

- Para gerar `.deb`: `dpkg-deb`; para `.rpm`: ferramentas RPM disponíveis no
  host. O bundler do Tauri baixa utilitários do AppImage na primeira execução.
- O script do sidecar baixa uma distribuição oficial do Node na versão em uso
  (com verificação SHA-256) para gerar o Node SEA, pois algumas builds de
  distro são incompatíveis com a injeção ELF. O download fica em cache em
  `apps/desktop/.cache/` e pode ser substituído por um binário oficial local
  via `NEBULA_DESKTOP_NODE_BINARY=/caminho/para/node`.
- Para executar um AppImage em sistemas sem FUSE embutido: `libfuse2` ou
  `./Nebula_*.AppImage --appimage-extract-and-run`.

No Windows 10/11 x64:

- Rust stable com o toolchain MSVC (`x86_64-pc-windows-msvc`) e Visual Studio
  Build Tools com a carga de trabalho C++.
- WebView2 Runtime (já incluído nas versões atuais do Windows).
- O instalador NSIS é gerado pelo Tauri sem dependências extras; o workflow de
  release usa `pnpm --filter @nebula/desktop tauri build --bundles nsis`.

A compilação cruzada do sidecar não é suportada: gere os pacotes na arquitetura
de destino.

## Dados e integridade

- O workspace desktop fica fora do WebView:
  - Linux: `$XDG_DATA_HOME/com.guimaeduardo.nebula/workspace` (normalmente
    `~/.local/share/com.guimaeduardo.nebula/workspace`).
  - Windows: `%APPDATA%\com.guimaeduardo.nebula\workspace` (normalmente
    `C:\Users\<usuário>\AppData\Roaming\com.guimaeduardo.nebula\workspace`).
  Notas continuam em `.md` e projetos/kanban/board em `.json`.
- O Rust inicia o sidecar em `127.0.0.1` com porta efêmera, token aleatório por
  execução e allowlist de origens do Tauri. O token fica apenas em memória.
- O frontend não recebe permissões de shell, filesystem ou HTTP amplo. A
  capability `default` só inclui `core:default`; o sidecar é controlado pelo
  Rust e não pode ser iniciado pela UI.
- Instância única evita duas janelas gravando no mesmo workspace.
- Ao fechar a janela, o Rust intercepta o pedido, o frontend persiste notas no
  debounce e arquivos de settings/projeto em voo e só então o sidecar é
  encerrado. Se a persistência falhar, a janela permanece aberta e o erro é
  exibido.
- Em builds de desenvolvimento, `NEBULA_DESKTOP_WORKSPACE` pode apontar para
  outro diretório. Em builds de produção essa variável é ignorada.

## Saídas do build

Os artefatos ficam em `apps/desktop/src-tauri/target/release/bundle/`:

Linux:

- `appimage/Nebula_<versão>_amd64.AppImage`
- `deb/Nebula_<versão>_amd64.deb`
- `rpm/Nebula-<versão>-1.x86_64.rpm`
- `SHA256SUMS.txt` (gerado no workflow de release com os checksums dos pacotes Linux)

Windows:

- `nsis/Nebula_<versão>_x64-setup.exe` (instalador NSIS x64)
- `SHA256SUMS-windows.txt` (gerado no workflow de release com o checksum SHA-256 do instalador)

Os nomes podem variar conforme arquitetura e versão.

## Instalação no Windows

1. Baixe `Nebula_<versão>_x64-setup.exe` em GitHub Releases.
2. Compare o SHA-256 do arquivo com `SHA256SUMS-windows.txt` (por exemplo,
   `Get-FileHash .\Nebula_<versão>_x64-setup.exe -Algorithm SHA256`).
3. Execute o instalador NSIS.

Os builds Windows ainda não são assinados digitalmente. Por isso, o Microsoft
Defender SmartScreen pode exibir o aviso “Windows protected your PC” (ou
“O Windows protegeu seu PC”). Confira o checksum e só escolha **More info →
Run anyway** se o instalador veio da página oficial de Releases do GitHub.
