import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { ApiError } from '@/lib/backend';
import { cookieOptions, login, logout, SESSION_COOKIE } from '@/lib/session';
import { requireSameOrigin } from '@/lib/route-security';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const body = await request.json();
    if (
      typeof body.identifier !== 'string' ||
      typeof body.password !== 'string' ||
      body.identifier.length > 254 ||
      body.password.length > 128
    )
      throw new ApiError(400, 'Enter valid credentials');
    const jar = await cookies();
    await logout(jar.get(SESSION_COOKIE)?.value).catch(() => undefined);
    const id = await login(body.identifier, body.password);
    jar.set(SESSION_COOKIE, id, cookieOptions);
    return NextResponse.json(
      { data: { authenticated: true }, meta: {} },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return failure(error);
  }
}
export async function DELETE(request: Request) {
  try {
    requireSameOrigin(request);
    const jar = await cookies();
    const id = jar.get(SESSION_COOKIE)?.value;
    jar.delete(SESSION_COOKIE);
    await logout(id);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return failure(error);
  }
}
function failure(error: unknown) {
  return NextResponse.json(
    {
      data: null,
      errors: [
        {
          message:
            error instanceof ApiError ? error.message : 'Invalid request',
        },
      ],
    },
    {
      status: error instanceof ApiError ? error.status : 400,
      headers: { 'Cache-Control': 'no-store' },
    },
  );
}
