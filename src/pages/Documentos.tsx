import{useQuery,useQueryClient}from'@tanstack/react-query';
import{supabase}from'../lib/supabase';
import{Button,Card,Badge}from'../components';
import{competenciaLabel,statusLabel}from'../lib/utils';
import{useAuth}from'../AuthContext';
import{extractPdf,type ExtractionResult,type ParsedRow}from'../lib/pdfParser';
import{computeFileHash}from'../lib/fileHash';
import{computeAllComparisons}from'../lib/comparison';
import{uploadOriginal}from'../lib/documents';
import{herdarDivergencias}from'../lib/conferencia';
import{separarCursosExcluidos,isCursoExcluido,MOTIVO_CURSO_EXCLUIDO}from'../lib/cursosExcluidos';
import{downloadOriginalPdf,downloadFinalPdf,downloadPreviousVersions}from'../lib/report';
import type{Competencia,Registro}from'../types';
import{useState,useRef,useCallback}from'react';
import{useNavigate,useSearchParams}from'react-router-dom';
import{canImport}from'../lib/permissions';
import{Loader2,FileCheck,AlertTriangle,CheckCircle2,X,Upload as UploadIcon,File,FileDown,FileText,History}from'lucide-react';

type TabKey='importar'|'arquivos';
type Phase='form'|'extracting'|'preview'|'uploading'|'done'|'error';

const MESES=[
  {val:1,label:'Janeiro'},{val:2,label:'Fevereiro'},{val:3,label:'Marco'},
  {val:4,label:'Abril'},{val:5,label:'Maio'},{val:6,label:'Junho'},
  {val:7,label:'Julho'},{val:8,label:'Agosto'},{val:9,label:'Setembro'},
  {val:10,label:'Outubro'},{val:11,label:'Novembro'},{val:12,label:'Dezembro'},
];

export default function Documentos(){
  const{profile}=useAuth(),qc=useQueryClient(),nav=useNavigate(),[searchParams]=useSearchParams();
  const initialTab=(searchParams.get('tab')==='arquivos'||searchParams.get('tab')==='exportar')?'arquivos':'importar';
  const[tab,setTab]=useState<TabKey>(initialTab);

  return(
    <>
      <header><h1>Documentos</h1><p>Importe PDFs e gerencie arquivos mensais.</p></header>

      <div style={{display:'flex',gap:4,marginBottom:16,borderBottom:'1px solid var(--border)',paddingBottom:0}}>
        <button onClick={()=>setTab('importar')} style={{padding:'10px 16px',border:0,borderBottom:'2px solid transparent',background:'none',cursor:'pointer',fontSize:13,fontWeight:tab==='importar'?600:400,color:tab==='importar'?'var(--primary)':'var(--text-muted)',transition:'all 0.15s'}}>
          Importar
        </button>
        <button onClick={()=>setTab('arquivos')} style={{padding:'10px 16px',border:0,borderBottom:'2px solid transparent',background:'none',cursor:'pointer',fontSize:13,fontWeight:tab==='arquivos'?600:400,color:tab==='arquivos'?'var(--primary)':'var(--text-muted)',transition:'all 0.15s'}}>
          Arquivos mensais
        </button>
      </div>

      {tab==='importar'?<TabImportar profile={profile} qc={qc} nav={nav}/>:<TabArquivos/>}
    </>
  );
}

