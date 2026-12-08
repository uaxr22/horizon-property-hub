import { useEffect, useState } from 'react';
import { api, post } from '../api';
import { useToast } from '../components/Toast';

export default function Integrations() {
  const toast = useToast();
  const [status, setStatus] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [busy, setBusy] = useState('');
  const [test, setTest] = useState<Record<string, any>>({});

  const load = () => {
    api('/integrations/status').then(setStatus);
    api('/integrations/logs').then(setLogs);
  };
  useEffect(load, []);

  const run = async (key: string, endpoint: string) => {
    setBusy(key);
    try {
      const res = await post(endpoint);
      if (key.endsWith('test')) setTest((t) => ({ ...t, [key]: res }));
      else toast('Completed - see the integration log below');
    } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(''); load(); }
  };

  if (!status) return <div className="page"><p className="dim">Loading…</p></div>;

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <div className="eyebrow">Connected systems</div>
          <h1>Integrations</h1>
          <p className="lede">Horizon Hub sits at the centre: CRM data is synchronised with Dynamics 365 Sales and finance data with Business Central, using one Microsoft Entra ID app registration.</p>
        </div>
      </header>

      <div className="grid-2">
        <section className="card system">
          <div className="system-head">
            <div><h3>Dynamics 365 Sales</h3><div className="dim small">Customer Relationship Management</div></div>
            <span className={`pill ${status.d365.configured ? 'good' : 'warn'}`}>{status.d365.configured ? 'Live' : 'Demo mode'}</span>
          </div>
          <ul className="bullets">
            <li>Accounts, contacts and addresses ⇄ <code>account</code>, <code>contact</code></li>
            <li>Tasks → <code>task</code> · Opportunities ⇄ <code>opportunity</code></li>
            <li>Queries &amp; requests → <code>incident</code> (case)</li>
          </ul>
          <div className="dim small">Org URL: {status.d365.url ?? 'not set (D365_URL)'}</div>
          {test.d365test && <div className={`alert ${test.d365test.ok ? 'ok' : ''}`}>{test.d365test.message}</div>}
          <div className="btn-row">
            <button className="btn ghost" disabled={!!busy} onClick={() => run('d365test', '/integrations/d365/test')}>Test connection</button>
            <button className="btn ghost" disabled={!!busy} onClick={() => run('d365pull', '/integrations/d365/pull')}>Pull from D365</button>
            <button className="btn primary" disabled={!!busy} onClick={() => run('d365sync', '/integrations/d365/sync')}>{busy === 'd365sync' ? 'Syncing…' : 'Full sync'}</button>
          </div>
        </section>

        <section className="card system">
          <div className="system-head">
            <div><h3>Business Central</h3><div className="dim small">Finance system</div></div>
            <span className={`pill ${status.bc.configured ? 'good' : 'warn'}`}>{status.bc.configured ? 'Live' : 'Demo mode'}</span>
          </div>
          <ul className="bullets">
            <li>Chart of accounts and bank accounts ← <code>accounts</code>, <code>bankAccounts</code></li>
            <li>Tenants → <code>customers</code> · Suppliers → <code>vendors</code></li>
            <li>GL transactions → <code>journalLines</code> in journal <b>{status.bc.journal}</b>{status.bc.autoPost ? ' (auto-posted)' : ' (posted by finance in BC)'}</li>
          </ul>
          <div className="dim small">Environment: {status.bc.environment}</div>
          {test.bctest && <div className={`alert ${test.bctest.ok ? 'ok' : ''}`}>{test.bctest.message}</div>}
          <div className="btn-row">
            <button className="btn ghost" disabled={!!busy} onClick={() => run('bctest', '/integrations/bc/test')}>Test connection</button>
            <button className="btn ghost" disabled={!!busy} onClick={() => run('bcgl', '/integrations/bc/post-gl')}>Post GL</button>
            <button className="btn primary" disabled={!!busy} onClick={() => run('bcsync', '/integrations/bc/sync')}>{busy === 'bcsync' ? 'Syncing…' : 'Full sync'}</button>
          </div>
        </section>
      </div>

      {(!status.d365.configured || !status.bc.configured) && (
        <div className="alert">
          Demo mode: sync actions are simulated and logged so you can try every workflow. To connect your trial tenants, set the Azure and Dynamics variables in the server's <code>.env</code> file. The README explains each step.
        </div>
      )}
      <p className="dim small">Scheduled sync: {status.syncIntervalMinutes > 0 ? `every ${status.syncIntervalMinutes} minutes` : 'off (set SYNC_INTERVAL_MINUTES)'}</p>

      <section className="card">
        <h3>Integration log</h3>
        <table>
          <thead><tr><th>Time</th><th>System</th><th>Direction</th><th>Entity</th><th>Status</th><th>Message</th></tr></thead>
          <tbody>
            {logs.map((l) => (
              <tr key={l.id}>
                <td className="nowrap">{new Date(l.created_at).toLocaleString('en-GB')}</td><td>{l.system}</td><td>{l.direction}</td><td>{l.entity}</td>
                <td><span className={`pill ${l.status === 'success' ? 'good' : l.status === 'error' ? 'bad' : 'warn'}`}>{l.status}</span></td>
                <td className="msg">{l.message}</td>
              </tr>
            ))}
            {!logs.length && <tr><td colSpan={6} className="empty">No sync activity yet.</td></tr>}
          </tbody>
        </table>
      </section>
    </div>
  );
}
