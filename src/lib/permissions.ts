import type { Role } from '../types';

export type Permission = 'inicio' | 'conferencia' | 'finalizacao' | 'consolidado' | 'documentos' | 'usuarios';

// ─── Matriz central de permissões ──────────────────────────────────────────
const PERMISSIONS: Record<Role, Permission[]> = {
  super_admin: ['inicio', 'conferencia', 'finalizacao', 'consolidado', 'documentos', 'usuarios'],
  admin:       ['inicio', 'conferencia', 'documentos'],
  diretor:     ['inicio', 'finalizacao', 'consolidado'],
};

export function hasPermission(role: Role | null | undefined, perm: Permission): boolean {
  if (!role) return false;
  return PERMISSIONS[role]?.includes(perm) ?? false;
}

export function canImport(role: Role | null | undefined): boolean {
  return role === 'super_admin' || role === 'admin';
}

export function isAdm(role: Role | null | undefined): boolean {
  return role === 'admin' || role === 'super_admin';
}

export function isDirector(role: Role | null | undefined): boolean {
  return role === 'diretor' || role === 'super_admin';
}

export function isSuperAdmin(role: Role | null | undefined): boolean {
  return role === 'super_admin';
}

export function canApprove(role: Role | null | undefined): boolean {
  return role === 'admin' || role === 'super_admin';
}

export function canRegisterDivergence(role: Role | null | undefined): boolean {
  return role === 'admin' || role === 'super_admin';
}

export function canReopen(role: Role | null | undefined): boolean {
  return role === 'admin' || role === 'super_admin';
}

export function canAddObservation(role: Role | null | undefined): boolean {
  return role === 'admin' || role === 'super_admin' || role === 'diretor';
}

export function canResolveDivergence(role: Role | null | undefined): boolean {
  return role === 'admin' || role === 'super_admin' || role === 'diretor';
}

export function canGenerateApprovedPdf(role: Role | null | undefined): boolean {
  return role === 'super_admin' || role === 'diretor';
}

export function canViewFinalizacao(role: Role | null | undefined): boolean {
  return role === 'super_admin' || role === 'diretor';
}

/** Rota de destino após login, por perfil */
export function getDefaultRoute(role: Role | null | undefined): string {
  if (role === 'admin') return '/conferencia';
  if (role === 'diretor') return '/finalizacao';
  return '/'; // super_admin
}

export function profileLabel(role: Role | null | undefined): string {
  if (!role) return '';
  const labels: Record<Role, string> = {
    super_admin: 'Super Administrador',
    admin:       'Administrativo / Coordenador',
    diretor:     'Diretor da Unidade',
  };
  return labels[role] || role;
}

export function registroStatusAdmLabel(status: string): string {
  const labels: Record<string, string> = {
    pendente: 'Pendente',
    aprovado: 'Aprovado',
  };
  return labels[status] || status;
}

export function situacaoFinalLabel(status: string): string {
  const labels: Record<string, string> = {
    pendente:  'Pendente',
    aprovado:  'Aprovado',
    corrigido: 'Corrigido',
    revisao:   'Em Revisão',
  };
  return labels[status] || status;
}

export type NavItem = { label: string; path: string; perm: Permission };

export function getNavItems(role: Role | null | undefined): NavItem[] {
  if (!role) return [];

  const allItems: Record<Permission, NavItem> = {
    inicio:      { label: 'Início',                  path: '/',            perm: 'inicio'      },
    conferencia: { label: 'Conferência',             path: '/conferencia', perm: 'conferencia' },
    finalizacao: { label: 'Aprovados / Divergências', path: '/finalizacao', perm: 'finalizacao' },
    consolidado: { label: 'Consolidado',             path: '/consolidado', perm: 'consolidado' },
    documentos:  { label: 'Documentos',              path: '/documentos',  perm: 'documentos'  },
    usuarios:    { label: 'Usuários',                path: '/usuarios',    perm: 'usuarios'    },
  };

  const allowed = PERMISSIONS[role] || [];
  return allowed.map((perm) => allItems[perm]);
}
