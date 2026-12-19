'use client';

import { useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { Menu, X } from 'lucide-react';

export function MobileMenu({ staff }: { staff: boolean }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  return (
    <div className="mobile-menu" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="mobile-menu-trigger"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? 'Tutup menu navigasi' : 'Buka menu navigasi'}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
        <span>Menu</span>
      </button>
      {open && (
        <nav id={panelId} className="mobile-menu-panel" aria-label="Navigasi ponsel">
          <Link href="/kelas" onClick={() => setOpen(false)}>
            Katalog kelas
          </Link>
          <Link href="/dashboard" onClick={() => setOpen(false)}>
            Kelas saya
          </Link>
          {staff && (
            <Link href="/pengajar" onClick={() => setOpen(false)}>
              Studio pengajar
            </Link>
          )}
          <Link href="/tentang" onClick={() => setOpen(false)}>
            Tentang KelasWastra
          </Link>
          <Link href="/informasi" onClick={() => setOpen(false)}>
            Bantuan &amp; kebijakan
          </Link>
        </nav>
      )}
    </div>
  );
}
