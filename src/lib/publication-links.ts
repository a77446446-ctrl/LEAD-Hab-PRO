const publicationIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function isPublicationId(value: string | null | undefined): value is string {
  return Boolean(value && publicationIdPattern.test(value));
}

export function publicationPath(id: string, listen = false): string {
  const params = new URLSearchParams({ lead: id });
  if (listen) params.set('listen', '1');
  return `/dashboard?${params}`;
}
