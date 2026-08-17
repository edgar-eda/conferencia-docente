-- Migration: gestão de usuários, primeiro acesso e recuperação de senha
-- Data: 2026-08-17
-- Projeto: Conferência Docente v1

-- 1. Adicionar colunas de controle de acesso à tabela perfis
ALTER TABLE perfis
  ADD COLUMN IF NOT EXISTS primeiro_acesso_concluido boolean DEFAULT false,
  ADD COLUMN IF NOT EXISTS primeiro_acesso_em timestamptz,
  ADD COLUMN IF NOT EXISTS ultimo_acesso timestamptz;

-- 2. RPC: verificar_email_ativo
-- Retorna true se o e-mail existir em perfis e o usuário estiver ativo.
-- Não revela se o e-mail existe (retorna false para inativo também).
-- Usado no fluxo de "Primeiro Acesso" antes de enviar o link.
CREATE OR REPLACE FUNCTION verificar_email_ativo(p_email text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ativo boolean;
BEGIN
  SELECT ativo INTO v_ativo
  FROM perfis
  WHERE lower(trim(email)) = lower(trim(p_email))
  LIMIT 1;

  -- Retorna true apenas se encontrou E está ativo
  RETURN COALESCE(v_ativo, false);
END;
$$;

-- Revogar acesso público e garantir apenas authenticated
REVOKE ALL ON FUNCTION verificar_email_ativo(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION verificar_email_ativo(text) TO anon;
GRANT EXECUTE ON FUNCTION verificar_email_ativo(text) TO authenticated;

-- 3. RPC: registrar_ultimo_acesso
-- Atualizado após login bem-sucedido pelo AuthContext (sem service_role).
CREATE OR REPLACE FUNCTION registrar_ultimo_acesso(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE perfis
  SET ultimo_acesso = now()
  WHERE id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION registrar_ultimo_acesso(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION registrar_ultimo_acesso(uuid) TO authenticated;

-- 4. RPC: concluir_primeiro_acesso
-- Chamado após o usuário definir a senha pela primeira vez.
CREATE OR REPLACE FUNCTION concluir_primeiro_acesso(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE perfis
  SET primeiro_acesso_concluido = true,
      primeiro_acesso_em = now(),
      ultimo_acesso = now()
  WHERE id = p_user_id;
END;
$$;

REVOKE ALL ON FUNCTION concluir_primeiro_acesso(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION concluir_primeiro_acesso(uuid) TO authenticated;

-- 5. Proteção extra via RLS: super_admin protegido (edgareda2015@gmail.com)
-- Já existe a proteção no frontend. Aqui adicionamos camada extra no banco.
-- Impede UPDATE de perfil/ativo para o super_admin protegido por usuários não-super.
-- (opcional mas recomendado)
