import { openDB } from 'idb';
import type { Op } from '../../shared/ops';
import type { Deck, DeckRow } from '../../shared/types';

export interface LocalDeck { id: string; deck: Deck; created: number; updated: number; star: boolean; folder: string; trashed: number | null }
/** Changes the server has not confirmed yet, kept so that a closed tab or a dead battery loses nothing. */
export interface Draft { id: string; cid: string; n: number; base: Deck; pending: { n: number; ops: Op[] }[]; role: string }
const db = () => openDB('tejas', 1, { upgrade(d) { d.createObjectStore('decks', { keyPath: 'id' }); d.createObjectStore('drafts', { keyPath: 'id' }); d.createObjectStore('kv'); } });
let open: ReturnType<typeof db> | null = null; const get = () => (open ??= db());

export const local = {
  isLocal: (id: string) => id.startsWith('local-'),
  all: async () => (await (await get()).getAll('decks')) as LocalDeck[],
  get: async (id: string) => (await (await get()).get('decks', id)) as LocalDeck | undefined,
  put: async (d: LocalDeck) => { await (await get()).put('decks', d); },
  remove: async (id: string) => { await (await get()).delete('decks', id); },
};
export const drafts = {
  get: async (id: string) => (await (await get()).get('drafts', id).catch(() => undefined)) as Draft | undefined,
  put: async (d: Draft) => { await (await get()).put('drafts', d); },
  remove: async (id: string) => { await (await get()).delete('drafts', id); },
};
export const kv = { get: async <T>(k: string) => (await (await get()).get('kv', k).catch(() => undefined)) as T | undefined, set: async (k: string, v: unknown) => { await (await get()).put('kv', v, k); } };
export const localRow = (d: LocalDeck): DeckRow => {
  const s = d.deck.slides.find((x) => !x.hidden) ?? d.deck.slides[0];
  return { id: d.id, title: d.deck.title, role: 'owner', owner: 'You', updated: d.updated, created: d.created, count: d.deck.slides.length, star: d.star, folder: d.folder, trashed: d.trashed, shared: false, cover: { w: d.deck.w, h: d.deck.h, theme: d.deck.theme, footer: d.deck.footer, slide: s } };
};
/** Decks made with the first version of Tejas in this browser. */
export async function oldDecks(): Promise<unknown[]> {
  try {
    if (await kv.get('old-done')) return []; await kv.set('old-done', true);
    if (indexedDB.databases && !(await indexedDB.databases()).some((x) => x.name === 'tejas-presentation-db')) return [];
    const o = await openDB('tejas-presentation-db'); const list = o.objectStoreNames.contains('presentations') ? await o.getAll('presentations') : []; o.close(); return list;
  } catch { return []; }
}
