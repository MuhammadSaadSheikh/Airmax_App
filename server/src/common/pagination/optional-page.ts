import type { CursorPageQueryDto } from './cursor-page-query.dto';
import { decodeCursor, validatePageLimit } from './cursor-pagination';

export type OptionalPage = { take: number; cursorId?: string } | null;

/**
 * Lists that predate pagination keep returning a full array when the caller
 * sends neither limit nor cursor; sending either opts in to cursor pages.
 */
export function optionalPage(query: CursorPageQueryDto = {}): OptionalPage {
  if (query.limit === undefined && !query.cursor) return null;
  return {
    take: validatePageLimit(query.limit) + 1,
    cursorId: query.cursor ? decodeCursor(query.cursor).id : undefined,
  };
}

type PageArgs = {
  orderBy: [{ createdAt: 'desc' }, { id: 'desc' }];
  take?: number;
  cursor?: { id: string };
  skip?: number;
};

/** Prisma arguments for newest first, with id as a stable tiebreak for cursors. */
export function pageArgs(page: OptionalPage): PageArgs {
  const orderBy: PageArgs['orderBy'] = [{ createdAt: 'desc' }, { id: 'desc' }];
  if (!page) return { orderBy };
  return {
    orderBy,
    take: page.take,
    ...(page.cursorId ? { cursor: { id: page.cursorId }, skip: 1 } : {}),
  };
}
