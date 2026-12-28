'use client';

import React from 'react';
import { ExternalLink, HeartHandshake } from 'lucide-react';

const GITHUB_REPO_URL = 'https://github.com/neon-x-hub/shatibi';

export function OpenSourceNoticeSection() {
  return (
    <section
      className="surface-card"
      style={{
        marginTop: 24,
        padding: 22,
        background: 'linear-gradient(135deg, var(--surface) 0%, var(--elevated) 100%)',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 16,
      }}
    >
      <div style={{ flex: '1 1 360px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
          <HeartHandshake size={18} color="var(--primary)" />
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: 'var(--primary)' }}>
            برنامج مفتوح المصدر ومجاني للجميع
          </h2>
        </div>
        <p style={{ margin: 0, fontSize: 14.5, color: 'var(--text)', lineHeight: 1.75 }}>
          هذا البرنامج مفتوح المصدر ومجاني بالكامل للجميع؛ يمكنك استخدامه، مشاركته، والاطّلاع على
          شيفرته المصدرية أو المساهمة في تطويره عبر GitHub.
        </p>
      </div>

      <a
        href={GITHUB_REPO_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="btn btn-secondary"
        style={{ height: 42, padding: '0 18px' }}
      >
        <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12Z" />
        </svg>
        <span>neon-x-hub/shatibi</span>
        <ExternalLink size={14} />
      </a>
    </section>
  );
}
