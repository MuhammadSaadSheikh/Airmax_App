import { NextRequest, NextResponse } from 'next/server';
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path === '/login' || path.startsWith('/api/')) return NextResponse.next();
  if (!request.cookies.has('airmax_session'))
    return NextResponse.redirect(new URL('/login', request.url));
  return NextResponse.next();
}
export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
