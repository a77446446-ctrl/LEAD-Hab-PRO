import 'server-only';


const ALLOWED_URLS = new Set([
  'https://oauth.telegram.org/token',
  'https://oauth.telegram.org/.well-known/jwks.json',
]);

interface TelegramRequestOptions {
  method?: 'GET' | 'POST';
  headers?: Record<string, string>;
  body?: URLSearchParams;
  signal?: AbortSignal;
  cache?: 'no-store';
}

export async function fetchTelegram(
  url: string,
  options: TelegramRequestOptions = {},
): Promise<Pick<Response, 'ok' | 'status' | 'json'>> {
  if (!ALLOWED_URLS.has(url)) throw new Error('Недопустимый адрес запроса Telegram');

  const request = {
    ...options,
    signal: options.signal ?? AbortSignal.timeout(20_000),
    redirect: 'error' as const,
  };
  try {
    return await fetch(url, request);
  } catch {
    throw new Error('Не удалось соединиться с Telegram.');
  }
}
