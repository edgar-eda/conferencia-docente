import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import{supabase}from'./supabase';
import{computeFileHash}from'./fileHash';
import{auditInsert}from'./audit';
import{
  uploadConferido,uploadAuditoria,getDocumentUrl,
  getLatestDocument,getVersionHistory,downloadDocument,
  listDocumentsByCompetencia,uploadApprovedDocument,
  getNextDocumentVersion,formatApprovedFilename
}from'./documents';
import type{Competencia,Registro}from'../types';
import{competenciaLabel,ch,brl,comparisonLabel,statusLabel}from'./utils';

type ReportUser={id:string;nome:string;email:string};

const HEADER_HEIGHT=38;
const FOOTER_HEIGHT=12;
const PAGE_MARGIN=14;

const CONFERENCE_COLUMNS=[
  'CURSO','COD.','PROFESSOR','FUNCAO','TURMA','DISCIPLINA',
  'C.H.','S.HORA','COMP SAL','DT.INI','DT.FIM','DT.DEM.',
  'COMPARACAO','STATUS','OBS. ADM','AJUSTE RM','SITUACAO'
];

function buildRow(r:Registro):string[]{
  return[
    r.curso,r.codigo_professor,r.professor,r.funcao,r.turma,r.disciplina,
    ch(r.carga_horaria),brl(r.salario_hora),brl(r.comp_sal),
    r.data_inicio||'',r.data_fim||'',r.data_demissao||'',
    comparisonLabel[r.comparacao_tipo]||r.comparacao_tipo,
    statusLabel[r.status_adm]||r.status_adm,r.observacao_adm||'',
    r.ajuste_rm?'Sim':'Nao',
    statusLabel[r.situacao_final]||r.situacao_final
  ];
}

function drawHeader(doc:jsPDF,comp:Competencia,user:ReportUser,isDraft:boolean){
  const pw=doc.internal.pageSize.getWidth();
  doc.setFillColor(41,53,82);
  doc.rect(0,0,pw,28,'F');
  doc.setTextColor(255,255,255);
  doc.setFontSize(7);
  doc.setFont('helvetica','normal');
  doc.text('CONFERÊNCIA CARGA HORÁRIA PROFESSOR (POR CURSO)',PAGE_MARGIN,8);
  doc.setFontSize(14);
  doc.setFont('helvetica','bold');
  doc.text(`Competência: ${competenciaLabel(comp.mes,comp.ano)}`,PAGE_MARGIN,17);
  doc.setFontSize(8);
  doc.setFont('helvetica','normal');
  doc.text(`Documento final de conferência | v${comp.versao}`,PAGE_MARGIN,23);
  const rightText=isDraft?'RASCUNHO':`Versão ${comp.versao}`;
  doc.setFontSize(isDraft?12:8);
  doc.setFont('helvetica',isDraft?'bold':'normal');
  doc.setTextColor(isDraft?214:200,isDraft?69:200,isDraft?69:200);
  doc.text(rightText,pw-PAGE_MARGIN,17,{align:'right'});
  doc.setTextColor(180,180,180);
  doc.setFontSize(7);
  doc.text(`Gerado por: ${user.nome} (${user.email})`,pw-PAGE_MARGIN,23,{align:'right'});
  if(isDraft){
    doc.setTextColor(214,69,69);
    doc.setFontSize(48);
    doc.setFont('helvetica','bold');
    doc.saveGraphicsState();
    doc.text('RASCUNHO',pw/2,doc.internal.pageSize.getHeight()/2,{align:'center',angle:45});
    doc.restoreGraphicsState();
  }
  doc.setTextColor(0,0,0);
  return HEADER_HEIGHT;
}

