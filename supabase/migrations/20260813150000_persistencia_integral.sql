-- ============================================================
-- MIGRAÇÃO: Persistência Integral de Aprovações, Divergências,
-- Chamados e Observações
-- Data: 2026-08-13 | Idempotente
-- ============================================================

-- 1. Tabela de observações (centraliza todas as observações)
CREATE TABLE IF NOT EXISTS public.observacoes_registro (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registro_id uuid NOT NULL REFERENCES public.registros(id) ON DELETE CASCADE,
  texto text NOT NULL,
  usuario_id uuid,
  usuario_nome text NOT NULL DEFAULT '',
  usuario_perfil text NOT NULL DEFAULT '',
  competencia_id uuid,
  etapa text NOT NULL DEFAULT 'conferencia'
    CHECK (etapa IN ('conferencia','aprovacao','divergencia','revisao','reabertura','edicao','complemento','consulta')),
  tipo text NOT NULL DEFAULT 'observacao'
    CHECK (tipo IN ('observacao','complemento','divergencia','chamado','justificativa')),
  registro_ref_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Índices para observações
CREATE INDEX IF NOT EXISTS idx_obs_registro ON public.observacoes_registro(registro_id);
CREATE INDEX IF NOT EXISTS idx_obs_competencia ON public.observacoes_registro(competencia_id);
CREATE INDEX IF NOT EXISTS idx_obs_created ON public.observacoes_registro(created_at DESC);

-- 3. Expandir constraint de divergencia_status para incluir 'herdada'
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'registros_divergencia_status_check') THEN
    ALTER TABLE registros DROP CONSTRAINT registros_divergencia_status_check;
  END IF;
END $$;
ALTER TABLE registros
  ADD CONSTRAINT registros_divergencia_status_check
  CHECK (divergencia_status IN ('sem_divergencia','aberta','herdada','resolvida'));

-- 4. Adicionar colunas de detalhe da divergência na tabela registros
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='registros' AND column_name='divergencia_tipo') THEN
    ALTER TABLE registros ADD COLUMN divergencia_tipo text NOT NULL DEFAULT '';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='registros' AND column_name='divergencia_descricao') THEN
    ALTER TABLE registros ADD COLUMN divergencia_descricao text NOT NULL DEFAULT '';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='registros' AND column_name='divergencia_resolvida_em') THEN
    ALTER TABLE registros ADD COLUMN divergencia_resolvida_em timestamptz;
  END IF;
END $$;

-- 5. Comentários nas colunas
COMMENT ON TABLE public.observacoes_registro IS 'Todas as observações, complementos e justificativas dos registros';
COMMENT ON COLUMN public.observacoes_registro.etapa IS 'Etapa do fluxo quando a observação foi registrada';
COMMENT ON COLUMN public.observacoes_registro.tipo IS 'Tipo: observacao, complemento, divergencia, chamado, justificativa';
COMMENT ON COLUMN registros.divergencia_tipo IS 'Tipo/motivo da divergência (ex: valor incorreto, data incompatível)';
COMMENT ON COLUMN registros.divergencia_descricao IS 'Descrição detalhada da divergência encontrada';
COMMENT ON COLUMN registros.divergencia_resolvida_em IS 'Data/hora em que a divergência foi marcada como resolvida';

-- 6. RLS para observacoes_registro
ALTER TABLE public.observacoes_registro ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "obs leem" ON public.observacoes_registro;
CREATE POLICY "obs leem" ON public.observacoes_registro
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "obs admin insere" ON public.observacoes_registro;
CREATE POLICY "obs admin insere" ON public.observacoes_registro
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT perfil FROM public.perfis WHERE id = auth.uid()) IN ('admin','super_admin')
  );

DROP POLICY IF EXISTS "obs diretor insere" ON public.observacoes_registro;
CREATE POLICY "obs diretor insere" ON public.observacoes_registro
  FOR INSERT TO authenticated
  WITH CHECK (
    (SELECT perfil FROM public.perfis WHERE id = auth.uid()) IN ('admin','super_admin','diretor')
  );

-- 7. RLS para registros: restringir UPDATE ao admin/super_admin
DROP POLICY IF EXISTS "usuarios atualizam registros" ON public.registros;
CREATE POLICY "usuarios atualizam registros" ON public.registros
  FOR UPDATE TO authenticated
  USING (
    (SELECT perfil FROM public.perfis WHERE id = auth.uid()) IN ('admin','super_admin')
  );

