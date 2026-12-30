import {
  DEFAULT_LOCALE,
  composeFileNameForKind,
  createArtifactId,
  normalizeFileBaseName,
  type BoardFile,
  type KanbanFile,
  type LocaleId,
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

interface TemplateStrings {
  emptyNoteContent: string;
  newNoteBaseName: string;
  newKanbanTitle: string;
  newKanbanBaseName: string;
  defaultColumnTitle: string;
  newBoardTitle: string;
  newBoardBaseName: string;
  welcomePath: string;
  welcomeContent: string;
  organizePath: string;
  organizeContent: string;
  gettingStartedPath: string;
  gettingStartedContent: string;
  tasksPath: string;
  tasksKanban: KanbanFile;
  ideaMapPath: string;
  ideaMapBoard: BoardFile;
}

const ptBR: TemplateStrings = {
  emptyNoteContent: '# Nova nota\n\n',
  newNoteBaseName: 'nova-nota',
  newKanbanTitle: 'Novo Kanban',
  newKanbanBaseName: 'novo-kanban',
  defaultColumnTitle: 'A fazer',
  newBoardTitle: 'Novo Board',
  newBoardBaseName: 'novo-board',
  welcomePath: 'notas/bem-vindo.md',
  welcomeContent: `# Bem-vindo ao Nebula

Este é um projeto de exemplo para explorar o workspace local-first.

- Veja [[Como organizar o projeto]] para entender a estrutura em disco.
- Siga os [[Primeiros passos]] para começar a criar.

#nebula #comece-aqui
`,
  organizePath: 'notas/como-organizar.md',
  organizeContent: `# Como organizar o projeto

Cada universo vive numa pasta dentro de \`projetos/\`. As notas ficam em \`notas/\` e os Boards em \`boards/\`.

Use [[Bem-vindo ao Nebula]] como ponto de partida e consulte os [[Primeiros passos]] quando quiser experimentar.

#nebula #organizacao
`,
  gettingStartedPath: 'notas/primeiros-passos.md',
  gettingStartedContent: `# Primeiros passos

1. Crie notas com **+ Nota** e conecte-as usando \`[[wikilinks]]\`.
2. Organize o trabalho no Kanban de exemplo em [[Tarefas do Projeto]] ou abra o Board [[Mapa de Ideias]].
3. Volte ao [[Bem-vindo ao Nebula]] sempre que precisar.

#nebula #produtividade
`,
  tasksPath: 'boards/tarefas.kanban.json',
  tasksKanban: {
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
  },
  ideaMapPath: 'boards/mapa.board.json',
  ideaMapBoard: {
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
  }
};

const en: TemplateStrings = {
  emptyNoteContent: '# New note\n\n',
  newNoteBaseName: 'new-note',
  newKanbanTitle: 'New Kanban',
  newKanbanBaseName: 'new-kanban',
  defaultColumnTitle: 'To do',
  newBoardTitle: 'New Board',
  newBoardBaseName: 'new-board',
  welcomePath: 'notas/welcome.md',
  welcomeContent: `# Welcome to Nebula

This is an example sector for exploring the local-first workspace.

- See [[How to organize the project]] to understand the on-disk structure.
- Follow [[Getting started]] to start creating.

#nebula #start-here
`,
  organizePath: 'notas/how-to-organize.md',
  organizeContent: `# How to organize the project

Each sector lives in a folder inside \`projetos/\`. Notes are stored in \`notas/\` and Boards in \`boards/\`.

Use [[Welcome to Nebula]] as a starting point and check [[Getting started]] when you want to experiment.

#nebula #organization
`,
  gettingStartedPath: 'notas/getting-started.md',
  gettingStartedContent: `# Getting started

1. Create notes with **+ Note** and connect them using \`[[wikilinks]]\`.
2. Organize work in the example Kanban in [[Project tasks]] or open the Board [[Idea map]].
3. Return to [[Welcome to Nebula]] whenever you need.

#nebula #productivity
`,
  tasksPath: 'boards/tasks.kanban.json',
  tasksKanban: {
    id: 'kanban-exemplo',
    title: 'Project tasks',
    columns: [
      { id: 'col-todo', title: 'To do', cardIds: ['card-1', 'card-2'] },
      { id: 'col-done', title: 'Done', cardIds: [] }
    ],
    cards: {
      'card-1': {
        id: 'card-1',
        title: 'Set up backup',
        description: 'See [[How to organize the project]] before choosing the folder.',
        tags: ['infra'],
        checklist: [
          { id: 'c1', text: 'Choose folder', done: true },
          { id: 'c2', text: 'Test restore', done: false }
        ]
      },
      'card-2': {
        id: 'card-2',
        title: 'Review [[Getting started]]',
        description: 'Walk through the example and mark useful ideas with #nebula.',
        tags: ['nebula'],
        checklist: []
      }
    }
  },
  ideaMapPath: 'boards/idea-map.board.json',
  ideaMapBoard: {
    id: 'board-exemplo',
    title: 'Idea map',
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
        content: 'Central idea: explore [[Welcome to Nebula]] and try #nebula.',
        tags: ['mvp']
      },
      {
        id: 'b2',
        type: 'note-ref',
        x: 500,
        y: 140,
        w: 260,
        h: 100,
        ref: 'notas/how-to-organize.md',
        tags: ['organization']
      }
    ],
    edges: [{ id: 'e1', from: 'b1', to: 'b2', label: 'details' }]
  }
};

