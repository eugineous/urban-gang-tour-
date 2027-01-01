'use client';

import { useEffect, useRef, useState } from 'react';
import GmailConnectButton from './GmailConnectButton';
import { fetchWithTimeout } from '@/lib/client/fetch-with-timeout';

// Owner-only: /api/admin/security and DELETE /api/admin/gmail are
// super_admin-gated server-side. Signed-in sessions have their own tab.
export default function SecurityPanel({ googleClientId, say, onOpen }: { googleClientId: string; say: (message: string) => void; onOpen?: (tab: string) => void }) {
  type SecurityStatus = { customPasswordSet: boolean; envBackupSet: boolean; googleLoginConfigured: boolean; gmail: { connected: boolean; email?: string } };
  const [status, setStatus] = useState<SecurityStatus | null>(null);
  const [readState, setReadState] = useState<'loading'|'ready'|'unavailable'>('loading');
  const [notice, setNotice] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const version = useRef(0);

  const read = async (): Promise<SecurityStatus | null> => {
    try {
      const response=await fetchWithTimeout('/api/admin/security',{cache:'no-store'});
      const data=await response.json().catch(()=>null);
      if(!response.ok || data?.ok!==true || typeof data.customPasswordSet!=='boolean' || typeof data.envBackupSet!=='boolean' ||
        typeof data.googleLoginConfigured!=='boolean' || typeof data.gmail?.connected!=='boolean' ||
        (data.gmail.connected && (typeof data.gmail.email!=='string'||!data.gmail.email.includes('@')))) return null;
      return data;
    } catch { return null; }
  };
  const load = async () => {
    const current=++version.current;
    setReadState('loading');setStatus(null);
    const value=await read();
    if(current!==version.current)return null;
    setStatus(value);setReadState(value?'ready':'unavailable');
    if(!value)say('Security settings unavailable. No changes enabled.');
    return value;
  };
  useEffect(() => { void load(); return ()=>{version.current++;}; }, []);
  const savePassword = async () => {
    if(readState!=='ready'||!status||pending.current)return;
    if(password!==confirmPassword){say('Passwords do not match');return;}
    if(password.length<12||password.length>128||!/[a-zA-Z]/.test(password)||!/[0-9]/.test(password)){say('Use 12 to 128 characters, including a letter and a number.');return;}
    pending.current=true;setSaving(true);setNotice('');
    try {
      const fresh=await read();
      if(!fresh||fresh.customPasswordSet!==status.customPasswordSet||fresh.envBackupSet!==status.envBackupSet){
        setStatus(null);setReadState('unavailable');setNotice('Security state changed or could not be confirmed. Refresh before making changes.');return;
      }
      const response=await fetchWithTimeout('/api/admin/security',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password})});
      const data=await response.json().catch(()=>null);
      const accepted=response.ok&&data?.ok===true&&typeof data.reauthenticate==='boolean';
      if(accepted&&data.reauthenticate){location.assign('/admin');return;}
      const checked=await load();
      setNotice(accepted&&checked?.customPasswordSet
        ? 'Password update acknowledged; the server reports a custom password. Verify sign-in and check sessions separately.'
        : 'Password result could not be confirmed. Verify sign-in before attempting another change.');
    } catch {
      setStatus(null);setReadState('unavailable');
      setNotice('Connection interrupted. The password result is unknown. Verify sign-in before retrying.');
    } finally {setPassword('');setConfirmPassword('');pending.current=false;setSaving(false);}
  };

  const disconnect=async()=>{
    if(readState!=='ready'||!status?.gmail.connected||pending.current)return;
    if(!confirm('Disconnect Gmail from the Control Room? You can reconnect later.'))return;
    pending.current=true;setSaving(true);setNotice('');
    try{
      const fresh=await read();
      if(!fresh?.gmail.connected||fresh.gmail.email!==status.gmail.email){
        setStatus(null);setReadState('unavailable');setNotice('Gmail state changed or could not be confirmed. Refresh before continuing.');return;
      }
      const response=await fetchWithTimeout('/api/admin/gmail',{method:'DELETE'});
      const data=await response.json().catch(()=>null);
      const checked=await load();
      setNotice(response.ok&&data?.ok===true&&checked?.gmail.connected===false
        ? 'Disconnect acknowledged; the server no longer reports a connected mailbox.'
        : 'Disconnect result not confirmed. Refresh before attempting another change.');
    }catch{setStatus(null);setReadState('unavailable');setNotice('Disconnect result unknown. Refresh before retrying.');}
    finally{pending.current=false;setSaving(false);}
  };

  return <div className="cr-security" aria-label="Owner security">
    {notice&&<p role="status" className="cr-security-state">{notice}</p>}
    {readState!=='ready'&&<section className="cr-panel" aria-label="Security status"><p role="status">{readState==='loading'?'Loading security settings…':'Security settings unavailable. No changes enabled.'}</p><button type="button" disabled={saving||readState==='loading'} onClick={()=>void load()}>Refresh security settings</button></section>}
    {readState==='ready'&&status&&<>
    <section className="cr-panel" aria-labelledby="cr-security-password">
      <h2 id="cr-security-password">Control Room password</h2>
      <p className="cr-muted">Choose your own password. It is stored as a salted hash, never as readable text. The configured owner access method is separate. A reported password state is not a test of sign-in or session invalidation.</p>
      <p className="cr-security-state" role="status">{status.customPasswordSet ? 'Server reports a custom password' : 'Server reports no stored custom password'} · {status.envBackupSet ? 'Backup code configured' : 'No backup code reported'}</p>
      <div className="cr-fieldset">
        <label className="cr-field">New password<input type="password" autoComplete="new-password" placeholder="12 or more characters" disabled={saving} value={password} onChange={(event) => setPassword(event.target.value)} /></label>
        <label className="cr-field">Confirm new password<input type="password" autoComplete="new-password" disabled={saving} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></label>
        <div className="cr-actions"><button type="button" className="cr-primary" disabled={saving || !password || !confirmPassword} onClick={savePassword}>{saving ? 'Saving…' : 'Set my password'}</button></div>
      </div>
    </section>
    <section className="cr-panel" aria-labelledby="cr-security-google">
      <h2 id="cr-security-google">Google & Gmail</h2>
      <p className="cr-muted">Google Sign-In controls access. Gmail access is separate and lets the Booking Desk and Inbox read and send mail.</p>
      <p className="cr-security-state">Google login configuration reported: {status.googleLoginConfigured ? 'configured' : 'not configured'}</p>
      {status.gmail.connected ? <div className="cr-actions">
        <p className="cr-notice success">Connected as {status.gmail.email}</p>
        <button type="button" className="cr-secondary" disabled={saving} onClick={disconnect}>Disconnect Gmail</button>
      </div> : <><p>No stored mailbox connection reported. Mail Studio manages company mail.</p>{!saving&&<GmailConnectButton clientId={googleClientId} onConnected={() => { void load(); }} />}</>}
    </section>
    </>}
    {onOpen && <section className="cr-panel" aria-labelledby="cr-security-sessions">
      <h2 id="cr-security-sessions">Signed-in devices</h2>
      <p className="cr-muted">Inspect the session information currently available. An unavailable directory is not evidence that sessions ended.</p>
      <div className="cr-actions"><button type="button" className="cr-secondary" onClick={() => onOpen('Sessions')}>Open sessions</button></div>
    </section>}
  </div>;
}
