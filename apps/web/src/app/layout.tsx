import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { ThemeMode } from '@/domain/deck/entities';
import { getAppContainer } from '@/infrastructure/container';
import { TopNavbar } from '@/presentation/layout/TopNavbar';
import './globals.css';

export const dynamic = 'force-dynamic';

const theYearOfTheCamel = localFont({
  src: [
    { path: '../assets/fonts/TheYearofTheCamel-Thin.otf', weight: '100', style: 'normal' },
    { path: '../assets/fonts/TheYearofTheCamel-ExtraLight.otf', weight: '200', style: 'normal' },
    { path: '../assets/fonts/TheYearofTheCamel-Light.otf', weight: '300', style: 'normal' },
    { path: '../assets/fonts/TheYearofTheCamel-Regular.otf', weight: '400', style: 'normal' },
    { path: '../assets/fonts/TheYearofTheCamel-Medium.otf', weight: '500', style: 'normal' },
    { path: '../assets/fonts/TheYearofTheCamel-Bold.otf', weight: '700', style: 'normal' },
    { path: '../assets/fonts/TheYearofTheCamel-ExtraBold.otf', weight: '800', style: 'normal' },
  ],
  variable: '--font-camel',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'منصة الإمام الشاطبي للحفظ المتباعد',
  description:
    'منصة لحفظ القرآن الكريم والمتون العلمية بنظام التكرار المتباعد مع تفاعل بصري مباشر على صفحات المصحف الشريف.',
  icons: {
    icon: '/brand/logo_icon.svg?v=green',
    shortcut: '/brand/logo_icon.svg?v=green',
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  let themeMode: ThemeMode = 'light';
  try {
    const { settingsRepo } = await getAppContainer();
    const settings = await settingsRepo.get();
    themeMode = settings.themeMode ?? 'light';
  } catch {
    themeMode = 'light';
  }
  const initialDataTheme = themeMode === 'dark' ? 'dark' : 'light';

  return (
    <html
      lang="ar"
      dir="rtl"
      className={theYearOfTheCamel.variable}
      data-theme={initialDataTheme}
      data-theme-mode={themeMode}
      suppressHydrationWarning
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var root = document.documentElement;
                  var mode = root.getAttribute('data-theme-mode') || 'light';
                  if (mode === 'system' && window.matchMedia) {
                    var dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
                    root.setAttribute('data-theme', dark ? 'dark' : 'light');
                  }
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body>
        <TopNavbar initialThemeMode={themeMode} />
        {children}
      </body>
    </html>
  );
}
