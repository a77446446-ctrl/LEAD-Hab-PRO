import { NextRequest, NextResponse } from 'next/server';
import { getAppOrigin } from '@/lib/app-origin';
import { readMaxLoginConfig } from '@/lib/instance-config';
import { isPublicationId } from '@/lib/publication-links';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const lead = request.nextUrl.searchParams.get('lead');
  const listen = request.nextUrl.searchParams.get('listen') === '1';
  try {
    const { token, username } = await readMaxLoginConfig();
    if (token && username) {
      const url = new URL(`https://max.ru/${username}`);
      url.searchParams.set('startapp', isPublicationId(lead) ? `${listen ? 'listen' : 'lead'}_${lead}` : 'home');
      return NextResponse.redirect(url, 302);
    }
  } catch {
    console.error('[MAX LOGIN LINK] Не удалось прочитать настройки бота');
  }
  const login = new URL('/login', getAppOrigin(request.url));
  login.searchParams.set('error', 'max_not_configured');
  if (isPublicationId(lead)) {
    login.searchParams.set('lead', lead);
    if (listen) login.searchParams.set('listen', '1');
  }
  return NextResponse.redirect(login, 302);
}
