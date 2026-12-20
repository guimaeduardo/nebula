import { DEFAULT_LOCALE, isLocaleId, type LocaleId } from '@nebula/shared';

export const ptBR = {
  common: {
    cancel: 'Cancelar',
    close: 'Fechar',
    closeWindow: 'Fechar janela',
    closeNotice: 'Fechar aviso',
    tryAgain: 'Tentar novamente',
    actions: 'Ações',
    open: 'Abrir',
    delete: 'Excluir',
    save: 'Salvar',
    saveChanges: 'Salvar alterações',
    creating: 'Criando…',
    opening: 'Abrindo…',
    optional: 'opcional'
  },
  starMap: {
    title: 'Mapa estelar',
    open: 'Abrir mapa estelar',
    ariaLabel: 'Mapa estelar do projeto',
    loading: 'Carregando o mapa estelar…',
    loadError: 'Não foi possível carregar o módulo Mapa estelar.',
    buildHint: 'Crie uma nota, Kanban ou Board para começar a construir o mapa estelar.',
    filtersLabel: 'Filtros do mapa estelar',
    hideIsolated: (count: number) => `Ocultar astros isolados (${count})`,
    filteredEmptyHint: 'Ajuste os tipos, a tag ou a visibilidade dos astros isolados.',
    describe: (nodes: number, edges: number) =>
      `Mapa estelar de ${nodes} nós e ${edges} conexões. Arraste para mover, use a roda para ampliar.`,
    degreeInFullMap: (degree: number) => `${degree} no mapa estelar completo`
  },
  probe: {
    title: 'Sonda',
    ariaLabel: 'Sonda contextual'
  },
  sector: {
    name: 'Nome do setor',
    iconLabel: 'Ícone do setor',
    colorLabel: 'Cor do setor',
    savedIcon: 'Ícone salvo',
    initialTheme: 'Tema inicial global',
    theme: 'Tema deste setor',
    themeHint:
      'Com um tema fixo, o seletor da barra superior passa a alterar o tema deste setor.',
    onboardingTitle: 'Crie seu primeiro setor',
    create: 'Novo setor',
    createSubmit: 'Criar setor',
    pickerEyebrow: 'Setores',
    pickerTitle: 'Selecione um setor',
    pickerDescription:
      'Escolha um setor para continuar ou crie um novo setor. A seleção atual é salva em',
    newHint: 'Criar outro setor nesta pasta',
    rootLabel: 'Pasta raiz:',
    select: 'Selecionar setor',
    none: 'Nenhum setor',
    unavailable: 'Setor disponível após a configuração inicial',
    menuLabel: 'Setores disponíveis',
    heading: 'Setores',
    settings: 'Configurações do setor',
    themeOverride: 'Tema do setor (sobrepõe o global)',
    globalTheme: 'Tema global'
  },
  topBar: {
    calendar: 'Calendário',
    firstAccess: 'Primeiro acesso',
    home: 'Início',
    collapseLeft: 'Colapsar barra esquerda',
    expandLeft: 'Expandir barra esquerda',
    collapseRight: 'Colapsar barra direita',
    expandRight: 'Expandir barra direita',
    searchTitle: 'Busca rápida (Ctrl+K) — disponível em breve',
    search: 'Buscar',
    backToFile: 'Voltar ao arquivo',
    openCalendar: 'Abrir calendário'
  },
  onboarding: {
    eyebrow: 'Nebula · primeiro acesso',
    introLead:
      'Um setor reúne notas, Kanbans e Boards em uma pasta própria. Tudo fica em arquivos',
    introConnector: 'e',
    introTail: 'na sua pasta local.',
    serverConnected: 'Servidor local conectado',
    serverRootFallback: 'Raiz configurada pelo servidor.',
    footnoteLead: 'A pasta raiz é definida no servidor pela variável'
  },
  projectPicker: {
    rootFallback: 'Raiz configurada pelo servidor local.'
  },
  projectForm: {
    namePlaceholder: 'Ex.: Estudos, Trabalho, Ideias',
    folderHint: 'A pasta será criada automaticamente com um slug único.',
    icon: 'Ícone',
    noIcon: 'Sem ícone',
    iconOption: (icon: string) => `Ícone ${icon}`,
    color: 'Cor',
    colors: {
      none: 'Sem cor',
      violet: 'Violeta',
      blue: 'Azul',
      green: 'Verde',
      yellow: 'Amarelo',
      coral: 'Coral',
      red: 'Vermelho'
    },
    useGlobalTheme: 'Usar o tema global',
    fixedTheme: (theme: string) => `Tema fixo: ${theme}`,
    exampleTitle: 'Criar com exemplo pronto',
    exampleHint:
      'Três notas conectadas, um Kanban e um Board para testar tags e backlinks.',
    nameTooLong: (max: number) => `Informe um nome com até ${max} caracteres.`,
    fallbackError: 'Não foi possível concluir a operação.'
  },
  leftSidebar: {
    navLabel: 'Navegação do workspace',
    workspaceFallback: 'Workspace',
    create: 'Criar',
    quickActions: {
      note: 'Nota',
      kanban: 'Kanban',
      board: 'Board'
    },
    createIn: (label: string, folder: string) =>
      `Criar ${label.toLowerCase()} em ${folder}`,
    filesTitle: 'Arquivos',
    refreshFiles: 'Atualizar arquivos do projeto',
    loadingFiles: 'Carregando arquivos…',
    loadingFilesHint: 'Lendo notas e Boards do projeto.',
    loadErrorTitle: 'Erro ao carregar',
    loadErrorFallback: 'Não foi possível ler os arquivos.',
    tags: 'Tags'
  },
  rightSidebar: {
    collapse: 'Colapsar barra direita',
    emptyTitle: 'Nada selecionado',
    emptyText: 'Selecione uma nota, Kanban ou Board para ver links, backlinks e tags.',
    hintsAria: 'Informações que aparecerão aqui',
    hintLinks: 'Links de saída e backlinks',
    hintTags: 'Tags do arquivo',
    hintProps: 'Propriedades do item'
  },
  centerStage: {
    loadingWorkspaceTitle: 'Preparando o workspace…',
    loadingWorkspaceText: 'Lendo configurações e projetos através do servidor local.',
    unavailableEyebrow: 'Servidor local indisponível',
    unavailableTitle: 'Não foi possível abrir o workspace',
    unavailableFallback:
      'Confirme se o servidor do Nebula está em execução e tente novamente.',
    loadingProject: (name: string) => `Carregando ${name}…`,
    theProject: 'o projeto',
    indexing: 'Indexando notas, Kanbans, Boards, links e tags.',
    loadProjectError: 'Erro ao carregar o projeto',
    loadProjectFallback: 'Não foi possível ler os arquivos deste projeto.',
    emptyEyebrow: 'Universo ativo',
    emptyText:
      'Selecione uma nota, Kanban ou Board na barra esquerda, ou crie um novo arquivo para começar.',
    filesAria: 'Arquivos do projeto',
    statNotes: 'notas',
    statKanbans: 'Kanbans',
    statBoards: 'Boards',
    statTags: 'tags',
    themeFixedBefore: 'Este universo usa o tema fixo',
    themeFixedAfter: '; o tema global continua disponível nas configurações do projeto.'
  },
  appShell: {
    focusDoneLong: 'Foco concluído. Hora de uma pausa longa.',
    focusDoneShort: 'Foco concluído. Hora de uma pausa curta.',
    breakDone: 'Pausa concluída. Pronto para o próximo foco?',
    startFocus: 'Iniciar foco',
    startLongBreak: 'Iniciar pausa longa',
    startShortBreak: 'Iniciar pausa curta',
    closeSidebars: 'Fechar barras laterais',
    closePomodoroNotice: 'Fechar aviso do Pomodoro'
  },
  fileTree: {
    clearTagFilter: (tag: string) => `Limpar filtro da tag ${tag}`,
    clearFilter: 'Limpar filtro',
    emptyTitle: 'Projeto vazio',
    emptyText: 'Use + Nota, + Kanban ou + Board para criar o primeiro arquivo.',
    tagEmptyTitle: 'Nenhum arquivo com esta tag',
    tagEmptyText: 'Edite a nota ou limpe o filtro para ver todos os arquivos.',
    rootsAria: 'Arquivos do projeto',
    rename: 'Renomear',
    deleteDescription: 'Remover o arquivo permanentemente',
    deleteMessage: (name: string) =>
      `Excluir “${name}” permanentemente? Esta ação não pode ser desfeita.`,
    menuAria: 'Ações do arquivo',
    deleteDialogTitle: 'Excluir arquivo'
  }
} as const;

