import type { Directory } from './directory';
import type { DeckRoom } from './deck';
import type { Hasher } from './hasher';

export interface Env {
  ASSETS: Fetcher;
  DIRECTORY: DurableObjectNamespace<Directory>;
  DECKS: DurableObjectNamespace<DeckRoom>;
  HASHER: DurableObjectNamespace<Hasher>;
  AI?: Ai;
  SIGNUPS?: string; AI_DAILY?: string;
  /** Optional: any OpenAI-style service instead of Cloudflare's own AI. */
  AI_URL?: string; AI_KEY?: string; AI_MODEL?: string;
}
/** An error that is meant to be shown to the person. The status travels inside the message, because only that survives a call between objects. */
export class Fail extends Error { constructor(status: number, message: string) { super(`${status}|${message}`); } }
export const readFail = (e: unknown): [number, string] => { const m = /(?:^|: )(\d{3})\|([\s\S]+)$/.exec(e instanceof Error ? e.message : ''); return m ? [Number(m[1]), m[2]] : [500, 'Something went wrong on our side. Please try again.']; };

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const token = (bytes = 20) => { let s = ''; for (const x of crypto.getRandomValues(new Uint8Array(bytes))) s += 'abcdefghijkmnpqrstuvwxyz23456789'[x % 32]; return s; };
export const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
export const directory = (env: Env) => env.DIRECTORY.get(env.DIRECTORY.idFromName('main'));
export const room = (env: Env, id: string) => env.DECKS.get(env.DECKS.idFromName(id));
