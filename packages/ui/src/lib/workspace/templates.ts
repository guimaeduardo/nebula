import {
  createArtifactId,
  type BoardFile,
  type KanbanFile,
  type ProjectFileKind,
  type ThemeId
} from '@nebula/shared';

export interface SeedFile {
  path: string;
  content: string;
}

export interface CreateProjectInput {
  name: string;
  icon: string | null;
  color: string | null;
  theme: ThemeId | null;
  withExample: boolean;
}

export const EMPTY_NOTE_CONTENT = '# Nova nota\n\n';

export function serializeJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export function createEmptyKanban(): KanbanFile {
  return {
    id: createArtifactId('kanban'),
    title: 'Novo kanban',
    columns: [{ id: 'col-todo', title: 'A fazer', cardIds: [] }],
    cards: {}
  };
}

export function createEmptyBoard(): BoardFile {
  return {
    id: createArtifactId('board'),
    title: 'Novo board',
    width: 1920,
    height: 1080,
    blocks: [],
    edges: []
  };
}

function uniquePath(
  directory: string,
  baseName: string,
  extension: string,
  existingPaths: ReadonlySet<string>
): string {
  let counter = 1;
  while (counter < 10_000) {
    const suffix = counter === 1 ? '' : `-${counter}`;
    const candidate = `${directory}/${baseName}${suffix}${extension}`;
    if (!existingPaths.has(candidate.toLowerCase())) {
      return candidate;
    }
    counter += 1;
  }
  throw new Error('Não foi possível gerar um nome único para o novo ficheiro.');
}

export interface NewArtifact {
  path: string;
  kind: ProjectFileKind;
  content: string;
}

/** Gera o nome e o conteúdo mínimo de um novo ficheiro sem tocar no disco. */
export function buildNewArtifact(
  kind: ProjectFileKind,
  existingPaths: Iterable<string>
): NewArtifact {
  const existing = new Set([...existingPaths].map((path) => path.toLowerCase()));

  if (kind === 'note') {
    return {
      path: uniquePath('notas', 'nova-nota', '.md', existing),
      kind,
      content: EMPTY_NOTE_CONTENT
    };
  }

  if (kind === 'kanban') {
    return {
      path: uniquePath('boards', 'novo-kanban', '.kanban.json', existing),
      kind,
      content: serializeJson(createEmptyKanban())
    };
  }

  return {
    path: uniquePath('boards', 'novo-board', '.board.json', existing),
    kind,
    content: serializeJson(createEmptyBoard())
  };
}

const BEM_VINDO = `# Bem-vindo ao Nebula

Este é um projecto de exemplo para explorar o workspace local-first.

- Veja [[Como organizar o projeto]] para entender a estrutura em disco.
- Siga os [[Primeiros passos]] para começar a criar.

#nebula #comece-aqui
`;

const COMO_ORGANIZAR = `# Como organizar o projeto

Cada universo vive numa pasta dentro de \`projetos/\`. As notas ficam em \`notas/\` e os quadros em \`boards/\`.

Use [[Bem-vindo ao Nebula]] como ponto de partida e consulte os [[Primeiros passos]] quando quiser experimentar.

#nebula #organizacao
`;

const PRIMEIROS_PASSOS = `# Primeiros passos

1. Crie notas com **+ Nota** e conecte-as usando \`[[wikilinks]]\`.
2. Organize o trabalho no kanban de exemplo em [[Tarefas do Projeto]] ou abra o board [[Mapa de Ideias]].
3. Volte ao [[Bem-vindo ao Nebula]] sempre que precisar.

#nebula #produtividade
`;

const TAREFAS_KANBAN: KanbanFile = {
  id: 'kanban-exemplo',
  title: 'Tarefas do Projeto',
  columns: [
    { id: 'col-todo', title: 'A fazer', cardIds: ['card-1', 'card-2'] },
    { id: 'col-done', title: 'Concluído', cardIds: [] }
  ],
  cards: {
    'card-1': {
      id: 'card-1',
      title: 'Configurar backup',
      description: 'Ver [[Como organizar o projeto]] antes de definir a pasta.',
      tags: ['infra'],
      checklist: [
        { id: 'c1', text: 'Definir pasta', done: true },
        { id: 'c2', text: 'Testar restauração', done: false }
      ]
    },
    'card-2': {
      id: 'card-2',
      title: 'Revisar [[Primeiros passos]]',
      description: 'Percorrer o exemplo e marcar as ideias úteis com #nebula.',
      tags: ['nebula'],
      checklist: []
    }
  }
};

const MAPA_BOARD: BoardFile = {
  id: 'board-exemplo',
  title: 'Mapa de Ideias',
  width: 1920,
  height: 1080,
  blocks: [
    {
      id: 'b1',
      type: 'text',
      x: 120,
      y: 140,
      w: 300,
      h: 140,
      content: 'Ideia central: explorar [[Bem-vindo ao Nebula]] e testar #nebula.',
      tags: ['mvp']
    },
    {
      id: 'b2',
      type: 'note-ref',
      x: 500,
      y: 140,
      w: 260,
      h: 100,
      ref: 'notas/como-organizar.md',
      tags: ['organizacao']
    }
  ],
  edges: [{ id: 'e1', from: 'b1', to: 'b2', label: 'detalha' }]
};

export function buildExampleSeedFiles(): SeedFile[] {
  return [
    { path: 'notas/bem-vindo.md', content: BEM_VINDO },
    { path: 'notas/como-organizar.md', content: COMO_ORGANIZAR },
    { path: 'notas/primeiros-passos.md', content: PRIMEIROS_PASSOS },
    { path: 'boards/tarefas.kanban.json', content: serializeJson(TAREFAS_KANBAN) },
    { path: 'boards/mapa.board.json', content: serializeJson(MAPA_BOARD) }
  ];
}
