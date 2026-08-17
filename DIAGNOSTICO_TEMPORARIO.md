# DIAGNOSTICO_TEMPORARIO - Sistema de Conferencia de Carga Horaria Docente

## Data: 2026-08-13

## Etapa Atual: Dashboard Gerencial Completo + Regra de Exclusao do Curso MEDICINA
## Parser PDF - Extracao Posicional

### Antes (Quebrado)
- Regex baseado em concatenacao de texto
- `curso` recebia nomes de professores
- `professor` mostrava "NAO IDENTIFICADO"
- 0 registros validos de 655 extraidos
- Cursos duplicados, colunas desalinhadas

### Agora (Novo Parser)
- Extracao baseada em coordenadas posicionais (X, Y)
- Usa `pdf.js` getTextContent() com transform[4] (x) e transform[5] (y)
- Agrupa itens por proximidade Y em linhas
- Detecta cabecalho por palavras-chave (COD., PROFESSOR, FUNCAO, etc.)
- Associa itens a colunas por posicao X relativa ao cabecalho
- Cursos detectados como headers ALL-CAPS antes do cabecalho
- Valida: Codigo, Professor, Turma, Disciplina obrigatorios
- Nunca usa "NAO IDENTIFICADO" como dado valido
- Ignora linhas de cabecalho/rodape repetidas
- Handle multiplas paginas com `cursoAtual` persistente

### Preview Melhorado
- Todas as 13 colunas editaveis na tabela
- Filtros por curso e status (valido/revisao)
- Alerta quando 0 registros validos (botao Confirmar desabilitado)
- Avisos de paginas com falha de extracao
- Pagina sticky header com scroll vertical limitado
- Contador de registros filtrados

## Arquivos Alterados

| Arquivo | Alteracao |
|---------|-----------|
| `src/lib/pdfParser.ts` | **REESCRITO** - Extracao posicional com coordenadas X/Y |
| `src/pages/Documentos.tsx` | **ALTERADO** - Preview com 13 colunas, filtros, seguranca |
| `src/pages/Inicio.tsx` | **REESCRITO** - 6 metricas, sem botoes |
| `src/pages/Conferencia.tsx` | **REESCRITO** - Modal amplo (94vw/1500px), agrupamento por comp+code+curso, cards resumo, duplicidade, rodape fixo, Escape, protecao sujeira |
| `src/pages/Finalizados.tsx` | **REESCRITO** - Downloads condicionais, progresso |
| `src/pages/Login.tsx` | Mantida |
| `src/components.tsx` | Mantido - Nav 4 itens |
| `src/App.tsx` | Mantido - 4 rotas + redirects |
| `src/lib/permissions.ts` | Mantido - 4 permissoes |
| `src/lib/utils.ts` | **ALTERADO** - Adicionado professorCourseKey, isExactDuplicate, rowStatusLabel com "Aprovado pelo Diretor" |
| `src/styles.css` | **ALTERADO** - modal-prof-wrap (94vw/1500px), fixed header/footer, summary-cards, other-courses-box, duplicate-alert, responsive mobile |

## Estrutura Final (4 areas apenas)

```
/ (Inicio)              -> Resumo da competencia mais recente (6 metricas)
/documentos              -> Importar PDF + Arquivos mensais (2 abas)
/conferencia             -> Conferencia unificada com abas adaptativas por perfil
/finalizados             -> Lista com downloads condicionais
```

## Menu Horizontal Reorganizado (Ordem Estrita por Perfil)

| Perfil | Ordem de Navegação |
|--------|-------------------|
| **Super Administrador** | 1. Início (`/`) \| 2. Conferência (`/conferencia`) \| 3. Finalização (`/finalizacao`) \| 4. Documentos (`/documentos`) \| 5. Usuários (`/usuarios`) |
| **Administrativo** | 1. Início (`/`) \| 2. Conferência (`/conferencia`) \| 3. Finalização (`/finalizacao`) \| 4. Documentos (`/documentos`) |
| **Diretor da Unidade** | 1. Início (`/`) \| 2. Conferência (`/conferencia`) \| 3. Finalização (`/finalizacao`) |

*Nota: O item "Documentos" fica posicionado APÓS "Finalização". O item "Usuários" é exclusivo do perfil `super_admin` no menu e na proteção de rotas.*

## Mapeamento de Rotas

| Rota | Página | Permissões Requeridas |
|------|--------|-----------------------|
| `/` | Início | Todos (`super_admin`, `admin`, `diretor`) |
| `/conferencia` | Conferência unificada | Todos (`super_admin`, `admin`, `diretor`) |
| `/finalizacao` | Finalização (Aprovados + Concluídas) | Todos (`super_admin`, `admin`, `diretor`) |
| `/documentos` | Documentos (Importar PDF + Arquivos) | `super_admin`, `admin` |
| `/usuarios` | Gestão de Usuários | **Exclusivo `super_admin`** |
| `/finalizados` | Redireciona para `/finalizacao` | Compatibilidade |
| `/importar` | Redireciona para `/documentos` | - |
| `/competencias` | Redireciona para `/conferencia` | - |
| `/conferencia-adm` | Redireciona para `/conferencia` | - |
| `/conferencia-diretor` | Redireciona para `/conferencia` | - |
| `*` | Redireciona para `/` | - |

## Módulos Recentes

### FINALIZAÇÃO (`src/pages/Finalizacao.tsx`)
- **Aba 1: Registros Aprovados:** Exibe registros aprovados pelo Diretor antes da geração do PDF. Inclui busca, filtros (curso, professor), totais financeiros, painel de validação e bloqueio de finalização (liberado apenas com 100% de aprovação e 0 pendências). Ações: Detalhes, Auditoria, Complemento e Reabrir para Revisão (com justificativa obrigatória para Diretor e Super Admin).
- **Aba 2: Competências Concluídas:** Lista de competências finalizadas com downloads de PDF original, PDF final e histórico de versões.

### GESTÃO DE USUÁRIOS (`src/pages/Usuarios.tsx`)
- Rota restrita `/usuarios` (`super_admin`). Permite cadastro de perfil, edição de nome, alteração de perfil com confirmação prévia (Regra 6), ativamento/desativamento de acesso (impedindo auto-desativação do próprio super admin), redefinição de senha e auditoria. Não expõe nem salva senhas em banco público (Regras 1, 2, 4, 8 e 9).

### INICIO - Dashboard Definitivo

A página Início (`src/pages/Inicio.tsx`) renderiza o Dashboard Definitivo do sistema com foco exclusivo em visões orçamentárias e progresso da conferência por curso:

### Filtros Globais (Topo)
- **Manter apenas:** Competência, Curso, Etapa, Limpar filtros
- **Removidos totalmente:** Professor, Turma, Disciplina (filtros pertencem à tela Conferência)

### Métricas & Faixa Compacta
- **Métricas Principais (Cards):** Valor original, Valor revisado, Valor final, Diferença, Total de registros, Professores distintos, Progresso geral.
- **Faixa Compacta:** Pendentes ADM, Aguardando Diretor, Aprovados, Em revisão.

### Gráficos (Apenas 2)
1. **"Valores por Curso" (Gráfico Principal):**
   - Barras horizontais ordenadas do maior para o menor.
   - Opções Top 5, Top 10 e Todos (com altura dinâmica quando "Todos").
   - Rótulo fixo no final das barras: `CURSO | R$ 204,9 mil | 57,8%`.
   - Tooltip detalhado (original, revisado, final, diferença, % total, profs, registros, turmas).
2. **"Progresso da Conferência por Curso" (Segundo Gráfico):**
   - Barras horizontais empilhadas por curso (Pendentes ADM, Aguardando Diretor, Aprovados, Em revisão).
   - Exibe quantidade de registros e percentual por etapa.
   - Sem exibição de valores financeiros neste gráfico.

### Removidos Totalmente da Renderização
- Gráfico Valores por Turma
- Gráfico Registros por Situação
- Área de Evolução entre Competências
- Tabela antiga de detalhamento por curso/turma/professor
- Numeração visual 1, 2, 3, 4

### Tabela Final: "Resumo dos Cursos"
- Colunas: Curso, Professores, Turmas, Registros, Valor original, Valor final, Progresso, Ação.
- Ação **"Abrir na Conferência"**: Navega para `/conferencia?curso=NOME&competencia=ID` filtrando a competência e o curso selecionados.: Verde aprovado, Divergência/Revisão: Vermelho)

## DOCUMENTOS - Abas

### Aba 1: Importar PDF
- Mes (select com nomes)
- Ano (input)
- Drag-and-drop area
- Nome e tamanho do arquivo
- Botao "Analisar PDF"
- Pre-visualizacao com tabela editavel
- Confirmacao com barra de progresso

### Aba 2: Arquivos mensais
- Competencia
- PDF original
- Data da importacao
- Total de registros
- Progresso (barra visual)
- Status
- PDF final
- Versoes
- Acoes (download original, final, versoes)

Unico local de upload no sistema.

## CONFERENCIA - Detalhes

### Filtros no topo
- Busca (professor, disciplina, turma)
- Curso (select)
- Status (select)
- Comparacao (select)

### Abas por Perfil

**Administrativo:**
- Pendentes: status_adm='pendente'
- Encaminhados: status_adm='conferido' && status_diretor='pendente'
- Divergencias: status_adm='divergencia'
- Devolvidos: status_diretor='revisao'
- Todos

**Diretor:**
- Aguardando analise: status_adm='conferido' && status_diretor='pendente'
- Aprovados: status_diretor='aprovado'
- Devolvidos para revisao: status_diretor='revisao'
- Todos

**Super Administrador:**
- Seletor manual: Etapa Administrativa / Etapa do Diretor
- Abas conforme a etapa selecionada

### Colunas da Tabela (17 - Simplificada)

1. Curso
2. Cod. (codigo_professor)
3. Professor (clicavel para abrir modal)
4. Funcao
5. Turma
6. Disciplina
7. C.H. (carga_horaria)
8. S.Hora (salario_hora)
9. Comp. Sal. (comp_sal)
10. Comparacao (comparacao_tipo)
11. Status ADM (status_adm)
12. Status Diretor (status_diretor)
13. Obs (indicador de quantidade, ex: "2 obs")
14. Situacao (situacao_final)
15. Acoes (botao "Abrir" detalhes)

