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
    saveSaving: 'Salvando…',
    saveSaved: 'Salvo',
    saveNotSaved: 'Não salvo',
    saveIdle: 'Sem alterações',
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
    degreeInFullMap: (degree: number) => `${degree} no mapa estelar completo`,
    openError: 'Não foi possível abrir o arquivo selecionado. Tente novamente.',
    emptyTitle: 'Ainda não há nós neste projeto',
    filteredEmptyTitle: 'Nenhum nó corresponde aos filtros',
    clearFilters: 'Limpar filtros',
    focusFileTitle: 'Focar o arquivo atualmente aberto',
    focusFile: 'Focar arquivo aberto',
    zoomControlsAria: 'Controle de zoom',
    zoomIn: 'Aproximar',
    zoomOut: 'Afastar',
    fitAllAria: 'Enquadrar todos os nós visíveis',
    fitAllTitle: 'Enquadrar (0)',
    fit: 'Enquadrar',
    filterKindsAria: 'Tipos de nó',
    kinds: {
      note: 'Nota',
      kanban: 'Kanban',
      board: 'Board'
    },
    kindFilters: {
      note: 'Notas',
      kanban: 'Kanbans',
      board: 'Boards'
    },
    tag: 'Tag',
    allTags: 'Todas',
    countVisible: (visible: string, total: string) => `${visible} de ${total} nós`,
    hideIsolatedCount: (count: string) => `Ocultar astros isolados (${count})`,
    degreeInFullMapCount: (degree: string) => `${degree} no mapa estelar completo`,
    describeCounts: (nodes: string, edges: string) =>
      `Mapa estelar de ${nodes} nós e ${edges} conexões. Arraste para mover, use a roda para ampliar.`,
    focusHint: (title: string) => `Nó focado: ${title}. Pressione Enter para abrir.`,
    nodeCardAria: 'Nó focado',
    clearFocus: 'Limpar foco',
    nodeTagsAria: 'Tags do nó',
    neighbors: (count: number, formatted: string) =>
      count === 1 ? `${formatted} vizinho visível` : `${formatted} vizinhos visíveis`,
    openFile: 'Abrir arquivo'
  },
  probe: {
    title: 'Sonda',
    ariaLabel: 'Sonda contextual'
  },
  search: {
    title: 'Busca rápida',
    placeholder: 'Buscar notas, conteúdo, tags e Cards…',
    inputAria: 'Buscar no workspace',
    loading: 'Indexando o workspace…',
    loadError: 'Não foi possível carregar o índice de busca.',
    openError: 'Não foi possível abrir o resultado selecionado.',
    hint: 'Digite para buscar em todos os setores do workspace.',
    emptyTitle: (query: string) => `Nenhum resultado para “${query}”`,
    emptyText: 'Tente outro título, caminho, tag ou trecho do conteúdo.',
    resultsAria: 'Resultados da busca',
    kindNote: 'Nota',
    kindCard: 'Card',
    tagsAria: 'Tags do resultado',
    footer: '↑ ↓ navegar · Enter abrir · Esc fechar',
    count: (count: number, formatted: string) =>
      count === 1 ? `${formatted} resultado` : `${formatted} resultados`
  },
  backup: {
    title: 'Backup do workspace',
    exportTitle: 'Exportar backup',
    exportText:
      'Gera um ZIP com os arquivos .md e .json do workspace. Caches, temporários e anexos ficam de fora.',
    exportButton: 'Exportar backup',
    exporting: 'Exportando…',
    exportDone: (name: string) => `Backup exportado: ${name}.`,
    exportCanceled: 'Exportação cancelada.',
    exportError: 'Não foi possível exportar o backup.',
    importTitle: 'Importar backup',
    importText: 'Selecione um arquivo .zip gerado pelo Nebula e escolha como aplicar.',
    chooseFile: 'Escolher arquivo .zip',
    fileInputAria: 'Selecionar arquivo de backup .zip',
    noFile: 'Nenhum arquivo selecionado.',
    fileTooLarge: 'O arquivo excede o limite de 128 MiB.',
    modeLabel: 'Modo de importação',
    modeMerge: 'Mesclar',
    modeMergeHint: 'Preserva os arquivos locais que não existem no backup.',
    modeReplace: 'Substituir',
    modeReplaceHint:
      'Remove os .md e .json atuais ausentes do backup. Anexos são preservados.',
    importButton: 'Importar backup',
    importing: 'Importando…',
    replaceConfirmTitle: 'Substituir o workspace?',
    replaceConfirmMessage: (name: string) =>
      `Os arquivos .md e .json atuais que não estiverem em “${name}” serão removidos. Os anexos serão mantidos. Esta ação não pode ser desfeita.`,
    replaceConfirmAction: 'Substituir workspace',
    importError: 'Não foi possível importar o backup.',
    importDone: (added: string, updated: string, removed: string) =>
      `Backup importado: ${added} adicionados, ${updated} atualizados e ${removed} removidos.`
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
    globalTheme: 'Tema global',
    dangerZone: 'Zona de perigo',
    deleteDescription:
      'Excluir este setor remove permanentemente do disco as notas, Kanbans, Boards, anexos e o calendário dele.',
    deleteButton: 'Excluir setor…',
    deleteLastHint: 'O último setor não pode ser excluído. Crie outro setor antes.',
    deleteConfirmTitle: 'Excluir setor?',
    deleteConfirmMessage: (name: string) =>
      `Todos os arquivos de “${name}” serão excluídos permanentemente do disco. Esta ação não pode ser desfeita.`,
    deleteConfirmNext: (name: string) =>
      `Depois da exclusão, o Nebula abrirá o setor “${name}”.`,
    deleteConfirmAction: 'Excluir setor e arquivos',
    deleting: 'Excluindo…',
    deleteErrors: {
      last: 'O último setor não pode ser excluído. Crie outro setor antes.',
      busy: 'Aguarde a operação em andamento antes de excluir o setor.',
      save: 'Não foi possível salvar as alterações pendentes. O setor não foi excluído.',
      missing: 'O setor já não existe no workspace.',
      failed: 'Não foi possível concluir a exclusão. Verifique as permissões e tente novamente.'
    }
  },
  topBar: {
    calendar: 'Calendário',
    firstAccess: 'Primeiro acesso',
    home: 'Início',
    collapseLeft: 'Colapsar barra esquerda',
    expandLeft: 'Expandir barra esquerda',
    collapseRight: 'Colapsar barra direita',
    expandRight: 'Expandir barra direita',
    searchTitle: 'Busca rápida (Ctrl+K)',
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
    deleteDialogTitle: 'Excluir arquivo',
    createInputLabel: (kindLabel: string) => `Nome do novo arquivo: ${kindLabel}`,
    renameInputLabel: (name: string) => `Novo nome de ${name}`,
    nameEmpty: 'O nome não pode ficar vazio.',
    nameInvalid: 'Use um nome sem separadores ou caracteres inválidos.',
    nameDuplicate: (fileName: string) =>
      `Já existe um arquivo chamado “${fileName}” nesta pasta.`
  },
  calendar: {
    projectAria: 'Calendário do projeto',
    eyebrow: 'Calendário',
    saveSaving: 'Salvando…',
    saveSaved: 'Salvo',
    saveNotSaved: 'Não salvo',
    saveIdle: 'Sem alterações',
    previousPeriod: 'Período anterior',
    nextPeriod: 'Período seguinte',
    today: 'Hoje',
    month: 'Mensal',
    week: 'Semanal',
    viewModeAria: 'Modo de visualização',
    kanbanRequired: 'Crie um Kanban primeiro para poder adicionar Cards.',
    openItemError: 'Não foi possível abrir o item selecionado.',
    focusWithoutLink: 'Sessão de foco sem item vinculado.',
    focusWithoutLinkDetail: (detail: string) =>
      `Sessão de foco sem item vinculado · ${detail}`,
    monthAria: 'Calendário mensal',
    weekAria: 'Calendário semanal',
    selectDay: (date: string) => `Selecionar ${date}`,
    todayShort: 'hoje',
    moreItems: (count: string) => `+${count} mais`,
    noItems: 'Sem itens',
    selectedDay: 'Dia selecionado',
    noItemsTitle: 'Nenhum item',
    itemsCount: (count: number, formatted: string) =>
      count === 1 ? `${formatted} item` : `${formatted} itens`,
    dayItemsAria: (date: string) => `Itens de ${date}`,
    openDailyNote: 'Abrir nota diária',
    newDailyNote: 'Nova nota diária',
    newCard: 'Novo Card',
    newEvent: 'Novo evento',
    createCardWithDateTitle: 'Criar Card com a data deste dia',
    createKanbanPromptTitle: 'Crie um Kanban primeiro para adicionar Cards',
    kanbanHint: 'Crie um Kanban na barra lateral para poder adicionar Cards com data.',
    emptyDay: 'Nenhuma nota, Card, evento ou foco registrado neste dia.',
    kinds: {
      note: 'Nota diária',
      card: 'Card Kanban',
      event: 'Evento',
      pomodoro: 'Pomodoro'
    },
    focusSession: 'Sessão de foco',
    focusDuration: (minutes: string) => `${minutes} min de foco`,
    eventDialog: {
      newTitle: 'Novo evento',
      editTitle: 'Editar evento',
      titleRequired: 'Informe um título para o evento.',
      deleteTitle: 'Excluir evento',
      deleteMessage: (title: string) =>
        `Excluir “${title}”? Esta ação remove o evento de calendar.json.`,
      titleLabel: 'Título',
      titlePlaceholder: 'Ex.: Reunião de equipe',
      dateLabel: 'Data',
      timeLabel: 'Hora (opcional)',
      notesLabel: 'Notas (opcional)',
      notesPlaceholder: 'Detalhes do evento…',
      createSubmit: 'Criar evento',
      saveSubmit: 'Salvar alterações'
    },
    cardDialog: {
      title: 'Novo Card com data',
      titleRequired: 'Informe um título para o Card.',
      selectRequired: 'Escolha um Kanban e uma coluna.',
      emptyKanban:
        'Ainda não existe um Kanban válido com colunas neste projeto. Crie um Kanban na barra lateral e volte a tentar.',
      dueDateLabel: 'Data de vencimento',
      titleLabel: 'Título',
      titlePlaceholder: 'Título do Card',
      kanbanLabel: 'Kanban',
      columnLabel: 'Coluna',
      createSubmit: 'Criar Card'
    },
    returnButton: {
      label: 'Calendário',
      aria: (date: string) => `Voltar ao calendário · ${date}`
    }
  },
  notes: {
    livePreviewHint: 'Markdown Live Preview · edição direta',
    autoSaveHint: 'Markdown · salvamento automático após uma pausa',
    wikilinkHint: 'Ctrl/Cmd+Clique abre wikilinks na linha ativa',
    editorAreaAria: 'Área do editor',
    contentAria: (title: string) =>
      title.length > 0 ? `Conteúdo da nota ${title}` : 'Conteúdo da nota',
    autocompleteAria: 'Sugestões de wikilinks e tags',
    autocompleteTag: 'Tag',
    menuAria: 'Ações da seleção',
    bold: 'Negrito',
    italic: 'Itálico',
    heading: 'Título',
    headingDescription: 'Aplicar ou remover título nas linhas selecionadas',
    h1Title: 'Título 1 (#)',
    h2Title: 'Título 2 (##)',
    h3Title: 'Título 3 (###)',
    wikilinkLabel: '[[Link]]',
    wikilinkUnavailable: 'Selecione um texto em uma só linha.',
    externalLinkLabel: 'Link externo',
    externalLinkUnavailable: 'Selecione um texto em uma só linha.',
    openExternalFailed: 'Não foi possível abrir o link externo.',
    tagLabel: '#tag',
    tagUnavailable: 'A seleção não forma uma tag válida.',
    extract: 'Extrair para nova nota',
    sendToKanban: 'Enviar para Kanban',
    selectionEmpty: 'A seleção está vazia.',
    busy: 'Aguarde a operação atual.',
    kanbanTarget: (kanbanTitle: string, columnTitle: string) =>
      `Adicionar a “${kanbanTitle}” · ${columnTitle}`,
    checkboxComplete: 'Concluir tarefa',
    checkboxReopen: 'Reabrir tarefa',
    openWikilinkTitle: (target: string) => `Abrir ${target}`,
    kinds: {
      note: 'Nota',
      kanban: 'Kanban',
      board: 'Board'
    }
  },
  kanban: {
    label: 'Kanban',
    unavailable: 'Kanban indisponível',
    invalidFile: 'O arquivo .kanban.json não contém uma estrutura válida.',
    contentUnavailable: 'O conteúdo do Kanban não está disponível.',
    contentUnavailableSession: 'O conteúdo do Kanban não está disponível na sessão.',
    updateUnsafe: 'Não foi possível atualizar o Kanban com segurança.',
    updateFailed: 'Não foi possível atualizar o Kanban.',
    newColumn: 'Nova coluna',
    linkedNoteMissing: (path: string) => `Nota vinculada não encontrada: ${path}`,
    openLinkedFailed: 'Não foi possível abrir a nota vinculada.',
    pomodoroBusy:
      'Já existe um Pomodoro em andamento. Conclua ou reinicie o ciclo atual antes de focar outro Card.',
    footerHint:
      'Arraste pelo ícone de alça · menu da coluna e seletor no Card como alternativa',
    autoSaveHint: 'Salvamento automático após uma pausa',
    deleteColumnTitle: 'Excluir coluna',
    deleteColumnMessage: (title: string, count: number, formattedCount: string) =>
      `Excluir a coluna “${title}” e ${formattedCount} ${count === 1 ? 'Card' : 'Cards'} nela? Esta ação não pode ser desfeita.`,
    deleteColumnConfirm: 'Excluir coluna e Cards',
    column: {
      aria: (title: string) => `Coluna ${title}`,
      dragAria: (title: string) => `Arrastar coluna ${title}`,
      dragTitle: 'Arrastar coluna',
      nameAria: 'Nome da coluna',
      renameHint: 'Duplo clique para renomear',
      optionsAria: (title: string) => `Opções da coluna ${title}`,
      optionsTitle: 'Opções da coluna',
      rename: 'Renomear coluna',
      moveLeft: 'Mover para a esquerda',
      moveRight: 'Mover para a direita',
      delete: (count: number, formattedCount: string) =>
        count > 0
          ? `Excluir coluna (${formattedCount} ${count === 1 ? 'Card' : 'Cards'})`
          : 'Excluir coluna',
      countTitle: (count: number, formattedCount: string) =>
        `${formattedCount} ${count === 1 ? 'Card' : 'Cards'}`,
      empty: 'Sem Cards',
      cardTitlePlaceholder: 'Título do Card',
      newCardAria: (columnTitle: string) => `Novo Card em ${columnTitle}`,
      composerHint: 'Enter adiciona · Esc fecha',
      add: 'Adicionar',
      addCard: 'Adicionar Card'
    },
    card: {
      editAria: (title: string) => `Editar Card ${title}`,
      dragAria: (title: string) => `Arrastar Card ${title}`,
      dragTitle: 'Arrastar Card',
      openTitle: (path: string) => `Abrir ${path}`,
      moreTags: (count: string) => `+${count}`
    },
    editor: {
      title: 'Editar Card',
      titleLabel: 'Título',
      titlePlaceholder: 'Título do Card',
      descriptionLabel: 'Descrição · Markdown, [[wikilinks]] e #tags',
      descriptionPlaceholder: 'Descreva o Card…',
      previewAria: 'Pré-visualização da descrição',
      preview: 'Pré-visualização',
      checklist: 'Checklist',
      completeItemAria: (text: string) => `Concluir ${text}`,
      removeItemAria: (text: string) => `Remover item ${text}`,
      removeItemTitle: 'Remover item',
      addItemPlaceholder: 'Adicionar item e pressionar Enter',
      newItemAria: 'Novo item da checklist',
      add: 'Adicionar',
      tagsLabel: 'Tags do Card',
      removeTagAria: (tag: string) => `Remover tag ${tag}`,
      removeTagTitle: 'Remover tag',
      addTagPlaceholder: '#tag (Enter ou vírgula para adicionar)',
      addTagAria: 'Adicionar tag',
      invalidTag: 'Tag inválida. Use letras, números, -, _ ou / e sem espaços.',
      tagsHint:
        'As #tags escritas no título/descrição também são indexadas automaticamente.',
      colorLabel: 'Cor do Card',
      colorNone: 'Sem cor',
      colorNames: {
        red: 'Vermelho',
        orange: 'Laranja',
        yellow: 'Amarelo',
        green: 'Verde',
        teal: 'Verde-água',
        blue: 'Azul',
        purple: 'Roxo',
        pink: 'Rosa',
        slate: 'Ardósia',
        cyan: 'Ciano',
        mint: 'Menta',
        amber: 'Âmbar',
        lavender: 'Lavanda'
      },
      dueDateLabel: 'Data / prazo',
      columnLabel: 'Coluna',
      noColumn: 'Sem coluna',
      linkedNoteLabel: 'Nota vinculada',
      noLinkedNote: 'Sem nota vinculada',
      linkedMissing: (path: string) => `${path} (não encontrada)`,
      chooseNoteTitle: 'Selecione uma nota',
      open: 'Abrir',
      confirmDeleteQuestion: 'Excluir este Card?',
      confirmDelete: 'Confirmar exclusão',
      deleteCard: 'Excluir Card',
      focusTitle: 'Vincular este Card e iniciar um ciclo de foco',
      focus: 'Focar (Pomodoro)',
      close: 'Fechar'
    },
    richText: {
      empty: 'Sem descrição.'
    }
  },
  canvas: {
    label: 'Canvas',
    unavailable: 'Canvas indisponível',
    invalidFile: 'O arquivo .board.json não contém uma estrutura válida.',
    contentUnavailable: 'O conteúdo do Canvas não está disponível.',
    contentUnavailableSession: 'O conteúdo do Canvas não está disponível na sessão.',
    updateUnsafe: 'Não foi possível atualizar o Canvas com segurança.',
    updateFailed: 'Não foi possível atualizar o Canvas.',
    imageAdded: 'Imagem adicionada ao Canvas.',
    openWikilinkError: 'Não foi possível abrir a nota do wikilink.',
    ambiguousWikilink: (target: string) =>
      `Wikilink ambíguo: [[${target}]]. Use um caminho mais específico.`,
    missingWikilink: (target: string) => `Nota não encontrada para [[${target}]].`,
    linkedNoteMissing: (path: string) => `Nota vinculada não encontrada: ${path}`,
    openLinkedError: 'Não foi possível abrir a nota vinculada.',
    text: 'Texto',
    linkedNotePlaceholder: 'Nota vinculada…',
    image: 'Imagem',
    sending: 'Enviando…',
    addLinkedNoteAria: 'Adicionar nota vinculada',
    chooseImageAria: 'Escolher imagem para anexar',
    zoomOut: 'Diminuir zoom',
    zoomResetTitle: 'Zoom 100%',
    zoomIn: 'Aumentar zoom',
    fitTitle: 'Ajustar Board à área visível',
    fit: 'Ajustar',
    interactiveAreaAria: 'Área interativa do Canvas',
    edgesAria: 'Ligações entre blocos',
    edgeAria: (from: string, to: string) => `Ligação de ${from} para ${to}`,
    footerMoveHint:
      'Arraste o fundo para mover · Espaço ou botão do meio também movem · Duplo clique edita texto',
    footerZoomHint: 'Ctrl + roda faz zoom · salvamento automático após uma pausa',
    block: {
      typeText: 'Texto',
      typeNote: 'Nota',
      typeImage: 'Imagem',
      emptyContent: 'vazio',
      noReference: 'sem referência',
      linkedNote: 'Nota vinculada',
      openWikilinkTitle: (path: string) => `Abrir ${path}`,
      ambiguousWikilinkTitle: (target: string) =>
        `Wikilink ambíguo: [[${target}]]`,
      missingWikilinkTitle: (target: string) =>
        `Nota não encontrada: [[${target}]]`,
      editorAria: 'Conteúdo do bloco de texto',
      doubleClickEdit: 'Duplo clique para escrever…',
      openNote: 'Abrir nota',
      noteNotFound: 'Nota não encontrada',
      connectTitle: 'Arrastar para ligar a outro bloco',
      connectAria: 'Criar ligação a partir deste bloco',
      resizeTitle: 'Redimensionar bloco',
      resizeAria: 'Redimensionar bloco'
    },
    imageView: {
      alt: 'Imagem do Canvas',
      loading: 'Carregando imagem…',
      missing: 'Imagem ausente'
    },
    loader: {
      loadError: 'Não foi possível carregar o módulo Canvas.',
      loading: 'Carregando o Canvas…'
    },
    properties: {
      panelAria: 'Propriedades do Canvas',
      typeText: 'Bloco de texto',
      typeNote: 'Nota vinculada',
      typeImage: 'Bloco de imagem',
      textHint:
        'Duplo clique no bloco para editar o texto. Aceita [[wikilinks]] e #tags.',
      editText: 'Editar texto',
      linkedNote: 'Nota vinculada',
      missingRef: (ref: string) => `${ref} (ausente)`,
      selectNote: 'Selecione uma nota…',
      openNote: 'Abrir nota',
      imageHintBefore: 'A imagem é carregada de',
      imageHintAfter: 'através do adaptador de armazenamento.',
      tagsLabel: 'Tags do bloco',
      removeTagAria: (tag: string) => `Remover tag ${tag}`,
      removeTagTitle: (tag: string) => `Remover #${tag}`,
      addTagPlaceholder: 'Adicionar tag e Enter',
      addTagAria: 'Adicionar tag',
      deleteBlock: 'Excluir bloco',
      edge: 'Ligação',
      label: 'Rótulo',
      labelPlaceholder: 'Ex.: detalha',
      deleteEdge: 'Excluir ligação',
      emptyTitle: 'Nenhum item selecionado',
      emptyHint:
        'Clique em um bloco ou ligação para ver as propriedades. Arraste do círculo de um bloco selecionado para criar uma seta.'
    }
  },
  tagList: {
    emptyBefore: 'As tags escritas como',
    emptyAfter: 'nas notas, Cards e blocos aparecem aqui.',
    groupAria: 'Tags do projeto',
    filterTitle: (tag: string) => `Filtrar arquivos com #${tag}`
  },
  inspector: {
    summaryAria: 'Arquivo selecionado',
    kinds: {
      note: 'Nota',
      kanban: 'Kanban',
      board: 'Board'
    },
    notFound: 'não encontrado',
    ambiguous: (formatted: string) => `ambíguo (${formatted})`,
    openTitle: (path: string) => `Abrir ${path}`,
    linkOutside: 'Este link não aponta para um arquivo do projeto',
    outgoing: 'Links de saída',
    outgoingEmpty: 'Nenhum wikilink neste arquivo.',
    backlinks: 'Backlinks',
    backlinksEmpty: 'Nenhum outro arquivo aponta para este.',
    fileTags: 'Tags do arquivo',
    fileTagsEmpty: 'Este arquivo ainda não tem tags.'
  },
  pomodoro: {
    label: 'Pomodoro',
    modes: {
      focus: 'Foco',
      shortBreak: 'Pausa curta',
      longBreak: 'Pausa longa'
    },
    shortModes: {
      focus: 'Foco',
      shortBreak: 'Curta',
      longBreak: 'Longa'
    },
    pause: 'Pausar Pomodoro',
    resume: 'Retomar Pomodoro',
    start: 'Iniciar Pomodoro',
    configureAria: 'Configurar durações do Pomodoro',
    configureTitle: 'Configurar durações',
    resetAria: 'Reiniciar ciclo atual',
    collapseAria: 'Recolher Pomodoro',
    collapseTitle: 'Recolher widget do Pomodoro',
    expandAria: 'Expandir Pomodoro',
    expandTitle: 'Expandir widget do Pomodoro',
    compactAria: (mode: string, time: string) =>
      `Pomodoro ${mode}: ${time}. Expandir widget.`,
    pillExpandAria: (mode: string, time: string) =>
      `Pomodoro ${mode}: ${time}. Expandir widget na barra lateral.`,
    cycleAria: 'Ciclo do Pomodoro',
    modeButtonAria: (label: string) =>
      `${label} — selecionar e reiniciar o temporizador`,
    noTask: 'Sem tarefa vinculada',
    unlinkAria: 'Desvincular tarefa do Pomodoro',
    unlinkTitle: 'Desvincular tarefa',
    focusMinutes: 'Foco (min)',
    shortBreakMinutes: 'Pausa curta (min)',
    longBreakMinutes: 'Pausa longa (min)',
    longBreakEvery: 'Longa a cada (focos)',
    hint:
      'Um ciclo em andamento mantém o tempo atual; as novas durações valem no próximo ciclo.',
    invalidNumbers:
      'Use números inteiros: foco 1–180, pausas 1–120 e pausa longa a cada 1–12 focos.',
    applyError: 'Não foi possível aplicar estas durações.',
    apply: 'Aplicar',
    pillTask: (label: string) => `Tarefa: ${label}`,
    pillOpenAria: (mode: string, time: string, task: string) =>
      `Pomodoro ${mode}: ${time}. ${task}. Abrir na barra lateral.`,
    pillGroupAria: (mode: string, time: string) => `Pomodoro: ${mode}, ${time}`,
    pillOpenTitle: 'Abrir Pomodoro na barra lateral'
  },
  themes: {
    dark: 'Vácuo',
    light: 'Zenite',
    blue: 'Abismo',
    green: 'Esmeralda',
    red: 'Marte',
    yellow: 'Supernova'
  },
  nativeSync: {
    topbarTitle: 'Sincronização (Docker)',
    title: 'Sincronização nativa (Docker)',
    intro:
      'Sincronize manualmente este workspace com um servidor Nebula remoto. O sync automático em segundo plano não faz parte desta versão.',
    desktopOnly:
      'A sincronização nativa está disponível apenas no aplicativo desktop do Nebula.',
    loading: 'Carregando configuração…',
    configTitle: 'Conexão com o servidor',
    serverUrlLabel: 'URL do servidor',
    serverUrlPlaceholder: 'http://192.168.0.10:3000 ou https://nebula.exemplo.ts.net',
    serverUrlHint:
      'Use o endereço da LAN, um host .home ou o endereço Tailscale/HTTPS do servidor Docker.',
    tokenLabel: 'Token de sync',
    tokenPlaceholder: 'nbs_… ou NEBULA_SYNC_TOKEN',
    tokenHint:
      'Crie um token em Configurações → Tokens de sync ou use o token estático do servidor. Ele fica somente neste dispositivo, fora dos arquivos do workspace, e nunca é enviado a logs nem exibido em erros.',
    showToken: 'Mostrar token',
    hideToken: 'Ocultar token',
    save: 'Salvar configuração',
    saved: 'Configuração salva neste dispositivo.',
    unsaved: 'Há alterações não salvas.',
    saveError: 'Não foi possível salvar a configuração neste dispositivo.',
    incomplete: 'Preencha a URL e o token, ou deixe ambos vazios para desativar o sync.',
    disabled: 'Configure a URL e o token para habilitar as ações manuais.',
    saveFirst: 'Salve a configuração antes de testar ou sincronizar.',
    actionsTitle: 'Ações manuais',
    actionsHint: 'Nenhuma sincronização acontece automaticamente.',
    test: 'Testar conexão',
    testing: 'Testando conexão…',
    preview: 'Prévia (dry-run)',
    previewing: 'Calculando prévia…',
    run: 'Sincronizar agora',
    running: 'Sincronizando…',
    connectionTitle: 'Conexão validada',
    connectionSummary: (version: number, files: string, tombstones: string, latency: string) =>
      `Manifesto v${version} · ${files} arquivos · ${tombstones} tombstones · ${latency} ms`,
    previewTitle: 'Prévia do sync',
    previewHint: 'Nenhum arquivo foi alterado por esta prévia.',
    previewConflictsTitle: 'Conflitos potenciais',
    runTitle: 'Resultado da sincronização',
    runConflictsTitle: 'Conflitos para revisar',
    conflictsHint:
      'As duas versões foram preservadas. Revise e ajuste manualmente; nada será apagado automaticamente.',
    errorsTitle: 'Erros parciais',
    errorsHint: 'Os caminhos com erro não tiveram a base atualizada e serão reavaliados na próxima tentativa.',
    uploaded: 'Enviados',
    downloaded: 'Baixados',
    deletedLocal: 'Excluídos localmente',
    deletedRemote: 'Excluídos no servidor',
    skipped: 'Sem alterações',
    duration: 'Duração',
    durationValue: (milliseconds: string) => `${milliseconds} ms`,
    conflictPair: (original: string, copy: string) => `${original} → ${copy}`,
    errorUnauthorized:
      'Token de sync ausente ou inválido. Confira o token configurado ou crie um novo em Configurações → Tokens de sync.',
    errorUnavailable:
      'O sync nativo está desativado ou indisponível no servidor. Crie um token em Configurações → Tokens de sync ou defina NEBULA_SYNC_TOKEN no servidor.',
    errorLocked:
      'Já existe uma sincronização em andamento neste workspace. Aguarde e tente novamente.',
    errorState:
      'O estado local de sync está inválido ou corrompido e não foi sobrescrito. Faça backup da pasta .nebula do workspace antes de corrigi-lo.',
    errorNetwork:
      'Não foi possível alcançar o servidor de sync. Verifique a URL, a rede local, o sufixo .home ou o acesso Tailscale/HTTPS.',
    errorConfig: 'A configuração do sync é inválida. Confira a URL HTTP(S) e o token.',
    errorGeneric: 'Não foi possível concluir a operação de sincronização.'
  },
  auth: {
    checking: 'Verificando acesso…',
    eyebrow: 'Acesso administrativo',
    setupTitle: 'Criar conta administrativa',
    setupText:
      'Este servidor ainda não tem uma conta administrativa. Crie a primeira conta para acessar o workspace e gerenciar os tokens de sincronização.',
    loginTitle: 'Entrar no Nebula',
    loginText: 'Entre com a conta administrativa deste servidor para abrir o workspace.',
    tokenTitle: 'Acesso gerenciado por NEBULA_AUTH_TOKEN',
    tokenManaged:
      'NEBULA_AUTH_TOKEN está controlando o acesso a este servidor. O navegador não cria uma sessão local enquanto esse override estiver ativo.',
    tokenSetupHint:
      'Para criar a primeira conta administrativa, envie o token como Authorization: Bearer para POST /api/auth/setup ou remova NEBULA_AUTH_TOKEN do ambiente e reinicie o servidor.',
    unavailableTitle: 'Autenticação indisponível',
    unavailableText: 'Não foi possível consultar o estado de acesso do servidor.',
    credentialsInvalidFile:
      'O arquivo admin.json está inválido ou ilegível. Use NEBULA_AUTH_TOKEN como Bearer para recuperar o acesso ou restaure o arquivo.',
    username: 'Usuário',
    password: 'Senha',
    confirmPassword: 'Confirmar senha',
    showPassword: 'Mostrar senha',
    hidePassword: 'Ocultar senha',
    passwordHint: 'Use pelo menos 8 caracteres.',
    passwordMismatch: 'As senhas informadas não coincidem.',
    setupAction: 'Criar conta administrativa',
    creating: 'Criando conta…',
    loginAction: 'Entrar',
    signingIn: 'Entrando…',
    invalidCredentials: 'Usuário ou senha inválidos.',
    rateLimited: 'Muitas tentativas. Aguarde alguns minutos antes de tentar novamente.',
    setupProtected:
      'A criação da conta está protegida por NEBULA_AUTH_TOKEN. Envie o token como Bearer ou remova o override do servidor.',
    alreadyConfigured: 'A conta administrativa já foi configurada. Entre com suas credenciais.',
    setupNotComplete: 'Ainda não existe conta administrativa. Recarregue a página para continuar a configuração.',
    serviceUnavailable: 'O serviço de autenticação está indisponível no momento.',
    invalidInput: 'Revise o usuário e a senha informados.',
    genericError: 'Não foi possível concluir a autenticação.'
  },
  settings: {
    title: 'Configurações',
    open: 'Abrir configurações',
    signOut: 'Sair',
    signingOut: 'Saindo…',
    signOutError: 'Não foi possível salvar as alterações pendentes. Nada foi desconectado.',
    navLabel: 'Seções das configurações',
    syncTokens: {
      nav: 'Tokens de sync',
      title: 'Tokens de sync',
      intro:
        'Crie tokens manuais para conectar o aplicativo desktop a este servidor. Copie o valor uma única vez e cole-o no diálogo de sincronização.',
      staticToken:
        'O token definido em NEBULA_SYNC_TOKEN também está ativo. Ele é gerenciado apenas pelo ambiente do servidor e não pode ser revogado aqui.',
      loading: 'Carregando tokens…',
      loadError: 'Não foi possível carregar os tokens de sync.',
      adminUnavailable:
        'Ação administrativa não permitida. Verifique se a sessão é de administrador e se a origem do acesso corresponde ao servidor.',
      adminRequired: 'Sua sessão expirou. Entre novamente para gerenciar tokens.',
      rateLimited: 'Muitas tentativas. Aguarde alguns minutos antes de tentar novamente.',
      serviceUnavailable: 'O armazenamento de tokens está indisponível no servidor.',
      createTitle: 'Criar token',
      label: 'Rótulo',
      labelPlaceholder: 'Ex.: Notebook pessoal',
      labelHint: 'Use um nome para identificar o dispositivo que receberá o token.',
      create: 'Criar token',
      creating: 'Criando…',
      createError: 'Não foi possível criar o token.',
      revealTitle: 'Copie o token agora',
      revealText:
        'Este valor será exibido apenas uma vez. Guarde-o em local seguro e cole-o no diálogo de sincronização do aplicativo desktop.',
      copy: 'Copiar token',
      copied: 'Token copiado.',
      copyError: 'Não foi possível copiar automaticamente. Selecione o valor e copie manualmente.',
      dismissReveal: 'Já guardei o token',
      listTitle: 'Tokens criados',
      listHint: 'Por segurança, apenas o prefixo de cada token é exibido.',
      empty: 'Nenhum token criado por aqui ainda.',
      created: 'Criado em',
      lastUsed: 'Último uso',
      never: 'Nunca usado',
      expires: 'Expira em',
      expired: 'Expirado',
      noExpiry: 'Sem expiração',
      revoke: 'Revogar',
      revoking: 'Revogando…',
      revokeConfirmTitle: 'Revogar token de sync?',
      revokeConfirmMessage: (label: string) =>
        `O token “${label}” deixará de funcionar imediatamente. O dispositivo que o utiliza precisará de um novo token.`,
      revokeConfirmAction: 'Revogar token',
      revokeError: 'Não foi possível revogar o token.'
    }
  },
  language: {
    label: 'Idioma',
    description: 'Escolha o idioma da interface do Nebula.',
    options: {
      ptBR: 'Português (Brasil)',
      en: 'Inglês'
    },
    saved: 'Idioma atualizado.',
    saveError: 'Não foi possível salvar o idioma. O idioma anterior foi restaurado.'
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
    saveSaving: 'Saving…',
    saveSaved: 'Saved',
    saveNotSaved: 'Not saved',
    saveIdle: 'No changes',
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
    degreeInFullMap: (degree: number) => `${degree} in the full Star Map`,
    openError: 'Could not open the selected file. Try again.',
    emptyTitle: 'There are no nodes in this project yet',
    filteredEmptyTitle: 'No nodes match the filters',
    clearFilters: 'Clear filters',
    focusFileTitle: 'Focus the currently open file',
    focusFile: 'Focus open file',
    zoomControlsAria: 'Zoom controls',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    fitAllAria: 'Fit all visible nodes',
    fitAllTitle: 'Fit (0)',
    fit: 'Fit',
    filterKindsAria: 'Node types',
    kinds: {
      note: 'Note',
      kanban: 'Kanban',
      board: 'Board'
    },
    kindFilters: {
      note: 'Notes',
      kanban: 'Kanbans',
      board: 'Boards'
    },
    tag: 'Tag',
    allTags: 'All',
    countVisible: (visible: string, total: string) => `${visible} of ${total} nodes`,
    hideIsolatedCount: (count: string) => `Hide isolated nodes (${count})`,
    degreeInFullMapCount: (degree: string) => `${degree} in the full Star Map`,
    describeCounts: (nodes: string, edges: string) =>
      `Star Map with ${nodes} nodes and ${edges} edges. Drag to move, use the wheel to zoom.`,
    focusHint: (title: string) => `Focused node: ${title}. Press Enter to open.`,
    nodeCardAria: 'Focused node',
    clearFocus: 'Clear focus',
    nodeTagsAria: 'Node tags',
    neighbors: (count: number, formatted: string) =>
      count === 1 ? `${formatted} visible neighbor` : `${formatted} visible neighbors`,
    openFile: 'Open file'
  },
  probe: {
    title: 'Probe',
    ariaLabel: 'Contextual Probe'
  },
  search: {
    title: 'Quick search',
    placeholder: 'Search notes, content, tags and Cards…',
    inputAria: 'Search the workspace',
    loading: 'Indexing the workspace…',
    loadError: 'Could not load the search index.',
    openError: 'Could not open the selected result.',
    hint: 'Type to search across all workspace sectors.',
    emptyTitle: (query: string) => `No results for “${query}”`,
    emptyText: 'Try another title, path, tag or content excerpt.',
    resultsAria: 'Search results',
    kindNote: 'Note',
    kindCard: 'Card',
    tagsAria: 'Result tags',
    footer: '↑ ↓ navigate · Enter open · Esc close',
    count: (count: number, formatted: string) =>
      count === 1 ? `${formatted} result` : `${formatted} results`
  },
  backup: {
    title: 'Workspace backup',
    exportTitle: 'Export backup',
    exportText:
      'Creates a ZIP with the workspace .md and .json files. Caches, temporary files and attachments are excluded.',
    exportButton: 'Export backup',
    exporting: 'Exporting…',
    exportDone: (name: string) => `Backup exported: ${name}.`,
    exportCanceled: 'Export canceled.',
    exportError: 'Could not export the backup.',
    importTitle: 'Import backup',
    importText: 'Select a .zip generated by Nebula and choose how to apply it.',
    chooseFile: 'Choose .zip file',
    fileInputAria: 'Select .zip backup file',
    noFile: 'No file selected.',
    fileTooLarge: 'The file exceeds the 128 MiB limit.',
    modeLabel: 'Import mode',
    modeMerge: 'Merge',
    modeMergeHint: 'Preserves local files that are not present in the backup.',
    modeReplace: 'Replace',
    modeReplaceHint:
      'Removes current .md and .json files missing from the backup. Attachments are preserved.',
    importButton: 'Import backup',
    importing: 'Importing…',
    replaceConfirmTitle: 'Replace the workspace?',
    replaceConfirmMessage: (name: string) =>
      `Current .md and .json files that are not in “${name}” will be removed. Attachments are kept. This action cannot be undone.`,
    replaceConfirmAction: 'Replace workspace',
    importError: 'Could not import the backup.',
    importDone: (added: string, updated: string, removed: string) =>
      `Backup imported: ${added} added, ${updated} updated and ${removed} removed.`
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
    globalTheme: 'Global theme',
    dangerZone: 'Danger zone',
    deleteDescription:
      'Deleting this sector permanently removes its notes, Kanbans, Boards, attachments, and calendar from disk.',
    deleteButton: 'Delete sector…',
    deleteLastHint: 'The last sector cannot be deleted. Create another sector first.',
    deleteConfirmTitle: 'Delete sector?',
    deleteConfirmMessage: (name: string) =>
      `All files in “${name}” will be permanently deleted from disk. This action cannot be undone.`,
    deleteConfirmNext: (name: string) =>
      `After deletion, Nebula will open the “${name}” sector.`,
    deleteConfirmAction: 'Delete sector and files',
    deleting: 'Deleting…',
    deleteErrors: {
      last: 'The last sector cannot be deleted. Create another sector first.',
      busy: 'Wait for the current operation to finish before deleting the sector.',
      save: 'Could not save pending changes. The sector was not deleted.',
      missing: 'The sector no longer exists in the workspace.',
      failed: 'Could not complete deletion. Check permissions and try again.'
    }
  },
  topBar: {
    calendar: 'Calendar',
    firstAccess: 'First access',
    home: 'Home',
    collapseLeft: 'Collapse left sidebar',
    expandLeft: 'Expand left sidebar',
    collapseRight: 'Collapse right sidebar',
    expandRight: 'Expand right sidebar',
    searchTitle: 'Quick search (Ctrl+K)',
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
    deleteDialogTitle: 'Delete file',
    createInputLabel: (kindLabel: string) => `Name for the new file: ${kindLabel}`,
    renameInputLabel: (name: string) => `New name for ${name}`,
    nameEmpty: 'The name cannot be empty.',
    nameInvalid: 'Use a name without separators or invalid characters.',
    nameDuplicate: (fileName: string) =>
      `A file named “${fileName}” already exists in this folder.`
  },
  calendar: {
    projectAria: 'Project calendar',
    eyebrow: 'Calendar',
    saveSaving: 'Saving…',
    saveSaved: 'Saved',
    saveNotSaved: 'Not saved',
    saveIdle: 'No changes',
    previousPeriod: 'Previous period',
    nextPeriod: 'Next period',
    today: 'Today',
    month: 'Monthly',
    week: 'Weekly',
    viewModeAria: 'View mode',
    kanbanRequired: 'Create a Kanban first to add Cards.',
    openItemError: 'Could not open the selected item.',
    focusWithoutLink: 'Focus session without a linked item.',
    focusWithoutLinkDetail: (detail: string) =>
      `Focus session without a linked item · ${detail}`,
    monthAria: 'Monthly calendar',
    weekAria: 'Weekly calendar',
    selectDay: (date: string) => `Select ${date}`,
    todayShort: 'today',
    moreItems: (count: string) => `+${count} more`,
    noItems: 'No items',
    selectedDay: 'Selected day',
    noItemsTitle: 'No items',
    itemsCount: (count: number, formatted: string) =>
      count === 1 ? `${formatted} item` : `${formatted} items`,
    dayItemsAria: (date: string) => `Items on ${date}`,
    openDailyNote: 'Open daily note',
    newDailyNote: 'New daily note',
    newCard: 'New Card',
    newEvent: 'New event',
    createCardWithDateTitle: 'Create Card for this day',
    createKanbanPromptTitle: 'Create a Kanban first to add Cards',
    kanbanHint: 'Create a Kanban in the sidebar to add Cards with dates.',
    emptyDay: 'No notes, Cards, events, or focus sessions recorded for this day.',
    kinds: {
      note: 'Daily note',
      card: 'Kanban Card',
      event: 'Event',
      pomodoro: 'Pomodoro'
    },
    focusSession: 'Focus session',
    focusDuration: (minutes: string) => `${minutes} min of focus`,
    eventDialog: {
      newTitle: 'New event',
      editTitle: 'Edit event',
      titleRequired: 'Enter a title for the event.',
      deleteTitle: 'Delete event',
      deleteMessage: (title: string) =>
        `Delete “${title}”? This removes the event from calendar.json.`,
      titleLabel: 'Title',
      titlePlaceholder: 'e.g. Team meeting',
      dateLabel: 'Date',
      timeLabel: 'Time (optional)',
      notesLabel: 'Notes (optional)',
      notesPlaceholder: 'Event details…',
      createSubmit: 'Create event',
      saveSubmit: 'Save changes'
    },
    cardDialog: {
      title: 'New Card with date',
      titleRequired: 'Enter a title for the Card.',
      selectRequired: 'Choose a Kanban and a column.',
      emptyKanban:
        'There is no valid Kanban with columns in this project yet. Create a Kanban in the sidebar and try again.',
      dueDateLabel: 'Due date',
      titleLabel: 'Title',
      titlePlaceholder: 'Card title',
      kanbanLabel: 'Kanban',
      columnLabel: 'Column',
      createSubmit: 'Create Card'
    },
    returnButton: {
      label: 'Calendar',
      aria: (date: string) => `Back to calendar · ${date}`
    }
  },
  notes: {
    livePreviewHint: 'Markdown Live Preview · direct editing',
    autoSaveHint: 'Markdown · autosave after a pause',
    wikilinkHint: 'Ctrl/Cmd+Click opens wikilinks on the active line',
    editorAreaAria: 'Editor area',
    contentAria: (title: string) =>
      title.length > 0 ? `Note content: ${title}` : 'Note content',
    autocompleteAria: 'Wikilink and tag suggestions',
    autocompleteTag: 'Tag',
    menuAria: 'Selection actions',
    bold: 'Bold',
    italic: 'Italic',
    heading: 'Heading',
    headingDescription: 'Apply or remove a heading on selected lines',
    h1Title: 'Heading 1 (#)',
    h2Title: 'Heading 2 (##)',
    h3Title: 'Heading 3 (###)',
    wikilinkLabel: '[[Link]]',
    wikilinkUnavailable: 'Select text on a single line.',
    externalLinkLabel: 'External link',
    externalLinkUnavailable: 'Select text on a single line.',
    openExternalFailed: 'Could not open the external link.',
    tagLabel: '#tag',
    tagUnavailable: 'The selection does not form a valid tag.',
    extract: 'Extract to new note',
    sendToKanban: 'Send to Kanban',
    selectionEmpty: 'The selection is empty.',
    busy: 'Wait for the current operation.',
    kanbanTarget: (kanbanTitle: string, columnTitle: string) =>
      `Add to “${kanbanTitle}” · ${columnTitle}`,
    checkboxComplete: 'Complete task',
    checkboxReopen: 'Reopen task',
    openWikilinkTitle: (target: string) => `Open ${target}`,
    kinds: {
      note: 'Note',
      kanban: 'Kanban',
      board: 'Board'
    }
  },
  kanban: {
    label: 'Kanban',
    unavailable: 'Kanban unavailable',
    invalidFile: 'The file .kanban.json does not contain a valid structure.',
    contentUnavailable: 'Kanban content is unavailable.',
    contentUnavailableSession: 'Kanban content is unavailable in this session.',
    updateUnsafe: 'Could not update the Kanban safely.',
    updateFailed: 'Could not update the Kanban.',
    newColumn: 'New column',
    linkedNoteMissing: (path: string) => `Linked note not found: ${path}`,
    openLinkedFailed: 'Could not open the linked note.',
    pomodoroBusy:
      'A Pomodoro is already running. Finish or reset the current cycle before focusing another Card.',
    footerHint:
      'Drag by the handle icon · column menu and Card selector as an alternative',
    autoSaveHint: 'Autosave after a pause',
    deleteColumnTitle: 'Delete column',
    deleteColumnMessage: (title: string, count: number, formattedCount: string) =>
      `Delete the column “${title}” and ${formattedCount} ${count === 1 ? 'Card' : 'Cards'} in it? This action cannot be undone.`,
    deleteColumnConfirm: 'Delete column and Cards',
    column: {
      aria: (title: string) => `Column ${title}`,
      dragAria: (title: string) => `Drag column ${title}`,
      dragTitle: 'Drag column',
      nameAria: 'Column name',
      renameHint: 'Double-click to rename',
      optionsAria: (title: string) => `Column options for ${title}`,
      optionsTitle: 'Column options',
      rename: 'Rename column',
      moveLeft: 'Move left',
      moveRight: 'Move right',
      delete: (count: number, formattedCount: string) =>
        count > 0
          ? `Delete column (${formattedCount} ${count === 1 ? 'Card' : 'Cards'})`
          : 'Delete column',
      countTitle: (count: number, formattedCount: string) =>
        `${formattedCount} ${count === 1 ? 'Card' : 'Cards'}`,
      empty: 'No Cards',
      cardTitlePlaceholder: 'Card title',
      newCardAria: (columnTitle: string) => `New Card in ${columnTitle}`,
      composerHint: 'Enter adds · Esc closes',
      add: 'Add',
      addCard: 'Add Card'
    },
    card: {
      editAria: (title: string) => `Edit Card ${title}`,
      dragAria: (title: string) => `Drag Card ${title}`,
      dragTitle: 'Drag Card',
      openTitle: (path: string) => `Open ${path}`,
      moreTags: (count: string) => `+${count}`
    },
    editor: {
      title: 'Edit Card',
      titleLabel: 'Title',
      titlePlaceholder: 'Card title',
      descriptionLabel: 'Description · Markdown, [[wikilinks]], and #tags',
      descriptionPlaceholder: 'Describe the Card…',
      previewAria: 'Description preview',
      preview: 'Preview',
      checklist: 'Checklist',
      completeItemAria: (text: string) => `Complete ${text}`,
      removeItemAria: (text: string) => `Remove item ${text}`,
      removeItemTitle: 'Remove item',
      addItemPlaceholder: 'Add item and press Enter',
      newItemAria: 'New checklist item',
      add: 'Add',
      tagsLabel: 'Card tags',
      removeTagAria: (tag: string) => `Remove tag ${tag}`,
      removeTagTitle: 'Remove tag',
      addTagPlaceholder: '#tag (Enter or comma to add)',
      addTagAria: 'Add tag',
      invalidTag: 'Invalid tag. Use letters, numbers, -, _ or / without spaces.',
      tagsHint: '#tags written in the title/description are also indexed automatically.',
      colorLabel: 'Card color',
      colorNone: 'No color',
      colorNames: {
        red: 'Red',
        orange: 'Orange',
        yellow: 'Yellow',
        green: 'Green',
        teal: 'Teal',
        blue: 'Blue',
        purple: 'Purple',
        pink: 'Pink',
        slate: 'Slate',
        cyan: 'Cyan',
        mint: 'Mint',
        amber: 'Amber',
        lavender: 'Lavender'
      },
      dueDateLabel: 'Date / due date',
      columnLabel: 'Column',
      noColumn: 'No column',
      linkedNoteLabel: 'Linked note',
      noLinkedNote: 'No linked note',
      linkedMissing: (path: string) => `${path} (not found)`,
      chooseNoteTitle: 'Select a note',
      open: 'Open',
      confirmDeleteQuestion: 'Delete this Card?',
      confirmDelete: 'Confirm deletion',
      deleteCard: 'Delete Card',
      focusTitle: 'Link this Card and start a focus cycle',
      focus: 'Focus (Pomodoro)',
      close: 'Close'
    },
    richText: {
      empty: 'No description.'
    }
  },
  canvas: {
    label: 'Canvas',
    unavailable: 'Canvas unavailable',
    invalidFile: 'The file .board.json does not contain a valid structure.',
    contentUnavailable: 'Canvas content is unavailable.',
    contentUnavailableSession: 'Canvas content is unavailable in this session.',
    updateUnsafe: 'Could not update the Canvas safely.',
    updateFailed: 'Could not update the Canvas.',
    imageAdded: 'Image added to the Canvas.',
    openWikilinkError: 'Could not open the wikilink note.',
    ambiguousWikilink: (target: string) =>
      `Ambiguous wikilink: [[${target}]]. Use a more specific path.`,
    missingWikilink: (target: string) => `Note not found for [[${target}]].`,
    linkedNoteMissing: (path: string) => `Linked note not found: ${path}`,
    openLinkedError: 'Could not open the linked note.',
    text: 'Text',
    linkedNotePlaceholder: 'Linked note…',
    image: 'Image',
    sending: 'Sending…',
    addLinkedNoteAria: 'Add linked note',
    chooseImageAria: 'Choose image to attach',
    zoomOut: 'Zoom out',
    zoomResetTitle: 'Zoom 100%',
    zoomIn: 'Zoom in',
    fitTitle: 'Fit Board to visible area',
    fit: 'Fit',
    interactiveAreaAria: 'Interactive Canvas area',
    edgesAria: 'Connections between blocks',
    edgeAria: (from: string, to: string) => `Connection from ${from} to ${to}`,
    footerMoveHint:
      'Drag the background to pan · Space or middle button also pans · Double-click edits text',
    footerZoomHint: 'Ctrl + wheel zooms · autosave after a pause',
    block: {
      typeText: 'Text',
      typeNote: 'Note',
      typeImage: 'Image',
      emptyContent: 'empty',
      noReference: 'no reference',
      linkedNote: 'Linked note',
      openWikilinkTitle: (path: string) => `Open ${path}`,
      ambiguousWikilinkTitle: (target: string) =>
        `Ambiguous wikilink: [[${target}]]`,
      missingWikilinkTitle: (target: string) =>
        `Note not found: [[${target}]]`,
      editorAria: 'Text block content',
      doubleClickEdit: 'Double-click to write…',
      openNote: 'Open note',
      noteNotFound: 'Note not found',
      connectTitle: 'Drag to connect to another block',
      connectAria: 'Create connection from this block',
      resizeTitle: 'Resize block',
      resizeAria: 'Resize block'
    },
    imageView: {
      alt: 'Canvas image',
      loading: 'Loading image…',
      missing: 'Image missing'
    },
    loader: {
      loadError: 'Could not load the Canvas module.',
      loading: 'Loading the Canvas…'
    },
    properties: {
      panelAria: 'Canvas properties',
      typeText: 'Text block',
      typeNote: 'Linked note',
      typeImage: 'Image block',
      textHint:
        'Double-click the block to edit its text. Accepts [[wikilinks]] and #tags.',
      editText: 'Edit text',
      linkedNote: 'Linked note',
      missingRef: (ref: string) => `${ref} (missing)`,
      selectNote: 'Select a note…',
      openNote: 'Open note',
      imageHintBefore: 'The image is loaded from',
      imageHintAfter: 'through the storage adapter.',
      tagsLabel: 'Block tags',
      removeTagAria: (tag: string) => `Remove tag ${tag}`,
      removeTagTitle: (tag: string) => `Remove #${tag}`,
      addTagPlaceholder: 'Add tag and press Enter',
      addTagAria: 'Add tag',
      deleteBlock: 'Delete block',
      edge: 'Connection',
      label: 'Label',
      labelPlaceholder: 'e.g. details',
      deleteEdge: 'Delete connection',
      emptyTitle: 'No item selected',
      emptyHint:
        'Click a block or connection to view its properties. Drag from the selected block circle to create an arrow.'
    }
  },
  tagList: {
    emptyBefore: 'Tags written as',
    emptyAfter: 'in notes, Cards, and blocks appear here.',
    groupAria: 'Project tags',
    filterTitle: (tag: string) => `Filter files by #${tag}`
  },
  inspector: {
    summaryAria: 'Selected file',
    kinds: {
      note: 'Note',
      kanban: 'Kanban',
      board: 'Board'
    },
    notFound: 'not found',
    ambiguous: (formatted: string) => `ambiguous (${formatted})`,
    openTitle: (path: string) => `Open ${path}`,
    linkOutside: 'This link does not point to a file in the project',
    outgoing: 'Outgoing links',
    outgoingEmpty: 'No wikilinks in this file.',
    backlinks: 'Backlinks',
    backlinksEmpty: 'No other file links here.',
    fileTags: 'File tags',
    fileTagsEmpty: 'This file has no tags yet.'
  },
  pomodoro: {
    label: 'Pomodoro',
    modes: {
      focus: 'Focus',
      shortBreak: 'Short break',
      longBreak: 'Long break'
    },
    shortModes: {
      focus: 'Focus',
      shortBreak: 'Short',
      longBreak: 'Long'
    },
    pause: 'Pause Pomodoro',
    resume: 'Resume Pomodoro',
    start: 'Start Pomodoro',
    configureAria: 'Configure Pomodoro durations',
    configureTitle: 'Configure durations',
    resetAria: 'Reset current cycle',
    collapseAria: 'Collapse Pomodoro',
    collapseTitle: 'Collapse Pomodoro widget',
    expandAria: 'Expand Pomodoro',
    expandTitle: 'Expand Pomodoro widget',
    compactAria: (mode: string, time: string) =>
      `Pomodoro ${mode}: ${time}. Expand widget.`,
    pillExpandAria: (mode: string, time: string) =>
      `Pomodoro ${mode}: ${time}. Expand widget in sidebar.`,
    cycleAria: 'Pomodoro cycle',
    modeButtonAria: (label: string) => `${label} — select and restart timer`,
    noTask: 'No linked task',
    unlinkAria: 'Unlink Pomodoro task',
    unlinkTitle: 'Unlink task',
    focusMinutes: 'Focus (min)',
    shortBreakMinutes: 'Short break (min)',
    longBreakMinutes: 'Long break (min)',
    longBreakEvery: 'Long break every (focuses)',
    hint:
      'A cycle in progress keeps the current time; new durations apply to the next cycle.',
    invalidNumbers:
      'Use whole numbers: focus 1–180, breaks 1–120, and a long break every 1–12 focuses.',
    applyError: 'Could not apply these durations.',
    apply: 'Apply',
    pillTask: (label: string) => `Task: ${label}`,
    pillOpenAria: (mode: string, time: string, task: string) =>
      `Pomodoro ${mode}: ${time}. ${task}. Open in sidebar.`,
    pillGroupAria: (mode: string, time: string) => `Pomodoro: ${mode}, ${time}`,
    pillOpenTitle: 'Open Pomodoro in sidebar'
  },
  themes: {
    dark: 'Void',
    light: 'Zenith',
    blue: 'Abyss',
    green: 'Emerald',
    red: 'Mars',
    yellow: 'Supernova'
  },
  nativeSync: {
    topbarTitle: 'Sync (Docker)',
    title: 'Native sync (Docker)',
    intro:
      'Manually sync this workspace with a remote Nebula server. Automatic background sync is not part of this version.',
    desktopOnly: 'Native sync is available only in the Nebula desktop app.',
    loading: 'Loading configuration…',
    configTitle: 'Server connection',
    serverUrlLabel: 'Server URL',
    serverUrlPlaceholder: 'http://192.168.0.10:3000 or https://nebula.example.ts.net',
    serverUrlHint:
      'Use the LAN address, a .home host or the Docker server Tailscale/HTTPS address.',
    tokenLabel: 'Sync token',
    tokenPlaceholder: 'nbs_… or NEBULA_SYNC_TOKEN',
    tokenHint:
      'Create a token in Settings → Sync Tokens or use the server static token. It stays only on this device, outside workspace files, and is never written to logs or shown in errors.',
    showToken: 'Show token',
    hideToken: 'Hide token',
    save: 'Save configuration',
    saved: 'Configuration saved on this device.',
    unsaved: 'There are unsaved changes.',
    saveError: 'Could not save the configuration on this device.',
    incomplete: 'Enter both the URL and token, or leave both empty to disable sync.',
    disabled: 'Configure the URL and token to enable the manual actions.',
    saveFirst: 'Save the configuration before testing or syncing.',
    actionsTitle: 'Manual actions',
    actionsHint: 'No synchronization happens automatically.',
    test: 'Test connection',
    testing: 'Testing connection…',
    preview: 'Preview (dry-run)',
    previewing: 'Calculating preview…',
    run: 'Sync now',
    running: 'Syncing…',
    connectionTitle: 'Connection verified',
    connectionSummary: (version: number, files: string, tombstones: string, latency: string) =>
      `Manifest v${version} · ${files} files · ${tombstones} tombstones · ${latency} ms`,
    previewTitle: 'Sync preview',
    previewHint: 'No files were changed by this preview.',
    previewConflictsTitle: 'Potential conflicts',
    runTitle: 'Sync result',
    runConflictsTitle: 'Conflicts to review',
    conflictsHint:
      'Both versions were preserved. Review and adjust them manually; nothing is deleted automatically.',
    errorsTitle: 'Partial errors',
    errorsHint: 'Paths with errors kept their previous base and will be evaluated again on the next attempt.',
    uploaded: 'Uploaded',
    downloaded: 'Downloaded',
    deletedLocal: 'Deleted locally',
    deletedRemote: 'Deleted on server',
    skipped: 'Unchanged',
    duration: 'Duration',
    durationValue: (milliseconds: string) => `${milliseconds} ms`,
    conflictPair: (original: string, copy: string) => `${original} → ${copy}`,
    errorUnauthorized:
      'Sync token missing or invalid. Check the configured token or create a new one in Settings → Sync Tokens.',
    errorUnavailable:
      'Native sync is disabled or unavailable on the server. Create a token in Settings → Sync Tokens or set NEBULA_SYNC_TOKEN on the server.',
    errorLocked: 'A sync is already running for this workspace. Wait and try again.',
    errorState:
      'The local sync state is invalid or corrupted and was not overwritten. Back up the workspace .nebula folder before fixing it.',
    errorNetwork:
      'Could not reach the sync server. Check the URL, local network, .home suffix or Tailscale/HTTPS access.',
    errorConfig: 'The sync configuration is invalid. Check the HTTP(S) URL and token.',
    errorGeneric: 'Could not complete the sync operation.'
  },
  auth: {
    checking: 'Checking access…',
    eyebrow: 'Administrator access',
    setupTitle: 'Create Admin Account',
    setupText:
      'This server does not have an administrator account yet. Create the first account to access the workspace and manage sync tokens.',
    loginTitle: 'Sign in to Nebula',
    loginText: 'Sign in with this server’s administrator account to open the workspace.',
    tokenTitle: 'Access managed by NEBULA_AUTH_TOKEN',
    tokenManaged:
      'NEBULA_AUTH_TOKEN is controlling access to this server. The browser does not create a local session while this override is active.',
    tokenSetupHint:
      'To create the first administrator account, send the token as Authorization: Bearer to POST /api/auth/setup, or remove NEBULA_AUTH_TOKEN from the environment and restart the server.',
    unavailableTitle: 'Authentication unavailable',
    unavailableText: 'Could not check the server access state.',
    credentialsInvalidFile:
      'The admin.json file is invalid or unreadable. Use NEBULA_AUTH_TOKEN as a Bearer token to recover access or restore the file.',
    username: 'Username',
    password: 'Password',
    confirmPassword: 'Confirm password',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    passwordHint: 'Use at least 8 characters.',
    passwordMismatch: 'The passwords do not match.',
    setupAction: 'Create Admin Account',
    creating: 'Creating account…',
    loginAction: 'Sign in',
    signingIn: 'Signing in…',
    invalidCredentials: 'Invalid username or password.',
    rateLimited: 'Too many attempts. Wait a few minutes before trying again.',
    setupProtected:
      'Account creation is protected by NEBULA_AUTH_TOKEN. Send the token as Bearer or remove the server override.',
    alreadyConfigured: 'The administrator account is already configured. Sign in with your credentials.',
    setupNotComplete: 'There is no administrator account yet. Reload the page to continue setup.',
    serviceUnavailable: 'The authentication service is unavailable right now.',
    invalidInput: 'Review the username and password you entered.',
    genericError: 'Could not complete authentication.'
  },
  settings: {
    title: 'Settings',
    open: 'Open settings',
    signOut: 'Sign out',
    signingOut: 'Signing out…',
    signOutError: 'Could not save pending changes. Nothing was signed out.',
    navLabel: 'Settings sections',
    syncTokens: {
      nav: 'Sync Tokens',
      title: 'Sync Tokens',
      intro:
        'Create manual tokens to connect the desktop app to this server. Copy the value once and paste it into the sync dialog.',
      staticToken:
        'The token set in NEBULA_SYNC_TOKEN is also active. It is managed only by the server environment and cannot be revoked here.',
      loading: 'Loading tokens…',
      loadError: 'Could not load sync tokens.',
      adminUnavailable:
        'Administrator action not allowed. Check that your session is an admin session and that the request origin matches the server.',
      adminRequired: 'Your session has expired. Sign in again to manage tokens.',
      rateLimited: 'Too many attempts. Wait a few minutes before trying again.',
      serviceUnavailable: 'Token storage is unavailable on the server.',
      createTitle: 'Create token',
      label: 'Label',
      labelPlaceholder: 'E.g. Personal laptop',
      labelHint: 'Use a name to identify the device that will receive the token.',
      create: 'Create token',
      creating: 'Creating…',
      createError: 'Could not create the token.',
      revealTitle: 'Copy the token now',
      revealText:
        'This value is shown only once. Store it safely and paste it into the desktop app sync dialog.',
      copy: 'Copy token',
      copied: 'Token copied.',
      copyError: 'Could not copy automatically. Select the value and copy it manually.',
      dismissReveal: 'I have saved the token',
      listTitle: 'Created tokens',
      listHint: 'For security, only each token prefix is shown.',
      empty: 'No tokens have been created here yet.',
      created: 'Created',
      lastUsed: 'Last used',
      never: 'Never used',
      expires: 'Expires',
      expired: 'Expired',
      noExpiry: 'No expiry',
      revoke: 'Revoke',
      revoking: 'Revoking…',
      revokeConfirmTitle: 'Revoke sync token?',
      revokeConfirmMessage: (label: string) =>
        `The token “${label}” will stop working immediately. The device using it will need a new token.`,
      revokeConfirmAction: 'Revoke token',
      revokeError: 'Could not revoke the token.'
    }
  },
  language: {
    label: 'Language',
    description: 'Choose the Nebula interface language.',
    options: {
      ptBR: 'Português (Brasil)',
      en: 'English'
    },
    saved: 'Language updated.',
    saveError: 'Could not save the language. The previous language was restored.'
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
