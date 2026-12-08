import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { post, auth } from '../api';

export default function Login() {
  const nav = useNavigate();
  const [email, setEmail] = useState('admin@horizon.local');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try {
      const res = await post('/auth/login', { email, password });
      auth.set(res.token);
      localStorage.setItem('horizon_user', JSON.stringify(res.user));
      nav('/');
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="login">
      <form className="login-card" onSubmit={submit}>
        <div className="brand big"><span className="logo">H</span><div><b>Horizon Hub</b><small>Property management</small></div></div>
        <label className="field"><span>Email</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label className="field"><span>Password</span><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoFocus /></label>
        {err && <div className="alert">{err}</div>}
        <button className="btn primary full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="dim small">Connected to Dynamics 365 Sales and Business Central</p>
      </form>
    </div>
  );
}
