import type { Prisma } from '@prisma/client';
import type { MaxPublication } from '@/lib/admin-category-publication';
import { sameMaxPublication } from '@/lib/admin-category-publication';
import { readBoundedJson } from '@/lib/bounded-json';
import { isSameAppOrigin } from '@/lib/same-app-origin';
import { NextResponse } from 'next/server';
import { adminGuard } from '@/lib/auth/admin-guard';
import { prisma } from '@/lib/prisma';
import { normalizeMaxNumericId } from '@/lib/max-bot';
import { rublesToKopecks } from '@/lib/money';

export const dynamic = 'force-dynamic';

const PAYMENT_MODES = new Set(['LEAD', 'SUB', 'SUBSCRIPTION', 'PRO', 'HYBRID']);
const SHOWCASE_KINDS = new Set(['PUBLIC', 'PRIVATE']);

function parseMoney(value: unknown, field: string): number {
  const amount = typeof value === 'number' ? value : Number(value ?? 0);
  if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000) {
    throw new Error(`Поле «${field}» содержит некорректную сумму`);
  }
  return rublesToKopecks(amount);
}

function optionalText(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized ? normalized.slice(0, maxLength) : null;
}

function normalizeImageUrl(value: unknown): string | null {
  const imageUrl = optionalText(value, 2_048);
  if (!imageUrl) return null;
  if (imageUrl.startsWith('/') && !imageUrl.startsWith('//')) return imageUrl;
  try {
    const parsed = new URL(imageUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.toString();
  } catch {
    // Обрабатывается общей ошибкой ниже.
  }
  throw new Error('Некорректный URL изображения');
}

function getPrismaCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('code' in error)) return undefined;
  return typeof error.code === 'string' ? error.code : undefined;
}

function parsePublication(input: unknown, allowMissingChannel = false): MaxPublication | null {
  if (!input || typeof input !== 'object') return null;
  const data = input as Partial<MaxPublication>;
  const showcaseChatId = normalizeMaxNumericId(data.showcaseChatId);
  if (typeof data.showcaseEnabled !== 'boolean'
    || (data.showcaseKind !== 'PUBLIC' && data.showcaseKind !== 'PRIVATE')
    || (data.showcaseChatId !== null && !showcaseChatId)
    || (data.showcaseEnabled && !showcaseChatId && !allowMissingChannel)) return null;
  return { showcaseEnabled: data.showcaseEnabled, showcaseChatId, showcaseKind: data.showcaseKind };
}

async function queueCategoryShowcase(tx: Prisma.TransactionClient, id: string, publication: MaxPublication, previousChatId: string | null) {
  const { showcaseEnabled, showcaseChatId } = publication;
  if (showcaseEnabled && showcaseChatId) {
    if (previousChatId && previousChatId !== showcaseChatId) {
      await tx.botDelivery.updateMany({
        where: {
          kind: 'LEAD_TEASER_CHANNEL',
          recipientType: 'CHAT',
          recipientId: { not: showcaseChatId },
          status: { in: ['PENDING', 'RETRY', 'FAILED'] },
          lead: { is: { categoryId: id, status: 'NEW', deletedAt: null, duplicateOfId: null } },
        },
        data: {
          status: 'SKIPPED',
          lockedAt: null,
          lastError: 'Канал публикации категории изменён',
        },
      });
    }

    await tx.botDelivery.updateMany({
      where: {
        kind: 'LEAD_TEASER_CHANNEL',
        recipientType: 'CHAT',
        recipientId: showcaseChatId,
        OR: [
          { status: { in: ['PENDING', 'RETRY', 'FAILED'] } },
          { status: 'SKIPPED', lastError: { in: ['Канал публикации категории изменён', 'Публикация категории в этом канале отключена'] } },
        ],
        lead: { is: { categoryId: id, status: 'NEW', deletedAt: null, duplicateOfId: null } },
      },
      data: {
        status: 'RETRY',
        attempts: 0,
        availableAt: new Date(),
        lockedAt: null,
        lastError: null,
      },
    });

    const leads = await tx.lead.findMany({
      where: { categoryId: id, status: 'NEW', deletedAt: null, duplicateOfId: null },
      select: { id: true },
    });
    for (let offset = 0; offset < leads.length; offset += 500) {
      await tx.botDelivery.createMany({
        data: leads.slice(offset, offset + 500).map((lead) => ({
          kind: 'LEAD_TEASER_CHANNEL',
          deduplicationKey: `lead-channel:${lead.id}:${showcaseChatId}`,
          recipientType: 'CHAT',
          recipientId: showcaseChatId,
          leadId: lead.id,
        })),
        skipDuplicates: true,
      });
    }
  }
}

