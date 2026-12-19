import type { Metadata, Viewport } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages } from 'next-intl/server';
import '@fontsource-variable/inter';
import '@fontsource-variable/noto-naskh-arabic';
import './globals.css';
import { AppProviders } from '@/components/providers';
import { getDirection, normalizeLocale } from '@/lib/i18n/config';

export const metadata: Metadata = {
  title: {
    default: 'KhataFlow — Smart Business & Digital Khata',
    template: '%s · KhataFlow',
  },
  description:
    'Multi-tenant smart business, Digital Khata, invoicing, payment allocation, and double-entry accounting workspace.',
  icons: {
    icon: '/brand/ledger.svg',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#125744' },
    { media: '(prefers-color-scheme: dark)', color: '#14251f' },
  ],
};

export default async function RootLayout({ children }: { readonly children: React.ReactNode }) {
  const locale = normalizeLocale(await getLocale());
  const dir = getDirection(locale);
  const messages = await getMessages();

  return (
    <html lang={locale} dir={dir} suppressHydrationWarning>
      <body>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <AppProviders>{children}</AppProviders>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
