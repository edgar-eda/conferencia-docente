import{useMemo,useState,useCallback,useEffect,useRef}from'react';
import{useSearchParams}from'react-router-dom';
import{useQuery,useQueryClient}from'@tanstack/react-query';
import{supabase}from'../lib/supabase';
import{Badge,Button,Card}from'../components';
import{useAuth}from'../AuthContext';
import{ch,brl,competenciaLabel,comparisonLabel,comparisonTone,statusLabel,rowColorClass,rowStatusLabel,professorKey,professorCourseKey,isExactDuplicate}from'../lib/utils';
import{isAdm,canResolveDivergence,canAddObservation}from'../lib/permissions';
import{aprovarRegistro,reabrirRegistro,adicionarObservacao,formatAjusteRmDisplay,resolverDivergenciaHerdada}from'../lib/conferencia';
import type{Competencia,Registro,ObservacaoRegistro}from'../types';
import{ChevronLeft,ChevronRight,CheckSquare,Square,Loader2,Plus,X,Eye,History,AlertTriangle}from'lucide-react';

type TabKey='pendentes'|'aprovados'|'divergencias'|'todos';
type ModalTab='registros'|'observacoes';
type ActionModalType='aprovado'|'divergencia'|'observacao'|'complemento'|'reabrir'|'historico'|null;

const PAGE_SIZES=[25,50,100];

