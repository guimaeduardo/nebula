<script lang="ts">
  import Icon from '#lib/components/Icon.svelte';
  import ThemeSelector from '#lib/components/ThemeSelector.svelte';

  interface Props {
    leftOpen: boolean;
    rightOpen: boolean;
    onToggleLeft: () => void;
    onToggleRight: () => void;
  }

  let { leftOpen, rightOpen, onToggleLeft, onToggleRight }: Props = $props();
</script>

<header class="topbar">
  <div class="topbar__group">
    <button
      type="button"
      class="icon-button"
      onclick={onToggleLeft}
      aria-controls="left-sidebar"
      aria-expanded={leftOpen}
      aria-label={leftOpen ? 'Colapsar barra esquerda' : 'Expandir barra esquerda'}
      title={leftOpen ? 'Colapsar barra esquerda' : 'Expandir barra esquerda'}
    >
      <Icon name={leftOpen ? 'panel-left-close' : 'panel-left-open'} />
    </button>

    <div class="brand" aria-label="Nebula">
      <span class="brand__mark"><Icon name="orbit" size={18} /></span>
      <span class="brand__name">Nebula</span>
    </div>

    <span class="topbar__divider" aria-hidden="true"></span>

    <button
      type="button"
      class="project-switcher"
      disabled
      title="Seletor de projeto — disponível em breve"
    >
      <Icon name="layers" size={16} />
      <span class="project-switcher__label">Nenhum projeto</span>
      <Icon name="chevron-down" size={14} />
    </button>
  </div>

  <div class="topbar__title">
    <span class="current-tab">
      <span class="current-tab__icon"><Icon name="home" size={15} /></span>
      <span class="current-tab__label">Início</span>
    </span>
  </div>

  <div class="topbar__group topbar__group--end">
    <button
      type="button"
      class="search-trigger"
      disabled
      title="Busca rápida (Ctrl+K) — disponível em breve"
      aria-label="Busca rápida (Ctrl+K) — disponível em breve"
    >
      <Icon name="search" size={16} />
      <span class="search-trigger__label">Buscar</span>
      <kbd class="search-trigger__kbd">Ctrl K</kbd>
    </button>

    <div class="topbar__tools">
      <button
        type="button"
        class="icon-button"
        disabled
        title="Gráfico de nós — disponível em breve"
        aria-label="Gráfico de nós (disponível em breve)"
      >
        <Icon name="graph" />
      </button>
      <button
        type="button"
        class="icon-button"
        disabled
        title="Calendário — disponível em breve"
        aria-label="Calendário (disponível em breve)"
      >
        <Icon name="calendar" />
      </button>
    </div>

    <ThemeSelector />

    <button
      type="button"
      class="icon-button"
      onclick={onToggleRight}
      aria-controls="right-sidebar"
      aria-expanded={rightOpen}
      aria-label={rightOpen ? 'Colapsar barra direita' : 'Expandir barra direita'}
      title={rightOpen ? 'Colapsar barra direita' : 'Expandir barra direita'}
    >
      <Icon name={rightOpen ? 'panel-right-close' : 'panel-right-open'} />
    </button>
  </div>
</header>

<style>
  .topbar {
    position: relative;
    z-index: 50;
    flex: 0 0 auto;
    height: var(--topbar-height);
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 12px;
    background: var(--bg-sidebar);
    border-bottom: 1px solid var(--border-subtle);
    user-select: none;
  }

  .topbar__group {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .topbar__group--end {
    gap: 8px;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 4px;
  }

  .brand__mark {
    display: grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: 9px;
    color: var(--accent);
    background: var(--bg-accent-soft);
    border: 1px solid var(--border-accent);
  }

  .brand__name {
    font-size: 0.95rem;
    font-weight: 680;
    letter-spacing: 0.01em;
    color: var(--text-primary);
  }

  .topbar__divider {
    width: 1px;
    height: 22px;
    margin: 0 4px;
    background: var(--border-subtle);
  }

  .project-switcher {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 34px;
    padding: 0 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-secondary);
    font-size: 0.82rem;
    font-weight: 550;
    white-space: nowrap;
  }

  .project-switcher:disabled {
    opacity: 1;
  }

  .project-switcher__label {
    max-width: 150px;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .topbar__title {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    justify-content: center;
    padding: 0 6px;
  }

  .current-tab {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    max-width: 100%;
    height: 32px;
    padding: 0 12px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-hover);
    color: var(--text-primary);
    font-size: 0.82rem;
    font-weight: 560;
  }

  .current-tab__icon {
    display: inline-flex;
    color: var(--accent);
  }

  .current-tab__label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .search-trigger {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 8px;
    min-width: 148px;
    height: 34px;
    padding: 0 8px 0 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--border-subtle);
    background: var(--bg-input);
    color: var(--text-muted);
    font-size: 0.82rem;
  }

  .search-trigger:disabled {
    opacity: 1;
  }

  .search-trigger__label {
    flex: 1 1 auto;
    text-align: left;
    color: var(--text-muted);
  }

  .search-trigger__kbd {
    padding: 4px 6px;
    border-radius: 5px;
    border: 1px solid var(--border-subtle);
    background: var(--bg-sidebar);
    color: var(--text-muted);
    font-family: var(--font-sans);
    font-size: 0.68rem;
    line-height: 1;
    white-space: nowrap;
  }

  .topbar__tools {
    display: flex;
    align-items: center;
    gap: 2px;
  }

  @media (max-width: 1180px) {
    .search-trigger {
      min-width: 0;
    }

    .search-trigger__label {
      display: none;
    }
  }

  @media (max-width: 1020px) {
    .search-trigger__kbd {
      display: none;
    }
  }

  @media (max-width: 880px) {
    .topbar {
      gap: 6px;
      padding: 0 8px;
    }

    .brand__name,
    .topbar__divider,
    .project-switcher {
      display: none;
    }
  }

  @media (max-width: 620px) {
    .topbar__title,
    .topbar__tools {
      display: none;
    }

    .topbar__group--end {
      margin-left: auto;
    }

    .search-trigger {
      min-width: 34px;
      width: 34px;
      padding: 0;
      justify-content: center;
    }
  }

  @media (max-width: 420px) {
    .brand {
      display: none;
    }
  }
</style>
