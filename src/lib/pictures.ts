import type { Deck } from '../../shared/types';
import { api } from './api';
import { local } from './db';
import { dataUrl } from './export';

const asData = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = no; r.readAsDataURL(b); });
/** Make a picture small enough to load fast on a phone. GIFs stay as they are, so they keep moving. */
export async function shrink(file: Blob, max = 2200): Promise<{ blob: Blob; w: number; h: number }> {
  const url = URL.createObjectURL(file);
  try {
    const im = new Image(); im.src = url; await im.decode().catch(() => { throw new Error('This file is not a picture the browser can open.'); });
    const w = im.naturalWidth || 1200, h = im.naturalHeight || 800, k = Math.min(1, max / Math.max(w, h));
    if (file.type === 'image/gif' && file.size < 8e6) return { blob: file, w, h }; if (k === 1 && file.size < 600_000 && /^image\/(png|jpeg|webp)$/.test(file.type)) return { blob: file, w, h };
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const g = c.getContext('2d')!; g.drawImage(im, 0, 0, c.width, c.height);
    const as = (t: string, q: number) => new Promise<Blob | null>((ok) => c.toBlob(ok, t, q)); let out = await as('image/webp', 0.88);
    if (!out || out.type !== 'image/webp') out = await as(file.type === 'image/png' || file.type === 'image/svg+xml' ? 'image/png' : 'image/jpeg', 0.88);
    if (!out) throw new Error('This picture could not be read.'); return { blob: out, w: c.width, h: c.height };
  } finally { URL.revokeObjectURL(url); }
}
/** Store a picture with the deck and give back its address. */
export async function putPicture(deckId: string, file: Blob, max?: number): Promise<{ src: string; w: number; h: number }> {
  const { blob, w, h } = await shrink(file, local.isLocal(deckId) ? 1600 : max);
  if (local.isLocal(deckId)) return { src: await asData(blob), w, h };
  return { src: (await api<{ src: string }>('POST', `/decks/${deckId}/files`, blob, blob.type)).src, w, h };
}
const SRC = /data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/g;
/** Make a new deck in the account. Pictures inside it are uploaded on the way. */
export async function createDeck(d: Deck): Promise<string> {
  let j = JSON.stringify(d); const pics = [...new Set(j.match(SRC) ?? [])];
  if (!pics.length) return (await api<{ id: string }>('POST', '/decks', { deck: d })).id;
  const { id } = await api<{ id: string }>('POST', '/decks', { deck: JSON.parse(j.replace(SRC, '')) });
  try { for (const p of pics) { const { src } = await putPicture(id, await (await fetch(p)).blob()); j = j.replaceAll(p, src); } await api('PUT', `/decks/${id}`, { deck: JSON.parse(j), fresh: true }); } catch (e) { await api('DELETE', `/decks/${id}`).catch(() => {}); throw e; }
  return id;
}
/** Pictures pasted from another deck are copied into this one. */
export async function ownPictures(text: string, deckId: string): Promise<string> {
  const here = local.isLocal(deckId);
  for (const u of new Set([...(text.match(/\/api\/files\/[\w-]+\/[\w-]+/g) ?? []), ...(here ? [] : (text.match(SRC) ?? []))])) { if (!here && u.startsWith(`/api/files/${deckId}/`)) continue; const { src } = await putPicture(deckId, await (await fetch(await dataUrl(u))).blob()); text = text.replaceAll(u, src); }
  return text;
}
