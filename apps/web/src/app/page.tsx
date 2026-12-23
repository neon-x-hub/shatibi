import React from 'react';
import { getAppContainer } from '@/infrastructure/container';
import { DashboardClient } from '@/presentation/decks/DashboardClient';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const { deckService, mushafRepo, tagRepo } = await getAppContainer();
  const [decks, mushafs, tags, dailyStreak] = await Promise.all([
    deckService.listDecksWithSummaries(),
    mushafRepo.findAll(),
    tagRepo.findAll(),
    deckService.getGlobalDailyStreak(),
  ]);

  return (
    <DashboardClient
      initialDecks={decks}
      mushafs={mushafs}
      tags={tags}
      dailyStreak={dailyStreak}
    />
  );
}
