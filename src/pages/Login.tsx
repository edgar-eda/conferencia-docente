import { useState, useRef, type FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { Eye, EyeOff, LogIn, Loader2, X, KeyRound, UserPlus, AlertCircle, CheckCircle2, Mail, ArrowLeft, ArrowRight } from 'lucide-react';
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
  if (v.length < 8) return 'A senha deve ter pelo menos 8 caracteres';
  return undefined;
}

// ─── Modal Primeiro Acesso (Direto sem e-mail) ──────────────────────────────
function ModalPrimeiroAcesso({
  onClose,
  onOpenEsqueciSenha,
  initialEmail = '',
}: {
  onClose: () => void;
  onOpenEsqueciSenha: () => void;
  initialEmail?: string;
}) {
  const [step, setStep] = useState<'verificar' | 'criar_senha'>('verificar');
  const [email, setEmail] = useState(initialEmail);
  const [emailErr, setEmailErr] = useState('');
  const [generalErr, setGeneralErr] = useState('');
  const [jaConcluido, setJaConcluido] = useState(false);
  const [verificando, setVerificando] = useState(false);

  // Dados do usuário recuperados
  const [userName, setUserName] = useState('');

  // Step 2: Senha
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);
  const [pwdErr, setPwdErr] = useState('');
  const [confirmErr, setConfirmErr] = useState('');
  const [salvando, setSalvando] = useState(false);

  // 1. Verificar e-mail
  async function handleVerificar(e: FormEvent) {
    e.preventDefault();
    const err = validateEmail(email);
    if (err) { setEmailErr(err); return; }
    setEmailErr('');
    setGeneralErr('');
    setJaConcluido(false);
    setVerificando(true);

    const cleanEmail = email.trim().toLowerCase();

    try {
      const { data, error } = await supabase.functions.invoke('primeiro-acesso', {
        body: { action: 'verificar', email: cleanEmail },
      });

      if (error) {
        let msg = error.message;
        try {
          const bodyErr = await error.context?.json();
          if (bodyErr?.error) msg = bodyErr.error;
        } catch (_) {}
        throw new Error(msg || 'Erro ao verificar e-mail.');
      }

      if (data?.status === 'ja_concluido') {
        setJaConcluido(true);
        setUserName(data.nome || '');
        return;
      }

      if (data?.status === 'liberado') {
        setUserName(data.nome || '');
        setStep('criar_senha');
        return;
      }

      if (data?.error) {
        throw new Error(data.error);
      }

      throw new Error('Não foi possível verificar este e-mail. Contate o administrador.');
    } catch (ex: any) {
      setGeneralErr(ex.message || 'Erro ao verificar e-mail.');
    } finally {
      setVerificando(false);
    }
  }

  // 2. Concluir primeiro acesso e fazer login direto
  async function handleSalvarSenha(e: FormEvent) {
    e.preventDefault();
    let hasErr = false;

    if (!password) {
      setPwdErr('A senha é obrigatória.');
      hasErr = true;
    } else if (password.length < 8) {
      setPwdErr('A senha deve ter no mínimo 8 caracteres.');
      hasErr = true;
    } else {
      setPwdErr('');
    }

    if (!confirmPassword) {
      setConfirmErr('Confirme sua nova senha.');
      hasErr = true;
    } else if (password !== confirmPassword) {
      setConfirmErr('As senhas não conferem.');
      hasErr = true;
    } else {
      setConfirmErr('');
    }

    if (hasErr) return;

    setGeneralErr('');
    setSalvando(true);
    const cleanEmail = email.trim().toLowerCase();

    try {
      // Definir a senha por função segura
      const { data, error } = await supabase.functions.invoke('primeiro-acesso', {
        body: {
          action: 'concluir',
          email: cleanEmail,
          password,
        },
      });

      if (error) {
        let msg = error.message;
        try {
          const bodyErr = await error.context?.json();
          if (bodyErr?.error) msg = bodyErr.error;
        } catch (_) {}
        throw new Error(msg || 'Erro ao definir senha.');
      }

      if (data?.error) {
        throw new Error(data.error);
      }

      // Autenticar automaticamente para iniciar a sessão
      const { error: loginErr } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (loginErr) {
        throw new Error('Senha criada, mas ocorreu um erro ao entrar: ' + loginErr.message);
      }

      onClose();
    } catch (ex: any) {
      setGeneralErr(ex.message || 'Erro ao salvar a senha.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div
      className="modal"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,.45)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: '#fff',
          borderRadius: 16,
          padding: 28,
          width: '100%',
          maxWidth: 440,
          boxShadow: '0 8px 40px rgba(0,0,0,.18)',
          position: 'relative',
        }}
      >
        <button
          onClick={onClose}
          style={{
            position: 'absolute',
            top: 14,
            right: 14,
            background: 'none',
            border: 0,
            cursor: 'pointer',
            padding: 4,
            color: 'var(--text-muted)',
          }}
          aria-label="Fechar"
        >
          <X size={18} />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <UserPlus size={22} style={{ color: 'var(--primary)' }} />
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
            {step === 'verificar' ? 'Primeiro acesso' : 'Criar senha de acesso'}
          </h2>
        </div>

        {generalErr && (
          <div
            className="login-alert"
            role="alert"
            style={{ marginBottom: 14, display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <AlertCircle size={15} style={{ flexShrink: 0 }} />
            <span>{generalErr}</span>
          </div>
        )}

        {/* ─── CASO: JÁ CONCLUIU O PRIMEIRO ACESSO ─── */}
        {jaConcluido ? (
          <div style={{ padding: '8px 0' }}>
            <div
              style={{
                background: '#EFF6FF',
                border: '1px solid #BFDBFE',
                borderRadius: 10,
                padding: '14px 16px',
                marginBottom: 20,
                fontSize: 13,
                color: '#1E40AF',
                lineHeight: 1.5,
              }}
            >
              <b>Aviso:</b> Este usuário já concluiu o primeiro acesso. Entre com sua senha ou utilize Esqueci minha senha.
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                type="button"
                className="login-submit"
                onClick={onClose}
                style={{ width: '100%', padding: '11px 16px', borderRadius: 10 }}
              >
                Voltar ao login
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  onClose();
                  onOpenEsqueciSenha();
                }}
                style={{ width: '100%', padding: '11px 16px', borderRadius: 10 }}
              >
                Esqueci minha senha
              </button>
            </div>
          </div>
        ) : step === 'verificar' ? (
          /* ─── PASSO 1: INFORMAR E-MAIL ─── */
          <form onSubmit={handleVerificar} noValidate>
            <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: '0 0 16px', lineHeight: 1.5 }}>
              Informe seu e-mail institucional cadastrado para criar sua senha de acesso.
            </p>

            <div className={`login-field${emailErr ? ' has-error' : ''}`}>
              <label htmlFor="pa-email">E-mail institucional</label>
              <input
                id="pa-email"
                type="email"
                autoComplete="email"
                placeholder="seu.nome@instituicao.edu.br"
                value={email}
                onChange={e => {
                  setEmail(e.target.value);
                  setEmailErr('');
                  setGeneralErr('');
                }}
                disabled={verificando}
                required
              />
              {emailErr && (
                <span className="login-error" role="alert" style={{ marginTop: 4 }}>
                  {emailErr}
                </span>
              )}
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 20 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onClose}
                style={{ flex: 1 }}
                disabled={verificando}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="login-submit"
                disabled={verificando}
                style={{ flex: 2, padding: '10px 16px', borderRadius: 10 }}
              >
                {verificando ? (
                  <><Loader2 size={16} className="spin" /> Verificando...</>
                ) : (
                  <><ArrowRight size={16} /> Continuar</>
                )}
              </button>
            </div>
          </form>
        ) : (
          /* ─── PASSO 2: CRIAR E CONFIRMAR SENHA ─── */
          <form onSubmit={handleSalvarSenha} noValidate>
            <div style={{ background: '#F8FAFC', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 14px', marginBottom: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>
                {userName ? `Olá, ${userName}` : 'Novo usuário'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {email}
              </div>
            </div>

            {/* Nova Senha */}
            <div className={`login-field${pwdErr ? ' has-error' : ''}`} style={{ marginBottom: 14 }}>
              <label htmlFor="pa-password">Nova senha</label>
              <div className="login-pwd-wrap">
                <input
                  id="pa-password"
                  type={showPwd ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Mínimo 8 caracteres"
                  value={password}
                  onChange={e => {
                    setPassword(e.target.value);
                    setPwdErr('');
                    setGeneralErr('');
                  }}
                  disabled={salvando}
                  required
                />
                <button
                  type="button"
                  className="login-pwd-toggle"
                  onClick={() => setShowPwd(!showPwd)}
                  tabIndex={-1}
                  aria-label={showPwd ? 'Ocultar' : 'Mostrar'}
                >
                  {showPwd ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {pwdErr && (
                <span className="login-error" role="alert" style={{ marginTop: 4 }}>
                  {pwdErr}
                </span>
              )}
            </div>

            {/* Confirmar Nova Senha */}
            <div className={`login-field${confirmErr ? ' has-error' : ''}`} style={{ marginBottom: 20 }}>
              <label htmlFor="pa-confirm">Confirmar nova senha</label>
              <div className="login-pwd-wrap">
                <input
                  id="pa-confirm"
                  type={showConfirmPwd ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Repita a senha criada"
                  value={confirmPassword}
                  onChange={e => {
                    setConfirmPassword(e.target.value);
                    setConfirmErr('');
                    setGeneralErr('');
                  }}
                  disabled={salvando}
                  required
                />
                <button
                  type="button"
                  className="login-pwd-toggle"
                  onClick={() => setShowConfirmPwd(!showConfirmPwd)}
                  tabIndex={-1}
                  aria-label={showConfirmPwd ? 'Ocultar' : 'Mostrar'}
                >
                  {showConfirmPwd ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {confirmErr && (
                <span className="login-error" role="alert" style={{ marginTop: 4 }}>
                  {confirmErr}
                </span>
              )}
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setStep('verificar');
                  setGeneralErr('');
                }}
                style={{ flex: 1 }}
                disabled={salvando}
              >
                <ArrowLeft size={15} /> Voltar
              </button>
              <button
                type="submit"
                className="login-submit"
                disabled={salvando}
                style={{ flex: 2, padding: '10px 16px', borderRadius: 10 }}
              >
                {salvando ? (
                  <><Loader2 size={16} className="spin" /> Salvando...</>
                ) : (
                  <><KeyRound size={16} /> Salvar e entrar</>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

// ─── Modal Esqueci Minha Senha (sem envio de e-mail) ────────────────────────
function ModalEsqueciSenha({
  onClose,
  onOpenPrimeiroAcesso,
}: {
  onClose: () => void;
  onOpenPrimeiroAcesso: (email: string) => void;
}) {
  const [step, setStep] = useState<'verificar' | 'redefinir' | 'primeiro_acesso_pendente' | 'inativo'>('verificar');
  const [email, setEmail] = useState('');
  const [emailErr, setEmailErr] = useState('');
  const [generalErr, setGeneralErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [userName, setUserName] = useState('');

  // Step 2: Senha
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);
  const [pwdErr, setPwdErr] = useState('');
  const [confirmErr, setConfirmErr] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [sucesso, setSucesso] = useState(false);

  async function handleVerificar(e: FormEvent) {
    e.preventDefault();
    const err = validateEmail(email);
    if (err) { setEmailErr(err); return; }
    setEmailErr('');
    setGeneralErr('');
    setLoading(true);

    const cleanEmail = email.trim().toLowerCase();

    try {
      const { data, error } = await supabase.functions.invoke('recuperar-senha', {
        body: { action: 'verificar', email: cleanEmail },
      });

      if (error) {
        let msg = error.message;
        try {
          const bodyErr = await error.context?.json();
          if (bodyErr?.error) msg = bodyErr.error;
        } catch (_) {}
        throw new Error(msg || 'Erro ao verificar e-mail.');
      }

      if (data?.status === 'liberado') {
        setUserName(data.nome || '');
        setStep('redefinir');
        return;
      }

      if (data?.status === 'primeiro_acesso_pendente') {
        setUserName(data.nome || '');
        setStep('primeiro_acesso_pendente');
        return;
      }

      if (data?.error) {
        throw new Error(data.error);
      }

      throw new Error('Não foi possível verificar este e-mail. Contate o administrador.');
    } catch (ex: any) {
      setGeneralErr(ex.message || 'Erro ao verificar e-mail.');
    } finally {
      setLoading(false);
    }
  }

  async function handleRedefinirSenha(e: FormEvent) {
    e.preventDefault();
    let hasErr = false;

    if (!password) {
      setPwdErr('A senha é obrigatória.');
      hasErr = true;
    } else if (password.length < 8) {
      setPwdErr('A senha deve ter no mínimo 8 caracteres.');
      hasErr = true;
    } else {
      setPwdErr('');
    }

    if (!confirmPassword) {
      setConfirmErr('Confirme sua nova senha.');
      hasErr = true;
    } else if (password !== confirmPassword) {
      setConfirmErr('As senhas não conferem.');
      hasErr = true;
    } else {
      setConfirmErr('');
    }

    if (hasErr) return;

    setGeneralErr('');
    setSalvando(true);
    const cleanEmail = email.trim().toLowerCase();

    try {
      const { data, error } = await supabase.functions.invoke('recuperar-senha', {
        body: {
          action: 'redefinir',
          email: cleanEmail,
          password,
        },
      });

      if (error) {
        let msg = error.message;
        try {
          const bodyErr = await error.context?.json();
          if (bodyErr?.error) msg = bodyErr.error;
        } catch (_) {}
        throw new Error(msg || 'Erro ao redefinir senha.');
      }

      if (data?.error) {
        throw new Error(data.error);
      }

      setSucesso(true);
    } catch (ex: any) {
      setGeneralErr(ex.message || 'Erro ao redefinir senha.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div
      className="modal"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,.45)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: '#fff',
          borderRadius: 16,
          padding: 28,
          width: '100%',
          maxWidth: 440,
          boxShadow: '0 8px 40px rgba(0,0,0,.18)',
          position: 'relative',
        }}
      >
        <button
          onClick={onClose}
          style={{
            position: 'absolute',
            top: 14,
            right: 14,
            background: 'none',
            border: 0,
            cursor: 'pointer',
            padding: 4,
            color: 'var(--text-muted)',
          }}
          aria-label="Fechar"
        >
          <X size={18} />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <KeyRound size={22} style={{ color: 'var(--primary)' }} />
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
            {step === 'verificar' ? 'Recuperar senha' :
             step === 'redefinir' ? 'Redefinir senha' :
             step === 'primeiro_acesso_pendente' ? 'Primeiro acesso ainda não realizado' :
             'Conta inativa'}
          </h2>
        </div>

        {generalErr && (
          <div
            className="login-alert"
            role="alert"
            style={{ marginBottom: 14, display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <AlertCircle size={15} style={{ flexShrink: 0 }} />
            <span>{generalErr}</span>
          </div>
        )}

        {/* ─── SUCESSO ─── */}
        {sucesso ? (
          <div style={{ textAlign: 'center', padding: '16px 0' }}>
            <CheckCircle2 size={36} style={{ color: '#16A34A', marginBottom: 12 }} />
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.6 }}>
              Senha redefinida com sucesso!
              <br /><br />
              Agora você pode fazer login com sua nova senha.
            </p>
            <button className="login-submit" onClick={onClose} style={{ marginTop: 20, padding: '10px 28px' }}>
              Voltar ao login
            </button>
          </div>
        ) : step === 'primeiro_acesso_pendente' ? (
          /* ─── PRIMEIRO ACESSO PENDENTE ─── */
          <div style={{ padding: '8px 0' }}>
            <div
              style={{
                background: '#FEF3C7',
                border: '1px solid #FCD34D',
                borderRadius: 10,
                padding: '14px 16px',
                marginBottom: 20,
                fontSize: 13,
                color: '#92400E',
                lineHeight: 1.5,
              }}
            >
              <b>Atenção:</b> Este usuário ainda não criou a primeira senha. Utilize a opção <b>Primeiro acesso</b> para cadastrar sua senha.
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  onClose();
                  onOpenPrimeiroAcesso(email);
                }}
                style={{ width: '100%', padding: '11px 16px', borderRadius: 10 }}
              >
                <UserPlus size={16} style={{ marginRight: 8 }} />
                Ir para Primeiro acesso
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onClose}
                style={{ width: '100%', padding: '11px 16px', borderRadius: 10 }}
              >
                Cancelar
              </button>
            </div>
          </div>
        ) : step === 'inativo' ? (
          /* ─── CONTA INATIVA ─── */
          <div style={{ padding: '8px 0' }}>
            <div
              style={{
                background: '#FEE2E2',
                border: '1px solid #FECACA',
                borderRadius: 10,
                padding: '14px 16px',
                marginBottom: 20,
                fontSize: 13,
                color: '#991B1B',
                lineHeight: 1.5,
              }}
            >
              Este usuário está inativo. Procure o responsável pelo sistema.
            </div>

            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              style={{ width: '100%', padding: '11px 16px', borderRadius: 10 }}
            >
              Voltar ao login
            </button>
          </div>
        ) : step === 'verificar' ? (
          /* ─── PASSO 1: INFORMAR E-MAIL ─── */
          <form onSubmit={handleVerificar} noValidate>
            <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: '0 0 16px', lineHeight: 1.5 }}>
              Informe seu e-mail cadastrado para redefinir sua senha.
            </p>

            <div className={`login-field${emailErr ? ' has-error' : ''}`}>
              <label htmlFor="esq-email">E-mail</label>
              <input
                id="esq-email"
                type="email"
                autoComplete="email"
                placeholder="seu@email.com"
                value={email}
                onChange={e => {
                  setEmail(e.target.value);
                  setEmailErr('');
                  setGeneralErr('');
                }}
                disabled={loading}
                required
              />
              {emailErr && (
                <span className="login-error" role="alert" style={{ marginTop: 4 }}>
                  {emailErr}
                </span>
              )}
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 20 }}>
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
                {loading ? (
                  <><Loader2 size={16} className="spin" /> Verificando...</>
                ) : (
                  <><ArrowRight size={16} /> Continuar</>
                )}
              </button>
            </div>
          </form>
        ) : (
          /* ─── PASSO 2: REDEFINIR SENHA ─── */
          <form onSubmit={handleRedefinirSenha} noValidate>
            <div style={{ background: '#F8FAFC', border: '1px solid var(--border)', borderRadius: 8, padding: '10px 14px', marginBottom: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>
                {userName ? `Olá, ${userName}` : 'Usuário'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                {email}
              </div>
            </div>

            {/* Nova Senha */}
            <div className={`login-field${pwdErr ? ' has-error' : ''}`} style={{ marginBottom: 14 }}>
              <label htmlFor="esq-password">Nova senha</label>
              <div className="login-pwd-wrap">
                <input
                  id="esq-password"
                  type={showPwd ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Mínimo 8 caracteres"
                  value={password}
                  onChange={e => {
                    setPassword(e.target.value);
                    setPwdErr('');
                    setGeneralErr('');
                  }}
                  disabled={salvando}
                  required
                />
                <button
                  type="button"
                  className="login-pwd-toggle"
                  onClick={() => setShowPwd(!showPwd)}
                  tabIndex={-1}
                  aria-label={showPwd ? 'Ocultar' : 'Mostrar'}
                >
                  {showPwd ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {pwdErr && (
                <span className="login-error" role="alert" style={{ marginTop: 4 }}>
                  {pwdErr}
                </span>
              )}
            </div>

            {/* Confirmar Nova Senha */}
            <div className={`login-field${confirmErr ? ' has-error' : ''}`} style={{ marginBottom: 20 }}>
              <label htmlFor="esq-confirm">Confirmar nova senha</label>
              <div className="login-pwd-wrap">
                <input
                  id="esq-confirm"
                  type={showConfirmPwd ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Repita a nova senha"
                  value={confirmPassword}
                  onChange={e => {
                    setConfirmPassword(e.target.value);
                    setConfirmErr('');
                    setGeneralErr('');
                  }}
                  disabled={salvando}
                  required
                />
                <button
                  type="button"
                  className="login-pwd-toggle"
                  onClick={() => setShowConfirmPwd(!showConfirmPwd)}
                  tabIndex={-1}
                  aria-label={showConfirmPwd ? 'Ocultar' : 'Mostrar'}
                >
                  {showConfirmPwd ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {confirmErr && (
                <span className="login-error" role="alert" style={{ marginTop: 4 }}>
                  {confirmErr}
                </span>
              )}
            </div>

            <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setStep('verificar');
                  setGeneralErr('');
                }}
                style={{ flex: 1 }}
                disabled={salvando}
              >
                <ArrowLeft size={15} /> Voltar
              </button>
              <button
                type="submit"
                className="login-submit"
                disabled={salvando}
                style={{ flex: 2, padding: '10px 16px', borderRadius: 10 }}
              >
                {salvando ? (
                  <><Loader2 size={16} className="spin" /> Salvando...</>
                ) : (
                  <><KeyRound size={16} /> Salvar nova senha</>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

// ─── Página Login Principal ──────────────────────────────────────────────────
export default function Login() {
  const [email, setEmail] = useState(() => localStorage.getItem(REMEMBER_KEY) || '');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [remember, setRemember] = useState(() => !!localStorage.getItem(REMEMBER_KEY));
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);

  const [modalPrimeiroAcesso, setModalPrimeiroAcesso] = useState(false);
  const [modalEsqueciSenha, setModalEsqueciSenha] = useState(false);
  const [primeiroAcessoEmail, setPrimeiroAcessoEmail] = useState('');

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

  return (
    <div className="login-page">
      {modalPrimeiroAcesso && (
        <ModalPrimeiroAcesso
          onClose={() => {
            setModalPrimeiroAcesso(false);
            setPrimeiroAcessoEmail('');
          }}
          onOpenEsqueciSenha={() => setModalEsqueciSenha(true)}
          initialEmail={primeiroAcessoEmail}
        />
      )}

      {modalEsqueciSenha && (
        <ModalEsqueciSenha
          onClose={() => setModalEsqueciSenha(false)}
          onOpenPrimeiroAcesso={(email) => {
            setModalEsqueciSenha(false);
            setPrimeiroAcessoEmail(email);
            setModalPrimeiroAcesso(true);
          }}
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
              placeholder="••••••••"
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
