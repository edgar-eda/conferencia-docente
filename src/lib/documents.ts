import { supabase } from './supabase';
import { computeFileHash } from './fileHash';
import { auditInsert } from './audit';
import type { Competencia } from '../types';

const BUCKET = 'documentos-competencias';

export type TipoArquivo = 'original' | 'conferido' | 'auditoria';

export type DocumentoMeta = {
  id: string;
  competencia_id: string;
  tipo_arquivo: TipoArquivo;
  nome_original: string;
  nome_armazenado: string;
  caminho_storage: string;
  versao: number;
  tamanho_bytes: number | null;
  mime_type: string | null;
  hash_arquivo: string | null;
  criado_por: string | null;
  created_at: string;
  ativo: boolean;
};

export function buildPath(comp: Competencia, tipo: TipoArquivo, filename: string): string {
  const mm = String(comp.mes).padStart(2, '0');
  return `${comp.ano}/${mm}/${comp.id}/${tipo}/${filename}`;
}

export function buildApprovedPath(comp: Competencia, versao: number, filename: string): string {
  const mm = String(comp.mes).padStart(2, '0');
  return `${comp.ano}/${mm}/${comp.id}/final/v${versao}/${filename}`;
}

export function formatApprovedFilename(comp: Competencia, versao: number): string {
  const mm = String(comp.mes).padStart(2, '0');
  return `Relatorio_Docente_Aprovado_${mm}-${comp.ano}_v${versao}.pdf`;
}

export async function getNextDocumentVersion(compId: string, tipo: TipoArquivo = 'conferido'): Promise<number> {
  const { data, error } = await supabase
    .from('documentos_competencia')
    .select('versao')
    .eq('competencia_id', compId)
    .eq('tipo_arquivo', tipo)
    .order('versao', { ascending: false })
    .limit(1);

  if (error || !data || data.length === 0) return 1;
  const maxVersion = data[0]?.versao;
  return typeof maxVersion === 'number' && maxVersion >= 1 ? maxVersion + 1 : 1;
}

export async function uploadDocument(opts: {
  comp: Competencia;
  tipo: TipoArquivo;
  file: File;
  filename: string;
}): Promise<{ doc: DocumentoMeta; path: string }> {
  const { comp, tipo, file, filename } = opts;
  const path = buildPath(comp, tipo, filename);
  const hash = await computeFileHash(file);

  const { data: existing } = await supabase
    .from('documentos_competencia')
    .select('id')
    .eq('competencia_id', comp.id)
    .eq('tipo_arquivo', tipo)
    .eq('hash_arquivo', hash)
    .eq('ativo', true)
    .maybeSingle();

  if (existing) {
    throw new Error('Este arquivo já foi registrado para esta competência.');
  }

  const { error: uploadErr } = await supabase.storage.from(BUCKET).upload(path, file, { upsert: false });
  if (uploadErr) throw uploadErr;

  const { data: { user } } = await supabase.auth.getUser();

  const nextVersion = await getNextDocumentVersion(comp.id, tipo);

  const insertData = {
    competencia_id: comp.id,
    tipo_arquivo: tipo,
    nome_original: filename,
    nome_armazenado: filename,
    caminho_storage: path,
    versao: nextVersion,
    tamanho_bytes: file.size,
    mime_type: 'application/pdf',
    hash_arquivo: hash,
    criado_por: user?.id || null,
    ativo: true,
  };

  const { data: doc, error: docErr } = await supabase
    .from('documentos_competencia')
    .insert(insertData)
    .select()
    .single();

  if (docErr) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw docErr;
  }

  await auditInsert({
    tabela: 'documentos_competencia',
    registro_id: doc.id,
    acao: 'documento_registrado',
    dados_novos: { competencia_id: comp.id, tipo, filename, path, versao: nextVersion, hash }
  });

  return { doc: doc as DocumentoMeta, path };
}

