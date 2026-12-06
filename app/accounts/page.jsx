'use client';
import { useEffect, useState } from 'react';
import { TopBar, postJSON } from '../ui';
export default function Accounts() {
  const [members, setMembers] = useState([]);
  const [link, setLink] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    fetch('/api/accounts/invite').then(async (res) => {
      const data = await res.json(); if (!res.ok) throw new Error(data.error);
      setMembers(data.members);
    }).catch((err) => setError(err.message));
  }, []);
  return <main className="wrap"><TopBar title="Member access" back="/" />
    <p className="note">Send each link privately to the named person. Links work once and expire after 7 days. Creating a new link replaces their previous link. A password reset signs out their existing devices when redeemed.</p>
    {error && <div className="error" role="alert">{error}</div>}
    {members.map((m) => <div className="card" style={{ padding: 16 }} key={m.id}>
      <div className="name">{m.name}</div><p className="note">@{m.username} · {m.claimed_at ? 'Account active' : 'Awaiting setup'}</p>
      <button className="btn" disabled={busy} onClick={async () => {
        setBusy(true); setError(''); setLink(null); setCopied(false);
        try { const data = await postJSON('/api/accounts/invite', { userId: m.id }); setLink({ name: m.name, url: window.location.origin + data.path }); }
        catch (err) { setError(err.message); } finally { setBusy(false); }
      }}>{m.claimed_at ? 'Create password reset link' : 'Create setup link'}</button>
    </div>)}
    {link && <div className="card" style={{ padding: 16 }}><h2>Private link for {link.name}</h2>
      <label className="field"><span>Copy and send to this person only</span><input readOnly value={link.url} onFocus={(e) => e.target.select()} /></label>
      <button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(link.url); setCopied(true); } catch { setError('Select the link above and copy it.'); } }}>{copied ? 'Copied' : 'Copy link'}</button>
    </div>}
  </main>;
}
