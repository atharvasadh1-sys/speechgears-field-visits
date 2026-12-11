import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { isConfigured } from './lib/supabase';
import { AuthProvider, useAuth } from './lib/auth';
import Layout from './components/Layout';
import { Spinner, Logo, Alert } from './components/ui';
import Login from './pages/Login';
import MyVisits from './pages/sales/MyVisits';
import NewVisit from './pages/sales/NewVisit';

// Admin pages are loaded on demand so the salesperson app stays light on mobile data.
const Dashboard = lazy(() => import('./pages/admin/Dashboard'));
const Visits = lazy(() => import('./pages/admin/Visits'));
const VisitDetail = lazy(() => import('./pages/admin/VisitDetail'));
const MapView = lazy(() => import('./pages/admin/MapView'));
const Team = lazy(() => import('./pages/admin/Team'));

function NotConfigured() {
  return (
    <div className="mx-auto max-w-xl space-y-4 p-6">
      <Logo />
      <Alert tone="warn">
        <b>Setup needed.</b> The app is not connected to a database yet. Add <code>VITE_SUPABASE_URL</code> and{' '}
        <code>VITE_SUPABASE_ANON_KEY</code> (see README → Step 3) and rebuild / redeploy.
      </Alert>
    </div>
  );
}

function Guard({ admin, children }) {
  const { user, profile, isAdmin, loading, profileError, signOut } = useAuth();
  if (loading) return <Spinner label="Loading…" className="min-h-screen" />;
  if (!user) return <Navigate to="/login" replace />;
  if (!profile || !profile.is_active) {
    return (
      <div className="mx-auto max-w-md space-y-4 p-6">
        <Logo />
        <Alert>
          {profileError || (!profile ? 'Your login has no Speechgears profile. Ask an admin to check your account.' : 'Your account has been deactivated. Contact your manager.')}
        </Alert>
        <button className="btn-outline" onClick={signOut}>Sign out</button>
      </div>
    );
  }
  if (admin && !isAdmin) return <Navigate to="/visits" replace />;
  if (!admin && isAdmin) return <Navigate to="/admin" replace />;
  return <Suspense fallback={<Spinner label="Loading…" />}>{children}</Suspense>;
}

function Home() {
  const { user, isAdmin, loading } = useAuth();
  if (loading) return <Spinner label="Loading…" className="min-h-screen" />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={isAdmin ? '/admin' : '/visits'} replace />;
}

export default function App() {
  if (!isConfigured) return <NotConfigured />;
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<Home />} />
        <Route element={<Guard><Layout /></Guard>}>
          <Route path="/visits" element={<MyVisits />} />
          <Route path="/visits/new" element={<NewVisit />} />
        </Route>
        <Route element={<Guard admin><Layout /></Guard>}>
          <Route path="/admin" element={<Dashboard />} />
          <Route path="/admin/visits" element={<Visits />} />
          <Route path="/admin/visits/:id" element={<VisitDetail />} />
          <Route path="/admin/map" element={<MapView />} />
          <Route path="/admin/team" element={<Team />} />
        </Route>
        <Route path="*" element={<Home />} />
      </Routes>
    </AuthProvider>
  );
}