function drawFooter(doc:jsPDF,comp:Competencia,user:ReportUser,pageNum:number,totalPages:number){
  const pw=doc.internal.pageSize.getWidth();
  const ph=doc.internal.pageSize.getHeight();
  const y=ph-FOOTER_HEIGHT;
  doc.setDrawColor(200,200,200);
  doc.setLineWidth(0.3);
  doc.line(PAGE_MARGIN,y,pw-PAGE_MARGIN,y);
  doc.setFontSize(6);
  doc.setFont('helvetica','normal');
  doc.setTextColor(120,120,120);
  doc.text(`Competência: ${competenciaLabel(comp.mes,comp.ano)} | ID: ${comp.id}`,PAGE_MARGIN,y+4);
  doc.text(`Versão: ${comp.versao} | Gerado: ${new Date().toLocaleString('pt-BR')} | Por: ${user.nome}`,PAGE_MARGIN,y+8);
  doc.text(`Página ${pageNum} de ${totalPages}`,pw-PAGE_MARGIN,y+4,{align:'right'});
}

function groupByCurso(rows:Registro[]):Map<string,Registro[]>{
  const map=new Map<string,Registro[]>();
  for(const r of rows){
    const key=r.curso||'SEM CURSO';
    if(!map.has(key))map.set(key,[]);
    map.get(key)!.push(r);
  }
  return map;
}

export async function generateFinalPdf(
  comp:Competencia,rows:Registro[],user:ReportUser,isDraft:boolean=false
):Promise<{bytes:Uint8Array;blob:Blob;filename:string}>{
  const doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a3'});
  const pw=doc.internal.pageSize.getWidth();
  const cursoGroups=groupByCurso(rows);
  let y=drawHeader(doc,comp,user,isDraft);
  let pageNum=1;
  drawFooter(doc,comp,user,pageNum,1);
  for(const[curso,cursoRows] of cursoGroups){
    if(y>doc.internal.pageSize.getHeight()-60){doc.addPage();pageNum++;y=10;drawFooter(doc,comp,user,pageNum,1);}
    doc.setFillColor(238,243,250);
    doc.rect(PAGE_MARGIN,y-2,pw-2*PAGE_MARGIN,8,'F');
    doc.setFontSize(8);doc.setFont('helvetica','bold');doc.setTextColor(41,53,82);
    doc.text(curso,PAGE_MARGIN+3,y+4);y+=12;
    const tableData=cursoRows.map(r=>buildRow(r));
    autoTable(doc,{startY:y,margin:{left:PAGE_MARGIN,right:PAGE_MARGIN},
      styles:{fontSize:5,cellPadding:1.2,lineColor:[200,200,200],lineWidth:0.2,font:'helvetica',textColor:[41,53,82],overflow:'linebreak'},
      headStyles:{fillColor:[79,95,141],textColor:[255,255,255],fontSize:5,fontStyle:'bold',cellPadding:1.5,halign:'center'},
      bodyStyles:{valign:'middle'},alternateRowStyles:{fillColor:[245,247,251]},
      columnStyles:{0:{cellWidth:28},1:{cellWidth:18,halign:'center'},2:{cellWidth:38},3:{cellWidth:22},4:{cellWidth:20,halign:'center'},5:{cellWidth:32},6:{cellWidth:14,halign:'right'},7:{cellWidth:16,halign:'right'},8:{cellWidth:20,halign:'right'},9:{cellWidth:18,halign:'center'},10:{cellWidth:18,halign:'center'},11:{cellWidth:18,halign:'center'},12:{cellWidth:22,halign:'center'},13:{cellWidth:18,halign:'center'},14:{cellWidth:32},15:{cellWidth:16,halign:'center'},16:{cellWidth:18,halign:'center'}},
      head:[CONFERENCE_COLUMNS],body:tableData,didDrawPage:()=>{}
    });
    y=(doc as any).lastAutoTable.finalY+8;
  }
  const totalPages=doc.getNumberOfPages();
  for(let i=1;i<=totalPages;i++){doc.setPage(i);drawFooter(doc,comp,user,i,totalPages);}
  const monthStr=String(comp.mes).padStart(2,'0');
  const filename=isDraft?`Conferencia_Docente_Rascunho_${monthStr}-${comp.ano}_v${comp.versao}.pdf`:`Conferencia_Docente_Conferida_${monthStr}-${comp.ano}_v${comp.versao}.pdf`;
  const bytes=doc.output('arraybuffer');
  const blob=new Blob([bytes],{type:'application/pdf'});
  return{bytes:new Uint8Array(bytes),blob,filename};
}

