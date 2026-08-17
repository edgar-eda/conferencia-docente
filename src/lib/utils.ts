export const brl=(v:number|null)=>v==null?'—':v.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
export const ch=(v:number|null)=>v==null?'—':v.toLocaleString('pt-BR',{maximumFractionDigits:2});
export const competenciaLabel=(m:number,a:number)=>`${String(m).padStart(2,'0')}/${a}`;
export const statusLabel:Record<string,string>={
  importada:'Importada',
  conferencia_adm:'Conferencia ADM',
  revisao:'Revisao solicitada',
  finalizada:'Finalizada',
  pendente:'Pendente',
  aprovado:'Aprovado',
  corrigido:'Corrigido'
};
export const comparisonLabel:Record<string,string>={
  primeira_competencia:'Primeira competencia',
  professor_novo:'Professor novo',
  sem_alteracao:'Sem alteracao',
  disciplina_nova:'Nova disciplina',
  ch_aumentada:'CH aumentada',
  ch_reduzida:'CH reduzida',
  ch_alterada:'CH alterada',
  valor_alterado:'Valor alterado',
  data_alterada:'Data alterada',
  multiplas_alteracoes:'Multiplas alteracoes',
  carga_horaria_alterada:'CH alterada'
};
export const comparisonTone=(tipo:string):string=>{
  if(tipo==='sem_alteracao'||tipo==='primeira_competencia')return'green';
  if(tipo==='professor_novo')return'blue';
  return'amber';
};

export type RegistroStatusAdm='pendente'|'aprovado';
export type RegistroStatusDiretor='pendente'|'aprovado'|'revisao';
export type DivergenciaStatus='sem_divergencia'|'aberta'|'herdada'|'resolvida';

export function rowColorClass(status_adm:RegistroStatusAdm,_status_diretor:RegistroStatusDiretor,situacao_final:string,divergencia_status?:DivergenciaStatus):string{
  if(situacao_final==='finalizado')return'row-finalizado';
  if(status_adm==='aprovado'&&divergencia_status==='aberta')return'row-divergencia';
  if(status_adm==='aprovado'&&divergencia_status==='herdada')return'row-div-herdada';
  if(status_adm==='aprovado'&&divergencia_status==='resolvida')return'row-div-resolvida';
  if(status_adm==='aprovado')return'row-aprovado';
  if(status_adm==='pendente')return'row-pendente';
  return'';
}

export function rowStatusLabel(status_adm:RegistroStatusAdm,_status_diretor:RegistroStatusDiretor,divergencia_status?:DivergenciaStatus):string{
  if(status_adm==='aprovado'&&divergencia_status==='aberta')return'Aprovado c/ Divergencia Aberta';
  if(status_adm==='aprovado'&&divergencia_status==='herdada')return'Aprovado c/ Divergencia Herdada';
  if(status_adm==='aprovado'&&divergencia_status==='resolvida')return'Aprovado - Divergencia Resolvida';
  if(status_adm==='aprovado')return'Aprovado';
  if(status_adm==='pendente')return'Pendente';
  return'Pendente';
}

export function professorKey(r:{codigo_professor:string;professor:string}):string{
  return r.codigo_professor||r.professor.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
}

export function professorCourseKey(r:{codigo_professor:string;curso:string}):string{
  return `${r.codigo_professor||''}|||${r.curso}`;
}

export function isExactDuplicate(a:{turma:string;disciplina:string;carga_horaria:number|null;salario_hora:number|null;comp_sal:number|null;data_inicio:string|null;data_fim:string|null},b:{turma:string;disciplina:string;carga_horaria:number|null;salario_hora:number|null;comp_sal:number|null;data_inicio:string|null;data_fim:string|null}):boolean{
  return a.turma===b.turma&&a.disciplina===b.disciplina&&a.carga_horaria===b.carga_horaria&&a.salario_hora===b.salario_hora&&a.comp_sal===b.comp_sal&&a.data_inicio===b.data_inicio&&a.data_fim===b.data_fim;
}
