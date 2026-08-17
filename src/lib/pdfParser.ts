import * as pdfjs from 'pdfjs-dist';
pdfjs.GlobalWorkerOptions.workerSrc=new URL('pdfjs-dist/build/pdf.worker.mjs',import.meta.url).toString();

export type ParsedRow={
  curso:string;codigo_professor:string;professor:string;funcao:string;
  turma:string;disciplina:string;
  carga_horaria:number|null;salario_hora:number|null;comp_sal:number|null;
  data_inicio:string|null;data_fim:string|null;data_demissao:string|null;
  _valid:boolean;_issues:string[];_page:number;
};

export type ExtractionResult={
  rows:ParsedRow[];
  totalPages:number;
  totalRecords:number;
  cursos:string[];
  validCount:number;
  reviewCount:number;
  pagesWithErrors:number[];
  warnings:string[];
};

type TextItem={s:string;x:number;y:number;w:number;h:number;page:number};

const COL_RANGES:{name:string;min:number;max:number}[]=[
  {name:'cod',min:19,max:41},
  {name:'professor',min:41,max:160},
  {name:'funcao',min:160,max:268},
  {name:'turma',min:268,max:337},
  {name:'disciplina',min:337,max:449},
  {name:'ch',min:449,max:537},
  {name:'sh',min:537,max:582},
  {name:'sal',min:582,max:627},
  {name:'dt_ini',min:627,max:666},
  {name:'dt_fim',min:666,max:713},
  {name:'dt_dem',min:713,max:758},
  {name:'comp',min:758,max:826},
];

const FIL_RE=/^(?:FIL-?\d+|FL\d{4,6}|F\d{2,5})$/i;
const TURMA_RE=/^BBV/i;
const MONEY_RE=/\b\d{1,3}(?:\.\d{3})*,\d{2}\b/g;
const DATE_RE=/\b\d{2}\/\d{2}\/\d{4}\b/g;

const HEADER_KEYWORDS=['COD.','COD','PROFESSOR','FUNCAO','FUNÇÃO','TURMA','DISCIPLINA','C.H.','S.HORA','S.HORA','SAL.','DT.INI','DT.INI','DT.FIM','DT.FIM','DT.DEM','DT.DEM.','COMP','SAL','COMP SAL','CARGA','DT.INÍCIO','DT.INICIO'];
const SKIP_WORDS=['CONFERENCIA','CARGA HORARIA','RELATORIO','SISTEMA','RM','FLUXUS','SER','EDUCACIONAL','EMPRESA','CNPJ','IE','MATRIZ','FILIAL','COMPETENCIA','PERIODO','DATA','EMISSAO','HOJE','PAGINA','RESPONSAVEL','AUXILIAR','DIRETOR','ADMINISTRATIVO','COORDENADOR','GERENTE','SUPERINTENDENTE','PRESIDENTE'];
const PROFESSOR_ROLE_KEYWORDS=['PROFESSOR','DOUTOR','DOUTORA','MESTRE','ESPECIALISTA','ASSISTENTE','BACHAREL'];

function detectProfessorConcatenation(professor:string,funcao:string):{cleanedProfessor:string;extraRole:string}{
  if(!funcao&&professor.toUpperCase().includes('PROFESSOR')){
    const parts=professor.split(/\s+/);
    const roleIdx=parts.findIndex(p=>p.toUpperCase()==='PROFESSOR'||p.toUpperCase().startsWith('PROFESSOR'));
    if(roleIdx>0){
      const cleaned=parts.slice(0,roleIdx).join(' ').trim();
      const rolePart=parts.slice(roleIdx).join(' ').trim();
      return{cleanedProfessor:cleaned,extraRole:rolePart};
    }
  }
  return{cleanedProfessor:professor,extraRole:''};
}

function validateRecordFields(row:ParsedRow):string[]{
  const issues:string[]=[];
  if(!row.codigo_professor)issues.push('Codigo do professor nao identificado');
  if(!row.professor)issues.push('Professor nao identificado');
  if(!row.disciplina)issues.push('Disciplina nao identificada');
  if(!row.turma)issues.push('Turma nao identificada');
  if(row.professor){
    const wordCount=row.professor.split(/\s+/).length;
    if(wordCount>6)issues.push('Nome do professor muito longo - possivel concatenacao de registros');
  }
  if(row.disciplina){
    const wordCount=row.disciplina.split(/\s+/).length;
    if(wordCount>15)issues.push('Disciplina muito longa - possivel concatenacao de disciplinas');
  }
  return issues;
}

function isHeaderCode(s:string):boolean{
  const u=s.toUpperCase().trim();
  return HEADER_KEYWORDS.some(k=>u===k||u.startsWith(k));
}

