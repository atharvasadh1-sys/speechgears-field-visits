import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { ShieldCheck, MapPin, Camera } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { Logo, Alert } from '../components/ui';

export default function Login() {
  const { user, signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  if (user) return <Navigate to="/" replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(null);
    const { error } = await signIn(email.trim(), password);
    if (error) setError(error.message === 'Invalid login credentials' ? 'Incorrect email or password.' : error.message);
    setBusy(false);
  };

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      <div className="flex flex-col justify-between bg-gradient-to-br from-navy-900 via-navy-800 to-teal-700 p-6 text-white lg:w-[44%] lg:p-12">
        <Logo light />
        <div className="my-8 lg:my-0">
          <h1 className="text-2xl font-bold leading-tight lg:text-4xl">Every field visit, recorded at the source.</h1>
          <p className="mt-3 max-w-md text-sm text-navy-100 lg:text-base">
            Live camera photos, device GPS and server timestamps for every doctor, hospital, clinic and CDC visit.
          </p>
          <ul className="mt-6 hidden space-y-3 text-sm text-navy-100 lg:block">
            <li className="flex items-center gap-2"><Camera className="h-4 w-4 text-teal-100" /> In-app camera only – no gallery uploads</li>
            <li className="flex items-center gap-2"><MapPin className="h-4 w-4 text-teal-100" /> GPS, accuracy & address stamped on each photo</li>
            <li className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-teal-100" /> Automated checks for duplicate or suspicious visits</li>
          </ul>
        </div>
        <div className="hidden text-xs text-navy-100/70 lg:block">© {new Date().getFullYear()} Speechgears</div>
      </div>

      <div className="flex flex-1 items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-4">
          <div>
            <h2 className="text-xl font-bold text-navy-900">Sign in</h2>
            <p className="text-sm text-slate-500">Use the login provided by your manager.</p>
          </div>
          {error && <Alert>{error}</Alert>}
          <label className="block">
            <span className="label">Email</span>
            <input className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="block">
            <span className="label">Password</span>
            <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <button className="btn-primary w-full py-3" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <p className="text-center text-xs text-slate-400">Forgot your password? Ask your manager to reset it.</p>
        </form>
      </div>
    </div>
  );
}
