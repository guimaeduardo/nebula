import { getContext, setContext } from 'svelte';
import type { StorageAdapter } from './StorageAdapter';

const STORAGE_ADAPTER_KEY = Symbol('nebula.storage-adapter');

/** Disponibiliza o adapter para toda a árvore de componentes a partir do layout raiz. */
export function setStorageAdapter(adapter: StorageAdapter): void {
  setContext(STORAGE_ADAPTER_KEY, adapter);
}

export function getStorageAdapter(): StorageAdapter {
  const adapter = getContext<StorageAdapter | undefined>(STORAGE_ADAPTER_KEY);
  if (!adapter) {
    throw new Error('StorageAdapter não foi fornecido pelo layout raiz.');
  }
  return adapter;
}
