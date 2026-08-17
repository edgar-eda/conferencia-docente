-- ============================================================
-- MIGRACAO: Heranca de Divergencias entre Competencias
-- Data: 2026-08-17 | Idempotente
-- ============================================================

-- 1. Adicionar colunas de heranca na tabela registros
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='registros' AND column_name='divergencia_herdada_de') THEN
    ALTER TABLE registros ADD COLUMN divergencia_herdada_de text NOT NULL DEFAULT '';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='registros' AND column_name='divergencia_herdada_competencia_id') THEN
    ALTER TABLE registros ADD COLUMN divergencia_herdada_competencia_id uuid;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='registros' AND column_name='divergencia_herdada_registro_id') THEN
    ALTER TABLE registros ADD COLUMN divergencia_herdada_registro_id uuid;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='registros' AND column_name='divergencia_herdada_tipo_match') THEN
    ALTER TABLE registros ADD COLUMN divergencia_herdada_tipo_match text NOT NULL DEFAULT '';
  END IF;
END $$;

-- 2. Comentarios para as novas colunas
COMMENT ON COLUMN registros.divergencia_herdada_de IS 'Competencia de origem da divergencia herdada (ex: 07/2026)';
COMMENT ON COLUMN registros.divergencia_herdada_competencia_id IS 'ID da competencia de origem da divergencia herdada';
COMMENT ON COLUMN registros.divergencia_herdada_registro_id IS 'ID do registro de origem com a divergencia aberta';
COMMENT ON COLUMN registros.divergencia_herdada_tipo_match IS 'Tipo de match: codigo (por codigo_professor) ou nome (por nome normalizado)';

-- 3. Indices para as novas colunas
CREATE INDEX IF NOT EXISTS idx_registros_herdada_registro
  ON registros(divergencia_herdada_registro_id)
  WHERE divergencia_herdada_registro_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_registros_herdada_competencia
  ON registros(divergencia_herdada_competencia_id)
  WHERE divergencia_herdada_competencia_id IS NOT NULL;

-- 4. Funcao: herdar divergencias abertas de competencias anteriores
CREATE OR REPLACE FUNCTION public.herdar_divergencias(
  p_competencia_id uuid
)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_count integer := 0;
  v_row record;
  v_prev record;
  v_match_by_code boolean;
  v_competencia_label text;
BEGIN
  -- Buscar competencia atual para label
  SELECT competencia_label INTO v_competencia_label
  FROM (
    SELECT FORMAT('%s/%s', LPAD(mes::text, 2, '0'), ano) AS competencia_label
    FROM competencias WHERE id = p_competencia_id
  ) sub;

  -- Buscar registros da competencia atual que NAO possuem divergencia herdada ja atribuida
  FOR v_row IN
    SELECT r.id, r.codigo_professor, r.professor, r.curso
    FROM registros r
    WHERE r.competencia_id = p_competencia_id
      AND r.divergencia_herdada_registro_id IS NULL
  LOOP
    -- Buscar divergencia aberta de competencia anterior (mais recente primeiro)
    -- Priorizar match por codigo_professor, depois por nome normalizado
    v_prev := NULL;
    v_match_by_code := false;

    -- Tentar match por codigo_professor
    IF v_row.codigo_professor IS NOT NULL AND v_row.codigo_professor != '' THEN
      SELECT r.id, r.competencia_id, r.divergencia_descricao, r.divergencia_tipo,
             c.mes, c.ano, c.versao
      INTO v_prev
      FROM registros r
      JOIN competencias c ON c.id = r.competencia_id
      WHERE r.codigo_professor = v_row.codigo_professor
        AND r.competencia_id != p_competencia_id
        AND r.divergencia_status = 'aberta'
        AND c.status != 'importada'
      ORDER BY c.ano DESC, c.mes DESC, c.versao DESC
      LIMIT 1;

      IF v_prev IS NOT NULL THEN
        v_match_by_code := true;
      END IF;
    END IF;

    -- Se nao encontrou por codigo, tentar por nome normalizado
    IF v_prev IS NULL THEN
      SELECT r.id, r.competencia_id, r.divergencia_descricao, r.divergencia_tipo,
             c.mes, c.ano, c.versao
      INTO v_prev
      FROM registros r
      JOIN competencias c ON c.id = r.competencia_id
      WHERE LOWER(TRIM(r.professor)) = LOWER(TRIM(v_row.professor))
        AND r.competencia_id != p_competencia_id
        AND r.divergencia_status = 'aberta'
        AND c.status != 'importada'
      ORDER BY c.ano DESC, c.mes DESC, c.versao DESC
      LIMIT 1;
    END IF;

    -- Se encontrou divergencia aberta, herdar
    IF v_prev IS NOT NULL THEN
      UPDATE registros SET
        divergencia_status = 'herdada',
        divergencia_tipo = v_prev.divergencia_tipo,
        divergencia_descricao = v_prev.divergencia_descricao,
        divergencia_herdada_de = FORMAT('%s/%s', LPAD(v_prev.mes::text, 2, '0'), v_prev.ano),
        divergencia_herdada_competencia_id = v_prev.competencia_id,
        divergencia_herdada_registro_id = v_prev.id,
        divergencia_herdada_tipo_match = CASE WHEN v_match_by_code THEN 'codigo' ELSE 'nome' END
      WHERE id = v_row.id;

      v_count := v_count + 1;
    END IF;
  END LOOP;

  RETURN v_count;
