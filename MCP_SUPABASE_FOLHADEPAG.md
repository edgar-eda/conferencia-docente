# Configuração MCP Supabase - Folha de Pagamento

## Data da Configuração
2026-08-17

## Configuração do MCP

- **Nome MCP:** folhadepag
- **PROJECT_REF:** izoenofwllwbfpbnctpy
- **Tipo:** remote
- **Modo:** read-only
- **URL MCP:** https://mcp.supabase.com/mcp?project_ref=izoenofwllwbfpbnctpy&read_only=true
- **Autenticação:** Bearer token (sbp_...)
- **Status:** Habilitado

## Backup

- **Arquivo original:** opencode.json
- **Backup criado:** opencode.json.backup-20260817-HHMMSS
- **Localização:** C:\Users\V3L0Z\.config\opencode\

## Resultados dos Testes (Read-Only)

### Tabelas Encontradas (7)
1. `public.perfis` - 1 registro, RLS habilitado
2. `public.competencias` - 1 registro, RLS habilitado
3. `public.registros` - 355 registros, RLS habilitado
4. `public.auditoria` - 510 registros, RLS habilitado
5. `public.edicoes_registro` - 151 registros, RLS habilitado
6. `public.arquivo_hashes` - 1 registro, RLS habilitado
7. `public.documentos_competencia` - 2 registros, RLS habilitado
8. `public.observacoes_registro` - 301 registros, RLS habilitado

### Views Encontradas (1)
1. `public.v_competencias_completa` - SECURITY DEFINER

### Migrações (24)
- 24 migrações aplicadas de 2026-08-11 a 2026-08-13
- Schema inicial e várias migrações de segurança e funcionalidades

### Edge Functions
- Nenhuma Edge Function encontrada

### Políticas RLS
- Todas as tabelas possuem RLS habilitado
- Políticas de INSERT, SELECT, UPDATE e ALL configuradas
- Perfis: admin, diretor, super_admin

## Avisos de Segurança

### Nível ERROR (1)
1. **Security Definer View** - View `v_competencias_completa` usa SECURITY DEFINER

### Nível WARN (20)
1. **Function Search Path Mutable** - 4 funções sem search_path definido
2. **Anon Security Definer Function Executable** - 8 funções executáveis pelo role anon
3. **Authenticated Security Definer Function Executable** - 8 funções executáveis por usuários autenticados
4. **Leaked Password Protection Disabled** - Proteção de senhas vazadas desabilitada

## Funções Bancárias Detectadas
- `adicionar_observacao`
- `aprovar_registro`
- `avancar_status_competencia`
- `calcular_comparacoes`
- `obter_url_documento`
- `obter_proxima_versao`
- `reabrir_registro`
- `registrar_documento`
- `resolver_divergencia`

## Notas

- Conexão estabelecida com sucesso em modo read-only
- Nenhum dado foi criado, editado ou excluído durante os testes
- Configuração remota habilitada com autenticação por bearer token
- O projeto está ativo e funcionando corretamente
