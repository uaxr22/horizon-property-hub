import { NavLink, Navigate, Outlet, Route, Routes, useNavigate } from 'react-router-dom';
import { auth } from './api';
import { modules } from './resources';
import Dashboard from './pages/Dashboard';
import ResourcePage from './pages/ResourcePage';
import BudgetVsActual from './pages/BudgetVsActual';
import Integrations from './pages/Integrations';
import Login from './pages/Login';

function Shell() {
  const nav = useNavigate();
  if (!auth.token) return <Navigate to="/login" replace />;
  let user: any = {};
  try { user = JSON.parse(localStorage.getItem('horizon_user') || '{}'); } catch { /* ignore */ }
  const logout = () => { auth.clear(); nav('/login'); };

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><span className="logo">H</span><div><b>Horizon Hub</b><small>Property management</small></div></div>
        <nav>
          <NavLink to="/" end className="nav-item">Dashboard</NavLink>
          {modules.map((m) => (
            <div key={m.name} className="nav-group">
              <div className="nav-title">{m.name}<small>{m.subtitle}</small></div>
              {m.items.map((i) => <NavLink key={i.to} to={i.to} className="nav-item">{i.label}</NavLink>)}
            </div>
          ))}
          <div className="nav-group">
            <div className="nav-title">System</div>
            <NavLink to="/integrations" className="nav-item">Integrations</NavLink>
          </div>
        </nav>
        <div className="user">
          <div><b>{user.name ?? 'User'}</b><small>{user.email}</small></div>
          <button className="link" onClick={logout}>Sign out</button>
        </div>
      </aside>
      <main className="main"><Outlet /></main>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<Shell />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/r/:resource" element={<ResourcePage />} />
        <Route path="/budget-vs-actual" element={<BudgetVsActual />} />
        <Route path="/integrations" element={<Integrations />} />
        <Route path="*" element={<Navigate to="/" />} />
      </Route>
    </Routes>
  );
}