export async function saveFinalPdf(comp:Competencia,rows:Registro[],user:ReportUser,isDraft:boolean=false):Promise<{path:string;filename:string;hash:string}>{
  const{blob,filename}=await generateFinalPdf(comp,rows,user,isDraft);
  const file=new File([blob],filename,{type:'application/pdf'});
  const{path}=await uploadConferido(comp,file,filename);
  if(!isDraft){
    await supabase.from('competencias').update({arquivo_final_path:path}).eq('id',comp.id);
  }
  const hash=await computeFileHash(file);
  return{path,filename,hash};
}

export async function saveAuditPdf(comp:Competencia,rows:Registro[],user:ReportUser):Promise<{path:string;filename:string}|null>{
  const audits=await supabase.from('edicoes_registro').select('*,registros!inner(competencia_id,professor,codigo_professor)').eq('registros.competencia_id',comp.id).order('created_at',{ascending:false});
  if(!audits.data||!audits.data.length)return null;
  const doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a3'});
  const pw=doc.internal.pageSize.getWidth();
  doc.setFillColor(41,53,82);doc.rect(0,0,pw,20,'F');
  doc.setTextColor(255,255,255);doc.setFontSize(12);doc.setFont('helvetica','bold');
  doc.text(`RELATÓRIO DE AUDITORIA — ${competenciaLabel(comp.mes,comp.ano)}`,PAGE_MARGIN,13);
  const tableData=audits.data.map((a:any)=>[new Date(a.created_at).toLocaleString('pt-BR'),a.usuario_nome||'—',a.registros?.professor||'—',a.registros?.codigo_professor||'—',a.campo,a.valor_anterior||'',a.valor_novo||'',a.justificativa||'']);
  autoTable(doc,{startY:26,margin:{left:PAGE_MARGIN,right:PAGE_MARGIN},styles:{fontSize:6,cellPadding:1},headStyles:{fillColor:[79,95,141],textColor:[255,255,255],fontSize:6},head:[['DATA','USUÁRIO','PROFESSOR','CÓD.','CAMPO','VALOR ANTERIOR','VALOR NOVO','JUSTIFICATIVA']],body:tableData});
  const monthStr=String(comp.mes).padStart(2,'0');
  const filename=`Auditoria_${monthStr}-${comp.ano}_v${comp.versao}.pdf`;
  const bytes=doc.output('arraybuffer');
  const blob=new Blob([bytes],{type:'application/pdf'});
  const file=new File([blob],filename,{type:'application/pdf'});
  const{path}=await uploadAuditoria(comp,file,filename);
  return{path,filename};
}

export async function downloadFinalPdf(comp:Competencia,rows:Registro[],user?:ReportUser|null){
  const currentUser=user||await getCurrentUser();
  const{blob,filename}=await generateFinalPdf(comp,rows,currentUser,false);
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=filename;
  document.body.appendChild(a);a.click();document.body.removeChild(a);URL.revokeObjectURL(url);
}

export async function downloadDraftPdf(comp:Competencia,rows:Registro[],user?:ReportUser|null){
  const currentUser=user||await getCurrentUser();
  const{blob,filename}=await generateFinalPdf(comp,rows,currentUser,true);
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=filename;
  document.body.appendChild(a);a.click();document.body.removeChild(a);URL.revokeObjectURL(url);
}

