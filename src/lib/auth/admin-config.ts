import 'server-only';

export function isConfiguredAdminMaxId(value: bigint | string | null | undefined): boolean {
  if (value === null || value === undefined) return false;
  const normalizedId = value.toString();
  return (process.env.ADMIN_MAX_IDS || '')
    .split(',')
    .map((value) => value.trim())
    .filter((value) => /^\d+$/.test(value))
    .some((configuredId) => configuredId === normalizedId);
}
