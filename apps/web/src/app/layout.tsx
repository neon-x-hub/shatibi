import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { TopNavbar } from '@/presentation/layout/TopNavbar';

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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={theYearOfTheCamel.variable}>
      <body>
        <TopNavbar />
        {children}
      </body>
    </html>
  );
}