export async function PATCH(request: Request) {
  const denied = await adminGuard();
  if (denied) return denied;
  if (!isSameAppOrigin(request)) return NextResponse.json({ error: 'Запрос с другого сайта запрещён' }, { status: 403 });

  try {
    const data = await readBoundedJson(request, 4096) as { id?: unknown; publication?: unknown; expected?: unknown } | null;
    const id = optionalText(data?.id, 100);
    const publication = parsePublication(data?.publication);
    const expected = parsePublication(data?.expected, true);
    if (!id || !publication || !expected) {
      return NextResponse.json({ error: 'Укажите категорию и корректные параметры публикации MAX' }, { status: 400 });
    }
    const result = await prisma.$transaction(async tx => {
      const current = await tx.category.findUnique({ where: { id } });
      if (!current || current.slug === 'global_pro') return { status: 404 };
      if (sameMaxPublication(current, publication)) return { status: 200, category: current };
      if (!sameMaxPublication(current, expected)) return { status: 409, category: current };
      if (publication.showcaseEnabled && publication.showcaseChatId) {
        const channel = await tx.maxBotChat.findUnique({ where: { chatId: publication.showcaseChatId }, select: { active: true } });
        if (!channel?.active) return { status: 422 };
      }
      const updated = await tx.category.updateMany({ where: { id, ...expected }, data: publication });
      const category = await tx.category.findUnique({ where: { id } });
      if (!updated.count) {
        return { status: category && sameMaxPublication(category, publication) ? 200 : 409, category };
      }
      await queueCategoryShowcase(tx, id, publication, expected.showcaseChatId);
      return { status: 200, category };
    }, { timeout: 30_000 });

    if (result.status === 200) return NextResponse.json(result.category);
    if (result.status === 409) return NextResponse.json({ error: 'Настройки категории изменились', category: result.category }, { status: 409 });
    if (result.status === 422) return NextResponse.json({ error: 'Бот ещё не обнаружен в выбранном MAX-канале' }, { status: 422 });
    return NextResponse.json({ error: 'Категория не найдена' }, { status: 404 });
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof RangeError) {
      return NextResponse.json({ error: 'Некорректный запрос настройки публикации MAX' }, { status: 400 });
    }
    console.error('[ADMIN MAX PUBLICATION]', error);
    return NextResponse.json({ error: 'Не удалось сохранить публикацию MAX' }, { status: 500 });
  }
}

