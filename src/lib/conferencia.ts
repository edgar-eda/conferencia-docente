import { supabase } from './supabase';
import type { ObservacaoRegistro } from '../types';

export type AprovarParams = {
  registro_id: string;
  observacao?: string;
  ajuste_rm: boolean;
  divergencia_tipo?: string;
  divergencia_descricao?: string;
  divergencia_observacao?: string;
};

export async function aprovarRegistro(params: AprovarParams): Promise<void> {
  const { error } = await supabase.rpc('aprovar_registro', {
    p_registro_id: params.registro_id,
    p_observacao: params.observacao || '',
    p_ajuste_rm: params.ajuste_rm,
    p_divergencia_tipo: params.divergencia_tipo || '',
    p_divergencia_descricao: params.divergencia_descricao || '',
    p_divergencia_observacao: params.divergencia_observacao || '',
  });
  if (error) throw error;
}

export async function resolverDivergencia(registroId: string, justificativa?: string): Promise<void> {
  const { error } = await supabase.rpc('resolver_divergencia', {
    p_registro_id: registroId,
    p_justificativa: justificativa || '',
  });
  if (error) throw error;
}

export async function reabrirRegistro(registroId: string, justificativa: string): Promise<void> {
  const { error } = await supabase.rpc('reabrir_registro', {
    p_registro_id: registroId,
    p_justificativa: justificativa,
  });
  if (error) throw error;
}

export async function adicionarObservacao(
  registroId: string,
  texto: string,
  tipo: ObservacaoRegistro['tipo'] = 'observacao',
  etapa: ObservacaoRegistro['etapa'] = 'conferencia'
): Promise<void> {
  const { error } = await supabase.rpc('adicionar_observacao', {
    p_registro_id: registroId,
    p_texto: texto,
    p_tipo: tipo,
    p_etapa: etapa,
  });
  if (error) throw error;
}

export async function fetchObservacoes(registroId: string): Promise<ObservacaoRegistro[]> {
  const { data, error } = await supabase
    .from('observacoes_registro')
    .select('*')
    .eq('registro_id', registroId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as ObservacaoRegistro[];
}

export async function fetchObservacoesByCompetencia(competenciaId: string): Promise<ObservacaoRegistro[]> {
  const { data, error } = await supabase
    .from('observacoes_registro')
    .select('*')
    .eq('competencia_id', competenciaId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as ObservacaoRegistro[];
}

export function formatAjusteRmDisplay(ajusteRm: boolean): string {
  return ajusteRm ? 'Sim' : 'Nao';
}

export function divergenciaStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    sem_divergencia: 'Sem divergencia',
    aberta: 'Divergencia Aberta',
    herdada: 'Divergencia Herdada',
    resolvida: 'Divergencia Resolvida',
  };
  return labels[status] || status;
}

export async function herdarDivergencias(competenciaId: string): Promise<number> {
  const { data, error } = await supabase.rpc('herdar_divergencias', {
    p_competencia_id: competenciaId,
  });
  if (error) throw error;
  return (data as number) || 0;
}

export type ResolverDivergenciaHerdadaParams = {
  registro_id: string;
  resposta: 'corrigida' | 'pendente' | 'verificar_depois';
  justificativa?: string;
};

export async function resolverDivergenciaHerdada(params: ResolverDivergenciaHerdadaParams): Promise<void> {
  const { error } = await supabase.rpc('resolver_divergencia_herdada', {
    p_registro_id: params.registro_id,
    p_resposta: params.resposta,
    p_justificativa: params.justificativa || '',
  });
  if (error) throw error;
}