export async function downloadOriginalPdf(comp:Competencia){
  const docs=await listDocumentsByCompetencia(comp.id);
  const original=docs.find(d=>d.tipo_arquivo==='original'&&d.ativo);
  if(!original){
    if(comp.arquivo_original_path){
      const{data:d}=await supabase.storage.from('pdfs').createSignedUrl(comp.arquivo_original_path,120);
      if(d?.signedUrl){
        const monthStr=String(comp.mes).padStart(2,'0');
        const a=document.createElement('a');a.href=d?.signedUrl;a.download=`Conferencia_Docente_Original_${monthStr}-${comp.ano}.pdf`;
        document.body.appendChild(a);a.click();document.body.removeChild(a);
      }
    }
    return;
  }
  await downloadDocument(original);
}

export async function downloadPreviousVersions(comp:Competencia){
  const docs=await getVersionHistory(comp.id,'original');
  const current=docs.find(d=>d.versao===comp.versao);
  const previous=docs.filter(d=>d.versao!==comp.versao);
  if(!previous.length){
    const{data:versions}=await supabase.from('competencias').select('*').eq('mes',comp.mes).eq('ano',comp.ano).neq('id',comp.id).order('versao',{ascending:true});
    if(!versions||!versions.length)return;
    for(const v of versions){
      if(v.arquivo_original_path){
        const{data:d}=await supabase.storage.from('pdfs').createSignedUrl(v.arquivo_original_path,120);
        if(d?.signedUrl){
          const monthStr=String(v.mes).padStart(2,'0');
          const a=document.createElement('a');a.href=d?.signedUrl;a.download=`Conferencia_Docente_Original_${monthStr}-${v.ano}_v${v.versao}.pdf`;
          document.body.appendChild(a);a.click();document.body.removeChild(a);
        }
      }
    }
    return;
  }
  for(const doc of previous){
    await downloadDocument(doc);
    await new Promise(r=>setTimeout(r,300));
  }
}

export async function downloadAuditReport(comp:Competencia){
  const docs=await getVersionHistory(comp.id,'auditoria');
  if(docs.length){
    const latest=docs[docs.length-1];
    await downloadDocument(latest);
    return;
  }
  const{data:audits}=await supabase.from('edicoes_registro').select('*,registros!inner(competencia_id,professor,codigo_professor)').eq('registros.competencia_id',comp.id).order('created_at',{ascending:false});
  if(!audits||!audits.length)return;
  const doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a3'});
  const pw=doc.internal.pageSize.getWidth();
  doc.setFillColor(41,53,82);doc.rect(0,0,pw,20,'F');
  doc.setTextColor(255,255,255);doc.setFontSize(12);doc.setFont('helvetica','bold');
  doc.text(`RELATÓRIO DE AUDITORIA — ${competenciaLabel(comp.mes,comp.ano)}`,PAGE_MARGIN,13);
  const tableData=audits.map((a:any)=>[new Date(a.created_at).toLocaleString('pt-BR'),a.usuario_nome||'—',a.registros?.professor||'—',a.registros?.codigo_professor||'—',a.campo,a.valor_anterior||'',a.valor_novo||'',a.justificativa||'']);
  autoTable(doc,{startY:26,margin:{left:PAGE_MARGIN,right:PAGE_MARGIN},styles:{fontSize:6,cellPadding:1},headStyles:{fillColor:[79,95,141],textColor:[255,255,255],fontSize:6},head:[['DATA','USUÁRIO','PROFESSOR','CÓD.','CAMPO','VALOR ANTERIOR','VALOR NOVO','JUSTIFICATIVA']],body:tableData});
  const monthStr=String(comp.mes).padStart(2,'0');
  doc.save(`Auditoria_${monthStr}-${comp.ano}_v${comp.versao}.pdf`);
}

async function getCurrentUser():Promise<ReportUser>{
  const{data:{user}}=await supabase.auth.getUser();
  if(!user)return{id:'',nome:'Sistema',email:''};
  const{data:p}=await supabase.from('perfis').select('nome,email').eq('id',user.id).single();
  return{id:user.id,nome:p?.nome||user.email,email:p?.email||user.email};
}

export function canGenerateFinal(comp:Competencia):{ok:boolean;reason?:string}{
  if(comp.status!=='finalizada')return{ok:false,reason:'A competência deve estar finalizada para gerar o PDF final.'};
  return{ok:true};
}

