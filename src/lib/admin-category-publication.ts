export type MaxPublication = {
  showcaseEnabled: boolean;
  showcaseChatId: string | null;
  showcaseKind: 'PUBLIC' | 'PRIVATE';
};

export type AdminCategoryWithPublication = MaxPublication & { id: string; name: string; slug: string };

export function maxPublicationOf(category: MaxPublication): MaxPublication {
  return {
    showcaseEnabled: category.showcaseEnabled,
    showcaseChatId: category.showcaseChatId || null,
    showcaseKind: category.showcaseKind,
  };
}

export function sameMaxPublication(left: Omit<MaxPublication, 'showcaseKind'> & { showcaseKind: string }, right: MaxPublication): boolean {
  return left.showcaseEnabled === right.showcaseEnabled
    && left.showcaseChatId === right.showcaseChatId
    && left.showcaseKind === right.showcaseKind;
}

const categoryUrl = '/api/admin/category';

export async function readAdminCategories<T extends AdminCategoryWithPublication>(signal?: AbortSignal): Promise<T[]> {
  const response = await fetch(categoryUrl, { cache: 'no-store', signal });
  const data = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(data)) throw new Error(data?.error || 'Не удалось загрузить категории');
  return data;
}

export async function saveMaxPublication(category: AdminCategoryWithPublication, draft: MaxPublication) {
  const response = await fetch(categoryUrl, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: category.id, expected: maxPublicationOf(category), publication: draft }),
  });
  const result = await response.json().catch(() => null);
  if (response.status === 409 && result?.category) {
    return { updated: result.category as AdminCategoryWithPublication, conflict: true };
  }
  if (!response.ok || !result) throw new Error(result?.error || 'Не удалось сохранить публикацию MAX');
  return { updated: result as AdminCategoryWithPublication, conflict: false };
}