export async function GET() {
  const denied = await adminGuard();
  if (denied) return denied;

  try {
    return NextResponse.json(await prisma.category.findMany({ orderBy: { name: 'asc' } }));
  } catch (error) {
    console.error('[ADMIN CATEGORY GET]', error);
    return NextResponse.json({ error: 'Не удалось загрузить категории' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const denied = await adminGuard();
  if (denied) return denied;

  try {
    const parsedBody = await request.json() as unknown;
    if (typeof parsedBody !== 'object' || parsedBody === null || Array.isArray(parsedBody)) {
      return NextResponse.json({ error: 'Некорректное тело запроса' }, { status: 400 });
    }
    const data = parsedBody as Record<string, unknown>;
    const id = optionalText(data.id, 100);
    const name = optionalText(data.name, 100);
    if (!name) return NextResponse.json({ error: 'Название категории обязательно' }, { status: 400 });

    const paymentMode = typeof data.paymentMode === 'string' ? data.paymentMode.toUpperCase() : 'LEAD';
    if (!PAYMENT_MODES.has(paymentMode)) {
      return NextResponse.json({ error: 'Некорректный режим оплаты' }, { status: 400 });
    }

    const ttlMinutes = Number(data.ttlMinutes ?? 1_440);
    if (!Number.isInteger(ttlMinutes) || ttlMinutes < 1 || ttlMinutes > 525_600) {
      return NextResponse.json({ error: 'TTL должен быть от 1 до 525600 минут' }, { status: 400 });
    }

    const showcaseEnabled = data.showcaseEnabled === true;
    const showcaseChatId = normalizeMaxNumericId(data.showcaseChatId);
    if (showcaseEnabled && !showcaseChatId) {
      return NextResponse.json({ error: 'Для витрины нужен корректный числовой chat_id MAX' }, { status: 400 });
    }
    if (showcaseEnabled && showcaseChatId) {
      const knownChat = await prisma.maxBotChat.findUnique({
        where: { chatId: showcaseChatId },
        select: { active: true },
      });
      if (!knownChat?.active) {
        return NextResponse.json({ error: 'Бот не обнаружен в выбранном MAX-чате. Добавьте бота и дождитесь webhook bot_added' }, { status: 409 });
      }
    }

    const showcaseKind = typeof data.showcaseKind === 'string' ? data.showcaseKind.toUpperCase() : 'PUBLIC';
    if (!SHOWCASE_KINDS.has(showcaseKind)) {
      return NextResponse.json({ error: 'Некорректный тип канала-витрины' }, { status: 400 });
    }
    const publication = ['showcaseEnabled', 'showcaseChatId', 'showcaseKind'].some(key => key in data)
      ? { showcaseChatId, showcaseEnabled, showcaseKind } as MaxPublication : null;
    const payload = {
      name,
      leadPrice: parseMoney(data.leadPrice, 'Цена лида'),
      subscriptionPrice: parseMoney(data.subscriptionPrice, 'Цена подписки'),
      paymentMode,
      active: typeof data.active === 'boolean' ? data.active : true,
      plusKeywords: optionalText(data.plusKeywords, 5_000),
      minusKeywords: optionalText(data.minusKeywords, 5_000),
      ttlMinutes,
      imageUrl: normalizeImageUrl(data.imageUrl),
      ...publication,
    };

    let category;
    if (id) {
      category = await prisma.$transaction(async (tx) => {
        const previous = await tx.category.findUnique({ where: { id }, select: { showcaseChatId: true } });

        const updated = await tx.category.update({ where: { id }, data: payload });

        if (publication) await queueCategoryShowcase(tx, id, publication, previous?.showcaseChatId ?? null);

        return updated;
      }, { timeout: 30_000 });
    } else {
      category = await prisma.category.create({
        data: {
          ...payload,
          slug: name
            .normalize('NFKD')
            .toLowerCase()
            .replace(/[^\p{L}\p{N}]+/gu, '-')
            .replace(/^-+|-+$/g, '') || `cat-${Date.now()}`,
        },
      });
    }

    return NextResponse.json(category);
  } catch (error) {
    const code = getPrismaCode(error);
    if (code === 'P2002') {
      return NextResponse.json({ error: 'Категория с таким названием или slug уже существует' }, { status: 409 });
    }
    const message = error instanceof Error ? error.message : 'Не удалось сохранить категорию';
    if (message.startsWith('Поле «') || message === 'Некорректный URL изображения') {
      return NextResponse.json({ error: message }, { status: 400 });
    }
    console.error('[ADMIN CATEGORY POST]', error);
    return NextResponse.json({ error: 'Не удалось сохранить категорию' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const denied = await adminGuard();
  if (denied) return denied;

  try {
    const id = new URL(request.url).searchParams.get('id');
    if (!id || id.length > 100) {
      return NextResponse.json({ error: 'Некорректный идентификатор категории' }, { status: 400 });
    }
    await prisma.category.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    if (getPrismaCode(error) === 'P2003') {
      return NextResponse.json({ error: 'Нельзя удалить категорию, пока к ней привязаны лиды' }, { status: 409 });
    }
    console.error('[ADMIN CATEGORY DELETE]', error);
    return NextResponse.json({ error: 'Не удалось удалить категорию' }, { status: 500 });
  }
}
