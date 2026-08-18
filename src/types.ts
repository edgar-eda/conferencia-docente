export type Role='super_admin'|'admin'|'diretor';
export type CompetenciaStatus='importada'|'conferencia_adm'|'revisao'|'finalizada';
export type DivergenciaStatus='sem_divergencia'|'aberta'|'herdada'|'resolvida';
export type Registro={
 id:string; competencia_id:string; curso:string; codigo_professor:string; professor:string; funcao:string;
 turma:string; disciplina:string; carga_horaria:number|null; salario_hora:number|null; comp_sal:number|null;
 data_inicio:string|null; data_fim:string|null; data_demissao:string|null;
 status_adm:'pendente'|'aprovado'; observacao_adm:string;
 status_diretor:'pendente'|'aprovado'|'revisao'; observacao_diretor:string;
 situacao_final:'pendente'|'aprovado'|'corrigido'|'revisao'; comparacao_tipo:string;
 comparacao_detalhes:Record<string,unknown>|null; created_at:string;
 divergencia_status:DivergenciaStatus; divergencia_tipo:string; divergencia_descricao:string; divergencia_observacao:string; divergencia_resolvida_em:string|null;
 ajuste_rm:boolean;
 divergencia_herdada_de:string; divergencia_herdada_competencia_id:string|null;
 divergencia_herdada_registro_id:string|null; divergencia_herdada_tipo_match:string;
};
export type Competencia={
 id:string;mes:number;ano:number;status:CompetenciaStatus;
 versao:number;competencia_pai_id:string|null;importado_por_nome:string|null;
 arquivo_original_path:string|null;arquivo_final_path:string|null;
 nome_arquivo:string|null;criado_por:string|null;created_at:string;
};
export type ObservacaoRegistro={
 id:string;registro_id:string;texto:string;
 usuario_id:string|null;usuario_nome:string;usuario_perfil:string;
 competencia_id:string|null;
 etapa:'conferencia'|'aprovacao'|'divergencia'|'revisao'|'reabertura'|'edicao'|'complemento'|'consulta';
 tipo:'observacao'|'complemento'|'divergencia'|'chamado'|'justificativa';
 registro_ref_id:string|null;created_at:string;
};
