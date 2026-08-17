-- ============================================================
-- MIGRACAO: Substituir Chamado por Ajuste no RM
-- Data: 2026-08-17 | Idempotente
-- ============================================================

-- 1. Adicionar coluna ajuste_rm (boolean, default false)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='registros' AND column_name='ajuste_rm') THEN
    ALTER TABLE registros ADD COLUMN ajuste_rm boolean NOT NULL DEFAULT false;
  END IF;
END $$;

-- 2. Remover colunas chamado_aberto e chamado_numero (se existirem)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='registros' AND column_name='chamado_aberto') THEN
    ALTER TABLE registros DROP COLUMN chamado_aberto;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='registros' AND column_name='chamado_numero') THEN
    ALTER TABLE registros DROP COLUMN chamado_numero;
  END IF;
END $$;

-- 3. Remover indice de chamado_aberto
DROP INDEX IF EXISTS idx_registros_chamado_aberto;

-- 4. Recriar funcao aprovar_registro com ajuste_rm em vez de chamado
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
  SELECT nome, perfil INTO v_user_nome, v_user_perfil
  FROM perfis WHERE id = v_user_id;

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

  -- Observacao de aprovacao
  INSERT INTO observacoes_registro (registro_id, texto, usuario_id, usuario_nome, usuario_perfil, competencia_id, etapa, tipo)
  VALUES (
    p_registro_id,
    CASE WHEN v_has_divergencia
      THEN FORMAT('Aprovado com divergencia (%s): %s', p_divergencia_tipo, p_divergencia_descricao)
      ELSE 'Registro aprovado'
    END,
    v_user_id, v_user_nome, v_user_perfil, v_comp_id,
    'aprovacao', 'observacao'
  );

  -- Observacao de divergencia (se houver)
  IF v_has_divergencia THEN
    INSERT INTO observacoes_registro (registro_id, texto, usuario_id, usuario_nome, usuario_perfil, competencia_id, etapa, tipo)
    VALUES (
      p_registro_id,
      FORMAT('Divergencia registrada - Tipo: %s | Descricao: %s%s',
        p_divergencia_tipo,
        p_divergencia_descricao,
        CASE WHEN p_divergencia_observacao != '' THEN ' | Obs: ' || p_divergencia_observacao ELSE '' END
      ),
      v_user_id, v_user_nome, v_user_perfil, v_comp_id,
      'divergencia', 'divergencia'
    );
  END IF;

  -- Registro de ajuste_rm (se marcado)
  IF p_ajuste_rm THEN
    INSERT INTO observacoes_registro (registro_id, texto, usuario_id, usuario_nome, usuario_perfil, competencia_id, etapa, tipo)
    VALUES (
      p_registro_id,
      'Ajuste no RM indicado',
      v_user_id, v_user_nome, v_user_perfil, v_comp_id,
      'aprovacao', 'observacao'
    );
  END IF;

  -- Atualizar competencia status
  UPDATE competencias SET status = 'conferencia_adm'
  WHERE id = v_comp_id AND status = 'importada';
END $$;

-- 5. Recriar funcao reabrir_registro (limpa ajuste_rm)
CREATE OR REPLACE FUNCTION public.reabrir_registro(
  p_registro_id uuid,
  p_justificativa text
)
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
  VALUES (
    p_registro_id,
    FORMAT('Registro reaberto: %s', p_justificativa),
    v_user_id, v_user_nome, v_user_perfil, v_comp_id,
    'reabertura', 'justificativa'
  );
END $$;

-- 6. Revogar e conceder permissoes (nova assinatura)
REVOKE EXECUTE ON FUNCTION public.aprovar_registro(uuid,text,boolean,text,text,text) FROM anon;
REVOKE EXECUTE ON FUNCTION public.reabrir_registro(uuid,text) FROM anon;

GRANT EXECUTE ON FUNCTION public.aprovar_registro(uuid,text,boolean,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reabrir_registro(uuid,text) TO authenticated;

-- 7. Comentarios atualizados
COMMENT ON COLUMN registros.ajuste_rm IS 'Indica se o registro precisa de ajuste no RM (boolean)';