type CatalogShape<T> = T extends (...args: infer Args) => string
  ? (...args: Args) => string
  : T extends string
    ? string
    : { [K in keyof T]: CatalogShape<T[K]> };

export type Catalog = CatalogShape<typeof ptBR>;

const en: Catalog = {
  common: {
    cancel: 'Cancel',
    close: 'Close',
    closeWindow: 'Close window',
    closeNotice: 'Close notice',
    tryAgain: 'Try again',
    actions: 'Actions',
    open: 'Open',
    delete: 'Delete',
    save: 'Save',
    saveChanges: 'Save changes',
    creating: 'Creating…',
    opening: 'Opening…',
    optional: 'optional'
  },
  starMap: {
    title: 'Star Map',
    open: 'Open Star Map',
    ariaLabel: 'Project Star Map',
    loading: 'Loading the Star Map…',
    loadError: 'Could not load the Star Map module.',
    buildHint: 'Create a note, Kanban, or Board to start building the Star Map.',
    filtersLabel: 'Star Map filters',
    hideIsolated: (count: number) => `Hide isolated nodes (${count})`,
    filteredEmptyHint: 'Adjust the types, tag, or visibility of isolated nodes.',
    describe: (nodes: number, edges: number) =>
      `Star Map with ${nodes} nodes and ${edges} edges. Drag to move, use the wheel to zoom.`,
    degreeInFullMap: (degree: number) => `${degree} in the full Star Map`
  },
  probe: {
    title: 'Probe',
    ariaLabel: 'Contextual Probe'
  },
  sector: {
    name: 'Sector name',
    iconLabel: 'Sector icon',
    colorLabel: 'Sector color',
    savedIcon: 'Saved icon',
    initialTheme: 'Global initial theme',
    theme: 'Theme for this sector',
    themeHint:
      'When a fixed theme is set, the top bar selector changes the theme for this sector.',
    onboardingTitle: 'Create your first sector',
    create: 'New sector',
    createSubmit: 'Create sector',
    pickerEyebrow: 'Sectors',
    pickerTitle: 'Select a sector',
    pickerDescription:
      'Choose a sector to continue or create a new one. The current selection is saved in',
    newHint: 'Create another sector in this folder',
    rootLabel: 'Root folder:',
    select: 'Select sector',
    none: 'No sectors',
    unavailable: 'Sector available after onboarding',
    menuLabel: 'Available sectors',
    heading: 'Sectors',
    settings: 'Sector settings',
    themeOverride: 'Sector theme (overrides global)',
    globalTheme: 'Global theme'
  },
  topBar: {
    calendar: 'Calendar',
    firstAccess: 'First access',
    home: 'Home',
    collapseLeft: 'Collapse left sidebar',
    expandLeft: 'Expand left sidebar',
    collapseRight: 'Collapse right sidebar',
    expandRight: 'Expand right sidebar',
    searchTitle: 'Quick search (Ctrl+K) — coming soon',
    search: 'Search',
    backToFile: 'Back to file',
    openCalendar: 'Open calendar'
  },
  onboarding: {
    eyebrow: 'Nebula · first access',
    introLead:
      'A sector brings together notes, Kanbans, and Boards in its own folder. Everything is stored as files',
    introConnector: 'and',
    introTail: 'in your local folder.',
    serverConnected: 'Local server connected',
    serverRootFallback: 'Root configured by the server.',
    footnoteLead: 'The root folder is defined on the server by the variable'
  },
  projectPicker: {
    rootFallback: 'Root configured by the local server.'
  },
  projectForm: {
    namePlaceholder: 'e.g. Studies, Work, Ideas',
    folderHint: 'The folder will be created automatically with a unique slug.',
    icon: 'Icon',
    noIcon: 'No icon',
    iconOption: (icon: string) => `Icon ${icon}`,
    color: 'Color',
    colors: {
      none: 'No color',
      violet: 'Violet',
      blue: 'Blue',
      green: 'Green',
      yellow: 'Yellow',
      coral: 'Coral',
      red: 'Red'
    },
    useGlobalTheme: 'Use the global theme',
    fixedTheme: (theme: string) => `Fixed theme: ${theme}`,
    exampleTitle: 'Create with a ready-made example',
    exampleHint:
      'Three linked notes, a Kanban, and a Board to test tags and backlinks.',
    nameTooLong: (max: number) => `Enter a name with up to ${max} characters.`,
    fallbackError: 'Could not complete the operation.'
  },
  leftSidebar: {
    navLabel: 'Workspace navigation',
    workspaceFallback: 'Workspace',
    create: 'Create',
    quickActions: {
      note: 'Note',
      kanban: 'Kanban',
      board: 'Board'
    },
    createIn: (label: string, folder: string) =>
      `Create ${label.toLowerCase()} in ${folder}`,
    filesTitle: 'Files',
    refreshFiles: 'Refresh project files',
    loadingFiles: 'Loading files…',
    loadingFilesHint: 'Reading project notes and Boards.',
    loadErrorTitle: 'Failed to load',
    loadErrorFallback: 'Could not read the files.',
    tags: 'Tags'
  },
  rightSidebar: {
    collapse: 'Collapse right sidebar',
    emptyTitle: 'Nothing selected',
    emptyText: 'Select a note, Kanban, or Board to see links, backlinks, and tags.',
    hintsAria: 'Information that will appear here',
    hintLinks: 'Outgoing links and backlinks',
    hintTags: 'File tags',
    hintProps: 'Item properties'
  },
  centerStage: {
    loadingWorkspaceTitle: 'Preparing the workspace…',
    loadingWorkspaceText: 'Reading settings and projects from the local server.',
    unavailableEyebrow: 'Local server unavailable',
    unavailableTitle: 'Could not open the workspace',
    unavailableFallback:
      'Check that the Nebula server is running and try again.',
    loadingProject: (name: string) => `Loading ${name}…`,
    theProject: 'the project',
    indexing: 'Indexing notes, Kanbans, Boards, links, and tags.',
    loadProjectError: 'Failed to load the project',
    loadProjectFallback: 'Could not read this project’s files.',
    emptyEyebrow: 'Active universe',
    emptyText:
      'Select a note, Kanban, or Board in the left sidebar, or create a new file to get started.',
    filesAria: 'Project files',
    statNotes: 'notes',
    statKanbans: 'Kanbans',
    statBoards: 'Boards',
    statTags: 'tags',
    themeFixedBefore: 'This universe uses the fixed theme',
    themeFixedAfter: '; the global theme remains available in project settings.'
  },
  appShell: {
    focusDoneLong: 'Focus complete. Time for a long break.',
    focusDoneShort: 'Focus complete. Time for a short break.',
    breakDone: 'Break complete. Ready for the next focus?',
    startFocus: 'Start focus',
    startLongBreak: 'Start long break',
    startShortBreak: 'Start short break',
    closeSidebars: 'Close sidebars',
    closePomodoroNotice: 'Close Pomodoro notice'
  },
  fileTree: {
    clearTagFilter: (tag: string) => `Clear filter for tag ${tag}`,
    clearFilter: 'Clear filter',
    emptyTitle: 'Empty project',
    emptyText: 'Use + Note, + Kanban, or + Board to create your first file.',
    tagEmptyTitle: 'No files with this tag',
    tagEmptyText: 'Edit the note or clear the filter to see all files.',
    rootsAria: 'Project files',
    rename: 'Rename',
    deleteDescription: 'Remove the file permanently',
    deleteMessage: (name: string) =>
      `Delete “${name}” permanently? This action cannot be undone.`,
    menuAria: 'File actions',
    deleteDialogTitle: 'Delete file'
  }
};

export const catalogs: Record<LocaleId, Catalog> = {
  'pt-BR': ptBR,
  en
};

export function resolveLocale(locale: unknown): LocaleId {
  return isLocaleId(locale) ? locale : DEFAULT_LOCALE;
}

export function getCatalog(locale: unknown): Catalog {
  return catalogs[resolveLocale(locale)];
}
