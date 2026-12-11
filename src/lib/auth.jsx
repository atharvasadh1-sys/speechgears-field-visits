import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { supabase } from './supabase';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(undefined); // undefined = not yet known
  const [profile, setProfile] = useState(null);
  const [loadedFor, setLoadedFor] = useState(null);
  const [profileError, setProfileError] = useState(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s ?? null));
    return () => sub.subscription.unsubscribe();
  }, []);

  const uid = session?.user?.id;
  const loadProfile = useCallback(async () => {
    if (!uid) { setProfile(null); setLoadedFor(null); return; }
    setProfileError(null);
    const { data, error } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle();
    if (error) setProfileError(error.message);
    setProfile(data || null);
    setLoadedFor(uid);
  }, [uid]);

  useEffect(() => { loadProfile(); }, [loadProfile]);

  const value = {
    session,
    user: session?.user ?? null,
    profile,
    isAdmin: profile?.role === 'admin' && profile?.is_active,
    loading: session === undefined || (Boolean(uid) && loadedFor !== uid),
    profileError,
    reloadProfile: loadProfile,
    signIn: (email, password) => supabase.auth.signInWithPassword({ email, password }),
    signOut: () => supabase.auth.signOut(),
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
