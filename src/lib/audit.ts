import{supabase}from'./supabase';

export async function auditInsert(opts:{
  tabela:string;registro_id?:string;acao:string;
  dados_anteriores?:Record<string,unknown>;dados_novos?:Record<string,unknown>;
}){
  const{data:{user}}=await supabase.auth.getUser();
  await supabase.from('auditoria').insert({
    tabela:opts.tabela,
    registro_id:opts.registro_id||null,
    usuario_id:user?.id||null,
    acao:opts.acao,
    dados_anteriores:opts.dados_anteriores||null,
    dados_novos:opts.dados_novos||null
  });
}

export async function auditRegistroEdit(opts:{
  registro_id:string;campo:string;
  valor_anterior:string|null;valor_novo:string|null;
  justificativa?:string;
}){
  const{data:{user}}=await supabase.auth.getUser();
  let usuario_nome='';
  if(user?.id){
    const{data:p}=await supabase.from('perfis').select('nome').eq('id',user.id).single();
    usuario_nome=p?.nome||'';
  }
  await supabase.from('edicoes_registro').insert({
    registro_id:opts.registro_id,
    campo:opts.campo,
    valor_anterior:opts.valor_anterior,
    valor_novo:opts.valor_novo,
    usuario_id:user?.id||null,
    usuario_nome,
    justificativa:opts.justificativa||null
  });
}
