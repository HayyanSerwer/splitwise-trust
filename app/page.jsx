'use client';
import { useEffect, useState } from 'react';
import { forgetServer } from '@/lib/last-server';
import { Icon, SkeletonPage, postJSON } from './ui';
import styles from './page.module.css';

export default function Home() {
  const [state, setState] = useState({ status: 'loading' });
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    fetch('/api/guilds').then(async (res) => {
      if (res.status === 401) { forgetServer(); return setState({ status: 'anon' }); }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setState({ status: 'ready', ...data });
    }).catch((err) => setState({ status: 'error', error: err.message }));
  }, []);
  if (state.status === 'loading') return <SkeletonPage hero={false} rows={3} />;
  if (state.status === 'anon') return (
    <main className="wrap">
      <div className="welcome" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 48px)' }}>
        <img src="/icons/icon-192.png" alt="" /><h1>Hisaab</h1>
        <p>Shared expenses for your friends.</p>
      </div>
      <form className="card" style={{ padding: 20 }} onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError('');
        try { await postJSON('/api/auth/signin', { username, password }); window.location.replace('/'); }
        catch (err) { setError(err.message); setBusy(false); }
      }}>
        <label className="field"><span>Username</span><input autoComplete="username" autoCapitalize="none" spellCheck={false} required value={username} onChange={(e) => setUsername(e.target.value)} /></label>
        <label className="field"><span>Password</span><input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error && <div className="error" role="alert">{error}</div>}
        <button className="btn block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="note">First time here? Open your personal setup link to choose a password. For a new link or password reset, contact the space owner.</p>
      </form>
    </main>
  );
  return (
    <main className={`wrap ${styles.home}`}>
      <div className="brand"><img src="/icons/icon-192.png" alt="" /><div style={{ flex: 1 }}><div className="word">Hisaab</div><div className="note">Signed in as {state.user}</div></div>
        <form action="/api/auth/logout" method="post" onSubmit={forgetServer}><button className="icon-btn" aria-label="Sign out" title="Sign out"><Icon name="logout" /></button></form>
      </div>
      {state.error && <div className="error">{state.error}</div>}
      {state.status === 'ready' && <>
        <div className={styles.intro}>
          <h1>Your shared space</h1>
          <p>Good times together. Bills kept simple.</p>
        </div>
        <div className={styles.spaces}>
          {state.guilds.map((g) => (
            <a className={styles.space} key={g.id} href={`/g/${g.id}`}>
              <div className={styles.spaceTop}>
                <div className={styles.spaceIcon}><Icon name="users" /></div>
                <span className={styles.badge}>Friends & expenses</span>
              </div>
              <h2>{g.name}</h2>
              <p>Your groups, shared expenses, and who owes what.</p>
              <div className={styles.open}><span>Open space</span><Icon name="chevron" /></div>
            </a>
          ))}
        </div>
        {state.admin && (
          <a className={styles.access} href="/accounts">
            <div className={styles.accessIcon}><Icon name="users" /></div>
            <div className={styles.accessText}><span>Member access</span><p>Setup links and password resets</p></div>
            <Icon name="chevron" className={styles.chevron} />
          </a>
        )}
      </>}

    </main>
  );
}
