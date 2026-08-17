import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { useAuth } from '../AuthContext';
import { Badge, Button, Card } from '../components';
import { profileLabel, isSuperAdmin } from '../lib/permissions';
import type { Role } from '../types';
import {
  UserPlus,
  Shield,
  UserCheck,
  UserX,
  KeyRound,
  History,
  Edit2,
  AlertCircle,
  CheckCircle2,
  X,
  Lock,
} from 'lucide-react';

type UserProfileRow = {
  id: string;
  nome: string;
  email: string;
  perfil: Role;
  ativo: boolean;
  created_at: string;
  last_sign_in_at?: string | null;
};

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

  // Fetch users list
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

  // Fetch audit history for modal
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

  // Create user profile in 'perfis'
  async function handleCreateUserProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!newNome.trim() || !newEmail.trim()) {
      setMsg({ type: 'error', text: 'Preencha o nome e o e-mail do usuário.' });
      return;
    }

    try {
      // Regra 8 e 9: Sem service_role no frontend, sem simulação falsa.
      const fakeId = crypto.randomUUID();
      const { error } = await supabase.from('perfis').insert({
        id: fakeId,
        nome: newNome.trim(),
        email: newEmail.trim().toLowerCase(),
        perfil: newPerfil,
        ativo: true,
      });

      if (error) throw error;

      setMsg({
        type: 'success',
        text: `Perfil de "${newNome}" registrado com sucesso. Para habilitar o login Auth, convide o e-mail no console Supabase.`,
      });
      setModalCreateOpen(false);
      setNewNome('');
      setNewEmail('');
      queryClient.invalidateQueries({ queryKey: ['usuarios'] });
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Erro ao registrar perfil de usuário.' });
    }
  }

  // Update User Name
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

  // Change User Role (with confirmation modal - Regra 6)
  async function handleSaveRoleChange() {
    if (!modalChangeRole) return;
    if (selectedNewPerfil === modalChangeRole.perfil) {
      setModalChangeRole(null);
      return;
    }

    try {
      const { error } = await supabase
        .from('perfis')
        .update({ perfil: selectedNewPerfil })
        .eq('id', modalChangeRole.id);

      if (error) throw error;

      // Registrar em auditoria
      await supabase.from('auditoria').insert({
        tabela: 'perfis',
        registro_id: modalChangeRole.id,
        usuario_id: currentProfile?.id,
        acao: 'UPDATE_PERFIL',
        dados_anteriores: { perfil: modalChangeRole.perfil },
        dados_novos: { perfil: selectedNewPerfil },
      });

      setMsg({
        type: 'success',
        text: `Perfil de "${modalChangeRole.nome}" alterado para ${profileLabel(selectedNewPerfil)}.`,
      });
      setModalChangeRole(null);
      queryClient.invalidateQueries({ queryKey: ['usuarios'] });
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Erro ao alterar perfil.' });
    }
  }

  // Toggle Active/Inactive status (Regra 5: super_admin não pode desativar a si mesmo)
  async function handleToggleStatus(u: UserProfileRow) {
    if (u.id === currentProfile?.id) {
      setMsg({ type: 'error', text: 'Você não pode desativar o seu próprio perfil de Super Administrador.' });
      return;
    }

    const newStatus = !u.ativo;
    try {
      const { error } = await supabase
        .from('perfis')
        .update({ ativo: newStatus })
        .eq('id', u.id);

      if (error) throw error;

      // Auditoria
      await supabase.from('auditoria').insert({
        tabela: 'perfis',
        registro_id: u.id,
        usuario_id: currentProfile?.id,
        acao: newStatus ? 'ATIVAR_USUARIO' : 'DESATIVAR_USUARIO',
        dados_anteriores: { ativo: u.ativo },
        dados_novos: { ativo: newStatus },
      });

      setMsg({
        type: 'info',
        text: `Usuário "${u.nome}" foi ${newStatus ? 'ativado' : 'desativado'}.`,
      });
      queryClient.invalidateQueries({ queryKey: ['usuarios'] });
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Erro ao alterar status.' });
    }
  }

  // Send Password Reset Email
  async function handleSendResetPassword(u: UserProfileRow) {
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(u.email, {
        redirectTo: `${window.location.origin}/`,
      });
      if (error) throw error;
      setMsg({
        type: 'success',
        text: `E-mail de redefinição de senha enviado para "${u.email}".`,
      });
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Erro ao enviar redefinição de senha.' });
    }
  }

  if (!isSuper) {
    return (
      <Card style={{ textAlign: 'center', padding: '48px 24px', margin: '24px 0' }}>
        <Lock size={40} style={{ color: 'var(--text-muted)', marginBottom: 12 }} />
        <h2>Acesso Restrito</h2>
        <p style={{ color: 'var(--text-muted)' }}>
          A gestão de usuários é exclusiva para o perfil Super Administrador.
        </p>
      </Card>
    );
  }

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
          onClick={() => {
            setNewNome('');
            setNewEmail('');
            setNewPerfil('admin');
            setModalCreateOpen(true);
          }}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
        >
          <UserPlus size={16} /> Criar Novo Usuário
        </Button>
      </div>

      {/* MENSAGENS / TOAST */}
      {msg && (
        <div
          style={{
            padding: '12px 16px',
            borderRadius: 8,
            fontSize: 13,
            fontWeight: 500,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            background:
              msg.type === 'success'
                ? '#F0FDF4'
                : msg.type === 'error'
                ? '#FEF2F2'
                : '#EFF6FF',
            border: `1px solid ${
              msg.type === 'success'
                ? '#86EFAC'
                : msg.type === 'error'
                ? '#FCA5A5'
                : '#93C5FD'
            }`,
            color:
              msg.type === 'success'
                ? '#166534'
                : msg.type === 'error'
                ? '#991B1B'
                : '#1E40AF',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {msg.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span>{msg.text}</span>
          </div>
          <button
            onClick={() => setMsg(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 2, color: 'inherit' }}
          >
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
              <th style={{ textAlign: 'center' }}>Status</th>
              <th style={{ textAlign: 'center' }}>Criação</th>
              <th style={{ textAlign: 'center' }}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: 24 }}>
                  Carregando usuários...
                </td>
              </tr>
            ) : usuarios.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
                  Nenhum usuário cadastrado.
                </td>
              </tr>
            ) : (
              usuarios.map((u) => {
                const isSelf = u.id === currentProfile?.id;
                return (
                  <tr key={u.id}>
                    <td>
                      <b>{u.nome}</b> {isSelf && <small style={{ color: 'var(--primary)' }}>(Você)</small>}
                    </td>
                    <td>{u.email}</td>
                    <td>
                      <Badge
                        tone={
                          u.perfil === 'super_admin'
                            ? 'purple'
                            : u.perfil === 'admin'
                            ? 'blue'
                            : 'amber'
                        }
                      >
                        {profileLabel(u.perfil)}
                      </Badge>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <Badge tone={u.ativo ? 'green' : 'red'}>
                        {u.ativo ? 'Ativo' : 'Inativo'}
                      </Badge>
                    </td>
                    <td style={{ textAlign: 'center', fontSize: 12 }}>
                      {new Date(u.created_at).toLocaleDateString('pt-BR')}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <div style={{ display: 'flex', gap: 4, justifyContent: 'center', flexWrap: 'wrap' }}>
                        {/* Editar Nome */}
                        <Button
                          onClick={() => {
                            setModalEditName(u);
                            setEditNomeInput(u.nome);
                          }}
                          className="btn-secondary"
                          style={{ fontSize: 11, padding: '4px 8px' }}
                          title="Editar nome"
                        >
                          <Edit2 size={13} />
                        </Button>

                        {/* Alterar Perfil */}
                        <Button
                          onClick={() => {
                            setModalChangeRole(u);
                            setSelectedNewPerfil(u.perfil);
                          }}
                          className="btn-secondary"
                          style={{ fontSize: 11, padding: '4px 8px' }}
                          title="Alterar perfil"
                        >
                          <Shield size={13} />
                        </Button>

                        {/* Ativar / Desativar */}
                        <Button
                          onClick={() => handleToggleStatus(u)}
                          disabled={isSelf}
                          className={u.ativo ? 'btn-secondary' : ''}
                          style={{
                            fontSize: 11,
                            padding: '4px 8px',
                            color: isSelf ? '#A0AEC0' : u.ativo ? '#C53030' : '#2F8061',
                          }}
                          title={isSelf ? 'Você não pode desativar seu próprio usuário' : u.ativo ? 'Desativar usuário' : 'Ativar usuário'}
                        >
                          {u.ativo ? <UserX size={13} /> : <UserCheck size={13} />}
                        </Button>

                        {/* Enviar Recuperação de Senha */}
                        <Button
                          onClick={() => handleSendResetPassword(u)}
                          className="btn-secondary"
                          style={{ fontSize: 11, padding: '4px 8px' }}
                          title="Enviar e-mail de redefinição de senha"
                        >
                          <KeyRound size={13} />
                        </Button>

                        {/* Ver Histórico */}
                        <Button
                          onClick={() => setModalHistory(u)}
                          className="btn-secondary"
                          style={{ fontSize: 11, padding: '4px 8px' }}
                          title="Ver histórico de alterações"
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

      {/* MODAL 1: CRIAR USUÁRIO */}
      {modalCreateOpen && (
        <div className="modal-backdrop" onClick={() => setModalCreateOpen(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="modal-header">
              <h3>Criar Perfil de Usuário</h3>
              <button className="modal-close" onClick={() => setModalCreateOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateUserProfile}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ background: '#FEF3C7', border: '1px solid #FCD34D', padding: 12, borderRadius: 8, fontSize: 12, color: '#92400E' }}>
                  <b>Aviso de Segurança (Regra 8 & 9):</b>
                  <p style={{ margin: '4px 0 0' }}>
                    O cadastro abaixo cria o registro de perfil no banco de dados. A conta de autenticação (Auth) deve ser criada diretamente no console do Supabase.
                  </p>
                </div>

                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
                    Nome Completo
                  </label>
                  <input
                    type="text"
                    required
                    value={newNome}
                    onChange={(e) => setNewNome(e.target.value)}
                    placeholder="Ex: João da Silva"
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
                    E-mail Institucional
                  </label>
                  <input
                    type="email"
                    required
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="usuario@instituicao.edu.br"
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
                    Perfil de Acesso
                  </label>
                  <select
                    value={newPerfil}
                    onChange={(e) => setNewPerfil(e.target.value as Role)}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)' }}
                  >
                    <option value="super_admin">Super Administrador</option>
                    <option value="admin">Administrativo</option>
                    <option value="diretor">Diretor da Unidade</option>
                  </select>
                </div>
              </div>

              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
                <Button type="button" onClick={() => setModalCreateOpen(false)} className="btn-secondary">
                  Cancelar
                </Button>
                <Button type="submit">Cadastrar Perfil</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: EDITAR NOME */}
      {modalEditName && (
        <div className="modal-backdrop" onClick={() => setModalEditName(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 400 }}>
            <div className="modal-header">
              <h3>Editar Nome do Usuário</h3>
              <button className="modal-close" onClick={() => setModalEditName(null)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveEditName}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <small style={{ color: 'var(--text-muted)' }}>Usuário: {modalEditName.email}</small>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
                    Nome Completo
                  </label>
                  <input
                    type="text"
                    required
                    value={editNomeInput}
                    onChange={(e) => setEditNomeInput(e.target.value)}
                    style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)' }}
                  />
                </div>
              </div>
              <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
                <Button type="button" onClick={() => setModalEditName(null)} className="btn-secondary">
                  Cancelar
                </Button>
                <Button type="submit">Salvar Nome</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: ALTERAR PERFIL (COM CONFIRMAÇÃO - REGRA 6) */}
      {modalChangeRole && (
        <div className="modal-backdrop" onClick={() => setModalChangeRole(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <div className="modal-header">
              <h3>Alterar Perfil de Acesso</h3>
              <button className="modal-close" onClick={() => setModalChangeRole(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <p style={{ margin: 0, fontSize: 13 }}>
                Alterando o perfil de <b>{modalChangeRole.nome}</b> ({modalChangeRole.email}).
              </p>

              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: 4 }}>
                  Novo Perfil
                </label>
                <select
                  value={selectedNewPerfil}
                  onChange={(e) => setSelectedNewPerfil(e.target.value as Role)}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)' }}
                >
                  <option value="super_admin">Super Administrador</option>
                  <option value="admin">Administrativo</option>
                  <option value="diretor">Diretor da Unidade</option>
                </select>
              </div>

              <div style={{ background: '#EFF6FF', border: '1px solid #BFDBFE', padding: 12, borderRadius: 8, fontSize: 12, color: '#1E40AF' }}>
                <b>Confirmação Requerida (Regra 6):</b>
                <p style={{ margin: '4px 0 0' }}>
                  Esta ação alterará as permissões de acesso do usuário no sistema de <b>{profileLabel(modalChangeRole.perfil)}</b> para <b>{profileLabel(selectedNewPerfil)}</b>.
                </p>
              </div>
            </div>

            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <Button type="button" onClick={() => setModalChangeRole(null)} className="btn-secondary">
                Cancelar
              </Button>
              <Button onClick={handleSaveRoleChange}>Confirmar Alteração</Button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: HISTÓRICO DE AUDITORIA */}
      {modalHistory && (
        <div className="modal-backdrop" onClick={() => setModalHistory(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 540 }}>
            <div className="modal-header">
              <h3>Histórico do Usuário — {modalHistory.nome}</h3>
              <button className="modal-close" onClick={() => setModalHistory(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ maxHeight: 360, overflowY: 'auto' }}>
              {auditData.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', fontSize: 13, textAlign: 'center', padding: 16 }}>
                  Nenhum registro de auditoria encontrado para este perfil.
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
                        <td style={{ padding: '6px 8px' }}>
                          <b>{a.acao}</b>
                        </td>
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
              <Button onClick={() => setModalHistory(null)} className="btn-secondary">
                Fechar
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
