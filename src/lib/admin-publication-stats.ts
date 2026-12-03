import type { PrismaClient } from '@prisma/client';

export function readDailyPublicationCounts(db: Pick<PrismaClient, '$queryRaw'>, firstDay: string, lastDay: string) {
  // Текущие вакансии и история удалений читаются в одном снимке базы.
  return db.$queryRaw<{ day: string; count: number }[]>`
    WITH live AS (
      SELECT ("createdAt" + INTERVAL '3 hours')::date AS "day", COUNT(*)::int AS "count"
      FROM "Lead"
      WHERE "createdAt" >= ${firstDay}::date::timestamp - INTERVAL '3 hours'
        AND "createdAt" < (${lastDay}::date + 1)::timestamp - INTERVAL '3 hours'
        AND "duplicateOfId" IS NULL AND status <> 'SPAM' AND "moderationReason" IS NULL
      GROUP BY 1
    ), totals AS (
      SELECT "day", "count" FROM live
      UNION ALL
      SELECT "day", "count" FROM "DailyPublicationHistory"
      WHERE "day" BETWEEN ${firstDay}::date AND ${lastDay}::date
    )
    SELECT to_char("day", 'YYYY-MM-DD') AS "day", SUM("count")::int AS "count"
    FROM totals GROUP BY "day" ORDER BY "day"
  `;
}