const templates: Record<LocaleId, TemplateStrings> = {
  'pt-BR': ptBR,
  en
};

function resolveTemplates(locale: LocaleId = DEFAULT_LOCALE): TemplateStrings {
  return templates[locale] ?? templates[DEFAULT_LOCALE];
}

export const EMPTY_NOTE_CONTENT = en.emptyNoteContent;

export function getEmptyNoteContent(locale: LocaleId = DEFAULT_LOCALE): string {
  return resolveTemplates(locale).emptyNoteContent;
}

export function serializeJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export function createEmptyKanban(
  locale: LocaleId = DEFAULT_LOCALE,
  title?: string
): KanbanFile {
  const strings = resolveTemplates(locale);
  return {
    id: createArtifactId('kanban'),
    title: title ?? strings.newKanbanTitle,
    columns: [{ id: 'col-todo', title: strings.defaultColumnTitle, cardIds: [] }],
    cards: {}
  };
}

export function createEmptyBoard(
  locale: LocaleId = DEFAULT_LOCALE,
  title?: string
): BoardFile {
  const strings = resolveTemplates(locale);
  return {
    id: createArtifactId('board'),
    title: title ?? strings.newBoardTitle,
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
  throw new Error('Não foi possível gerar um nome único para o novo arquivo.');
}

export interface NewArtifact {
  path: string;
  kind: ProjectFileKind;
  content: string;
}

export type NamedArtifactResult =
  | { ok: true; artifact: NewArtifact }
  | { ok: false; reason: 'invalid' }
  | { ok: false; reason: 'duplicate'; fileName: string; path: string };

function artifactDirectory(kind: ProjectFileKind): 'notas' | 'boards' {
  return kind === 'note' ? 'notas' : 'boards';
}

/** Gera um artefato com o nome escolhido pelo usuário, rejeitando nomes inválidos ou duplicados. */
export function buildNamedArtifact(
  kind: ProjectFileKind,
  rawBaseName: string,
  existingPaths: Iterable<string>,
  locale: LocaleId = DEFAULT_LOCALE
): NamedArtifactResult {
  const fileName = composeFileNameForKind(kind, rawBaseName);
  const baseName = normalizeFileBaseName(rawBaseName);
  if (fileName === null || baseName === null) {
    return { ok: false, reason: 'invalid' };
  }

  const path = `${artifactDirectory(kind)}/${fileName}`;
  const existing = new Set([...existingPaths].map((entry) => entry.toLowerCase()));
  if (existing.has(path.toLowerCase())) {
    return { ok: false, reason: 'duplicate', fileName, path };
  }

  if (kind === 'note') {
    return {
      ok: true,
      artifact: {
        path,
        kind,
        content: `# ${baseName}\n\n`
      }
    };
  }

  return {
    ok: true,
    artifact: {
      path,
      kind,
      content: serializeJson(
        kind === 'kanban'
          ? createEmptyKanban(locale, baseName)
          : createEmptyBoard(locale, baseName)
      )
    }
  };
}

/** Gera o nome e o conteúdo mínimo de um novo arquivo sem tocar no disco. */
export function buildNewArtifact(
  kind: ProjectFileKind,
  existingPaths: Iterable<string>,
  locale: LocaleId = DEFAULT_LOCALE
): NewArtifact {
  const strings = resolveTemplates(locale);
  const existing = new Set([...existingPaths].map((path) => path.toLowerCase()));

  if (kind === 'note') {
    return {
      path: uniquePath('notas', strings.newNoteBaseName, '.md', existing),
      kind,
      content: strings.emptyNoteContent
    };
  }

  if (kind === 'kanban') {
    return {
      path: uniquePath('boards', strings.newKanbanBaseName, '.kanban.json', existing),
      kind,
      content: serializeJson(createEmptyKanban(locale))
    };
  }

  return {
    path: uniquePath('boards', strings.newBoardBaseName, '.board.json', existing),
    kind,
    content: serializeJson(createEmptyBoard(locale))
  };
}

export function buildExampleSeedFiles(locale: LocaleId = DEFAULT_LOCALE): SeedFile[] {
  const strings = resolveTemplates(locale);
  return [
    { path: strings.welcomePath, content: strings.welcomeContent },
    { path: strings.organizePath, content: strings.organizeContent },
    { path: strings.gettingStartedPath, content: strings.gettingStartedContent },
    { path: strings.tasksPath, content: serializeJson(strings.tasksKanban) },
    { path: strings.ideaMapPath, content: serializeJson(strings.ideaMapBoard) }
  ];
}
