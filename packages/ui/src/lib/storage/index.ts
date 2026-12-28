export { StorageError, type BackupDownload, type StorageAdapter } from './StorageAdapter';
export { LocalAdapter, type LocalAdapterOptions } from './LocalAdapter';
export { DesktopAdapter, createStorageAdapter, isTauriRuntime } from './DesktopAdapter';
export { getStorageAdapter, setStorageAdapter } from './context';