END $$;

-- 5. Funcao: resolver divergencia herdada (aceita o registro_id do registro COM divergencia herdada)
CREATE OR REPLACE FUNCTION public.resolver_divergencia_herdada(
  p_registro_id uuid,
  p_resposta text,
  p_justificativa text DEFAULT ''
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_user_id uuid;
  v_user_nome text;
  v_user_perfil text;
  v_comp_id uuid;
  v_registro record;
  v_nova_status text;
BEGIN
  v_user_id := auth.uid();
  SELECT nome, perfil INTO v_user_nome, v_user_perfil FROM perfis WHERE id = v_user_id;

  SELECT * INTO v_registro FROM registros WHERE id = p_registro_id;
  v_comp_id := v_registro.competencia_id;

  -- Validar que o registro possui divergencia herdada
  IF v_registro.divergencia_status != 'herdada' THEN
    RAISE EXCEPTION 'Este registro nao possui divergencia herdada para resolver.';
  END IF;

  -- Determinar nova situacao baseado na resposta
  -- 'corrigida': resolver a divergencia herdada (verde, fechar)
  -- 'pendente': manter como herdada (continua pendente)
  -- 'verificar_depois': manter como herdada (continua pendente)
  IF LOWER(p_resposta) = 'corrigida' THEN
    v_nova_status := 'resolvida';
  ELSE
    v_nova_status := 'herdada';
  END IF;

  -- Atualizar o registro atual
  UPDATE registros SET
    divergencia_status = v_nova_status,
    divergencia_resolvida_em = CASE WHEN v_nova_status = 'resolvida' THEN now() ELSE NULL END
  WHERE id = p_registro_id;

  -- Se marcada como corrigida, tambem resolver a divergencia original (se ainda estiver aberta)
  IF v_nova_status = 'resolvida' AND v_registro.divergencia_herdada_registro_id IS NOT NULL THEN
    UPDATE registros SET
      divergencia_status = 'resolvida',
      divergencia_resolvida_em = now()
    WHERE id = v_registro.divergencia_herdada_registro_id
      AND divergencia_status = 'aberta';
  END IF;

  -- Registrar observacao
  INSERT INTO observacoes_registro (registro_id, texto, usuario_id, usuario_nome, usuario_perfil, competencia_id, etapa, tipo)
  VALUES (
    p_registro_id,
    FORMAT('Divergencia herdada de %s - Resolucao: %s%s',
      COALESCE(v_registro.divergencia_herdada_de, 'competencia anterior'),
      p_resposta,
      CASE WHEN p_justificativa != '' THEN ' | Justificativa: ' || p_justificativa ELSE '' END
    ),
    v_user_id, v_user_nome, v_user_perfil, v_comp_id,
    'divergencia', 'justificativa'
  );
END $$;

-- 6. Revogar e conceder permissoes
REVOKE EXECUTE ON FUNCTION public.herdar_divergencias(uuid) FROM anon;
REVOKE EXECUTE ON FUNCTION public.resolver_divergencia_herdada(uuid,text,text) FROM anon;

GRANT EXECUTE ON FUNCTION public.herdar_divergencias(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolver_divergencia_herdada(uuid,text,text) TO authenticated;
