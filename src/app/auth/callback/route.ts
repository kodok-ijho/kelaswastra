import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { sessionClient } from '@/lib/server/supabase';
import { appUrl, configured } from '@/lib/server/config';
import { safeNext } from '@/lib/domain/rules';
export async function GET(request: Request) {
  const code = new URL(request.url).searchParams.get('code');
  if (configured() && code) {
    const client = await sessionClient();
    const { error } = await client.auth.exchangeCodeForSession(code);
    if (!error) {
      const jar = await cookies();
      const next = safeNext(jar.get('kw_next')?.value || null);
      const response = NextResponse.redirect(new URL(next, appUrl()));
      response.cookies.delete('kw_next');
      return response;
    }
  }
  return NextResponse.redirect(new URL('/masuk?error=oauth', appUrl()));
}
