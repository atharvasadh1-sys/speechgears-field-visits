import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { LayoutDashboard, ListChecks, Map, Users, LogOut, PlusCircle, History } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { Logo } from './ui';

export default function Layout() {
  const { profile, isAdmin, signOut } = useAuth();
  const nav = useNavigate();
  const links = isAdmin
    ? [
        { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
        { to: '/admin/visits', label: 'Visits', icon: ListChecks },
        { to: '/admin/map', label: 'Map', icon: Map },
        { to: '/admin/team', label: 'Team', icon: Users },
      ]
    : [
        { to: '/visits', label: 'My Visits', icon: History, end: true },
        { to: '/visits/new', label: 'New Visit', icon: PlusCircle },
      ];

  return (
    <div className="min-h-screen pb-20 sm:pb-0">
      <header className="sticky top-0 z-[500] bg-navy-800 text-white shadow">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2.5">
          <Logo light size="sm" />
          <nav className="hidden items-center gap-1 sm:flex">
            {links.map((l) => (
              <NavLink key={l.to} to={l.to} end={l.end}
                className={({ isActive }) => `flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-white/15 text-white' : 'text-navy-100 hover:bg-white/10'}`}>
                <l.icon className="h-4 w-4" /> {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-3">
            <div className="hidden text-right leading-tight md:block">
              <div className="text-sm font-semibold">{profile?.full_name}</div>
              <div className="text-[11px] text-teal-100">{isAdmin ? 'Admin / Manager' : profile?.employee_id || 'Salesperson'}</div>
            </div>
            <button onClick={async () => { await signOut(); nav('/login'); }}
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm text-navy-100 hover:bg-white/10" title="Sign out">
              <LogOut className="h-4 w-4" /><span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-3 py-4 sm:px-4 sm:py-6">
        <Outlet />
      </main>

      {/* Mobile bottom navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-[500] flex border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] sm:hidden">
        {links.map((l) => (
          <NavLink key={l.to} to={l.to} end={l.end}
            className={({ isActive }) => `flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${isActive ? 'text-teal-600' : 'text-slate-500'}`}>
            <l.icon className="h-5 w-5" /> {l.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
