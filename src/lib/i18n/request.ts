import { cookies } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { LOCALE_COOKIE_NAME, normalizeLocale } from './config';

export default getRequestConfig(async () => {
  const store = await cookies();
  const locale = normalizeLocale(store.get(LOCALE_COOKIE_NAME)?.value);
  const messages =
    locale === 'ur'
      ? (await import('../../../messages/ur.json')).default
      : (await import('../../../messages/en.json')).default;

  return {
    locale,
    messages,
  };
});
