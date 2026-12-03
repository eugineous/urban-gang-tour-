'use client';

import { useEffect, useState } from 'react';
import GmailConnectButton from './GmailConnectButton';
import { fetchWithTimeout } from '@/lib/client/fetch-with-timeout';

// Owner-only: /api/admin/security and DELETE /api/admin/gmail are
// super_admin-gated server-side. Signed-in sessions have their own tab.
export default function SecurityPanel({ googleClientId, say, onOpen }: { googleClientId: string; say: (message: string) => void; onOpen?: (tab: string) => void }) {
  const [status, setStatus] = useState<any>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => { try { const response=await fetchWithTimeout('/api/admin/security',{cache:'no-store'});if(!response.ok)throw new Error();setStatus(await response.json()); } catch { say('Security settings are temporarily unavailable. Retry shortly.'); } };
  useEffect(() => { load(); }, []);

  const savePassword = async () => {
    if (password !== confirmPassword) { say('Passwords do not match'); return; }
    setSaving(true);
    try {
    const response = await fetchWithTimeout('/api/admin/security', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }),
    });
    const data = await response.json().catch(() => ({}));
    setSaving(false);
    if (!response.ok) { say(data.hint || data.error || 'Could not save password'); return; }
    setPassword(''); setConfirmPassword('');
    if (data.reauthenticate) { location.assign('/admin'); return; }
    load(); say('Control Room password updated; other password sessions ended');
    } catch { say('Connection interrupted. Check your password before retrying.'); }
    finally { setSaving(false); }
  };

  const disconnect = async () => {
    if (!confirm('Disconnect Gmail from the Control Room? You can reconnect later.')) return;
    try {
      const response = await fetchWithTimeout('/api/admin/gmail', { method: 'DELETE' });
      if (response.ok) { say('Gmail disconnected'); load(); }
      else say('Could not disconnect Gmail');
    } catch { say('Could not disconnect Gmail. Check your connection and retry.'); }
  };

  return <div className="cr-security">
    <section className="cr-panel" aria-labelledby="cr-security-password">
      <h2 id="cr-security-password">Control Room password</h2>
      <p className="cr-muted">Choose your own password. It is stored as a salted hash, never as readable text. Your server access code remains an emergency backup until you rotate or remove it.</p>
      <p className="cr-security-state" role="status">{status ? <>{status.customPasswordSet ? 'Custom password is active' : 'No custom password set yet'} · {status.envBackupSet ? 'Backup code active' : 'No backup code'}</> : 'Loading security settings…'}</p>
      <div className="cr-fieldset">
        <label className="cr-field">New password<input type="password" autoComplete="new-password" placeholder="12 or more characters" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        <label className="cr-field">Confirm new password<input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label>
        <div className="cr-actions"><button type="button" className="cr-primary" disabled={saving || !password} onClick={savePassword}>{saving ? 'Saving…' : 'Set my password'}</button></div>
      </div>
    </section>
    <section className="cr-panel" aria-labelledby="cr-security-google">
      <h2 id="cr-security-google">Google & Gmail</h2>
      <p className="cr-muted">Google Sign-In controls access. Gmail access is separate and lets the Booking Desk and Inbox read and send mail.</p>
      <p className="cr-security-state">Google login: {status?.googleLoginConfigured ? 'configured' : 'not configured'}</p>
      {status?.gmail?.connected ? <div className="cr-actions">
        <p className="cr-notice success">Connected as {status.gmail.email}</p>
        <button type="button" className="cr-secondary" onClick={disconnect}>Disconnect Gmail</button>
      </div> : <GmailConnectButton clientId={googleClientId} onConnected={() => load()} />}
    </section>
    {onOpen && <section className="cr-panel" aria-labelledby="cr-security-sessions">
      <h2 id="cr-security-sessions">Signed-in devices</h2>
      <p className="cr-muted">See every device signed in to the Control Room and end any you do not recognise.</p>
      <div className="cr-actions"><button type="button" className="cr-secondary" onClick={() => onOpen('Sessions')}>Open sessions</button></div>
    </section>}
  </div>;
}
