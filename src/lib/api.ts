export class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }
export async function api<T = any>(method: string, path: string, body?: unknown, raw?: string): Promise<T> {
  let r: Response;
  try { r = await fetch(`/api${path}`, { method, headers: body === undefined ? {} : { 'content-type': raw ?? 'application/json' }, body: body === undefined ? undefined : raw ? (body as Blob) : JSON.stringify(body) }); } catch { throw new ApiError(0, 'You seem to be offline. Check your internet and try again.'); }
  const j = await r.json().catch(() => null);
  if (!r.ok || j === null) throw new ApiError(r.status, j?.error ?? 'The server did not answer properly. Please try again.');
  return j as T;
}
export const why = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');