export function canGenerateDraft(comp:Competencia):{ok:boolean;reason?:string}{
  if(comp.status==='finalizada')return{ok:false,reason:'A competência já foi finalizada. Use "Gerar PDF Final".'};
  return{ok:true};
}

const APPROVED_COLUMNS=[
  'COD.','PROFESSOR','FUNCAO','TURMA','DISCIPLINA',
  'C.H.','S.HORA','SAL.','DT.INI','DT.FIM','DT.DEM.','COMP SAL',
  'APROVACAO','DIVERGENCIA','OBSERVACAO','AJUSTE NO RM'
];

const APPROVED_COL_POS=[
  {x:10,w:12},{x:22,w:35},{x:57,w:25},{x:82,w:16},{x:98,w:48},
  {x:146,w:14},{x:160,w:16},{x:176,w:18},{x:194,w:18},{x:212,w:18},
  {x:230,w:18},{x:248,w:30},{x:278,w:22},{x:300,w:30},{x:330,w:35},
  {x:365,w:20}
];

function fmtDateBR(d:string|null):string{
  if(!d)return'';
  if(/^\d{2}\/\d{2}\/\d{4}$/.test(d))return d;
  const m=d.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if(m)return`${m[3]}/${m[2]}/${m[1]}`;
  return d;
}

function buildApprovedRow(r:Registro):string[]{
  const ap=r.status_adm==='aprovado'
    ?(r.divergencia_status==='aberta'?'Aprovado c/ Divergencia':'Aprovado')
    :'Pendente';
  const div=r.divergencia_status!=='sem_divergencia'
    ?`${r.divergencia_tipo||''}${r.divergencia_descricao?': '+r.divergencia_descricao:''}`
    :'';
  return[
    r.codigo_professor||'',r.professor,r.funcao||'',r.turma,r.disciplina,
    ch(r.carga_horaria),brl(r.salario_hora),brl(r.comp_sal),
    fmtDateBR(r.data_inicio),fmtDateBR(r.data_fim),fmtDateBR(r.data_demissao),
    brl(r.comp_sal),ap,div,r.observacao_adm||'',
    r.ajuste_rm?'Sim':'Nao'
  ];
}

function isRowDivergent(r:Registro):boolean{
  return r.status_adm==='aprovado'&&r.divergencia_status==='aberta';
}

function drawOriginalHeader(doc:jsPDF,comp:Competencia,pageNum:number,totalPages:number,versaoNum?:number){
  const pw=doc.internal.pageSize.getWidth();
  const lm=10;
  const v = versaoNum || comp.versao || 1;

  doc.setFillColor(41,53,82);
  doc.rect(0,0,pw,26,'F');

  doc.setTextColor(255,255,255);
  doc.setFont('helvetica','bold');
  doc.setFontSize(10);
  doc.text('SER EDUCACIONAL S.A.',lm,9);
  doc.setFont('helvetica','normal');
  doc.setFontSize(7);
  doc.text('R GUILHERME PINTO, 146 - RECIFE',lm,13);
  doc.text('04.986.320/0001-13',lm,17);

  doc.setFont('helvetica','normal');
  doc.setFontSize(7);
  doc.text(`${pageNum}/${totalPages}`,pw-lm,9,{align:'right'});
  doc.text(new Date().toLocaleDateString('pt-BR')+' '+new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}),pw-lm,13,{align:'right'});
  doc.text(`v${v}`,pw-lm,17,{align:'right'});
  doc.text('RM Fluxus',pw-lm,21,{align:'right'});

  doc.setFont('helvetica','bold');
  doc.setFontSize(9);
  doc.text('CONFERENCIA CARGA HORARIA PROFESSOR (POR CURSO)',pw/2,24,{align:'center'});

  doc.setTextColor(0,0,0);
}

