import { randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { isTelegramBotToken, isTelegramGroupId } from '@/lib/telegram-publishing-settings';

export const telegramPublicationRuleKey = 'instance_env_publication_rule_telegram';
export const telegramPublicationCategories = { slug: { not: 'global_pro' } } satisfies Prisma.CategoryWhereInput;

export type PublicationRule = {
  revision: string;
  enabled: boolean;
  chatId: string;
  mode: 'all' | 'selected';
  categoryIds: string[];
  since: string;
};

export type PublicationSettings = {
  revision: string;
  categories: { id: string; name: string }[];
  rule: PublicationRule | null;
  paused: boolean;
  legacy: boolean;
  chatId: string;
};

type Credentials = { enabled: boolean; chatId: string; token: string; since?: string };

export async function lockTelegramPublication(tx: Pick<Prisma.TransactionClient, '$queryRaw'>) {
  await tx.$queryRaw`SELECT 1::int AS locked FROM pg_advisory_xact_lock(72416329)`;
}

export function validRoutingInput(value: unknown): value is Pick<PublicationRule, 'enabled' | 'chatId' | 'mode' | 'categoryIds' | 'revision'> {
  if (!value || typeof value !== 'object') return false;
  const rule = value as Partial<PublicationRule>;
  return typeof rule.revision === 'string' && rule.revision.length <= 36
    && typeof rule.enabled === 'boolean' && typeof rule.chatId === 'string' && rule.chatId.length <= 32
    && (rule.mode === 'all' || rule.mode === 'selected') && Array.isArray(rule.categoryIds)
    && rule.categoryIds.every(id => typeof id === 'string' && id.length > 0 && id.length <= 120);
}

export function parseTelegramRule(value: string | undefined): PublicationRule | null {
  if (value === undefined) return null;
  try {
    const rule: unknown = JSON.parse(value);
    if (validRoutingInput(rule) && 'since' in rule && typeof rule.since === 'string' && Number.isFinite(Date.parse(rule.since))) {
      return { ...rule, since: rule.since };
    }
  } catch {
    // Повреждённая настройка приостанавливает отправку.
  }
  return null;
}

export async function readTelegramRouting(db: Pick<Prisma.TransactionClient, 'setting'>) {
  const saved = await db.setting.findUnique({ where: { key: telegramPublicationRuleKey }, select: { value: true } });
  return { rule: parseTelegramRule(saved?.value), legacy: !saved };
}

export function telegramRoutingStatus(context: Awaited<ReturnType<typeof readTelegramRouting>>, config: Credentials) {
  const { rule } = context;
  const ready = isTelegramBotToken(config.token) && isTelegramGroupId(config.chatId);
  const legacy = context.legacy && config.enabled;
  const enabled = ready && (rule
    ? rule.enabled && rule.chatId === config.chatId
    : legacy && Boolean(config.since && Number.isFinite(Date.parse(config.since))));
  const paused = !enabled && (legacy || Boolean(rule?.enabled) || (!rule && !context.legacy));
  return { enabled, paused, legacy };
}

export function telegramPublicationFilter(context: Awaited<ReturnType<typeof readTelegramRouting>>, config: Credentials): Prisma.LeadWhereInput | null {
  if (!telegramRoutingStatus(context, config).enabled) return null;
  const { rule } = context;
  if (!rule) return { createdAt: { gte: new Date(config.since!) } };

  return {
    createdAt: { gte: new Date(rule.since) },
    category: { is: telegramPublicationCategories },
    ...(rule.mode === 'selected' ? { categoryId: { in: rule.categoryIds } } : {}),
  };
}

export function nextTelegramRule(input: Pick<PublicationRule, 'chatId' | 'enabled' | 'mode' | 'categoryIds'>, previous: PublicationRule | null, now: Date): PublicationRule {
  const categoryIds = input.mode === 'selected' ? [...new Set(input.categoryIds)].sort() : [];
  if (previous && previous.chatId === input.chatId && previous.enabled === input.enabled && previous.mode === input.mode
    && previous.categoryIds.length === categoryIds.length && previous.categoryIds.every((id, index) => id === categoryIds[index])) return previous;
  return { ...input, categoryIds, revision: randomUUID(), since: now.toISOString() };
}

export async function writeTelegramRule(db: Pick<Prisma.TransactionClient, 'setting'>, rule: PublicationRule) {
  const key = telegramPublicationRuleKey;
  const value = JSON.stringify(rule);
  await db.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
}