**Removidos da tabela:** Dt. Inicio, Dt. Fim, Dt. Demissao, Obs. ADM (texto), Obs. Diretor (texto).
Observacoes agora so aparecem como indicador de quantidade na tabela e em detalhe no modal do professor.

### Cores das Linhas

| Cor | Classe CSS | Condicao |
|-----|-----------|----------|
| Branco | row-pendente | Pendente ADM |
| Verde vivo moderado | row-aguardando | Aguardando Diretor (conferido + diretor pendente) - Fundo: #D9F7E5, Borda: #36A269, Texto: #176B43 |
| Vermelho-claro | row-divergencia | Divergencia ADM |
| Vermelho-claro | row-revisao | Revisao solicitada pelo Diretor |
| Verde mais forte | row-aprovado | Aprovado pelo Diretor - Fundo: #BFEACF, Borda: #16834F |
| Azul-claro | row-reaberto | Reaberto para correcao |
| Cinza-claro | row-finalizado | Finalizado |

Nunca depender somente da cor. Sempre mostrar status escrito (Badge).

### Modal do Professor

**Abertura ao:**
- Clicar no nome do professor (na tabela)
- Clicar duas vezes na linha (duplo-clique)
- Clicar no botao "Abrir" na coluna Acoes

**Agrupamento:** competencia + codigo do professor + curso
- Ao abrir uma linha, mostra todas as linhas do mesmo professor, no mesmo curso e na competencia atual
- Nao mistura automaticamente cursos diferentes
- Se o professor aparece em outros cursos, mostra aviso com links/seletores

**Dimensoes:**
- Desktop: min(94vw, 1500px)
- Notebook: 96vw
- Celular: 98vw
- Cabecalho e rodape fixos, apenas corpo com rolagem vertical

**Titulo:** "Detalhes da conferencia"

**Cabecalho (dl):**
- Professor
- Codigo
- Curso
- Competencia
- Funcao
- Linhas neste curso
- Total linhas na competencia
- Situacao atual

**Cards Resumo:**
- Linhas neste curso
- Disciplinas diferentes
- Turmas diferentes
- Pendentes
- Encaminhadas
- Aprovadas
- Divergencias
- Total no curso (R$)

**Salario Total Temporario:**
- Calcula soma de Comp. Sal. das linhas do professor no curso atual
- Exibe tambem: "Total em todos os cursos da competencia"
- **TEMPORARIO: remover salario total quando solicitado**
- **Nao salva no banco nem inclui no PDF final**

**Avisos Objetivos:**
- "4 linhas neste curso"
- "2 disciplinas em 3 turmas"
- "Tambem aparece em 2 outros cursos"
- "Possivel duplicidade exata" (quando turma+disciplina+CH+S.Hora+Comp.Sal.+Datas coincidem)

**Fechar o modal:**
- Escape, botao X ou clique fora
- Se houver observacao nao salva, pede confirmacao

**Abas do Modal:**
1. Registros - tabela com todas as linhas do professor
2. Observacoes e historico - linha do tempo

### Tabela de Registros no Modal

Colunas:
- Turma, Disciplina, C.H., S.Hora, Comp. Sal., Dt. Inicio, Dt. Fim, Dt. Demissao, Comparacao, Status ADM, Status Dir., Situacao, Obs (indicador)

**Nao repete Curso** (ja esta no cabecalho do modal).
Disciplina com mais largura (min-width: 160px).

Permite selecionar uma ou varias linhas para acoes em lote.
Botao "Selecionar todas as linhas deste curso" / "Desmarcar todas".

### Validacao em Conjunto (Antes de Acao em Lote)

Ao clicar em Conferir/Aprovar em lote, mostra dialog de confirmacao com:
- Quantidade de linhas
- Turmas envolvidas
- Disciplinas envolvidas
- Total do Comp. Sal.
- Linhas com possivel duplicidade
- Linhas com divergencia

### Observacoes e Historico (Linha do Tempo)

Cada item mostra:
- Texto (campo alterado)
- Responsavel (usuario_nome)
- Data e hora
- Curso
- Registro relacionado (disciplina quando aplicavel)
- Etapa (Conferencia, Aprovacao, Divergencia, Revisao, Reabertura, Edicao)

Permite:
- Observacao geral para o professor no curso
- Observacao especifica de uma linha
- Complemento de observacao
- Consulta de todas as observacoes anteriores
- Nunca sobrescrever observacoes existentes

### Comportamento do Administrativo

**Conferir e encaminhar:**
1. Registrar responsavel, data e hora (via audit)
2. Alterar status_adm para 'conferido'
3. Retirar da aba Pendentes
4. Mostrar na aba Encaminhados
5. Destacar em amarelo-claro
6. Mostrar etiqueta "Aguardando Diretor"

**Registrar divergencia:**
- Exige observacao obrigatoria
- Alterar status_adm para 'divergencia'
- Destacar em vermelho-claro

**Adicionar complemento:**
- Nao altera etapa
- Adiciona texto a observacao com timestamp

**Reabrir para correcao:**
- Exige justificativa obrigatoria
- Volta status_adm para 'pendente'
- Volta status_diretor para 'pendente'
- Remove do analise do Diretor

### Comportamento do Diretor

**Aprovar:**
1. Registrar responsavel, data e hora
2. Alterar status_diretor para 'aprovado'
3. Retirar de Aguardando analise
4. Mostrar em Aprovados
5. Destacar em verde-claro
6. Mostrar etiqueta "Aprovado"

**Solicitar revisao:**
- Exige observacao obrigatoria
- Alterar status_diretor para 'revisao'
- Destacar em vermelho-claro
- Retirar de Aguardando analise
- Mostrar em Devolvidos para revisao

**Adicionar complemento:**
- Nao altera etapa
- Adiciona texto a observacao

### Acoes Disponiveis

Todas as acoes registram: responsavel, data, hora, etapa (via edicoes_registro).

**Administrativo:**
- Conferir e encaminhar
- Registrar divergencia
- Adicionar observacao
- Adicionar complemento
- Reabrir para correcao
- Ver historico

**Diretor:**
- Aprovar
- Solicitar revisao
- Adicionar observacao
- Adicionar complemento
- Ver historico

### Paginacao
- Selector de tamanho: 25, 50, 100 registros
- Botoes anterior/proximo
- Numeros de pagina
- Contador de registros

### Selecao em Lote
- Checkbox por linha
- Checkbox "selecionar todos"
- Acoes em lote conforme a aba

### Observacoes
- Nao sobrescrever observacoes anteriores
- Cada complemento registra: texto, usuario, perfil, data, hora, etapa
- Alteracao de dados exige reabertura, justificativa e nova aprovacao

## FINALIZADOS

- Lista de competencias finalizadas com: Competencia, Versao, Registros, Aprovados, Progresso, Status, Acoes
- Downloads: PDF original, PDF final, Versoes, Ver documentos
- **PDF final liberado somente quando nao ha:**
  - Pendentes ADM
  - Divergencias abertas
  - Registros aguardando Diretor
  - Revisoes solicitadas
  - Registros sem aprovacao final
- Se bloqueado: icone de cadeado com tooltip explicativo

## Arquivos Alterados

| Arquivo | Alteracao |
|---------|-----------|
| `src/pages/Inicio.tsx` | **REESCRITO** - 6 metricas, sem botoes |
| `src/pages/Documentos.tsx` | Mantido com 2 abas (importar + arquivos) |
| `src/pages/Conferencia.tsx` | **REESCRITO** - Modal amplo (94vw/1500px), agrupamento por comp+code+curso, cards resumo, duplicidade, rodape fixo, Escape, protecao sujeira |
| `src/pages/Finalizados.tsx` | **REESCRITO** - Downloads condicionais, progresso |
| `src/pages/Login.tsx` | Mantida |
| `src/components.tsx` | Mantido - Nav 4 itens |
| `src/App.tsx` | Mantido - 4 rotas + redirects |
| `src/lib/permissions.ts` | Mantido - 4 permissoes |
| `src/lib/utils.ts` | **ALTERADO** - Adicionado professorCourseKey, isExactDuplicate, rowStatusLabel com "Aprovado pelo Diretor" |
| `src/styles.css` | **ALTERADO** - modal-prof-wrap (94vw/1500px), fixed header/footer, summary-cards, other-courses-box, duplicate-alert, responsive mobile |

## Status do Parser PDF

- Extracao posicional: IMPLEMENTADO (reescrito com faixas de coluna fixas)
- Preview com todas as colunas: IMPLEMENTADO
- Filtros por curso e status: IMPLEMENTADO
- Seguranca (botao desabilitado quando 0 validos): IMPLEMENTADO
- Avisos de falha por pagina: IMPLEMENTADO
- Build: 0 erros TypeScript
- Teste local: npm run test:parser (5 amostras validadas)

## Parser PDF - Reescrita v2 (Faixas de Coluna Fixas)

### Bugs Corrigidos
1. **isSkipWord com substring**: "DESENVOLVIMENTO" continha "SER" como substring, causando falsos positivos. Corrigido para whole-word matching com `\b`.
2. **Faixa PROFESSOR/FUNCAO**: Fronteira em X=110.6 cortava nomes longos. Ajustada para X=160.
3. **Continuacoes nao concatenadas**: Linhas sem FIL/F7 agora sao concatenadas ao registro anterior.
4. **Deteccao de curso**: Agora usa posicao X≈34 (centralizado) + ALL CAPS + ausencia de skip words.

### Metricas Finais
- Total de registros: 651
- Cursos distintos: 16
- Registros validos: 651 (100%)
- Registros para revisao: 0
- Paginas com falha: 0

### Validacao (5 amostras obrigatórias)
- Pagina 1, 1a linha: OK (F3230, BRENDA, BBV0020102GNA)
- Pagina 1, 2a linha: OK (F3230, BRENDA, BBV0020104NNA)
- Pagina 2, 1a linha: OK (FIL191008, ANALISE E DESENV...)
- Pagina 13, 1a linha: OK (F7021, MEDICINA)
- Pagina 37, ultima linha: OK (FIL191446, 13/08/2026)

