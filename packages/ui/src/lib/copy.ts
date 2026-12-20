/**
 * Microcopy PT base desta leva, organizada por chaves semânticas.
 * A resolução de idiomas, fallback e interpolação genérica ficam para a etapa de i18n.
 */
export const copy = {
  starMap: {
    title: 'Mapa estelar',
    open: 'Abrir mapa estelar',
    ariaLabel: 'Mapa estelar do projeto',
    loading: 'A carregar o mapa estelar…',
    loadError: 'Não foi possível carregar o módulo Mapa estelar.',
    buildHint: 'Crie uma nota, kanban ou board para começar a construir o mapa estelar.',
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
    savedIcon: 'Ícone guardado',
    initialTheme: 'Tema inicial global',
    theme: 'Tema deste setor',
    themeHint:
      'Com um tema fixo, o selector da barra superior passa a alterar o override deste setor.',
    onboardingTitle: 'Crie o seu primeiro setor',
    create: 'Novo setor',
    createSubmit: 'Criar setor',
    pickerEyebrow: 'Setores',
    pickerTitle: 'Selecione um setor',
    pickerDescription:
      'Escolha um setor para continuar ou crie um novo setor. A selecção actual é guardada em',
    newHint: 'Criar outro setor nesta pasta',
    rootLabel: 'Pasta raiz:',
    select: 'Seleccionar setor',
    none: 'Nenhum setor',
    unavailable: 'Setor disponível após o onboarding',
    menuLabel: 'Setores disponíveis',
    heading: 'Setores',
    settings: 'Definições do setor',
    themeOverride: 'Tema do setor (override)',
    globalTheme: 'Tema global'
  }
} as const;
