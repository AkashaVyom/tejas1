import { DurableObject } from 'cloudflare:workers';

const ROUNDS = 6, PER_ROUND = 100_000; // Workers allow 100,000 iterations per call, so six calls are chained
/** Password hashing is slow on purpose. It has its own objects so that logins never hold up anything else. */
export class Hasher extends DurableObject {
  async hash(password: string, salt: string): Promise<string> {
    let key: Uint8Array<ArrayBuffer> = new TextEncoder().encode(password);
    for (let i = 0; i < ROUNDS; i++) {
      const k = await crypto.subtle.importKey('raw', key, 'PBKDF2', false, ['deriveBits']);
      key = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(`${salt}:${i}`), iterations: PER_ROUND }, k, 256));
    }
    return [...key].map((x) => x.toString(16).padStart(2, '0')).join('');
  }
}
