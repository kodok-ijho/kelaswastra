import { NextResponse } from 'next/server';
import { sessionClient } from '@/lib/server/supabase';
import { appUrl, configured } from '@/lib/server/config';
import { safeNext } from '@/lib/domain/rules';
export async function GET(request: Request) {
  if (!configured()) return NextResponse.redirect(new URL('/masuk?error=configuration', appUrl()));
  const next = safeNext(new URL(request.url).searchParams.get('next'));
  const client = await sessionClient();
  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${appUrl()}/auth/callback`, queryParams: { prompt: 'select_account' } },
  });
  if (error || !data.url) return NextResponse.redirect(new URL('/masuk?error=oauth', appUrl()));
  const response = NextResponse.redirect(data.url);
  response.cookies.set('kw_next', next, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 600,
  });
  return response;
}
