import { ValidationError } from '@/domain/common/errors';
import { StorageMedium, StorageProvider } from '@/domain/storage/provider';
import { SegmonStorageProvider } from './segmon-storage-provider';

export type StorageProviderFactory = (location: string) => StorageProvider;

const providerRegistry = new Map<string, StorageProviderFactory>([
  ['segmon', (location) => new SegmonStorageProvider(location)],
]);

export function registerStorageProvider(
  medium: StorageMedium,
  factory: StorageProviderFactory
): void {
  providerRegistry.set(medium, factory);
}

export function createStorageProvider(
  medium: StorageMedium,
  location: string
): StorageProvider {
  const factory = providerRegistry.get(medium);
  if (!factory) {
    throw new ValidationError(
      'UNSUPPORTED_STORAGE_MEDIUM',
      `وسيط التخزين غير مدعوم: ${String(medium)}`
    );
  }
  return factory(location);
}

export function listRegisteredStorageMediums(): string[] {
  return Array.from(providerRegistry.keys());
}
