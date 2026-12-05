import type { Metadata } from 'next';
import './globals.css';
import { Header, Footer } from '@/components/shell';
import { currentActor } from '@/lib/server/auth';
import { configured } from '@/lib/server/config';
export const metadata: Metadata = {
  title: { default: 'KelasWastra — Merawat cerita, merangkai karya', template: '%s | KelasWastra' },
  robots: { index: configured(), follow: configured() },
  description:
    'Ruang belajar kain, tekstil, batik, tenun, dan kekayaan wastra. Mulai perjalanan belajarmu bersama KelasWastra.',
};
export const dynamic = 'force-dynamic';
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const actor = await currentActor();
  return (
    <html lang="id">
      <body>
        <a href="#main" className="skip-link">
          Lewati ke konten
        </a>
        <Header actor={actor} demo={!configured()} />
        <main id="main">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
