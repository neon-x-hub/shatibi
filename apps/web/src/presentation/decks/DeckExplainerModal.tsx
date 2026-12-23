'use client';

import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { HelpCircle, Sparkles, X } from 'lucide-react';

export interface DeckExplainerModalProps {
  triggerVariant?: 'secondary' | 'banner' | 'ghost';
  triggerLabel?: string;
}

export function DeckExplainerModal({
  triggerVariant = 'secondary',
  triggerLabel = 'كيف يعمل الورد؟',
}: DeckExplainerModalProps) {
  const triggerStyle: React.CSSProperties | undefined =
    triggerVariant === 'banner'
      ? {
          height: 32,
          padding: '0 12px',
          fontSize: 12.5,
          background: 'rgba(251, 249, 244, 0.16)',
          color: '#FBF9F4',
          border: '1px solid rgba(251, 249, 244, 0.28)',
        }
      : { height: 36, padding: '0 12px', fontSize: 13.5 };

  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className={`btn ${triggerVariant === 'ghost' ? 'btn-ghost' : 'btn-secondary'}`}
          style={triggerStyle}
        >
          <HelpCircle size={15} />
          <span>{triggerLabel}</span>
        </button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(18, 51, 37, 0.5)',
            backdropFilter: 'blur(3px)',
            zIndex: 70,
          }}
        />
        <Dialog.Content
          dir="rtl"
          className="surface-card"
          style={{
            position: 'fixed',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            width: 680,
            maxWidth: '94vw',
            maxHeight: '90vh',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            zIndex: 75,
            outline: 'none',
          }}
        >
          {/* Header */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              padding: '14px 20px',
              borderBottom: '1px solid var(--border)',
              background: 'var(--bg)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={17} color="var(--accent)" />
              <Dialog.Title
                style={{ margin: 0, fontSize: 18, fontWeight: 800, color: 'var(--primary)' }}
              >
                كيف يعمل نظام الأوراد والمراجعة؟
              </Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ width: 32, height: 32, padding: 0 }}
                aria-label="إغلاق الشرح"
              >
                <X size={18} />
              </button>
            </Dialog.Close>
          </div>

          {/* Body */}
          <div
            style={{
              padding: 20,
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 16,
            }}
          >
            <div
              style={{
                flexShrink: 0,
                width: '100%',
                aspectRatio: '16 / 9',
                borderRadius: 'var(--radius-md)',
                overflow: 'hidden',
                border: '1px solid var(--border)',
                background: 'var(--bg)',
              }}
            >
              <video
                src="/brand/explainer.webm"
                autoPlay
                loop
                muted
                playsInline
                controls={false}
                disablePictureInPicture
                aria-label="عرض توضيحي لطريقة عمل أوراد الحفظ على صفحات المصحف"
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  display: 'block',
                  pointerEvents: 'none',
                }}
              />
            </div>

            <Dialog.Description
              style={{ margin: 0, fontSize: 14.5, color: 'var(--text)', lineHeight: 1.8 }}
            >
              يحوّل <strong>الشاطبي</strong> مصحفك المفضّل إلى أوراد حفظٍ ذكية تعتمد على التكرار
              المتباعد (FSRS) دون مغادرة رسم المصحف:
            </Dialog.Description>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                gap: 10,
              }}
            >
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--primary)', marginBottom: 4 }}>
                  ١. خيارات تقسيم مرنة
                </div>
                <div style={{ fontSize: 13.5, color: 'var(--muted)', lineHeight: 1.7 }}>
                  اختر تقسيم وردك إلى أثمان ورش، أو أرباع/أحزاب/أجزاء حفص، أو عدد ثابت من الآيات،
                  أو صفحات المصحف.
                </div>
              </div>

              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--primary)', marginBottom: 4 }}>
                  ٢. قناع الإخفاء والتسميع
                </div>
                <div style={{ fontSize: 13.5, color: 'var(--muted)', lineHeight: 1.7 }}>
                  أثناء التسميع تُغطّى آيات الثُمُن بقناعٍ أخضر، وتنكشف آيةً بعد آية لتختبر حفظك
                  من الذاكرة البصرية للمصحف.
                </div>
              </div>

              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--primary)', marginBottom: 4 }}>
                  ٣. جدولة ذكية للمراجعة
                </div>
                <div style={{ fontSize: 13.5, color: 'var(--muted)', lineHeight: 1.7 }}>
                  تتحكم في عدد الأثمان الجديدة يومياً، وبعد التقييم (إعادة، صعب، جيد، سهل) يحدد
                  المحرك موعد المراجعة التالي قبل النسيان.
                </div>
              </div>

              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 'var(--radius-sm)',
                  background: 'var(--bg)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div style={{ fontWeight: 800, fontSize: 14, color: 'var(--primary)', marginBottom: 4 }}>
                  ٤. التفسير والتلاوة والمتشابهات
                </div>
                <div style={{ fontSize: 13.5, color: 'var(--muted)', lineHeight: 1.7 }}>
                  عند كشف أي آية يمكنك النقر عليها لقراءة التفسير، سماع التلاوة بالرواية المناسبة،
                  ومراجعة مواضع المتشابهات.
                </div>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div
            style={{
              padding: '12px 20px',
              borderTop: '1px solid var(--border-subtle)',
              background: 'var(--surface)',
              display: 'flex',
              justifyContent: 'flex-end',
            }}
          >
            <Dialog.Close asChild>
              <button type="button" className="btn btn-primary" style={{ height: 36 }}>
                فهمت، لنبدأ
              </button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
