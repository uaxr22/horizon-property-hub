import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, post, put, del, gbp, num, fmtDate, downloadCsv } from '../api';
import { resourcesByKey, refLabel, Field, ResourceConfig } from '../resources';
import { useToast } from '../components/Toast';

type Lookups = Record<string, Map<number, string>>;

function useLookups(cfg: ResourceConfig | undefined) {
  const [lookups, setLookups] = useState<Lookups>({});
  useEffect(() => {
    if (!cfg) return;
    const refs = Array.from(new Set(cfg.fields.filter((f) => f.type === 'ref' && f.ref).map((f) => f.ref!)));
    Promise.all(refs.map((r) => api<any[]>(`/${r}`).then((rows) => [r, new Map(rows.map((x) => [x.id, refLabel[r]?.(x) ?? String(x.id)]))] as const)))
      .then((pairs) => setLookups(Object.fromEntries(pairs)))
      .catch(() => setLookups({}));
  }, [cfg]);
  return lookups;
}

const STATUS_TONE: Record<string, string> = {
  Active: 'good', Let: 'good', Completed: 'good', Resolved: 'good', Closed: 'muted', Posted: 'good', Approved: 'good', Operational: 'good', Invoiced: 'muted', Received: 'info', Sent: 'info',
  Vacant: 'warn', Pending: 'warn', Open: 'info', New: 'info', 'In Progress': 'info', Assigned: 'info', Scheduled: 'info', 'Under Offer': 'info', Draft: 'muted', Ordered: 'info',
  Failed: 'bad', Expired: 'bad', Terminated: 'bad', Blocked: 'bad', Lapsed: 'bad', Mitigating: 'warn', Accepted: 'muted',
  P1: 'bad', P2: 'warn', P3: 'info', P4: 'muted', Critical: 'bad', High: 'warn', Medium: 'info', Normal: 'info', Low: 'muted',
};

function Cell({ field, value, lookups }: { field: Field; value: any; lookups: Lookups }) {
  if (value === null || value === undefined || value === '') return <span className="dim">—</span>;
  switch (field.type) {
    case 'money': return <span className="num">{gbp(value)}</span>;
    case 'number': return <span className="num">{num(value)}</span>;
    case 'date': return <>{fmtDate(value)}</>;
    case 'bool': return <>{value ? 'Yes' : 'No'}</>;
    case 'ref': return <>{lookups[field.ref!]?.get(value) ?? `#${value}`}</>;
    case 'select': return <span className={`pill ${STATUS_TONE[value] ?? ''}`}>{value}</span>;
    default:
      if (field.name === 'bc_status') return <span className={`pill ${STATUS_TONE[value] ?? ''}`}>{value}</span>;
      return <>{String(value)}</>;
  }
}

