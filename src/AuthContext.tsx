import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import type { Role } from './types';

export type Profile = {
  id: string;
  nome: string;
  email: string;
  perfil: Role;
  ativo?: boolean;
  created_at?: string;
};

type Ctx = {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  signOut: () => Promise<void>;
  reloadProfile: () => Promise<void>;
};

const C = createContext<Ctx>({
  user: null,
  profile: null,
  loading: true,
  signOut: async () => {},
  reloadProfile: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => load(data.session?.user || null));
    const { data } = supabase.auth.onAuthStateChange((_, s) => load(s?.user || null));
    return () => data.subscription.unsubscribe();
  }, []);

  async function load(u: User | null) {
    setUser(u);
    if (u) {
      const { data } = await supabase.from('perfis').select('*').eq('id', u.id).single();
      if (data && data.ativo === false) {
        // Usuário desativado não deve acessar o sistema (Regra 3)
        await supabase.auth.signOut();
        setUser(null);
        setProfile(null);
        alert('Sua conta está desativada. Entre em contato com o Administrador do sistema.');
      } else {
        setProfile(data);
      }
    } else {
      setProfile(null);
    }
    setLoading(false);
  }

  async function reloadProfile() {
    if (user) {
      await load(user);
    }
  }

  return (
    <C.Provider
      value={{
        user,
        profile,
        loading,
        signOut: async () => {
          await supabase.auth.signOut();
        },
        reloadProfile,
      }}
    >
      {children}
    </C.Provider>
  );
}

export const useAuth = () => useContext(C);
