# Conferência Docente V1

Sistema React + Supabase para conferência de carga horária docente: importa PDFs mensais do RM, extrai registros posicionalmente, realiza conferência administrativa, registra divergências com chamados, gera PDF aprovado com versionamento automático e controla divergências herdadas entre competências.

## Funcionalidades

- Login Supabase (e-mail/senha) com perfis `super_admin`, `admin` e `diretor`
- Upload do PDF original em bucket privado (`documentos-competencias`)
- Parser posicional (coordenadas X/Y) com exclusão automática do curso MEDICINA
- Conferência administrativa com aprovação direta, divergências e chamados
- Comparação automática com histórico de competências anteriores
- Divergências herdadas entre competências com resolução controlada
- Geração de PDF aprovado com versionamento automático (v1, v2, v3...)
- Histórico de versões do PDF com download individual
- Dashboard com métricas, gráficos por curso e progresso da conferência
- Auditoria completa de ações por usuário/perfil/data/hora
- Deploy compatível com Vercel

## Instalação local

```bash
# 1. Instalar dependências
npm install

# 2. Copiar variáveis de ambiente
cp .env.example .env
# Edite .env com URL e chave anon do seu projeto Supabase

# 3. Iniciar servidor de desenvolvimento
npm run dev
```

## Variáveis de ambiente

O projeto usa **apenas** variáveis públicas (prefixo `VITE_`):

```
VITE_SUPABASE_URL=https://SEU-PROJETO.supabase.co
VITE_SUPABASE_ANON_KEY=SUA_CHAVE_ANON_PUBLICA
```

> ⚠️ **Nunca versionar** `.env`, `.env.local`, `.env.production` ou qualquer variável com `service_role`, senhas, tokens ou segredos do Microsoft Entra.

## Deploy na Vercel

### Passo a passo

1. **Enviar ao GitHub**
   - Crie um repositório privado no GitHub
   - `git init && git add . && git commit -m "initial" && git remote add origin URL && git push -u origin main`

2. **Importar na Vercel**
   - Acesse [vercel.com](https://vercel.com) → **Add New Project** → importe o repositório

3. **Selecionar framework**
   - Framework Preset: **Vite**

4. **Configurar variáveis de ambiente** (na aba _Environment Variables_)
   ```
   VITE_SUPABASE_URL     = https://SEU-PROJETO.supabase.co
   VITE_SUPABASE_ANON_KEY = SUA_CHAVE_ANON_PUBLICA
   ```
   > Nunca adicionar `service_role`, senhas ou segredos nesta tela.

5. **Confirmar configurações de build**
   - Build Command: `npm run build`
   - Output Directory: `dist`
   - Install Command: `npm install`

6. **Fazer deploy** — clique em **Deploy**

7. **Após o deploy, configurar URL definitiva no Supabase**

   Acesse o dashboard do Supabase → **Authentication → URL Configuration**:
   - **Site URL**: `https://SEU-PROJETO.vercel.app`
   - **Redirect URLs**: adicionar `https://SEU-PROJETO.vercel.app/**`

8. **Testar em produção**
   - Login por e-mail/senha funciona
   - Atualização de página em rota interna (ex.: `/conferencia`) não gera 404
   - Assets e logo carregam
   - Supabase inicializa (aba Network sem erros 401/403 inesperados)
   - Upload e download de PDFs funcionam
   - PDF aprovado gera versão v1, v2, v3...

### Ações pendentes após o deploy (se usar login Microsoft)

Após obter a URL definitiva da Vercel, a TI precisará:

1. **No Microsoft Entra ID (Azure AD)**:
   - Registrar ou atualizar o aplicativo _Conferência Docente_
   - Adicionar Redirect URI: `https://izoenofwllwbfpbnctpy.supabase.co/auth/v1/callback`
   - Autorizar domínios: `https://SEU-PROJETO.vercel.app` e `http://localhost:5173`
   - Permissões mínimas: `openid`, `email`, `profile`
   - Obter: **Client ID** e **Client Secret**

2. **No Supabase** → Authentication → Providers → Azure:
   - Habilitar provider
   - Colar Client ID e Client Secret (nunca no frontend ou variáveis VITE_)

> O código já usa `window.location.origin` como `redirectTo`, sem fixar localhost. O login por senha continua funcionando independentemente desta configuração.

## Estrutura de rotas

| Rota | Perfis |
|------|--------|
| `/` | Todos |
| `/conferencia` | Todos |
| `/finalizacao` | `super_admin`, `diretor` |
| `/documentos` | `super_admin`, `admin` |
| `/usuarios` | `super_admin` |

## Segurança

- Bucket `documentos-competencias` é privado (signed URLs com expiração)
- RLS ativado em todas as tabelas
- Usuário desativado é bloqueado na inicialização da sessão
- Nenhum segredo aparece no bundle (apenas `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` são públicas por design do Supabase)
- PDFs de teste ficam apenas em `arquivos-teste/` (ignorado pelo Git)

## Observação sobre o parser

O relatório RM é posicional. O parser (`src/lib/pdfParser.ts`) usa coordenadas X/Y e pode exigir ajuste fino quando o layout do PDF mudar. O sistema nunca descarta o PDF original e exibe avisos de revisão quando necessário.