function TabImportar({profile,qc,nav}:{profile:any;qc:any;nav:any}){
  const[file,setFile]=useState<File|null>(null);
  const[mes,setMes]=useState(new Date().getMonth()+1);
  const[ano,setAno]=useState(new Date().getFullYear());
  const[phase,setPhase]=useState<Phase>('form');
  const[progress,setProgress]=useState({stage:'',pct:0});
  const[errors,setErrors]=useState<string[]>([]);
  const[confirmVersion,setConfirmVersion]=useState(false);
  const[result,setResult]=useState<ExtractionResult|null>(null);
  const[editableRows,setEditableRows]=useState<ParsedRow[]>([]);
  const[discardedRows,setDiscardedRows]=useState<ParsedRow[]>([]);
  const[showDiscarded,setShowDiscarded]=useState(false);
  const[busy,setBusy]=useState(false);
  const[dragOver,setDragOver]=useState(false);
  const[cursoFilter,setCursoFilter]=useState('all');
  const[statusFilter,setStatusFilter]=useState<'all'|'valid'|'review'>('all');
  const fileInputRef=useRef<HTMLInputElement>(null);

  const{data:competencias=[]}=useQuery({queryKey:['competencias'],queryFn:async()=>{
    const{data,error}=await supabase.from('competencias').select('*').order('ano',{ascending:false}).order('mes',{ascending:false}).order('versao',{ascending:false});
    if(error)throw error;return data;
  }});

  const existing=competencias.find(c=>c.mes===mes&&c.ano===ano);
  const hasExisting=!!existing;
  const nextVersion=existing?existing.versao+1:1;

  function validateFile(f:File):string[]{
    const errs:string[]=[];
    if(f.type!=='application/pdf')errs.push('O arquivo deve ser um PDF.');
    if(!f.name.toLowerCase().endsWith('.pdf'))errs.push('A extensao do arquivo deve ser .pdf.');
    if(f.size>50*1024*1024)errs.push('O arquivo nao pode ter mais de 50 MB.');
    if(f.size===0)errs.push('O arquivo esta vazio.');
    return errs;
  }

  function handleFileSelect(f:File|null){
    if(!f){setFile(null);setErrors([]);return}
    const fileErrs=validateFile(f);
    if(fileErrs.length){setErrors(fileErrs);setFile(null);return}
    setFile(f);setErrors([]);
  }

  const onDragOver=useCallback((e:React.DragEvent)=>{e.preventDefault();e.stopPropagation();setDragOver(true);},[]);
  const onDragLeave=useCallback((e:React.DragEvent)=>{e.preventDefault();e.stopPropagation();setDragOver(false);},[]);
  const onDrop=useCallback((e:React.DragEvent)=>{e.preventDefault();e.stopPropagation();setDragOver(false);handleFileSelect(e.dataTransfer.files?.[0]||null);},[mes,ano]);

  async function handleExtract(){
    if(!file)return;
    const fileErrs=validateFile(file);
    if(fileErrs.length){setErrors(fileErrs);setPhase('error');return}
    setPhase('extracting');setProgress({stage:'Calculando hash do arquivo...',pct:10});setErrors([]);
    try{
      const hash=await computeFileHash(file);
      setProgress({stage:'Verificando duplicidade...',pct:20});
      const{data:existingHash}=await supabase.from('arquivo_hashes').select('id,nome_arquivo').eq('hash_sha256',hash).maybeSingle();
      if(existingHash){setErrors([`Este arquivo ja foi importado (${existingHash.nome_arquivo}).`]);setPhase('error');return;}
      setProgress({stage:'Extraindo dados do PDF...',pct:40});
      const extracted=await extractPdf(file);
      if(!extracted.rows.length){setErrors(['Nenhum registro extraido. Verifique se e o relatorio correto do RM Fluxus.']);setPhase('error');return;}
      const{aceitos,desconsiderados}=separarCursosExcluidos(extracted.rows);
      if(!aceitos.length){setErrors(['Todos os registros extraidos pertencem ao curso Medicina, que possui processamento separado. Nenhum registro sera importado.']);setPhase('error');return;}
      setProgress({stage:'Comparando com historico...',pct:70});
      const comparisons=await computeAllComparisons('pending',aceitos);
      aceitos.forEach((r,i)=>{const comp=comparisons.get(String(i));if(comp){(r as any)._comparacao=comp.tipo;(r as any)._comparacao_detalhes=comp;}});
      setResult(extracted);setEditableRows(aceitos.map(r=>({...r})));setDiscardedRows(desconsiderados);setShowDiscarded(false);
      setProgress({stage:'Pre-visualizacao pronta',pct:100});setPhase('preview');
    }catch(e:any){setErrors([`Erro na extracao: ${e.message}`]);setPhase('error');}
  }

  async function handleConfirmImport(){
    if(!file||!result)return;
    setPhase('uploading');setBusy(true);setErrors([]);
    let competenciaId='';
    try{
      const{data:{user}}=await supabase.auth.getUser();
      const hash=await computeFileHash(file);
      setProgress({stage:'Criando competencia...',pct:10});
      competenciaId=crypto.randomUUID();const mm=String(mes).padStart(2,'0');
      const insertData:any={id:competenciaId,mes,ano,versao:nextVersion,nome_arquivo:file.name,arquivo_original_path:`${ano}/${mm}/${competenciaId}/original/${file.name}`,criado_por:user?.id,importado_por_nome:profile?.nome??null};
      if(hasExisting&&confirmVersion)insertData.competencia_pai_id=existing.id;
      const{error:compErr}=await supabase.from('competencias').insert(insertData);
      if(compErr)throw compErr;
      setProgress({stage:'Armazenando PDF...',pct:20});
      const comp:Competencia={id:competenciaId,mes,ano,status:'importada',versao:nextVersion,competencia_pai_id:hasExisting?existing.id:null,importado_por_nome:profile?.nome??null,arquivo_original_path:insertData.arquivo_original_path,arquivo_final_path:null,nome_arquivo:file.name,criado_por:user?.id??null,created_at:new Date().toISOString()};
      await uploadOriginal(comp,file,file.name);
      setProgress({stage:'Registrando hash...',pct:35});
      await supabase.from('arquivo_hashes').insert({hash_sha256:hash,nome_arquivo:file.name,competencia_id:competenciaId,usuario_id:user?.id});
      setProgress({stage:`Inserindo ${editableRows.length} registros...`,pct:45});
      const rowsParaImportar=editableRows.filter(r=>!isCursoExcluido(r.curso));
      if(!rowsParaImportar.length)throw new Error('Todos os registros pertencem ao curso Medicina, que possui processamento separado.');
      if(rowsParaImportar.length!==editableRows.length){
        setEditableRows(rowsParaImportar);
      }
      const payload=rowsParaImportar.map(r=>({competencia_id:competenciaId,curso:r.curso,codigo_professor:r.codigo_professor,professor:r.professor,funcao:r.funcao,turma:r.turma,disciplina:r.disciplina,carga_horaria:r.carga_horaria,salario_hora:r.salario_hora,comp_sal:r.comp_sal,data_inicio:r.data_inicio,data_fim:r.data_fim,data_demissao:r.data_demissao,comparacao_tipo:(r as any)._comparacao||'primeira_competencia',comparacao_detalhes:(r as any)._comparacao_detalhes||null}));
      for(let i=0;i<payload.length;i+=300){setProgress({stage:`Inserindo... ${Math.min(i+300,payload.length)}/${payload.length}`,pct:45+Math.round((i/payload.length)*45)});const{error}=await supabase.from('registros').insert(payload.slice(i,i+300));if(error)throw error;}
      setProgress({stage:'Finalizando...',pct:95});
      await supabase.from('competencias').update({processed_at:new Date().toISOString()}).eq('id',competenciaId);
      setProgress({stage:'Verificando divergencias anteriores...',pct:97});
      try{
        const herdadas=await herdarDivergencias(competenciaId);
        if(herdadas>0){console.log(`${herdadas} divergencia(s) herdada(s) de competencias anteriores.`);}
      }catch(err){console.error('Erro ao herdar divergencias:',err);}
      setProgress({stage:'Concluido!',pct:100});
      qc.invalidateQueries({queryKey:['competencias']});setPhase('done');
      setTimeout(()=>{setPhase('form');setFile(null);setResult(null);setEditableRows([]);setDiscardedRows([]);setShowDiscarded(false);setErrors([]);setConfirmVersion(false);},1500);
    }catch(e:any){
      if(competenciaId){await supabase.from('registros').delete().eq('competencia_id',competenciaId);await supabase.from('competencias').delete().eq('id',competenciaId);}
      setErrors([`Erro ao salvar: ${e.message}`]);setPhase('error');
    }finally{setBusy(false)}
  }

  function editRow(idx:number,field:string,value:any){setEditableRows(prev=>{const next=[...prev];(next[idx] as any)[field]=value;return next;});}
  function removeRow(idx:number){setEditableRows(prev=>prev.filter((_,i)=>i!==idx));}
  function resetForm(){setPhase('form');setFile(null);setResult(null);setEditableRows([]);setDiscardedRows([]);setShowDiscarded(false);setErrors([]);setConfirmVersion(false);setProgress({stage:'',pct:0});}

  if(!canImport(profile?.perfil))return<Card><p>Sem permissao para importar.</p></Card>;

  if(phase==='form')return(
    <Card>
      <h2>Importar PDF</h2>
      <p style={{color:'var(--text-muted)',fontSize:13,marginBottom:16}}>Selecione o mes, ano e o PDF do relatorio RM Fluxus.</p>
      {hasExisting&&!confirmVersion&&(
        <div style={{marginBottom:16,padding:14,background:'var(--warning-bg)',borderRadius:8,border:'1px solid #f5c6c6'}}>
          <p style={{margin:0,color:'#92400e',fontSize:13,fontWeight:600}}><AlertTriangle size={14} style={{verticalAlign:'middle',marginRight:6}}/>Ja existe competencia para {competenciaLabel(mes,ano)} (v{existing.versao})</p>
          <p style={{margin:'6px 0 0',color:'#92400e',fontSize:12}}>Ultimo: {existing.nome_arquivo} - {statusLabel[existing.status]}</p>
        </div>
      )}
      {hasExisting&&confirmVersion&&(
        <div style={{marginBottom:16,padding:14,background:'var(--warning-bg)',borderRadius:8,border:'1px solid #f5c6c6'}}>
          <p style={{margin:0,color:'#92400e',fontSize:13,fontWeight:600}}>Criar versao {nextVersion} para {competenciaLabel(mes,ano)}?</p>
          <p style={{margin:'6px 0 0',color:'#92400e',fontSize:12}}>A versao anterior (v{existing.versao}) sera preservada.</p>
          <Button className="btn-secondary" style={{marginTop:8}} onClick={()=>setConfirmVersion(false)}>Cancelar</Button>
        </div>
      )}
      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:16,marginBottom:20}}>
        <label style={{fontSize:13,fontWeight:500}}>Mes<select value={mes} onChange={e=>{setMes(+e.target.value);setConfirmVersion(false)}} style={{marginTop:4,width:'100%'}}>{MESES.map(m=><option key={m.val} value={m.val}>{m.label}</option>)}</select></label>
        <label style={{fontSize:13,fontWeight:500}}>Ano<input type="number" value={ano} onChange={e=>{setAno(+e.target.value);setConfirmVersion(false)}} style={{marginTop:4,width:'100%'}}/></label>
      </div>
      <div onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop} onClick={()=>fileInputRef.current?.click()}
        style={{border:`2px dashed ${dragOver?'var(--primary)':'var(--border)'}`,borderRadius:12,padding:'32px 24px',textAlign:'center',cursor:'pointer',background:dragOver?'var(--primary-bg)':'var(--bg)',transition:'all 0.2s',marginBottom:16}}>
        <input ref={fileInputRef} type="file" accept="application/pdf,.pdf" style={{display:'none'}} onChange={ev=>handleFileSelect(ev.target.files?.[0]||null)}/>
        {file?(
          <div style={{display:'flex',alignItems:'center',justifyContent:'center',gap:12}}>
            <File size={32} style={{color:'var(--primary)'}}/>
            <div style={{textAlign:'left'}}><b>{file.name}</b><small style={{display:'block',color:'var(--text-muted)'}}>{(file.size/1024/1024).toFixed(2)} MB</small></div>
            <button onClick={ev=>{ev.stopPropagation();handleFileSelect(null)}} style={{background:'none',border:0,cursor:'pointer',color:'var(--danger)',padding:4}}><X size={18}/></button>
          </div>
        ):(
          <div style={{display:'flex',flexDirection:'column',alignItems:'center',gap:4}}>
            <UploadIcon size={32} style={{color:'var(--text-muted)',marginBottom:8}}/>
            <p style={{margin:0,fontWeight:600}}>Arraste e solte o PDF aqui</p>
            <p style={{margin:0,fontSize:13,color:'var(--text-muted)'}}>ou clique para selecionar</p>
            <p style={{margin:0,fontSize:11,color:'var(--text-muted)'}}>PDF - Maximo 50 MB</p>
          </div>
        )}
      </div>
      {errors.length>0&&<div style={{marginBottom:16}}>{errors.map((err,i)=><div key={i} style={{padding:'10px 14px',background:'var(--danger-bg)',color:'#9b2c2c',borderRadius:8,fontSize:13,marginBottom:8,border:'1px solid #f5c6c6'}}>{err}</div>)}</div>}
      <Button onClick={()=>{if(hasExisting&&!confirmVersion)setConfirmVersion(true);else handleExtract()}} disabled={!file||busy||errors.length>0} style={{width:'100%',justifyContent:'center'}}>
        {busy?'Processando...':confirmVersion?`Criar v${nextVersion}`:'Analisar PDF'}
      </Button>
    </Card>
  );

  if(phase==='extracting')return(<Card><div style={{textAlign:'center',padding:'32px 0'}}><Loader2 size={32} className="spin" style={{color:'var(--primary)',margin:'0 auto 16px'}}/><p style={{fontWeight:600,marginBottom:8}}>{progress.stage}</p><div style={{background:'var(--border)',borderRadius:99,height:6,overflow:'hidden',maxWidth:400,margin:'0 auto'}}><div style={{background:'var(--primary)',height:'100%',width:`${progress.pct}%`,transition:'width 0.3s'}}/></div><p style={{color:'var(--text-muted)',fontSize:12,marginTop:8}}>{progress.pct}%</p></div></Card>);

  const filteredRows=editableRows.filter((r,i)=>{
    if(cursoFilter!=='all'&&r.curso!==cursoFilter)return false;
    if(statusFilter==='valid'&&!r._valid)return false;
    if(statusFilter==='review'&&r._valid)return false;
    return true;
  });

  const validCount=editableRows.filter(r=>r._valid).length;
  const reviewCount=editableRows.filter(r=>!r._valid).length;
  const canConfirm=validCount>0;

  const acceptedValue=editableRows.reduce((a,r)=>a+(r.comp_sal||0),0);
  const discardedValue=discardedRows.reduce((a,r)=>a+(r.comp_sal||0),0);
  const acceptedCursos=[...new Set(editableRows.map(r=>r.curso))].sort();
  const cursoFilterOptions=[...new Set([...acceptedCursos,cursoFilter!=='all'?cursoFilter:null].filter((c):c is string=>c!==null))];

  if(phase==='preview')return(<>
    <Card>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'start',flexWrap:'wrap',gap:16}}>
        <div><h2 style={{margin:'0 0 4px'}}>Pre-visualizacao</h2><p style={{color:'var(--text-muted)',fontSize:13}}>Revise antes de confirmar.</p></div>
        <div style={{display:'flex',gap:8}}>
          <Button onClick={handleConfirmImport} disabled={busy||!canConfirm}>{busy?<><Loader2 size={16} className="spin"/>Salvando...</>:<><FileCheck size={16}/>Confirmar ({validCount} validos)</>}</Button>
          <Button className="btn-secondary" onClick={resetForm}>Cancelar</Button>
        </div>
      </div>
      {!canConfirm&&(
        <div style={{marginTop:12,padding:'10px 14px',background:'var(--danger-bg)',color:'#9b2c2c',borderRadius:8,fontSize:13,border:'1px solid #f5c6c6'}}>
          <AlertTriangle size={14} style={{verticalAlign:'middle',marginRight:6}}/>
          Nenhum registro valido encontrado. Corrija os registros antes de confirmar.
        </div>
      )}
      {result?.warnings&&result.warnings.length>0&&(
        <div style={{marginTop:12}}>
          {result.warnings.map((w,i)=>(<div key={i} style={{padding:'8px 12px',background:'var(--warning-bg)',color:'#92400e',borderRadius:8,fontSize:12,marginBottom:6,border:'1px solid #f5c6c6'}}>{w}</div>))}
        </div>
      )}
      <div className="cards" style={{marginTop:16}}>
        <Card><small>Paginas processadas</small><strong>{result?.totalPages||0}</strong></Card>
        <Card><small>Registros no PDF</small><strong>{result?.totalRecords||0}</strong></Card>
        <Card><small>Registros aceitos</small><strong style={{color:'var(--success)'}}>{editableRows.length}</strong></Card>
        <Card><small>Medicina desconsiderados</small><strong style={{color:discardedRows.length>0?'var(--danger)':'var(--text-muted)'}}>{discardedRows.length}</strong></Card>
        <Card><small>Cursos aceitos</small><strong>{acceptedCursos.length}</strong></Card>
        <Card><small>Valor total aceito</small><strong>{acceptedValue.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</strong></Card>
        <Card><small>Valor desconsiderado</small><strong style={{color:discardedValue>0?'var(--danger)':'var(--text-muted)'}}>{discardedValue.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</strong></Card>
        <Card><small>Validos</small><strong style={{color:'var(--success)'}}>{validCount}</strong></Card>
        <Card><small>Revisao</small><strong style={{color:reviewCount>0?'var(--danger)':'var(--text-muted)'}}>{reviewCount}</strong></Card>
      </div>
      {discardedRows.length>0&&(
        <div style={{marginTop:12,padding:'10px 14px',background:'var(--warning-bg)',color:'#92400e',borderRadius:8,fontSize:13,border:'1px solid #f5c6c6'}}>
          <AlertTriangle size={14} style={{verticalAlign:'middle',marginRight:6}}/>
          O curso Medicina possui processamento separado. Seus registros foram identificados, mas não serão importados para este sistema.
        </div>
      )}
      {result?.pagesWithErrors&&result.pagesWithErrors.length>0&&(
        <div style={{marginTop:12,fontSize:12,color:'var(--text-muted)'}}>
          Paginas com falha: {result.pagesWithErrors.join(', ')}
        </div>
      )}
      <div style={{display:'flex',gap:8,marginTop:16,flexWrap:'wrap',alignItems:'center'}}>
        <span style={{fontSize:12,color:'var(--text-muted)'}}>Filtrar:</span>
        <select value={cursoFilter} onChange={e=>setCursoFilter(e.target.value)} style={{fontSize:12,padding:'4px 8px',border:'1px solid var(--border)',borderRadius:4}}>
          <option value="all">Todos os cursos</option>
          {cursoFilterOptions.map(c=>(<option key={c} value={c}>{c}</option>))}
        </select>
        <select value={statusFilter} onChange={e=>setStatusFilter(e.target.value as any)} style={{fontSize:12,padding:'4px 8px',border:'1px solid var(--border)',borderRadius:4}}>
          <option value="all">Todos</option>
          <option value="valid">Validos</option>
          <option value="review">Em revisao</option>
        </select>
        {cursoFilter!=='all'||statusFilter!=='all'?(
          <span style={{fontSize:12,color:'var(--primary)',cursor:'pointer'}} onClick={()=>{setCursoFilter('all');setStatusFilter('all')}}>Limpar filtros</span>
        ):null}
        <span style={{fontSize:12,color:'var(--text-muted)',marginLeft:'auto'}}>{filteredRows.length} registros</span>
      </div>
    </Card>
    <Card style={{marginTop:16}}>
      <div style={{overflowX:'auto',maxHeight:500,overflowY:'auto'}}>
        <table style={{width:'100%',borderCollapse:'collapse',fontSize:11}}>
          <thead style={{position:'sticky',top:0,zIndex:1}}><tr style={{background:'var(--primary-bg)'}}>
            <th style={{padding:'6px 8px'}}>#</th>
            <th style={{padding:'6px 8px',textAlign:'left'}}>Curso</th>
            <th style={{padding:'6px 8px',textAlign:'left'}}>Cod.</th>
            <th style={{padding:'6px 8px',textAlign:'left'}}>Professor</th>
            <th style={{padding:'6px 8px',textAlign:'left'}}>Funcao</th>
            <th style={{padding:'6px 8px',textAlign:'left'}}>Turma</th>
            <th style={{padding:'6px 8px',textAlign:'left'}}>Disciplina</th>
            <th style={{padding:'6px 8px',textAlign:'right'}}>CH</th>
            <th style={{padding:'6px 8px',textAlign:'right'}}>S.Hora</th>
            <th style={{padding:'6px 8px',textAlign:'right'}}>Comp Sal</th>
            <th style={{padding:'6px 8px'}}>Dt.Inicio</th>
            <th style={{padding:'6px 8px'}}>Dt.Fim</th>
            <th style={{padding:'6px 8px'}}>Dt.Dem.</th>
            <th style={{padding:'6px 8px'}}>Status</th>
            <th style={{padding:'6px 8px'}}></th>
          </tr></thead>
          <tbody>{filteredRows.map((r,i)=>{
            const realIdx=editableRows.indexOf(r);
            return(
            <tr key={realIdx} style={{background:r._valid?'transparent':'var(--danger-bg)',borderBottom:'1px solid var(--border)'}}>
              <td style={{padding:'4px 8px',color:'var(--text-muted)'}}>{realIdx+1}</td>
              <td style={{padding:'4px 8px'}}><input value={r.curso} onChange={ev=>editRow(realIdx,'curso',ev.target.value)} style={{width:120,border:'1px solid var(--border)',borderRadius:4,padding:'3px 5px',fontSize:11}}/></td>
              <td style={{padding:'4px 8px'}}><input value={r.codigo_professor} onChange={ev=>editRow(realIdx,'codigo_professor',ev.target.value)} style={{width:65,border:'1px solid var(--border)',borderRadius:4,padding:'3px 5px',fontSize:11}}/></td>
              <td style={{padding:'4px 8px'}}><input value={r.professor} onChange={ev=>editRow(realIdx,'professor',ev.target.value)} style={{width:140,border:'1px solid var(--border)',borderRadius:4,padding:'3px 5px',fontSize:11}}/></td>
              <td style={{padding:'4px 8px'}}><input value={r.funcao} onChange={ev=>editRow(realIdx,'funcao',ev.target.value)} style={{width:90,border:'1px solid var(--border)',borderRadius:4,padding:'3px 5px',fontSize:11}}/></td>
              <td style={{padding:'4px 8px'}}><input value={r.turma} onChange={ev=>editRow(realIdx,'turma',ev.target.value)} style={{width:80,border:'1px solid var(--border)',borderRadius:4,padding:'3px 5px',fontSize:11}}/></td>
              <td style={{padding:'4px 8px'}}><input value={r.disciplina} onChange={ev=>editRow(realIdx,'disciplina',ev.target.value)} style={{width:120,border:'1px solid var(--border)',borderRadius:4,padding:'3px 5px',fontSize:11}}/></td>
              <td style={{padding:'4px 8px',textAlign:'right'}}><input type="number" value={r.carga_horaria??''} onChange={ev=>editRow(realIdx,'carga_horaria',ev.target.value?Number(ev.target.value):null)} style={{width:50,border:'1px solid var(--border)',borderRadius:4,padding:'3px 5px',fontSize:11,textAlign:'right'}}/></td>
              <td style={{padding:'4px 8px',textAlign:'right'}}><input type="number" value={r.salario_hora??''} onChange={ev=>editRow(realIdx,'salario_hora',ev.target.value?Number(ev.target.value):null)} style={{width:50,border:'1px solid var(--border)',borderRadius:4,padding:'3px 5px',fontSize:11,textAlign:'right'}}/></td>
              <td style={{padding:'4px 8px',textAlign:'right'}}><input type="number" value={r.comp_sal??''} onChange={ev=>editRow(realIdx,'comp_sal',ev.target.value?Number(ev.target.value):null)} style={{width:65,border:'1px solid var(--border)',borderRadius:4,padding:'3px 5px',fontSize:11,textAlign:'right'}}/></td>
              <td style={{padding:'4px 8px'}}><input value={r.data_inicio??''} onChange={ev=>editRow(realIdx,'data_inicio',ev.target.value||null)} style={{width:75,border:'1px solid var(--border)',borderRadius:4,padding:'3px 5px',fontSize:11}}/></td>
              <td style={{padding:'4px 8px'}}><input value={r.data_fim??''} onChange={ev=>editRow(realIdx,'data_fim',ev.target.value||null)} style={{width:75,border:'1px solid var(--border)',borderRadius:4,padding:'3px 5px',fontSize:11}}/></td>
              <td style={{padding:'4px 8px'}}><input value={r.data_demissao??''} onChange={ev=>editRow(realIdx,'data_demissao',ev.target.value||null)} style={{width:75,border:'1px solid var(--border)',borderRadius:4,padding:'3px 5px',fontSize:11}}/></td>
              <td style={{padding:'4px 8px'}}>{r._valid?<Badge tone="green">OK</Badge>:<span style={{color:'var(--danger)',fontSize:11,whiteSpace:'nowrap'}}><AlertTriangle size={11}/> {r._issues.length}</span>}</td>
              <td style={{padding:'4px 8px'}}><button onClick={()=>removeRow(realIdx)} style={{background:'none',border:0,cursor:'pointer',color:'var(--danger)',padding:4}}><X size={13}/></button></td>
            </tr>);
          })}</tbody>
        </table>
      </div>
    </Card>
    {discardedRows.length>0&&(
      <Card style={{marginTop:16}}>
        <button onClick={()=>setShowDiscarded(v=>!v)} style={{width:'100%',background:'none',border:0,cursor:'pointer',padding:0,textAlign:'left',display:'flex',alignItems:'center',gap:8}}>
          <span style={{fontWeight:600,fontSize:14}}>Registros desconsiderados</span>
          <Badge tone="red">{discardedRows.length}</Badge>
          <span style={{marginLeft:'auto',color:'var(--text-muted)',fontSize:12}}>{showDiscarded?'Ocultar':'Mostrar'} ({discardedRows.length} de {result?.totalRecords||0} do PDF)</span>
        </button>
        <p style={{margin:'6px 0 0',fontSize:12,color:'var(--text-muted)'}}>Somente consulta. Estes registros não podem ser selecionados, corrigidos ou confirmados. O PDF original permanece armazenado intacto.</p>
        {showDiscarded&&(
          <div style={{overflowX:'auto',marginTop:12}}>
            <table style={{width:'100%',borderCollapse:'collapse',fontSize:11}}>
              <thead><tr style={{background:'var(--danger-bg)'}}>
                <th style={{padding:'6px 8px',textAlign:'left'}}>Curso</th>
                <th style={{padding:'6px 8px',textAlign:'left'}}>Cod.</th>
                <th style={{padding:'6px 8px',textAlign:'left'}}>Professor</th>
                <th style={{padding:'6px 8px',textAlign:'left'}}>Turma</th>
                <th style={{padding:'6px 8px',textAlign:'left'}}>Disciplina</th>
                <th style={{padding:'6px 8px',textAlign:'right'}}>Comp. Sal.</th>
                <th style={{padding:'6px 8px',textAlign:'left'}}>Motivo</th>
              </tr></thead>
              <tbody>{discardedRows.map((r,i)=>(
                <tr key={i} style={{background:'var(--danger-bg)',borderBottom:'1px solid var(--border)'}}>
                  <td style={{padding:'4px 8px'}}>{r.curso}</td>
                  <td style={{padding:'4px 8px'}}>{r.codigo_professor}</td>
                  <td style={{padding:'4px 8px'}}>{r.professor}</td>
                  <td style={{padding:'4px 8px'}}>{r.turma}</td>
                  <td style={{padding:'4px 8px'}}>{r.disciplina}</td>
                  <td style={{padding:'4px 8px',textAlign:'right'}}>{(r.comp_sal??0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</td>
                  <td style={{padding:'4px 8px',color:'var(--danger)'}}>{MOTIVO_CURSO_EXCLUIDO}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Card>
    )}
  </>);

  if(phase==='uploading')return(<Card><div style={{textAlign:'center',padding:'32px 0'}}><Loader2 size={32} className="spin" style={{color:'var(--primary)',margin:'0 auto 16px'}}/><p style={{fontWeight:600,marginBottom:8}}>{progress.stage}</p><div style={{background:'var(--border)',borderRadius:99,height:6,overflow:'hidden',maxWidth:400,margin:'0 auto'}}><div style={{background:'var(--primary)',height:'100%',width:`${progress.pct}%`,transition:'width 0.3s'}}/></div></div></Card>);

  if(phase==='done')return(<Card><div style={{textAlign:'center',padding:'32px 0'}}><CheckCircle2 size={40} style={{color:'var(--success)',margin:'0 auto 16px'}}/><p style={{fontWeight:600,fontSize:16}}>Importacao concluida!</p></div></Card>);

  if(phase==='error')return(<Card><div style={{textAlign:'center',padding:'32px 0'}}><AlertTriangle size={40} style={{color:'var(--danger)',margin:'0 auto 16px'}}/><p style={{fontWeight:600,fontSize:16,color:'var(--danger)'}}>Erro</p><div style={{maxWidth:500,margin:'16px auto 0'}}>{errors.map((err,i)=><div key={i} style={{padding:'10px 14px',background:'var(--danger-bg)',color:'#9b2c2c',borderRadius:8,fontSize:13,marginBottom:8,border:'1px solid #f5c6c6'}}>{err}</div>)}</div><Button onClick={resetForm} style={{marginTop:16}}>Voltar</Button></div></Card>);

  return null;
}

function TabArquivos(){
  const{data:competencias=[],isLoading}=useQuery({queryKey:['competencias'],queryFn:async()=>{
    const{data,error}=await supabase.from('competencias').select('*,registros(*)').order('ano',{ascending:false}).order('mes',{ascending:false}).order('versao',{ascending:false});
    if(error)throw error;return data;
  }});

  const grouped=competencias.reduce((acc,c)=>{
    const key=`${c.mes}/${c.ano}`;
    if(!acc[key])acc[key]=[];
    acc[key].push(c);
    return acc;
  },{} as Record<string,any[]>);

  if(isLoading)return<p>Carregando...</p>;

  return(
    <>
      {Object.keys(grouped).length===0?(
        <Card style={{textAlign:'center',padding:'48px 24px'}}>
          <p style={{color:'var(--text-muted)',margin:0}}>Nenhum arquivo importado.</p>
        </Card>
      ):(
        <div className="tableWrap">
          <table>
            <thead>
              <tr>
                <th>Competencia</th>
                <th>PDF Original</th>
                <th>Data</th>
                <th>Registros</th>
                <th>Status</th>
                <th>Progresso</th>
                <th>PDF Final</th>
                <th>Versoes</th>
                <th>Acoes</th>
              </tr>
            </thead>
            <tbody>
              {(Object.entries(grouped) as [string,any[]][]).map(([key,items])=>{
                const latest=items[0];
                const rs:Registro[]=latest.registros||[];
                const total=rs.length;
                const aprovados=rs.filter(r=>r.status_adm==='aprovado').length;
                const pct=total?Math.round((aprovados/total)*100):0;
                return(
                  <tr key={key}>
                    <td><b>{competenciaLabel(latest.mes,latest.ano)}</b>{items.length>1&&<small>{items.length} versoes</small>}</td>
                    <td><small>{latest.nome_arquivo}</small></td>
                    <td><small>{latest.created_at?new Date(latest.created_at).toLocaleDateString('pt-BR'):'-'}</small></td>
                    <td><b>{total}</b></td>
                    <td><Badge tone={latest.status==='finalizada'?'green':latest.status==='revisao'?'red':'amber'}>{statusLabel[latest.status]}</Badge></td>
                    <td>
                      <div style={{display:'flex',alignItems:'center',gap:6}}>
                        <div style={{flex:1,height:5,background:'var(--border)',borderRadius:3,overflow:'hidden',minWidth:50}}>
                          <div style={{height:'100%',background:pct===100?'var(--success)':'var(--primary)',width:`${pct}%`}}/>
                        </div>
                        <small style={{minWidth:30,textAlign:'right'}}>{pct}%</small>
                      </div>
                    </td>
                    <td>{latest.arquivo_final_path?<Badge tone="green">Sim</Badge>:<Badge tone="gray">Nao</Badge>}</td>
                    <td><small>v{latest.versao}</small></td>
                    <td>
                      <div style={{display:'flex',gap:4}}>
                        <Button onClick={()=>downloadOriginalPdf(latest as Competencia)} className="btn-secondary" style={{fontSize:11,padding:'4px 8px'}} title="Baixar original"><FileText size={13}/></Button>
                        {latest.arquivo_final_path&&<Button onClick={()=>downloadFinalPdf(latest as Competencia,rs as Registro[])} className="btn-secondary" style={{fontSize:11,padding:'4px 8px'}} title="Baixar final"><FileDown size={13}/></Button>}
                        {items.length>1&&<Button onClick={()=>downloadPreviousVersions(latest as Competencia)} className="btn-secondary" style={{fontSize:11,padding:'4px 8px'}} title="Versoes"><History size={13}/></Button>}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
