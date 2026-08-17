import { useState, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { Eye, EyeOff, LogIn, Loader2, X, KeyRound, UserPlus, AlertCircle, CheckCircle2, Mail } from 'lucide-react';
import logo from '../assets/LOGO.png';

const VERSION = '1.0.0';
const REMEMBER_KEY = 'confdocente_remember_email';

type Errors = { email?: string; password?: string; general?: string };

function validateEmail(v: string): string | undefined {
  const s = v.trim().toLowerCase();
  if (!s) return 'E-mail é obrigatório';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return 'Formato de e-mail inválido';
  return undefined;
}
function validatePassword(v: string): string | undefined {
  if (!v) return 'Senha é obrigatória';
  if (v.length < 6) return 'Senha deve ter pelo menos 6 caracteres';
  return undefined;
}

// ─── Modal genérico de e-mail ──────────────────────────────────────────────
function ModalEmail({
  title,
  subtitle,
  btnLabel,
  onClose,
  onSend,
}: {
  title: string;
  subtitle: string;
  btnLabel: string;
  onClose: () => void;
  onSend: (email: string) => Promise<void>;
}) {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');

  async function handle(e: FormEvent) {
    e.preventDefault();
    const errEmail = validateEmail(email);
    if (errEmail) { setErr(errEmail); return; }
    setErr('');
    setLoading(true);
    try {
      await onSend(email.trim().toLowerCase());
      setSent(true);
    } catch (ex: any) {
      // Nunca revelar se o e-mail existe — mensagem sempre neutra
      setSent(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="modal"
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{ background: '#fff', borderRadius: 16, padding: 28, width: '100%', maxWidth: 420, boxShadow: '0 8px 40px rgba(0,0,0,.18)', position: 'relative' }}
      >
        <button
          onClick={onClose}
          style={{ position: 'absolute', top: 14, right: 14, background: 'none', border: 0, cursor: 'pointer', padding: 4, color: 'var(--text-muted)' }}
          aria-label="Fechar"
        >
          <X size={18} />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <Mail size={22} style={{ color: 'var(--primary)' }} />
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{title}</h2>
        </div>

        {sent ? (
          <div style={{ textAlign: 'center', padding: '16px 0' }}>
            <CheckCircle2 size={36} style={{ color: '#16A34A', marginBottom: 12 }} />
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.6 }}>
              Se o e-mail estiver cadastrado e ativo, você receberá um link em instantes.
              <br /><br />
              Verifique também <b>Caixa de entrada, Spam, Lixo eletrônico</b> e <b>Outros</b>.
            </p>
            <button
              className="login-submit"
              onClick={onClose}
              style={{ marginTop: 20, padding: '10px 28px' }}
            >
              Fechar
            </button>
          </div>
        ) : (
          <form onSubmit={handle} noValidate>
            <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: '0 0 16px', lineHeight: 1.5 }}>
              {subtitle}
            </p>

            {err && (
              <div className="login-alert" role="alert" style={{ marginBottom: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                <AlertCircle size={14} />
                {err}
              </div>
            )}

            <div className="login-field">
              <label htmlFor="modal-email">E-mail</label>
              <input
                id="modal-email"
                type="email"
                autoComplete="email"
                placeholder="seu@email.com"
                value={email}
                onChange={e => { setEmail(e.target.value); setErr(''); }}
                disabled={loading}
                required
              />
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onClose}
                style={{ flex: 1 }}
                disabled={loading}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="login-submit"
                disabled={loading}
                style={{ flex: 2, padding: '10px 16px', borderRadius: 10 }}
              >
                {loading ? <><Loader2 size={16} className="spin" /> Enviando...</> : btnLabel}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

// ─── Página Login ───────────────────────────────────────────────────────────
export default function Login() {
  const [email, setEmail] = useState(() => localStorage.getItem(REMEMBER_KEY) || '');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [remember, setRemember] = useState(() => !!localStorage.getItem(REMEMBER_KEY));
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);

  const [modalPrimeiroAcesso, setModalPrimeiroAcesso] = useState(false);
  const [modalEsqueciSenha, setModalEsqueciSenha] = useState(false);

  const clearError = (field: keyof Errors) =>
    setErrors(prev => { if (prev[field]) { const n = { ...prev }; delete n[field]; return n; } return prev; });

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const eErr = validateEmail(email);
    const pErr = validatePassword(password);
    if (eErr || pErr) { setErrors({ email: eErr, password: pErr }); return; }
    setSubmitting(true); setErrors({});
    const clean = email.trim().toLowerCase();
    if (remember) localStorage.setItem(REMEMBER_KEY, clean);
    else localStorage.removeItem(REMEMBER_KEY);
    const { error } = await supabase.auth.signInWithPassword({ email: clean, password });
    if (error) {
      if (error.status && error.status >= 500) {
        setErrors({ general: 'Não foi possível concluir o acesso. Tente novamente ou contate o administrador.' });
      } else {
        setErrors({ general: 'E-mail ou senha incorretos.' });
      }
    }
    setSubmitting(false);
  };

  // ─── Primeiro Acesso ───────────────────────────────────────────────────
  async function handlePrimeiroAcesso(userEmail: string) {
    // Verificar se o e-mail está ativo no banco (RPC anon)
    const { data: ativo } = await supabase.rpc('verificar_email_ativo', { p_email: userEmail });

    if (ativo) {
      // Enviar link para /criar-senha somente se o usuário existir e estiver ativo
      await supabase.auth.resetPasswordForEmail(userEmail, {
        redirectTo: `${window.location.origin}/criar-senha`,
      });
    }
    // Sempre resolve (sem revelar se existe)
  }

  // ─── Esqueci Senha ─────────────────────────────────────────────────────
  async function handleEsqueciSenha(userEmail: string) {
    await supabase.auth.resetPasswordForEmail(userEmail, {
      redirectTo: `${window.location.origin}/redefinir-senha`,
    });
    // Sempre resolve (sem revelar se existe)
  }

  return (
    <div className="login-page">
      {modalPrimeiroAcesso && (
        <ModalEmail
          title="Primeiro acesso"
          subtitle="Informe seu e-mail institucional. Você receberá um link para criar sua senha."
          btnLabel="Enviar link para criar senha"
          onClose={() => setModalPrimeiroAcesso(false)}
          onSend={handlePrimeiroAcesso}
        />
      )}

      {modalEsqueciSenha && (
        <ModalEmail
          title="Recuperar senha"
          subtitle="Informe seu e-mail. Você receberá um link para redefinir sua senha."
          btnLabel="Enviar link de recuperação"
          onClose={() => setModalEsqueciSenha(false)}
          onSend={handleEsqueciSenha}
        />
      )}

      <form className="login-card" onSubmit={handleSubmit} noValidate>
        <img
          src={logo}
          alt="Conferência Docente"
          className="login-logo"
          onError={e => { e.currentTarget.style.display = 'none'; }}
        />
        <h1 className="login-title">Conferência Docente</h1>
        <p className="login-subtitle">Acesse sua conta para conferir as cargas horárias.</p>

        {/* Botão Primeiro Acesso */}
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setModalPrimeiroAcesso(true)}
          style={{
            width: '100%',
            marginBottom: 20,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 7,
            fontSize: 14,
            padding: '11px 16px',
            borderRadius: 10,
          }}
        >
          <UserPlus size={17} />
          Primeiro acesso
        </button>

        {/* Separador */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 18 }}>
          <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
          <span style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>ou entre com e-mail e senha</span>
          <div style={{ flex: 1, height: 1, background: 'var(--border)' }} />
        </div>

        {errors.general && (
          <div className="login-alert" role="alert" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <AlertCircle size={14} />
            {errors.general}
          </div>
        )}

        <div className={`login-field${errors.email ? ' has-error' : ''}`}>
          <label htmlFor="login-email">E-mail</label>
          <input
            id="login-email"
            type="email"
            autoComplete="email"
            placeholder="seu@email.com"
            value={email}
            onChange={e => { setEmail(e.target.value); clearError('email'); }}
            onBlur={() => { const err = validateEmail(email); if (err) setErrors(p => ({ ...p, email: err })); }}
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? 'err-email' : undefined}
            disabled={submitting}
          />
          {errors.email && <span id="err-email" className="login-error" role="alert">{errors.email}</span>}
        </div>

        <div className={`login-field${errors.password ? ' has-error' : ''}`}>
          <label htmlFor="login-password">Senha</label>
          <div className="login-pwd-wrap">
            <input
              id="login-password"
              type={showPwd ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="••••••"
              value={password}
              onChange={e => { setPassword(e.target.value); clearError('password'); }}
              onBlur={() => { const err = validatePassword(password); if (err) setErrors(p => ({ ...p, password: err })); }}
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? 'err-pwd' : undefined}
              disabled={submitting}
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
          {errors.password && <span id="err-pwd" className="login-error" role="alert">{errors.password}</span>}
        </div>

        <div className="login-extras">
          <label className="login-check">
            <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} disabled={submitting} />
            Lembrar meu e-mail
          </label>
          <button
            type="button"
            className="login-forgot"
            onClick={() => setModalEsqueciSenha(true)}
            style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0 }}
          >
            Esqueci minha senha
          </button>
        </div>

        <button type="submit" className="login-submit" disabled={submitting}>
          {submitting ? <><Loader2 size={18} className="spin" />Entrando...</> : <><LogIn size={18} />Entrar</>}
        </button>

        <span className="login-version">Conferência Docente v{VERSION}</span>
      </form>
    </div>
  );
}
