'use client';
import { useFormStatus } from 'react-dom';
import { Loader2 } from 'lucide-react';
import { Button } from './ui/button';

export function SearchSubmit() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending && <Loader2 size={16} className="spin" aria-hidden="true" />}
      {pending ? 'Mencari…' : 'Cari kelas'}
    </Button>
  );
}
