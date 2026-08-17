# Configuração do Servidor MCP Supabase

## Visão Geral
- **Nome do MCP:** `folhadepag`
- **Supabase PROJECT_REF:** `izoenofwllwbfpbnctpy`
- **Modo de Operação:** Remoto (`type: "remote"`), Habilitado (`enabled: true`), Somente Leitura (`read_only=true`)
- **Arquivo de Configuração Local:** `%USERPROFILE%\.config\opencode\opencode.json`

## Estrutura da Configuração (`opencode.json`)
```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "folhadepag": {
      "type": "remote",
      "url": "https://mcp.supabase.com/mcp?project_ref=izoenofwllwbfpbnctpy&read_only=true",
      "enabled": true,
      "headers": {
        "Authorization": "Bearer <ACCESS_TOKEN>"
      }
    }
  },
  "permission": {
    "bash": {
      "mcp_folhadepag_*": "ask"
    }
  }
}
```
*Nota: Por motivos de segurança, o token de acesso pessoal nunca é commitado neste arquivo de documentação.*

## Resultado da Validação Somente Leitura
- **Autenticação no Projeto:** Sucesso (`Status: ACTIVE_HEALTHY`, Região: `us-west-2`)
- **Projeto Conectado:** `folhadepag` (`id: izoenofwllwbfpbnctpy`)
- **Migrations Validadas (8 no total):**
  1. `20260811223942_initial_schema`
  2. `20260811223957_fix_security_functions`
  3. `20260811224043_fix_revoke_public`
  4. `20260811231151_add_super_admin_role`
  5. `20260811231201_add_super_admin_policies`
  6. `20260811232205_add_versao_and_rename_status_columns`
  7. `20260811232759_add_audit_and_hash_tables`
  8. `20260811234038_create_documentos_competencia_table`
- **Edge Functions:** 0
- **Segurança & RLS:** Ativado e gerenciado por migrações dedicadas.
- **Integridade dos Dados:** Nenhuma operação de escrita, criação, edição ou exclusão foi realizada durante a validação.
