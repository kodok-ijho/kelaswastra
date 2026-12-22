import type { Metadata } from 'next';
import './globals.css';
import { Header, Footer } from '@/components/shell';
import { currentActor } from '@/lib/server/auth';
import { configured } from '@/lib/server/config';
export const metadata: Metadata = {
  title: {
    default: 'KelasWastra | Pengetahuan Busana, Tekstil, dan Kain Tradisional Nusantara',
    template: '%s | KelasWastra',
  },
  robots: { index: configured(), follow: configured() },
  description:
    'Platform belajar video berbahasa Indonesia tentang pengenalan serat, klasifikasi tekstil, batik, tenun, pewarnaan alam, dan kain tradisional Nusantara.',
};
export const dynamic = 'force-dynamic';
export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const actor = await currentActor();
  return (
    <html lang="id" data-scroll-behavior="smooth">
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
