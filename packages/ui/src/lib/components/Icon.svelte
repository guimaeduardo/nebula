<script lang="ts">
  type IconName =
    | 'panel-left-close'
    | 'panel-left-open'
    | 'panel-right-close'
    | 'panel-right-open'
    | 'orbit'
    | 'layers'
    | 'chevron-down'
    | 'chevron-left'
    | 'chevron-right'
    | 'home'
    | 'search'
    | 'graph'
    | 'calendar'
    | 'sun'
    | 'plus'
    | 'note'
    | 'kanban'
    | 'board'
    | 'image'
    | 'folder'
    | 'hash'
    | 'timer'
    | 'play'
    | 'pause'
    | 'sliders'
    | 'x'
    | 'link'
    | 'check'
    | 'copy'
    | 'refresh'
    | 'rotate-ccw'
    | 'warning'
    | 'grip'
    | 'more'
    | 'trash'
    | 'archive';

  interface Props {
    name: IconName;
    size?: number;
    strokeWidth?: number;
  }

  let { name, size = 18, strokeWidth = 1.75 }: Props = $props();
</script>

<svg
  xmlns="http://www.w3.org/2000/svg"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width={strokeWidth}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  focusable="false"
>
  {#if name === 'panel-left-close'}
    <rect x="3" y="4" width="18" height="16" rx="2.5" />
    <path d="M9 4v16" />
    <path d="m16.5 9.5-3 2.5 3 2.5" />
  {:else if name === 'panel-left-open'}
    <rect x="3" y="4" width="18" height="16" rx="2.5" />
    <path d="M9 4v16" />
    <path d="m14 9.5 3 2.5-3 2.5" />
  {:else if name === 'panel-right-close'}
    <rect x="3" y="4" width="18" height="16" rx="2.5" />
    <path d="M15 4v16" />
    <path d="m8 9.5 3 2.5-3 2.5" />
  {:else if name === 'panel-right-open'}
    <rect x="3" y="4" width="18" height="16" rx="2.5" />
    <path d="M15 4v16" />
    <path d="m11 9.5-3 2.5 3 2.5" />
  {:else if name === 'orbit'}
    <ellipse cx="12" cy="12" rx="9.5" ry="4.4" transform="rotate(-28 12 12)" />
    <circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none" />
    <circle cx="19.4" cy="7.2" r="1.1" fill="currentColor" stroke="none" />
  {:else if name === 'layers'}
    <path d="m12 3 9 5-9 5-9-5 9-5Z" />
    <path d="m3 12 9 5 9-5" />
  {:else if name === 'chevron-down'}
    <path d="m6 9 6 6 6-6" />
  {:else if name === 'chevron-left'}
    <path d="m15 6-6 6 6 6" />
  {:else if name === 'chevron-right'}
    <path d="m9 6 6 6-6 6" />
  {:else if name === 'home'}
    <path d="m3 11 9-8 9 8" />
    <path d="M5 9.5V20h14V9.5" />
  {:else if name === 'search'}
    <circle cx="11" cy="11" r="7" />
    <path d="m16.2 16.2 4.8 4.8" />
  {:else if name === 'graph'}
    <circle cx="18" cy="5" r="2.5" />
    <circle cx="6" cy="12" r="2.5" />
    <circle cx="18" cy="19" r="2.5" />
    <path d="m8.3 10.8 7.4-4.6M8.3 13.2l7.4 4.6" />
  {:else if name === 'calendar'}
    <rect x="3" y="5" width="18" height="16" rx="2.5" />
    <path d="M16 3v4M8 3v4M3 10h18" />
  {:else if name === 'sun'}
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  {:else if name === 'plus'}
    <path d="M12 5v14M5 12h14" />
  {:else if name === 'note'}
    <path d="M14 3H6.5A2.5 2.5 0 0 0 4 5.5v13A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V9l-6-6Z" />
    <path d="M14 3v6h6" />
    <path d="M8 13h8M8 17h5" />
  {:else if name === 'kanban'}
    <rect x="3" y="4" width="5" height="16" rx="1.5" />
    <rect x="9.5" y="4" width="5" height="10" rx="1.5" />
    <rect x="16" y="4" width="5" height="13" rx="1.5" />
  {:else if name === 'board'}
    <rect x="3" y="4" width="18" height="16" rx="2.5" />
    <path d="M3 9.5h18M9.5 9.5V20" />
  {:else if name === 'image'}
    <rect x="3" y="4" width="18" height="16" rx="2.5" />
    <circle cx="8.5" cy="9.5" r="1.6" />
    <path d="m4 17 5-4.5 3.5 3 2.5-2 5 4.5" />
  {:else if name === 'folder'}
    <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h4l2 2.5h7A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5v-10Z" />
  {:else if name === 'hash'}
    <path d="M5 9h15M4 15h15M10 3 8 21M16 3l-2 18" />
  {:else if name === 'timer'}
    <circle cx="12" cy="13" r="8" />
    <path d="M12 9v4l2.5 2.5M9 2h6M12 2v3" />
  {:else if name === 'play'}
    <path d="M8 5.5v13l10.5-6.5L8 5.5Z" fill="currentColor" stroke="none" />
  {:else if name === 'pause'}
    <rect x="7" y="5" width="3.5" height="14" rx="1" fill="currentColor" stroke="none" />
    <rect x="13.5" y="5" width="3.5" height="14" rx="1" fill="currentColor" stroke="none" />
  {:else if name === 'sliders'}
    <path d="M4 7h8M16 7h4M4 12h2M10 12h10M4 17h10M18 17h2" />
    <circle cx="14" cy="7" r="2" />
    <circle cx="8" cy="12" r="2" />
    <circle cx="16" cy="17" r="2" />
  {:else if name === 'x'}
    <path d="m6 6 12 12M18 6 6 18" />
  {:else if name === 'link'}
    <path d="M10.5 13.5a4.5 4.5 0 0 0 6.4.4l2.4-2.4a4.5 4.5 0 0 0-6.4-6.4l-1.4 1.4" />
    <path d="M13.5 10.5a4.5 4.5 0 0 0-6.4-.4l-2.4 2.4a4.5 4.5 0 0 0 6.4 6.4l1.4-1.4" />
  {:else if name === 'check'}
    <path d="m5 12.5 4.5 4.5L19 7" />
  {:else if name === 'copy'}
    <rect x="8" y="8" width="12" height="12" rx="2" />
    <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" />
  {:else if name === 'refresh'}
    <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" />
    <path d="M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16" />
    <path d="M20 20v-4h-4" />
  {:else if name === 'rotate-ccw'}
    <path d="M3 4v5h5" />
    <path d="M3.5 9a8.5 8.5 0 1 1 1.2 6.3" />
  {:else if name === 'warning'}
    <path d="M12 4 2.8 20h18.4L12 4Z" />
    <path d="M12 10v4M12 17.2v.2" />
  {:else if name === 'grip'}
    <circle cx="9" cy="6" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="15" cy="6" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="9" cy="12" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="15" cy="12" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="9" cy="18" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="15" cy="18" r="1.4" fill="currentColor" stroke="none" />
  {:else if name === 'more'}
    <circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
    <circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none" />
  {:else if name === 'trash'}
    <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    <path d="M6.5 7l.8 12a2 2 0 0 0 2 1.8h5.4a2 2 0 0 0 2-1.8l.8-12" />
    <path d="M10 11v5M14 11v5" />
  {:else if name === 'archive'}
    <rect x="3" y="4" width="18" height="5" rx="1.5" />
    <path d="M5 9v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9" />
    <path d="M10 13h4" />
  {/if}
</svg>
