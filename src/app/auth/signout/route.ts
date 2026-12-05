import { NextResponse } from 'next/server';
import { sessionClient } from '@/lib/server/supabase';
import { appUrl, configured } from '@/lib/server/config';
export async function POST(request: Request) {
  if (request.headers.get('origin') !== appUrl())
    return new NextResponse('Forbidden', { status: 403 });
  if (configured()) await (await sessionClient()).auth.signOut();
  return NextResponse.redirect(new URL('/', appUrl()), 303);
}
