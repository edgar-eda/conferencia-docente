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
  primeiro_acesso_concluido?: boolean;
  created_at?: string;
};

type Ctx = {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  authError: string | null;        // Mensagem de erro inline (sem alert)
  clearAuthError: () => void;
  signOut: () => Promise<void>;
  reloadProfile: () => Promise<void>;
};

const C = createContext<Ctx>({
  user: null,
  profile: null,
  loading: true,
  authError: null,
  clearAuthError: () => {},
  signOut: async () => {},
  reloadProfile: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    // Sessão inicial
    supabase.auth.getSession().then(({ data }) => {
      const u = data.session?.user || null;
      // Ignorar sessão de recuperação de senha (não vai para o app)
      if (data.session?.user && data.session.user.aud === 'authenticated') {
        load(u);
      } else {
        setLoading(false);
      }
    });

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      // Eventos de recuperação de senha: não carregar perfil nem redirecionar
      if (event === 'PASSWORD_RECOVERY') {
        setLoading(false);
        return;
      }
      load(session?.user || null);
    });

    return () => data.subscription.unsubscribe();
  }, []);

  async function load(u: User | null) {
    setUser(u);
    setAuthError(null);

    if (u) {
      const { data } = await supabase.from('perfis').select('*').eq('id', u.id).single();

      if (!data) {
        // Conta Auth existe mas sem perfil cadastrado
        await supabase.auth.signOut();
        setUser(null);
        setProfile(null);
        setAuthError('Seu usuário ainda não possui acesso a este sistema. Procure o administrador.');
      } else if (data.ativo === false) {
        // Usuário desativado
        await supabase.auth.signOut();
        setUser(null);
        setProfile(null);
        setAuthError('Sua conta está desativada. Entre em contato com o Administrador do sistema.');
      } else {
        setProfile(data);
        // Registrar último acesso via RPC segura (SECURITY DEFINER)
        supabase.rpc('registrar_ultimo_acesso', { p_user_id: u.id }).then(() => {}, () => {});
      }
    } else {
      setProfile(null);
    }

    setLoading(false);
  }

  async function reloadProfile() {
    if (user) await load(user);
  }

  return (
    <C.Provider
      value={{
        user,
        profile,
        loading,
        authError,
        clearAuthError: () => setAuthError(null),
        signOut: async () => { await supabase.auth.signOut(); },
        reloadProfile,
      }}
    >
      {children}
    </C.Provider>
  );
}

export const useAuth = () => useContext(C);
