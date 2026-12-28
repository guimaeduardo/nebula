import { isTauriRuntime } from '../storage/DesktopAdapter';

/**
 * Aceita apenas URLs HTTP(S) absolutas, sem caracteres de controlo ou espaços.
 * Devolve a forma normalizada ou null quando o destino não é seguro.
 */
export function normalizeExternalHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (
    !/^https?:\/\//i.test(trimmed) ||
    trimmed.length === 0 ||
    /[\u0000-\u001f\u007f\s]/.test(trimmed)
  ) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || parsed.hostname === '') {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * Abre um link externo fora da interface:
 * - Desktop/Tauri: comando Rust que entrega a URL ao navegador do sistema;
 * - Web/Docker: nova aba com `noopener noreferrer`.
 */
export async function openExternalUrl(raw: string): Promise<boolean> {
  const url = normalizeExternalHttpUrl(raw);
  if (url === null) {
    return false;
  }

  if (isTauriRuntime()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('desktop_open_external_url', { url });
      return true;
    } catch (error) {
      console.error('Não foi possível abrir o link externo no navegador.', error);
      return false;
    }
  }

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  return true;
}
