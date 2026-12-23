'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, LayoutDashboard, Settings } from 'lucide-react';
import { NotificationsPopover } from './NotificationsPopover';

export function TopNavbar() {
  const pathname = usePathname();

  const isDecksActive = pathname === '/' || pathname.startsWith('/decks');
  const isMushafsActive = pathname.startsWith('/mushafs');
  const isSettingsActive = pathname.startsWith('/settings');

  return (
    <header className="app-navbar">
      <div style={{ display: 'flex', alignItems: 'center', gap: 28 }}>
        <Link href="/" className="nav-brand" aria-label="الرئيسية - منصة الإمام الشاطبي">
          <img
            src="/brand/logo.svg"
            alt="منصة الإمام الشاطبي"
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
