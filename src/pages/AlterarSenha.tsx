import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { KeyRound, Eye, EyeOff, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { useAuth } from '../AuthContext';

export default function AlterarSenha() {
  const { user } = useAuth();
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmar, setConfirmar] = useState('');
  const [showAtual, setShowAtual] = useState(false);
  const [showNova, setShowNova] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [success, setSuccess] = useState(false);
  const [err, setErr] = useState('');

  if (!user) return null;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setErr('');

    if (!senhaAtual) { setErr('Informe sua senha atual.'); return; }
    if (novaSenha.length < 8) { setErr('A nova senha deve ter pelo menos 8 caracteres.'); return; }
    if (novaSenha !== confirmar) { setErr('As senhas não conferem.'); return; }
    if (novaSenha === senhaAtual) { setErr('A nova senha deve ser diferente da atual.'); return; }

    const userEmail = user?.email;
    if (!userEmail) { setErr('Sessão expirada. Faça login novamente.'); return; }

    setSaving(true);
    try {
      // 1. Verificar senha atual fazendo re-login
      const { error: reloginErr } = await supabase.auth.signInWithPassword({
        email: userEmail,
        password: senhaAtual,
      });
      if (reloginErr) {
        setErr('Senha atual incorreta. Verifique e tente novamente.');
        setSaving(false);
        return;
      }

      // 2. Atualizar senha
      const { error: updateErr } = await supabase.auth.updateUser({ password: novaSenha });
      if (updateErr) throw updateErr;

      setSuccess(true);
      setSenhaAtual('');
      setNovaSenha('');
      setConfirmar('');
    } catch (ex: any) {
      setErr(ex.message || 'Erro ao alterar a senha. Tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={{ maxWidth: 480, margin: '0 auto' }}>
      <div style={{
        background: 'var(--card)',
        border: '1px solid var(--border)',
        borderRadius: 14,
        padding: '28px 32px',
        boxShadow: '0 2px 12px rgba(0,0,0,.06)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
          <KeyRound size={22} style={{ color: 'var(--primary)' }} />
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Alterar minha senha</h2>
        </div>

        {success ? (
          <div style={{ textAlign: 'center', padding: '20px 0' }}>
            <CheckCircle2 size={36} style={{ color: '#16A34A', marginBottom: 12 }} />
            <p style={{ margin: 0, fontSize: 14, color: 'var(--text-muted)' }}>
              Senha alterada com sucesso!
            </p>
            <button
              className="btn btn-secondary"
              style={{ marginTop: 16 }}
              onClick={() => setSuccess(false)}
            >
              Alterar novamente
            </button>
          </div>
        ) : (
          <form onSubmit={handleSave} noValidate>
            {err && (
              <div
                role="alert"
                style={{
                  background: '#FEF2F2',
                  border: '1px solid #FCA5A5',
                  borderRadius: 8,
                  padding: '10px 14px',
                  marginBottom: 16,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 13,
                  color: '#991B1B',
                }}
              >
                <AlertCircle size={14} style={{ flexShrink: 0 }} />
                {err}
              </div>
            )}

            {/* Senha atual */}
            <div className="login-field" style={{ marginBottom: 14 }}>
              <label htmlFor="ap-atual">Senha atual</label>
              <div className="login-pwd-wrap">
                <input
                  id="ap-atual"
                  type={showAtual ? 'text' : 'password'}
                  placeholder="Digite sua senha atual"
                  value={senhaAtual}
                  onChange={e => { setSenhaAtual(e.target.value); setErr(''); }}
                  disabled={saving}
                  required
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="login-pwd-toggle"
                  onClick={() => setShowAtual(!showAtual)}
                  tabIndex={-1}
                  aria-label={showAtual ? 'Ocultar' : 'Mostrar'}
                >
                  {showAtual ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {/* Nova senha */}
            <div className="login-field" style={{ marginBottom: 14 }}>
              <label htmlFor="ap-nova">Nova senha</label>
              <div className="login-pwd-wrap">
                <input
                  id="ap-nova"
                  type={showNova ? 'text' : 'password'}
                  placeholder="Mínimo 8 caracteres"
                  value={novaSenha}
                  onChange={e => { setNovaSenha(e.target.value); setErr(''); }}
                  disabled={saving}
                  required
                  minLength={8}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="login-pwd-toggle"
                  onClick={() => setShowNova(!showNova)}
                  tabIndex={-1}
                  aria-label={showNova ? 'Ocultar' : 'Mostrar'}
                >
                  {showNova ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {/* Confirmar nova senha */}
            <div className="login-field" style={{ marginBottom: 20 }}>
              <label htmlFor="ap-confirm">Confirmar nova senha</label>
              <div className="login-pwd-wrap">
                <input
                  id="ap-confirm"
                  type={showConfirm ? 'text' : 'password'}
                  placeholder="Repita a nova senha"
                  value={confirmar}
                  onChange={e => { setConfirmar(e.target.value); setErr(''); }}
                  disabled={saving}
                  required
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="login-pwd-toggle"
                  onClick={() => setShowConfirm(!showConfirm)}
                  tabIndex={-1}
                  aria-label={showConfirm ? 'Ocultar' : 'Mostrar'}
                >
                  {showConfirm ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="login-submit"
              disabled={saving}
              style={{ width: '100%' }}
            >
              {saving
                ? <><Loader2 size={18} className="spin" /> Salvando...</>
                : <><KeyRound size={18} /> Salvar nova senha</>
              }
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
