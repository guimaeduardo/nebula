import { isTauriRuntime } from '../storage/DesktopAdapter.ts';

/**
 * No desktop, o Rust intercepta o fechamento da janela e pede ao frontend que
 * persista escritas pendentes antes de encerrar o sidecar. No navegador é no-op.
 */
export async function installDesktopCloseHandler(
  flushBeforeClose: () => Promise<boolean>
): Promise<() => void> {
  if (!isTauriRuntime()) {
    return () => undefined;
  }

  const [{ listen }, { invoke }] = await Promise.all([
    import('@tauri-apps/api/event'),
    import('@tauri-apps/api/core')
  ]);

  let closing = false;

  const unlisten = await listen('nebula:close-requested', () => {
    if (closing) {
      return;
    }
    closing = true;
    void (async () => {
      try {
        const canClose = await flushBeforeClose();
        if (!canClose) {
          closing = false;
          return;
        }
        await invoke('desktop_confirm_close');
      } catch (error) {
        closing = false;
        console.error('Não foi possível concluir o fechamento seguro do Nebula.', error);
      }
    })();
  });

  try {
    await invoke('desktop_frontend_ready');
  } catch (error) {
    unlisten();
    throw error;
  }

  return unlisten;
}
