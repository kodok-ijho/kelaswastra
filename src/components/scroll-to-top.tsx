'use client';

import { useEffect } from 'react';

export function ScrollToTop() {
  useEffect(() => {
    if (window.location.hash) return;
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    const frame = window.requestAnimationFrame(() => {
      if (!window.location.hash && window.scrollY > 0) {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  return null;
}
