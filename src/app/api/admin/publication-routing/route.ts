import { NextResponse } from 'next/server';
import { adminGuard } from '@/lib/auth/admin-guard';
import { readBoundedJson } from '@/lib/bounded-json';
import { readTelegramPublishingConfig } from '@/lib/instance-config';
import { prisma } from '@/lib/prisma';
import { isSameAppOrigin } from '@/lib/same-app-origin';
import { isTelegramBotToken, isTelegramGroupId } from '@/lib/telegram-publishing-settings';
import {
  lockTelegramPublication, nextTelegramRule, readTelegramRouting, telegramPublicationCategories,
  telegramRoutingStatus, validRoutingInput, writeTelegramRule, type PublicationSettings,
} from '@/lib/telegram-publication-routing';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };

export async function GET() {
  const denied = await adminGuard();
  if (denied) return denied;
  try {
    const settings = await prisma.$transaction(async tx => {
      await lockTelegramPublication(tx);
      const [context, config, categories] = await Promise.all([
        readTelegramRouting(tx),
        readTelegramPublishingConfig(tx),
        tx.category.findMany({ where: telegramPublicationCategories, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
      ]);
      const { legacy, paused } = telegramRoutingStatus(context, config);
      return { revision: context.rule?.revision ?? '', rule: context.rule, chatId: config.chatId, categories, legacy, paused } satisfies PublicationSettings;
    });
    return NextResponse.json(settings, { headers });
  } catch {
    return NextResponse.json({ error: 'Не удалось загрузить настройки публикации.' }, { status: 503, headers });
  }
}

export async function POST(request: Request) {
  const denied = await adminGuard();
  if (denied) return denied;
  if (!isSameAppOrigin(request)) return NextResponse.json({ error: 'Запрос с другого сайта запрещён.' }, { status: 403, headers });
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    return NextResponse.json({ error: 'Ожидался JSON.' }, { status: 415, headers });
  }
  let input: unknown;
  try { input = await readBoundedJson(request, 32_768); }
  catch (error) {
    return NextResponse.json({ error: 'Некорректный запрос.' }, { status: error instanceof RangeError ? 413 : 400, headers });
  }
  if (!validRoutingInput(input)) return NextResponse.json({ error: 'Проверьте настройки публикации.' }, { status: 400, headers });
  const { chatId, enabled, mode, categoryIds } = input;

  try {
    return await prisma.$transaction(async tx => {
      await lockTelegramPublication(tx);
      const [{ rule: previous, legacy }, config] = await Promise.all([readTelegramRouting(tx), readTelegramPublishingConfig(tx)]);
      if (chatId !== config.chatId || input.revision !== (previous?.revision ?? '')) {
        return NextResponse.json({ error: 'Канал или настройки изменились. Обновите список рубрик.' }, { status: 409, headers });
      }
      if (enabled && (!isTelegramBotToken(config.token) || !isTelegramGroupId(chatId))) {
        return NextResponse.json({ error: 'Сохраните токен бота и ID канала Telegram.' }, { status: 400, headers });
      }
      const rule = nextTelegramRule({ chatId, enabled, mode, categoryIds }, previous, new Date());
      const retained = new Set(previous?.categoryIds);
      const newIds = rule.categoryIds.filter(id => !retained.has(id));
      if (newIds.length && await tx.category.count({ where: { ...telegramPublicationCategories, id: { in: newIds } } }) !== newIds.length) {
        return NextResponse.json({ error: 'Некоторые рубрики уже недоступны. Обновите список.' }, { status: 409, headers });
      }
      if (legacy || rule !== previous) await writeTelegramRule(tx, rule);
      return NextResponse.json({ rule }, { headers });
    });
  } catch {
    return NextResponse.json({ error: 'Не удалось сохранить настройки публикации.' }, { status: 503, headers });
  }
}
