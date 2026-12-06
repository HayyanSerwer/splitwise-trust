'use client';
import { useEffect, useRef, useState } from 'react';
import { postJSON, TopBar } from '../ui';
export default function Activate() {
  const initialized = useRef(false);
  const [token, setToken] = useState('');
  const [account, setAccount] = useState(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    // Fragments are not sent to servers, request logs, or referrers.
    const value = window.location.hash.slice(1);
    try { window.history.replaceState(window.history.state, '', '/activate'); } catch {
      // Some embedded browsers restrict history changes; account setup still works.
    }
    setToken(value);
    postJSON('/api/auth/activate', { token: value }).then(setAccount).catch((err) => setError(err.message));
  }, []);
  return <main className="wrap"><TopBar title="Set up your account" back="/" />
    {error && <div className="error" role="alert">{error}</div>}
    {!account && !error && <p>Checking your link…</p>}
    {account && <form className="card" style={{ padding: 20 }} onSubmit={async (e) => {
      e.preventDefault(); setError('');
      if (password !== confirm) return setError('Passwords do not match');
      setBusy(true);
      try { await postJSON('/api/auth/activate', { token, password }); window.location.replace('/'); }
      catch (err) { setError(err.message); setBusy(false); }
    }}>
      <h2>{account.name}</h2><p>Your existing groups and balances are already here. Choose a password to access them.</p>
      <label className="field"><span>Username</span><input autoComplete="username" readOnly value={account.username} /></label>
      <label className="field"><span>New password · at least 12 characters</span><input type="password" autoComplete="new-password" minLength={12} maxLength={256} required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      <label className="field"><span>Confirm password</span><input type="password" autoComplete="new-password" minLength={12} maxLength={256} required value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
      <button className="btn block" disabled={busy}>{busy ? 'Saving…' : 'Save password and sign in'}</button>
    </form>}
  </main>;
}
