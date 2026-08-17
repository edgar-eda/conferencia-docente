import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PDF_PATH = resolve(__dirname, 'arquivos-teste', 'CLASSIS BOA VIAGEM 1.0 20262.PDF');

const COL_RANGES = [
  { name: 'cod', min: 19, max: 41 },
  { name: 'professor', min: 41, max: 160 },
  { name: 'funcao', min: 160, max: 268 },
  { name: 'turma', min: 268, max: 337 },
  { name: 'disciplina', min: 337, max: 449 },
  { name: 'ch', min: 449, max: 537 },
  { name: 'sh', min: 537, max: 582 },
  { name: 'sal', min: 582, max: 627 },
  { name: 'dt_ini', min: 627, max: 666 },
  { name: 'dt_fim', min: 666, max: 713 },
  { name: 'dt_dem', min: 713, max: 758 },
  { name: 'comp', min: 758, max: 826 },
];

const FIL_RE = /^(?:FIL-?\d+|F\d{2,5})$/i;
const MONEY_RE = /\b\d{1,3}(?:\.\d{3})*,\d{2}\b/g;
const DATE_RE = /\b\d{2}\/\d{2}\/\d{4}\b/g;

const HEADER_KEYWORDS = ['COD.', 'COD', 'PROFESSOR', 'FUNCAO', 'FUNÇÃO', 'TURMA', 'DISCIPLINA', 'C.H.', 'S.HORA', 'S.HORA', 'SAL.', 'DT.INI', 'DT.INI', 'DT.FIM', 'DT.FIM', 'DT.DEM', 'DT.DEM.', 'COMP', 'SAL', 'COMP SAL', 'CARGA', 'DT.INÍCIO', 'DT.INICIO'];
const SKIP_WORDS = ['CONFERENCIA', 'CARGA HORARIA', 'RELATORIO', 'SISTEMA', 'RM', 'FLUXUS', 'SER', 'EDUCACIONAL', 'EMPRESA', 'CNPJ', 'IE', 'MATRIZ', 'FILIAL', 'COMPETENCIA', 'PERIODO', 'DATA', 'EMISSAO', 'HOJE', 'PAGINA', 'RESPONSAVEL', 'AUXILIAR', 'DIRETOR', 'ADMINISTRATIVO', 'COORDENADOR', 'GERENTE', 'SUPERINTENDENTE', 'PRESIDENTE'];

function assignToColumn(x) {
  for (const col of COL_RANGES) {
    if (x >= col.min && x < col.max) return col.name;
  }
  if (x < 19) return 'cod';
  if (x >= 826) return 'comp';
  return 'other';
}

function isHeaderCode(s) {
  const u = s.toUpperCase().trim();
  return HEADER_KEYWORDS.some(k => u === k || u.startsWith(k));
}