-- 8. Função segura para aprovar registro com divergência e chamado
CREATE OR REPLACE FUNCTION public.aprovar_registro(
  p_registro_id uuid,
  p_observacao text DEFAULT '',
  p_chamado_aberto boolean DEFAULT false,
  p_chamado_numero text DEFAULT '',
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
  -- Obter dados do usuário
  v_user_id := auth.uid();
  SELECT nome, perfil INTO v_user_nome, v_user_perfil
  FROM perfis WHERE id = v_user_id;

  -- Obter competencia_id do registro
  SELECT competencia_id INTO v_comp_id FROM registros WHERE id = p_registro_id;

  -- Determinar se há divergência
  v_has_divergencia := (p_divergencia_tipo != '' OR p_divergencia_descricao != '' OR p_divergencia_observacao != '');

  -- Atualizar registro
  UPDATE registros SET
    status_adm = 'aprovado',
    divergencia_status = CASE WHEN v_has_divergencia THEN 'aberta' ELSE 'sem_divergencia' END,
    divergencia_tipo = p_divergencia_tipo,
    divergencia_descricao = p_divergencia_descricao,
    chamado_aberto = p_chamado_aberto,
    chamado_numero = CASE WHEN p_chamado_aberto THEN p_chamado_numero ELSE '' END,
    observacao_adm = COALESCE(NULLIF(p_observacao, ''), observacao_adm)
  WHERE id = p_registro_id;

  -- Registrar observação da aprovação
  INSERT INTO observacoes_registro (registro_id, texto, usuario_id, usuario_nome, usuario_perfil, competencia_id, etapa, tipo)
  VALUES (
    p_registro_id,
    CASE WHEN v_has_divergencia
      THEN FORMAT('Aprovado com divergência (%s): %s', p_divergencia_tipo, p_divergencia_descricao)
      ELSE 'Registro aprovado'
    END,
    v_user_id, v_user_nome, v_user_perfil, v_comp_id,
    'aprovacao', 'aprovacao'
  );

  -- Se há divergência, registrar observação separada
  IF v_has_divergencia THEN
    INSERT INTO observacoes_registro (registro_id, texto, usuario_id, usuario_nome, usuario_perfil, competencia_id, etapa, tipo)
    VALUES (
      p_registro_id,
      FORMAT('Divergência registrada - Tipo: %s | Descrição: %s%s',
        p_divergencia_tipo,
        p_divergencia_descricao,
        CASE WHEN p_divergencia_observacao != '' THEN ' | Obs: ' || p_divergencia_observacao ELSE '' END
      ),
      v_user_id, v_user_nome, v_user_perfil, v_comp_id,
      'divergencia', 'divergencia'
    );
  END IF;

  -- Se há chamado, registrar
  IF p_chamado_aberto THEN
    INSERT INTO observacoes_registro (registro_id, texto, usuario_id, usuario_nome, usuario_perfil, competencia_id, etapa, tipo)
    VALUES (
      p_registro_id,
      FORMAT('Chamado aberto%s', CASE WHEN p_chamado_numero != '' THEN ': ' || p_chamado_numero ELSE ' - número não informado' END),
      v_user_id, v_user_nome, v_user_perfil, v_comp_id,
      'aprovacao', 'chamado'
    );
  END IF;

  -- Atualizar competencia status
  UPDATE competencias SET status = 'conferencia_adm'
  WHERE id = v_comp_id AND status = 'importada';
END $$;

-- 9. Função para resolver divergência
CREATE OR REPLACE FUNCTION public.resolver_divergencia(
  p_registro_id uuid,
  p_justificativa text DEFAULT ''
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
    divergencia_status = 'resolvida',
    divergencia_resolvida_em = now()
  WHERE id = p_registro_id AND divergencia_status = 'aberta';

  INSERT INTO observacoes_registro (registro_id, texto, usuario_id, usuario_nome, usuario_perfil, competencia_id, etapa, tipo)
  VALUES (
    p_registro_id,
    FORMAT('Divergência resolvida%s', CASE WHEN p_justificativa != '' THEN ': ' || p_justificativa ELSE '' END),
    v_user_id, v_user_nome, v_user_perfil, v_comp_id,
    'revisao', 'justificativa'
  );
END $$;

-- 10. Função para reabrir registro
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
    chamado_aberto = false,
    chamado_numero = ''
  WHERE id = p_registro_id;

  INSERT INTO observacoes_registro (registro_id, texto, usuario_id, usuario_nome, usuario_perfil, competencia_id, etapa, tipo)
  VALUES (
    p_registro_id,
    FORMAT('Registro reaberto: %s', p_justificativa),
    v_user_id, v_user_nome, v_user_perfil, v_comp_id,
    'reabertura', 'justificativa'
  );
END $$;

-- 11. Função para adicionar observação
CREATE OR REPLACE FUNCTION public.adicionar_observacao(
  p_registro_id uuid,
  p_texto text,
  p_tipo text DEFAULT 'observacao',
  p_etapa text DEFAULT 'conferencia'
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

  INSERT INTO observacoes_registro (registro_id, texto, usuario_id, usuario_nome, usuario_perfil, competencia_id, etapa, tipo)
  VALUES (p_registro_id, p_texto, v_user_id, v_user_nome, v_user_perfil, v_comp_id, p_etapa, p_tipo);
END $$;

-- 12. Revoke de funções para anon
REVOKE EXECUTE ON FUNCTION public.aprovar_registro(uuid,text,boolean,text,text,text,text) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.resolver_divergencia(uuid,text) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.reabrir_registro(uuid,text) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.adicionar_observacao(uuid,text,text,text) FROM anon, authenticated;

-- Grant para authenticated
GRANT EXECUTE ON FUNCTION public.aprovar_registro(uuid,text,boolean,text,text,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolver_divergencia(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reabrir_registro(uuid,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.adicionar_observacao(uuid,text,text,text) TO authenticated;
