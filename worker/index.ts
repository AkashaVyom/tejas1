import { Bad } from '../shared/clean';
import type { Deck, Role, User } from '../shared/types';
import { ai } from './ai';
import type { Visitor } from './deck';
import { directory, Fail, readFail, room, token, type Env } from './util';

export { Directory } from './directory';
export { DeckRoom } from './deck';
export { Hasher } from './hasher';

const HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin' };
const send = (data: unknown, status = 200, more: Record<string, string> = {}) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...HEADERS, ...more } });
const COOKIE = 'tejas_session';
const cookie = (url: URL, value: string, age: number) => ({ 'set-cookie': `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${url.protocol === 'https:' ? '; Secure' : ''}` });
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/;

type Body = Record<string, unknown>;
const text = (b: Body, k: string, max: number) => (typeof b[k] === 'string' ? (b[k] as string).trim().slice(0, max) : '');
const mail = (b: Body) => { const e = text(b, 'email', 200).toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new Fail(400, 'Please write a valid email address.'); return e; };
const secret = (b: Body, k = 'password') => { const p = typeof b[k] === 'string' ? (b[k] as string) : ''; if (p.length < 8 || p.length > 200) throw new Fail(400, 'The password needs at least 8 characters.'); return p; };
const shareRole = (v: unknown): Role => { if (v === 'viewer' || v === 'commenter' || v === 'editor') return v; throw new Fail(400, 'Choose what they may do.'); };

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    try { return await route(req, env, url); } catch (e) {
      if (e instanceof Bad) return send({ error: e.message }, 400);
      const [status, message] = readFail(e); if (status === 500) console.error(e);
      return send({ error: message }, status);
    }
  },
} satisfies ExportedHandler<Env>;

