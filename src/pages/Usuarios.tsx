import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { useAuth } from '../AuthContext';
import { Badge, Button, Card } from '../components';
import { profileLabel, isSuperAdmin } from '../lib/permissions';
import type { Role } from '../types';
import {
  UserPlus, Shield, History, Edit2, Trash2,
  AlertCircle, CheckCircle2, X, Lock, Clock, Send, Loader2,
} from 'lucide-react';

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

const MODAL_CARD_STYLE: React.CSSProperties = {
  width: 'min(92vw, 500px)',
  maxHeight: '88vh',
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
  borderRadius: 'var(--radius)',
  background: 'var(--card-bg)',
  border: '1px solid var(--border)',
  boxShadow: 'var(--shadow-lg)',
};

export default function Usuarios() {
  const { profile: currentProfile } = useAuth();
  const queryClient = useQueryClient();

  const [msg, setMsg] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Modal states
  const [modalCreateOpen, setModalCreateOpen] = useState(false);
  const [modalEditUser, setModalEditUser] = useState<UserProfileRow | null>(null);
  const [modalDeleteUser, setModalDeleteUser] = useState<UserProfileRow | null>(null);
  const [modalHistory, setModalHistory] = useState<UserProfileRow | null>(null);
  const [modalSendLink, setModalSendLink] = useState<UserProfileRow | null>(null);

  // Form & Action states
  const [creatingLoading, setCreatingLoading] = useState(false);
  const [savingLoading, setSavingLoading] = useState(false);

  // Create form
  const [newNome, setNewNome] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPerfil, setNewPerfil] = useState<Role>('admin');

  // Edit form
  const [editNome, setEditNome] = useState('');
  const [editPerfil, setEditPerfil] = useState<Role>('admin');
  const [editAtivo, setEditAtivo] = useState(true);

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

  // ── 1. Criar Usuário (Auth + Perfis via Edge Function) ───────────────────
  async function handleCreateUserProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!newNome.trim() || !newEmail.trim()) {
      setMsg({ type: 'error', text: 'Preencha o nome e o e-mail do usuário.' });
      return;
    }
    const emailLower = newEmail.trim().toLowerCase();

    setCreatingLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('criar-usuario', {
        body: {
          nome: newNome.trim(),
          email: emailLower,
          perfil: newPerfil,
        },
      });

      if (error) {
        let msgErr = error.message;
        try {
          const bodyErr = await error.context?.json();
          if (bodyErr?.error) msgErr = bodyErr.error;
        } catch (_) {}
        throw new Error(msgErr || 'Erro ao cadastrar usuário.');
      }

      if (data?.error) {
        throw new Error(data.error);
      }

      setMsg({
        type: 'success',
        text: data?.message || `Usuário "${newNome.trim()}" cadastrado com sucesso! Use "Enviar link" para o primeiro acesso.`,
      });
      setModalCreateOpen(false);
      setNewNome('');
      setNewEmail('');
      queryClient.invalidateQueries({ queryKey: ['usuarios'] });
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Erro ao cadastrar usuário.' });
    } finally {
      setCreatingLoading(false);
    }
  }

  // ── 2. Editar Usuário (Nome, Perfil, Status) ─────────────────────────────
  function openEditModal(u: UserProfileRow) {
    setModalEditUser(u);
    setEditNome(u.nome);
    setEditPerfil(u.perfil);
    setEditAtivo(u.ativo);
  }

  async function handleSaveEditUser(e: React.FormEvent) {
    e.preventDefault();
    if (!modalEditUser) return;

    setSavingLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('atualizar-usuario', {
        body: {
          id: modalEditUser.id,
          nome: editNome.trim(),
          perfil: isProtected(modalEditUser) ? 'super_admin' : editPerfil,
          ativo: isProtected(modalEditUser) ? true : editAtivo,
        },
      });

      if (error) {
        let msgErr = error.message;
        try {
          const bodyErr = await error.context?.json();
          if (bodyErr?.error) msgErr = bodyErr.error;
        } catch (_) {}
        throw new Error(msgErr || 'Erro ao atualizar usuário.');
      }

      if (data?.error) {
        throw new Error(data.error);
      }

      // Log audit
      await supabase.from('auditoria').insert({
        tabela: 'perfis',
        registro_id: modalEditUser.id,
        usuario_id: currentProfile?.id,
        acao: 'UPDATE_USUARIO',
        dados_anteriores: { nome: modalEditUser.nome, perfil: modalEditUser.perfil, ativo: modalEditUser.ativo },
        dados_novos: { nome: editNome.trim(), perfil: editPerfil, ativo: editAtivo },
      });

      setMsg({ type: 'success', text: `Usuário "${modalEditUser.email}" atualizado com sucesso!` });
      setModalEditUser(null);
      queryClient.invalidateQueries({ queryKey: ['usuarios'] });
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Erro ao atualizar usuário.' });
    } finally {
      setSavingLoading(false);
    }
  }

  // ── 3. Excluir Usuário por Completo (Auth + Perfis) ──────────────────────
  function openDeleteModal(u: UserProfileRow) {
    if (isProtected(u)) {
      setMsg({ type: 'error', text: 'O Super Administrador principal não pode ser excluído.' });
      return;
    }
    setModalDeleteUser(u);
  }

  async function handleConfirmDeleteUser() {
    if (!modalDeleteUser) return;

    setSavingLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('excluir-usuario', {
        body: {
          userId: modalDeleteUser.id,
          email: modalDeleteUser.email,
        },
      });

      if (error) {
        let msgErr = error.message;
        try {
          const bodyErr = await error.context?.json();
          if (bodyErr?.error) msgErr = bodyErr.error;
        } catch (_) {}
        throw new Error(msgErr || 'Erro ao excluir usuário.');
      }

      if (data?.error) {
        throw new Error(data.error);
      }

      setMsg({ type: 'info', text: `Usuário "${modalDeleteUser.email}" foi excluído por completo. Se for cadastrado novamente, será considerado um novo usuário.` });
      setModalDeleteUser(null);
      queryClient.invalidateQueries({ queryKey: ['usuarios'] });
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Erro ao excluir usuário.' });
    } finally {
      setSavingLoading(false);
    }
  }

  // ── 4. Enviar Link de Primeiro Acesso / Redefinição ────────────────────────
  async function handleConfirmSendLink() {
    if (!modalSendLink) return;
    const redirectPath = modalSendLink.primeiro_acesso_concluido ? '/redefinir-senha' : '/criar-senha';

    setSavingLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(modalSendLink.email, {
        redirectTo: `${window.location.origin}${redirectPath}`,
      });
      if (error) throw error;
      setMsg({
        type: 'success',
        text: `Link enviado com sucesso para "${modalSendLink.email}". Verifique também Caixa de Entrada, Spam, Lixo eletrônico e Outros.`,
      });
      setModalSendLink(null);
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Erro ao enviar e-mail.' });
    } finally {
      setSavingLoading(false);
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

      {/* TABELA DE USUÁRIOS */}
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
                      {protected_ && <small style={{ color: '#7C3AED', marginLeft: 4 }} title="Super Admin Protegido">🔒</small>}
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
                      <div style={{ display: 'flex', gap: 6, justifyContent: 'center', alignItems: 'center' }}>
                        {/* Editar Usuário */}
                        <button
                          onClick={() => openEditModal(u)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: '6px 8px',
                            borderRadius: 6,
                            border: '1px solid #CBD5E1',
                            background: '#F8FAFC',
                            color: '#334155',
                            cursor: 'pointer',
                          }}
                          title="Editar nome, perfil ou status"
                        >
                          <Edit2 size={15} />
                        </button>

                        {/* Enviar link */}
                        <button
                          onClick={() => setModalSendLink(u)}
                          disabled={!u.ativo}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: '6px 8px',
                            borderRadius: 6,
                            border: !u.ativo ? '1px solid #E2E8F0' : '1px solid #BFDBFE',
                            background: !u.ativo ? '#F1F5F9' : '#EFF6FF',
                            color: !u.ativo ? '#94A3B8' : '#2563EB',
                            cursor: !u.ativo ? 'not-allowed' : 'pointer',
                          }}
                          title={!u.ativo ? 'Usuário inativo' : u.primeiro_acesso_concluido ? 'Enviar link de redefinição de senha' : 'Enviar link de primeiro acesso'}
                        >
                          <Send size={15} />
                        </button>

                        {/* Excluir Usuário por Completo (Lixeira Vermelha Destacada) */}
                        <button
                          onClick={() => openDeleteModal(u)}
                          disabled={protected_}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: '6px 8px',
                            borderRadius: 6,
                            border: protected_ ? '1px solid #E2E8F0' : '1px solid #FCA5A5',
                            background: protected_ ? '#F8FAFC' : '#FEF2F2',
                            color: protected_ ? '#CBD5E1' : '#DC2626',
                            cursor: protected_ ? 'not-allowed' : 'pointer',
                          }}
                          title={protected_ ? 'Super Administrador protegido' : 'Excluir usuário por completo'}
                        >
                          <Trash2 size={15} />
                        </button>

                        {/* Histórico */}
                        <button
                          onClick={() => setModalHistory(u)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: '6px 8px',
                            borderRadius: 6,
                            border: '1px solid #E2E8F0',
                            background: '#F8FAFC',
                            color: '#64748B',
                            cursor: 'pointer',
                          }}
                          title="Ver histórico de alterações"
                        >
                          <History size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* ─── MODAL 1: CRIAR USUÁRIO ─── */}
      {modalCreateOpen && (
        <div className="modal" onClick={() => setModalCreateOpen(false)}>
          <div onClick={e => e.stopPropagation()} style={MODAL_CARD_STYLE}>
            <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Criar Usuário</h3>
              <button onClick={() => setModalCreateOpen(false)} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 4, color: 'var(--text-muted)' }} aria-label="Fechar"><X size={18} /></button>
            </div>
            <form onSubmit={handleCreateUserProfile} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, margin: 0 }}>
              <div style={{ flex: 1, overflowY: 'auto', padding: '16px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ background: '#EFF6FF', border: '1px solid #BFDBFE', padding: 12, borderRadius: 8, fontSize: 12, color: '#1E40AF', lineHeight: 1.5 }}>
                  O usuário será criado no Auth e nos Perfis com <b>acesso pendente</b>. Nenhum e-mail é enviado agora. Use <b>"Enviar link"</b> para disponibilizar a criação de senha.
                </div>

                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Nome Completo</label>
                  <input
                    type="text" required value={newNome}
                    onChange={e => setNewNome(e.target.value)}
                    placeholder="Ex: João da Silva"
                    disabled={creatingLoading}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>E-mail Institucional</label>
                  <input
                    type="email" required value={newEmail}
                    onChange={e => setNewEmail(e.target.value)}
                    placeholder="usuario@instituicao.edu.br"
                    disabled={creatingLoading}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Perfil de Acesso</label>
                  <select
                    value={newPerfil} onChange={e => setNewPerfil(e.target.value as Role)}
                    disabled={creatingLoading}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)' }}
                  >
                    <option value="admin">Administrativo / Coordenador</option>
                    <option value="diretor">Diretor da Unidade</option>
                    <option value="super_admin">Super Administrador</option>
                  </select>
                </div>
              </div>

              <div style={{ padding: '12px 24px', borderTop: '1px solid var(--border)', background: 'var(--primary-bg)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <Button type="button" onClick={() => setModalCreateOpen(false)} className="btn-secondary" disabled={creatingLoading}>Cancelar</Button>
                <Button type="submit" disabled={creatingLoading}>
                  {creatingLoading ? <><Loader2 size={14} className="spin" style={{ marginRight: 4 }} />Cadastrando...</> : <><UserPlus size={14} style={{ marginRight: 4 }} />Cadastrar</>}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL 2: EDITAR USUÁRIO (NOME, PERFIL, STATUS) ─── */}
      {modalEditUser && (
        <div className="modal" onClick={() => setModalEditUser(null)}>
          <div onClick={e => e.stopPropagation()} style={{ ...MODAL_CARD_STYLE, width: 'min(92vw, 460px)' }}>
            <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Editar Usuário</h3>
              <button onClick={() => setModalEditUser(null)} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 4 }} aria-label="Fechar"><X size={18} /></button>
            </div>
            <form onSubmit={handleSaveEditUser} style={{ display: 'flex', flexDirection: 'column', flex: 1, margin: 0 }}>
              <div style={{ padding: '16px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>E-mail (Apenas leitura)</label>
                  <input
                    type="email"
                    value={modalEditUser.email}
                    disabled
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)', background: '#F1F5F9', color: 'var(--text-muted)' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Nome Completo</label>
                  <input
                    type="text" required value={editNome}
                    onChange={e => setEditNome(e.target.value)}
                    disabled={savingLoading}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Perfil de Acesso</label>
                  <select
                    value={editPerfil} onChange={e => setEditPerfil(e.target.value as Role)}
                    disabled={savingLoading || isProtected(modalEditUser)}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)' }}
                  >
                    <option value="admin">Administrativo / Coordenador</option>
                    <option value="diretor">Diretor da Unidade</option>
                    <option value="super_admin">Super Administrador</option>
                  </select>
                  {isProtected(modalEditUser) && (
                    <small style={{ color: '#7C3AED', fontSize: 11, display: 'block', marginTop: 4 }}>🔒 O perfil do Super Administrador principal é protegido.</small>
                  )}
                </div>

                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>Status de Acesso</label>
                  <select
                    value={editAtivo ? 'ativo' : 'inativo'}
                    onChange={e => setEditAtivo(e.target.value === 'ativo')}
                    disabled={savingLoading || isProtected(modalEditUser) || modalEditUser.id === currentProfile?.id}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)' }}
                  >
                    <option value="ativo">Ativo</option>
                    <option value="inativo">Inativo</option>
                  </select>
                </div>
              </div>

              <div style={{ padding: '12px 24px', borderTop: '1px solid var(--border)', background: 'var(--primary-bg)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <Button type="button" onClick={() => setModalEditUser(null)} className="btn-secondary" disabled={savingLoading}>Cancelar</Button>
                <Button type="submit" disabled={savingLoading}>
                  {savingLoading ? <><Loader2 size={14} className="spin" style={{ marginRight: 4 }} />Salvando...</> : 'Salvar Alterações'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL 3: EXCLUIR USUÁRIO POR COMPLETO ─── */}
      {modalDeleteUser && (
        <div className="modal" onClick={() => setModalDeleteUser(null)}>
          <div onClick={e => e.stopPropagation()} style={{ ...MODAL_CARD_STYLE, width: 'min(92vw, 440px)' }}>
            <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#991B1B' }}>Excluir Usuário</h3>
              <button onClick={() => setModalDeleteUser(null)} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 4 }} aria-label="Fechar"><X size={18} /></button>
            </div>
            <div style={{ padding: '16px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text)' }}>
                Tem certeza que deseja excluir permanentemente o usuário <b>{modalDeleteUser.nome}</b> ({modalDeleteUser.email})?
              </p>
              <div style={{ background: '#FEF2F2', border: '1px solid #FCA5A5', padding: 12, borderRadius: 8, fontSize: 12, color: '#991B1B', lineHeight: 1.5 }}>
                Esta ação removerá o usuário por completo do sistema (Auth e Perfis). Se cadastrado novamente no futuro, ele será considerado um usuário totalmente <b>novo</b>.
              </div>
            </div>
            <div style={{ padding: '12px 24px', borderTop: '1px solid var(--border)', background: 'var(--primary-bg)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <Button onClick={() => setModalDeleteUser(null)} className="btn-secondary" disabled={savingLoading}>Cancelar</Button>
              <Button
                onClick={handleConfirmDeleteUser}
                disabled={savingLoading}
                style={{ background: '#C53030', color: 'white' }}
              >
                {savingLoading ? <><Loader2 size={14} className="spin" style={{ marginRight: 4 }} />Excluindo...</> : <><Trash2 size={14} style={{ marginRight: 4 }} />Sim, Excluir Usuário</>}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL 4: CONFIRMAR ENVIAR LINK ─── */}
      {modalSendLink && (
        <div className="modal" onClick={() => setModalSendLink(null)}>
          <div onClick={e => e.stopPropagation()} style={{ ...MODAL_CARD_STYLE, width: 'min(92vw, 440px)' }}>
            <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
                {modalSendLink.primeiro_acesso_concluido ? 'Enviar Link de Redefinição' : 'Enviar Link de Primeiro Acesso'}
              </h3>
              <button onClick={() => setModalSendLink(null)} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 4 }} aria-label="Fechar"><X size={18} /></button>
            </div>
            <div style={{ padding: '16px 24px', fontSize: 13, color: 'var(--text)' }}>
              Enviar e-mail com link de {modalSendLink.primeiro_acesso_concluido ? 'redefinição de senha' : 'primeiro acesso (definição de senha)'} para <b>{modalSendLink.nome}</b> ({modalSendLink.email})?
            </div>
            <div style={{ padding: '12px 24px', borderTop: '1px solid var(--border)', background: 'var(--primary-bg)', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <Button onClick={() => setModalSendLink(null)} className="btn-secondary" disabled={savingLoading}>Cancelar</Button>
              <Button onClick={handleConfirmSendLink} disabled={savingLoading}>
                {savingLoading ? <><Loader2 size={14} className="spin" style={{ marginRight: 4 }} />Enviando...</> : <><Send size={14} style={{ marginRight: 4 }} />Enviar Link</>}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL 5: HISTÓRICO ─── */}
      {modalHistory && (
        <div className="modal" onClick={() => setModalHistory(null)}>
          <div onClick={e => e.stopPropagation()} style={{ ...MODAL_CARD_STYLE, width: 'min(92vw, 540px)' }}>
            <div style={{ padding: '16px 24px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>Histórico — {modalHistory.nome}</h3>
              <button onClick={() => setModalHistory(null)} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 4 }} aria-label="Fechar"><X size={18} /></button>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', padding: '16px 24px' }}>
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
            <div style={{ padding: '12px 24px', borderTop: '1px solid var(--border)', background: 'var(--primary-bg)', display: 'flex', justifyContent: 'flex-end' }}>
              <Button onClick={() => setModalHistory(null)} className="btn-secondary">Fechar</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
