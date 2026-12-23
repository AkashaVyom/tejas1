import { create } from 'zustand';
import type { User } from '../../shared/types';
import { api, ApiError } from './api';

export const useMe = create<{ user: User | null; ready: boolean; ai: boolean; signups: boolean }>(() => ({ user: null, ready: false, ai: false, signups: true }));
const KEEP = 'tejas-me';
export async function loadMe() {
  try { const [{ user }, h] = await Promise.all([api('GET', '/me'), api('GET', '/health').catch(() => ({ ai: false, signups: true }))]); useMe.setState({ user, ready: true, ai: h.ai, signups: h.signups }); setMe(user); }
  // without internet we still know who was logged in here, so saved decks can be opened
  catch (e) { let user = null; if (e instanceof ApiError && e.status === 0) try { user = JSON.parse(localStorage.getItem(KEEP) ?? 'null'); } catch { /* no storage */ } useMe.setState({ user, ready: true }); }
}
export function setMe(user: User | null) { useMe.setState({ user }); try { if (user) localStorage.setItem(KEEP, JSON.stringify(user)); else localStorage.removeItem(KEEP); } catch { /* no storage */ } }