function drawOriginalFooter(doc:jsPDF,comp:Competencia,pageNum:number,totalPages:number,generatedBy?:string,versaoNum?:number){
  const pw=doc.internal.pageSize.getWidth();
  const ph=doc.internal.pageSize.getHeight();
  const lm=10;
  const y=ph-8;
  const v = versaoNum || comp.versao || 1;
  doc.setDrawColor(200,200,200);
  doc.setLineWidth(0.3);
  doc.line(lm,y,pw-lm,y);
  doc.setFontSize(6);
  doc.setFont('helvetica','normal');
  doc.setTextColor(120,120,120);
  doc.text(`Competencia: ${competenciaLabel(comp.mes,comp.ano)} | v${v}${generatedBy?' | Gerado por: '+generatedBy:''} | Pagina ${pageNum} de ${totalPages}`,pw/2,y+4,{align:'center'});
}

export async function generateApprovedPdf(
  comp:Competencia,rows:Registro[],user:ReportUser,versaoNum?:number
):Promise<{bytes:Uint8Array;blob:Blob;filename:string;versao:number}>{
  const v = versaoNum || comp.versao || 1;
  const filtered=rows.filter(r=>{
    const n=(r.curso||'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
    return n!=='MEDICINA';
  });

  const doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a3'});
  const pw=doc.internal.pageSize.getWidth();
  const ph=doc.internal.pageSize.getHeight();
  const lm=10;
  const TABLE_START_Y=30;

  const cursoGroups=groupByCurso(filtered);
  let pageNum=1;

  drawOriginalHeader(doc,comp,pageNum,1,v);
  drawOriginalFooter(doc,comp,pageNum,1,user.nome,v);
  let y=TABLE_START_Y;

  for(const[curso,cursoRows] of cursoGroups){
    if(y>ph-40){
      doc.addPage();pageNum++;
      drawOriginalHeader(doc,comp,pageNum,1,v);
      drawOriginalFooter(doc,comp,pageNum,1,user.nome,v);
      y=TABLE_START_Y;
    }

    doc.setFillColor(238,243,250);
    doc.rect(lm,y-1,pw-2*lm,7,'F');
    doc.setFontSize(8);doc.setFont('helvetica','bold');doc.setTextColor(41,53,82);
    doc.text(curso,lm+2,y+4);
    y+=9;

    const tableData=cursoRows.map(r=>buildApprovedRow(r));
    const divIdx=new Set<number>();
    cursoRows.forEach((r,i)=>{if(isRowDivergent(r))divIdx.add(i);});

    autoTable(doc,{
      startY:y,
      margin:{left:lm,right:lm},
      styles:{
        fontSize:6.5,cellPadding:1.5,
        lineColor:[200,200,200],lineWidth:0.15,
        font:'helvetica',textColor:[41,53,82],
        overflow:'linebreak',cellWidth:'wrap'
      },
      headStyles:{
        fillColor:[79,95,141],textColor:[255,255,255],
        fontSize:6.5,fontStyle:'bold',cellPadding:1.8,halign:'center',valign:'middle'
      },
      bodyStyles:{valign:'middle'},
      alternateRowStyles:{fillColor:[248,250,252]},
      columnStyles:{
        0:{cellWidth:12,halign:'center'},
        1:{cellWidth:35},
        2:{cellWidth:25},
        3:{cellWidth:16,halign:'center'},
        4:{cellWidth:48},
        5:{cellWidth:14,halign:'right'},
        6:{cellWidth:16,halign:'right'},
        7:{cellWidth:18,halign:'right'},
        8:{cellWidth:18,halign:'center'},
        9:{cellWidth:18,halign:'center'},
        10:{cellWidth:18,halign:'center'},
        11:{cellWidth:18,halign:'right'},
        12:{cellWidth:22,halign:'center'},
        13:{cellWidth:30},
        14:{cellWidth:35},
        15:{cellWidth:20,halign:'center'}
      },
      head:[APPROVED_COLUMNS],
      body:tableData,
      didParseCell:(data)=>{
        if(data.section==='body'&&data.row&&divIdx.has(data.row.index)){
          data.cell.styles.fillColor=[253,236,236];
          data.cell.styles.textColor=[153,27,27];
        }
      },
      didDrawPage:(data)=>{
        const dp=data.pageNumber;
        if(dp>1){
          drawOriginalHeader(doc,comp,dp,doc.getNumberOfPages(),v);
          drawOriginalFooter(doc,comp,dp,doc.getNumberOfPages(),user.nome,v);
        }
      }
    });
    y=(doc as any).lastAutoTable.finalY+6;
  }

  const tp=doc.getNumberOfPages();
  for(let i=1;i<=tp;i++){doc.setPage(i);drawOriginalHeader(doc,comp,i,tp,v);drawOriginalFooter(doc,comp,i,tp,user.nome,v);}

  const filename=formatApprovedFilename(comp,v);
  const bytes=doc.output('arraybuffer');
  const blob=new Blob([bytes],{type:'application/pdf'});
  return{bytes:new Uint8Array(bytes),blob,filename,versao:v};
}

export async function saveApprovedPdf(
  comp:Competencia,
  rows:Registro[],
  user:ReportUser,
  targetVersao?:number
):Promise<{doc:any;path:string;filename:string;hash:string;created_at:string;versao:number}>{
  let versao = targetVersao || await getNextDocumentVersion(comp.id, 'conferido');
  let uploadResult: { doc: any; path: string } | null = null;
  let filename = '';
  let fileHash = '';

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const generated = await generateApprovedPdf(comp, rows, user, versao);
      filename = generated.filename;
      const file = new File([generated.blob], filename, { type: 'application/pdf' });
      fileHash = await computeFileHash(file);

      uploadResult = await uploadApprovedDocument({
        comp,
        file,
        filename,
        versao,
      });
      break;
    } catch (err: any) {
      const isAlreadyExists = err?.message?.includes('já existe') ||
        err?.message?.includes('already exists') ||
        (err as any)?.statusCode === '409';
      if (attempt === 0 && isAlreadyExists) {
        // Consultar novamente a próxima versão e tentar mais uma vez
        const freshVersao = await getNextDocumentVersion(comp.id, 'conferido');
        versao = freshVersao > versao ? freshVersao : versao + 1;
        continue;
      }
      throw err;
    }
  }

  if (!uploadResult) {
    throw new Error('Falha ao salvar o PDF aprovado no armazenamento.');
  }

  await supabase.from('competencias').update({ arquivo_final_path: uploadResult.path }).eq('id', comp.id);

  return {
    doc: uploadResult.doc,
    path: uploadResult.path,
    filename,
    hash: fileHash,
    created_at: uploadResult.doc.created_at || new Date().toISOString(),
    versao,
  };
}

export async function downloadApprovedPdf(comp:Competencia,rows:Registro[],user?:ReportUser|null){
  const latestDoc = await getLatestDocument(comp.id, 'conferido');
  if (latestDoc) {
    await downloadDocument(latestDoc);
    return;
  }
  const currentUser=user||await getCurrentUser();
  const nextVer = await getNextDocumentVersion(comp.id, 'conferido');
  const v = nextVer > 1 ? nextVer - 1 : 1;
  const{blob,filename}=await generateApprovedPdf(comp,rows,currentUser,v);
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download=filename;
  document.body.appendChild(a);a.click();document.body.removeChild(a);URL.revokeObjectURL(url);
}

export function canGenerateApprovedPdfCheck(comp:Competencia,rows:Registro[]):{ok:boolean;reason?:string}{
  const pendentes=rows.filter(r=>r.status_adm==='pendente').length;
  if(pendentes>0)return{ok:false,reason:`Existem ${pendentes} registro(s) pendente(s). Todos devem ser aprovados.`};
  const aprovados=rows.filter(r=>r.status_adm==='aprovado').length;
  if(aprovados===0)return{ok:false,reason:'Nenhum registro aprovado encontrado.'};
  return{ok:true};
}

