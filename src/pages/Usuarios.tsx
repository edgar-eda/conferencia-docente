import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { useAuth } from '../AuthContext';
import { Badge, Button, Card } from '../components';
import { profileLabel, isSuperAdmin } from '../lib/permissions';
import type { Role } from '../types';
import {
  UserPlus, Shield, UserCheck, UserX, KeyRound, History, Edit2,
  AlertCircle, CheckCircle2, X, Lock, Clock, Send,
} from 'lucide-react';

// E-mail do super_admin protegido — nunca pode ser desativado, rebaixado ou excluído
const PROTECTED_EMAIL = 'edgareda2015@gmail.com';

type UserProfileRow = {
  id: string;
  nome: string;
  email: string;
  perfil: Role;
  ativo: boolean;
  created_at: string;
  ultimo_acesso?: string | null;
  primeiro_acesso_concluido?: boolean;
  primeiro_acesso_em?: string | null;
};

function situacaoLabel(u: UserProfileRow): { label: string; tone: string } {
  if (!u.ativo) return { label: 'Inativo', tone: 'red' };
  if (!u.primeiro_acesso_concluido) return { label: 'Aguardando primeiro acesso', tone: 'amber' };
  return { label: 'Acesso ativado', tone: 'green' };
}

function isProtected(u: UserProfileRow) {
  return u.email.toLowerCase() === PROTECTED_EMAIL.toLowerCase();
}

