'use client';
import { useState } from 'react';

// Owner-only (the tab is hidden from crew accounts; /api/admin/setup and
// /api/admin/backup are super_admin-gated server-side).
export default function SystemPanel({ onOpen, onRepair, repairBusy, repairMessage }: { onOpen: (tab: string) => void; onRepair: () => void; repairBusy: boolean; repairMessage: string }) {
  const [backupConfirmed,setBackupConfirmed]=useState(false);
  return <div className="cr-system" aria-label="Owner system">
    <section className="cr-system-card" aria-labelledby="cr-system-health">
      <h2 id="cr-system-health">Jobs & deliveries</h2>
      <p>Receipt emails, enquiry replies and payment follow-ups run in the background. Check them here when something looks stuck. Checking never charges a customer or resends on its own.</p>
      <div className="cr-system-links"><a href="/admin/email-delivery" className="cr-system-link">Delivery status</a><a href="/admin/mail" className="cr-system-link">Mail desk</a></div>
    </section>
    <section className="cr-system-card" aria-labelledby="cr-system-access">
      <h2 id="cr-system-access">Access & security</h2>
      <p>Inspect the owner security configuration, staff directory and available session records. A reported setting is not proof of sign-in or revocation.</p>
      <div className="cr-system-links"><button type="button" onClick={() => onOpen('Security')}>Security</button><button type="button" onClick={() => onOpen('Admins')}>Admins</button><button type="button" onClick={() => onOpen('Sessions')}>Sessions</button></div>
    </section>
    <section className="cr-system-card" aria-labelledby="cr-system-tools">
      <h2 id="cr-system-tools">Maintenance</h2>
      <p>Repair may create or alter database tables. It is a maintenance write, not a health check or a backup. Only run it after a verified recovery backup and review of the active database. The CSV export contains private personal data and is not a full recovery archive.</p>
      <div className="cr-system-links"><label><input type="checkbox" checked={backupConfirmed} disabled={repairBusy} onChange={event=>setBackupConfirmed(event.target.checked)} /> I have verified a recoverable backup and the active destination.</label><button type="button" disabled={repairBusy||!backupConfirmed} onClick={()=>{if(!backupConfirmed||repairBusy)return;setBackupConfirmed(false);onRepair();}}>{repairBusy?"Repair request in progress…":"Run database repair"}</button><a href="/api/admin/backup" className="cr-system-link">Download private CSV export (not backup)</a></div>
      {repairMessage && <p role="status" className="cr-system-result">{repairMessage}</p>}
    </section>
  </div>;
}