export async function uploadApprovedDocument(opts: {
  comp: Competencia;
  file: File;
  filename: string;
  versao: number;
}): Promise<{ doc: DocumentoMeta; path: string }> {
  const { comp, file, filename, versao } = opts;
  const path = buildApprovedPath(comp, versao, filename);
  const hash = await computeFileHash(file);

  const { error: uploadErr } = await supabase.storage.from(BUCKET).upload(path, file, { upsert: false });
  if (uploadErr) {
    if (uploadErr.message?.includes('already exists') || (uploadErr as any).statusCode === '409') {
      throw new Error(`O arquivo da versão v${versao} já existe no armazenamento.`);
    }
    throw uploadErr;
  }

  const { data: { user } } = await supabase.auth.getUser();

  const insertData = {
    competencia_id: comp.id,
    tipo_arquivo: 'conferido' as TipoArquivo,
    nome_original: filename,
    nome_armazenado: filename,
    caminho_storage: path,
    versao: versao,
    tamanho_bytes: file.size,
    mime_type: 'application/pdf',
    hash_arquivo: hash,
    criado_por: user?.id || null,
    ativo: true,
  };

  const { data: doc, error: docErr } = await supabase
    .from('documentos_competencia')
    .insert(insertData)
    .select()
    .single();

  if (docErr) {
    // Clean up uploaded file if DB insert fails
    await supabase.storage.from(BUCKET).remove([path]);
    throw docErr;
  }

  await auditInsert({
    tabela: 'documentos_competencia',
    registro_id: doc.id,
    acao: 'documento_registrado',
    dados_novos: { competencia_id: comp.id, tipo: 'conferido', filename, path, versao, hash }
  });

  return { doc: doc as DocumentoMeta, path };
}

export async function uploadOriginal(comp: Competencia, file: File, filename: string) {
  return uploadDocument({ comp, tipo: 'original', file, filename });
}

export async function uploadConferido(comp: Competencia, file: File, filename: string) {
  return uploadDocument({ comp, tipo: 'conferido', file, filename });
}

export async function uploadAuditoria(comp: Competencia, file: File, filename: string) {
  return uploadDocument({ comp, tipo: 'auditoria', file, filename });
}

export async function getSignedUrl(path: string, expiresIn: number = 120): Promise<string | null> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, expiresIn);
  if (error) return null;
  return data?.signedUrl || null;
}

export async function getDocumentUrl(doc: DocumentoMeta): Promise<string | null> {
  return getSignedUrl(doc.caminho_storage);
}

export async function listDocumentsByCompetencia(compId: string): Promise<DocumentoMeta[]> {
  const { data, error } = await supabase
    .from('documentos_competencia')
    .select('*')
    .eq('competencia_id', compId)
    .eq('ativo', true)
    .order('tipo_arquivo')
    .order('versao', { ascending: false });

  if (error) return [];
  return (data || []) as DocumentoMeta[];
}

export async function getLatestDocument(compId: string, tipo: TipoArquivo): Promise<DocumentoMeta | null> {
  const { data } = await supabase
    .from('documentos_competencia')
    .select('*')
    .eq('competencia_id', compId)
    .eq('tipo_arquivo', tipo)
    .eq('ativo', true)
    .order('versao', { ascending: false })
    .limit(1)
    .maybeSingle();

  return (data as DocumentoMeta) || null;
}

export async function getVersionHistory(compId: string, tipo: TipoArquivo): Promise<DocumentoMeta[]> {
  const { data } = await supabase
    .from('documentos_competencia')
    .select('*')
    .eq('competencia_id', compId)
    .eq('tipo_arquivo', tipo)
    .eq('ativo', true)
    .order('versao', { ascending: false });

  return (data || []) as DocumentoMeta[];
}

export async function downloadDocument(doc: DocumentoMeta): Promise<void> {
  const url = await getDocumentUrl(doc);
  if (!url) return;
  const a = document.createElement('a');
  a.href = url;
  a.download = doc.nome_original;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function downloadLatestByType(comp: Competencia, tipo: TipoArquivo): Promise<boolean> {
  const doc = await getLatestDocument(comp.id, tipo);
  if (!doc) return false;
  await downloadDocument(doc);
  return true;
}

export async function downloadAllVersions(compId: string, tipo: TipoArquivo): Promise<void> {
  const docs = await getVersionHistory(compId, tipo);
  for (const doc of docs) {
    await downloadDocument(doc);
    await new Promise((r) => setTimeout(r, 300));
  }
}

export async function softDeleteDocument(docId: string): Promise<void> {
  const { error } = await supabase
    .from('documentos_competencia')
    .update({ ativo: false })
    .eq('id', docId);

  if (error) throw error;

  await auditInsert({
    tabela: 'documentos_competencia',
    registro_id: docId,
    acao: 'documento_desativado'
  });
}
