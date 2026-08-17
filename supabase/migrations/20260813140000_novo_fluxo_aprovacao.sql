-- Migração: Novo Fluxo de Aprovação Simplificada
-- Data: 2026-08-13
-- Descrição: Remove etapa do Diretor, adiciona campos de divergência e chamado

-- 1. Atualizar dados existentes ANTES de alterar as constraints
-- Mapear 'conferido' → 'aprovado'
UPDATE registros SET status_adm = 'aprovado' WHERE status_adm = 'conferido';

-- Mapear 'divergencia' → 'aprovado' + divergencia_status = 'aberta'
UPDATE registros 
SET status_adm = 'aprovado', 
    divergencia_status = 'aberta',
    observacao_adm = CASE 
        WHEN observacao_adm = '' THEN 'Divergência registrada na conferência'
        ELSE observacao_adm 
    END
WHERE status_adm = 'divergencia';

-- 2. Alterar a constraint de status_adm
ALTER TABLE registros DROP CONSTRAINT IF EXISTS registros_status_adm_check;
ALTER TABLE registros ADD CONSTRAINT registros_status_adm_check 
    CHECK (status_adm IN ('pendente', 'aprovado'));

-- 3. Adicionar novas colunas
ALTER TABLE registros 
ADD COLUMN IF NOT EXISTS divergencia_status text NOT NULL DEFAULT 'sem_divergencia',
ADD COLUMN IF NOT EXISTS chamado_aberto boolean NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS chamado_numero text NOT NULL DEFAULT '';

-- 4. Adicionar constraint para divergencia_status
ALTER TABLE registros 
ADD CONSTRAINT registros_divergencia_status_check 
    CHECK (divergencia_status IN ('sem_divergencia', 'aberta', 'resolvida'));

-- 5. Criar índice para performance
CREATE INDEX IF NOT EXISTS idx_registros_divergencia_status 
    ON registros(divergencia_status) 
    WHERE divergencia_status != 'sem_divergencia';

CREATE INDEX IF NOT EXISTS idx_registros_chamado_aberto 
    ON registros(chamado_aberto) 
    WHERE chamado_aberto = true;

-- 6. Comentários nas colunas
COMMENT ON COLUMN registros.divergencia_status IS 'Status da divergência: sem_divergencia, aberta, resolvida';
COMMENT ON COLUMN registros.chamado_aberto IS 'Indica se há chamado aberto para este registro';
COMMENT ON COLUMN registros.chamado_numero IS 'Número do chamado/ticket (opcional)';

-- 7. Log da migração
INSERT INTO auditoria (tabela, registro_id, usuario_id, acao, dados_anteriores, dados_novos)
SELECT 
    'migracao',
    gen_random_uuid(),
    NULL,
    'migracao_novo_fluxo_aprovacao',
    jsonb_build_object(
        'versao', '20260813140000',
        'descricao', 'Novo fluxo de aprovação simplificada',
        'registros_afetados', (SELECT COUNT(*) FROM registros WHERE status_adm = 'aprovado')
    ),
    jsonb_build_object(
        'campos_adicionados', ARRAY['divergencia_status', 'chamado_aberto', 'chamado_numero'],
        'constraints_alteradas', ARRAY['registros_status_adm_check'],
        'dados_mapeados', 'conferido→aprovado, divergencia→aprovado+aberta'
    );