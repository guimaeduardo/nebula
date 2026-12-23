<script lang="ts">
  import horizontalRaw from '../assets/logo-horizontal.svg?raw';
  import verticalRaw from '../assets/logo-vertical.svg?raw';

  interface Props {
    variant?: 'horizontal' | 'vertical';
    height?: string;
    label?: string;
  }

  let { variant = 'horizontal', height, label = 'Nebula' }: Props = $props();

  const rawUid = $props.id();
  const uid = $derived(rawUid.replace(/[^a-zA-Z0-9_-]/g, ''));
  const resolvedHeight = $derived(
    height ?? (variant === 'horizontal' ? '26px' : 'clamp(96px, 20vw, 112px)')
  );

  function prepareSvg(
    raw: string,
    suffix: string,
    ariaLabel: string,
    idSuffix: string
  ): string {
    const parser = new DOMParser();
    const doc = parser.parseFromString(raw, 'image/svg+xml');
    const svg = doc.querySelector('svg');

    if (!svg) return '';

    const idMap = new Map<string, string>();
    svg.querySelectorAll('[id]').forEach((el) => {
      const oldId = el.getAttribute('id');
      if (!oldId) return;
      const newId = `${oldId}-${suffix}-${idSuffix}`;
      idMap.set(oldId, newId);
      el.setAttribute('id', newId);
    });

    if (idMap.size > 0) {
      svg.querySelectorAll('*').forEach((el) => {
        for (const attr of Array.from(el.attributes)) {
          let val = attr.value;
          let changed = false;

          for (const [oldId, newId] of idMap.entries()) {
            if (val.includes(`url(#${oldId})`)) {
              val = val.replaceAll(`url(#${oldId})`, `url(#${newId})`);
              changed = true;
            }
            if (val === `#${oldId}`) {
              val = `#${newId}`;
              changed = true;
            }
            if (attr.name.endsWith('href') && val === `#${oldId}`) {
              val = `#${newId}`;
              changed = true;
            }
          }

          if (changed) {
            el.setAttribute(attr.name, val);
          }
        }
      });
    }

    svg.removeAttribute('width');
    svg.removeAttribute('height');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', ariaLabel);

    return svg.outerHTML;
  }

  const markup = $derived.by(() => {
    const raw = variant === 'horizontal' ? horizontalRaw : verticalRaw;
    if (typeof DOMParser === 'undefined') return raw;
    return prepareSvg(raw, variant, label, uid);
  });
</script>

<div
  class="nebula-logo"
  class:nebula-logo--horizontal={variant === 'horizontal'}
  class:nebula-logo--vertical={variant === 'vertical'}
  style:--nebula-logo-height={resolvedHeight}
>
  {@html markup}
</div>

<style>
  .nebula-logo {
    display: inline-flex;
    align-items: center;
    flex: 0 0 auto;
    height: var(--nebula-logo-height);
    max-width: 100%;
  }

  .nebula-logo :global(svg) {
    display: block;
    height: 100%;
    width: auto;
    max-width: 100%;
    object-fit: contain;
  }

  .nebula-logo :global(.nebula-logo__text) {
    fill: #ffffff;
  }

  :global([data-theme='light']) .nebula-logo :global(.nebula-logo__text),
  :global([data-theme='yellow']) .nebula-logo :global(.nebula-logo__text) {
    fill: #232730;
  }
</style>
