import { DurableObject } from 'cloudflare:workers';
import type { Cover, DeckRow, Role, User } from '../shared/types';
import { Fail, room, sha, token, type Env } from './util';

const DAY = 86_400_000, SESSION = 30 * DAY, TRASH = 30 * DAY;
const RANK: Record<Role, number> = { viewer: 0, commenter: 1, editor: 2, owner: 3 };
type Row = Record<string, SqlStorageValue>;

/** Accounts, sessions and the list of decks. There is one of these; the decks themselves live in their own rooms. */
export class Directory extends DurableObject<Env> {
  private sql = this.ctx.storage.sql;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, pass TEXT NOT NULL, recovery TEXT, created INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, user TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS s_user ON sessions(user);
      CREATE TABLE IF NOT EXISTS decks(id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL, count INTEGER NOT NULL, cover TEXT, trashed INTEGER);
      CREATE TABLE IF NOT EXISTS members(user TEXT NOT NULL, deck TEXT NOT NULL, role TEXT NOT NULL, star INTEGER NOT NULL DEFAULT 0, folder TEXT NOT NULL DEFAULT '', PRIMARY KEY(user, deck));
      CREATE INDEX IF NOT EXISTS m_deck ON members(deck);
      CREATE TABLE IF NOT EXISTS links(deck TEXT PRIMARY KEY, token TEXT UNIQUE NOT NULL, role TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS codes(code TEXT PRIMARY KEY, deck TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS limits(k TEXT PRIMARY KEY, n INTEGER NOT NULL, until INTEGER NOT NULL);`);
  }
  private one<T extends Row = Row>(q: string, ...a: SqlStorageValue[]): T | undefined { return this.sql.exec<T>(q, ...a).toArray()[0]; }

  /** At most `max` tries per `ms`. */
  limit(k: string, max: number, ms: number, message = 'Too many tries. Please wait a little and try again.'): void {
    const now = Date.now(), r = this.one<{ n: number; until: number }>('SELECT n, until FROM limits WHERE k=?', k);
    if (!r || r.until < now) { this.sql.exec('INSERT OR REPLACE INTO limits VALUES(?,1,?)', k, now + ms); return; }
    if (r.n >= max) throw new Fail(429, message);
    this.sql.exec('UPDATE limits SET n=n+1 WHERE k=?', k);
  }

  /* ---- accounts ---- */
  private hash(password: string, salt: string) { const n = salt.charCodeAt(0) % 8; return this.env.HASHER.get(this.env.HASHER.idFromName(`h${n}`)).hash(password, salt); }
  private async secret(password: string) { const salt = token(16); return `${salt}$${await this.hash(password, salt)}`; }
  private async matches(password: string, stored: string) {
    const [salt, want] = stored.split('$'); const got = await this.hash(password, salt); const e = new TextEncoder();
    const [a, b] = await Promise.all([crypto.subtle.digest('SHA-256', e.encode(got)), crypto.subtle.digest('SHA-256', e.encode(want))]);
    return crypto.subtle.timingSafeEqual(a, b);
  }
  private async session(user: string) {
    const t = token(32); this.sql.exec('DELETE FROM sessions WHERE expires<?', Date.now());
    this.sql.exec('INSERT INTO sessions VALUES(?,?,?)', await sha(t), user, Date.now() + SESSION);
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + DAY);
    return t;
  }
  async register(name: string, email: string, password: string, ip: string): Promise<{ token: string; user: User }> {
    if (this.env.SIGNUPS === 'closed') throw new Fail(403, 'New accounts are closed on this site.');
    this.limit(`reg:${ip}`, 100, 3_600_000);
    if (this.one('SELECT 1 FROM users WHERE email=?', email)) throw new Fail(409, 'There is already an account with this email. Try logging in.');
    const pass = await this.secret(password);
    if (this.one('SELECT 1 FROM users WHERE email=?', email)) throw new Fail(409, 'There is already an account with this email. Try logging in.');
    const id = token(14); this.sql.exec('INSERT INTO users(id,email,name,pass,created) VALUES(?,?,?,?,?)', id, email, name, pass, Date.now());
    return { token: await this.session(id), user: { id, name, email } };
  }
  async login(email: string, password: string, ip: string): Promise<{ token: string; user: User }> {
    this.limit(`login:${ip}`, 300, 900_000); this.limit(`login:${email}`, 10, 900_000);
    const u = this.one<{ id: string; name: string; pass: string }>('SELECT id,name,pass FROM users WHERE email=?', email);
    // the same work is done for unknown emails, so the time taken gives nothing away
    if (!(await this.matches(password, u?.pass ?? 'aaaaaaaaaaaaaaaa$0')) || !u) throw new Fail(401, 'That email and password do not match.');
    this.sql.exec('DELETE FROM limits WHERE k=?', `login:${email}`);
    return { token: await this.session(u.id), user: { id: u.id, name: u.name, email } };
  }
  async logout(t: string) { this.sql.exec('DELETE FROM sessions WHERE hash=?', await sha(t)); }
  async who(t: string): Promise<User | null> {
    const r = this.one<{ id: string; name: string; email: string }>('SELECT u.id,u.name,u.email FROM sessions s JOIN users u ON u.id=s.user WHERE s.hash=? AND s.expires>?', await sha(t), Date.now());
    return r ? { id: r.id, name: r.name, email: r.email } : null;
  }
  rename(user: string, name: string) { this.sql.exec('UPDATE users SET name=? WHERE id=?', name, user); }
  private async check(user: string, password: string) {
    this.limit(`pw:${user}`, 10, 900_000);
    const u = this.one<{ pass: string }>('SELECT pass FROM users WHERE id=?', user);
    if (!u || !(await this.matches(password, u.pass))) throw new Fail(403, 'That is not your current password.');
  }
  async changePassword(user: string, now: string, next: string, keep: string) {
    await this.check(user, now); this.sql.exec('UPDATE users SET pass=? WHERE id=?', await this.secret(next), user);
    this.sql.exec('DELETE FROM sessions WHERE user=? AND hash<>?', user, await sha(keep));
  }
  /** A code to write down. It is the only way back in when the password is lost, because no emails are sent. */
  async newRecovery(user: string, password: string): Promise<string> {
    await this.check(user, password); const c = token(20).match(/.{5}/g)!.join('-');
    this.sql.exec('UPDATE users SET recovery=? WHERE id=?', await sha(c), user); return c;
  }
  async recover(email: string, code: string, password: string, ip: string): Promise<{ token: string; user: User }> {
    this.limit(`rec:${ip}`, 10, 3_600_000); this.limit(`rec:${email}`, 10, 3_600_000);
    const u = this.one<{ id: string; name: string; recovery: string | null }>('SELECT id,name,recovery FROM users WHERE email=?', email);
    const h = await sha(code.trim().toLowerCase());
    if (!u?.recovery || u.recovery !== h) throw new Fail(403, 'That email and recovery code do not match.');
    this.sql.exec('UPDATE users SET pass=?, recovery=NULL WHERE id=?', await this.secret(password), u.id);
    this.sql.exec('DELETE FROM sessions WHERE user=?', u.id);
    return { token: await this.session(u.id), user: { id: u.id, name: u.name, email } };
  }
  async removeAccount(user: string, password: string) {
    await this.check(user, password);
    for (const d of this.sql.exec<{ id: string }>('SELECT id FROM decks WHERE owner=?', user).toArray()) await this.purge(d.id);
    for (const m of this.sql.exec<{ deck: string }>('SELECT deck FROM members WHERE user=?', user).toArray()) await room(this.env, m.deck).kick(user);
    for (const t of ['sessions', 'members']) this.sql.exec(`DELETE FROM ${t} WHERE user=?`, user);
    this.sql.exec('DELETE FROM users WHERE id=?', user);
  }

  /* ---- decks ---- */
  list(user: string): DeckRow[] {
    return this.sql.exec<Row>(`SELECT d.*, m.role, m.star, m.folder, u.name AS ownerName, (SELECT COUNT(*) FROM members x WHERE x.deck=d.id) + (SELECT COUNT(*) FROM links l WHERE l.deck=d.id) AS n
      FROM members m JOIN decks d ON d.id=m.deck JOIN users u ON u.id=d.owner WHERE m.user=? AND (d.trashed IS NULL OR m.role='owner') ORDER BY d.updated DESC LIMIT 1000`, user).toArray()
      .map((r) => ({ id: r.id as string, title: r.title as string, role: r.role as Role, owner: r.ownerName as string, created: r.created as number, updated: r.updated as number, count: r.count as number, star: !!r.star, folder: r.folder as string, trashed: r.trashed as number | null, cover: r.cover ? JSON.parse(r.cover as string) as Cover : null, shared: (r.n as number) > 1 }));
  }
  create(user: string, id: string) {
    this.limit(`new:${user}`, 120, 3_600_000, 'That is a lot of new decks. Please wait a little.');
    if (this.one<{ n: number }>('SELECT COUNT(*) AS n FROM decks WHERE owner=?', user)!.n >= 500) throw new Fail(403, 'You have 500 decks, which is the most one account can hold.');
    const now = Date.now(); this.sql.exec('INSERT INTO decks(id,owner,title,created,updated,count) VALUES(?,?,?,?,?,0)', id, user, 'Untitled deck', now, now);
    this.sql.exec("INSERT INTO members(user,deck,role) VALUES(?,?,'owner')", user, id);
  }
  touch(id: string, title: string, count: number, cover: string | null, updated: number) { this.sql.exec('UPDATE decks SET title=?, count=?, cover=?, updated=? WHERE id=?', title, count, cover, updated, id); }
  retitle(id: string, title: string) { this.sql.exec('UPDATE decks SET title=? WHERE id=?', title, id); }
  /** What this person may do with a deck: by being a member, or by holding its share link. */
  access(user: string | null, deck: string, link: string | null): Role | null {
    const d = this.one<{ trashed: number | null }>('SELECT trashed FROM decks WHERE id=?', deck); if (!d) return null;
    let role = user ? (this.one<{ role: Role }>('SELECT role FROM members WHERE user=? AND deck=?', user, deck)?.role ?? null) : null;
    if (d.trashed && role !== 'owner') return null;
    if (link) { const l = this.one<{ role: Role }>('SELECT role FROM links WHERE deck=? AND token=?', deck, link); if (l) { const r: Role = user ? l.role : 'viewer'; if (!role || RANK[r] > RANK[role]) role = r; } }
    return role;
  }
  private need(user: string, deck: string, min: Role): Role {
    const r = this.access(user, deck, null);
    if (!r) throw new Fail(404, 'This deck does not exist, or it is not shared with you.');
    if (RANK[r] < RANK[min]) throw new Fail(403, min === 'owner' ? 'Only the owner can do this.' : 'You can look at this deck, but not change it.');
    return r;
  }
  require(user: string, deck: string, min: Role): Role { return this.need(user, deck, min); }
  mark(user: string, deck: string, p: { star?: boolean; folder?: string }) {
    this.need(user, deck, 'viewer');
    if (p.star !== undefined) this.sql.exec('UPDATE members SET star=? WHERE user=? AND deck=?', p.star ? 1 : 0, user, deck);
    if (p.folder !== undefined) this.sql.exec('UPDATE members SET folder=? WHERE user=? AND deck=?', p.folder, user, deck);
  }
  async trash(user: string, deck: string, on: boolean) {
    this.need(user, deck, 'owner'); this.sql.exec('UPDATE decks SET trashed=? WHERE id=?', on ? Date.now() : null, deck);
    if (on) await room(this.env, deck).kick(null);
  }
  async remove(user: string, deck: string) { this.need(user, deck, 'owner'); await this.purge(deck); }
  private async purge(deck: string) {
    for (const t of ['members', 'links', 'codes']) this.sql.exec(`DELETE FROM ${t} WHERE deck=?`, deck);
    this.sql.exec('DELETE FROM decks WHERE id=?', deck); await room(this.env, deck).destroy();
  }

  /* ---- sharing ---- */
  sharing(user: string, deck: string) {
    this.need(user, deck, 'viewer');
    const link = this.one<{ token: string; role: Role }>('SELECT token, role FROM links WHERE deck=?', deck);
    const mine = this.access(user, deck, null) === 'owner';
    return { link: mine ? (link ?? null) : null, people: this.sql.exec<{ id: string; name: string; email: string; role: Role }>('SELECT u.id,u.name,u.email,m.role FROM members m JOIN users u ON u.id=m.user WHERE m.deck=? ORDER BY m.role=? DESC, u.name', deck, 'owner').toArray().map((p) => ({ id: p.id, name: p.name, role: p.role, email: mine || p.id === user ? p.email : '' })) };
  }
  invite(user: string, deck: string, email: string, role: Role) {
    this.need(user, deck, 'owner'); this.limit(`inv:${user}`, 60, 3_600_000);
    const u = this.one<{ id: string }>('SELECT id FROM users WHERE email=?', email);
    if (!u) throw new Fail(404, 'Nobody uses Tejas with this email yet. Send them the share link instead.');
    if (u.id === user) throw new Fail(400, 'You already own this deck.');
    this.sql.exec('INSERT INTO members(user,deck,role) VALUES(?,?,?) ON CONFLICT(user,deck) DO UPDATE SET role=excluded.role', u.id, deck, role);
  }
  async setRole(user: string, deck: string, who: string, role: Role | null) {
    if (who === user && role === null) { if (this.need(user, deck, 'viewer') === 'owner') throw new Fail(400, 'The owner cannot leave. Move the deck to the bin instead.'); } else { this.need(user, deck, 'owner'); if (who === user) throw new Fail(400, 'You own this deck.'); }
    if (role) this.sql.exec('UPDATE members SET role=? WHERE user=? AND deck=?', role, who, deck); else this.sql.exec('DELETE FROM members WHERE user=? AND deck=?', who, deck);
    await room(this.env, deck).kick(who);
  }
  async setLink(user: string, deck: string, role: Role | null, fresh: boolean) {
    this.need(user, deck, 'owner'); const old = this.one<{ token: string }>('SELECT token FROM links WHERE deck=?', deck);
    if (!role) this.sql.exec('DELETE FROM links WHERE deck=?', deck);
    else this.sql.exec('INSERT OR REPLACE INTO links VALUES(?,?,?)', deck, !fresh && old ? old.token : token(22), role);
    // people who came in through the old link have to come in again
    if (old) await room(this.env, deck).kick('link');
  }
  openLink(user: string | null, t: string): { deck: string; role: Role } {
    const l = this.one<{ deck: string; role: Role }>('SELECT l.deck, l.role FROM links l JOIN decks d ON d.id=l.deck WHERE l.token=? AND d.trashed IS NULL', t);
    if (!l) throw new Fail(404, 'This link does not work any more. Ask for a new one.');
    if (user) {
      const have = this.one<{ role: Role }>('SELECT role FROM members WHERE user=? AND deck=?', user, l.deck)?.role;
      if (!have) this.sql.exec('INSERT INTO members(user,deck,role) VALUES(?,?,?)', user, l.deck, l.role);
      else if (RANK[l.role] > RANK[have]) this.sql.exec('UPDATE members SET role=? WHERE user=? AND deck=?', l.role, user, l.deck);
    }
    return { deck: l.deck, role: this.access(user, l.deck, t)! };
  }

  /* ---- live codes ---- */
  newCode(deck: string): string {
    this.sql.exec('DELETE FROM codes WHERE deck=?', deck);
    for (;;) { const c = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)); if (!this.one('SELECT 1 FROM codes WHERE code=?', c)) { this.sql.exec('INSERT INTO codes VALUES(?,?)', c, deck); return c; } }
  }
  endCode(deck: string) { this.sql.exec('DELETE FROM codes WHERE deck=?', deck); }
  findCode(code: string, ip: string): string {
    const r = this.one<{ deck: string }>('SELECT deck FROM codes WHERE code=?', code); if (r) return r.deck;
    this.limit(`code:${ip}`, 30, 600_000); throw new Fail(404, 'No live presentation has this code right now.');
  }

  async alarm() {
    const now = Date.now(); this.sql.exec('DELETE FROM sessions WHERE expires<?', now); this.sql.exec('DELETE FROM limits WHERE until<?', now);
    for (const d of this.sql.exec<{ id: string }>('SELECT id FROM decks WHERE trashed IS NOT NULL AND trashed<? LIMIT 50', now - TRASH).toArray()) await this.purge(d.id);
    await this.ctx.storage.setAlarm(now + DAY);
  }
}
