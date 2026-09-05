import { ApiError } from './backend';
export function requireSameOrigin(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin)
    throw new ApiError(403, 'Invalid request origin');
}
export function allowedRoute(method: string, path: string) {
  const id = '[0-9a-fA-F-]{36}';
  if (method === 'GET')
    return new RegExp(
      `^/(reports/foundation|admin/(customers|packages|subscriptions|payments|complaints|audit)|admin/(customers|complaints)/${id}|customers/${id}/(subscriptions|invoices))$`,
    ).test(path);
  if (method === 'POST') return path === '/admin/packages';
  return (
    method === 'PATCH' &&
    new RegExp(`^/admin/(packages/${id}|complaints/${id}/status)$`).test(path)
  );
}
