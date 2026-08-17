-- ============================================================
-- FIX COMPLETO 2026-08-17
-- 1. Aplicar migracao chamado -> ajuste_rm
-- 2. Corrigir registro corrompido Virginia/Walfrido
-- 3. Deletar PDF incorreto
-- ============================================================

-- PARTE 1: Aplicar migracao ajuste_rm
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='registros' AND column_name='ajuste_rm') THEN
    ALTER TABLE registros ADD COLUMN ajuste_rm boolean NOT NULL DEFAULT false;
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='registros' AND column_name='chamado_aberto') THEN
    ALTER TABLE registros DROP COLUMN chamado_aberto;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='registros' AND column_name='chamado_numero') THEN
    ALTER TABLE registros DROP COLUMN chamado_numero;
  END IF;
END $$;

DROP INDEX IF EXISTS idx_registros_chamado_aberto;

-- Recriar funcoes com ajuste_rm
CREATE OR REPLACE FUNCTION public.aprovar_registro(
  p_registro_id uuid,
  p_observacao text DEFAULT '',
  p_ajuste_rm boolean DEFAULT false,
  p_divergencia_tipo text DEFAULT '',
  p_divergencia_descricao text DEFAULT '',
  p_divergencia_observacao text DEFAULT ''
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user_id uuid;
  v_user_nome text;
  v_user_perfil text;
  v_comp_id uuid;
  v_has_divergencia boolean;
BEGIN
  v_user_id := auth.uid();
  SELECT nome, perfil INTO v_user_nome, v_user_perfil FROM perfis WHERE id = v_user_id;
  SELECT competencia_id INTO v_comp_id FROM registros WHERE id = p_registro_id;
  v_has_divergencia := (p_divergencia_tipo != '' OR p_divergencia_descricao != '' OR p_divergencia_observacao != '');

  UPDATE registros SET
    status_adm = 'aprovado',
    divergencia_status = CASE WHEN v_has_divergencia THEN 'aberta' ELSE 'sem_divergencia' END,
    divergencia_tipo = p_divergencia_tipo,
    divergencia_descricao = p_divergencia_descricao,
    ajuste_rm = p_ajuste_rm,
    observacao_adm = COALESCE(NULLIF(p_observacao, ''), observacao_adm)
  WHERE id = p_registro_id;

  INSERT INTO observacoes_registro (registro_id, texto, usuario_id, usuario_nome, usuario_perfil, competencia_id, etapa, tipo)
  VALUES (p_registro_id,
    CASE WHEN v_has_divergencia THEN FORMAT('Aprovado com divergencia (%s): %s', p_divergencia_tipo, p_divergencia_descricao) ELSE 'Registro aprovado' END,
    v_user_id, v_user_nome, v_user_perfil, v_comp_id, 'aprovacao', 'observacao');

  IF v_has_divergencia THEN
    INSERT INTO observacoes_registro (registro_id, texto, usuario_id, usuario_nome, usuario_perfil, competencia_id, etapa, tipo)
    VALUES (p_registro_id,
      FORMAT('Divergencia registrada - Tipo: %s | Descricao: %s%s', p_divergencia_tipo, p_divergencia_descricao,
        CASE WHEN p_divergencia_observacao != '' THEN ' | Obs: ' || p_divergencia_observacao ELSE '' END),
      v_user_id, v_user_nome, v_user_perfil, v_comp_id, 'divergencia', 'divergencia');
  END IF;

  IF p_ajuste_rm THEN
    INSERT INTO observacoes_registro (registro_id, texto, usuario_id, usuario_nome, usuario_perfil, competencia_id, etapa, tipo)
    VALUES (p_registro_id, 'Ajuste no RM indicado',
      v_user_id, v_user_nome, v_user_perfil, v_comp_id, 'aprovacao', 'observacao');
  END IF;

  UPDATE competencias SET status = 'conferencia_adm' WHERE id = v_comp_id AND status = 'importada';
END $$;

CREATE OR REPLACE FUNCTION public.reabrir_registro(p_registro_id uuid, p_justificativa text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user_id uuid;
  v_user_nome text;
  v_user_perfil text;
  v_comp_id uuid;
BEGIN
  v_user_id := auth.uid();
  SELECT nome, perfil INTO v_user_nome, v_user_perfil FROM perfis WHERE id = v_user_id;
  SELECT competencia_id INTO v_comp_id FROM registros WHERE id = p_registro_id;

  UPDATE registros SET
    status_adm = 'pendente',
    divergencia_status = 'sem_divergencia',
    divergencia_tipo = '',
    divergencia_descricao = '',
    divergencia_resolvida_em = NULL,
    ajuste_rm = false
  WHERE id = p_registro_id;

  INSERT INTO observacoes_registro (registro_id, texto, usuario_id, usuario_nome, usuario_perfil, competencia_id, etapa, tipo)
  VALUES (p_registro_id, FORMAT('Registro reaberto: %s', p_justificativa),
    v_user_id, v_user_nome, v_user_perfil, v_comp_id, 'reabertura', 'justificativa');
END $$;

REVOKE EXECUTE ON FUNCTION public.aprovar_registro(uuid,text,boolean,text,text,text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.reabrir_registro(uuid,text) FROM anon;
GRANT EXECUTE ON FUNCTION public.aprovar_registro(uuid,text,boolean,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reabrir_registro(uuid,text) TO authenticated;

COMMENT ON COLUMN registros.ajuste_rm IS 'Indica se o registro precisa de ajuste no RM (boolean)';


-- PARTE 2: Corrigir registro corrompido Virginia/Walfrido
-- ============================================================
-- O registro 45ff4f7a-75c0-4a81-a475-bc5e7ec2371e esta corrompido:
-- Contem VIRGINIA + WALFRIDO concatenados + multiplas disciplinas
-- Walfrido real: FL190819 (nao FIL, e sim FL!)
-- Virginia ja tem 2 registros corretos (BBV0120104NNA, BBV0120104NNB)

-- 2a. Corrigir o registro corrompido para ser apenas VIRGINIA + BBV0120108NNA
UPDATE registros SET
  professor = 'VIRGINIA LUCIA COSTA NEVES',
  disciplina = 'ORIENTAÇÃO PROFISSIONAL'
WHERE id = '45ff4f7a-75c0-4a81-a475-bc5e7ec2371e';

-- 2b. Inserir os 4 registros corretos do WALFRIDO (FL190819)
-- Dados extraidos do PDF original, pagina 34
INSERT INTO registros (
  competencia_id, curso, codigo_professor, professor, funcao,
  turma, disciplina, carga_horaria, salario_hora, comp_sal,
  data_inicio, data_fim, data_demissao,
  status_adm, observacao_adm, status_diretor, observacao_diretor,
  situacao_final, comparacao_tipo, divergencia_status,
  divergencia_tipo, divergencia_descricao, ajuste_rm
) VALUES
-- FL190819 - BBV0120110NMA - TÓPICOS INTEGRADORES I (PSICOLOGIA)
('ae6493fd-fcef-44ae-9a62-9ca73ffebeae', 'PSICOLOGIA', 'FL190819',
 'WALFRIDO NUNES DE MENEZES', 'PROFESSOR (A) DOUTOR I',
 'BBV0120110NMA', 'TÓPICOS INTEGRADORES I (PSICOLOGIA)',
 10.50, 37.48, 393.54,
 '2026-08-11'::date, '2026-12-30'::date, NULL,
 'aprovado', '', 'pendente', '', 'pendente',
 'primeira_competencia', 'sem_divergencia',
 '', '', false),

-- FL190819 - BBV0120106NNA - TÉCNICAS PSICANALÍTICAS
('ae6493fd-fcef-44ae-9a62-9ca73ffebeae', 'PSICOLOGIA', 'FL190819',
 'WALFRIDO NUNES DE MENEZES', 'PROFESSOR (A) DOUTOR I',
 'BBV0120106NNA', 'TÉCNICAS PSICANALÍTICAS',
 15.75, 37.48, 590.31,
 '2026-08-13'::date, '2027-01-31'::date, NULL,
 'aprovado', '', 'pendente', '', 'pendente',
 'primeira_competencia', 'sem_divergencia',
 '', '', false),

-- FL190819 - BBV0120106NMA - TÉCNICAS PSICANALÍTICAS
('ae6493fd-fcef-44ae-9a62-9ca73ffebeae', 'PSICOLOGIA', 'FL190819',
 'WALFRIDO NUNES DE MENEZES', 'PROFESSOR (A) DOUTOR I',
 'BBV0120106NMA', 'TÉCNICAS PSICANALÍTICAS',
 15.75, 37.48, 590.31,
 '2026-08-11'::date, '2027-01-31'::date, NULL,
 'aprovado', '', 'pendente', '', 'pendente',
 'primeira_competencia', 'sem_divergencia',
 '', '', false),

-- FL190819 - BBV0120208NNB - TÉCNICAS DE INTERVENÇÃO PSICOSSOCIAL
('ae6493fd-fcef-44ae-9a62-9ca73ffebeae', 'PSICOLOGIA', 'FL190819',
 'WALFRIDO NUNES DE MENEZES', 'PROFESSOR (A) DOUTOR I',
 'BBV0120208NNB', 'TÉCNICAS DE INTERVENÇÃO PSICOSSOCIAL',
 15.75, 37.48, 590.31,
 '2026-08-13'::date, '2027-01-31'::date, NULL,
 'aprovado', '', 'pendente', '', 'pendente',
 'primeira_competencia', 'sem_divergencia',
 '', '', false);


-- PARTE 3: Deletar PDF incorreto (conferido)
-- ============================================================
-- Remover metadata do documento incorreto
UPDATE documentos_competencia SET ativo = false
WHERE id = '949c2008-d2d7-47bd-a9c2-a952f099f586'
  AND competencia_id = 'ae6493fd-fcef-44ae-9a62-9ca73ffebeae'
  AND tipo_arquivo = 'conferido';

-- Limpar caminho do PDF final na competencia
UPDATE competencias SET arquivo_final_path = NULL
WHERE id = 'ae6493fd-fcef-44ae-9a62-9ca73ffebeae';

-- IMPORTANTE: Apos executar este SQL, voce tambem precisa:
-- 1. Deletar o arquivo do Supabase Storage manualmente:
--    Bucket: documentos-competencia
--    Path: 2026/08/ae6493fd-fcef-44ae-9a62-9ca73ffebeae/conferido/Relatorio_Docente_Aprovado_08-2026_v1.pdf
-- 2. Reimportar o PDF original para gerar os registros corretos
--    OU simplesmente aceitar os 355 registros existentes (356 apos correcao = +4 Walfrido - 0 removidos)

-- PARTE 4: Verificacao
-- ============================================================
-- Verificar total apos correcao
SELECT COUNT(*) as total_registros FROM registros WHERE competencia_id = 'ae6493fd-fcef-44ae-9a62-9ca73ffebeae';

-- Verificar registros do Walfrido
SELECT codigo_professor, professor, turma, disciplina FROM registros
WHERE competencia_id = 'ae6493fd-fcef-44ae-9a62-9ca73ffebeae' AND codigo_professor = 'FL190819'
ORDER BY turma;

-- Verificar registros da Virginia
SELECT codigo_professor, professor, turma, disciplina FROM registros
WHERE competencia_id = 'ae6493fd-fcef-44ae-9a62-9ca73ffebeae' AND codigo_professor = 'FIL191457'
ORDER BY turma;

-- Verificar coluna ajuste_rm existe
SELECT column_name FROM information_schema.columns
WHERE table_name = 'registros' AND column_name IN ('ajuste_rm', 'chamado_aberto', 'chamado_numero');
