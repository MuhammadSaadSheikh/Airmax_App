import { apiRequest } from '@/services/api/client';
import {
  fetchAllPages,
  LIST_MAX_ROWS,
  LIST_PAGE_SIZE,
} from '@/services/api/admin.live';

jest.mock('@/services/api/client', () => ({ apiRequest: jest.fn() }));

const mockedRequest = apiRequest as jest.Mock;

/** Serves `total` rows in API-sized pages, reporting the next cursor. */
function serve(total: number) {
  mockedRequest.mockImplementation(
    async (
      path: string,
      _init: unknown,
      options: { onResponseMeta: (meta: object) => void },
    ) => {
      const cursor = Number(
        new URL(`https://x${path}`).searchParams.get('cursor') ?? 0,
      );
      const end = Math.min(cursor + LIST_PAGE_SIZE, total);
      options.onResponseMeta({
        requestId: 'r',
        status: 200,
        nextCursor: end < total ? String(end) : null,
      });
      return Array.from({ length: end - cursor }, (_, index) => cursor + index);
    },
  );
}

beforeEach(() => mockedRequest.mockReset());

it('follows cursor pages past the first 100 rows', async () => {
  serve(250);
  const rows = await fetchAllPages<number>('/admin/customers');
  expect(rows).toHaveLength(250);
  expect(rows[249]).toBe(249);
  expect(mockedRequest).toHaveBeenCalledTimes(3);
  expect(mockedRequest.mock.calls[1][0]).toBe(
    '/admin/customers?limit=100&cursor=100',
  );
});

it('keeps an existing query string', async () => {
  serve(5);
  await fetchAllPages('/admin/customers?search=ali');
  expect(mockedRequest.mock.calls[0][0]).toBe(
    '/admin/customers?search=ali&limit=100',
  );
});

it('stops at the safety cap', async () => {
  serve(LIST_MAX_ROWS * 3);
  const rows = await fetchAllPages('/admin/invoices');
  expect(rows).toHaveLength(LIST_MAX_ROWS);
});
