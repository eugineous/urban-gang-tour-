'use client';

// Owner-only (the tab is hidden from crew accounts; /api/admin/setup and
// /api/admin/backup are super_admin-gated server-side).
export default function SystemPanel({ onOpen, onRepair, repairMessage }: { onOpen: (tab: string) => void; onRepair: () => void; repairMessage: string }) {
  return <div className="cr-system">
    <section className="cr-system-card" aria-labelledby="cr-system-health">
      <h2 id="cr-system-health">Jobs & deliveries</h2>
      <p>Receipt emails, enquiry replies and payment follow-ups run in the background. Check them here when something looks stuck. Checking never charges a customer or resends on its own.</p>
      <div className="cr-system-links"><a href="/admin/email-delivery" className="cr-system-link">Delivery status</a><button type="button" onClick={() => onOpen('Urban News')}>Urban News engine</button></div>
    </section>
    <section className="cr-system-card" aria-labelledby="cr-system-access">
      <h2 id="cr-system-access">Access & security</h2>
      <p>Manage the owner password, permitted Google accounts, staff roles and signed-in sessions. These settings decide who can enter the Control Room.</p>
      <div className="cr-system-links"><button type="button" onClick={() => onOpen('Security')}>Security</button><button type="button" onClick={() => onOpen('Admins')}>Admins</button><button type="button" onClick={() => onOpen('Sessions')}>Sessions</button></div>
    </section>
    <section className="cr-system-card" aria-labelledby="cr-system-tools">
      <h2 id="cr-system-tools">Maintenance</h2>
      <p>Repair creates missing tables. The CSV export omits credentials but contains personal data. Keep it private. Use encrypted backups for recovery.</p>
      <div className="cr-system-links"><button type="button" onClick={onRepair}>Check / repair database</button><a href="/api/admin/backup" className="cr-system-link">Download database CSV export</a></div>
      {repairMessage && <p role="status" className="cr-system-result">{repairMessage}</p>}
    </section>
  </div>;
}
