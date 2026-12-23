import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { api, why } from './lib/api';
import { nav, usePath } from './lib/router';
import { loadMe, useMe } from './lib/session';
import { AuthPage, SettingsPage } from './pages/Account';
import { HomePage } from './pages/Home';
import { Asker, Button, Empty, Toasts } from './ui/ui';

const Editor = lazy(() => import('./editor/Editor').then((m) => ({ default: m.Editor }))), Presenter = lazy(() => import('./show/Presenter').then((m) => ({ default: m.Presenter }))), Audience = lazy(() => import('./show/Audience').then((m) => ({ default: m.Audience }))), JoinPage = lazy(() => import('./show/Audience').then((m) => ({ default: m.JoinPage })));
const Wait = () => <div className="grid h-dvh place-items-center"><span className="spin size-7!" /></div>;

/** Opens a share link. People with an account get the deck in their list. */
function Shared({ token }: { token: string }) { const [deck, setDeck] = useState(''), [err, setErr] = useState(''), me = useMe((s) => s.user); useEffect(() => { api<{ deck: string }>('GET', `/open/${token}`).then((r) => { if (me) nav(`/d/${r.deck}`, true); else setDeck(r.deck); }).catch((e) => setErr(why(e))); }, [token, me?.id]); return err ? <main className="grid h-dvh place-items-center"><Empty title={err}><Button className="mt-4" onClick={() => nav('/')}>Go to Tejas</Button></Empty></main> : deck ? <><Editor id={deck} share={token} /></> : <Wait />; }
class Catch extends Component<{ children: ReactNode }, { bad: boolean }> { state = { bad: false }; static getDerivedStateFromError() { return { bad: true }; } componentDidCatch(e: Error) { console.error(e); if (/dynamically imported module|Importing a module/i.test(e.message)) location.reload(); } render() { return this.state.bad ? <main className="grid h-dvh place-items-center"><Empty title="Something broke on this page"><p>Your work is saved. Loading the page again usually helps.</p><Button kind="main" className="mt-4" onClick={() => location.reload()}>Load again</Button></Empty></main> : this.props.children; } }

function Page() {
  const p = usePath().split('?')[0].replace(/\/+$/, '') || '/', user = useMe((s) => s.user), m = (r: RegExp) => r.exec(p)?.[1];
  const deck = m(/^\/d\/([\w-]+)$/), present = m(/^\/present\/([\w-]+)$/), share = m(/^\/s\/([\w-]+)$/), code = m(/^\/live\/(\d{6})$/); const own = (id: string) => id.startsWith('local-');
  if (code) return <Audience key={code} code={code} />; if (p === '/live') return <JoinPage />; if (share) return <Shared token={share} />;
  if ((deck && !own(deck) && !user) || (present && !own(present) && !user) || (p === '/settings' && !user)) return <AuthPageAt />;
  if (deck) return <Editor key={deck} id={deck} />; if (present) return <Presenter key={present} id={present} />; if (p === '/settings') return <SettingsPage />;
  if (p === '/login') return user ? <Go /> : <AuthPage mode="login" />; if (p === '/register') return user ? <Go /> : <AuthPage mode="register" />; if (p === '/recover') return <AuthPage mode="recover" />; if (p === '/') return <HomePage key={user?.id ?? 'guest'} />;
  return <main className="grid h-dvh place-items-center"><Empty title="There is nothing here"><Button className="mt-4" onClick={() => nav('/')}>Go to Tejas</Button></Empty></main>;
}
function AuthPageAt() { useEffect(() => { nav(`/login?to=${encodeURIComponent(location.pathname)}`, true); }, []); return null; }
function Go() { useEffect(() => { const t = new URLSearchParams(location.search).get('to') ?? '/'; nav(/^\/(?!\/)/.test(t) ? t : '/', true); }, []); return null; }
export function App() { const ready = useMe((s) => s.ready); useEffect(() => { void loadMe(); }, []); return <Catch>{ready ? <Suspense fallback={<Wait />}><Page /></Suspense> : <Wait />}<Asker /><Toasts /></Catch>; }
