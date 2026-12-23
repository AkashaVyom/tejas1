import assert from 'node:assert/strict';
import test from 'node:test';
import WebSocket from 'ws';

const U = process.env.TEJAS; let n = 0;
const call = async (who, method, path, body, more = {}) => {
  const raw = body instanceof Uint8Array; const r = await fetch(`${U}/api${path}`, { method, headers: { origin: U, ...(who?.cookie ? { cookie: who.cookie } : {}), ...(body && !raw ? { 'content-type': 'application/json' } : {}), ...more }, body: raw ? body : body && JSON.stringify(body) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { s: r.status, j, h: r.headers };
};
const person = async (name) => { const email = `${name.toLowerCase()}${Date.now()}${n++}@example.com`; const r = await call(null, 'POST', '/auth/register', { name, email, password: 'password-123' }); assert.equal(r.s, 201, JSON.stringify(r.j)); return { name, email, id: r.j.user.id, cookie: r.h.get('set-cookie').split(';')[0] }; };
const T = { ps: [{ r: [{ t: 'Hello' }] }], font: '@body', size: 24, color: '@text' };
const slide = (id, items = []) => ({ id, items, anims: [], notes: 'secret notes' });
const text = (id) => ({ id, type: 'text', x: 10, y: 10, w: 300, h: 80, text: T });
const deck = (title = 'My deck') => ({ v: 2, title, w: 1280, h: 720, theme: {}, footer: {}, slides: [slide('s1', [text('t1')]), slide('s2')] });
const make = async (who, d = deck()) => { const r = await call(who, 'POST', '/decks', { deck: d }); assert.equal(r.s, 201, JSON.stringify(r.j)); return r.j.id; };
/** A connection that remembers what it was told. */
const join = (who, path, cid) => new Promise((ok, no) => {
  const w = new WebSocket(`${U.replace('http', 'ws')}/api${path}${cid ? `${path.includes('?') ? '&' : '?'}cid=${cid}` : ''}`, { headers: { origin: U, ...(who ? { cookie: who.cookie } : {}) } }); const got = []; let wake = () => {};
  const c = { got, send: (m) => w.send(JSON.stringify(m)), close: () => w.close(), closed: new Promise((f) => w.on('close', (code) => f(code))), next: async (t, pick = () => true) => { for (let i = 0; i < 80; i++) { const k = got.findIndex((m) => m.t === t && pick(m)); if (k >= 0) return got.splice(k, 1)[0]; await new Promise((f) => { wake = f; setTimeout(f, 100); }); } throw new Error(`no "${t}" message; got ${got.map((m) => m.t)}`); } };
  w.on('message', (d) => { got.push(JSON.parse(d)); wake(); }); w.on('open', () => ok(c)); w.on('error', no); w.on('unexpected-response', (_q, r) => no(new Error(`status ${r.statusCode}`)));
});
const get = async (who, id) => (await call(who, 'GET', `/decks/${id}`)).j.deck;

test('accounts: sign up, log in, wrong password, log out, recovery code', async () => {
  const a = await person('Asha'); assert.equal((await call(a, 'GET', '/me')).j.user.name, 'Asha');
  assert.equal((await call(null, 'POST', '/auth/register', { name: 'x', email: a.email, password: 'password-123' })).s, 409);
  assert.equal((await call(null, 'POST', '/auth/register', { name: 'x', email: 'a@b.co', password: 'short' })).s, 400);
  const bad = await call(null, 'POST', '/auth/login', { email: a.email, password: 'nope-nope' }), none = await call(null, 'POST', '/auth/login', { email: 'nobody@example.com', password: 'nope-nope' });
  assert.equal(bad.s, 401); assert.deepEqual(bad.j, none.j);
  const { code } = (await call(a, 'POST', '/me/recovery', { password: 'password-123' })).j; assert.match(code, /^\w{5}(-\w{5}){3}$/);
  assert.equal((await call(null, 'POST', '/auth/recover', { email: a.email, code: 'wrong', password: 'new-password-1' })).s, 403);
  assert.equal((await call(null, 'POST', '/auth/recover', { email: a.email, code, password: 'new-password-1' })).s, 200);
  assert.equal((await call(a, 'GET', '/me')).j.user, null, 'old sessions end after recovery');
  const r = await call(null, 'POST', '/auth/login', { email: a.email, password: 'new-password-1' }); assert.equal(r.s, 200); assert.match(r.h.get('set-cookie'), /HttpOnly; SameSite=Lax/);
  const b = { cookie: r.h.get('set-cookie').split(';')[0] }; await call(b, 'POST', '/auth/logout'); assert.equal((await call(b, 'GET', '/me')).j.user, null);
});
test('login tries are limited', async () => { const a = await person('Limit'); let s; for (let i = 0; i < 12; i++) s = (await call(null, 'POST', '/auth/login', { email: a.email, password: 'wrong-one' })).s; assert.equal(s, 429); });
test('requests from other websites are refused', async () => { const a = await person('Site'); assert.equal((await call(a, 'POST', '/decks', { deck: deck() }, { origin: 'https://evil.example' })).s, 403); assert.equal((await call(null, 'GET', '/decks')).s, 401); });

test('a deck is saved, listed with its first slide, renamed, copied, binned and deleted', async () => {
  const a = await person('Dev'), b = await person('Other'), id = await make(a);
  let [row] = (await call(a, 'GET', '/decks')).j.decks; assert.equal(row.title, 'My deck'); assert.equal(row.count, 2); assert.equal(row.cover.slide.items[0].id, 't1'); assert.equal(row.cover.slide.notes, undefined);
  assert.equal((await call(b, 'GET', `/decks/${id}`)).s, 404); assert.equal((await call(b, 'DELETE', `/decks/${id}`)).s, 404);
  await call(a, 'PATCH', `/decks/${id}`, { title: 'New name', star: true, folder: 'Work' }); [row] = (await call(a, 'GET', '/decks')).j.decks; assert.deepEqual([row.title, row.star, row.folder], ['New name', true, 'Work']); assert.equal((await get(a, id)).title, 'New name');
  const copy = (await call(a, 'POST', `/decks/${id}/copy`)).j.id; assert.equal((await get(a, copy)).title, 'New name (copy)');
  await call(a, 'PATCH', `/decks/${id}`, { trashed: true }); assert.ok((await call(a, 'GET', '/decks')).j.decks.find((d) => d.id === id).trashed);
  assert.equal((await call(a, 'DELETE', `/decks/${id}`)).s, 200); assert.equal((await call(a, 'GET', `/decks/${id}`)).s, 404);
});
test('two people edit at once, and nothing is lost', async () => {
  const a = await person('Ann'), b = await person('Bob'), id = await make(a);
  assert.equal((await call(a, 'POST', `/decks/${id}/share`, { email: b.email, role: 'editor' })).s, 200);
  const x = await join(a, `/decks/${id}/ws`, 'tab-aaaa'), y = await join(b, `/decks/${id}/ws`, 'tab-bbbb'); await x.next('hi'); assert.equal((await y.next('hi')).role, 'editor');
  x.send({ t: 'ops', n: 1, ops: [{ o: 'i', s: 's1', id: 't1', p: { x: 500 } }] }); y.send({ t: 'ops', n: 1, ops: [{ o: 'i', s: 's1', id: 't1', p: { y: 300 } }, { o: 'i+', s: 's2', it: text('t2') }] });
  await x.next('ok'); await y.next('ok'); await x.next('ops'); await y.next('ops');
  let d = await get(a, id); assert.deepEqual([d.slides[0].items[0].x, d.slides[0].items[0].y, d.slides[1].items.length], [500, 300, 1]);
  // the same message sent again after a reconnect counts once
  y.close(); const y2 = await join(b, `/decks/${id}/ws`, 'tab-bbbb'); assert.equal((await y2.next('hi')).n, 1); y2.send({ t: 'ops', n: 1, ops: [{ o: 's-', id: 's2' }] }); await y2.next('ok'); assert.equal((await get(a, id)).slides.length, 2);
  // bad content is refused or cleaned
  y2.send({ t: 'ops', n: 2, ops: [{ o: 'boom' }] }); assert.equal((await y2.next('no')).n, 2);
  y2.send({ t: 'ops', n: 3, ops: [{ o: 'i', s: 's1', id: 't1', p: { link: 'javascript:alert(1)', x: 1e99, color: 'red', evil: 1, text: null } }] }); await y2.next('ok'); d = await get(a, id); const it = d.slides[0].items[0]; assert.equal(it.link, ''); assert.equal(it.x, 500 > 0 ? 20000 : 0); assert.equal(it.evil, undefined); assert.ok(it.text);
  // losing access closes the connection
  await call(a, 'PATCH', `/decks/${id}/share`, { user: b.id, role: 'viewer' }); assert.equal(await y2.closed, 4003); x.close();
});
test('share links: viewers cannot edit or read notes, and a cancelled link stops working', async () => {
  const a = await person('Own'), b = await person('Vis'), id = await make(a);
  const { link } = (await call(a, 'PUT', `/decks/${id}/share`, { role: 'viewer' })).j; const open = await call(null, 'GET', `/open/${link.token}`); assert.equal(open.j.deck, id);
  const g = await join(null, `/decks/${id}/ws?k=${link.token}`); const hi = await g.next('hi'); assert.equal(hi.role, 'viewer'); assert.ok(!JSON.stringify(hi.deck).includes('secret notes'));
  g.send({ t: 'ops', n: 1, ops: [{ o: 'deck', p: { title: 'Hacked' } }] }); assert.match((await g.next('no')).why, /not change/); assert.equal((await get(a, id)).title, 'My deck');
  await call(a, 'PUT', `/decks/${id}/share`, { role: 'editor' }); assert.equal(await g.closed, 4003);
  await call(b, 'GET', `/open/${link.token}`); assert.equal((await call(b, 'GET', `/decks/${id}`)).j.role, 'editor'); assert.equal((await call(b, 'PUT', `/decks/${id}/share`, { role: 'editor' })).s, 403); assert.equal((await call(b, 'GET', `/decks/${id}/share`)).j.people.find((p) => p.id === a.id).email, '');
  await call(a, 'PUT', `/decks/${id}/share`, { role: null }); assert.equal((await call(null, 'GET', `/open/${link.token}`)).s, 404); await assert.rejects(join(null, `/decks/${id}/ws?k=${link.token}`), /404/);
});
test('versions, comments and pictures', async () => {
  const a = await person('Ver'), b = await person('Com'), id = await make(a); await call(a, 'POST', `/decks/${id}/share`, { email: b.email, role: 'commenter' });
  await call(a, 'POST', `/decks/${id}/versions`, { label: 'First' }); await call(a, 'PATCH', `/decks/${id}`, { title: 'Changed' }); const { versions } = (await call(a, 'GET', `/decks/${id}/versions`)).j; assert.equal(versions[0].label, 'First');
  await call(a, 'POST', `/decks/${id}/versions/${versions[0].id}`); assert.equal((await get(a, id)).title, 'My deck'); assert.equal((await call(b, 'GET', `/decks/${id}/versions`)).s, 403);
  const c = await join(b, `/decks/${id}/ws`); await c.next('hi'); c.send({ t: 'comment', a: 'add', slide: 's1', text: 'Nice' }); const got = (await c.next('comments')).comments[0]; assert.equal(got.name, 'Com'); c.send({ t: 'ops', n: 1, ops: [] }); await c.next('no'); c.close();
  const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')); const up = await call(a, 'POST', `/decks/${id}/files`, png, { 'content-type': 'image/png' }); assert.equal(up.s, 201, JSON.stringify(up.j));
  const f = await fetch(U + up.j.src); assert.equal(f.headers.get('content-type'), 'image/png'); assert.deepEqual(new Uint8Array(await f.arrayBuffer()), png);
  assert.equal((await call(a, 'POST', `/decks/${id}/files`, new TextEncoder().encode('<svg onload=alert(1)>'), { 'content-type': 'image/png' })).s, 415); assert.equal((await call(b, 'POST', `/decks/${id}/files`, png, { 'content-type': 'image/png' })).s, 403);
  // a copy brings its own pictures
  const p = await join(a, `/decks/${id}/ws`); await p.next('hi'); p.send({ t: 'ops', n: 1, ops: [{ o: 'i+', s: 's1', it: { id: 'im', type: 'image', x: 0, y: 0, w: 9, h: 9, image: { src: up.j.src, fit: 'cover' } } }] }); await p.next('ok'); p.close();
  const copy = (await call(a, 'POST', `/decks/${id}/copy`)).j.id; await call(a, 'DELETE', `/decks/${id}`); const src = (await get(a, copy)).slides[0].items.find((i) => i.image).image.src; assert.ok(src.includes(copy)); assert.equal((await fetch(U + src)).status, 200);
});
test('presenting live: follow, vote, ask, react, end', async () => {
  const a = await person('Pre'); const d = deck(); d.slides[1].items.push({ id: 'poll1', type: 'poll', x: 0, y: 0, w: 600, h: 400, poll: { q: 'Ok?', opts: ['Yes', 'No'] } }); d.slides.push({ ...slide('s3'), hidden: true }); const id = await make(a, d);
  const p = await join(a, `/decks/${id}/ws`); await p.next('hi'); assert.equal((await call(null, 'GET', '/live/123456')).s, 404);
  p.send({ t: 'live', a: 'start', slide: 's1' }); const { live } = await p.next('live', (m) => m.live); assert.match(live.code, /^\d{6}$/); assert.equal((await call(null, 'GET', `/live/${live.code}`)).s, 200);
  const v = await join(null, `/live/${live.code}/ws`, 'phone-1'); const hi = await v.next('hi'); assert.equal(hi.deck.slides.length, 2, 'hidden slides stay hidden'); assert.ok(!JSON.stringify(hi).includes('secret notes'));
  p.send({ t: 'live', a: 'go', slide: 's2', step: 0 }); assert.equal((await v.next('live', (m) => m.live.slide === 's2')).live.slide, 's2');
  v.send({ t: 'vote', item: 'poll1', opt: 0 }); assert.deepEqual((await p.next('votes', (m) => m.votes.poll1)).votes.poll1, [1]); v.send({ t: 'vote', item: 'poll1', opt: 1 }); assert.deepEqual((await p.next('votes', (m) => m.votes.poll1?.[1])).votes.poll1, [0, 1]);
  v.send({ t: 'ask', text: 'Why?', name: 'Sam' }); const q = (await p.next('questions', (m) => m.questions.length)).questions[0]; assert.equal(q.text, 'Why?'); v.send({ t: 'up', id: q.id }); v.send({ t: 'up', id: q.id }); assert.equal((await p.next('questions', (m) => m.questions[0]?.votes)).questions[0].votes, 1);
  v.send({ t: 'react', e: '🎉' }); await p.next('react'); v.send({ t: 'ops', n: 1, ops: [{ o: 'deck', p: { title: 'Hacked' } }] }); v.send({ t: 'live', a: 'stop' });
  p.send({ t: 'ops', n: 1, ops: [{ o: 's', id: 's2', p: { notes: 'private words' } }] }); await p.next('ok'); assert.ok(!JSON.stringify(v.got).includes('private words'));
  p.send({ t: 'live', a: 'stop' }); assert.equal(await v.closed, 4001); assert.equal((await call(null, 'GET', `/live/${live.code}`)).s, 404); assert.equal((await get(a, id)).title, 'My deck'); p.close();
});
test('AI answers are cleaned, need an account', async () => {
  assert.equal((await call(null, 'POST', '/ai', { task: 'deck', topic: 'x' })).s, 401); const a = await person('Ai');
  const { slides } = (await call(a, 'POST', '/ai', { task: 'deck', topic: 'Solar', count: 3 })).j; assert.equal(slides.length, 3); assert.equal(slides[1].evil, undefined); assert.equal(slides[2].diagram.nodes.length, 3);
  assert.equal((await call(a, 'POST', '/ai', { task: 'text', text: 'hi' })).j.text, 'Better text'); assert.equal((await call(a, 'POST', '/ai', { task: 'poll', text: 'hi' })).j.poll.opts.length, 3);
});
test('changing the password and deleting the account', async () => {
  const a = await person('Del'), id = await make(a); assert.equal((await call(a, 'POST', '/me/password', { now: 'wrong-wrong', password: 'another-pass-1' })).s, 403); assert.equal((await call(a, 'POST', '/me/password', { now: 'password-123', password: 'another-pass-1' })).s, 200); assert.ok((await call(a, 'GET', '/me')).j.user);
  assert.equal((await call(a, 'POST', '/me/delete', { password: 'another-pass-1' })).s, 200); assert.equal((await call(a, 'GET', '/me')).j.user, null); assert.equal((await call(a, 'GET', `/decks/${id}`)).s, 401);
});
