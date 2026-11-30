import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { ApiError } from '@/lib/backend';
import { adminRequest, SESSION_COOKIE } from '@/lib/session';
import {
  allowedQueryKeys,
  allowedRoute,
  forwardedHeaders,
  requireSameOrigin,
} from '@/lib/route-security';
export const runtime = 'nodejs';
async function handle(
  request: Request,
  context: { params: Promise<{ path: string[] }> },
) {
  try {
    if (request.method !== 'GET') requireSameOrigin(request);
    const path = '/' + (await context.params).path.join('/');
    if (!allowedRoute(request.method, path))
      throw new ApiError(404, 'Route not available');
    const query = new URL(request.url).searchParams;
    const queryKeys = allowedQueryKeys(request.method, path);
    if ([...query.keys()].some(key => !queryKeys.includes(key)))
      throw new ApiError(400, 'Unsupported query');
    const id = (await cookies()).get(SESSION_COOKIE)?.value;
    if (!id) throw new ApiError(401, 'Please sign in again');
    const result = await adminRequest(
      id,
      path + (query.size ? `?${query}` : ''),
      {
        method: request.method,
        headers: forwardedHeaders(request),
        ...(request.method === 'GET'
          ? {}
          : { body: JSON.stringify(await request.json()) }),
      },
    );
    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    return NextResponse.json(
      {
        data: null,
        errors: [
          {
            message:
              error instanceof ApiError ? error.message : 'Request failed',
          },
        ],
      },
      {
        status: error instanceof ApiError ? error.status : 500,
        headers: { 'Cache-Control': 'no-store' },
      },
    );
  }
}
export { handle as GET, handle as POST, handle as PATCH };
