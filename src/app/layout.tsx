import '@fontsource-variable/golos-text';
import './globals.css';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: { default: 'Конверт', template: '%s | Конверт' }, description: 'Тендерная площадка для закупок' };
export const dynamic = 'force-dynamic';

export default function Root({ children }: { children: ReactNode }) {
  return <html lang="ru"><body>{children}</body></html>;
}