function isSkipWord(s:string):boolean{
  const u=s.toUpperCase().trim();
  return SKIP_WORDS.some(k=>{const re=new RegExp('\\b'+k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b');return re.test(u);})||/^\d+$/.test(u)||/^[\d.,]+$/.test(u);
}

function assignToColumn(x:number):string{
  for(const col of COL_RANGES){
    if(x>=col.min&&x<col.max)return col.name;
  }
  if(x<19)return 'cod';
  if(x>=826)return 'comp';
  return 'other';
}

const money=(s?:string):number|null=>{
  if(!s)return null;
  const cleaned=s.replace(/\./g,'').replace(',','.');
  const n=Number(cleaned);
  return isNaN(n)?null:n;
};

const parseDate=(s?:string):string|null=>{
  if(!s)return null;
  const m=s.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if(!m)return null;
  return`${m[3]}-${m[2]}-${m[1]}`;
};

function groupByY(items:TextItem[],threshold=4):TextItem[][]{
  const sorted=[...items].sort((a,b)=>b.y-a.y||a.x-b.x);
  const groups:TextItem[][]=[];
  let currentGroup:TextItem[]=[];
  let lastY=sorted[0]?.y??0;

  for(const it of sorted){
    if(Math.abs(it.y-lastY)>threshold){
      if(currentGroup.length>0)groups.push(currentGroup);
      currentGroup=[it];
      lastY=it.y;
    }else{
      currentGroup.push(it);
    }
  }
  if(currentGroup.length>0)groups.push(currentGroup);
  return groups;
}

function isCourseTitle(items:TextItem[]):boolean{
  if(items.length!==1)return false;
  const it=items[0];
  const u=it.s.toUpperCase().trim();
  if(u.length<3||u.length>80)return false;
  if(!/^[A-ZÁÉÍÓÚÂÊÔÃÕÇ\s]{3,}$/.test(u))return false;
  if(isSkipWord(u))return false;
  if(isHeaderCode(u))return false;
  if(Math.abs(it.x-34)>20)return false;
  return true;
}

function isHeaderLine(items:TextItem[]):boolean{
  const texts=items.map(i=>i.s.toUpperCase().trim());
  const hasCod=texts.some(t=>t==='COD.'||t==='COD');
  const hasProf=texts.some(t=>t==='PROFESSOR');
  const hasDisc=texts.some(t=>t==='DISCIPLINA');
  return hasCod&&hasProf&&hasDisc;
}

function isPageHeader(items:TextItem[]):boolean{
  const text=items.map(i=>i.s.toUpperCase()).join(' ');
  if(/PAGINA|PAGE|FOLHA|FL\b/.test(text))return true;
  if(/(?:AUXILIAR|DIRETOR|COORDENADOR|GERENTE|SUPERINTENDENTE)/.test(text))return true;
  if(text.includes('SER EDUCACIONAL'))return true;
  if(text.includes('R GUILHERME PINTO'))return true;
  if(/CNPJ|^\d{2}\.\d{3}\.\d{3}/.test(text))return true;
  if(text.includes('CONFERENCIA CARGA HORARIA'))return true;
  if(text.includes('SISTEMA:')||text.includes('RM FLUXUS'))return true;
  if(text.includes('VERSAO:')||text.includes('CODIGO:'))return true;
  if(text.includes('DATA:')&&text.includes('HORA'))return true;
  return false;
}

function hasFilCode(items:TextItem[]):boolean{
  return items.some(i=>FIL_RE.test(i.s.trim()));
}

function parseProfessorFuncao(rawProf:string,rawFunc:string):{professor:string;funcao:string}{
  let professor=rawProf.trim();
  let funcao=rawFunc.trim();

  if(!funcao&&professor.toUpperCase().includes('PROFESSOR')){
    const idx=professor.toUpperCase().indexOf('PROFESSOR');
    funcao=professor.substring(idx).trim();
    professor=professor.substring(0,idx).trim();
  }

  return{professor,funcao};
}

function extractPage(items:TextItem[],pageNum:number,cursoAtual:string):{rows:ParsedRow[];cursoFinal:string;hasError:boolean}{
  const rows:ParsedRow[]=[];
  let curso=cursoAtual;
  let hasError=false;

  const groups=groupByY(items);

  let pendingRow:ParsedRow|null=null;

  for(const group of groups){
    const sorted=[...group].sort((a,b)=>a.x-b.x);

    if(isPageHeader(sorted))continue;
    if(isHeaderLine(sorted))continue;

    if(isCourseTitle(sorted)){
      curso=sorted.map(i=>i.s).join(' ').trim();
      continue;
    }

    const upperText=sorted.map(i=>i.s.toUpperCase()).join(' ');
    if(isSkipWord(upperText)&&sorted.length<=2)continue;

    const hasFil=hasFilCode(sorted);

    if(!hasFil){
      if(pendingRow){
        for(const it of sorted){
          const col=assignToColumn(it.x);
          if(col==='professor'){
            if(pendingRow.professor){
              pendingRow.professor+=' '+it.s.trim();
            }else{
              pendingRow.professor=it.s.trim();
            }
          }else if(col==='disciplina'){
            if(pendingRow.disciplina){
              pendingRow.disciplina+=' '+it.s.trim();
            }else{
              pendingRow.disciplina=it.s.trim();
            }
          }else if(col==='funcao'){
            if(pendingRow.funcao){
              pendingRow.funcao+=' '+it.s.trim();
            }else{
              pendingRow.funcao=it.s.trim();
            }
          }
        }
        const issues=validateRecordFields(pendingRow);
        pendingRow._valid=issues.length===0;
        pendingRow._issues=issues;
      }
      continue;
    }

    const colData=new Map<string,string[]>();
    for(const it of sorted){
      const col=assignToColumn(it.x);
      if(col==='other')continue;
      const arr=colData.get(col)||[];
      arr.push(it.s);
      colData.set(col,arr);
    }

    const getCol=(name:string):string=>{
      const vals=colData.get(name)||[];
      return vals.join(' ').trim();
    };

    const rawCod=getCol('cod');
    const rawProf=getCol('professor');
    const rawFunc=getCol('funcao');
    const rawTurma=getCol('turma');
    const rawDisc=getCol('disciplina');
    const rawCh=getCol('ch');
    const rawSh=getCol('sh');
    const rawSal=getCol('sal');
    const rawDtIni=getCol('dt_ini');
    const rawDtFim=getCol('dt_fim');
    const rawDtDem=getCol('dt_dem');
    const rawComp=getCol('comp');

    const codigo=rawCod.replace(/\s+/g,'').toUpperCase()||'';
    const{professor,funcao}=parseProfessorFuncao(rawProf,rawFunc);
    const turma=rawTurma.replace(/\s+/g,'').trim()||'';
    const disciplina=rawDisc.trim()||'';

    const chMatch=rawCh.match(MONEY_RE);
    const shMatch=rawSh.match(MONEY_RE);
    const salMatch=rawSal.match(MONEY_RE);
    const compMatch=rawComp.match(MONEY_RE);

    const dtIniMatch=rawDtIni.match(DATE_RE);
    const dtFimMatch=rawDtFim.match(DATE_RE);
    const dtDemMatch=rawDtDem.match(DATE_RE);

    if(pendingRow){
      const issues=validateRecordFields(pendingRow);
      pendingRow._valid=issues.length===0;
      pendingRow._issues=issues;
      rows.push(pendingRow);
    }

    const row:ParsedRow={
      curso,
      codigo_professor:codigo,
      professor,
      funcao,
      turma,
      disciplina,
      carga_horaria:chMatch?money(chMatch[0]):null,
      salario_hora:shMatch?money(shMatch[0]):null,
      comp_sal:compMatch?money(compMatch[0]):(salMatch?money(salMatch[0]):null),
      data_inicio:dtIniMatch?parseDate(dtIniMatch[0]):null,
      data_fim:dtFimMatch?parseDate(dtFimMatch[0]):null,
      data_demissao:dtDemMatch?parseDate(dtDemMatch[0]):null,
      _valid:true,
      _issues:[],
      _page:pageNum
    };

    pendingRow=row;
  }

  if(pendingRow){
    const issues=validateRecordFields(pendingRow);
    pendingRow._valid=issues.length===0;
    pendingRow._issues=issues;
    rows.push(pendingRow);
  }

  return{rows,cursoFinal:curso,hasError};
}

export async function extractPdf(file:File):Promise<ExtractionResult>{
  const data=await file.arrayBuffer();
  const doc=await pdfjs.getDocument({data}).promise;
  const allRows:ParsedRow[]=[];
  const warnings:string[]=[];
  const pagesWithErrors:number[]=[];
  const cursosSet=new Set<string>();
  let cursoAtual='';

  for(let p=1;p<=doc.numPages;p++){
    const page=await doc.getPage(p);
    const content=await page.getTextContent();
    const items:TextItem[]=(content.items as any[])
      .map((i:any)=>({s:String(i.str).trim(),x:i.transform[4],y:i.transform[5],w:i.width||0,h:i.height||0,page:p}))
      .filter((i:TextItem)=>i.s.length>0);

    if(!items.length)continue;

    const{rows,cursoFinal,hasError}=extractPage(items,p,cursoAtual);
    if(hasError)pagesWithErrors.push(p);
    cursoAtual=cursoFinal;
    rows.forEach(r=>{if(r.curso)cursosSet.add(r.curso);});
    allRows.push(...rows);
  }

  if(!allRows.length){
    warnings.push('Nenhuma linha foi reconhecida. O layout pode ter mudado ou o PDF pode ser imagem.');
  }

  if(pagesWithErrors.length>0){
    warnings.push(`Paginas com falha de extracao: ${pagesWithErrors.join(', ')}`);
  }

  const validCount=allRows.filter(r=>r._valid).length;
  const reviewCount=allRows.filter(r=>!r._valid).length;

  return{
    rows:allRows,
    totalPages:doc.numPages,
    totalRecords:allRows.length,
    cursos:[...cursosSet].sort(),
    validCount,
    reviewCount,
    pagesWithErrors,
    warnings
  };
}
