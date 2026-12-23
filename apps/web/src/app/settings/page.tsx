import React from 'react';
import { getAppContainer, getDataFolderStatusSummary } from '@/infrastructure/container';
import { SettingsClient } from '@/presentation/settings/SettingsClient';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  const [{ settingsRepo, mushafDiskCache }, dataFolder] = await Promise.all([
    getAppContainer(),
    getDataFolderStatusSummary(),
  ]);
  const [settings, cacheStats] = await Promise.all([
    settingsRepo.get(),
    mushafDiskCache.getStats(),
  ]);

  return (
    <SettingsClient
      initialSettings={settings}
      initialCacheStats={cacheStats}
      initialDataFolder={dataFolder}
    />
  );
}
