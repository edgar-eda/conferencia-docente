import{supabase}from'./supabase';
import type{ParsedRow}from'./pdfParser';
import{isCursoExcluido}from'./cursosExcluidos';

export type ComparisonType=
  |'primeira_competencia'
  |'sem_alteracao'
  |'professor_novo'
  |'disciplina_nova'
  |'ch_aumentada'
  |'ch_reduzida'
  |'valor_alterado'
  |'data_alterada'
  |'multiplas_alteracoes';

export type ComparisonDetail={
  tipo:ComparisonType;
  campos:string[];
  anterior:Record<string,unknown>;
  atual:Record<string,unknown>;
};

function normalizeKey(s:string):string{
  return s.trim().toLowerCase().replace(/\s+/g,' ');
}

function findHistoricalMatch(row:ParsedRow,historical:any[]):any|null{
  if(row.codigo_professor){
    const byCode=historical.find(h=>h.codigo_professor===row.codigo_professor);
    if(byCode)return byCode;
  }
  const normName=normalizeKey(row.professor);
  const byName=historical.find(h=>normalizeKey(h.professor)===normName);
  return byName||null;
}

export function compareRecord(row:ParsedRow,historical:any[]):ComparisonDetail{
  if(!historical.length){
    return{tipo:'primeira_competencia',campos:[],anterior:{},atual:{}};
  }

  const prev=findHistoricalMatch(row,historical);
  if(!prev){
    return{tipo:'professor_novo',campos:['professor_novo'],anterior:{},atual:{codigo_professor:row.codigo_professor,professor:row.professor}};
  }

  const changes:string[]=[];
  const anterior:Record<string,unknown>={};
  const atual:Record<string,unknown>={};

  if(row.disciplina!==prev.disciplina){
    changes.push('disciplina_nova');
    anterior.disciplina=prev.disciplina;
    atual.disciplina=row.disciplina;
  }

  if(row.carga_horaria!==prev.carga_horaria){
    if(prev.carga_horaria!=null&&row.carga_horaria!=null){
      if(row.carga_horaria>prev.carga_horaria)changes.push('ch_aumentada');
      else changes.push('ch_reduzida');
    }else{
      changes.push('ch_alterada');
    }
    anterior.carga_horaria=prev.carga_horaria;
    atual.carga_horaria=row.carga_horaria;
  }

  if(row.comp_sal!==prev.comp_sal){
    changes.push('valor_alterado');
    anterior.comp_sal=prev.comp_sal;
    atual.comp_sal=row.comp_sal;
  }

  if(row.data_inicio!==prev.data_inicio||row.data_fim!==prev.data_fim){
    changes.push('data_alterada');
    anterior.data_inicio=prev.data_inicio;
    anterior.data_fim=prev.data_fim;
    atual.data_inicio=row.data_inicio;
    atual.data_fim=row.data_fim;
  }

  if(changes.length===0){
    return{tipo:'sem_alteracao',campos:[],anterior:{},atual:{}};
  }

  if(changes.length>1){
    return{tipo:'multiplas_alteracoes',campos:changes,anterior,atual};
  }

  return{tipo:changes[0] as ComparisonType,campos:changes,anterior,atual};
}

export async function computeAllComparisons(
  competenciaId:string,
  rows:ParsedRow[]
):Promise<Map<string,ComparisonDetail>>{
  const{data:allComps}=await supabase
    .from('competencias')
    .select('id')
    .neq('id',competenciaId)
    .order('ano',{ascending:false})
    .order('mes',{ascending:false});

  if(!allComps||!allComps.length){
    const result=new Map<string,ComparisonDetail>();
    rows.forEach((r,i)=>{
      result.set(String(i),{tipo:'primeira_competencia',campos:[],anterior:{},atual:{}});
    });
    return result;
  }

  const compIds=allComps.map(c=>c.id);
  const{data:historicalRows}=await supabase
    .from('registros')
    .select('*')
    .in('competencia_id',compIds);

  const historical=(historicalRows||[]).filter(h=>!isCursoExcluido(h.curso||''));
  const result=new Map<string,ComparisonDetail>();

  rows.forEach((r,i)=>{
    result.set(String(i),compareRecord(r,historical));
  });

  return result;
}
