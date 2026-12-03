import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { AuthenticationError, requireCurrentUser } from '@/lib/auth/current-user';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const user = await requireCurrentUser();
    const userId = user.id;

    const totals = await prisma.purchase.aggregate({
      where: { userId },
      _count: { _all: true },
      _sum: { price: true },
    });

    return NextResponse.json({
      purchasedLeads: totals._count._all,
      totalSpent: totals._sum.price ?? 0,
    });
  } catch (error) {
    if (error instanceof AuthenticationError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    return NextResponse.json({ error: 'Не удалось загрузить показатели профиля' }, { status: 500 });
  }
}
