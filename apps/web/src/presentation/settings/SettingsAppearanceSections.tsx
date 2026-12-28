'use client';

import React from 'react';
import { Check, Globe, Monitor, Moon, Sun } from 'lucide-react';
import { AppLanguage, ThemeMode } from '@/domain/deck/entities';

export interface LanguageSettingsSectionProps {
  language: AppLanguage;
  onChange: (lang: AppLanguage) => void;
}

export function LanguageSettingsSection({
  language,
  onChange,
}: LanguageSettingsSectionProps) {
  return (
    <section className="surface-card" style={{ padding: 22 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            background: 'var(--elevated)',
            color: 'var(--primary)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Globe size={18} />
        </div>
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>لغة الواجهة</h2>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--muted)' }}>
            اختيار لغة العرض المستخدمة في المنصة
          </p>
        </div>
      </div>

      <div style={{ maxWidth: 340 }}>
        <label
          htmlFor="settings-language"
          style={{ display: 'block', fontSize: 14, fontWeight: 600, marginBottom: 6 }}
        >
          اللغة الحالية
        </label>
        <select
          id="settings-language"
          className="select-field"
          value={language}
          onChange={(e) => onChange(e.target.value as AppLanguage)}
        >
          <option value="ar">العربية (Arabic)</option>
        </select>
      </div>

      <p style={{ margin: '10px 0 0 0', fontSize: 13, color: 'var(--muted)', lineHeight: 1.7 }}>
        تتوفر الواجهة حالياً باللغة العربية فقط، وسيتم في التحديثات القادمة فصل النصوص لدعم لغات
        إضافية بإذن الله.
      </p>
    </section>
  );
}

export interface ThemeSettingsSectionProps {
  themeMode: ThemeMode;
  onSelect: (mode: ThemeMode) => void;
}

const THEME_OPTIONS = [
  {
    value: 'light' as const,
    label: 'الوضع الفاتح',
    desc: 'ورق دافئ مريح للقراءة النهارية',
    icon: <Sun size={16} color="var(--primary)" />,
  },
  {
    value: 'dark' as const,
    label: 'الوضع الداكن',
    desc: 'إضاءة خافتة مريحة للقراءة الليلية',
    icon: <Moon size={16} color="var(--primary)" />,
  },
  {
    value: 'system' as const,
    label: 'تلقائي حسب النظام',
    desc: 'يتبع سمة نظام التشغيل تلقائياً',
    icon: <Monitor size={16} color="var(--primary)" />,
  },
];

export function ThemeSettingsSection({
  themeMode,
  onSelect,
}: ThemeSettingsSectionProps) {
  return (
    <section className="surface-card" style={{ padding: 22 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            background: 'var(--elevated)',
            color: 'var(--primary)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Moon size={18} />
        </div>
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>مظهر الواجهة والوضع الليلي</h2>
          <p style={{ margin: 0, fontSize: 13.5, color: 'var(--muted)' }}>
            اختر بين المظهر الفاتح أو الداكن أو اتباع إعدادات النظام تلقائياً
          </p>
        </div>
      </div>

      <div
        role="radiogroup"
        aria-label="وضع المظهر"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: 12,
        }}
      >
        {THEME_OPTIONS.map((opt) => {
          const selected = themeMode === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onSelect(opt.value)}
              style={{
                textAlign: 'right',
                padding: '13px 15px',
                borderRadius: 'var(--radius-md)',
                border: selected ? '2px solid var(--primary)' : '1px solid var(--border)',
                background: selected ? 'var(--elevated)' : 'var(--surface)',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontWeight: 800,
                    fontSize: 14.5,
                  }}
                >
                  {opt.icon}
                  {opt.label}
                </span>
                {selected && <Check size={15} color="var(--primary)" />}
              </div>
              <span style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.5 }}>
                {opt.desc}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
