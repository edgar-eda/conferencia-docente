import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { getDefaultRoute } from '../lib/permissions';
import type { Role } from '../types';
import { Eye, EyeOff, KeyRound, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import logo from '../assets/LOGO.png';

type Stage = 'loading' | 'form' | 'success' | 'error' | 'expired';

export default function CriarSenha() {
  const navigate = useNavigate();
  const [stage, setStage] = useState<Stage>('loading');
  const [pwd, setPwd] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [erroMsg, setErroMsg] = useState('');

  // Supabase injeta o token de recuperação no hash da URL.
  // O evento PASSWORD_RECOVERY indica que há uma sessão válida para redefinição.
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && session)) {
        setStage('form');
      } else if (event === 'SIGNED_OUT') {
        setStage('expired');
      }
    });

    // Verificar sessão já existente (reload da página)
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        setStage('form');
      } else {
        // Aguarda o evento — o Supabase processa o hash automaticamente
        const timer = setTimeout(() => {
          supabase.auth.getSession().then(({ data: d2 }) => {
            if (!d2.session) setStage('expired');
          });
        }, 3000);
        return () => clearTimeout(timer);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setErroMsg('');

    if (pwd.length < 8) {
      setErroMsg('A senha deve ter pelo menos 8 caracteres.');
      return;
    }
    if (pwd !== confirm) {
      setErroMsg('As senhas não conferem.');
      return;
    }

    setSaving(true);
    try {
      // 1. Atualizar senha no Auth
      const { error: pwdErr } = await supabase.auth.updateUser({ password: pwd });
      if (pwdErr) throw pwdErr;

      // 2. Obter sessão atual para pegar o user id
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData?.session?.user?.id;

      if (userId) {
        // 3. Marcar primeiro acesso como concluído via RPC
        await supabase.rpc('concluir_primeiro_acesso', { p_user_id: userId });
      }

      // 4. Carregar perfil para saber para onde redirecionar
      let role: Role | null = null;
      if (userId) {
        const { data: perfil } = await supabase
          .from('perfis')
          .select('perfil, ativo')
          .eq('id', userId)
          .single();
        if (perfil?.ativo) {
          role = perfil.perfil as Role;
        }
      }

      setStage('success');

      // 5. Redirecionar após 2s
      setTimeout(() => {
        navigate(getDefaultRoute(role));
      }, 2000);
    } catch (err: any) {
      setErroMsg(err.message || 'Erro ao salvar a senha. Tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="login-page">
      <div className="login-card" style={{ maxWidth: 400 }}>
        <img
          src={logo}
          alt="Conferência Docente"
          className="login-logo"
          onError={e => { e.currentTarget.style.display = 'none'; }}
        />

        {stage === 'loading' && (
          <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-muted)' }}>
            <Loader2 size={32} className="spin" style={{ marginBottom: 12 }} />
            <p style={{ margin: 0, fontSize: 14 }}>Validando link de acesso...</p>
          </div>
        )}

        {stage === 'expired' && (
          <div style={{ textAlign: 'center', padding: '8px 0' }}>
            <AlertCircle size={36} style={{ color: '#DC2626', marginBottom: 12 }} />
            <h2 className="login-title" style={{ fontSize: 20 }}>Link expirado</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 20 }}>
              Este link não é mais válido. Solicite um novo link de acesso na tela de login.
            </p>
            <button
              className="login-submit"
              onClick={() => navigate('/')}
            >
              Voltar ao login
            </button>
          </div>
        )}

        {stage === 'success' && (
          <div style={{ textAlign: 'center', padding: '8px 0' }}>
            <CheckCircle2 size={36} style={{ color: '#16A34A', marginBottom: 12 }} />
            <h2 className="login-title" style={{ fontSize: 20 }}>Senha criada!</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
              Sua senha foi definida com sucesso. Redirecionando...
            </p>
          </div>
        )}

        {stage === 'form' && (
          <form onSubmit={handleSave} noValidate>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <KeyRound size={20} style={{ color: 'var(--primary)' }} />
              <h2 className="login-title" style={{ margin: 0, fontSize: 20 }}>Criar senha</h2>
            </div>
            <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: '0 0 20px' }}>
              Defina sua senha de acesso ao sistema. Mínimo de 8 caracteres.
            </p>

            {erroMsg && (
              <div className="login-alert" role="alert" style={{ marginBottom: 14 }}>
                <AlertCircle size={14} style={{ marginRight: 6, flexShrink: 0 }} />
                {erroMsg}
              </div>
            )}

            <div className="login-field">
              <label htmlFor="cs-pwd">Nova senha</label>
              <div className="login-pwd-wrap">
                <input
                  id="cs-pwd"
                  type={showPwd ? 'text' : 'password'}
                  placeholder="Mínimo 8 caracteres"
                  value={pwd}
                  onChange={e => { setPwd(e.target.value); setErroMsg(''); }}
                  disabled={saving}
                  required
                  minLength={8}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="login-pwd-toggle"
                  onClick={() => setShowPwd(!showPwd)}
                  tabIndex={-1}
                  aria-label={showPwd ? 'Ocultar senha' : 'Mostrar senha'}
                >
                  {showPwd ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div className="login-field" style={{ marginTop: 12 }}>
              <label htmlFor="cs-confirm">Confirmar senha</label>
              <div className="login-pwd-wrap">
                <input
                  id="cs-confirm"
                  type={showConfirm ? 'text' : 'password'}
                  placeholder="Repita a senha"
                  value={confirm}
                  onChange={e => { setConfirm(e.target.value); setErroMsg(''); }}
                  disabled={saving}
                  required
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="login-pwd-toggle"
                  onClick={() => setShowConfirm(!showConfirm)}
                  tabIndex={-1}
                  aria-label={showConfirm ? 'Ocultar senha' : 'Mostrar senha'}
                >
                  {showConfirm ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="login-submit"
              disabled={saving}
              style={{ marginTop: 20 }}
            >
              {saving
                ? <><Loader2 size={18} className="spin" /> Salvando...</>
                : <><KeyRound size={18} /> Salvar senha</>
              }
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
