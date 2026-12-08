import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, gbp, num, fmtDate } from '../api';

const C = { primary: '#2b6777', accent: '#c96b3c', grid: '#e7ecee', axis: '#6b7c83' };

export default function Dashboard() {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api('/dashboard').then(setD).catch((e) => setErr(e.message)); }, []);
  if (err) return <div className="page"><div className="alert">{err}</div></div>;
  if (!d) return <div className="page"><p className="dim">Loading dashboard…</p></div>;

  const occ = d.occupancy.units ? Math.round((d.occupancy.let / d.occupancy.units) * 100) : 0;
  const occArea = d.occupancy.area ? Math.round((d.occupancy.let_area / d.occupancy.area) * 100) : 0;
  const openTickets = d.tickets.reduce((s: number, t: any) => s + t.count, 0);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <div className="eyebrow">Portfolio overview</div>
          <h1>Dashboard</h1>
        </div>
      </header>

      <div className="kpis">
        <Kpi label="Annual rent roll" value={gbp(d.rent.rent_roll)} sub={`${d.rent.active} active leases`} />
        <Kpi label="Occupancy" value={`${occ}%`} sub={`${d.occupancy.let}/${d.occupancy.units} units · ${occArea}% by area`} />
        <Kpi label="Open tickets" value={num(openTickets)} sub={d.tickets.map((t: any) => `${t.priority}: ${t.count}`).join(' · ') || 'None'} />
        <Kpi label="Pipeline (weighted)" value={gbp(d.pipeline.weighted)} sub={`${d.pipeline.count} opportunities · ${gbp(d.pipeline.value)} total`} />
        <Kpi label="Client NPS" value={String(d.nps.nps)} sub={`${d.nps.responses} responses · ${d.nps.satisfaction}/5 satisfaction`} />
        <Kpi label="Awaiting Business Central" value={num(d.gl.pending)} sub={d.gl.failed ? `${d.gl.failed} failed postings` : 'GL transactions pending'} tone={d.gl.failed ? 'bad' : undefined} link="/r/gl-transactions" />
        <Kpi label="High risks" value={num(d.risks.high)} sub="Score ≥ 12 (likelihood × impact)" tone={d.risks.high ? 'warn' : undefined} link="/r/risks" />
        <Kpi label="Insurance renewals" value={num(d.insurance.expiring)} sub="Due within 90 days" tone={d.insurance.expiring ? 'warn' : undefined} link="/r/insurance" />
      </div>

      <div className="grid-2">
        <section className="card">
          <h3>Rent roll by building</h3>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={d.byBuilding} margin={{ left: 10, right: 10 }}>
              <CartesianGrid stroke={C.grid} vertical={false} />
              <XAxis dataKey="name" tick={{ fill: C.axis, fontSize: 12 }} tickLine={false} axisLine={false} />
              <YAxis tickFormatter={(v) => `£${v / 1000}k`} tick={{ fill: C.axis, fontSize: 12 }} tickLine={false} axisLine={false} />
              <Tooltip formatter={(v: number) => gbp(v)} />
              <Bar dataKey="rent" name="Annual rent" fill={C.primary} radius={[4, 4, 0, 0]} maxBarSize={56} />
            </BarChart>
          </ResponsiveContainer>
        </section>
        <section className="card">
          <h3>Electricity consumption (kWh, portfolio)</h3>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={d.energy} margin={{ left: 10, right: 10 }}>
              <CartesianGrid stroke={C.grid} vertical={false} />
              <XAxis dataKey="month" tick={{ fill: C.axis, fontSize: 12 }} tickLine={false} axisLine={false} />
              <YAxis tickFormatter={(v) => `${Math.round(v / 1000)}k`} tick={{ fill: C.axis, fontSize: 12 }} tickLine={false} axisLine={false} />
              <Tooltip formatter={(v: number) => num(v)} />
              <Line type="monotone" dataKey="electricity" name="Electricity kWh" stroke={C.primary} strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </section>
      </div>

      <div className="grid-2">
        <section className="card">
          <h3>Lease expiries – next 12 months</h3>
          <table>
            <thead><tr><th>Lease</th><th>Tenant</th><th>Unit</th><th>Expiry</th><th className="num">Rent</th></tr></thead>
            <tbody>
              {d.expiries.map((e: any) => (
                <tr key={e.id}><td>{e.lease_ref}</td><td>{e.tenant}</td><td>{e.unit_code} · {e.building}</td><td>{fmtDate(e.end_date)}</td><td className="num">{gbp(e.annual_rent)}</td></tr>
              ))}
              {!d.expiries.length && <tr><td colSpan={5} className="empty">No expiries in the next 12 months.</td></tr>}
            </tbody>
          </table>
        </section>
        <section className="card">
          <h3>Occupancy by building</h3>
          <table>
            <thead><tr><th>Building</th><th className="num">Units</th><th className="num">Let</th><th>Occupancy</th></tr></thead>
            <tbody>
              {d.byBuilding.map((b: any) => {
                const pct = b.units ? Math.round((b.let / b.units) * 100) : 0;
                return (
                  <tr key={b.id}>
                    <td>{b.name}</td><td className="num">{b.units}</td><td className="num">{b.let}</td>
                    <td><div className="meter"><div style={{ width: `${pct}%` }} /></div><span className="dim small">{pct}%</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <h3 style={{ marginTop: 20 }}>Work orders by status</h3>
          <div className="chips">{d.workOrders.map((w: any) => <span key={w.status} className="chip">{w.status} <b>{w.count}</b></span>)}</div>
        </section>
      </div>
    </div>
  );
}

function Kpi({ label, value, sub, tone, link }: { label: string; value: string; sub: string; tone?: string; link?: string }) {
  const body = (
    <div className={`kpi ${tone ?? ''}`}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      <div className="kpi-sub">{sub}</div>
    </div>
  );
  return link ? <Link to={link} className="kpi-link">{body}</Link> : body;
}
