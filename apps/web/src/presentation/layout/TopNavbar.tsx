'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, LayoutDashboard, Moon, Settings, Sun } from 'lucide-react';
import { ThemeMode } from '@/domain/deck/entities';
import { NotificationsPopover } from './NotificationsPopover';

export function applyThemeModeToDocument(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme-mode', mode);
  if (mode === 'system') {
    const prefersDark =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
    root.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
  } else {
    root.setAttribute('data-theme', mode);
  }
}

export function TopNavbar({ initialThemeMode = 'light' }: { initialThemeMode?: ThemeMode }) {
  const pathname = usePathname();
  const [themeMode, setThemeMode] = useState<ThemeMode>(initialThemeMode);
  const [resolvedDark, setResolvedDark] = useState<boolean>(initialThemeMode === 'dark');

  const isDecksActive = pathname === '/' || pathname.startsWith('/decks');
  const isMushafsActive = pathname.startsWith('/mushafs');
  const isSettingsActive = pathname.startsWith('/settings');

  useEffect(() => {
    const sync = () => {
      const root = document.documentElement;
      const modeAttr = (root.getAttribute('data-theme-mode') as ThemeMode | null) ?? themeMode;
      setThemeMode(modeAttr);
      setResolvedDark(root.getAttribute('data-theme') === 'dark');
    };
    sync();

    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onSystemChange = () => {
      const currentMode = document.documentElement.getAttribute('data-theme-mode');
      if (currentMode === 'system') {
        applyThemeModeToDocument('system');
        sync();
      }
    };
    mq?.addEventListener?.('change', onSystemChange);

    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-theme-mode'],
    });
    return () => {
      mq?.removeEventListener?.('change', onSystemChange);
      observer.disconnect();
    };
  }, [themeMode]);

  const handleQuickToggleTheme = async () => {
    const next: ThemeMode = resolvedDark ? 'light' : 'dark';
    applyThemeModeToDocument(next);
    setThemeMode(next);
    setResolvedDark(next === 'dark');
    await fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ themeMode: next }),
    }).catch(() => undefined);
  };

  return (
    <header className="app-navbar">
      <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
        <Link href="/" className="nav-brand" aria-label="الرئيسية - منصة الإمام الشاطبي">
          <img
            src="/brand/logo.svg"
            alt="منصة الإمام الشاطبي"
            className="brand-logo-img"
            style={{ height: 40, width: 'auto', display: 'block' }}
          />
        </Link>

        <nav className="nav-links" aria-label="التنقل الرئيسي">
          <Link href="/" className="nav-link" data-active={isDecksActive}>
            <LayoutDashboard size={16} />
            <span>الأوراد واللوحة الرئيسية</span>
          </Link>
          <Link href="/mushafs" className="nav-link" data-active={isMushafsActive}>
            <BookOpen size={16} />
            <span>المصاحف الشريفة</span>
          </Link>
        </nav>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={handleQuickToggleTheme}
          aria-label={resolvedDark ? 'التبديل إلى الوضع الفاتح' : 'التبديل إلى الوضع الداكن'}
          title={resolvedDark ? 'الوضع الفاتح' : 'الوضع الداكن'}
          style={{ width: 38, padding: 0 }}
        >
          {resolvedDark ? <Sun size={16} /> : <Moon size={16} />}
        </button>

        <NotificationsPopover />

        <Link
          href="/settings"
          className="btn btn-secondary"
          data-active={isSettingsActive}
          aria-label="الإعدادات"
          style={
            isSettingsActive
              ? {
                  background: 'var(--elevated)',
                  borderColor: 'var(--primary)',
                  color: 'var(--primary)',
                }
              : undefined
          }
        >
          <Settings size={16} />
          <span>الإعدادات</span>
        </Link>
      </div>
    </header>
  );
}