function FormField({ field, value, onChange, lookups }: { field: Field; value: any; onChange: (v: any) => void; lookups: Lookups }) {
  const common = { id: field.name, required: field.required };
  let input;
  switch (field.type) {
    case 'select':
      input = <select {...common} value={value ?? ''} onChange={(e) => onChange(e.target.value)}><option value="">—</option>{field.options!.map((o) => <option key={o}>{o}</option>)}</select>;
      break;
    case 'ref':
      input = (
        <select {...common} value={value ?? ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>
          <option value="">—</option>
          {Array.from(lookups[field.ref!]?.entries() ?? []).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      );
      break;
    case 'textarea': input = <textarea {...common} rows={4} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />; break;
    case 'bool': input = <select {...common} value={value ? 'true' : 'false'} onChange={(e) => onChange(e.target.value === 'true')}><option value="true">Yes</option><option value="false">No</option></select>; break;
    case 'date': input = <input {...common} type="date" value={value ? String(value).slice(0, 10) : ''} onChange={(e) => onChange(e.target.value)} />; break;
    case 'number': case 'money': input = <input {...common} type="number" step="any" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />; break;
    case 'email': input = <input {...common} type="email" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />; break;
    default: input = <input {...common} value={value ?? ''} onChange={(e) => onChange(e.target.value)} />;
  }
  return (
    <label className={`field ${field.type === 'textarea' ? 'wide' : ''}`} htmlFor={field.name}>
      <span>{field.label}{field.required && ' *'}</span>
      {input}
    </label>
  );
}

export default function ResourcePage() {
  const { resource = '' } = useParams();
  const cfg = resourcesByKey[resource];
  const toast = useToast();
  const lookups = useLookups(cfg);
  const [rows, setRows] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    setLoading(true);
    api<any[]>(`/${resource}${q ? `?q=${encodeURIComponent(q)}` : ''}`)
      .then(setRows).catch((e) => toast(e.message, 'error')).finally(() => setLoading(false));
  };
  useEffect(() => { setQ(''); setEditing(null); }, [resource]);
  useEffect(() => { const t = setTimeout(load, q ? 250 : 0); return () => clearTimeout(t); }, [resource, q]); // eslint-disable-line

  const listFields = useMemo(() => cfg?.fields.filter((f) => f.list !== false) ?? [], [cfg]);
  if (!cfg) return <div className="page"><h1>Not found</h1></div>;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const body: any = {};
      for (const f of cfg.fields) if (f.form !== false && editing[f.name] !== undefined) body[f.name] = editing[f.name];
      if (editing.id) await put(`/${resource}/${editing.id}`, body); else await post(`/${resource}`, body);
      toast(`${cfg.singular} saved`);
      setEditing(null);
      load();
    } catch (err: any) { toast(err.message, 'error'); } finally { setBusy(false); }
  };

  const remove = async (row: any) => {
    if (!confirm(`Delete this ${cfg.singular.toLowerCase()}?`)) return;
    try { await del(`/${resource}/${row.id}`); toast('Deleted'); load(); } catch (err: any) { toast(err.message, 'error'); }
  };

  const runAction = async (endpoint: string, confirmText?: string) => {
    if (confirmText && !confirm(confirmText)) return;
    setBusy(true);
    try {
      const res = await post(endpoint);
      toast(summarise(res));
      load();
    } catch (err: any) { toast(err.message, 'error'); } finally { setBusy(false); }
  };

  const toolbar = [...(cfg.toolbar ?? [])];
  if (cfg.sync === 'd365') toolbar.push({ label: 'Sync with Dynamics 365', endpoint: '/integrations/d365/sync' });

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <div className="eyebrow">{cfg.module}{cfg.sync === 'd365' ? ' · Dynamics 365' : cfg.sync === 'bc' ? ' · Business Central' : ''}</div>
          <h1>{cfg.title}</h1>
          {cfg.description && <p className="lede">{cfg.description}</p>}
        </div>
        <div className="actions">
          {toolbar.map((t) => <button key={t.label} className="btn ghost" disabled={busy} onClick={() => runAction(t.endpoint, t.confirm)}>{t.label}</button>)}
          <button className="btn ghost" onClick={() => downloadCsv(resource).catch((e) => toast(e.message, 'error'))}>Export CSV</button>
          <button className="btn primary" onClick={() => setEditing({})}>New {cfg.singular}</button>
        </div>
      </header>

      <div className="card">
        <div className="table-tools">
          <input className="search" placeholder={`Search ${cfg.title.toLowerCase()}…`} value={q} onChange={(e) => setQ(e.target.value)} />
          <span className="dim">{loading ? 'Loading…' : `${rows.length} record${rows.length === 1 ? '' : 's'}`}</span>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {listFields.map((f) => <th key={f.name} className={f.type === 'money' || f.type === 'number' ? 'num' : ''}>{f.label}</th>)}
                {cfg.sync && <th>Sync</th>}
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} onDoubleClick={() => setEditing({ ...r })}>
                  {listFields.map((f) => <td key={f.name} className={f.type === 'money' || f.type === 'number' ? 'num' : ''}><Cell field={f} value={r[f.name]} lookups={lookups} /></td>)}
                  {cfg.sync && <td><SyncBadge cfg={cfg} row={r} /></td>}
                  <td className="row-actions">
                    {cfg.actions?.filter((a) => !a.show || a.show(r)).map((a) => (
                      <button key={a.label} className="link" disabled={busy} onClick={() => runAction(a.endpoint(r), a.confirm)}>{a.label}</button>
                    ))}
                    <button className="link" onClick={() => setEditing({ ...r })}>Edit</button>
                    <button className="link danger" onClick={() => remove(r)}>Delete</button>
                  </td>
                </tr>
              ))}
              {!loading && !rows.length && <tr><td colSpan={listFields.length + 2} className="empty">No {cfg.title.toLowerCase()} yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && setEditing(null)}>
          <form className="modal" onSubmit={save}>
            <h2>{editing.id ? `Edit ${cfg.singular}` : `New ${cfg.singular}`}</h2>
            {editing.bc_error && <div className="alert">{editing.bc_error}</div>}
            <div className="form-grid">
              {cfg.fields.filter((f) => f.form !== false).map((f) => (
                <FormField key={f.name} field={f} value={editing[f.name]} lookups={lookups} onChange={(v) => setEditing({ ...editing, [f.name]: v })} />
              ))}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn ghost" onClick={() => setEditing(null)}>Cancel</button>
              <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function SyncBadge({ cfg, row }: { cfg: ResourceConfig; row: any }) {
  const v = row[cfg.syncField!];
  if (cfg.syncField === 'bc_status') return <span className={`pill ${STATUS_TONE[v] ?? ''}`}>{v}</span>;
  if (!v) return <span className="pill muted">Not synced</span>;
  if (String(v).startsWith('demo-')) return <span className="pill warn" title={v}>Demo</span>;
  return <span className="pill good" title={v}>Synced</span>;
}

function summarise(res: any): string {
  if (!res) return 'Done';
  if (Array.isArray(res)) {
    const errs = res.flatMap((r) => r.errors ?? (r.error ? [r.error] : []));
    const parts = res.map((r) => `${r.entity ?? r.step}: ${r.created ?? r.sent ?? 0}${r.updated ? `/${r.updated} upd` : ''}`);
    return errs.length ? `Completed with errors: ${errs[0]}` : `Synced - ${parts.join(', ')}`;
  }
  if (res.created !== undefined && res.updated === undefined) return `Created ${res.created} rent charges`;
  if (res.sent !== undefined) return `${res.demo ? '[Demo] ' : ''}Sent ${res.sent} to Business Central${res.failed ? `, ${res.failed} failed` : ''}`;
  if (res.created !== undefined) return `Created ${res.created}, updated ${res.updated ?? 0}${res.failed ? `, ${res.failed} failed` : ''}`;
  if (res.document_no) return `Created GL transaction ${res.document_no}`;
  if (res.wo_number) return `Created work order ${res.wo_number}`;
  return 'Done';
}
