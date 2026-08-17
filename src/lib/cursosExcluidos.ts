import type { ParsedRow } from './pdfParser';

// Medicina possui folha e processo separados. Não remover esta regra sem autorização.
export const CURSOS_EXCLUIDOS_DA_IMPORTACAO: readonly string[] = ['MEDICINA'];

export function normalizarCurso(curso: string): string {
  return curso
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
}

export function isCursoExcluido(curso: string): boolean {
  const normalizado = normalizarCurso(curso);
  return CURSOS_EXCLUIDOS_DA_IMPORTACAO.some((c) => c === normalizado);
}

export const MOTIVO_CURSO_EXCLUIDO = 'Curso Medicina processado separadamente';

export type SeparacaoImportacao = {
  aceitos: ParsedRow[];
  desconsiderados: ParsedRow[];
};

export function separarCursosExcluidos(rows: ParsedRow[]): SeparacaoImportacao {
  const aceitos: ParsedRow[] = [];
  const desconsiderados: ParsedRow[] = [];
  for (const r of rows) {
    if (isCursoExcluido(r.curso)) {
      desconsiderados.push(r);
    } else {
      aceitos.push(r);
    }
  }
  return { aceitos, desconsiderados };
}
