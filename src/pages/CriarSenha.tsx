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

  useEffect(() => {
    const hash = window.location.hash;
    const hasHashToken = hash.includes('access_token=') || hash.includes('type=recovery');

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && session)) {
        setStage('form');
      }
    });

    supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        setStage('form');
      } else if (!hasHashToken) {
        setStage('expired');
      } else {
        const timer = setTimeout(() => {
          supabase.auth.getSession().then(({ data: d2 }) => {
            if (d2.session) setStage('form');
            else setStage('expired');
          });
        }, 4000);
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
      const { data: userData, error: updateErr } = await supabase.auth.updateUser({ password: pwd });
      if (updateErr) throw updateErr;

      const userId = userData.user?.id;
      if (userId) {
        await supabase.rpc('concluir_primeiro_acesso', { p_user_id: userId });

        const { data: perfilData } = await supabase
          .from('perfis')
          .select('perfil')
          .eq('id', userId)
          .single();

        setStage('success');

        setTimeout(() => {
          const target = getDefaultRoute(perfilData?.perfil as Role);
          navigate(target, { replace: true });
        }, 2000);
      } else {
        setStage('success');
        setTimeout(() => navigate('/'), 2000);
      }
    } catch (err: any) {
      setErroMsg(err.message || 'Erro ao definir a senha. Tente novamente.');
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
            <p style={{ margin: 0, fontSize: 14 }}>Validando link de primeiro acesso...</p>
          </div>
        )}

        {stage === 'expired' && (
          <div style={{ textAlign: 'center', padding: '8px 0' }}>
            <AlertCircle size={36} style={{ color: '#DC2626', marginBottom: 12 }} />
            <h2 className="login-title" style={{ fontSize: 20 }}>Link expirado</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: 13, marginBottom: 20 }}>
              Este link de primeiro acesso expirou ou já foi utilizado. Solicite um novo link na tela de login em <b>"Primeiro acesso"</b>.
            </p>
            <button className="login-submit" onClick={() => navigate('/')}>
              Voltar ao login
            </button>
          </div>
        )}

        {stage === 'success' && (
          <div style={{ textAlign: 'center', padding: '8px 0' }}>
            <CheckCircle2 size={36} style={{ color: '#16A34A', marginBottom: 12 }} />
            <h2 className="login-title" style={{ fontSize: 20 }}>Senha criada com sucesso!</h2>
            <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
              Seu acesso foi ativado. Você será redirecionado para o sistema em instantes.
            </p>
          </div>
        )}

        {stage === 'form' && (
          <form onSubmit={handleSave} noValidate>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <KeyRound size={20} style={{ color: 'var(--primary)' }} />
              <h2 className="login-title" style={{ margin: 0, fontSize: 20 }}>Criar sua senha</h2>
            </div>
            <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: '0 0 20px' }}>
              Defina sua nova senha para ativar seu primeiro acesso. Mínimo de 8 caracteres.
            </p>

            {erroMsg && (
              <div className="login-alert" role="alert" style={{ marginBottom: 14 }}>
                <AlertCircle size={14} style={{ marginRight: 6, flexShrink: 0 }} />
                {erroMsg}
              </div>
            )}

            <div className="login-field">
              <label htmlFor="cp-pwd">Nova senha</label>
              <div className="login-pwd-wrap">
                <input
                  id="cp-pwd"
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
              <label htmlFor="cp-confirm">Confirmar nova senha</label>
              <div className="login-pwd-wrap">
                <input
                  id="cp-confirm"
                  type={showConfirm ? 'text' : 'password'}
                  placeholder="Repita a nova senha"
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
                : <><KeyRound size={18} /> Definir senha e acessar</>
              }
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