async function route(req: Request, env: Env, url: URL): Promise<Response> {
  const dir = directory(env), path = url.pathname.slice(5).split('/').filter(Boolean), m = req.method, is = (method: string, ...p: string[]) => m === method && path.length === p.length && p.every((x, i) => x === '*' || x === path[i]);
  const ip = req.headers.get('cf-connecting-ip') ?? 'local', socket = req.headers.get('upgrade')?.toLowerCase() === 'websocket';

  if (is('GET', 'health')) return send({ ok: true, app: 'tejas', ai: !!(env.AI || env.AI_URL), signups: env.SIGNUPS !== 'closed' });
  if (is('GET', 'files', '*', '*')) {
    // file names are long and random, so knowing one is the permission to see it, like a shared photo link
    if (!/^[\w-]{1,48}$/.test(path[1]) || !/^[\w-]{20,64}$/.test(path[2])) return new Response('Not found', { status: 404 });
    const f = await room(env, path[1]).getFile(path[2]);
    return f ? new Response(f.data, { headers: { 'content-type': f.type, 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" } }) : new Response('Not found', { status: 404 });
  }

  // changes and live connections are only taken from this site itself
  if (m !== 'GET' || socket) {
    const from = req.headers.get('origin'); let ok = false;
    if (from) { try { const o = new URL(from); ok = o.host === url.host || o.host === req.headers.get('host') || (LOCAL.test(o.hostname) && LOCAL.test(url.hostname)); } catch { /* not an address */ } }
    if (!ok) throw new Fail(403, 'This request did not come from Tejas.');
  }
  const session = /(?:^|;\s*)tejas_session=([a-z0-9]{20,80})/.exec(req.headers.get('cookie') ?? '')?.[1];
  const me = session ? await dir.who(session) : null;
  const user = (): User => { if (!me) throw new Fail(401, 'Please log in first.'); return me; };
  const body = async (max = 200_000): Promise<Body> => { const t = await req.text(); if (t.length > max) throw new Fail(413, 'That is too big.'); try { const b = t ? JSON.parse(t) : {}; if (b && typeof b === 'object' && !Array.isArray(b)) return b as Body; } catch { /* below */ } throw new Fail(400, 'That request could not be read.'); };
  const connect = (deck: string, v: Visitor) => { const h = new Headers(req.headers); h.set('x-visitor', encodeURIComponent(JSON.stringify(v))); return room(env, deck).fetch(new Request(url, { headers: h })); };

  /* live audience */
  if (path[0] === 'live' && /^\d{6}$/.test(path[1] ?? '') && m === 'GET') {
    const deck = await dir.findCode(path[1], ip);
    if (path[2] === 'ws' && socket) return connect(deck, { uid: null, name: '', role: 'viewer', live: true });
    if (path.length === 2) return send({ ok: true });
  }

  /* accounts */
  if (is('GET', 'me')) return send({ user: me });
  if (is('POST', 'auth', 'register')) { const b = await body(), name = text(b, 'name', 60); if (!name) throw new Fail(400, 'Please write your name.'); const r = await dir.register(name, mail(b), secret(b), ip); return send({ user: r.user }, 201, cookie(url, r.token, 2_592_000)); }
  if (is('POST', 'auth', 'login')) { const b = await body(); const r = await dir.login(mail(b), typeof b.password === 'string' ? b.password.slice(0, 200) : '', ip); return send({ user: r.user }, 200, cookie(url, r.token, 2_592_000)); }
  if (is('POST', 'auth', 'recover')) { const b = await body(); const r = await dir.recover(mail(b), text(b, 'code', 60), secret(b), ip); return send({ user: r.user }, 200, cookie(url, r.token, 2_592_000)); }
  if (is('POST', 'auth', 'logout')) { if (session) await dir.logout(session); return send({ ok: true }, 200, cookie(url, '', 0)); }
  if (is('PATCH', 'me')) { const name = text(await body(), 'name', 60); if (!name) throw new Fail(400, 'Please write your name.'); await dir.rename(user().id, name); return send({ ok: true }); }
  if (is('POST', 'me', 'password')) { const b = await body(); await dir.changePassword(user().id, String(b.now ?? ''), secret(b), session!); return send({ ok: true }); }
  if (is('POST', 'me', 'recovery')) return send({ code: await dir.newRecovery(user().id, String((await body()).password ?? '')) });
  if (is('POST', 'me', 'delete')) { await dir.removeAccount(user().id, String((await body()).password ?? '')); return send({ ok: true }, 200, cookie(url, '', 0)); }

  if (is('POST', 'ai')) {
    const u = user(), b = await body(); await dir.limit(`ai:${u.id}`, Math.max(1, Number(env.AI_DAILY) || 30), 86_400_000, 'You have used all your AI for today. It is back tomorrow.');
    return send(await ai(env, b));
  }

  /* decks */
  if (is('GET', 'decks')) return send({ decks: await dir.list(user().id) });
  if (is('POST', 'decks')) {
    const u = user(), b = await body(12_000_000), id = token(16); await dir.create(u.id, id);
    try { await room(env, id).create(id, b.deck as Deck); } catch (e) { await dir.remove(u.id, id); throw e; }
    return send({ id }, 201);
  }
  if (is('GET', 'open', '*')) return send(await dir.openLink(me?.id ?? null, path[1]));

  if (path[0] === 'decks' && /^[\w-]{1,48}$/.test(path[1] ?? '')) {
    const id = path[1], r = room(env, id), link = url.searchParams.get('k');
    if (is('GET', 'decks', '*', 'ws') && socket) {
      const role = await dir.access(me?.id ?? null, id, link); if (!role) throw new Fail(404, 'This deck does not exist, or it is not shared with you.');
      return connect(id, { uid: me?.id ?? null, name: me?.name ?? 'Guest', role, ...(link ? { link: true } : {}) });
    }
    const u = user(), need = (role: Role) => dir.require(u.id, id, role);
    if (is('GET', 'decks', '*')) { const role = await need('viewer'); return send({ role, deck: await r.read(role) }); }
    if (is('PATCH', 'decks', '*')) {
      const b = await body();
      if (b.title !== undefined) { await need('editor'); const title = text(b, 'title', 200); if (!title) throw new Fail(400, 'Please write a name.'); await r.change([{ o: 'deck', p: { title } }], u.name); await dir.retitle(id, title); }
      if (b.star !== undefined || b.folder !== undefined) await dir.mark(u.id, id, { ...(b.star !== undefined ? { star: !!b.star } : {}), ...(b.folder !== undefined ? { folder: text(b, 'folder', 60) } : {}) });
      if (b.trashed !== undefined) await dir.trash(u.id, id, !!b.trashed);
      return send({ ok: true });
    }
    if (is('PUT', 'decks', '*')) { await need('editor'); const b = await body(12_000_000); await r.replace(b.deck as Deck, u.name, !b.fresh); return send({ ok: true }); }
    if (is('DELETE', 'decks', '*')) { await dir.remove(u.id, id); return send({ ok: true }); }
    if (is('POST', 'decks', '*', 'copy')) {
      const role = await need('viewer'); const deck = await r.read(role), copy = token(16); await dir.create(u.id, copy); const to = room(env, copy);
      try {
        let json = JSON.stringify({ ...deck, title: `${deck.title.slice(0, 190)} (copy)` });
        for (const f of new Set([...json.matchAll(/\/api\/files\/([\w-]+)\/([\w-]+)/g)].map((x) => `${x[1]}/${x[2]}`))) { const [d, x] = f.split('/'); const file = await room(env, d).getFile(x); if (file) json = json.replaceAll(`/api/files/${f}`, `/api/files/${copy}/${await to.putFile(file.type, file.data)}`); }
        await to.create(copy, JSON.parse(json) as Deck);
      } catch (e) { await dir.remove(u.id, copy); throw e; }
      return send({ id: copy }, 201);
    }
    if (is('POST', 'decks', '*', 'files')) {
      await need('editor'); const type = req.headers.get('content-type') ?? ''; if (!/^image\/(png|jpeg|webp|gif|avif)$/.test(type)) throw new Fail(415, 'Only PNG, JPG, WebP, GIF and AVIF pictures work here.');
      if (Number(req.headers.get('content-length') ?? 0) > 8_000_000) throw new Fail(413, 'This picture is too big. 8 MB is the most.');
      const data = await req.arrayBuffer(); if (data.byteLength > 8_000_000) throw new Fail(413, 'This picture is too big. 8 MB is the most.');
      if (!looksLikeImage(new Uint8Array(data))) throw new Fail(415, 'This file is not a picture.');
      return send({ src: `/api/files/${id}/${await r.putFile(type, data)}` }, 201);
    }
    if (path[2] === 'share') {
      if (is('GET', 'decks', '*', 'share')) return send(await dir.sharing(u.id, id));
      if (is('POST', 'decks', '*', 'share')) { const b = await body(); await dir.invite(u.id, id, mail(b), shareRole(b.role)); await r.kick('link'); return send(await dir.sharing(u.id, id)); }
      if (is('PUT', 'decks', '*', 'share')) { const b = await body(); await dir.setLink(u.id, id, b.role === null ? null : shareRole(b.role), !!b.fresh); return send(await dir.sharing(u.id, id)); }
      if (is('PATCH', 'decks', '*', 'share')) { const b = await body(); await dir.setRole(u.id, id, text(b, 'user', 48), b.role === null ? null : shareRole(b.role)); return send({ ok: true }); }
    }
    if (is('GET', 'decks', '*', 'versions')) { await need('editor'); return send({ versions: await r.versions() }); }
    if (is('POST', 'decks', '*', 'versions')) { await need('editor'); return send({ id: await r.saveVersion(text(await body(), 'label', 120), u.name) }, 201); }
    if (is('GET', 'decks', '*', 'versions', '*')) { await need('editor'); return send({ deck: await r.version(path[3]) }); }
    if (is('POST', 'decks', '*', 'versions', '*')) { await need('editor'); await r.restore(path[3], u.name); return send({ ok: true }); }
  }
  throw new Fail(404, 'There is nothing at this address.');
}

function looksLikeImage(b: Uint8Array) {
  const at = (i: number, s: string) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  return (b[0] === 0x89 && at(1, 'PNG')) || (b[0] === 0xff && b[1] === 0xd8) || at(0, 'GIF8') || (at(0, 'RIFF') && at(8, 'WEBP')) || at(4, 'ftyp');
}
