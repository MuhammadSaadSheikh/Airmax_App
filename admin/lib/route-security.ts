import { ApiError } from './backend';
export function requireSameOrigin(request: Request) {
  if (request.headers.get('origin') !== new URL(request.url).origin)
    throw new ApiError(403, 'Invalid request origin');
}
const id = '[0-9a-fA-F-]{36}';
const routes: Record<string, RegExp> = {
  GET: new RegExp(
    `^/(reports/foundation|users|technicians|technicians/(service-areas|work-orders)|admin/(customers|packages|subscriptions|payments|complaints|audit)|admin/(customers|complaints)/${id}|customers/${id}/(subscriptions|invoices))$`,
  ),
  POST: new RegExp(
    `^/(admin/packages|admin/billing/run|customers|invoices|payments|subscriptions|technicians|technicians/service-areas|payments/${id}/confirm|integrations/payments/${id}/refund|complaints/${id}/assign-technician)$`,
  ),
  PATCH: new RegExp(
    `^/(admin/(packages/${id}|complaints/${id}/status)|packages/${id}/(activate|deactivate)|subscriptions/${id}/(activate|cancel|package)|payments/${id}/refund|technicians/${id}(/status)?|technicians/service-areas/${id}|work-orders/${id}/(accept|start|complete|cancel)|users/${id}/status|customers/${id}/status|invoices/${id}/(status|cancel))$`,
  ),
};
export function allowedRoute(method: string, path: string) {
  return routes[method]?.test(path) ?? false;
}
/** Query keys the proxy forwards; anything else is rejected. */
export function allowedQueryKeys(method: string, path: string): string[] {
  if (method === 'GET' && path === '/users') return ['search'];
  if (method === 'GET' && path === '/admin/customers')
    return ['cursor', 'limit', 'search'];
  return ['cursor', 'limit'];
}
const IDEMPOTENCY_KEY = /^[A-Za-z0-9:_-]{8,255}$/;
/** Only the payment-recording header is forwarded, and only when well formed. */
export function forwardedHeaders(request: Request): Record<string, string> {
  const key = request.headers.get('idempotency-key');
  if (key === null) return {};
  if (!IDEMPOTENCY_KEY.test(key))
    throw new ApiError(400, 'Invalid idempotency key');
  return { 'Idempotency-Key': key };
}