export default function Usuarios() {
  const { profile: currentProfile } = useAuth();
  const queryClient = useQueryClient();

  const [msg, setMsg] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Modal states
  const [modalCreateOpen, setModalCreateOpen] = useState(false);
  const [modalEditName, setModalEditName] = useState<UserProfileRow | null>(null);
  const [modalChangeRole, setModalChangeRole] = useState<UserProfileRow | null>(null);
  const [modalHistory, setModalHistory] = useState<UserProfileRow | null>(null);

  // Form states
  const [newNome, setNewNome] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPerfil, setNewPerfil] = useState<Role>('admin');
  const [editNomeInput, setEditNomeInput] = useState('');
  const [selectedNewPerfil, setSelectedNewPerfil] = useState<Role>('admin');

  const { data: usuarios = [], isLoading } = useQuery({
    queryKey: ['usuarios'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('perfis')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as UserProfileRow[];
    },
  });

  const { data: auditData = [] } = useQuery({
    queryKey: ['auditoria_usuarios', modalHistory?.id],
    enabled: Boolean(modalHistory),
    queryFn: async () => {
      if (!modalHistory) return [];
      const { data, error } = await supabase
        .from('auditoria')
        .select('*')
        .eq('tabela', 'perfis')
        .eq('registro_id', modalHistory.id)
        .order('created_at', { ascending: false });
      if (error) return [];
      return data || [];
    },
  });

  const isSuper = isSuperAdmin(currentProfile?.perfil);

  // ── Criar usuário (apenas perfis — sem Auth account automático) ──────────
  async function handleCreateUserProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!newNome.trim() || !newEmail.trim()) {
      setMsg({ type: 'error', text: 'Preencha o nome e o e-mail do usuário.' });
      return;
    }
    const emailLower = newEmail.trim().toLowerCase();

    // Verificar duplicata
    const jaExiste = usuarios.some(u => u.email.toLowerCase() === emailLower);
    if (jaExiste) {
      setMsg({ type: 'error', text: 'Já existe um perfil com este e-mail.' });
      return;
    }

    try {
      const { error } = await supabase.from('perfis').insert({
        nome: newNome.trim(),
        email: emailLower,
        perfil: newPerfil,
        ativo: true,
        primeiro_acesso_concluido: false,
      });
      if (error) throw error;

      setMsg({
        type: 'success',
        text: `Perfil de "${newNome.trim()}" cadastrado. Use "Enviar link de primeiro acesso" para que o usuário crie a senha.`,
      });
      setModalCreateOpen(false);
      setNewNome(''); setNewEmail('');
      queryClient.invalidateQueries({ queryKey: ['usuarios'] });
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Erro ao cadastrar usuário.' });
    }
  }

  // ── Editar nome ──────────────────────────────────────────────────────────
  async function handleSaveEditName(e: React.FormEvent) {
    e.preventDefault();
    if (!modalEditName || !editNomeInput.trim()) return;
    try {
      const { error } = await supabase
        .from('perfis')
        .update({ nome: editNomeInput.trim() })
        .eq('id', modalEditName.id);
      if (error) throw error;
      setMsg({ type: 'success', text: `Nome atualizado para "${editNomeInput.trim()}".` });
      setModalEditName(null);
      queryClient.invalidateQueries({ queryKey: ['usuarios'] });
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Erro ao atualizar nome.' });
    }
  }

  // ── Alterar perfil ───────────────────────────────────────────────────────
  async function handleSaveRoleChange() {
    if (!modalChangeRole) return;
    if (isProtected(modalChangeRole)) {
      setMsg({ type: 'error', text: 'O perfil deste usuário não pode ser alterado.' });
      setModalChangeRole(null);
      return;
    }
    if (selectedNewPerfil === modalChangeRole.perfil) { setModalChangeRole(null); return; }
    try {
      const { error } = await supabase
        .from('perfis')
        .update({ perfil: selectedNewPerfil })
        .eq('id', modalChangeRole.id);
      if (error) throw error;

      await supabase.from('auditoria').insert({
        tabela: 'perfis',
        registro_id: modalChangeRole.id,
        usuario_id: currentProfile?.id,
        acao: 'UPDATE_PERFIL',
        dados_anteriores: { perfil: modalChangeRole.perfil },
        dados_novos: { perfil: selectedNewPerfil },
      });

      setMsg({ type: 'success', text: `Perfil de "${modalChangeRole.nome}" alterado para ${profileLabel(selectedNewPerfil)}.` });
      setModalChangeRole(null);
      queryClient.invalidateQueries({ queryKey: ['usuarios'] });
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Erro ao alterar perfil.' });
    }
  }

  // ── Ativar / Desativar ───────────────────────────────────────────────────
  async function handleToggleStatus(u: UserProfileRow) {
    if (u.id === currentProfile?.id) {
      setMsg({ type: 'error', text: 'Você não pode desativar o seu próprio perfil.' });
      return;
    }
    if (isProtected(u)) {
      setMsg({ type: 'error', text: 'Este usuário é protegido e não pode ser desativado.' });
      return;
    }
    const newStatus = !u.ativo;
    try {
      const { error } = await supabase.from('perfis').update({ ativo: newStatus }).eq('id', u.id);
      if (error) throw error;

      await supabase.from('auditoria').insert({
        tabela: 'perfis',
        registro_id: u.id,
        usuario_id: currentProfile?.id,
        acao: newStatus ? 'ATIVAR_USUARIO' : 'DESATIVAR_USUARIO',
        dados_anteriores: { ativo: u.ativo },
        dados_novos: { ativo: newStatus },
      });

      setMsg({ type: 'info', text: `Usuário "${u.nome}" foi ${newStatus ? 'ativado' : 'desativado'}.` });
      queryClient.invalidateQueries({ queryKey: ['usuarios'] });
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Erro ao alterar status.' });
    }
  }

  // ── Enviar link de primeiro acesso / redefinição ─────────────────────────
  async function handleEnviarLink(u: UserProfileRow) {
    const redirectPath = u.primeiro_acesso_concluido ? '/redefinir-senha' : '/criar-senha';
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(u.email, {
        redirectTo: `${window.location.origin}${redirectPath}`,
      });
      if (error) throw error;
      setMsg({
        type: 'success',
        text: `Link de ${u.primeiro_acesso_concluido ? 'redefinição' : 'primeiro acesso'} enviado para "${u.email}". Verifique também Spam e Lixo eletrônico.`,
      });
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Erro ao enviar e-mail.' });
    }
  }

  if (!isSuper) {
    return (
      <Card style={{ textAlign: 'center', padding: '48px 24px', margin: '24px 0' }}>
        <Lock size={40} style={{ color: 'var(--text-muted)', marginBottom: 12 }} />
        <h2>Acesso Restrito</h2>
        <p style={{ color: 'var(--text-muted)' }}>A gestão de usuários é exclusiva para o perfil Super Administrador.</p>
      </Card>
    );
  }

  const msgStyle: React.CSSProperties = {
    padding: '12px 16px',
    borderRadius: 8,
    fontSize: 13,
    fontWeight: 500,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    background: msg?.type === 'success' ? '#F0FDF4' : msg?.type === 'error' ? '#FEF2F2' : '#EFF6FF',
    border: `1px solid ${msg?.type === 'success' ? '#86EFAC' : msg?.type === 'error' ? '#FCA5A5' : '#93C5FD'}`,
    color: msg?.type === 'success' ? '#166534' : msg?.type === 'error' ? '#991B1B' : '#1E40AF',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* HEADER */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ margin: 0 }}>Gestão de Usuários</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: 14 }}>
            Controle de perfis, permissões e status de acesso ao sistema.
          </p>
        </div>
        <Button
          onClick={() => { setNewNome(''); setNewEmail(''); setNewPerfil('admin'); setModalCreateOpen(true); }}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <UserPlus size={16} /> Criar Novo Usuário
        </Button>
      </div>

      {/* MENSAGENS */}
      {msg && (
        <div style={msgStyle}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {msg.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span>{msg.text}</span>
          </div>
          <button onClick={() => setMsg(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2, color: 'inherit' }}>
            <X size={14} />
          </button>
        </div>
      )}

      {/* TABELA */}
      <div className="tableWrap">
        <table>
          <thead>
            <tr>
              <th>Nome</th>
              <th>E-mail</th>
              <th>Perfil</th>
              <th style={{ textAlign: 'center' }}>Situação</th>
              <th style={{ textAlign: 'center' }}>Último acesso</th>
              <th style={{ textAlign: 'center' }}>Criação</th>
              <th style={{ textAlign: 'center' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={7} style={{ textAlign: 'center', padding: 24 }}>Carregando usuários...</td></tr>
            ) : usuarios.length === 0 ? (
              <tr><td colSpan={7} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>Nenhum usuário cadastrado.</td></tr>
            ) : (
              usuarios.map((u) => {
                const isSelf = u.id === currentProfile?.id;
                const protected_ = isProtected(u);
                const sit = situacaoLabel(u);
                return (
                  <tr key={u.id}>
                    <td>
                      <b>{u.nome}</b>{' '}
                      {isSelf && <small style={{ color: 'var(--primary)' }}>(Você)</small>}
                      {protected_ && <small style={{ color: '#7C3AED', marginLeft: 4 }}>🔒</small>}
                    </td>
                    <td style={{ fontSize: 13 }}>{u.email}</td>
                    <td>
                      <Badge tone={u.perfil === 'super_admin' ? 'purple' : u.perfil === 'admin' ? 'blue' : 'amber'}>
                        {profileLabel(u.perfil)}
                      </Badge>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <Badge tone={sit.tone as any}>{sit.label}</Badge>
                    </td>
                    <td style={{ textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
                      {u.ultimo_acesso
                        ? new Date(u.ultimo_acesso).toLocaleString('pt-BR')
                        : <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Clock size={12} /> Nunca</span>}
                    </td>
                    <td style={{ textAlign: 'center', fontSize: 12 }}>
                      {new Date(u.created_at).toLocaleDateString('pt-BR')}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <div style={{ display: 'flex', gap: 4, justifyContent: 'center', flexWrap: 'wrap' }}>
                        {/* Editar Nome */}
                        <Button
                          onClick={() => { setModalEditName(u); setEditNomeInput(u.nome); }}
                          className="btn-secondary"
                          style={{ fontSize: 11, padding: '4px 8px' }}
                          title="Editar nome"
                        >
                          <Edit2 size={13} />
                        </Button>

                        {/* Alterar Perfil */}
                        <Button
                          onClick={() => { setModalChangeRole(u); setSelectedNewPerfil(u.perfil); }}
                          disabled={protected_}
                          className="btn-secondary"
                          style={{ fontSize: 11, padding: '4px 8px' }}
                          title={protected_ ? 'Perfil protegido' : 'Alterar perfil'}
                        >
                          <Shield size={13} />
                        </Button>

                        {/* Ativar / Desativar */}
                        <Button
                          onClick={() => handleToggleStatus(u)}
                          disabled={isSelf || protected_}
                          className="btn-secondary"
                          style={{
                            fontSize: 11, padding: '4px 8px',
                            color: (isSelf || protected_) ? '#A0AEC0' : u.ativo ? '#C53030' : '#2F8061',
                          }}
                          title={protected_ ? 'Usuário protegido' : isSelf ? 'Você não pode desativar seu próprio usuário' : u.ativo ? 'Desativar' : 'Ativar'}
                        >
                          {u.ativo ? <UserX size={13} /> : <UserCheck size={13} />}
                        </Button>

                        {/* Enviar link (primeiro acesso ou recuperação) */}
                        <Button
                          onClick={() => handleEnviarLink(u)}
                          disabled={!u.ativo}
                          className="btn-secondary"
                          style={{ fontSize: 11, padding: '4px 8px' }}
                          title={!u.ativo ? 'Usuário inativo' : u.primeiro_acesso_concluido ? 'Enviar link de redefinição de senha' : 'Enviar link de primeiro acesso'}
                        >
                          <Send size={13} />
                        </Button>

                        {/* Ver Histórico */}
                        <Button
                          onClick={() => setModalHistory(u)}
                          className="btn-secondary"
                          style={{ fontSize: 11, padding: '4px 8px' }}
                          title="Ver histórico"
                        >
                          <History size={13} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* MODAL: CRIAR USUÁRIO */}
      {modalCreateOpen && (
        <div className="modal-backdrop" onClick={() => setModalCreateOpen(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <h3>Criar Usuário</h3>
              <button className="modal-close" onClick={() => setModalCreateOpen(false)}><X size={18} /></button>
            </div>
            <form onSubmit={handleCreateUserProfile}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ background: '#EFF6FF', border: '1px solid #BFDBFE', padding: 12, borderRadius: 8, fontSize: 12, color: '#1E40AF' }}>
                  O usuário receberá um link de primeiro acesso para criar a própria senha. Nenhum e-mail é enviado automaticamente neste momento.
                </div>

                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Nome Completo</label>
                  <input
                    type="text" required value={newNome}
                    onChange={e => setNewNome(e.target.value)}
                    placeholder="Ex: João da Silva"
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>E-mail Institucional</label>
                  <input
                    type="email" required value={newEmail}
                    onChange={e => setNewEmail(e.target.value)}
                    placeholder="usuario@instituicao.edu.br"
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Perfil de Acesso</label>
                  <select
                    value={newPerfil} onChange={e => setNewPerfil(e.target.value as Role)}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)' }}
                  >
                    <option value="super_admin">Super Administrador</option>
                    <option value="admin">Administrativo / Coordenador</option>
                    <option value="diretor">Diretor da Unidade</option>
                  </select>
                </div>
              </div>

              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
                <Button type="button" onClick={() => setModalCreateOpen(false)} className="btn-secondary">Cancelar</Button>
                <Button type="submit"><UserPlus size={14} style={{ marginRight: 4 }} />Cadastrar</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDITAR NOME */}
      {modalEditName && (
        <div className="modal-backdrop" onClick={() => setModalEditName(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 400 }}>
            <div className="modal-header">
              <h3>Editar Nome</h3>
              <button className="modal-close" onClick={() => setModalEditName(null)}><X size={18} /></button>
            </div>
            <form onSubmit={handleSaveEditName}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <small style={{ color: 'var(--text-muted)' }}>{modalEditName.email}</small>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Nome Completo</label>
                  <input
                    type="text" required value={editNomeInput}
                    onChange={e => setEditNomeInput(e.target.value)}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)' }}
                  />
                </div>
              </div>
              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
                <Button type="button" onClick={() => setModalEditName(null)} className="btn-secondary">Cancelar</Button>
                <Button type="submit">Salvar Nome</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: ALTERAR PERFIL */}
      {modalChangeRole && (
        <div className="modal-backdrop" onClick={() => setModalChangeRole(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h3>Alterar Perfil de Acesso</h3>
              <button className="modal-close" onClick={() => setModalChangeRole(null)}><X size={18} /></button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <p style={{ margin: 0, fontSize: 13 }}>
                Alterando o perfil de <b>{modalChangeRole.nome}</b> ({modalChangeRole.email}).
              </p>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Novo Perfil</label>
                <select
                  value={selectedNewPerfil} onChange={e => setSelectedNewPerfil(e.target.value as Role)}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)' }}
                >
                  <option value="super_admin">Super Administrador</option>
                  <option value="admin">Administrativo / Coordenador</option>
                  <option value="diretor">Diretor da Unidade</option>
                </select>
              </div>
              <div style={{ background: '#EFF6FF', border: '1px solid #BFDBFE', padding: 12, borderRadius: 8, fontSize: 12, color: '#1E40AF' }}>
                Esta ação alterará as permissões de acesso de <b>{profileLabel(modalChangeRole.perfil)}</b> para <b>{profileLabel(selectedNewPerfil)}</b>. O usuário terá que relogar para ver as novas telas.
              </div>
            </div>
            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <Button type="button" onClick={() => setModalChangeRole(null)} className="btn-secondary">Cancelar</Button>
              <Button onClick={handleSaveRoleChange}><Shield size={14} style={{ marginRight: 4 }} />Confirmar Alteração</Button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: HISTÓRICO */}
      {modalHistory && (
        <div className="modal-backdrop" onClick={() => setModalHistory(null)}>
          <div className="modal-content" onClick={e => e.stopPropagation()} style={{ maxWidth: 540 }}>
            <div className="modal-header">
              <h3>Histórico — {modalHistory.nome}</h3>
              <button className="modal-close" onClick={() => setModalHistory(null)}><X size={18} /></button>
            </div>
            <div className="modal-body" style={{ maxHeight: 360, overflowY: 'auto' }}>
              {auditData.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', fontSize: 13, textAlign: 'center', padding: 16 }}>
                  Nenhum registro de auditoria encontrado.
                </p>
              ) : (
                <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ background: 'var(--primary-bg)' }}>
                      <th style={{ padding: '6px 8px', textAlign: 'left' }}>Data/Hora</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left' }}>Ação</th>
                      <th style={{ padding: '6px 8px', textAlign: 'left' }}>Detalhes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditData.map((a: any) => (
                      <tr key={a.id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '6px 8px', color: 'var(--text-muted)' }}>
                          {new Date(a.created_at).toLocaleString('pt-BR')}
                        </td>
                        <td style={{ padding: '6px 8px' }}><b>{a.acao}</b></td>
                        <td style={{ padding: '6px 8px', fontSize: 11 }}>
                          {a.dados_novos ? JSON.stringify(a.dados_novos) : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
              <Button onClick={() => setModalHistory(null)} className="btn-secondary">Fechar</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
