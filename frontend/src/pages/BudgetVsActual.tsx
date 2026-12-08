import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api, gbp } from '../api';

export default function BudgetVsActual() {
  const [year, setYear] = useState(new Date().getFullYear());
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => { api(`/finance/budget-vs-actual?year=${year}`).then((r) => setRows(r.rows)); }, [year]);
  const pl = rows.filter((r) => ['Income', 'Expense', 'CostOfGoodsSold'].includes(r.category) || r.budget);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <div className="eyebrow">Finance · Business Central</div>
          <h1>Budget vs Actual</h1>
          <p className="lede">Actuals are calculated from GL transactions (debits and credits) for the year. Income is shown as a positive figure.</p>
        </div>
        <div className="actions">
          <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {[0, 1, 2].map((i) => <option key={i}>{new Date().getFullYear() - i}</option>)}
          </select>
        </div>
      </header>
      <section className="card">
        <ResponsiveContainer width="100%" height={280}>
          <BarChart data={pl.map((r) => ({ ...r, label: `${r.gl_account_no} ${r.name ?? ''}` }))} margin={{ left: 10, right: 10 }}>
            <CartesianGrid stroke="#e7ecee" vertical={false} />
            <XAxis dataKey="label" tick={{ fill: '#6b7c83', fontSize: 11 }} tickLine={false} axisLine={false} interval={0} />
            <YAxis tickFormatter={(v) => `£${Math.round(v / 1000)}k`} tick={{ fill: '#6b7c83', fontSize: 12 }} tickLine={false} axisLine={false} />
            <Tooltip formatter={(v: number) => gbp(v)} />
            <Legend />
            <Bar dataKey="budget" name="Budget" fill="#a9c3ca" radius={[4, 4, 0, 0]} maxBarSize={40} />
            <Bar dataKey="actual" name="Actual" fill="#2b6777" radius={[4, 4, 0, 0]} maxBarSize={40} />
          </BarChart>
        </ResponsiveContainer>
      </section>
      <section className="card">
        <table>
          <thead><tr><th>G/L Account</th><th>Name</th><th>Category</th><th className="num">Budget</th><th className="num">Actual</th><th className="num">Variance</th><th className="num">Used</th></tr></thead>
          <tbody>
            {rows.map((r) => {
              const variance = r.budget - r.actual;
              const used = r.budget ? Math.round((r.actual / r.budget) * 100) : null;
              const over = r.category === 'Expense' && r.actual > r.budget && r.budget > 0;
              return (
                <tr key={r.gl_account_no}>
                  <td>{r.gl_account_no}</td><td>{r.name ?? <span className="dim">Unknown account</span>}</td><td>{r.category}</td>
                  <td className="num">{gbp(r.budget)}</td><td className="num">{gbp(r.actual)}</td>
                  <td className={`num ${over ? 'neg' : ''}`}>{gbp(variance)}</td><td className="num">{used === null ? '—' : `${used}%`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
