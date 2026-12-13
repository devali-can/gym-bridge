import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';

export interface WorkspacePage {
  path: string;
  label: string;
  title: string;
}

export function RoleLayout({ basePath, pages }: { basePath: string; pages: readonly WorkspacePage[] }) {
  const { user, logout } = useAuth();

  return (
    <>
      <header className="site-header">
        <div className="container header-row">
          <NavLink to={basePath} className="brand">GymBridge</NavLink>
          <div className="account">
            <span className="account-name">{user?.name}</span>
            <button type="button" className="button-secondary" onClick={logout}>Sign out</button>
          </div>
        </div>
        <nav className="container workspace-nav" aria-label="Workspace">
          {pages.map(({ path, label }) => (
            <NavLink key={path} to={path ? `${basePath}/${path}` : basePath} end={!path}>
              {label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="container workspace">
        <Outlet />
      </main>
    </>
  );
}