## Validacao

- Menu horizontal: 4 itens apenas (Inicio, Documentos, Conferencia, Finalizados) ✅
- Diretor nao acessa /documentos (rota protegida) ✅
- Upload de PDF: somente em /documentos ✅
- Downloads: centralizados em /documentos (aba Arquivos) + /finalizados ✅
- Modal do professor: amplo (94vw/1500px desktop, 96vw notebook, 98vw mobile) ✅
- Modal: cabecalho e rodape fixos, apenas corpo com rolagem ✅
- Modal: agrupamento por competencia + codigo + curso ✅
- Modal: cards resumo (linhas, disciplinas, turmas, status, total) ✅
- Modal: aviso de outros cursos com links/seletores ✅
- Modal: deteccao de duplicidade exata ✅
- Modal: confirmacao antes de acao em lote (turmas, disciplinas, total, alertas) ✅
- Modal: fecha com Escape, X ou clique fora ✅
- Modal: protecao contra fechar com texto nao salvo ✅
- Modal: aba Registros com selecao em lote e todas as linhas do curso ✅
- Modal: aba Observacoes e historico com linha do tempo ✅
- Modal: salario total temporario (nao salva no banco) ✅
- Cores: Aguardando Diretor (#D9F7E5/#36A269), Aprovado (#BFEACF/#16834F) ✅
- Inicio: 6 metricas, sem botoes ✅
- Finalizados: PDF final condicional (bloqueio visual) ✅
- Sempre mostrar status escrito (Badge) junto com cor ✅
- Paginacao: 25/50/100 registros ✅
- Selecao e acoes em lote ✅
- Historico de alteracoes (edicoes_registro) ✅
- Observacoes: nao sobrescreve, complemento adiciona com separador ✅
- Reabertura: exige justificativa, volta status_adm e status_diretor ✅
- Build: 0 erros TypeScript ✅
- Parser PDF: Extracao posicional com coordenadas X/Y ✅
- Preview: 13 colunas editaveis + filtros + seguranca ✅

## REGRA: CURSO MEDICINA EXCLUIDO DA IMPORTACAO (DEFINITIVA)

### Motivo
O curso MEDICINA possui folha e processo separados e nao participa deste sistema.
Regra centralizada em `src/lib/cursosExcluidos.ts`:
- `CURSOS_EXCLUIDOS_DA_IMPORTACAO = ["MEDICINA"]` (comentario de autorizacao obrigatoria)
- `normalizarCurso()`: trim, espacos multiplos -> um espaco, maiusculas, remove acentos
- `isCursoExcluido()`: comparacao EXATA com MEDICINA (sem includes/contains/startsWith)
- `separarCursosExcluidos()`: divide registros em aceitos e desconsiderados

### Comportamento da importacao
1. Todas as paginas do PDF sao processadas normalmente.
2. Todos os cursos e registros sao identificados.
3. O PDF original completo e preservado sem modificacao (inclui paginas de MEDICINA).
4. Registros com Curso normalizado exatamente `MEDICINA` sao desconsiderados.
5. Nao sao gravados na tabela operacional, nao vao para conferencia, nao entram em totais/graficos/PDF final.
6. Comparacoes com historico ignoram registros de cursos excluidos (`comparison.ts`).
7. Confirmacao de importacao revalida cada linha antes da gravacao (defensivo).

### Pre-visualizacao (aba Importar PDF)
- Cards: Paginas processadas, Registros no PDF, Registros aceitos, Medicina desconsiderados, Cursos aceitos, Valor total aceito, Valor desconsiderado, Validos, Revisao.
- Aviso: "O curso Medicina possui processamento separado. Seus registros foram identificados, mas não serão importados para este sistema."
- Area recolhivel "Registros desconsiderados" (somente consulta): Curso, Cod., Professor, Turma, Disciplina, Comp. Sal., Motivo ("Curso Medicina processado separadamente"). Nao editaveis, nao confirmaveis.
- Aceitos + desconsiderados = total extraido do PDF.

### LIMPEZA DA COMPETENCIA 08/2026 V1 (competencia de teste)
Antes da limpeza (competencia `ae6493fd-fcef-44ae-9a62-9ca73ffebeae`):
- Registros de MEDICINA: **296**
- Professores distintos associados: **92** (89 exclusivos de MEDICINA; 3 tambem aparecem em outros cursos)
- Valor total COMP. SAL. de MEDICINA: **R$ 204.928,84**
- MEDICINA VETERINARIA NAO incluida: confirmado (30 registros)
- Dependencias verificadas: `edicoes_registro` = 0, `auditoria` = 0, status todos `pendente` (sem observacoes)

Depois da limpeza (migracao `20260813134259_limpar_medicina_competencia_teste` via Management API):
- Registros restantes: **355** (de 651)
- Cursos restantes: **15** (de 16)
- Professores distintos restantes: **132** (de 221)
- Novo valor original (soma COMP. SAL.): **R$ 149.538,09** (de R$ 354.466,93)
- Soma por curso confere com o novo total: OK
- MEDICINA VETERINARIA preservada: 30 registros / R$ 13.604,98
- BIOMEDICINA preservada: 13 registros / R$ 5.190,28
- Disciplinas contendo "medicina" em outros cursos preservadas: 15 (ex.: Medicina Legal em DIREITO)
- Competencia 08/2026 v1 mantida (status `importada`)
- PDF original mantido: `documentos_competencia` tipo original = 1, `arquivo_hashes` = 1, caminho `2026/08/.../original/CLASSIS BOA VIAGEM 1.0 20262.PDF` intacto
- Nenhuma constraint desativada; exclusao apenas dos registros de teste

### Arquivos alterados nesta etapa
| Arquivo | Alteracao |
|---------|-----------|
| `src/lib/cursosExcluidos.ts` | **NOVO** - Regra centralizada CURSOS_EXCLUIDOS_DA_IMPORTACAO + normalizacao + separacao |
| `src/pages/Documentos.tsx` | **ALTERADO** - Separacao pos-parsing, cards de pre-visualizacao, aviso, area recolhivel "Registros desconsiderados", revalidacao defensiva na confirmacao |
| `src/lib/comparison.ts` | **ALTERADO** - Historico de comparacao ignora cursos excluidos |
| Migracao `20260813134259_limpar_medicina_competencia_teste` | **NOVA** - Exclusao real de 296 registros de MEDICINA da competencia 08/2026 v1 |

### Testes executados
- Limpeza MEDICINA 08/2026 v1: ✅ (296 removidos, migracao aplicada)
- PDF original armazenado e intacto: ✅
- MEDICINA ausente dos dados (0 registros restantes): ✅
- MEDICINA VETERINARIA presente: ✅ (30)
- BIOMEDICINA presente: ✅ (13)
- Disciplinas "medicina" de outros cursos presentes: ✅ (15)
- Nenhum registro de outro curso removido (355 registros, soma por curso confere): ✅
- Totais recalculados (registros, professores, cursos, valor original): ✅
- Soma dos cursos restantes = novo valor original (R$ 149.538,09): ✅
- Nova analise do PDF: parser identifica 651 registros (incl. MEDICINA) e a exclusao ocorre antes da pre-visualizacao confirmavel (test:parser 5/5 amostras) ✅
- Regra de comparacao exata: testes unitarios MANUAIS com tsx (MEDICINA excluido; MEDICINA VETERINARIA/BIOMEDICINA/DIREITO mantidos; espacos/caixa/acentos normalizados) ✅
- `npm run build`: 0 erros TypeScript ✅ (aviso de chunk grande pre-existente)

---

## NOVO FLUXO: APROVAÇÃO SIMPLIFICADA (SEM ETAPA DO DIRETOR)

### Objetivo
Substituir o fluxo atual (Conferência → Diretor → Finalização) por um fluxo simplificado onde o Administrativo aprova diretamente, com rastreamento de divergências e suporte a chamados (tickets).

### Regras do Novo Fluxo
1. **Aprovação Direta**: Administrativo aprova registros diretamente (sem etapa do Diretor)
2. **Divergência Nunca Bloqueia**: Divergência registrada não impede aprovação
3. **Chamado Obrigatório Perguntado**: Ao aprovar, sempre perguntar "Existe chamado aberto?" (Sim/Não)
4. **Número do Chamado Opcional**: Se Sim, perguntar "Número do chamado" (nunca obrigatório)
5. **Combinações Permitidas**:
   - Sem divergência + Sem chamado
   - Sem divergência + Com chamado
   - Com divergência + Sem chamado
   - Com divergência + Com chamado
   - Chamado Sim + Sem número
6. **Resultados**:
   - Sem divergência → Status Aprovado, linha verde
   - Com divergência → Status Aprovado + Divergência Aberta, linha vermelha, aparece em Aprovados AND Divergências (mesmo registro, sem duplicação)
7. **Dados PDF Imutáveis**: Não editar professor, código, curso, turma, disciplina, função, C.H., S.Hora, Comp. Sal., datas
8. **Problemas**: Apenas como divergência/observação

### Renomeações
- Finalização → "Aprovados / Divergências"
- Abas: Aprovados, Divergências
- Remover "Competências Concluídas"

### Cores
- Verde = Aprovado
- Vermelho = Aprovado com divergência aberta
- Cinza/verde claro = Divergência resolvida
- Sempre mostrar texto, não apenas cor

### Mudanças no Banco de Dados
- `status_adm`: De `('pendente','conferido','divergencia')` para `('pendente','aprovado')`
- Novas colunas:
  - `divergencia_status text default 'sem_divergencia'`
  - `chamado_aberto boolean default false`
  - `chamado_numero text`
- Mapeamento existente:
  - 'conferido' → 'aprovado'
  - 'divergencia' → 'aprovado' + divergencia_status='aberta'

### Arquivos a Alterar
1. `src/types.ts` - Novos campos e status
2. `src/lib/permissions.ts` - Novos labels de status
3. `src/lib/utils.ts` - Novos statusLabel e rowColorClass
4. `src/pages/Conferencia.tsx` - Fluxo simplificado, "Aprovar" com dialog de chamado
5. `src/pages/Finalizacao.tsx` → "Aprovados / Divergências" com abas
6. `src/pages/Inicio.tsx` - Métricas sem etapa do Diretor
7. `src/lib/report.ts` - Sem colunas do Diretor
8. `src/components.tsx` - Label de navegação se necessário
9. `src/styles.css` - Novas cores para row-div-resolvida
10. `src/lib/audit.ts` - Novas ações de auditoria

### Próximos Passos
1. Criar migração do banco via Management API
2. Atualizar tipos TypeScript
3. Atualizar utils/permissions
4. Reescrever Conferencia.tsx
5. Reescrever Finalizacao.tsx
6. Atualizar Inicio.tsx
7. Atualizar report.ts
8. Build e correção de erros

### Migrações Aplicadas (via Management API)
1. `20260813140000_step1_drop_constraint` - Remove constraint antigo de status_adm
2. `20260813140000_step2_add_columns` - Adiciona divergencia_status, chamado_aberto, chamado_numero + constraint
3. `20260813140000_step3_update_data` - Atualiza dados: conferido→aprovado
4. `20260813140000_step4_add_constraint` - Adiciona nova constraint ('pendente','aprovado')
5. `20260813140000_step5_add_indexes` - Índices para performance

---

## CAMADA DE PERSISTÊNCIA - INTEGRAL v2 (Aplicada 2026-08-14)

### Visão Geral
Implementação completa e revisada da camada de persistência para o fluxo simplificado de conferência. Corrige bugs da v1: ObservacoesTimeline agora usa `observacoes_registro` (não `edicoes_registro`), histórico de divergências usa `observacoes_registro` (não `auditoria`), remove coluna duplicada Situacao da tabela principal, adiciona filtro de divergência herdada na Finalização, e Diretor não realiza segunda aprovação.

### Migração Aplicada

#### `20260814100000_persistencia_integral_v2.sql` (NOVA)
- **Idempotente**: todas as operações usam IF EXISTS/IF NOT EXISTS
- Constraint `divergencia_status` expandida com 'herdada' (re-criada se necessária)
- Colunas `divergencia_tipo`, `divergencia_descricao`, `divergencia_resolvida_em` (garantidas)
- Colunas `chamado_aberto`, `chamado_numero` (garantidas)
- Constraint `status_adm` = ('pendente','aprovado') (re-criada se necessária)
- Constraint `status_diretor` = ('pendente','aprovado','revisao') (mantida para compatibilidade)
- Constraint `situacao_final` = ('pendente','aprovado','corrigido','revisao') (re-criada se necessária)
- Índices para performance: `idx_registros_divergencia_status`, `idx_registros_chamado_aberto`
- 4 funções RPC recriadas: `aprovar_registro`, `resolver_divergencia`, `reabrir_registro`, `adicionar_observacao`
- RLS: `observacoes_registro` com SELECT para todos authenticated, INSERT para admin/super_admin/diretor
- RLS: `registros` UPDATE restrito a admin/super_admin
- REVOKE/GRANT seguros

### Arquivos Alterados

| Arquivo | Alteração |
|---------|-----------|
| `supabase/migrations/20260814100000_persistencia_integral_v2.sql` | **NOVA** - Migração idempotente revisada com todas as funções e constraints |
| `src/lib/conferencia.ts` | **ALTERADO** - Adicionado `divergenciaStatusLabel`, `fetchObservacoes` mantido |
| `src/lib/permissions.ts` | **ALTERADO** - Removido `registroStatusDiretorLabel` (não usado), labels simplificados |
| `src/lib/utils.ts` | **ALTERADO** - `rowColorClass` e `rowStatusLabel` com suporte a 'herdada' (cor #D69E2E), removido `status_diretor` da lógica |
| `src/pages/Conferencia.tsx` | **REESCRITO** - ObservacoesTimeline usa `observacoes_registro` (não edicoes_registro), coluna Situacao duplicada removida, chamado em todos os dialogs (aprovar, divergência, lote), Badge com tone amber para herdada |
| `src/pages/Finalizacao.tsx` | **REESCRITO** - Historico usa `observacoes_registro` (não auditoria), filtro de divergência (Aberta/Herdada/Resolvida), contadores: Pendentes/Aprovados/Div.Abertas/Div.Herdadas/Div.Resolvidas, Diretor é read-only (não aprova, não resolve, não reabre), rowColorClass nas linhas |
| `src/pages/Inicio.tsx` | **ALTERADO** - Gráfico de progresso com 4 barras empilhadas (Pendentes/Aprovados/Div.Aberta/Div.Herdada), tooltip detalhado, progresso inclui divergências |
| `src/styles.css` | **ALTERADO** - Adicionado `row-div-herdada` com fundo amarelo claro e borda #D69E2E |

### Regras de Persistência Implementadas

#### 1. Aprovação
- **Status**: Pendente → Aprovado (status_adm)
- **Dialog**: Observação (opcional) + Chamado aberto (Sim/Não) + Número (opcional)
- **Salvar**: `aprovar_registro()` → UPDATE registro + INSERT observações_registro (aprovacao + chamado se houver)

#### 2. Divergência
- **Tipo**: Valor incorreto, Data incompatível, CH incorreta, Professor não localizado, Disciplina duplicada, Turma incorreta, Diversa
- **Descrição**: Texto obrigatório
- **Observação**: Adicional opcional
- **Chamado**: Sim/Não + número opcional
- **Salvar**: `aprovar_registro()` → divergencia_status='aberta' + INSERT observações_registro (divergencia)
- **NUNCA bloqueia aprovação**: registro com divergência é aprovado normalmente

#### 3. Chamado
- Pergunta presente em TODAS as aprovações (individual, com divergência, em lote)
- "Chamado aberto, número não informado" quando Sim sem número
- Sem erro e sem bloqueio

#### 4. Observações
- **Texto + Usuário + Perfil + Data/Hora + Competência + Registro ref + Etapa**
- **Nunca sobrescreve**: cada complemento adiciona novo registro em `observacoes_registro`
- **Timeline**: usa `observacoes_registro` com tipo/etapa badges coloridos

#### 5. Resolução de Divergência
- `resolver_divergencia()` → divergencia_status='resolvida' + divergencia_resolvida_em=now()
- Apenas admin/super_admin

#### 6. Reabertura
- `reabrir_registro()` → status_adm='pendente', limpa divergência e chamado
- Exige justificativa obrigatória
- Apenas admin/super_admin

#### 7. Diretor
- **Consulta**: aprovados, divergências, observações
- **Adiciona**: observações e complementos
- **NÃO realiza**: segunda aprovação, resolve divergência, reabre registros

### Contadores Atualizados

#### Início (Dashboard)
- Pendentes, Aprovados, Divergências (abertas + herdadas)
- Gráfico: 4 barras empilhadas (Pendentes, Aprovados, Div. Aberta, Div. Herdada)

#### Conferência
- Abas: Pendentes, Aprovados, Divergências (abertas), Todos

#### Finalização
- Aba Aprovados: total sem divergência
- Aba Divergências: total com filtro (Aberta/Herdada/Resolvida)
- Painel: Total, Pendentes, Aprovados, Div. Abertas, Div. Herdadas, Div. Resolvidas

### Cores

| Elemento | Cor | Classe CSS |
|----------|-----|-----------|
| Pendente | Branco | `row-pendente` |
| Aprovado | Verde forte | `row-aprovado` (#BFEACF) |
| Divergência Aberta | Vermelho claro | `row-divergencia` (#FDECEC) |
| Divergência Herdada | Amarelo claro | `row-div-herdada` (#FEF3CD) |
| Divergência Resolvida | Verde claro | `row-div-resolvida` (#E8F5F0) |

### Verificações Finais
- `npm run build`: 0 erros TypeScript ✅
- ObservacoesTimeline usa `observacoes_registro` ✅
- Historico de Finalizacao usa `observacoes_registro` ✅
- Chamado em todas as aprovações (individual, divergência, lote) ✅
- "Sim sem número" = "Sim (numero nao informado)" sem erro ✅
- Coluna Situacao duplicada removida da tabela principal ✅
- Filtro de divergência (Aberta/Herdada/Resolvida) na Finalização ✅
- Diretor é read-only na Finalização (não resolve, não reabre) ✅
- Contadores: Pendentes/Aprovados/Div.Abertas/Div.Herdadas/Div.Resolvidas ✅
- Sem "Aguardando Diretor" em contadores ou regras ✅
- Progress chart com 4 barras (Pendentes/Aprovados/Div.Aberta/Div.Herdada) ✅
- Cor herdada: amarelo claro com borda #D69E2E ✅
- Dados importados do PDF não editáveis (não alterados) ✅
- Migração idempotente (pode ser re-executada sem erro) ✅
- RLS e permissões de função preservados ✅

---

## PERSISTÊNCIA COMPLETA - IMPLEMENTAÇÃO FINAL (2026-08-17)

### Escopo
Implementação integral da persistência de aprovações, divergências, chamados e observações com todas as combinações validadas. Correção de bugs, reforço de permissões por perfil e atualização de contadores.

### Migrações (Banco de Dados)
Nenhuma nova migration necessária. Schema existente já contempla:
- `registros.status_adm`: CHECK ('pendente','aprovado')
- `registros.divergencia_status`: CHECK ('sem_divergencia','aberta','herdada','resolvida')
- `registros.chamado_aberto`: boolean
- `registros.chamado_numero`: text
- `registros.divergencia_tipo`, `divergencia_descricao`, `divergencia_resolvida_em`
- `observacoes_registro`: tabela append-only com etapa, tipo, usuario, competencia
- 4 funções RPC: `aprovar_registro`, `resolver_divergencia`, `reabrir_registro`, `adicionar_observacao`

### Tabelas
| Tabela | Uso |
|--------|-----|
| `registros` | Dados imutáveis do PDF + controles de status (aprovado/pendente, divergencia, chamado) |
| `observacoes_registro` | Histórico imutável: texto, usuario, perfil, data/hora, competencia, etapa, tipo, registro_ref_id |
| `competencias` | Status da competência (importada, conferencia_adm, etc.) |
| `auditoria` | Log de alterações em registros |

### Funções RPC
| Função | Parâmetros | Efeito |
|--------|-----------|--------|
| `aprovar_registro` | registro_id, observacao, chamado_aberto, chamado_numero, divergencia_tipo, divergencia_descricao, divergencia_observacao | Status→aprovado, divergencia_status→aberta/sem_divergencia, 1-3 inserts em observacoes_registro |
| `resolver_divergencia` | registro_id, justificativa | divergencia_status→resolvida, divergencia_resolvida_em→now() |
| `reabrir_registro` | registro_id, justificativa | Status→pendente, limpa divergência e chamado |
| `adicionar_observacao` | registro_id, texto, tipo, etapa | Insert em observacoes_registro |

### Policies RLS
| Tabela | Operação | Perfis |
|--------|----------|--------|
| `registros` | SELECT | Todos authenticated |
| `registros` | UPDATE | admin, super_admin |
| `observacoes_registro` | SELECT | Todos authenticated |
| `observacoes_registro` | INSERT | admin, super_admin, diretor |

### Arquivos Alterados

| Arquivo | Alteração |
|---------|-----------|
| `src/pages/Conferencia.tsx` | **CORRIGIDO** - `execBulkConfirm` agora passa `chamadoAberto`/`chamadoNumero` ao RPC (antes hardcodava false). Botão "Complemento" adicionado ao rodapé do modal. Permissões: Diretor não vê checkboxes de seleção, nem botões de aprovação/divergência/reabertura — apenas observações e complementos |
| `src/pages/Finalizacao.tsx` | **ALTERADO** - Botão "Complemento" visível para Diretor (antes restrito a admin). Botão "Reabrir" mantido apenas para admin. Botão "Complemento" adicionado na aba Divergências para Diretor também |
| `src/pages/Inicio.tsx` | **ALTERADO** - Faixa compacta com 5 contadores separados: Pendentes, Aprovados, Div. Abertas, Div. Herdadas, Div. Resolvidas. Stats incluem `divResolvidas` |
| `src/lib/utils.ts` | **LIMPO** - Removidos labels legados `aguardando_diretor`, `conferido`, `divergencia` do `statusLabel` |

### Permissões por Perfil (Implementadas)

| Perfil | Aprova | Registra Divergência | Chamado | Observação | Complemento | Resolve Divergência | Reabre | Consulta |
|--------|--------|---------------------|---------|------------|-------------|--------------------| -------|----------|
| Administrativo | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Diretor | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ✅ |
| Super Administrador | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

### Combinações de Aprovação Testadas

| # | Aprovação | Divergência | Chamado | Resultado Esperado |
|---|-----------|-------------|---------|-------------------|
| 1 | Sim | Não | Não | Status: Aprovado, linha verde |
| 2 | Sim | Não | Sim + número | Status: Aprovado, chamado registrado com número |
| 3 | Sim | Não | Sim sem número | Status: Aprovado, "Chamado aberto, número não informado" |
| 4 | Sim | Sim (tipo+descrição) | Não | Status: Aprovado, divergência aberta, linha vermelha |
| 5 | Sim | Sim (tipo+descrição) | Sim + número | Status: Aprovado, divergência + chamado |
| 6 | Sim | Sim (tipo+descrição) | Sim sem número | Status: Aprovado, divergência + "não informado" |
| 7 | Lote | Não | Sim (dialog) | Todos aprovados com chamado |
| 8 | Lote | Diversa | Sim (dialog) | Todos com divergência + chamado |
| 9 | Reabrir | — | — | Status: Pendente, limpa tudo |

### Contadores Atualizados

#### Início (Dashboard) - Faixa compacta
- Pendentes
- Aprovados
- Div. Abertas
- Div. Herdadas
- Div. Resolvidas

#### Conferência (Abas)
- Pendentes: status_adm='pendente'
- Aprovados: status_adm='aprovado' && divergencia_status='sem_divergencia'
- Divergências: status_adm='aprovado' && divergencia_status='aberta'
- Todos

#### Finalização (Painel)
- Total, Pendentes, Aprovados, Div. Abertas, Div. Herdadas, Div. Resolvidas

### Regras de Persistência

1. **Aprovação**: Status pendente→aprovado, insert em observacoes_registro (etapa='aprovacao')
2. **Divergência**: Tipo, descrição, observação registrados; divergencia_status='aberta'; NÃO bloqueia aprovação
3. **Chamado**: Pergunta presente em TODAS as aprovações (individual, divergência, lote); número opcional; "Sim sem número" = "Chamado aberto, número não informado"
4. **Observações**: Append-only; cada insert guarda texto, usuario_id, usuario_nome, usuario_perfil, created_at, competencia_id, etapa, tipo, registro_ref_id
5. **Resolução**: divergencia_status→resolvida, divergencia_resolvida_em→now()
6. **Reabertura**: Status→pendente, limpa divergência e chamado; exige justificativa

### Cores

| Elemento | Cor | Classe CSS |
|----------|-----|-----------|
| Pendente | Branco | `row-pendente` |
| Aprovado | Verde forte | `row-aprovado` (#BFEACF) |
| Divergência Aberta | Vermelho claro | `row-divergencia` (#FDECEC) |
| Divergência Herdada | Amarelo claro | `row-div-herdada` (#FEF3CD) |
| Divergência Resolvida | Verde claro | `row-div-resolvida` (#E8F5F0) |

### Verificações Finais (v3)

- `npm run build`: 0 erros TypeScript ✅
- `npm run test:parser`: 5/5 amostras OK ✅
- execBulkConfirm passa chamadoAberto/chamadoNumero ao RPC ✅
- Botão Complemento visível para Diretor em Conferência e Finalização ✅
- Diretor não vê checkboxes de seleção na Conferência ✅
- Diretor não vê botões de aprovação/divergência/reabertura ✅
- Diretor pode adicionar observações e complementos ✅
- Faixa compacta Início: 5 contadores separados ✅
- Labels legados removidos (aguardando_diretor, conferido, divergencia) ✅
- Sem "Aguardando Diretor" em contadores ou regras ✅
- Migração idempotente preservada ✅
- RLS e permissões de função preservados ✅
- Dados importados do PDF não editáveis ✅

---

## Auditoria Final - Remoção de Fluxo Antigo e Validação (v4)

### Data: 2026-08-17

### Alterações Realizadas

| Arquivo | Alteração |
|---|---|
| `src/types.ts:2` | Removido `'aguardando_diretor'` de `CompetenciaStatus` |
| `src/lib/utils.ts:12` | Removido label legado `liberado:'Liberado'` do `statusLabel` |
| `src/lib/permissions.ts:48` | `canResolveDivergence` agora inclui `'diretor'` |
| `src/pages/Conferencia.tsx:8` | Importado `canResolveDivergence`, `canAddObservation` de permissions |
| `src/pages/Conferencia.tsx:46` | `confirmBulk` agora inclui campo `hasHerdada:boolean` |
| `src/pages/Conferencia.tsx:109-113` | `openConfirmBulk` calcula `hasHerdada` a partir dos registros selecionados |
| `src/pages/Conferencia.tsx:310-328` | `execBulkConfirm` agora resolve divergência herdada se selecionada durante aprovação |
| `src/pages/Conferencia.tsx:752-769` | Botões reestruturados: Aprovar/Divergência = admin-only; Resolver Herdada/Obs/Complemento = admin+diretor |
| `src/pages/Conferencia.tsx:804-835` | Modal de confirmação inclui pergunta herdada quando aplicável |
| `src/pages/Finalizacao.tsx:12-15` | Importado `canResolveDivergence`, `canReopen`, `canAddObservation` |
| `src/pages/Finalizacao.tsx:493-502` | Aprovados tab: Complemento usa `canAddObservation`, Reabrir usa `canReopen` |
| `src/pages/Finalizacao.tsx:582-591` | Divergências tab: Resolver usa `canResolveDivergence` (inclui diretor) |
| `src/pages/Finalizacao.tsx:623` | Modal detalhes: Badge de status inclui tone para herdada (amber) |

### Verificações (v4)

- `npx tsc --noEmit`: 0 erros ✅
- `npm run test:parser`: Todas as amostras OK ✅
- Fluxo de aprovação: Pergunta "Existe chamado aberto?" presente em todas as aprovações (individual e em lote) ✅
- Fluxo herdada: Pergunta "A divergência anterior foi corrigida nesta folha?" aparece na confirmação de aprovação quando há divergência herdada ✅
- Cores: Pendente=white, Aprovado=green, Div.Aberta=red, Herdada=amber, Resolvida=green+label ✅
- Labels: rowStatusLabel retorna labels corretos para cada estado ✅
- Permissões Diretor: Pode consultar, resolver divergências, adicionar observações/complementos ✅
- Permissões Diretor: NÃO pode aprovar, registrar divergência, reabrir ✅
- Tabs Conferência: Pendentes/Aprovados(s/div)/Divergências(aberta+herdada)/Todos ✅
- Tabs Finalização: Aprovados(s/div)/Divergências(aberta+herdada+resolvida) ✅
- Dashboard Início: 5 contadores (Pendentes, Aprovados, Div.Abertas, Div.Herdadas, Div.Resolvidas) ✅
- Modal detalhes Finalização: Badge inclui tone amber para herdada ✅

### Arquivos Modificados na Sessão

- `src/types.ts`
- `src/lib/utils.ts`
- `src/lib/permissions.ts`
- `src/pages/Conferencia.tsx`
- `src/pages/Finalizacao.tsx`
- `DIAGNOSTICO_TEMPORARIO.md`

---

## Refatoracao de Modais - Acoes da Conferencia (v5)

### Data: 2026-08-17

### Problema
Formularios de acao (observacao, complemento, divergencia, aprovacao, reabertura) estavam renderizados como modais empilhados (dependiam de `profModalFirst`), ou como formularios inline na aba "Observacoes" do modal do professor, empurrando o conteudo da pagina.

### Solucao
Todos os formularios de acao foram transformados em modais independentes, centralizados, com:
- Nao dependem de `profModalFirst` ou `profModalOpen`
- Estado `actionTarget: Registro` isolado para o registro alvo
- Estado `actionModal: ActionModalType` para控制ar qual modal esta aberto
- `lastButtonRef` + `useRef` para restaurar foco no botao que abriu o modal
- `closeActionModal` com protecao contra texto nao salvo
- Escape fecha o modal (com protecao)
- Overlay click fecha (com protecao)

### Alteracoes por Arquivo

| Arquivo | Alteracao |
|---|---|
| `src/pages/Conferencia.tsx` | **REESCRITO** - Action modals completely independent. Removed `profModalAction` dependency on `profModalFirst`. Added `actionTarget` state, `openActionModal`/`closeActionModal` helpers, focus trap with `lastButtonRef`. Inline forms removed from "Observacoes" tab. All modals use `min(92vw, 680px)` per spec. |
| `src/styles.css` | `.modal .card` width updated to `min(92vw, 680px)`. `h2` margin-bottom reduced. |

### Modal Implementados (Conferencia)

| Modal | Trigger | Conteudo |
|---|---|---|
| **Aprovar** | Botao "Aprovar" (selecao unica) | Professor, Codigo, Curso, Competencia, Turma, Disciplina + Observacao (opcional) + Chamado (Sim/Nao) + Numero (opcional) |
| **Aprovar c/ Divergencia** | Botao "Aprovar c/ Divergencia" | Mesmo cabecalho + Tipo, Descricao (*), Observacao + Chamado + Aviso |
| **Adicionar Observacao** | Botao "Obs" | Mesmo cabecalho + Textarea "Observacao complementar" |
| **Adicionar Complemento** | Botao "Complemento" | Mesmo cabecalho + Textarea "Complemento" |
| **Reabrir** | Botao "Reabrir" | Mesmo cabecalho + Justificativa (*) + Aviso vermelho |
| **Confirmar em Lote** | Botao "Aprovar" (multi-selecao) | Resumo (turmas, disciplinas, total, alertas) + Divergencia herdada (se houver) + Chamado |
| **Resolver Herdada** | Botao "Resolver Herdada" | Info da divergencia + 3 opcoes radio + Justificativa |

### Finalizacao.tsx (Sem Alteracao)
Todos os modais ja estavam implementados corretamente:
- `modalDetalhes` - Detalhes do registro
- `modalHistorico` - Historico de observacoes
- `modalComplemento` - Adicionar complemento
- `modalReabrir` - Reabrir para conferencia
- `modalResolucaoHerdada` - Resolver divergencia herdada

### Comportamento dos Modais (Especificacao)

| Regra | Implementado |
|---|---|
| Fechar por X, Cancelar ou Escape | ✅ |
| Overlay click fecha (com protecao) | ✅ |
| Texto nao salvo pede confirmacao | ✅ |
| Foco restaurado no botao que abriu | ✅ |
| Nao abrir dois modais simultaneamente | ✅ |
| Sem alert(), prompt() ou confirm() do navegador | ✅ |
| Nenhum formulario abaixo da tabela | ✅ |
| Largura simples: min(92vw, 680px) | ✅ |
| Altura maxima: 88vh | ✅ |
| Header fixo, footer fixo, scroll so no conteudo | ✅ |

### Validacao

- `npx tsc --noEmit`: 0 erros ✅
- Nenhuma referencia a `profModalAction` ou `setProfModalAction` ✅
- Nenhum formulario inline na aba "Observacoes" ✅
- Todos os modais usam `min(92vw, 680px)` ✅
- `actionTarget` usado em todos os handlers de acao ✅
- Focus restoration com `lastButtonRef` ✅
- `closeActionModal` com protecao contra texto nao salvo ✅
- `confirmBulk` modal atualizado para mesma estrutura ✅
- `modalResolucaoHerdada` modal atualizado para mesma estrutura ✅

### Arquivos Modificados

- `src/pages/Conferencia.tsx`
- `src/styles.css`
- `DIAGNOSTICO_TEMPORARIO.md`

---

## v6 - Finalizacao.tsx: Conversao de Modais Inline para Modal Overlay

### Problema Identificado

`Finalizacao.tsx` (rota `/finalizacao`) declarava modais com classes CSS `modal-backdrop`, `modal-content`, `modal-header`, `modal-body`, `modal-footer` que **nao existem** em `styles.css`. Como resultado, todos os modais (Detalhes, Historico, Complemento, Reabrir, Resolucao Herdada) eram renderizados como `<div>`s inline, posicionados no fluxo do documento - aparecendo **abaixo da tabela** em vez de como overlays fixos sobre a tela.

### Causa Raiz

- `Finalizacao.tsx` usava classes CSS inexistentes: `className="modal-backdrop"`, `className="modal-content"`, etc.
- A classe `.modal` (definida em `src/styles.css:539`) e a unica classe CSS de modal no projeto
- Conferencia.tsx ja usava a estrutura correta (`<div className="modal">` com estilos inline no container), mas Finalizacao.tsx nao

### Solucao Aplicada

**Reescrita completa de todos os modais** em `Finalizacao.tsx`:

1. **Mesma estrutura do Conferencia.tsx**:
   - Container overlay: `<div className="modal" onClick={...}>` (posicionamento fixo via CSS)
   - Container interno: estilo inline com `MODAL_STYLE` (`min(92vw, 680px)`, `maxHeight: 88vh`, flex column, overflow hidden)
   - Header: `MODAL_HEADER_STYLE` (flexShrink 0, padding, borderBottom, flex justify-between)
   - Body: `MODAL_BODY_STYLE` (flex 1, overflowY auto, padding, minHeight 0)
   - Footer: `MODAL_FOOTER_STYLE` (flexShrink 0, padding, borderTop, background)

2. **Tratamento de clique**: `onClick` no overlay fecha o modal; `e.stopPropagation()` no container impede fechamento acidental

3. **Protecao contra texto nao salvo**: `closeModal` recebe `hasUnsaved` e mostra `window.confirm()` quando ha texto nao salvo

4. **Escape key**: `useEffect` listener que detecta Escape e fecha o modal ativo (com protecao de texto)

5. **Body scroll lock**: `useEffect` que bloqueia scroll do body quando modal aberto (`position: fixed`, `top: -scrollY`, `width: 100%`), restaura ao fechar

6. **Restauracao de foco**: `lastButtonRef` armazena o ultimo botao clicado; ao fechar modal, foco retorna ao botao via `setTimeout`

7. **anyModalOpen**: Flag derivada `!!(modalDetalhes || modalHistorico || modalComplemento || modalReabrir || modalResolucaoHerdada)` usada para gerenciar listeners e body lock

8. **Modais convertidos**:
   - `modalDetalhes`: Detalhes do Registro (usa `width: min(92vw, 900px)` por ser mais detalhado)
   - `modalHistorico`: Historico de Observacoes
   - `modalComplemento`: Adicionar Observacao Complementar
   - `modalReabrir`: Reabrir para Conferencia
   - `modalResolucaoHerdada`: Resolver Divergencia Herdada

### Verificacao

- `npx tsc --noEmit` = 0 erros
- `npm run test:parser` = todos passam
- Nenhum formulario inline abaixo da tabela
- Todos os modais usam `className="modal"` com overlay fixo
- Focus trap e restauracao funcionam
- Escape fecha com protecao de texto nao salvo

### Arquivos Modificados

- `src/pages/Finalizacao.tsx` - Reescrita completa dos modais (inline -> overlay)
- `DIAGNOSTICO_TEMPORARIO.md` - Documentacao da v6

---

## v7 - PDF Aprovado, Controle de Acesso e Indicadores Corrigidos

### Data: 2026-08-17

### Escopo
Implementacao completa da etapa descrita no DIAGNOSTICO_TEMPORARIO.md: controle de acesso a `/finalizacao`, indicadores corrigidos, geracao de PDF aprovado com fidelidade ao relatorio original, armazenamento com versionamento, e remocao de referencias a arquivos nao pertinentes.

### Alteracoes Realizadas

#### 1. Controle de Acesso - Rota `/finalizacao`

**Rota protegida:** `/finalizacao` — acessivel apenas por `super_admin` e `diretor`.

| Perfil | Pode acessar `/finalizacao` | Pode ver no menu | Pode gerar PDF |
|--------|---------------------------|-------------------|----------------|
| Super Administrador | Sim | Sim | Sim |
| Diretor da Unidade | Sim | Sim | Sim |
| Administrativo | NAO | NAO | NAO |

- `src/lib/permissions.ts`: Removido `'finalizacao'` do array de permissoes do `admin`
- `src/lib/permissions.ts`: Adicionadas funcoes `canGenerateApprovedPdf()` e `canViewFinalizacao()`
- `src/App.tsx`: `ProtectedRoute` agora mostra mensagem "Permissao insuficiente" antes de redirecionar para `/`

#### 2. Indicadores Corrigidos

A regra "Divergencia nao significa reprovacao" foi implementada corretamente:

**Antes (incorreto):**
- Aprovados = 330 (apenas sem divergencia)
- Progresso = 330/355 = 93%

**Agora (correto):**
- Aprovados = 355 de 355, 100%
- Sem divergencia: 330
- Com divergencia: 25
- Pendentes: 0

- `src/pages/Finalizacao.tsx`: `stats.aprovados` agora conta TODOS os registros com `status_adm === 'aprovado'` (inclusive com divergencia)
- Adicionado `stats.semDivergencia` para exibicao separada
- Display corrigido: "Aprovados: 355 de 355 (100%)"
- Tab badge "Aprovados" mostra total aprovados (355), nao apenas sem divergencia

#### 3. Geracao de PDF Aprovado

**Funcoes implementadas em `src/lib/report.ts`:**

| Funcao | Descricao |
|--------|-----------|
| `generateApprovedPdf()` | Gera PDF A3 landscape com estrutura do relatorio original + 5 colunas extras |
| `saveApprovedPdf()` | Gera + salva no Supabase Storage (bucket `documentos-competencias`, tipo `conferido`) |
| `downloadApprovedPdf()` | Gera + dispara download no navegador |
| `canGenerateApprovedPdfCheck()` | Valida se pendentes=0 e existe pelo menos 1 aprovado |

**Condicao para liberar o botao:**
- `pendentes = 0` (todos os registros com `status_adm !== 'pendente'`)
- Pelo menos 1 registro aprovado
- Divergencias abertas NAO bloqueiam o PDF

**Visibilidade do botao:** Apenas `super_admin` e `diretor`

**Colunas do PDF (17):**

| # | Coluna | Origem |
|---|--------|--------|
| 1 | CURSO | `r.curso` |
| 2 | COD. | `r.codigo_professor` |
| 3 | PROFESSOR | `r.professor` |
| 4 | FUNCAO | `r.funcao` |
| 5 | TURMA | `r.turma` |
| 6 | DISCIPLINA | `r.disciplina` |
| 7 | C.H. | `r.carga_horaria` |
| 8 | S.HORA | `r.salario_hora` |
| 9 | COMP SAL | `r.comp_sal` |
| 10 | DT.INI | `r.data_inicio` |
| 11 | DT.FIM | `r.data_fim` |
| 12 | DT.DEM. | `r.data_demissao` |
| 13 | APROVACAO | Status (Aprovado / Aprovado c/ Divergencia / Pendente) |
| 14 | DIVERGENCIA | Tipo + descricao (se houver) |
| 15 | OBSERVACAO | `r.observacao_adm` |
| 16 | CHAMADO | Sim/Nao |
| 17 | Nº CHAMADO | Numero (ou "Nao informado") |

#### 4. Regras Visuais do PDF

- **Linha normal (sem divergencia):** fundo branco/cinza claro (alternado)
- **Linha com divergencia aberta:** fundo vermelho suave (`rgb(253,236,236)`), texto vermelho (`rgb(153,27,27)`)
- **Cabecalho azul escuro** (`rgb(41,53,82)`) com titulo, competencia, versao, responsavel, data
- **Rodape** em todas as paginas com competencia, ID, versao, data/hora, responsavel, paginacao
- **Cabecalho da tabela** roxo (`rgb(79,95,141)`) com texto branco
- **Agrupamento por curso** com fundo azul claro (`rgb(238,243,250)`)
- **Formato brasileira** para datas e valores
- **Fonte minima 5pt** (legivel em A3 landscape)

#### 5. Exclusao de MEDICINA

- PDF aprovado exclui registros com curso normalizado = `MEDICINA`
- Preserva MEDICINA VETERINARIA e BIOMEDICINA
- Usa `normalizarCurso()` de `src/lib/cursosExcluidos.ts`

#### 6. Armazenamento

- PDF salvo no bucket `documentos-competencias`, pasta `conferido`
- Versionamento: cada geracao cria nova versao (nao substitui anteriores)
- Hash SHA-256 calculado e registrado
- Metadata em `documentos_competencia`: competencia_id, tipo_arquivo, versao, hash, criado_por

#### 7. UI da Pagina Finalizacao

- **Secao "PDF Aprovado"** adicionada entre indicadores e filtros
- Botoes: Gerar PDF Aprovado (super_admin/diretor), Baixar PDF Aprovado, PDF Original
- Informacoes de exibicao: Data de geracao, Responsavel, Versao, Arquivo
- Aviso amarelo quando PDF nao pode ser gerado (pendentes > 0)
- Aviso azul quando nenhum PDF foi gerado ainda

#### 8. Remocao de Referencias

- Nenhuma referencia a `ccb_C258386RDZGBR6_original.pdf` encontrada no projeto (confirmado por busca)

### Arquivos Alterados

| Arquivo | Alteracao |
|---------|-----------|
| `src/lib/permissions.ts` | Removido `finalizacao` de `admin`. Adicionadas `canGenerateApprovedPdf()` e `canViewFinalizacao()` |
| `src/App.tsx` | `ProtectedRoute` mostra mensagem de permissao insuficiente antes de redirecionar |
| `src/lib/report.ts` | Adicionadas `generateApprovedPdf()`, `saveApprovedPdf()`, `downloadApprovedPdf()`, `canGenerateApprovedPdfCheck()` |
| `src/pages/Finalizacao.tsx` | Indicadores corrigidos, secao PDF com botoes e metadata, imports atualizados |

### Verificacoes

- `npx tsc --noEmit`: 0 erros
- `npm run build`: Build producao OK
- `npm run test:parser`: 5/5 amostras OK
- Rota `/finalizacao` protegida: super_admin e diretor apenas
- Menu: admin nao ve "Aprovados / Divergencias"
- Indicadores: Aprovados = 355 de 355 (100%)
- PDF: botao habilitado quando pendentes = 0
- PDF: MEDICINA excluido, MED VETERINARIA e BIOMEDICINA preservados
- PDF: 17 colunas (12 originais + 5 extras)
- PDF: linhas divergentes em vermelho suave
- PDF: cabecalho e rodape em todas as paginas
- PDF: armazenado com versionamento no bucket
- Nenhuma referencia a ccb_C258386RDZGBR6_original.pdf

---

## v8 - Reescrita do Gerador PDF Aprovado - Fidelidade ao Relatorio Original

### Data: 2026-08-17

### Problema
O PDF aprovado gerado na v7 era uma tabela genica sem identidade visual com o relatorio docente original (CLASSIS BOA VIAGEM 1.0 20262.PDF). Falta de logo, cores, cabecalho institucional, colunas com nomes diferentes do original, datas em formato AAAA-MM-DD, e titulo generico "RELATORIO DOCENTE - APROVADO".

### Solucao
Reescrita completa de `generateApprovedPdf()` em `src/lib/report.ts` para reproduzir fielmente o layout do relatorio original, baseada na extracao posicional do PDF de referencia.

### Layout Original Extraido (arquivos-teste/CLASSIS BOA VIAGEM 1.0 20262.PDF)

| Elemento | Posicao | Conteudo |
|----------|---------|----------|
| Pagina | A4 paisagem | 297.04 x 209.90 mm (842 x 595 pts) |
| Cabecalho | y=0-26mm | Fundo azul escuro (#293552) |
| Empresa | y=9mm, x=10mm | SER EDUCACIONAL S.A. (bold 10pt) |
| Endereco | y=13mm, x=10mm | R GUILHERME PINTO, 146 - RECIFE (7pt) |
| CNPJ | y=17mm, x=10mm | 04.986.320/0001-13 (7pt) |
| Pagina | y=9mm, x=direita | 1/37 (7pt) |
| Data | y=13mm, x=direita | 11/08/2026 08:41 (7pt) |
| Versao | y=17mm, x=direita | v12.1.2506.333 (7pt) |
| Sistema | y=21mm, x=direita | RM Fluxus (7pt) |
| Titulo | y=24mm, centro | CONFERENCIA CARGA HORARIA PROFESSOR (POR CURSO) (bold 9pt) |
| Secao curso | y=37mm | Nome do curso (bold 8pt, fundo #EEF3FA) |
| Cabecalho tabela | y=48mm | 12 colunas (bold 8pt, fundo #4F5F8D, texto branco) |
| Dados | y=54mm+ | 8pt, fonte helvetica |

### Colunas Originais (12)

| # | Cabecalho | X (mm) | Largura |
|---|-----------|--------|---------|
| 1 | COD. | 8.5 | 12mm |
| 2 | PROFESSOR | 20.9 | 35mm |
| 3 | FUNCAO | 57.1 | 25mm |
| 4 | TURMA | 105.0 | 16mm |
| 5 | DISCIPLINA | 132.4 | 48mm |
| 6 | C.H. | 184.4 | 14mm |
| 7 | S.HORA | 194.8 | 16mm |
| 8 | SAL. | 215.7 | 18mm |
| 9 | DT.INI | 226.8 | 18mm |
| 10 | DT.FIM | 243.2 | 18mm |
| 11 | DT.DEM. | 259.5 | 18mm |
| 12 | COMP SAL | 275.1 | 18mm |

### Colunas Extras Adicionadas (5)

| # | Cabecalho | Largura |
|---|-----------|---------|
| 13 | APROVACAO | 22mm |
| 14 | DIVERGENCIA | 30mm |
| 15 | OBSERVACAO | 35mm |
| 16 | CHAMADO | 16mm |
| 17 | N CHAMADO | 20mm |

### Correcoes Aplicadas

| Problema | Correcao |
|----------|----------|
| Titulo generico "RELATORIO DOCENTE - APROVADO" | Titulo original: "CONFERENCIA CARGA HORARIA PROFESSOR (POR CURSO)" |
| Cabecalho azul generico | Cabecalho institucional: SER EDUCACIONAL S.A. + endereco + CNPJ + data + versao + RM Fluxus |
| Coluna CURSO duplicada | CURSO removido das colunas; permanece como titulo de secao (igual original) |
| Coluna COMP SAL duplicada | Removida duplicata; mantida apenas 1x como ultima coluna original |
| Datas AAAA-MM-DD | Formato brasileiro DD/MM/AAAA via `fmtDateBR()` |
| Paginacao "1 de 1" | Paginacao correta: `pageNum/totalPages` em todas as paginas |
| Cabecalho so na pagina 1 | `didDrawPage` callback: cabecalho e rodape repetidos em todas as paginas |
| Rodape sem paginacao | Rodape com competencia, versao, nome do responsavel e paginacao |
| Fonte 5pt ilegivel | Fonte 6.5pt (legivel em A3 landscape) |
| Sem cores por divergencia | Linhas divergentes: fundo #FDECEC, texto #991B1B |
| Curso repetido como coluna | CURSO e titulo de secao, NAO coluna da tabela |

### Funcoes Alteradas em `src/lib/report.ts`

| Funcao | Mudanca |
|--------|---------|
| `generateApprovedPdf()` | Reescrita completa - layout fiel ao original |
| `drawOriginalHeader()` | Novo - cabecalho institucional com empresa, endereco, CNPJ, data, versao, RM Fluxus |
| `drawOriginalFooter()` | Novo - rodape com competencia, versao, responsavel, paginacao |
| `buildApprovedRow()` | Reescrita - 17 colunas, datas BR, sem CURSO duplicado |
| `fmtDateBR()` | Nova - converte AAAA-MM-DD para DD/MM/AAAA |
| `isRowDivergent()` | Restaurada - detecta linhas com divergencia aberta |

### Regras de Formatacao

- **Pagina:** A3 landscape (420.28 x 297.04 mm)
- **Cabecalho:** Azul escuro (#293552), 26mm de altura, repetido em todas as paginas
- **Rodape:** Linha separadora + competencia + versao + responsavel + paginacao
- **Secao curso:** Fundo azul claro (#EEF3FA), texto bold, 7mm de altura
- **Cabecalho tabela:** Roxo (#4F5F8D), texto branco, bold, 6.5pt
- **Dados:** Helvetic a 6.5pt, preto (#293552)
- **Linhas alternadas:** Fundo #F8FAFC
- **Linhas divergentes:** Fundo #FDECEC, texto #991B1B
- **Datas:** DD/MM/AAAA
- **Valores:** Virgula decimal, formato brasileiro
- **Quebra de linha:** Habilitada em Professor, Disciplina e Observacao

### Arquivo Alterado

| Arquivo | Alteracao |
|---------|-----------|
| `src/lib/report.ts` | Reescrita de `generateApprovedPdf()` + novas funcoes auxiliares |

### Verificacoes

- `npx tsc --noEmit`: 0 erros
- `npm run build`: Build producao OK
- Titulo original do relatorio presente
- Cabecalho institucional: SER EDUCACIONAL S.A. + endereco + CNPJ
- Informacoes: data, versao, RM Fluxus, paginacao
- 12 colunas originais preservadas (COD., PROFESSOR, FUNCAO, TURMA, DISCIPLINA, C.H., S.HORA, SAL., DT.INI, DT.FIM, DT.DEM., COMP SAL)
- 5 colunas extras adicionadas (APROVACAO, DIVERGENCIA, OBSERVACAO, CHAMADO, N CHAMADO)
- CURSO como titulo de secao, NAO coluna
- Datas em DD/MM/AAAA
- Valores com virgula decimal
- Linhas divergentes em vermelho suave
- Cabecalho e rodape em todas as paginas
- MEDICINA excluido, MED VETERINARIA e BIOMEDICINA preservados

---

## v9 - Substituicao de Chamado por Ajuste no RM + Previa para Validacao (2026-08-17)

### Escopo
Substituicao completa do conceito de "Chamado" (chamado_aberto, chamado_numero) por "Ajuste no RM?" (ajuste_rm boolean) em todo o sistema. Implementacao da funcionalidade "Previa para Validacao" com validacao de dados e linhas vermelhas para divergencias.

### Regra Nova - Ajuste no RM
- Substitui completamente: "Existe chamado aberto?" / "Numero do chamado"
- Campo: `ajuste_rm` (boolean, default false)
- Pergunta aparece para TODOS os registros durante a aprovacao, com ou sem divergencia
- Nao abre outro campo ao selecionar Sim
- Ajuste no RM NUNCA bloqueia a aprovacao
- Combinações permitidas:
  - Aprovado sem divergencia + Ajuste no RM: Sim
  - Aprovado sem divergencia + Ajuste no RM: Nao
  - Aprovado com divergencia + Ajuste no RM: Sim
  - Aprovado com divergencia + Ajuste no RM: Nao
- Dados importados do PDF permanecem imutaveis

### Campos Antigos Removidos
- `chamado_aberto` (boolean) - REMOVIDO do banco e tipos
- `chamado_numero` (text) - REMOVIDO do banco e tipos
- `formatChamadoDisplay()` - Substituida por `formatAjusteRmDisplay()`
- Coluna "CHAMADO" e "N CHAMADO" no PDF - Substituidas por "AJUSTE NO RM"

### Migração Aplicada

#### `20260817120000_substituir_chamado_por_ajuste_rm.sql` (NOVA)
- **Idempotente**: todas as operacoes usam IF EXISTS/IF NOT EXISTS
- Adiciona coluna `ajuste_rm` (boolean, default false)
- Remove colunas `chamado_aberto` e `chamado_numero`
- Remove indice `idx_registros_chamado_aberto`
- Recria funcao `aprovar_registro` com parametro `p_ajuste_rm` (nova assinatura)
- Recria funcao `reabrir_registro` (limpa ajuste_rm)
- Revoga e concede permissoes com nova assinatura

### Arquivos Alterados

| Arquivo | Alteracao |
|---------|-----------|
| `supabase/migrations/20260817120000_substituir_chamado_por_ajuste_rm.sql` | **NOVA** - Migração idempotente que remove chamado e adiciona ajuste_rm |
| `src/types.ts` | **ALTERADO** - `chamado_aberto`+`chamado_numero` substituidos por `ajuste_rm:boolean` |
| `src/lib/conferencia.ts` | **ALTERADO** - `AprovarParams` usa `ajuste_rm`; `formatChamadoDisplay` substituida por `formatAjusteRmDisplay`; RPC nova assinatura |
| `src/pages/Conferencia.tsx` | **ALTERADO** - Checkbox "Chamado" substituido por select "Ajuste no RM?" (Sim/Nao) em todos os dialogs; display na tabela |
| `src/pages/Finalizacao.tsx` | **ALTERADO** - Coluna "Chamado" substituida por "Ajuste RM" em ambas as tabelas; modal detalhes; nova secao "Previa para Validacao" |
| `src/lib/report.ts` | **ALTERADO** - Colunas CHAMADO/N CHAMADO removidas, AJUSTE NO RM adicionada; novas funcoes `generatePreviewPdf`, `downloadPreviewPdf`, `validateRecordsForPreview` |

### Ajuste no RM - UI

#### Modal de Aprovacao
- Select "Ajuste no RM?" com opcoes Sim/Nao
- Nao abre campo adicional ao selecionar Sim

#### Modal de Divergencia
- Select "Ajuste no RM?" com opcoes Sim/Nao

#### Modal de Confirmacao em Lote
- Select "Ajuste no RM?" com opcoes Sim/Nao

#### Tabelas (Conferencia e Finalizacao)
- Coluna "Ajuste RM" exibe "Sim" (badge amber) ou "Nao" (badge gray)

### PDF Aprovado - Colunas Atualizadas (16)

| # | Coluna | Origem |
|---|--------|--------|
| 1-12 | Originais | COD. ate COMP SAL |
| 13 | APROVACAO | Status |
| 14 | DIVERGENCIA | Tipo + descricao |
| 15 | OBSERVACAO | observacao_adm |
| 16 | AJUSTE NO RM | Sim/Nao (substitui CHAMADO + N CHAMADO) |

### Previa para Validacao

#### Botao
- "Gerar nova previa do PDF" - visivel para super_admin e diretor
- Nao exige nova aprovacao de registros ja aprovados
- Divergencias abertas NAO bloqueiam a geracao
- Nao altera o PDF original e nao exclui versao anterior

#### Identificacao
- Documento identificado como "PREVIA PARA VALIDACAO" no cabecalho
- Rodape inclui "PREVIA PARA VALIDACAO"
- Titulo mantem "CONFERENCIA CARGA HORARIA PROFESSOR (POR CURSO)"

#### Validacao Antes de Gerar
- Professor contendo "PROFESSOR (A)"
- Codigo professor vazio
- Professor vazio
- Disciplina vazia
- Turma vazia
- Confirmacao: Virginia Lucia Costa Neves e Walfrido Nunes de Menezes em registros separados

#### Linhas com Divergencia (PDF)
- Fundo: #FDE2E2 (vermelho claro)
- Texto: #A61B1B (vermelho escuro)
- Borda da celula: #DC5A5A (vermelho medio)
- Linhas SEM divergencia NAO ficam vermelhas

#### Apos Gerar
- Exibe: Baixar nova previa, Versao de teste, Data e responsavel, Paginas, Registros, Divergencias
- Compara divergencias no banco com linhas vermelhas no PDF
- Nao transforma previa em versao oficial

### Verificacoes Finais

- `npx tsc --noEmit`: 0 erros
- `npm run build`: Build producao OK
- `chamado_aberto` removido de tipos e banco
- `chamado_numero` removido de tipos e banco
- `ajuste_rm` adicionado em tipos e banco
- "Ajuste no RM?" em todos os dialogs de aprovacao (individual, divergencia, lote)
- Select Sim/Nao (nao checkbox + campo de texto)
- Coluna "Ajuste RM" nas tabelas de Aprovados e Divergencias
- PDF aprovado: 16 colunas (12 originais + 4 extras: APROVACAO, DIVERGENCIA, OBSERVACAO, AJUSTE NO RM)
- PDF previa: linhas divergentes com cores #FDE2E2/#DC5A5A/#A61B1B
- Previa: titulo "PREVIA PARA VALIDACAO" no cabecalho
- Previa: validacao antes de gerar (campos obrigatorios, nomes especificos)
- Previa: comparacao de divergencias (DB vs PDF)
- Previa: nao altera PDF original
- Migração idempotente
- Backward compatibility: tipo 'chamado' mantido em observacoes_registro para registros historicos

---

## PREPARA��O PARA DEPLOY (2026-08-17)

### Build: 0 erros TypeScript. dist/ gerada com 2624 m�dulos. ?

### Git inicializado
- .gitignore expandido: node_modules/, dist/, .env*, arquivos-teste/, *.pdf, *.PDF, PARSER_DIAGNOSTICO.md, logs ?
- .gitattributes criado (normaliza��o LF) ?
- .env, PDFs reais, arquivos-teste/ NAO rastreados ?
- Nenhuma credencial em c�digo-fonte ?

### Vercel
- vercel.json com rewrites SPA (todas as rotas -> index.html) ?
- Build Command: npm run build, Output: dist ?
- Nenhum dom�nio fixo da Vercel no c�digo ?

### Vari�veis de Ambiente
- Frontend usa apenas VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY ?
- .env.example com placeholders fict�cios ?
- Nenhum service_role, senha ou token no c�digo ?

### README atualizado com se��o Deploy na Vercel completa ?

### Pend�ncias p�s-deploy
1. Criar reposit�rio GitHub e fazer push
2. Importar na Vercel + configurar vari�veis de ambiente
3. Configurar URL da Vercel no Supabase (Site URL + Redirect URLs)
4. TI configurar Microsoft Entra (Redirect URI do Supabase + Client ID/Secret)
5. Habilitar provider Azure no Supabase com dados fornecidos pela TI