export default function Conferencia(){
  const{profile}=useAuth(),qc=useQueryClient();
  const[searchParams]=useSearchParams();
  const[q,setQ]=useState(''),
    [cursoFilter,setCursoFilter]=useState(''),
    [statusFilter,setStatusFilter]=useState(''),
    [compFilter,setCompFilter]=useState(''),
    [tab,setTab]=useState<TabKey>('pendentes'),
    [selected,setSelected]=useState<Set<string>>(new Set()),
    [page,setPage]=useState(0),
    [pageSize,setPageSize]=useState(25),
    [busy,setBusy]=useState(false),
    [actionMsg,setActionMsg]=useState('');

  const[profModalOpen,setProfModalOpen]=useState(false);
  const[profModalCourseKey,setProfModalCourseKey]=useState('');
  const[profModalTab,setProfModalTab]=useState<ModalTab>('registros');
  const[profModalSelectedRecords,setProfModalSelectedRecords]=useState<Set<string>>(new Set());
  const[actionModal,setActionModal]=useState<ActionModalType>(null);
  const[actionTarget,setActionTarget]=useState<Registro|null>(null);
  const[observacao,setObservacao]=useState('');
  const[complemento,setComplemento]=useState('');
  const[justificativa,setJustificativa]=useState('');
  const[ajusteRm,setAjusteRm]=useState<boolean>(false);
  const[divergenciaTipo,setDivergenciaTipo]=useState('');
  const[divergenciaDescricao,setDivergenciaDescricao]=useState('');
  const[divergenciaObservacao,setDivergenciaObservacao]=useState('');
  const[confirmBulk,setConfirmBulk]=useState<{action:string;count:number;turmas:string[];disciplinas:string[];total:number;alerts:number;divs:number;hasHerdada:boolean}|null>(null);
  const[modalResolucaoHerdada,setModalResolucaoHerdada]=useState<{registro:Registro;resposta:'corrigida'|'pendente'|'verificar_depois'|null}|null>(null);
  const[justificativaResolucao,setJustificativaResolucao]=useState('');
  const[showUnsavedConfirm,setShowUnsavedConfirm]=useState(false);
  const[pendingClose,setPendingClose]=useState<(()=>void)|null>(null);
  const lastButtonRef=useRef<HTMLButtonElement|null>(null);
  const actionModalRef=useRef<HTMLDivElement|null>(null);

  const{data:competencias=[],isLoading:loadingComps}=useQuery({queryKey:['competencias'],queryFn:async()=>{
    const{data,error}=await supabase.from('competencias').select('*,registros(*)').order('ano',{ascending:false}).order('mes',{ascending:false}).order('versao',{ascending:false});
    if(error)throw error;return data;
  }});

  const [competenciaId, setCompetenciaId] = useState<string | undefined>(searchParams.get('competencia') || undefined);

  useEffect(() => {
    const cParam = searchParams.get('curso');
    const compParam = searchParams.get('competencia');
    if (cParam) setCursoFilter(cParam);
    if (compParam) setCompetenciaId(compParam);
  }, [searchParams]);
  const selectedComp=competencias.find(c=>c.id===competenciaId)||competencias[0];
  const rows:Registro[]=selectedComp?.registros||[];
  const comp:Competencia|undefined=selectedComp;
  const isActive=comp?comp.status!=='finalizada':false;

  const{profile:currentProfile}=useAuth();
  const admUser=isAdm(currentProfile?.perfil);

  const tabCounts=useMemo(()=>({
    pendentes:rows.filter(r=>r.status_adm==='pendente').length,
    aprovados:rows.filter(r=>r.status_adm==='aprovado'&&r.divergencia_status==='sem_divergencia').length,
    divergencias:rows.filter(r=>r.status_adm==='aprovado'&&(r.divergencia_status==='aberta'||r.divergencia_status==='herdada')).length,
    todos:rows.length,
  }),[rows]);

  const tabs=useMemo(()=>[
    {key:'pendentes' as TabKey,label:'Pendentes',count:tabCounts.pendentes},
    {key:'aprovados' as TabKey,label:'Aprovados',count:tabCounts.aprovados},
    {key:'divergencias' as TabKey,label:'Divergencias',count:tabCounts.divergencias},
    {key:'todos' as TabKey,label:'Todos',count:tabCounts.todos},
  ],[tabCounts]);

  const cursos=useMemo(()=>[...new Set(rows.map(r=>r.curso))].sort(),[rows]);
  const comparacoes=useMemo(()=>[...new Set(rows.map(r=>r.comparacao_tipo))].sort(),[rows]);

  const filteredRows=useMemo(()=>rows.filter(r=>{
    if(q&&!`${r.professor} ${r.disciplina} ${r.curso} ${r.codigo_professor} ${r.turma}`.toLowerCase().includes(q.toLowerCase()))return false;
    if(cursoFilter&&r.curso!==cursoFilter)return false;
    if(compFilter&&r.comparacao_tipo!==compFilter)return false;
    if(statusFilter){
      if(statusFilter==='pendente_adm'&&r.status_adm!=='pendente')return false;
      if(statusFilter==='aprovado_adm'&&!(r.status_adm==='aprovado'&&r.divergencia_status==='sem_divergencia'))return false;
      if(statusFilter==='divergencia_adm'&&!(r.status_adm==='aprovado'&&(r.divergencia_status==='aberta'||r.divergencia_status==='herdada')))return false;
    }
    if(tab==='pendentes')return r.status_adm==='pendente';
    if(tab==='aprovados')return r.status_adm==='aprovado'&&r.divergencia_status==='sem_divergencia';
    if(tab==='divergencias')return r.status_adm==='aprovado'&&(r.divergencia_status==='aberta'||r.divergencia_status==='herdada');
    return true;
  }),[rows,q,cursoFilter,statusFilter,compFilter,tab]);

  const totalPages=Math.ceil(filteredRows.length/pageSize);
  const pagedRows=filteredRows.slice(page*pageSize,(page+1)*pageSize);

  function toggleSelect(id:string){setSelected(prev=>{const n=new Set(prev);if(n.has(id))n.delete(id);else n.add(id);return n})}
  function toggleSelectAll(){if(selected.size===pagedRows.length)setSelected(new Set());else setSelected(new Set(pagedRows.map(r=>r.id)))}

  const openProfModal=useCallback((key:string)=>{
    setProfModalCourseKey(key);
    setProfModalTab('registros');
    setProfModalSelectedRecords(new Set());
    setObservacao('');
    setComplemento('');
    setJustificativa('');
    setAjusteRm(false);
    setDivergenciaTipo('');
    setDivergenciaDescricao('');
    setDivergenciaObservacao('');
    setConfirmBulk(null);
    setProfModalOpen(true);
  },[]);

  const closeProfModal=useCallback(()=>{
    if((observacao.trim()||complemento.trim()||justificativa.trim())&&profModalOpen){
      if(!window.confirm('Ha texto nao salvo. Deseja fechar mesmo assim?'))return;
    }
    setProfModalOpen(false);
    setProfModalCourseKey('');
    setProfModalSelectedRecords(new Set());
    setConfirmBulk(null);
  },[observacao,complemento,justificativa,profModalOpen]);

  useEffect(()=>{
    if(!profModalOpen)return;
    const handler=(e:KeyboardEvent)=>{if(e.key==='Escape')closeProfModal()};
    document.addEventListener('keydown',handler);
    return()=>document.removeEventListener('keydown',handler);
  },[profModalOpen,closeProfModal]);

  const openActionModal=useCallback((type:ActionModalType,record:Registro,btn?:HTMLButtonElement)=>{
    setActionModal(type);
    setActionTarget(record);
    setObservacao('');
    setComplemento('');
    setJustificativa('');
    setAjusteRm(false);
    setDivergenciaTipo('');
    setDivergenciaDescricao('');
    setDivergenciaObservacao('');
    setJustificativaResolucao('');
    if(btn)lastButtonRef.current=btn;
  },[]);

  const closeActionModal=useCallback(()=>{
    const hasUnsaved=observacao.trim()||complemento.trim()||justificativa.trim()||divergenciaDescricao.trim()||divergenciaObservacao.trim()||justificativaResolucao.trim();
    if(hasUnsaved){
      setPendingClose(()=>()=>{
        setActionModal(null);setActionTarget(null);setObservacao('');setComplemento('');setJustificativa('');setAjusteRm(false);setDivergenciaTipo('');setDivergenciaDescricao('');setDivergenciaObservacao('');setJustificativaResolucao('');
        setTimeout(()=>lastButtonRef.current?.focus(),0);
      });
      setShowUnsavedConfirm(true);
      return;
    }
    setActionModal(null);setActionTarget(null);setObservacao('');setComplemento('');setJustificativa('');setAjusteRm(false);setDivergenciaTipo('');setDivergenciaDescricao('');setDivergenciaObservacao('');setJustificativaResolucao('');
    setTimeout(()=>lastButtonRef.current?.focus(),0);
  },[observacao,complemento,justificativa,divergenciaDescricao,divergenciaObservacao,justificativaResolucao]);

  useEffect(()=>{
    if(!actionModal)return;
    const handler=(e:KeyboardEvent)=>{if(e.key==='Escape')closeActionModal()};
    document.addEventListener('keydown',handler);
    return()=>document.removeEventListener('keydown',handler);
  },[actionModal,closeActionModal]);

  const profModalRecords=useMemo(()=>{
    return rows.filter(r=>professorCourseKey(r)===profModalCourseKey);
  },[rows,profModalCourseKey]);

  const profModalFirst=profModalRecords[0];

  const profModalAllByProfessor=useMemo(()=>{
    if(!profModalFirst)return[];
    return rows.filter(r=>professorKey(r)===professorKey(profModalFirst));
  },[rows,profModalFirst]);

  const profModalOtherCourses=useMemo(()=>{
    if(!profModalFirst)return[];
    const pk=professorKey(profModalFirst);
    const all=rows.filter(r=>professorKey(r)===pk);
    const ck=profModalCourseKey;
    const others=all.filter(r=>professorCourseKey(r)!==ck);
    const map=new Map<string,number>();
    others.forEach(r=>{map.set(r.curso,(map.get(r.curso)||0)+1)});
    return[...map.entries()].map(([curso,count])=>({curso,count}));
  },[rows,profModalFirst,profModalCourseKey]);

  const profModalSalaryTotal=useMemo(()=>{
    return profModalRecords.reduce((acc,r)=>acc+(r.comp_sal||0),0);
  },[profModalRecords]);

  const profModalSalaryTotalAll=useMemo(()=>{
    return profModalAllByProfessor.reduce((acc,r)=>acc+(r.comp_sal||0),0);
  },[profModalAllByProfessor]);

  const profModalSummary=useMemo(()=>{
    const disciplinas=new Set(profModalRecords.map(r=>r.disciplina));
    const turmas=new Set(profModalRecords.map(r=>r.turma));
    const pendentes=profModalRecords.filter(r=>r.status_adm==='pendente').length;
    const aprovadas=profModalRecords.filter(r=>r.status_adm==='aprovado'&&r.divergencia_status==='sem_divergencia').length;
    const divergencias=profModalRecords.filter(r=>r.status_adm==='aprovado'&&r.divergencia_status==='aberta').length;
    const herdadas=profModalRecords.filter(r=>r.status_adm==='aprovado'&&r.divergencia_status==='herdada').length;
    return{disciplinas:disciplinas.size,turmas:turmas.size,pendentes,aprovadas,divergencias,herdadas,total:profModalRecords.length,salaryTotal:profModalSalaryTotal};
  },[profModalRecords,profModalSalaryTotal]);

  const profModalDuplicates=useMemo(()=>{
    const dups:Registro[]=[];
    for(let i=0;i<profModalRecords.length;i++){
      for(let j=i+1;j<profModalRecords.length;j++){
        if(isExactDuplicate(profModalRecords[i],profModalRecords[j])){
          if(!dups.find(d=>d.id===profModalRecords[i].id))dups.push(profModalRecords[i]);
          if(!dups.find(d=>d.id===profModalRecords[j].id))dups.push(profModalRecords[j]);
        }
      }
    }
    return dups;
  },[profModalRecords]);

  function toggleProfModalRecord(id:string){
    setProfModalSelectedRecords(prev=>{const n=new Set(prev);if(n.has(id))n.delete(id);else n.add(id);return n});
  }
  function toggleAllProfModalRecords(){
    if(profModalSelectedRecords.size===profModalRecords.length)setProfModalSelectedRecords(new Set());
    else setProfModalSelectedRecords(new Set(profModalRecords.map(r=>r.id)));
  }

  function openConfirmBulk(action:string){
    const ids=[...profModalSelectedRecords];
    const recs=ids.map(id=>rows.find(r=>r.id===id)).filter(Boolean) as Registro[];
    const turmas=[...new Set(recs.map(r=>r.turma))];
    const disciplinas=[...new Set(recs.map(r=>r.disciplina))];
    const total=recs.reduce((a,r)=>a+(r.comp_sal||0),0);
    const alerts=recs.filter(r=>profModalDuplicates.some(d=>d.id===r.id)).length;
    const divs=recs.filter(r=>r.divergencia_status==='aberta').length;
    const hasHerdada=recs.some(r=>r.divergencia_status==='herdada');
    setConfirmBulk({action,count:ids.length,turmas,disciplinas,total,alerts,divs,hasHerdada});
  }

  async function aprovarRegistroHandler(){
    if(!actionTarget)return;
    setBusy(true);
    try{
      await aprovarRegistro({
        registro_id:actionTarget.id,
        observacao:observacao,
        ajuste_rm:ajusteRm,
      });
      setActionMsg('Registro aprovado.');
      setActionModal(null);setActionTarget(null);setObservacao('');setComplemento('');setJustificativa('');setAjusteRm(false);setDivergenciaTipo('');setDivergenciaDescricao('');setDivergenciaObservacao('');setJustificativaResolucao('');
      qc.invalidateQueries({queryKey:['competencias']});
    }catch(e:any){setActionMsg(`Erro: ${e.message}`)}finally{setBusy(false)}
  }

  async function aprovarComDivergenciaRegistro(){
    if(!actionTarget||!divergenciaDescricao.trim())return;
    setBusy(true);
    try{
      await aprovarRegistro({
        registro_id:actionTarget.id,
        observacao:observacao,
        ajuste_rm:ajusteRm,
        divergencia_tipo:divergenciaTipo,
        divergencia_descricao:divergenciaDescricao,
        divergencia_observacao:divergenciaObservacao,
      });
      setActionMsg('Registro aprovado com divergencia aberta.');
      setActionModal(null);setActionTarget(null);setObservacao('');setComplemento('');setJustificativa('');setAjusteRm(false);setDivergenciaTipo('');setDivergenciaDescricao('');setDivergenciaObservacao('');setJustificativaResolucao('');
      qc.invalidateQueries({queryKey:['competencias']});
    }catch(e:any){setActionMsg(`Erro: ${e.message}`)}finally{setBusy(false)}
  }

  async function adicionarObservacaoAdmRegistro(){
    if(!actionTarget||!observacao.trim())return;
    setBusy(true);
    try{
      await adicionarObservacao(actionTarget.id, observacao, 'observacao', 'conferencia');
      setActionMsg('Observacao adicionada.');
      setActionModal(null);setActionTarget(null);setObservacao('');setComplemento('');setJustificativa('');setAjusteRm(false);setDivergenciaTipo('');setDivergenciaDescricao('');setDivergenciaObservacao('');setJustificativaResolucao('');
    }catch(e:any){setActionMsg(`Erro: ${e.message}`)}finally{setBusy(false)}
  }

  async function adicionarComplementoAdmRegistro(){
    if(!actionTarget||!complemento.trim())return;
    setBusy(true);
    try{
      await adicionarObservacao(actionTarget.id, complemento, 'complemento', 'complemento');
      setActionMsg('Complemento adicionado.');
      setActionModal(null);setActionTarget(null);setObservacao('');setComplemento('');setJustificativa('');setAjusteRm(false);setDivergenciaTipo('');setDivergenciaDescricao('');setDivergenciaObservacao('');setJustificativaResolucao('');
    }catch(e:any){setActionMsg(`Erro: ${e.message}`)}finally{setBusy(false)}
  }

  async function reabrirCorrecaoRegistro(){
    if(!actionTarget||!justificativa.trim())return;
    setBusy(true);
    try{
      await reabrirRegistro(actionTarget.id, justificativa);
      setActionMsg('Registro reaberto para correcao.');
      setActionModal(null);setActionTarget(null);setObservacao('');setComplemento('');setJustificativa('');setAjusteRm(false);setDivergenciaTipo('');setDivergenciaDescricao('');setDivergenciaObservacao('');setJustificativaResolucao('');
      qc.invalidateQueries({queryKey:['competencias']});
    }catch(e:any){setActionMsg(`Erro: ${e.message}`)}finally{setBusy(false)}
  }

  async function resolverHerdadaHandler(){
    if(!modalResolucaoHerdada||!modalResolucaoHerdada.resposta)return;
    setBusy(true);
    try{
      await resolverDivergenciaHerdada({
        registro_id:modalResolucaoHerdada.registro.id,
        resposta:modalResolucaoHerdada.resposta,
        justificativa:justificativaResolucao,
      });
      setActionMsg(modalResolucaoHerdada.resposta==='corrigida'?'Divergencia herdada marcada como corrigida.':'Divergencia herdada mantida pendente.');
      setModalResolucaoHerdada(null);
      setJustificativaResolucao('');
      qc.invalidateQueries({queryKey:['competencias']});
    }catch(e:any){setActionMsg(`Erro: ${e.message}`)}finally{setBusy(false)}
  }

  async function execBulkConfirm(){
    if(!confirmBulk)return;
    setBusy(true);setConfirmBulk(null);
    try{
      const ids=[...profModalSelectedRecords];
      for(const rId of ids){
        const rec=rows.find(r=>r.id===rId);
        if(confirmBulk.action==='aprovado'){
          await aprovarRegistro({registro_id:rId,ajuste_rm:ajusteRm});
          if(rec?.divergencia_status==='herdada'&&modalResolucaoHerdada?.resposta){
            await resolverDivergenciaHerdada({registro_id:rId,resposta:modalResolucaoHerdada.resposta,justificativa:''});
          }
        }else if(confirmBulk.action==='divergencia'){
          await aprovarRegistro({registro_id:rId,ajuste_rm:ajusteRm,divergencia_tipo:'Diversa',divergencia_descricao:observacao||'Divergencia registrada em lote'});
        }else if(confirmBulk.action==='reabrir'){
          await reabrirRegistro(rId, 'Reabertura em lote');
        }
      }
      setSelected(new Set());setProfModalSelectedRecords(new Set());
      setObservacao('');
      setModalResolucaoHerdada(null);
      setActionMsg(`${ids.length} registro(s) atualizado(s).`);qc.invalidateQueries({queryKey:['competencias']});
    }catch(e:any){setActionMsg(`Erro: ${e.message}`)}finally{setBusy(false)}
  }

  async function bulkAction(action:'aprovado'|'divergencia'|'reabrir'){
    if(selected.size===0)return;setBusy(true);setActionMsg('');
    try{
      const ids=[...selected];
      for(const rId of ids){
        if(action==='aprovado'){
          await aprovarRegistro({registro_id:rId,ajuste_rm:false});
        }else if(action==='divergencia'){
          await aprovarRegistro({registro_id:rId,ajuste_rm:false,divergencia_tipo:'Diversa',divergencia_descricao:'Divergencia registrada em lote'});
        }else if(action==='reabrir'){
          await reabrirRegistro(rId, 'Reabertura em lote');
        }
      }
      setSelected(new Set());setActionMsg(`${ids.length} registro(s) atualizado(s).`);qc.invalidateQueries({queryKey:['competencias']});
    }catch(e:any){setActionMsg(`Erro: ${e.message}`)}finally{setBusy(false)}
  }

  const allDoneAdm=tabCounts.pendentes===0;

  function obsCount(r:Registro):number{
    let c=0;
    if(r.observacao_adm)c++;
    return c;
  }

  if(loadingComps)return<p><Loader2 size={18} className="spin" style={{marginRight:8,verticalAlign:'middle'}}/>Carregando...</p>;

  return(
    <>
      <header className="row">
        <div>
          <h1>Conferencia</h1>
          <p>Selecione uma competencia e realize a conferencia.</p>
        </div>
      </header>

      <Card style={{marginBottom:16}}>
        <div style={{display:'flex',gap:12,flexWrap:'wrap',alignItems:'end'}}>
          <label style={{flex:1,minWidth:200,fontSize:13,fontWeight:500}}>Competencia
            <select value={comp?.id||''} onChange={e=>{setCompetenciaId(e.target.value);setTab('pendentes');setPage(0);setSelected(new Set());setActionMsg('')}} style={{marginTop:4,width:'100%'}}>
              {competencias.length===0&&<option value="">Nenhuma competencia</option>}
              {competencias.map(c=><option key={c.id} value={c.id}>{competenciaLabel(c.mes,c.ano)} v{c.versao} - {statusLabel[c.status]}</option>)}
            </select>
          </label>
        </div>
      </Card>

      {comp&&(
        <>
          <Card style={{marginBottom:16}}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:12}}>
              <div>
                <h2 style={{margin:0,fontSize:18}}>{competenciaLabel(comp.mes,comp.ano)}</h2>
                {comp.importado_por_nome&&<small style={{color:'var(--text-muted)'}}>Importado por: {comp.importado_por_nome}</small>}
              </div>
            </div>
          </Card>

          {actionMsg&&(
            <div style={{padding:'10px 14px',background:actionMsg.includes('Erro')?'var(--danger-bg)':'var(--primary-bg)',color:actionMsg.includes('Erro')?'#9b2c2c':'var(--primary-dark)',borderRadius:8,fontSize:13,marginBottom:16,border:actionMsg.includes('Erro')?'1px solid #f5c6c6':'1px solid var(--primary-lighter)'}}>
              {actionMsg}
            </div>
          )}

          <div style={{display:'flex',gap:4,marginBottom:16,borderBottom:'1px solid var(--border)',paddingBottom:0}}>
            {tabs.map(t=>(
              <button key={t.key} onClick={()=>{setTab(t.key);setPage(0);setSelected(new Set())}}
                style={{padding:'10px 16px',border:0,borderBottom:'2px solid transparent',background:'none',cursor:'pointer',fontSize:13,fontWeight:tab===t.key?600:400,color:tab===t.key?'var(--primary)':'var(--text-muted)',transition:'all 0.15s'}}>
                {t.label} <span style={{marginLeft:4,background:tab===t.key?'var(--primary)':'var(--border)',color:tab===t.key?'white':'var(--text-muted)',borderRadius:99,padding:'2px 8px',fontSize:11}}>{t.count}</span>
              </button>
            ))}
          </div>

          <Card>
            <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'end',marginBottom:12}}>
              <input placeholder="Buscar professor, disciplina, turma..." value={q} onChange={e=>{setQ(e.target.value);setPage(0)}} style={{flex:1,minWidth:180}}/>
              <select value={cursoFilter} onChange={e=>{setCursoFilter(e.target.value);setPage(0)}} style={{minWidth:140}}>
                <option value="">Todos os cursos</option>
                {cursos.map(c=><option key={c} value={c}>{c}</option>)}
              </select>
              <select value={statusFilter} onChange={e=>{setStatusFilter(e.target.value);setPage(0)}} style={{minWidth:140}}>
                <option value="">Todos os status</option>
                <option value="pendente_adm">Pendente</option>
                <option value="aprovado_adm">Aprovado</option>
                <option value="divergencia_adm">Com Divergencia</option>
              </select>
              <select value={compFilter} onChange={e=>{setCompFilter(e.target.value);setPage(0)}} style={{minWidth:140}}>
                <option value="">Todas comparacoes</option>
                {comparacoes.map(c=><option key={c} value={c}>{comparisonLabel[c]||c}</option>)}
              </select>
              <b style={{fontSize:13}}>{filteredRows.length} resultados</b>
            </div>

            {selected.size>0&&isActive&&admUser&&(
              <div style={{display:'flex',gap:8,alignItems:'center',padding:'10px 0',borderTop:'1px solid var(--border)',marginBottom:8}}>
                <span style={{fontSize:13,color:'var(--text-muted)'}}>{selected.size} selecionado(s)</span>
                <Button onClick={()=>bulkAction('aprovado')} disabled={busy} style={{fontSize:12,padding:'6px 12px'}}>Aprovar</Button>
                <Button onClick={()=>bulkAction('divergencia')} disabled={busy} className="btn-secondary" style={{fontSize:12,padding:'6px 12px'}}>Aprovar c/ Divergencia</Button>
                <Button onClick={()=>bulkAction('reabrir')} disabled={busy} className="btn-secondary" style={{fontSize:12,padding:'6px 12px',color:'var(--danger)'}}>Reabrir</Button>
                <button onClick={()=>setSelected(new Set())} style={{background:'none',border:0,cursor:'pointer',color:'var(--text-muted)',fontSize:12}}>Limpar selecao</button>
              </div>
            )}
          </Card>

          <div className="tableWrap" style={{marginTop:12}}>
            <div style={{overflowX:'auto',maxHeight:'65vh',overflowY:'auto'}}>
              <table style={{width:'100%',borderCollapse:'collapse',fontSize:12}}>
                <thead style={{position:'sticky',top:0,zIndex:10}}>
                  <tr style={{background:'var(--primary-bg)'}}>
                    {isActive&&admUser&&<th style={{padding:'10px 6px',width:36}}>
                      <button onClick={toggleSelectAll} style={{background:'none',border:0,cursor:'pointer',padding:0}}>
                        {selected.size===pagedRows.length&&pagedRows.length>0?<CheckSquare size={15}/>:<Square size={15}/>}
                      </button>
                    </th>}
                    <th style={{padding:'10px 8px',textAlign:'left'}}>Curso</th>
                    <th style={{padding:'10px 8px',textAlign:'left'}}>Cod.</th>
                    <th style={{padding:'10px 8px',textAlign:'left'}}>Professor</th>
                    <th style={{padding:'10px 8px',textAlign:'left'}}>Funcao</th>
                    <th style={{padding:'10px 8px',textAlign:'left'}}>Turma</th>
                    <th style={{padding:'10px 8px',textAlign:'left'}}>Disciplina</th>
                    <th style={{padding:'10px 8px',textAlign:'right'}}>C.H.</th>
                    <th style={{padding:'10px 8px',textAlign:'right'}}>S.Hora</th>
                    <th style={{padding:'10px 8px',textAlign:'right'}}>Comp. Sal.</th>
                    <th style={{padding:'10px 8px',textAlign:'left'}}>Comparacao</th>
                    <th style={{padding:'10px 8px',textAlign:'left'}}>Status</th>
                    <th style={{padding:'10px 8px',textAlign:'center'}}>Obs</th>
                    <th style={{padding:'10px 8px'}}></th>
                  </tr>
                </thead>
                <tbody>
                  {pagedRows.map(r=>{
                    const rc=rowColorClass(r.status_adm,r.status_diretor,r.situacao_final,r.divergencia_status);
                    const sel=selected.has(r.id);
                    return(
                      <tr key={r.id} className={`${rc}${sel?' row-selected':''}`}
                        onDoubleClick={()=>openProfModal(professorCourseKey(r))}
                        style={{cursor:'pointer'}}>
                        {isActive&&admUser&&<td style={{padding:'6px'}}>
                          <button onClick={()=>toggleSelect(r.id)} style={{background:'none',border:0,cursor:'pointer',padding:0}}>
                            {sel?<CheckSquare size={15} style={{color:'var(--primary)'}}/>:<Square size={15}/>}
                          </button>
                        </td>}
                        <td style={{padding:'6px 8px'}}>{r.curso}</td>
                        <td style={{padding:'6px 8px'}}><small>{r.codigo_professor}</small></td>
                        <td style={{padding:'6px 8px'}}>
                          <b style={{color:'var(--primary)',cursor:'pointer',textDecoration:'underline dotted'}}
                            onClick={()=>openProfModal(professorCourseKey(r))}
                            onKeyDown={e=>{if(e.key==='Enter')openProfModal(professorCourseKey(r))}}
                            tabIndex={0}
                            role="button"
                            aria-label={`Detalhes de ${r.professor}`}>
                            {r.professor}
                          </b>
                        </td>
                        <td style={{padding:'6px 8px'}}><small>{r.funcao}</small></td>
                        <td style={{padding:'6px 8px'}}>{r.turma}</td>
                        <td style={{padding:'6px 8px'}}>{r.disciplina}</td>
                        <td style={{padding:'6px 8px',textAlign:'right'}}>{ch(r.carga_horaria)}h</td>
                        <td style={{padding:'6px 8px',textAlign:'right'}}>R$ {brl(r.salario_hora)}</td>
                        <td style={{padding:'6px 8px',textAlign:'right'}}>R$ {brl(r.comp_sal)}</td>
                        <td style={{padding:'6px 8px'}}>
                          <Badge tone={comparisonTone(r.comparacao_tipo)}>{comparisonLabel[r.comparacao_tipo]||r.comparacao_tipo}</Badge>
                        </td>
                        <td style={{padding:'6px 8px'}}>
                          <Badge tone={r.status_adm==='aprovado'?(r.divergencia_status==='aberta'?'red':r.divergencia_status==='herdada'?'amber':'green'):'gray'}>
                            {rowStatusLabel(r.status_adm,r.status_diretor,r.divergencia_status)}
                          </Badge>
                          {r.ajuste_rm&&<small style={{display:'block',fontSize:10,color:'var(--text-muted)',marginTop:2}}>Ajuste RM: Sim</small>}
                          {r.divergencia_status==='herdada'&&r.divergencia_herdada_de&&(
                            <small style={{display:'block',fontSize:10,color:'#92400e',marginTop:2,fontWeight:600}}>
                              Divergencia anterior pendente ({r.divergencia_herdada_de})
                            </small>
                          )}
                        </td>
                        <td style={{padding:'6px 8px',textAlign:'center'}}>
                          {obsCount(r)>0&&<Badge tone="blue">{obsCount(r)} obs</Badge>}
                        </td>
                        <td style={{padding:'6px 8px',whiteSpace:'nowrap'}}>
                          <Button onClick={()=>openProfModal(professorCourseKey(r))} style={{fontSize:11,padding:'4px 8px'}}><Eye size={12}/> Abrir</Button>
                        </td>
                      </tr>
                    );
                  })}
                  {pagedRows.length===0&&(
                    <tr><td colSpan={14} style={{textAlign:'center',padding:32,color:'var(--text-muted)'}}>Nenhum registro encontrado.</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'12px 16px',borderTop:'1px solid var(--border)',flexWrap:'wrap',gap:8}}>
              <div style={{display:'flex',alignItems:'center',gap:8}}>
                <span style={{fontSize:12,color:'var(--text-muted)'}}>
                  Pag {page+1} de {totalPages||1} ({filteredRows.length} registros)
                </span>
                <select value={pageSize} onChange={e=>{setPageSize(+e.target.value);setPage(0)}} style={{fontSize:12,padding:'4px 8px'}}>
                  {PAGE_SIZES.map(s=><option key={s} value={s}>{s}/pag</option>)}
                </select>
              </div>
              <div style={{display:'flex',gap:4}}>
                <button onClick={()=>setPage(Math.max(0,page-1))} disabled={page===0} style={{background:'none',border:'1px solid var(--border)',borderRadius:6,padding:'6px 10px',cursor:page===0?'not-allowed':'pointer',opacity:page===0?0.5:1}}>
                  <ChevronLeft size={16}/>
                </button>
                {Array.from({length:Math.min(totalPages,5)},(_,i)=>{
                  const sp=Math.max(0,Math.min(page-2,totalPages-5));
                  const pi=sp+i;if(pi>=totalPages)return null;
                  return <button key={pi} onClick={()=>setPage(pi)} style={{background:pi===page?'var(--primary)':'none',color:pi===page?'white':'var(--text)',border:'1px solid var(--border)',borderRadius:6,padding:'6px 10px',cursor:'pointer',fontWeight:pi===page?600:400}}>{pi+1}</button>;
                })}
                <button onClick={()=>setPage(Math.min(totalPages-1,page+1))} disabled={page>=totalPages-1} style={{background:'none',border:'1px solid var(--border)',borderRadius:6,padding:'6px 10px',cursor:page>=totalPages-1?'not-allowed':'pointer',opacity:page>=totalPages-1?0.5:1}}>
                  <ChevronRight size={16}/>
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {profModalOpen&&profModalFirst&&(
        <div className="modal" onClick={closeProfModal}>
          <div className="modal-prof-wrap" onClick={e=>e.stopPropagation()}>
            <div className="modal-prof-header">
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'start'}}>
                <div>
                  <h2 style={{margin:'0 0 4px',fontSize:18}}>Detalhes da conferencia</h2>
                  <p style={{margin:0,fontSize:13,color:'var(--text-muted)'}}>
                    {profModalFirst.professor} - {profModalFirst.curso}
                  </p>
                </div>
                <button onClick={closeProfModal} style={{background:'none',border:0,cursor:'pointer',padding:4,flexShrink:0}} aria-label="Fechar"><X size={18}/></button>
              </div>

              <dl className="modal-header-info">
                <div><dt>Professor</dt><dd>{profModalFirst.professor}</dd></div>
                <div><dt>Codigo</dt><dd>{profModalFirst.codigo_professor||'-'}</dd></div>
                <div><dt>Curso</dt><dd>{profModalFirst.curso}</dd></div>
                <div><dt>Competencia</dt><dd>{comp?competenciaLabel(comp.mes,comp.ano):'-'}</dd></div>
                <div><dt>Funcao</dt><dd>{profModalFirst.funcao}</dd></div>
                <div><dt>Linhas neste curso</dt><dd>{profModalRecords.length}</dd></div>
                <div><dt>Total linhas competencia</dt><dd>{profModalAllByProfessor.length}</dd></div>
                <div><dt>Situacao atual</dt>
                  <dd><Badge tone={profModalFirst.status_adm==='aprovado'?(profModalFirst.divergencia_status==='aberta'?'red':profModalFirst.divergencia_status==='herdada'?'amber':'green'):'gray'}>
                    {rowStatusLabel(profModalFirst.status_adm,profModalFirst.status_diretor,profModalFirst.divergencia_status)}
                  </Badge></dd>
                </div>
              </dl>

              <div className="summary-cards">
                <div className="summary-card"><div className="val">{profModalSummary.total}</div><div className="lbl">Linhas</div></div>
                <div className="summary-card"><div className="val">{profModalSummary.disciplinas}</div><div className="lbl">Disciplinas</div></div>
                <div className="summary-card"><div className="val">{profModalSummary.turmas}</div><div className="lbl">Turmas</div></div>
                <div className="summary-card"><div className="val">{profModalSummary.pendentes}</div><div className="lbl">Pendentes</div></div>
                <div className="summary-card"><div className="val">{profModalSummary.aprovadas}</div><div className="lbl">Aprovadas</div></div>
                <div className="summary-card"><div className="val">{profModalSummary.divergencias}</div><div className="lbl">Divergencias</div></div>
                {profModalSummary.herdadas>0&&<div className="summary-card"><div className="val" style={{color:'#92400e'}}>{profModalSummary.herdadas}</div><div className="lbl">Herdadas</div></div>}
                <div className="summary-card"><div className="val">R$ {brl(profModalSummary.salaryTotal)}</div><div className="lbl">Total curso</div></div>
              </div>

              {profModalOtherCourses.length>0&&(
                <div className="other-courses-box">
                  <b>Este professor tambem possui registros em outros cursos.</b>
                  <div className="other-courses-links">
                    {profModalOtherCourses.map(oc=>(
                      <button key={oc.curso} onClick={()=>openProfModal(professorCourseKey({codigo_professor:profModalFirst.codigo_professor,curso:oc.curso}))}>
                        {oc.curso} ({oc.count})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="modal-salary-box">
                <div className="total">R$ {brl(profModalSalaryTotal)}</div>
                <div>
                  <div className="label">Total no curso: R$ (soma do Comp. Sal.)</div>
                  <div className="label" style={{marginTop:2}}>Quantidade de linhas: {profModalRecords.length}</div>
                </div>
                {profModalSalaryTotalAll!==profModalSalaryTotal&&(
                  <div style={{marginLeft:'auto',textAlign:'right'}}>
                    <div className="label">Total em todos os cursos da competencia</div>
                    <div style={{fontSize:16,fontWeight:600,color:'var(--primary)'}}>R$ {brl(profModalSalaryTotalAll)}</div>
                  </div>
                )}
              </div>

              <div className="modal-tabs">
                <button className={`modal-tab${profModalTab==='registros'?' active':''}`} onClick={()=>setProfModalTab('registros')}>
                  Registros ({profModalRecords.length})
                </button>
                <button className={`modal-tab${profModalTab==='observacoes'?' active':''}`} onClick={()=>setProfModalTab('observacoes')}>
                  Observacoes e historico
                </button>
              </div>
            </div>

            <div className="modal-prof-body">
              {profModalTab==='registros'&&(
                <div>
                  <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:8}}>
                    <span style={{fontSize:12,color:'var(--text-muted)'}}>
                      {profModalRecords.length} linhas neste curso | {profModalSummary.disciplinas} disciplinas em {profModalSummary.turmas} turmas
                      {profModalOtherCourses.length>0&&` | Tambem aparece em ${profModalOtherCourses.length} outro(s) curso(s)`}
                    </span>
                    {isActive&&<button onClick={()=>{if(profModalSelectedRecords.size===profModalRecords.length)setProfModalSelectedRecords(new Set());else setProfModalSelectedRecords(new Set(profModalRecords.map(r=>r.id)))}}
                      style={{background:'none',border:0,cursor:'pointer',color:'var(--primary)',fontSize:11,fontWeight:500}}>
                      {profModalSelectedRecords.size===profModalRecords.length?'Desmarcar todas':'Selecionar todas as linhas deste curso'}
                    </button>}
                  </div>

                  {profModalDuplicates.length>0&&(
                    <div style={{marginBottom:8}}>
                      <div className="duplicate-alert">
                        Possivel duplicidade exata detectada em {profModalDuplicates.length} linha(s). Verifique antes de aprovar em lote.
                      </div>
                    </div>
                  )}

                  <div style={{border:'1px solid var(--border)',borderRadius:8,overflow:'hidden'}}>
                    <div style={{overflowX:'auto'}}>
                      <table className="modal-records-table">
                        <thead>
                          <tr>
                            {isActive&&admUser&&<th style={{width:36}}>
                              <button onClick={toggleAllProfModalRecords} style={{background:'none',border:0,cursor:'pointer',padding:0}}>
                                {profModalSelectedRecords.size===profModalRecords.length&&profModalRecords.length>0?<CheckSquare size={13}/>:<Square size={13}/>}
                              </button>
                            </th>}
                            <th>Turma</th>
                            <th className="disc-col">Disciplina</th>
                            <th>C.H.</th>
                            <th>S.Hora</th>
                            <th>Comp. Sal.</th>
                            <th>Dt. Inicio</th>
                            <th>Dt. Fim</th>
                            <th>Dt. Dem.</th>
                            <th>Comparacao</th>
                            <th>Status</th>
                            <th></th>
                          </tr>
                        </thead>
                        <tbody>
                          {profModalRecords.map(r=>{
                            const sel=profModalSelectedRecords.has(r.id);
                            const rc=rowColorClass(r.status_adm,r.status_diretor,r.situacao_final,r.divergencia_status);
                            const isDup=profModalDuplicates.some(d=>d.id===r.id);
                            return(
                                  <tr key={r.id} className={`${rc}${sel?' selected-record':''}`}
                                    onClick={()=>isActive&&admUser&&toggleProfModalRecord(r.id)}
                                    style={{cursor:isActive&&admUser?'pointer':'default'}}>
                                {isActive&&admUser&&<td style={{padding:'6px 8px'}}>
                                  <button onClick={e=>{e.stopPropagation();toggleProfModalRecord(r.id)}} style={{background:'none',border:0,cursor:'pointer',padding:0}}>
                                    {sel?<CheckSquare size={13} style={{color:'var(--primary)'}}/>:<Square size={13}/>}
                                  </button>
                                </td>}
                                <td>{r.turma}</td>
                                <td className="disc-col">{r.disciplina}</td>
                                <td style={{textAlign:'right'}}>{ch(r.carga_horaria)}h</td>
                                <td style={{textAlign:'right'}}>R$ {brl(r.salario_hora)}</td>
                                <td style={{textAlign:'right'}}>R$ {brl(r.comp_sal)}</td>
                                <td><small>{r.data_inicio||'-'}</small></td>
                                <td><small>{r.data_fim||'-'}</small></td>
                                <td><small>{r.data_demissao||'-'}</small></td>
                                <td><Badge tone={comparisonTone(r.comparacao_tipo)}>{comparisonLabel[r.comparacao_tipo]||r.comparacao_tipo}</Badge></td>
                                <td>
                                  <Badge tone={r.status_adm==='aprovado'?(r.divergencia_status==='aberta'?'red':r.divergencia_status==='herdada'?'amber':'green'):'gray'}>
                                    {rowStatusLabel(r.status_adm,r.status_diretor,r.divergencia_status)}
                                  </Badge>
                                  {r.ajuste_rm&&<small style={{fontSize:10,color:'var(--text-muted)',display:'block'}}>Ajuste RM: Sim</small>}
                                  {r.divergencia_status==='herdada'&&r.divergencia_herdada_de&&(
                                    <small style={{display:'block',fontSize:10,color:'#92400e',marginTop:2,fontWeight:600}}>
                                      Divergencia anterior ({r.divergencia_herdada_de})
                                    </small>
                                  )}
                                </td>
                                <td>
                                  {isDup&&<span className="duplicate-alert" style={{margin:0}}>Duplicidade</span>}
                                  {r.observacao_adm&&<small title={r.observacao_adm} style={{color:'var(--primary)',marginLeft:4}}>ADM</small>}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {profModalTab==='observacoes'&&(
                <div>
                  <ObservacoesTimeline registros={profModalRecords} rows={rows} competenciaId={comp?.id}/>
                </div>
              )}
            </div>

            <div className="modal-prof-footer">
              <Button className="btn-secondary" onClick={closeProfModal} style={{fontSize:12}}>Fechar</Button>
              <div className="spacer"/>
              {profModalTab==='registros'&&(
                <>
                  <span className="sel-count">
                    {profModalSelectedRecords.size>0?`${profModalSelectedRecords.size} de ${profModalRecords.length} linhas selecionadas`:'Nenhuma linha selecionada'}
                  </span>
                  {isActive&&admUser&&profModalSelectedRecords.size>0&&!actionModal?(
                    <>
                      <Button onClick={()=>openConfirmBulk('aprovado')} disabled={busy} style={{fontSize:11,padding:'6px 12px',background:'var(--success)',color:'white'}}>Aprovar</Button>
                      <Button onClick={()=>{
                        const selId=[...profModalSelectedRecords][0];
                        const selRec=profModalRecords.find(r=>r.id===selId);
                        if(selRec)openActionModal('divergencia',selRec);
                      }} disabled={busy} className="btn-secondary" style={{fontSize:11,padding:'6px 12px'}}>Aprovar c/ Divergencia</Button>
                    </>
                  ):null}
                  {profModalSelectedRecords.size===1&&(()=>{
                    const selId=[...profModalSelectedRecords][0];
                    const selRec=profModalRecords.find(r=>r.id===selId);
                    if(selRec&&selRec.divergencia_status==='herdada'&&canResolveDivergence(profile?.perfil)){
                      return <Button onClick={()=>setModalResolucaoHerdada({registro:selRec,resposta:null})} disabled={busy} style={{fontSize:11,padding:'6px 12px',background:'#D69E2E',color:'white'}}>Resolver Herdada</Button>;
                    }
                    return null;
                  })()}
                  {canAddObservation(profile?.perfil)&&profModalSelectedRecords.size===1&&(()=>{
                    const selId=[...profModalSelectedRecords][0];
                    const selRec=profModalRecords.find(r=>r.id===selId);
                    if(!selRec)return null;
                    return(<>
                      <Button onClick={(e)=>openActionModal('observacao',selRec,e.currentTarget)} disabled={busy} className="btn-secondary" style={{fontSize:11,padding:'6px 12px'}}><Plus size={12}/> Obs</Button>
                      <Button onClick={(e)=>openActionModal('complemento',selRec,e.currentTarget)} disabled={busy} className="btn-secondary" style={{fontSize:11,padding:'6px 12px'}}><Plus size={12}/> Complemento</Button>
                    </>);
                  })()}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {confirmBulk&&(
        <div className="modal" onClick={()=>setConfirmBulk(null)}>
          <div onClick={e=>e.stopPropagation()} style={{width:'min(92vw,680px)',maxHeight:'88vh',display:'flex',flexDirection:'column',overflow:'hidden',borderRadius:'var(--radius)',background:'var(--card-bg)',border:'1px solid var(--border)',boxShadow:'var(--shadow-lg)'}}>
            <div style={{flexShrink:0,padding:'16px 24px 0',borderBottom:'1px solid var(--border)',display:'flex',justifyContent:'space-between',alignItems:'start'}}>
              <h2 style={{margin:0,fontSize:18}}>
                {confirmBulk.action==='aprovado'?'Aprovar':confirmBulk.action==='divergencia'?'Aprovar com divergencia':confirmBulk.action==='reabrir'?'Reabrir para correcao':'Aprovar'}
              </h2>
              <button onClick={()=>setConfirmBulk(null)} style={{background:'none',border:0,cursor:'pointer',padding:4}} aria-label="Fechar"><X size={18}/></button>
            </div>
            <div style={{flex:1,overflowY:'auto',padding:'16px 24px',minHeight:0}}>
              <p style={{margin:'0 0 12px',fontSize:13,color:'var(--text-muted)'}}>
                Voce esta prestes a {confirmBulk.action==='aprovado'?'aprovar':confirmBulk.action==='divergencia'?'aprovar com divergencia em':confirmBulk.action==='reabrir'?'reabrir para correcao':'aprovar'} <b>{confirmBulk.count} linhas</b> deste professor no curso <b>{profModalFirst?.curso}</b>.
              </p>
              <div style={{margin:'12px 0',fontSize:12,color:'var(--text)',background:'var(--primary-bg)',borderRadius:8,padding:'10px 14px'}}>
                <div>Turmas: {confirmBulk.turmas.join(', ')}</div>
                <div>Disciplinas: {confirmBulk.disciplinas.join(', ')}</div>
                <div>Total Comp. Sal.: R$ {brl(confirmBulk.total)}</div>
                {confirmBulk.alerts>0&&<div style={{color:'var(--danger)'}}>Linhas com possivel duplicidade: {confirmBulk.alerts}</div>}
                {confirmBulk.divs>0&&<div style={{color:'var(--danger)'}}>Linhas com divergencia: {confirmBulk.divs}</div>}
              </div>
              {confirmBulk.action==='divergencia'&&(
                <div style={{marginTop:8}}>
                  <label style={{fontSize:12,fontWeight:600}}>Observacao sobre a divergencia (obrigatoria)
                    <textarea value={observacao} onChange={e=>setObservacao(e.target.value)} placeholder="Descreva a divergencia..." style={{marginTop:4,width:'100%',minHeight:50,fontSize:12}}/>
                  </label>
                </div>
              )}
              <div style={{marginTop:12}}>
                <label style={{fontSize:12,fontWeight:600,display:'block',marginBottom:4}}>
                  Ajuste no RM?
                </label>
                <select value={ajusteRm?'sim':'nao'} onChange={e=>setAjusteRm(e.target.value==='sim')} style={{width:'100%',padding:'6px 10px',border:'1px solid var(--border)',borderRadius:6,fontSize:12}}>
                  <option value="nao">Nao</option>
                  <option value="sim">Sim</option>
                </select>
              </div>
              {confirmBulk.hasHerdada&&(
                <div style={{marginTop:12,padding:12,border:'1px solid #FDE68A',borderRadius:8,background:'#FFFBEB'}}>
                  <p style={{fontSize:12,fontWeight:600,color:'#92400e',margin:'0 0 8px'}}>Divergencia herdada detectada</p>
                  <p style={{fontSize:11,color:'#78350F',margin:'0 0 8px'}}>Algumas linhas possuem divergencia herdada de competencia anterior.</p>
                  <label style={{fontSize:12,fontWeight:600,display:'block',marginBottom:6}}>A divergencia anterior foi corrigida nesta folha?</label>
                  <div style={{display:'flex',gap:8}}>
                    <label style={{display:'flex',alignItems:'center',gap:4,cursor:'pointer',fontSize:12}}>
                      <input type='radio' name='resolucao_bulk_herdada' checked={modalResolucaoHerdada?.resposta==='corrigida'} onChange={()=>setModalResolucaoHerdada({registro:profModalRecords[0],resposta:'corrigida'})}/>
                      Sim
                    </label>
                    <label style={{display:'flex',alignItems:'center',gap:4,cursor:'pointer',fontSize:12}}>
                      <input type='radio' name='resolucao_bulk_herdada' checked={modalResolucaoHerdada?.resposta==='pendente'} onChange={()=>setModalResolucaoHerdada({registro:profModalRecords[0],resposta:'pendente'})}/>
                      Nao
                    </label>
                    <label style={{display:'flex',alignItems:'center',gap:4,cursor:'pointer',fontSize:12}}>
                      <input type='radio' name='resolucao_bulk_herdada' checked={modalResolucaoHerdada?.resposta==='verificar_depois'} onChange={()=>setModalResolucaoHerdada({registro:profModalRecords[0],resposta:'verificar_depois'})}/>
                      Verificar depois
                    </label>
                  </div>
                </div>
              )}
              <div style={{display:'flex',gap:8,marginTop:16}}>
                <Button onClick={()=>{execBulkConfirm();setConfirmBulk(null)}} disabled={busy||(confirmBulk.action==='divergencia'&&!observacao.trim())}
                  style={confirmBulk.action==='aprovado'?{background:'var(--success)',color:'white'}:confirmBulk.action==='divergencia'?{background:'#D69E2E',color:'white'}:{background:'var(--danger)',color:'white'}}>
                  {busy?'Salvando...':'Confirmar'}
                </Button>
                <Button className="btn-secondary" onClick={()=>setConfirmBulk(null)}>Cancelar</Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {actionModal&&actionTarget&&(
        <div className="modal" ref={actionModalRef} onClick={closeActionModal}>
          <div onClick={e=>e.stopPropagation()} style={{width:'min(92vw,680px)',maxHeight:'88vh',display:'flex',flexDirection:'column',overflow:'hidden',borderRadius:'var(--radius)',background:'var(--card-bg)',border:'1px solid var(--border)',boxShadow:'var(--shadow-lg)'}}>
            <div style={{flexShrink:0,padding:'16px 24px 0',borderBottom:'1px solid var(--border)',display:'flex',justifyContent:'space-between',alignItems:'start'}}>
              <h2 style={{margin:0,fontSize:18}}>
                {actionModal==='aprovado'&&'Aprovar registro'}
                {actionModal==='divergencia'&&'Aprovar com divergencia'}
                {actionModal==='observacao'&&'Adicionar observacao'}
                {actionModal==='complemento'&&'Adicionar complemento'}
                {actionModal==='reabrir'&&'Reabrir para correcao'}
              </h2>
              <button onClick={closeActionModal} style={{background:'none',border:0,cursor:'pointer',padding:4}} aria-label="Fechar"><X size={18}/></button>
            </div>
            <div style={{flex:1,overflowY:'auto',padding:'16px 24px',minHeight:0}}>
              <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:'8px 16px',fontSize:13,marginBottom:16,padding:12,background:'var(--primary-bg)',borderRadius:8}}>
                <div><span style={{fontSize:11,color:'var(--text-muted)',fontWeight:600}}>PROFESSOR</span><div style={{fontWeight:600}}>{actionTarget.professor}</div></div>
                <div><span style={{fontSize:11,color:'var(--text-muted)',fontWeight:600}}>CODIGO</span><div>{actionTarget.codigo_professor||'-'}</div></div>
                <div><span style={{fontSize:11,color:'var(--text-muted)',fontWeight:600}}>CURSO</span><div style={{fontWeight:600}}>{actionTarget.curso}</div></div>
                <div><span style={{fontSize:11,color:'var(--text-muted)',fontWeight:600}}>COMPETENCIA</span><div>{comp?competenciaLabel(comp.mes,comp.ano):'-'}</div></div>
                <div><span style={{fontSize:11,color:'var(--text-muted)',fontWeight:600}}>TURMA</span><div>{actionTarget.turma}</div></div>
                <div><span style={{fontSize:11,color:'var(--text-muted)',fontWeight:600}}>DISCIPLINA</span><div>{actionTarget.disciplina}</div></div>
                {actionTarget.divergencia_status==='herdada'&&actionTarget.divergencia_herdada_de&&(
                  <div style={{gridColumn:'span 2',padding:10,background:'#FFFBEB',border:'1px solid #FDE68A',borderRadius:6,fontSize:12}}>
                    <div style={{fontWeight:600,color:'#92400e'}}>Divergencia herdada de: {actionTarget.divergencia_herdada_de}</div>
                    <div style={{color:'#78350F',marginTop:2}}><b>Tipo:</b> {actionTarget.divergencia_tipo}</div>
                    <div style={{color:'#78350F'}}><b>Descricao:</b> {actionTarget.divergencia_descricao}</div>
                  </div>
                )}
              </div>

              {actionModal==='aprovado'&&(
                <div>
                  <label style={{fontSize:13,fontWeight:600,display:'block'}}>Observacao (opcional)
                    <textarea value={observacao} onChange={e=>setObservacao(e.target.value)} placeholder="Observacao sobre a aprovacao..." style={{marginTop:4,width:'100%',minHeight:60}}/>
                  </label>
                  <div style={{marginTop:12}}>
                    <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:4}}>
                      Ajuste no RM?
                    </label>
                    <select value={ajusteRm?'sim':'nao'} onChange={e=>setAjusteRm(e.target.value==='sim')} style={{width:'100%',padding:'8px 10px',border:'1px solid var(--border)',borderRadius:6,fontSize:13}}>
                      <option value="nao">Nao</option>
                      <option value="sim">Sim</option>
                    </select>
                  </div>
                </div>
              )}

              {actionModal==='divergencia'&&(
                <div>
                  <label style={{fontSize:13,fontWeight:600,display:'block'}}>Tipo de Divergencia
                    <select value={divergenciaTipo} onChange={e=>setDivergenciaTipo(e.target.value)} style={{marginTop:4,width:'100%',padding:'8px',border:'1px solid var(--border)',borderRadius:6,fontSize:13}}>
                      <option value="">Selecione...</option>
                      <option value="Valor incorreto">Valor incorreto</option>
                      <option value="Data incompativel">Data incompativel</option>
                      <option value="CH incorreta">CH incorreta</option>
                      <option value="Professor nao localizado">Professor nao localizado</option>
                      <option value="Disciplina duplicada">Disciplina duplicada</option>
                      <option value="Turma incorreta">Turma incorreta</option>
                      <option value="Diversa">Diversa</option>
                    </select>
                  </label>
                  <label style={{fontSize:13,fontWeight:600,marginTop:8,display:'block'}}>Descricao da Divergencia *
                    <textarea value={divergenciaDescricao} onChange={e=>setDivergenciaDescricao(e.target.value)} placeholder="Descreva a divergencia encontrada..." style={{marginTop:4,width:'100%',minHeight:60}}/>
                  </label>
                  <label style={{fontSize:13,fontWeight:600,marginTop:8,display:'block'}}>Observacao adicional (opcional)
                    <textarea value={divergenciaObservacao} onChange={e=>setDivergenciaObservacao(e.target.value)} placeholder="Observacao complementar..." style={{marginTop:4,width:'100%',minHeight:50}}/>
                  </label>
                  <div style={{marginTop:12}}>
                    <label style={{fontSize:13,fontWeight:600,display:'block',marginBottom:4}}>
                      Ajuste no RM?
                    </label>
                    <select value={ajusteRm?'sim':'nao'} onChange={e=>setAjusteRm(e.target.value==='sim')} style={{width:'100%',padding:'8px 10px',border:'1px solid var(--border)',borderRadius:6,fontSize:13}}>
                      <option value="nao">Nao</option>
                      <option value="sim">Sim</option>
                    </select>
                  </div>
                  <p style={{fontSize:11,color:'var(--text-muted)',marginTop:8}}>
                    O registro sera aprovado com divergencia aberta e aparecera na aba Divergencias.
                  </p>
                </div>
              )}

              {actionModal==='observacao'&&(
                <div>
                  <label style={{fontSize:13,fontWeight:600,display:'block'}}>Observacao complementar
                    <textarea value={observacao} onChange={e=>setObservacao(e.target.value)} placeholder="Observacao..." style={{marginTop:4,width:'100%',minHeight:80}}/>
                  </label>
                </div>
              )}

              {actionModal==='complemento'&&(
                <div>
                  <label style={{fontSize:13,fontWeight:600,display:'block'}}>Complemento
                    <textarea value={complemento} onChange={e=>setComplemento(e.target.value)} placeholder="Complemento..." style={{marginTop:4,width:'100%',minHeight:80}}/>
                  </label>
                </div>
              )}

              {actionModal==='reabrir'&&(
                <div>
                  <label style={{fontSize:13,fontWeight:600,display:'block'}}>Justificativa (obrigatoria)
                    <textarea value={justificativa} onChange={e=>setJustificativa(e.target.value)} placeholder="Justifique a reabertura..." style={{marginTop:4,width:'100%',minHeight:60}}/>
                  </label>
                  <div style={{marginTop:8,padding:10,background:'#FEF2F2',border:'1px solid #FCA5A5',borderRadius:6,fontSize:12,color:'#991B1B',display:'flex',alignItems:'center',gap:8}}>
                    <AlertTriangle size={14}/>
                    O registro voltara ao status pendente. Qualquer divergencia sera removida.
                  </div>
                </div>
              )}
            </div>
            <div style={{flexShrink:0,padding:'12px 24px',borderTop:'1px solid var(--border)',background:'var(--primary-bg)',display:'flex',alignItems:'center',gap:8}}>
              <Button className="btn-secondary" onClick={closeActionModal} style={{fontSize:12}}>Cancelar</Button>
              <div style={{flex:1}}/>
              {actionModal==='aprovado'&&(
                <Button onClick={aprovarRegistroHandler} disabled={busy} style={{background:'var(--success)',color:'white',fontSize:12}}>{busy?'Salvando...':'Confirmar aprovacao'}</Button>
              )}
              {actionModal==='divergencia'&&(
                <Button onClick={aprovarComDivergenciaRegistro} disabled={busy||!divergenciaDescricao.trim()} style={{background:'#D69E2E',color:'white',fontSize:12}}>{busy?'Salvando...':'Aprovar c/ Divergencia'}</Button>
              )}
              {actionModal==='observacao'&&(
                <Button onClick={adicionarObservacaoAdmRegistro} disabled={busy||!observacao.trim()} style={{fontSize:12}}>{busy?'Salvando...':'Salvar complemento'}</Button>
              )}
              {actionModal==='complemento'&&(
                <Button onClick={adicionarComplementoAdmRegistro} disabled={busy||!complemento.trim()} style={{fontSize:12}}>{busy?'Salvando...':'Salvar complemento'}</Button>
              )}
              {actionModal==='reabrir'&&(
                <Button onClick={reabrirCorrecaoRegistro} disabled={busy||!justificativa.trim()} style={{background:'var(--danger)',color:'white',fontSize:12}}>{busy?'Salvando...':'Reabrir'}</Button>
              )}
            </div>
          </div>
        </div>
      )}

      {showUnsavedConfirm&&(
        <div className="modal" onClick={()=>{setShowUnsavedConfirm(false);setPendingClose(null);}}>
          <div onClick={e=>e.stopPropagation()} style={{width:'min(92vw,400px)',borderRadius:'var(--radius)',background:'var(--card-bg)',border:'1px solid var(--border)',boxShadow:'var(--shadow-lg)',padding:24}}>
            <h3 style={{margin:'0 0 12px',fontSize:16}}>Ha texto nao salvo</h3>
            <p style={{margin:'0 0 16px',fontSize:13,color:'var(--text-muted)'}}>Deseja fechar mesmo assim? As alteracoes nao salvas serao perdidas.</p>
            <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
              <Button onClick={()=>{setShowUnsavedConfirm(false);setPendingClose(null);}} className="btn-secondary" style={{fontSize:12}}>Cancelar</Button>
              <Button onClick={()=>{setShowUnsavedConfirm(false);if(pendingClose)pendingClose();setPendingClose(null);}} style={{background:'var(--danger)',color:'white',fontSize:12}}>Fechar</Button>
            </div>
          </div>
        </div>
      )}

      {modalResolucaoHerdada&&(
        <div className="modal" onClick={()=>setModalResolucaoHerdada(null)}>
          <div onClick={e=>e.stopPropagation()} style={{width:'min(92vw,680px)',maxHeight:'88vh',display:'flex',flexDirection:'column',overflow:'hidden',borderRadius:'var(--radius)',background:'var(--card-bg)',border:'1px solid var(--border)',boxShadow:'var(--shadow-lg)'}}>
            <div style={{flexShrink:0,padding:'16px 24px 0',borderBottom:'1px solid var(--border)',display:'flex',justifyContent:'space-between',alignItems:'start'}}>
              <h2 style={{margin:0,fontSize:18}}>Resolver Divergencia Herdada</h2>
              <button onClick={()=>setModalResolucaoHerdada(null)} style={{background:'none',border:0,cursor:'pointer',padding:4}} aria-label="Fechar"><X size={18}/></button>
            </div>
            <div style={{flex:1,overflowY:'auto',padding:'16px 24px',minHeight:0}}>
              <p style={{margin:'0 0 12px',fontSize:13,color:'var(--text-muted)'}}>
                <b>{modalResolucaoHerdada.registro.professor}</b> - {modalResolucaoHerdada.registro.disciplina} ({modalResolucaoHerdada.registro.turma})
              </p>
              {modalResolucaoHerdada.registro.divergencia_herdada_de&&(
                <div style={{margin:'12px 0',padding:12,background:'#FFFBEB',border:'1px solid #FDE68A',borderRadius:8,fontSize:12}}>
                  <div style={{fontWeight:600,color:'#92400e',marginBottom:4}}>Divergencia herdada de: {modalResolucaoHerdada.registro.divergencia_herdada_de}</div>
                  <div style={{color:'#78350F'}}><b>Tipo:</b> {modalResolucaoHerdada.registro.divergencia_tipo}</div>
                  <div style={{color:'#78350F',marginTop:4}}><b>Descricao:</b> {modalResolucaoHerdada.registro.divergencia_descricao}</div>
                </div>
              )}
              <p style={{fontSize:13,fontWeight:600,marginTop:12}}>A divergencia foi corrigida nesta folha?</p>
              <div style={{display:'flex',flexDirection:'column',gap:8,marginTop:12}}>
                <label style={{display:'flex',alignItems:'center',gap:8,padding:10,border:'1px solid var(--border)',borderRadius:8,cursor:'pointer',background:modalResolucaoHerdada.resposta==='corrigida'?'var(--primary-bg)':'transparent'}}>
                  <input type='radio' name='resolucao_herdada' checked={modalResolucaoHerdada.resposta==='corrigida'} onChange={()=>setModalResolucaoHerdada({...modalResolucaoHerdada,resposta:'corrigida'})}/>
                  <div><b style={{color:'#276749'}}>Sim, foi corrigida</b><div style={{fontSize:11,color:'var(--text-muted)'}}>Aprovado como normal, sem divergencia</div></div>
                </label>
                <label style={{display:'flex',alignItems:'center',gap:8,padding:10,border:'1px solid var(--border)',borderRadius:8,cursor:'pointer',background:modalResolucaoHerdada.resposta==='pendente'?'#FEF2F2':'transparent'}}>
                  <input type='radio' name='resolucao_herdada' checked={modalResolucaoHerdada.resposta==='pendente'} onChange={()=>setModalResolucaoHerdada({...modalResolucaoHerdada,resposta:'pendente'})}/>
                  <div><b style={{color:'#991B1B'}}>Nao, continua pendente</b><div style={{fontSize:11,color:'var(--text-muted)'}}>Aprovado com divergencia herdada, sera reapresentada na proxima competencia</div></div>
                </label>
                <label style={{display:'flex',alignItems:'center',gap:8,padding:10,border:'1px solid var(--border)',borderRadius:8,cursor:'pointer',background:modalResolucaoHerdada.resposta==='verificar_depois'?'#FFFBEB':'transparent'}}>
                  <input type='radio' name='resolucao_herdada' checked={modalResolucaoHerdada.resposta==='verificar_depois'} onChange={()=>setModalResolucaoHerdada({...modalResolucaoHerdada,resposta:'verificar_depois'})}/>
                  <div><b style={{color:'#92400e'}}>Verificar depois</b><div style={{fontSize:11,color:'var(--text-muted)'}}>Mantem como pendente, sera reapresentada na proxima competencia</div></div>
                </label>
              </div>
              <label style={{fontSize:13,fontWeight:600,marginTop:12,display:'block'}}>Justificativa (opcional)
                <textarea value={justificativaResolucao} onChange={e=>setJustificativaResolucao(e.target.value)} placeholder='Observacao sobre a resolucao...' style={{marginTop:4,width:'100%',minHeight:50}}/>
              </label>
            </div>
            <div style={{flexShrink:0,padding:'12px 24px',borderTop:'1px solid var(--border)',background:'var(--primary-bg)',display:'flex',alignItems:'center',gap:8}}>
              <Button className='btn-secondary' onClick={()=>setModalResolucaoHerdada(null)} style={{fontSize:12}}>Cancelar</Button>
              <div style={{flex:1}}/>
              <Button onClick={resolverHerdadaHandler} disabled={busy||!modalResolucaoHerdada.resposta}
                style={{background:modalResolucaoHerdada.resposta==='corrigida'?'var(--success)':'#D69E2E',color:'white',fontSize:12}}>
                {busy?'Salvando...':'Confirmar'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function ObservacoesTimeline({registros,rows,competenciaId}:{registros:Registro[];rows:Registro[];competenciaId?:string}){
  const{data:observacoes=[],isLoading}=useQuery({queryKey:['observacoes-prof',registros.map(r=>r.id).join(',')],queryFn:async()=>{
    if(registros.length===0)return[];
    const ids=registros.map(r=>r.id);
    const{data,error}=await supabase.from('observacoes_registro').select('*').in('registro_id',ids).order('created_at',{ascending:false});
    if(error)throw error;return data as ObservacaoRegistro[];
  },enabled:registros.length>0});

  const timeline=useMemo(()=>{
    return observacoes.map((o)=>{
      const reg=rows.find(r=>r.id===o.registro_id);
      return{
        ...o,
        professor:reg?.professor||'',
        disciplina:reg?.disciplina||'',
        curso:reg?.curso||'',
      };
    });
  },[observacoes,rows]);

  if(isLoading)return<p style={{fontSize:13,color:'var(--text-muted)',padding:12}}>Carregando historico...</p>;
  if(timeline.length===0)return<p style={{fontSize:13,color:'var(--text-muted)',padding:12}}>Nenhuma observacao ou alteracao registrada.</p>;

  const etapaLabel=(e:string)=>{
    const labels:Record<string,string>={
      conferencia:'Conferencia',aprovacao:'Aprovacao',divergencia:'Divergencia',
      revisao:'Revisao',reabertura:'Reabertura',edicao:'Edicao',
      complemento:'Complemento',consulta:'Consulta'
    };
    return labels[e]||e;
  };

  const tipoLabel=(t:string)=>{
    const labels:Record<string,string>={
      observacao:'Observacao',complemento:'Complemento',divergencia:'Divergencia',
      chamado:'Chamado',justificativa:'Justificativa'
    };
    return labels[t]||t;
  };

  const tipoTone=(t:string)=>{
    if(t==='divergencia')return'red';
    if(t==='chamado')return'amber';
    if(t==='justificativa')return'blue';
    return'gray';
  };

  return(
    <div>
      <h3 style={{margin:'0 0 12px',fontSize:14}}>Linha do tempo</h3>
      <div className="timeline">
        {timeline.map((item)=>(
          <div key={item.id} className="timeline-item">
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8}}>
              <b style={{fontSize:13}}>{tipoLabel(item.tipo)}</b>
              <Badge tone={tipoTone(item.tipo)}>{etapaLabel(item.etapa)}</Badge>
            </div>
            {item.usuario_nome&&(
              <div className="meta">
                <span>{item.usuario_nome}</span>
                {item.usuario_perfil&&<span>{item.usuario_perfil}</span>}
              </div>
            )}
            <div className="meta">
              <span>{item.created_at?new Date(item.created_at).toLocaleString('pt-BR'):'-'}</span>
              {item.curso&&<span>{item.curso}</span>}
              {item.disciplina&&<span>{item.disciplina}</span>}
            </div>
            <p className="text" style={{margin:'4px 0',fontSize:12,whiteSpace:'pre-wrap'}}>{item.texto}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