function isSkipWord(s) {
  const u = s.toUpperCase().trim();
  return SKIP_WORDS.some(k => { const re = new RegExp('\\b' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b'); return re.test(u); }) || /^\d+$/.test(u) || /^[\d.,]+$/.test(u);
}

function groupByY(items, threshold = 4) {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const groups = [];
  let currentGroup = [];
  let lastY = sorted[0]?.y ?? 0;
  for (const it of sorted) {
    if (Math.abs(it.y - lastY) > threshold) {
      if (currentGroup.length > 0) groups.push(currentGroup);
      currentGroup = [it];
      lastY = it.y;
    } else {
      currentGroup.push(it);
    }
  }
  if (currentGroup.length > 0) groups.push(currentGroup);
  return groups;
}

function isCourseTitle(items) {
  if (items.length !== 1) return false;
  const it = items[0];
  const u = it.s.toUpperCase().trim();
  if (u.length < 3 || u.length > 80) return false;
  if (!/^[A-ZÁÉÍÓÚÂÊÔÃÕÇ\s]{3,}$/.test(u)) return false;
  if (isSkipWord(u)) return false;
  if (isHeaderCode(u)) return false;
  if (Math.abs(it.x - 34) > 20) return false;
  return true;
}

function isHeaderLine(items) {
  const texts = items.map(i => i.s.toUpperCase().trim());
  const hasCod = texts.some(t => t === 'COD.' || t === 'COD');
  const hasProf = texts.some(t => t === 'PROFESSOR');
  const hasDisc = texts.some(t => t === 'DISCIPLINA');
  return hasCod && hasProf && hasDisc;
}

function isPageHeader(items) {
  const text = items.map(i => i.s.toUpperCase()).join(' ');
  if (/PAGINA|PAGE|FOLHA|FL\b/.test(text)) return true;
  if (/(?:AUXILIAR|DIRETOR|COORDENADOR|GERENTE|SUPERINTENDENTE)/.test(text)) return true;
  if (text.includes('SER EDUCACIONAL')) return true;
  if (text.includes('R GUILHERME PINTO')) return true;
  if (/CNPJ|^\d{2}\.\d{3}\.\d{3}/.test(text)) return true;
  if (text.includes('CONFERENCIA CARGA HORARIA')) return true;
  if (text.includes('SISTEMA:') || text.includes('RM FLUXUS')) return true;
  if (text.includes('VERSAO:') || text.includes('CODIGO:')) return true;
  if (text.includes('DATA:') && text.includes('HORA')) return true;
  return false;
}

function hasFilCode(items) {
  return items.some(i => FIL_RE.test(i.s.trim()));
}

function parseProfessorFuncao(rawProf, rawFunc) {
  let professor = rawProf.trim();
  let funcao = rawFunc.trim();
  if (!funcao && professor.toUpperCase().includes('PROFESSOR')) {
    const idx = professor.toUpperCase().indexOf('PROFESSOR');
    funcao = professor.substring(idx).trim();
    professor = professor.substring(0, idx).trim();
  }
  return { professor, funcao };
}

function money(s) {
  if (!s) return null;
  const cleaned = s.replace(/\./g, '').replace(',', '.');
  const n = Number(cleaned);
  return isNaN(n) ? null : n;
}

function parseDate(s) {
  if (!s) return null;
  const m = s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function extractPage(items, pageNum, cursoAtual) {
  const rows = [];
  let curso = cursoAtual;
  let hasError = false;
  const groups = groupByY(items);
  let pendingRow = null;

  for (const group of groups) {
    const sorted = [...group].sort((a, b) => a.x - b.x);
    if (isPageHeader(sorted)) continue;
    if (isHeaderLine(sorted)) continue;
    if (isCourseTitle(sorted)) {
      curso = sorted.map(i => i.s).join(' ').trim();
      continue;
    }
    const upperText = sorted.map(i => i.s.toUpperCase()).join(' ');
    if (isSkipWord(upperText) && sorted.length <= 2) continue;

    const hasFil = hasFilCode(sorted);

    if (!hasFil) {
      if (pendingRow) {
        for (const it of sorted) {
          const col = assignToColumn(it.x);
          if (col === 'professor') {
            pendingRow.professor = pendingRow.professor ? pendingRow.professor + ' ' + it.s.trim() : it.s.trim();
          } else if (col === 'disciplina') {
            pendingRow.disciplina = pendingRow.disciplina ? pendingRow.disciplina + ' ' + it.s.trim() : it.s.trim();
          } else if (col === 'funcao') {
            pendingRow.funcao = pendingRow.funcao ? pendingRow.funcao + ' ' + it.s.trim() : it.s.trim();
          }
        }
        const issues = [];
        if (!pendingRow.codigo_professor) issues.push('Codigo');
        if (!pendingRow.professor) issues.push('Professor');
        if (!pendingRow.disciplina) issues.push('Disciplina');
        if (!pendingRow.turma) issues.push('Turma');
        pendingRow._valid = issues.length === 0;
        pendingRow._issues = issues;
      }
      continue;
    }

    const colData = new Map();
    for (const it of sorted) {
      const col = assignToColumn(it.x);
      if (col === 'other') continue;
      const arr = colData.get(col) || [];
      arr.push(it.s);
      colData.set(col, arr);
    }

    const getCol = (name) => (colData.get(name) || []).join(' ').trim();

    const rawCod = getCol('cod');
    const rawProf = getCol('professor');
    const rawFunc = getCol('funcao');
    const rawTurma = getCol('turma');
    const rawDisc = getCol('disciplina');
    const rawCh = getCol('ch');
    const rawSh = getCol('sh');
    const rawSal = getCol('sal');
    const rawDtIni = getCol('dt_ini');
    const rawDtFim = getCol('dt_fim');
    const rawDtDem = getCol('dt_dem');
    const rawComp = getCol('comp');

    const codigo = rawCod.replace(/\s+/g, '').toUpperCase() || '';
    const { professor, funcao } = parseProfessorFuncao(rawProf, rawFunc);
    const turma = rawTurma.replace(/\s+/g, '').trim() || '';
    const disciplina = rawDisc.trim() || '';

    const chMatch = rawCh.match(MONEY_RE);
    const shMatch = rawSh.match(MONEY_RE);
    const salMatch = rawSal.match(MONEY_RE);
    const compMatch = rawComp.match(MONEY_RE);
    const dtIniMatch = rawDtIni.match(DATE_RE);
    const dtFimMatch = rawDtFim.match(DATE_RE);
    const dtDemMatch = rawDtDem.match(DATE_RE);

    if (pendingRow) {
      const issues = [];
      if (!pendingRow.codigo_professor) issues.push('Codigo');
      if (!pendingRow.professor) issues.push('Professor');
      if (!pendingRow.disciplina) issues.push('Disciplina');
      if (!pendingRow.turma) issues.push('Turma');
      pendingRow._valid = issues.length === 0;
      pendingRow._issues = issues;
      rows.push(pendingRow);
    }

    pendingRow = {
      curso,
      codigo_professor: codigo,
      professor,
      funcao,
      turma,
      disciplina,
      carga_horaria: chMatch ? money(chMatch[0]) : null,
      salario_hora: shMatch ? money(shMatch[0]) : null,
      comp_sal: compMatch ? money(compMatch[0]) : (salMatch ? money(salMatch[0]) : null),
      data_inicio: dtIniMatch ? parseDate(dtIniMatch[0]) : null,
      data_fim: dtFimMatch ? parseDate(dtFimMatch[0]) : null,
      data_demissao: dtDemMatch ? parseDate(dtDemMatch[0]) : null,
      _valid: true,
      _issues: [],
      _page: pageNum,
    };
  }

  if (pendingRow) {
    const issues = [];
    if (!pendingRow.codigo_professor) issues.push('Codigo');
    if (!pendingRow.professor) issues.push('Professor');
    if (!pendingRow.disciplina) issues.push('Disciplina');
    if (!pendingRow.turma) issues.push('Turma');
    pendingRow._valid = issues.length === 0;
    pendingRow._issues = issues;
    rows.push(pendingRow);
  }

  return { rows, cursoFinal: curso, hasError };
}

async function main() {
  console.log('=== TESTE DO PARSER PDF ===\n');
  console.log(`PDF: ${PDF_PATH}\n`);

  const buffer = readFileSync(PDF_PATH);
  const data = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const doc = await pdfjs.getDocument({ data }).promise;

  console.log(`Total de paginas: ${doc.numPages}\n`);

  const allRows = [];
  const cursosSet = new Set();
  const pagesWithErrors = [];
  let cursoAtual = '';

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const items = content.items
      .map(i => ({ s: String(i.str).trim(), x: i.transform[4], y: i.transform[5], w: i.width || 0, h: i.height || 0, page: p }))
      .filter(i => i.s.length > 0);

    if (!items.length) continue;

    const { rows, cursoFinal, hasError } = extractPage(items, p, cursoAtual);
    if (hasError) pagesWithErrors.push(p);
    cursoAtual = cursoFinal;
    rows.forEach(r => { if (r.curso) cursosSet.add(r.curso); });
    allRows.push(...rows);
  }

  const validCount = allRows.filter(r => r._valid).length;
  const reviewCount = allRows.filter(r => !r._valid).length;

  console.log('--- RESUMO ---');
  console.log(`Total de registros: ${allRows.length}`);
  console.log(`Cursos distintos: ${cursosSet.size}`);
  console.log(`Cursos: ${[...cursosSet].join(', ')}`);
  console.log(`Registros validos: ${validCount}`);
  console.log(`Registros para revisao: ${reviewCount}`);
  console.log(`Paginas com falha: ${pagesWithErrors.length > 0 ? pagesWithErrors.join(', ') : 'nenhuma'}`);
  console.log('');

  // Show first 3 records per page sample
  const samplePages = [1, 2, 13, 37];
  for (const sp of samplePages) {
    const pageRows = allRows.filter(r => r._page === sp);
    console.log(`--- PAGINA ${sp} (${pageRows.length} registros) ---`);
    for (let i = 0; i < Math.min(3, pageRows.length); i++) {
      const r = pageRows[i];
      console.log(`  [${r._valid ? 'OK' : 'REVISAO'}] Codigo=${r.codigo_professor} Prof=${r.professor} Func=${r.funcao} Turma=${r.turma}`);
      console.log(`           Disc=${r.disciplina} CH=${r.carga_horaria} Comp=${r.comp_sal} Inicio=${r.data_inicio} Fim=${r.data_fim}`);
      if (r._issues.length) console.log(`           Issues: ${r._issues.join(', ')}`);
    }
    if (pageRows.length > 3) console.log(`  ... e mais ${pageRows.length - 3} registros`);
    console.log('');
  }

  // Validate 5 mandatory samples
  console.log('=== VALIDACAO DAS 5 AMOSTRAS OBRIGATORIAS ===\n');
  let allPassed = true;

  // Sample 1: Page 1, first data row
  const p1rows = allRows.filter(r => r._page === 1);
  const s1 = p1rows[0];
  console.log('Amostra 1: Pagina 1, 1a linha de dados');
  if (s1) {
    const checks = [
      ['Curso', s1.curso, 'ADMINISTRAÇÃO'],
      ['Codigo', s1.codigo_professor, 'F3230'],
      ['Professor', s1.professor, 'BRENDA ALENCAR LISBOA DE AZEVEDO'],
      ['Funcao', s1.funcao, 'PROFESSOR (A) MESTRE'],
      ['Turma', s1.turma, 'BBV0020102GNA'],
      ['Disciplina', s1.disciplina, 'ATIVIDADES PRÁTICAS INTERDISCIPLINARES DE EXTENSÃO I (ADMINISTRAÇÃO)'],
      ['CH', String(s1.carga_horaria), '10.5'],
      ['SHora', String(s1.salario_hora), '38.74'],
      ['CompSal', String(s1.comp_sal), '406.77'],
      ['DtInicio', s1.data_inicio, '2026-08-01'],
      ['DtFim', s1.data_fim, '2027-01-31'],
    ];
    for (const [field, actual, expected] of checks) {
      const ok = actual === expected;
      console.log(`  ${ok ? 'OK' : 'FALHA'} ${field}: "${actual}" ${ok ? '==' : '!='} "${expected}"`);
      if (!ok) allPassed = false;
    }
  } else {
    console.log  ('  FALHA: Nenhum registro encontrado');
    allPassed = false;
  }
  console.log('');

  // Sample 2: Page 1, second data row (BRENDA's second record)
  const s2 = p1rows[1];
  console.log('Amostra 2: Pagina 1, 2a linha de dados');
  if (s2) {
    console.log(`  Codigo=${s2.codigo_professor} Prof=${s2.professor} Func=${s2.funcao}`);
    console.log(`  Turma=${s2.turma} Disc=${s2.disciplina}`);
    console.log(`  CH=${s2.carga_horaria} Comp=${s2.comp_sal}`);
    const ok2 = s2.codigo_professor === 'F3230' && s2.turma === 'BBV0020104NNA' && s2.professor.includes('BRENDA');
    console.log(`  ${ok2 ? 'OK' : 'FALHA'}: Codigo=F3230, Turma=BBV0020104NNA, Prof contains BRENDA`);
    if (!ok2) allPassed = false;
  } else {
    console.log('  FALHA: Nenhum registro');
    allPassed = false;
  }
  console.log('');

  // Sample 3: Page 2, first data row
  const p2rows = allRows.filter(r => r._page === 2);
  const s3 = p2rows[0];
  console.log('Amostra 3: Pagina 2, 1a linha de dados');
  if (s3) {
    console.log(`  Codigo=${s3.codigo_professor} Prof=${s3.professor} Turma=${s3.turma}`);
    console.log(`  Disc=${s3.disciplina} Curso=${s3.curso}`);
    const ok3 = s3.codigo_professor === 'FIL191008' && s3.curso === 'ANÁLISE E DESENVOLVIMENTO DE SISTEMAS';
    console.log(`  ${ok3 ? 'OK' : 'FALHA'}: Codigo=FIL191008, Curso=ANÁLISE E DESENVOLVIMENTO DE SISTEMAS`);
    if (!ok3) allPassed = false;
  } else {
    console.log('  FALHA: Nenhum registro');
    allPassed = false;
  }
  console.log('');

  // Sample 4: Page 13, first data row
  const p13rows = allRows.filter(r => r._page === 13);
  const s4 = p13rows[0];
  console.log('Amostra 4: Pagina 13, 1a linha de dados');
  if (s4) {
    console.log(`  Codigo=${s4.codigo_professor} Prof=${s4.professor} Turma=${s4.turma}`);
    console.log(`  Disc=${s4.disciplina} Curso=${s4.curso}`);
    const ok4 = s4.codigo_professor === 'F7021' && s4.curso === 'MEDICINA';
    console.log(`  ${ok4 ? 'OK' : 'FALHA'}: Codigo=F7021, Curso=MEDICINA`);
    if (!ok4) allPassed = false;
  } else {
    console.log('  FALHA: Nenhum registro');
    allPassed = false;
  }
  console.log('');

  // Sample 5: Page 37, last data row
  const p37rows = allRows.filter(r => r._page === 37);
  const s5 = p37rows[p37rows.length - 1];
  console.log('Amostra 5: Pagina 37, ultima linha de dados');
  if (s5) {
    console.log(`  Codigo=${s5.codigo_professor} Prof=${s5.professor} Turma=${s5.turma}`);
    console.log(`  Disc=${s5.disciplina} DtInicio=${s5.data_inicio} DtFim=${s5.data_fim}`);
    const ok5 = s5.codigo_professor === 'FIL191446' && s5.data_inicio === '2026-08-13';
    console.log(`  ${ok5 ? 'OK' : 'FALHA'}: Codigo=FIL191446, DtInicio=2026-08-13`);
    if (!ok5) allPassed = false;
  } else {
    console.log('  FALHA: Nenhum registro');
    allPassed = false;
  }
  console.log('');

  console.log(allPassed ? '=== TODAS AS AMOSTRAS PASSARAM ===' : '=== ALGUMAS AMOSTRAS FALHARAM ===');

  // Show records with issues
  if (reviewCount > 0) {
    console.log(`\n--- REGISTROS PARA REVISAO (${reviewCount}) ---`);
    const reviewRows = allRows.filter(r => !r._valid);
    for (const r of reviewRows.slice(0, 10)) {
      console.log(`  Pag${r._page}: Codigo=${r.codigo_professor} Prof=${r.professor} Issues=${r._issues.join(', ')}`);
    }
    if (reviewRows.length > 10) console.log(`  ... e mais ${reviewRows.length - 10}`);
  }
}

main().catch(err => {
  console.error('Erro:', err);
  process.exit(1);
});
