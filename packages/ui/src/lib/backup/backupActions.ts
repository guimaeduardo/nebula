import { isTauriRuntime } from '#lib/storage/DesktopAdapter.ts';

/**
 * Entrega o ZIP ao utilizador:
 * - Tauri: diálogo nativo de salvar + escrita apenas no caminho escolhido;
 * - Web/Docker: download do Blob recebido da rota autenticada.
 * Devolve false quando o utilizador cancela o diálogo nativo.
 */
export async function saveBackupFile(blob: Blob, fileName: string): Promise<boolean> {
  if (isTauriRuntime()) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const { invoke } = await import('@tauri-apps/api/core');
    const savedPath = await invoke<string | null>('desktop_save_backup', {
      fileName,
      bytes: Array.from(bytes)
    });
    return savedPath !== null;
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
  return true;
}
