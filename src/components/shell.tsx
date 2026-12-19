import Link from 'next/link';
import { BookOpen } from 'lucide-react';
import { Brand } from './brand';
import { MobileMenu } from './mobile-menu';
import type { Actor } from '@/lib/types';

export function Header({ actor, demo }: { actor: Actor | null; demo: boolean }) {
  const staff = Boolean(actor?.roles.some((role) => role === 'admin' || role === 'instructor'));
  return (
    <>
      <header className="site-header">
        <div className="container header-inner">
          <Brand />
          <nav className="desktop-nav" aria-label="Navigasi utama">
            <Link href="/kelas">Katalog kelas</Link>
          </nav>
          <div className="header-actions">
            {actor ? (
              <>
                <Link className="account-link" href="/dashboard" aria-label="Kelas saya">
                  <BookOpen size={18} aria-hidden="true" />
                  <span>Kelas saya</span>
                </Link>
                {staff && (
                  <Link className="staff-link" href="/pengajar">
                    Studio
                  </Link>
                )}
                <form action="/auth/signout" method="post">
                  <button className="text-button" type="submit">
                    Keluar
                  </button>
                </form>
              </>
            ) : (
              <Link className="login-link" href="/masuk">
                Masuk
              </Link>
            )}
            <MobileMenu staff={staff} />
          </div>
        </div>
      </header>
      {demo && (
        <div className="demo-banner">
          <span>DEMO</span>Kelas contoh. Pendaftaran belum dibuka.
        </div>
      )}
    </>
  );
}

export function Footer() {
  return (
    <footer className="site-footer compact-footer">
      <div className="container footer-compact-inner">
        <Brand />
        <nav className="footer-compact-links" aria-label="Informasi">
          <Link href="/tentang">Tentang</Link>
          <Link href="/dashboard">Kelas saya</Link>
          <Link href="/informasi">Bantuan &amp; kebijakan</Link>
          <Link href="/informasi#privasi">Privasi</Link>
        </nav>
        <small>© {new Date().getFullYear()} KelasWastra</small>
      </div>
    </footer>
  );
}
