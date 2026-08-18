import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { useAuth } from '../AuthContext';
import { Badge, Button } from '../components';
import {
  competenciaLabel,
  brl,
  rowColorClass,
  rowStatusLabel,
} from '../lib/utils';
import {
  registroStatusAdmLabel,
  isAdm,
  canResolveDivergence,
  canReopen,
  canAddObservation,
  canGenerateApprovedPdf,
} from '../lib/permissions';
import { resolverDivergencia, reabrirRegistro, adicionarObservacao, formatAjusteRmDisplay, resolverDivergenciaHerdada } from '../lib/conferencia';
import { saveApprovedPdf, downloadApprovedPdf, canGenerateApprovedPdfCheck, downloadOriginalPdf } from '../lib/report';
import { getNextDocumentVersion, getVersionHistory, downloadDocument, type DocumentoMeta } from '../lib/documents';
import type { Competencia, Registro, ObservacaoRegistro } from '../types';
import {
  FileCheck2,
  AlertTriangle,
  Eye,
  History,
  Check,
  MessageSquarePlus,
  RotateCcw,
  X,
  Loader2,
  Download,
  FileText,
  Clock,
  User,
  Shield,
} from 'lucide-react';

type Tab = 'aprovados' | 'divergencias';

const MODAL_STYLE: React.CSSProperties = {
  width: 'min(92vw, 680px)',
  maxHeight: '88vh',
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
  borderRadius: 'var(--radius)',
  background: 'var(--card-bg)',
  border: '1px solid var(--border)',
  boxShadow: 'var(--shadow-lg)',
};

const MODAL_HEADER_STYLE: React.CSSProperties = {
  flexShrink: 0,
  padding: '16px 24px 0',
  borderBottom: '1px solid var(--border)',
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'start',
};

const MODAL_BODY_STYLE: React.CSSProperties = {
  flex: 1,
  overflowY: 'auto',
  padding: '16px 24px',
  minHeight: 0,
};

const MODAL_FOOTER_STYLE: React.CSSProperties = {
  flexShrink: 0,
  padding: '12px 24px',
  borderTop: '1px solid var(--border)',
  background: 'var(--primary-bg)',
  display: 'flex',
  alignItems: 'center',
  gap: 8,
};

export default function Finalizacao() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const admUser = isAdm(profile?.perfil);
  const canGenPdf = canGenerateApprovedPdf(profile?.perfil);

  const [activeTab, setActiveTab] = useState<Tab>('aprovados');
  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [filtroCurso, setFiltroCurso] = useState('');
  const [filtroProfessor, setFiltroProfessor] = useState('');
  const [filtroDivergencia, setFiltroDivergencia] = useState('');

  const [modalDetalhes, setModalDetalhes] = useState<Registro | null>(null);
  const [modalHistorico, setModalHistorico] = useState<Registro | null>(null);
  const [modalComplemento, setModalComplemento] = useState<Registro | null>(null);
  const [modalReabrir, setModalReabrir] = useState<Registro | null>(null);
  const [modalResolucaoHerdada, setModalResolucaoHerdada] = useState<{registro:Registro;resposta:'corrigida'|'pendente'|'verificar_depois'|null}|null>(null);
  const [justificativaResolucao, setJustificativaResolucao] = useState('');
  const [modalVersoes, setModalVersoes] = useState<boolean | null>(null);
  const [generatingVersaoNum, setGeneratingVersaoNum] = useState<number | null>(null);
  const [downloadingDocId, setDownloadingDocId] = useState<string | null>(null);

  const [inputComplemento, setInputComplemento] = useState('');
  const [inputJustificativa, setInputJustificativa] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [pdfLoading, setPdfLoading] = useState(false);
  const [pdfGenerating, setPdfGenerating] = useState(false);

  const lastButtonRef = useRef<HTMLButtonElement | null>(null);
  const bodyScrollRef = useRef<number>(0);

  const openModal = useCallback(<T,>(setter: (v: T | null) => void, value: T, btn?: HTMLButtonElement) => {
    bodyScrollRef.current = window.scrollY;
    document.body.style.position = 'fixed';
    document.body.style.top = `-${bodyScrollRef.current}px`;
    document.body.style.width = '100%';
    setter(value);
    if (btn) lastButtonRef.current = btn;
  }, []);

  const closeModal = useCallback(<T,>(setter: (v: T | null) => void, hasUnsaved?: boolean) => {
    if (hasUnsaved) {
      if (!window.confirm('Ha texto nao salvo. Deseja fechar mesmo assim?')) return;
    }
    setter(null);
    document.body.style.position = '';
    document.body.style.top = '';
    document.body.style.width = '';
    window.scrollTo(0, bodyScrollRef.current);
    setTimeout(() => lastButtonRef.current?.focus(), 0);
  }, []);

  const anyModalOpen = !!(modalDetalhes || modalHistorico || modalComplemento || modalReabrir || modalResolucaoHerdada || modalVersoes);

  useEffect(() => {
    if (!anyModalOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (modalDetalhes) closeModal(setModalDetalhes);
        else if (modalHistorico) closeModal(setModalHistorico);
        else if (modalComplemento) closeModal(setModalComplemento, !!inputComplemento.trim());
        else if (modalReabrir) closeModal(setModalReabrir, !!inputJustificativa.trim());
        else if (modalResolucaoHerdada) closeModal(setModalResolucaoHerdada, !!justificativaResolucao.trim());
        else if (modalVersoes) closeModal(setModalVersoes);
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [anyModalOpen, modalDetalhes, modalHistorico, modalComplemento, modalReabrir, modalResolucaoHerdada, modalVersoes, inputComplemento, inputJustificativa, justificativaResolucao, closeModal]);

  useEffect(() => {
    if (anyModalOpen) {
      bodyScrollRef.current = window.scrollY;
      document.body.style.position = 'fixed';
      document.body.style.top = `-${bodyScrollRef.current}px`;
      document.body.style.width = '100%';
    } else {
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.width = '';
    }
    return () => {
      document.body.style.position = '';
      document.body.style.top = '';
      document.body.style.width = '';
    };
  }, [anyModalOpen]);

  const { data: competencias = [], isLoading } = useQuery({
    queryKey: ['competencias_finalizacao'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('competencias')
        .select('*,registros(*)')
        .order('ano', { ascending: false })
        .order('mes', { ascending: false })
        .order('versao', { ascending: false });
      if (error) throw error;
      return (data || []) as Competencia[];
    },
  });

  const effectiveCompId = selectedCompId || (competencias.length > 0 ? competencias[0].id : '');
  const selectedComp = competencias.find((c) => c.id === effectiveCompId) || competencias[0];
  const allRows: Registro[] = selectedComp ? (selectedComp as any).registros || [] : [];

  const cursosOptions = useMemo(() => [...new Set(allRows.map((r) => r.curso))].sort(), [allRows]);
  const professoresOptions = useMemo(
    () => [...new Set(allRows.map((r) => r.professor))].sort(),
    [allRows]
  );

  const approvedRows = useMemo(() => {
    return allRows.filter((r) => r.status_adm === 'aprovado' && r.divergencia_status === 'sem_divergencia');
  }, [allRows]);

  const filteredApprovedRows = useMemo(() => {
    return approvedRows.filter((r) => {
      if (filtroCurso && r.curso !== filtroCurso) return false;
      if (filtroProfessor && r.professor !== filtroProfessor) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const text = `${r.professor} ${r.codigo_professor} ${r.disciplina} ${r.turma} ${r.curso}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [approvedRows, filtroCurso, filtroProfessor, searchQuery]);

  const divergenciaRows = useMemo(() => {
    return allRows.filter((r) =>
      r.status_adm === 'aprovado' &&
      (r.divergencia_status === 'aberta' || r.divergencia_status === 'herdada' || r.divergencia_status === 'resolvida')
    );
  }, [allRows]);

  const filteredDivergenciaRows = useMemo(() => {
    return divergenciaRows.filter((r) => {
      if (filtroCurso && r.curso !== filtroCurso) return false;
      if (filtroProfessor && r.professor !== filtroProfessor) return false;
      if (filtroDivergencia && r.divergencia_status !== filtroDivergencia) return false;
      if (searchQuery) {
        const q = searchQuery.toLowerCase();
        const text = `${r.professor} ${r.codigo_professor} ${r.disciplina} ${r.turma} ${r.curso}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [divergenciaRows, filtroCurso, filtroProfessor, filtroDivergencia, searchQuery]);

  const stats = useMemo(() => {
    const total = allRows.length;
    const aprovados = allRows.filter((r) => r.status_adm === 'aprovado').length;
    const semDivergencia = allRows.filter((r) => r.status_adm === 'aprovado' && r.divergencia_status === 'sem_divergencia').length;
    const divAbertas = allRows.filter((r) => r.status_adm === 'aprovado' && r.divergencia_status === 'aberta').length;
    const divHerdadas = allRows.filter((r) => r.status_adm === 'aprovado' && r.divergencia_status === 'herdada').length;
    const divResolvidas = allRows.filter((r) => r.status_adm === 'aprovado' && r.divergencia_status === 'resolvida').length;
    const pendentes = allRows.filter((r) => r.status_adm === 'pendente').length;
    const pct = total ? Math.round((aprovados / total) * 100) : 0;

    const origTotal = allRows.reduce((a, r) => a + (r.comp_sal || 0), 0);
    const aprovadoTotal = allRows.filter((r) => r.status_adm === 'aprovado').reduce((a, r) => a + (r.comp_sal || 0), 0);
    const diff = aprovadoTotal - origTotal;

    const pdfCheck = canGenerateApprovedPdfCheck(selectedComp || ({} as Competencia), allRows);

    return { total, aprovados, semDivergencia, divAbertas, divHerdadas, divResolvidas, divergencias: divAbertas + divHerdadas + divResolvidas, pendentes, pct, origTotal, aprovadoTotal, diff, pdfCheck };
  }, [allRows, selectedComp]);

  const { data: historicoObs = [] } = useQuery({
    queryKey: ['historico_obs', modalHistorico?.id],
    enabled: Boolean(modalHistorico),
    queryFn: async () => {
      if (!modalHistorico) return [];
      const { data, error } = await supabase
        .from('observacoes_registro')
        .select('*')
        .eq('registro_id', modalHistorico.id)
        .order('created_at', { ascending: false });
      if (error) return [];
      return (data || []) as ObservacaoRegistro[];
    },
  });

  const { data: pdfDocument = null, isLoading: pdfDocLoading } = useQuery({
    queryKey: ['approved_pdf_doc', selectedComp?.id],
    enabled: Boolean(selectedComp),
    queryFn: async () => {
      if (!selectedComp) return null;
      const { data } = await supabase
        .from('documentos_competencia')
        .select('*')
        .eq('competencia_id', selectedComp.id)
        .eq('tipo_arquivo', 'conferido')
        .eq('ativo', true)
        .order('versao', { ascending: false })
        .limit(1)
        .maybeSingle();
      return (data as DocumentoMeta) || null;
    },
  });

  const { data: approvedVersions = [] } = useQuery({
    queryKey: ['approved_pdf_versions', selectedComp?.id],
    enabled: Boolean(selectedComp),
    queryFn: async () => {
      if (!selectedComp) return [];
      return await getVersionHistory(selectedComp.id, 'conferido');
    },
  });

  const handleGeneratePdf = useCallback(async () => {
    if (!selectedComp || !canGenPdf) return;
    setPdfGenerating(true);
    try {
      const nextVer = await getNextDocumentVersion(selectedComp.id, 'conferido');
      setGeneratingVersaoNum(nextVer);
      const result = await saveApprovedPdf(
        selectedComp,
        allRows,
        {
          id: profile?.id || '',
          nome: profile?.nome || '',
          email: profile?.email || '',
        },
        nextVer
      );
      setMsg({ type: 'success', text: `PDF aprovado v${result.versao} gerado com sucesso: ${result.filename}` });
      queryClient.invalidateQueries({ queryKey: ['approved_pdf_doc', selectedComp.id] });
      queryClient.invalidateQueries({ queryKey: ['approved_pdf_versions', selectedComp.id] });
      queryClient.invalidateQueries({ queryKey: ['competencias_finalizacao'] });
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Erro ao gerar PDF aprovado.' });
    } finally {
      setPdfGenerating(false);
      setGeneratingVersaoNum(null);
    }
  }, [selectedComp, allRows, canGenPdf, profile, queryClient]);

  const handleDownloadApprovedPdf = useCallback(async () => {
    if (!selectedComp) return;
    setPdfLoading(true);
    try {
      if (pdfDocument) {
        await downloadDocument(pdfDocument);
      } else {
        await downloadApprovedPdf(selectedComp, allRows, {
          id: profile?.id || '',
          nome: profile?.nome || '',
          email: profile?.email || '',
        });
      }
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Erro ao baixar PDF.' });
    } finally {
      setPdfLoading(false);
    }
  }, [selectedComp, allRows, pdfDocument, profile]);

  const handleDownloadOriginal = useCallback(async () => {
    if (!selectedComp) return;
    try {
      await downloadOriginalPdf(selectedComp);
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Erro ao baixar PDF original.' });
    }
  }, [selectedComp]);

  async function handleSaveComplemento() {
    if (!modalComplemento || !inputComplemento.trim()) return;
    setActionLoading(true);
    try {
      await adicionarObservacao(modalComplemento.id, inputComplemento.trim(), 'complemento', 'complemento');
      setMsg({ type: 'success', text: 'Observacao complementar adicionada com sucesso.' });
      closeModal(setModalComplemento);
      setInputComplemento('');
      queryClient.invalidateQueries({ queryKey: ['competencias_finalizacao'] });
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Erro ao adicionar complemento.' });
    } finally {
      setActionLoading(false);
    }
  }

  async function handleReopenRecord() {
    if (!modalReabrir || !inputJustificativa.trim()) {
      setMsg({ type: 'error', text: 'Informe a justificativa para a reabertura do registro.' });
      return;
    }
    setActionLoading(true);
    try {
      await reabrirRegistro(modalReabrir.id, inputJustificativa.trim());
      setMsg({
        type: 'success',
        text: `Registro do professor "${modalReabrir.professor}" devolvido para conferencia com sucesso.`,
      });
      closeModal(setModalReabrir);
      setInputJustificativa('');
      queryClient.invalidateQueries({ queryKey: ['competencias_finalizacao'] });
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Erro ao reabrir registro.' });
    } finally {
      setActionLoading(false);
    }
  }

  async function handleResolverDivergencia(registro: Registro) {
    setActionLoading(true);
    try {
      await resolverDivergencia(registro.id, 'Divergencia resolvida pelo administrador');
      setMsg({ type: 'success', text: `Divergencia do professor "${registro.professor}" marcada como resolvida.` });
      queryClient.invalidateQueries({ queryKey: ['competencias_finalizacao'] });
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Erro ao resolver divergencia.' });
    } finally {
      setActionLoading(false);
    }
  }

  async function handleResolverHerdada() {
    if (!modalResolucaoHerdada || !modalResolucaoHerdada.resposta) return;
    setActionLoading(true);
    try {
      await resolverDivergenciaHerdada({
        registro_id: modalResolucaoHerdada.registro.id,
        resposta: modalResolucaoHerdada.resposta,
        justificativa: justificativaResolucao,
      });
      setMsg({
        type: 'success',
        text: modalResolucaoHerdada.resposta === 'corrigida'
          ? `Divergencia herdada do professor "${modalResolucaoHerdada.registro.professor}" marcada como corrigida.`
          : `Divergencia herdada do professor "${modalResolucaoHerdada.registro.professor}" mantida pendente.`
      });
      closeModal(setModalResolucaoHerdada, !!justificativaResolucao.trim());
      setJustificativaResolucao('');
      queryClient.invalidateQueries({ queryKey: ['competencias_finalizacao'] });
    } catch (err: any) {
      setMsg({ type: 'error', text: err.message || 'Erro ao resolver divergencia herdada.' });
    } finally {
      setActionLoading(false);
    }
  }

  function divergenciaBadgeTone(status: string) {
    if (status === 'aberta') return 'red';
    if (status === 'herdada') return 'amber';
    if (status === 'resolvida') return 'green';
    return 'gray';
  }

  function divergenciaStatusLabel(status: string) {
    const labels: Record<string, string> = {
      aberta: 'Aberta',
      herdada: 'Herdada',
      resolvida: 'Resolvida',
    };
    return labels[status] || status;
  }

  const etapaLabel = (e: string) => {
    const labels: Record<string, string> = {
      conferencia: 'Conferencia', aprovacao: 'Aprovacao', divergencia: 'Divergencia',
      revisao: 'Revisao', reabertura: 'Reabertura', edicao: 'Edicao',
      complemento: 'Complemento', consulta: 'Consulta',
    };
    return labels[e] || e;
  };

  const tipoLabel = (t: string) => {
    const labels: Record<string, string> = {
      observacao: 'Observacao', complemento: 'Complemento', divergencia: 'Divergencia',
      chamado: 'Chamado', justificativa: 'Justificativa',
    };
    return labels[t] || t;
  };

  const tipoTone = (t: string) => {
    if (t === 'divergencia') return 'red';
    if (t === 'chamado') return 'amber';
    if (t === 'justificativa') return 'blue';
    return 'gray';
  };

  if (isLoading) return <p style={{ padding: 24 }}><Loader2 size={18} className="spin" style={{ marginRight: 8, verticalAlign: 'middle' }} />Carregando dados...</p>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <header>
        <h1>Aprovados / Divergencias</h1>
        <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: 14 }}>
          Registros aprovados na conferencia e divergencias abertas.
        </p>
      </header>

      <div style={{ display: 'flex', gap: 8, borderBottom: '2px solid var(--primary-bg)', paddingBottom: 2 }}>
        <button
          onClick={() => setActiveTab('aprovados')}
          style={{
            padding: '10px 18px', fontSize: 14, fontWeight: 600,
            borderRadius: '8px 8px 0 0', border: 'none',
            background: activeTab === 'aprovados' ? '#2F8061' : 'transparent',
            color: activeTab === 'aprovados' ? 'white' : 'var(--text-muted)',
            cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8,
          }}
        >
          <FileCheck2 size={16} /> Aprovados
          <Badge tone={activeTab === 'aprovados' ? 'green' : 'gray'}>{stats.aprovados}</Badge>
        </button>

        <button
          onClick={() => setActiveTab('divergencias')}
          style={{
            padding: '10px 18px', fontSize: 14, fontWeight: 600,
            borderRadius: '8px 8px 0 0', border: 'none',
            background: activeTab === 'divergencias' ? '#C53030' : 'transparent',
            color: activeTab === 'divergencias' ? 'white' : 'var(--text-muted)',
            cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 8,
          }}
        >
          <AlertTriangle size={16} /> Divergencias
          <Badge tone={activeTab === 'divergencias' ? 'red' : 'gray'}>{stats.divergencias}</Badge>
        </button>
      </div>

      {msg && (
        <div style={{
          padding: '12px 16px', borderRadius: 8, fontSize: 13, fontWeight: 500,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          background: msg.type === 'success' ? '#F0FDF4' : '#FEF2F2',
          border: `1px solid ${msg.type === 'success' ? '#86EFAC' : '#FCA5A5'}`,
          color: msg.type === 'success' ? '#166534' : '#991B1B',
        }}>
          <span>{msg.text}</span>
          <button onClick={() => setMsg(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}>
            <X size={14} />
          </button>
        </div>
      )}

      <div style={{
        background: '#ffffff', border: '1px solid var(--border)', borderRadius: 12,
        padding: 20, boxShadow: 'var(--shadow)', display: 'flex', flexDirection: 'column', gap: 16,
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--primary)', textTransform: 'uppercase' }}>
              Competencia em Selecao:
            </span>
            <select
              value={effectiveCompId}
              onChange={(e) => setSelectedCompId(e.target.value)}
              style={{ padding: '8px 14px', borderRadius: 8, border: '1.5px solid var(--border)', fontSize: 14, fontWeight: 600 }}
            >
              {competencias.map((c) => (
                <option key={c.id} value={c.id}>
                  {competenciaLabel(c.mes, c.ano)} v{c.versao} ({c.status})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Indicadores corrigidos: Aprovados = todos aprovados (355/355, 100%) */}
        <div style={{
          display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
          gap: 12, background: '#F8FAFC', padding: '14px 16px', borderRadius: 10, border: '1px solid var(--border)',
        }}>
          <div>
            <small style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Total</small>
            <div style={{ fontSize: 18, fontWeight: 700, marginTop: 2 }}>{stats.total}</div>
          </div>
          <div>
            <small style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Pendentes</small>
            <div style={{ fontSize: 18, fontWeight: 700, color: stats.pendentes > 0 ? '#C53030' : 'var(--text)', marginTop: 2 }}>
              {stats.pendentes}
            </div>
          </div>
          <div>
            <small style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Aprovados</small>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#2F8061', marginTop: 2 }}>
              {stats.aprovados} de {stats.total} ({stats.pct}%)
            </div>
          </div>
          <div>
            <small style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Sem Divergencia</small>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#2F8061', marginTop: 2 }}>
              {stats.semDivergencia}
            </div>
          </div>
          <div>
            <small style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Div. Abertas</small>
            <div style={{ fontSize: 18, fontWeight: 700, color: stats.divAbertas > 0 ? '#C53030' : 'var(--text)', marginTop: 2 }}>
              {stats.divAbertas}
            </div>
          </div>
          <div>
            <small style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Div. Herdadas</small>
            <div style={{ fontSize: 18, fontWeight: 700, color: stats.divHerdadas > 0 ? '#D69E2E' : 'var(--text)', marginTop: 2 }}>
              {stats.divHerdadas}
            </div>
          </div>
          <div>
            <small style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>Div. Resolvidas</small>
            <div style={{ fontSize: 18, fontWeight: 700, color: '#2F8061', marginTop: 2 }}>
              {stats.divResolvidas}
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
          <div style={{ padding: '10px 12px', background: '#ffffff', borderRadius: 8, border: '1px solid var(--border)' }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>VALOR ORIGINAL</span>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--primary)', marginTop: 2 }}>{brl(stats.origTotal)}</div>
          </div>
          <div style={{ padding: '10px 12px', background: '#ffffff', borderRadius: 8, border: '1px solid var(--border)' }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>VALOR APROVADO</span>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#2F8061', marginTop: 2 }}>{brl(stats.aprovadoTotal)}</div>
          </div>
          <div style={{ padding: '10px 12px', background: '#ffffff', borderRadius: 8, border: '1px solid var(--border)' }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>DIFERENCA</span>
            <div style={{
              fontSize: 16, fontWeight: 700, marginTop: 2,
              color: stats.diff > 0 ? '#C53030' : stats.diff < 0 ? '#2F8061' : 'var(--text)',
            }}>{brl(stats.diff)}</div>
          </div>
        </div>
      </div>

      {/* Secao de PDF Aprovado */}
      {selectedComp && (
        <div style={{
          background: '#ffffff', border: '1px solid var(--border)', borderRadius: 12,
          padding: 20, boxShadow: 'var(--shadow)', display: 'flex', flexDirection: 'column', gap: 12,
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <FileText size={20} style={{ color: 'var(--primary)' }} />
              <div>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--primary)' }}>PDF Aprovado</h3>
                <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
                  Gere o relatorio docente aprovado com todas as colunas e divergencias destacadas.
                </p>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {canGenPdf && (
                <Button
                  onClick={handleGeneratePdf}
                  disabled={pdfGenerating || !stats.pdfCheck.ok}
                  title={!stats.pdfCheck.ok ? stats.pdfCheck.reason : 'Gerar PDF aprovado'}
                  style={{ fontSize: 12, padding: '8px 16px' }}
                >
                  {pdfGenerating ? (
                    <><Loader2 size={14} className="spin" style={{ marginRight: 4 }} /> Gerando PDF v{generatingVersaoNum || ''}...</>
                  ) : (
                    <><FileText size={14} style={{ marginRight: 4 }} /> Gerar PDF Aprovado</>
                  )}
                </Button>
              )}
              {pdfDocument && (
                <Button
                  onClick={handleDownloadApprovedPdf}
                  disabled={pdfLoading}
                  className="btn-secondary"
                  style={{ fontSize: 12, padding: '8px 16px' }}
                >
                  {pdfLoading ? (
                    <><Loader2 size={14} className="spin" style={{ marginRight: 4 }} /> Baixando...</>
                  ) : (
                    <><Download size={14} style={{ marginRight: 4 }} /> Baixar PDF Aprovado</>
                  )}
                </Button>
              )}
              <Button
                onClick={handleDownloadOriginal}
                className="btn-secondary"
                style={{ fontSize: 12, padding: '8px 16px' }}
              >
                <Download size={14} style={{ marginRight: 4 }} /> PDF Original
              </Button>
              <Button
                onClick={() => openModal(setModalVersoes, true)}
                className="btn-secondary"
                style={{ fontSize: 12, padding: '8px 16px' }}
              >
                <History size={14} style={{ marginRight: 4 }} /> Ver versões
              </Button>
            </div>
          </div>

          {!stats.pdfCheck.ok && (
            <div style={{
              padding: '10px 14px', borderRadius: 8, fontSize: 12,
              background: '#FFFBEB', border: '1px solid #FDE68A', color: '#92400e',
            }}>
              <AlertTriangle size={14} style={{ marginRight: 6, verticalAlign: 'middle' }} />
              {stats.pdfCheck.reason}
            </div>
          )}

          {pdfDocument && (
            <div style={{
              display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
              gap: 12, background: '#F8FAFC', padding: '12px 16px', borderRadius: 8, border: '1px solid var(--border)',
              fontSize: 12,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Clock size={13} style={{ color: 'var(--text-muted)' }} />
                <div>
                  <div style={{ color: 'var(--text-muted)', fontWeight: 600, fontSize: 10 }}>DATA DE GERACAO</div>
                  <div style={{ fontWeight: 600 }}>{new Date(pdfDocument.created_at).toLocaleString('pt-BR')}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <User size={13} style={{ color: 'var(--text-muted)' }} />
                <div>
                  <div style={{ color: 'var(--text-muted)', fontWeight: 600, fontSize: 10 }}>RESPONSAVEL</div>
                  <div style={{ fontWeight: 600 }}>{pdfDocument.criado_por || '-'}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Shield size={13} style={{ color: 'var(--text-muted)' }} />
                <div>
                  <div style={{ color: 'var(--text-muted)', fontWeight: 600, fontSize: 10 }}>VERSAO</div>
                  <div style={{ fontWeight: 600 }}>v{pdfDocument.versao}</div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <FileText size={13} style={{ color: 'var(--text-muted)' }} />
                <div>
                  <div style={{ color: 'var(--text-muted)', fontWeight: 600, fontSize: 10 }}>ARQUIVO</div>
                  <div style={{ fontWeight: 600 }}>{pdfDocument.nome_original}</div>
                </div>
              </div>
            </div>
          )}

          {!pdfDocument && !pdfDocLoading && (
            <div style={{
              padding: '12px 16px', borderRadius: 8, fontSize: 12,
              background: '#F0F9FF', border: '1px solid #BAE6FD', color: '#0C4A6E', textAlign: 'center',
            }}>
              Nenhum PDF aprovado gerado ainda para esta competencia.
            </div>
          )}
        </div>
      )}

      <div style={{
        background: '#ffffff', border: '1px solid var(--border)', borderRadius: 10,
        padding: 14, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap',
      }}>
        <input
          type="text" value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Buscar professor, codigo, disciplina..."
          style={{ flex: 1, minWidth: 200, padding: '8px 10px', borderRadius: 8, border: '1.5px solid var(--border)', fontSize: 13 }}
        />
        <select value={filtroCurso} onChange={(e) => setFiltroCurso(e.target.value)}
          style={{ width: 180, padding: '8px 10px', borderRadius: 8, border: '1.5px solid var(--border)', fontSize: 13 }}>
          <option value="">Todos os cursos</option>
          {cursosOptions.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select value={filtroProfessor} onChange={(e) => setFiltroProfessor(e.target.value)}
          style={{ width: 200, padding: '8px 10px', borderRadius: 8, border: '1.5px solid var(--border)', fontSize: 13 }}>
          <option value="">Todos os professores</option>
          {professoresOptions.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        {activeTab === 'divergencias' && (
          <select value={filtroDivergencia} onChange={(e) => setFiltroDivergencia(e.target.value)}
            style={{ width: 180, padding: '8px 10px', borderRadius: 8, border: '1.5px solid var(--border)', fontSize: 13 }}>
            <option value="">Todas as divergencias</option>
            <option value="aberta">Abertas</option>
            <option value="herdada">Herdadas</option>
            <option value="resolvida">Resolvidas</option>
          </select>
        )}
        {(searchQuery || filtroCurso || filtroProfessor || filtroDivergencia) && (
          <Button onClick={() => { setSearchQuery(''); setFiltroCurso(''); setFiltroProfessor(''); setFiltroDivergencia(''); }}
            className="btn-secondary" style={{ fontSize: 12, padding: '8px 12px' }}>
            <X size={14} /> Limpar
          </Button>
        )}
      </div>

      {activeTab === 'aprovados' && (
        <div className="tableWrap">
          <table>
            <thead>
              <tr>
                <th>Curso</th>
                <th>Cod.</th>
                <th>Professor</th>
                <th>Turma</th>
                <th>Disciplina</th>
                <th style={{ textAlign: 'right' }}>C.H.</th>
                <th style={{ textAlign: 'right' }}>Comp. Sal.</th>
                <th style={{ textAlign: 'center' }}>Status</th>
                <th style={{ textAlign: 'center' }}>Ajuste RM</th>
                <th style={{ textAlign: 'center' }}>Acoes</th>
              </tr>
            </thead>
            <tbody>
              {filteredApprovedRows.length === 0 ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>
                    Nenhum registro aprovado encontrado com os filtros atuais.
                  </td>
                </tr>
              ) : (
                filteredApprovedRows.map((r) => {
                  const rc = rowColorClass(r.status_adm, r.status_diretor, r.situacao_final, r.divergencia_status);
                  return (
                    <tr key={r.id} className={rc}>
                      <td><small style={{ fontWeight: 600, color: 'var(--primary)' }}>{r.curso}</small></td>
                      <td><small>{r.codigo_professor || '-'}</small></td>
                      <td><b>{r.professor}</b></td>
                      <td>{r.turma}</td>
                      <td>{r.disciplina}</td>
                      <td style={{ textAlign: 'right' }}>{r.carga_horaria != null ? `${r.carga_horaria}h` : '-'}</td>
                      <td style={{ textAlign: 'right' }}><b>{brl(r.comp_sal)}</b></td>
                      <td style={{ textAlign: 'center' }}>
                        <Badge tone="green">{registroStatusAdmLabel(r.status_adm)}</Badge>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <Badge tone={r.ajuste_rm ? 'amber' : 'gray'}>{formatAjusteRmDisplay(r.ajuste_rm)}</Badge>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <div style={{ display: 'flex', gap: 4, justifyContent: 'center', flexWrap: 'wrap' }}>
                          <Button onClick={(e) => openModal(setModalDetalhes, r, e.currentTarget)} className="btn-secondary" style={{ fontSize: 11, padding: '4px 8px' }} title="Detalhes">
                            <Eye size={13} />
                          </Button>
                          <Button onClick={(e) => openModal(setModalHistorico, r, e.currentTarget)} className="btn-secondary" style={{ fontSize: 11, padding: '4px 8px' }} title="Historico">
                            <History size={13} />
                          </Button>
                          {canAddObservation(profile?.perfil) && (
                            <Button onClick={(e) => { openModal(setModalComplemento, r, e.currentTarget); setInputComplemento(''); }} className="btn-secondary" style={{ fontSize: 11, padding: '4px 8px' }} title="Complemento">
                              <MessageSquarePlus size={13} />
                            </Button>
                          )}
                          {canReopen(profile?.perfil) && (
                            <Button onClick={(e) => { openModal(setModalReabrir, r, e.currentTarget); setInputJustificativa(''); }} className="btn-secondary" style={{ fontSize: 11, padding: '4px 8px', color: '#C53030' }} title="Reabrir">
                              <RotateCcw size={13} />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'divergencias' && (
        <div className="tableWrap">
          <table>
            <thead>
              <tr>
                <th>Curso</th>
                <th>Cod.</th>
                <th>Professor</th>
                <th>Turma</th>
                <th>Disciplina</th>
                <th style={{ textAlign: 'right' }}>Comp. Sal.</th>
                <th style={{ textAlign: 'center' }}>Status</th>
                <th>Divergencia</th>
                <th style={{ textAlign: 'center' }}>Ajuste RM</th>
                <th style={{ textAlign: 'center' }}>Acoes</th>
              </tr>
            </thead>
            <tbody>
              {filteredDivergenciaRows.length === 0 ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: 32, color: 'var(--text-muted)' }}>
                    Nenhuma divergencia encontrada com os filtros atuais.
                  </td>
                </tr>
              ) : (
                filteredDivergenciaRows.map((r) => {
                  const rc = rowColorClass(r.status_adm, r.status_diretor, r.situacao_final, r.divergencia_status);
                  return (
                    <tr key={r.id} className={rc}>
                      <td><small style={{ fontWeight: 600, color: 'var(--primary)' }}>{r.curso}</small></td>
                      <td><small>{r.codigo_professor || '-'}</small></td>
                      <td><b>{r.professor}</b></td>
                      <td>{r.turma}</td>
                      <td>{r.disciplina}</td>
                      <td style={{ textAlign: 'right' }}><b>{brl(r.comp_sal)}</b></td>
                      <td style={{ textAlign: 'center' }}>
                        <Badge tone={divergenciaBadgeTone(r.divergencia_status)}>
                          {divergenciaStatusLabel(r.divergencia_status)}
                        </Badge>
                      </td>
                      <td>
                        <div style={{ fontSize: 11, maxWidth: 200 }}>
                          {r.divergencia_tipo && <div style={{ fontWeight: 600 }}>{r.divergencia_tipo}</div>}
                          {r.divergencia_descricao && <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: 'var(--text-muted)' }}>{r.divergencia_descricao}</div>}
                          {!r.divergencia_tipo && !r.divergencia_descricao && <span style={{ color: 'var(--text-muted)' }}>—</span>}
                          {r.divergencia_status === 'herdada' && r.divergencia_herdada_de && (
                            <div style={{ fontSize: 10, color: '#92400e', fontWeight: 600, marginTop: 2 }}>
                              Herdada de: {r.divergencia_herdada_de}
                            </div>
                          )}
                        </div>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <Badge tone={r.ajuste_rm ? 'amber' : 'gray'}>{formatAjusteRmDisplay(r.ajuste_rm)}</Badge>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <div style={{ display: 'flex', gap: 4, justifyContent: 'center', flexWrap: 'wrap' }}>
                          <Button onClick={(e) => openModal(setModalDetalhes, r, e.currentTarget)} className="btn-secondary" style={{ fontSize: 11, padding: '4px 8px' }} title="Detalhes">
                            <Eye size={13} />
                          </Button>
                          <Button onClick={(e) => openModal(setModalHistorico, r, e.currentTarget)} className="btn-secondary" style={{ fontSize: 11, padding: '4px 8px' }} title="Historico">
                            <History size={13} />
                          </Button>
                          <Button onClick={(e) => { openModal(setModalComplemento, r, e.currentTarget); setInputComplemento(''); }} className="btn-secondary" style={{ fontSize: 11, padding: '4px 8px' }} title="Complemento">
                            <MessageSquarePlus size={13} />
                          </Button>
                          {r.divergencia_status === 'aberta' && canResolveDivergence(profile?.perfil) && (
                            <Button onClick={() => handleResolverDivergencia(r)} disabled={actionLoading} className="btn-secondary" style={{ fontSize: 11, padding: '4px 8px', color: '#276749', fontWeight: 700 }} title="Resolver Divergencia">
                              <Check size={13} />
                            </Button>
                          )}
                          {r.divergencia_status === 'herdada' && canResolveDivergence(profile?.perfil) && (
                            <Button onClick={(e) => { openModal(setModalResolucaoHerdada, {registro:r,resposta:null}, e.currentTarget); setJustificativaResolucao(''); }} disabled={actionLoading} className="btn-secondary" style={{ fontSize: 11, padding: '4px 8px', color: '#92400e', fontWeight: 700 }} title="Resolver Divergencia Herdada">
                              <Check size={13} />
                            </Button>
                          )}
                          {admUser && (
                            <Button onClick={(e) => { openModal(setModalReabrir, r, e.currentTarget); setInputJustificativa(''); }} className="btn-secondary" style={{ fontSize: 11, padding: '4px 8px', color: '#C53030' }} title="Reabrir">
                              <RotateCcw size={13} />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ─── MODAL DETALHES ─── */}
      {modalDetalhes && (
        <div className="modal" onClick={() => closeModal(setModalDetalhes)}>
          <div onClick={e => e.stopPropagation()} style={{ ...MODAL_STYLE, width: 'min(92vw, 900px)' }}>
            <div style={MODAL_HEADER_STYLE}>
              <h2 style={{ margin: 0, fontSize: 18 }}>Detalhes do Registro</h2>
              <button onClick={() => closeModal(setModalDetalhes)} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 4 }} aria-label="Fechar"><X size={18} /></button>
            </div>
            <div style={MODAL_BODY_STYLE}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px 20px', fontSize: 13 }}>
                <div><span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>PROFESSOR</span><div style={{ fontWeight: 600 }}>{modalDetalhes.professor}</div></div>
                <div><span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>CODIGO</span><div>{modalDetalhes.codigo_professor || '-'}</div></div>
                <div><span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>CURSO</span><div style={{ fontWeight: 600 }}>{modalDetalhes.curso}</div></div>
                <div><span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>FUNCAO</span><div>{modalDetalhes.funcao || '-'}</div></div>
                <div><span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>TURMA</span><div>{modalDetalhes.turma}</div></div>
                <div><span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>DISCIPLINA</span><div>{modalDetalhes.disciplina}</div></div>
                <div><span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>C.H.</span><div>{modalDetalhes.carga_horaria != null ? `${modalDetalhes.carga_horaria}h` : '-'}</div></div>
                <div><span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>COMP. SAL.</span><div style={{ fontWeight: 600, color: 'var(--primary)' }}>{brl(modalDetalhes.comp_sal)}</div></div>
                <div><span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>AJUSTE NO RM</span><div>{formatAjusteRmDisplay(modalDetalhes.ajuste_rm)}</div></div>
                <div><span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>STATUS</span><div><Badge tone={rowColorClass(modalDetalhes.status_adm, modalDetalhes.status_diretor, modalDetalhes.situacao_final, modalDetalhes.divergencia_status) === 'row-divergencia' ? 'red' : rowColorClass(modalDetalhes.status_adm, modalDetalhes.status_diretor, modalDetalhes.situacao_final, modalDetalhes.divergencia_status) === 'row-div-herdada' ? 'amber' : 'green'}>{rowStatusLabel(modalDetalhes.status_adm, modalDetalhes.status_diretor, modalDetalhes.divergencia_status)}</Badge></div></div>
                {modalDetalhes.divergencia_tipo && <div><span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>TIPO DIVERGENCIA</span><div>{modalDetalhes.divergencia_tipo}</div></div>}
                {modalDetalhes.divergencia_descricao && <div style={{ gridColumn: 'span 2' }}><span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>DESCRICAO DIVERGENCIA</span><div style={{ maxWidth: 400, whiteSpace: 'pre-wrap' }}>{modalDetalhes.divergencia_descricao}</div></div>}
                {modalDetalhes.divergencia_observacao && <div style={{ gridColumn: 'span 2' }}><span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>OBSERVACAO ADICIONAL</span><div style={{ maxWidth: 400, whiteSpace: 'pre-wrap' }}>{modalDetalhes.divergencia_observacao}</div></div>}
                {modalDetalhes.divergencia_resolvida_em && <div><span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>RESOLVIDA EM</span><div>{new Date(modalDetalhes.divergencia_resolvida_em).toLocaleString()}</div></div>}
              </div>
              {modalDetalhes.observacao_adm && (
                <>
                  <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '8px 0' }} />
                  <div>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>OBSERVACAO</span>
                    <div style={{ marginTop: 4, whiteSpace: 'pre-wrap', fontSize: 13 }}>{modalDetalhes.observacao_adm}</div>
                  </div>
                </>
              )}
            </div>
            <div style={MODAL_FOOTER_STYLE}>
              <div style={{ flex: 1 }} />
              <Button onClick={() => closeModal(setModalDetalhes)} className="btn-secondary" style={{ fontSize: 12 }}>Fechar</Button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL HISTORICO ─── */}
      {modalHistorico && (
        <div className="modal" onClick={() => closeModal(setModalHistorico)}>
          <div onClick={e => e.stopPropagation()} style={MODAL_STYLE}>
            <div style={MODAL_HEADER_STYLE}>
              <h2 style={{ margin: 0, fontSize: 18 }}>Historico de Observacoes</h2>
              <button onClick={() => closeModal(setModalHistorico)} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 4 }} aria-label="Fechar"><X size={18} /></button>
            </div>
            <p style={{ margin: '0 24px', fontSize: 13, color: 'var(--text-muted)' }}>
              <b>{modalHistorico.professor}</b> - {modalHistorico.disciplina} ({modalHistorico.turma})
            </p>
            <div style={MODAL_BODY_STYLE}>
              {historicoObs.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', fontSize: 13, textAlign: 'center', padding: 16 }}>
                  Nenhuma observacao registrada.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {historicoObs.map((o) => (
                    <div key={o.id} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 12, fontSize: 12 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <Badge tone={tipoTone(o.tipo)}>{tipoLabel(o.tipo)}</Badge>
                        <Badge tone="gray">{etapaLabel(o.etapa)}</Badge>
                      </div>
                      <div style={{ color: 'var(--text-muted)', fontSize: 11, marginBottom: 4 }}>
                        {o.usuario_nome}{o.usuario_perfil ? ` (${o.usuario_perfil})` : ''} - {o.created_at ? new Date(o.created_at).toLocaleString('pt-BR') : '-'}
                      </div>
                      <div style={{ whiteSpace: 'pre-wrap' }}>{o.texto}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div style={MODAL_FOOTER_STYLE}>
              <div style={{ flex: 1 }} />
              <Button onClick={() => closeModal(setModalHistorico)} className="btn-secondary" style={{ fontSize: 12 }}>Fechar</Button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL COMPLEMENTO ─── */}
      {modalComplemento && (
        <div className="modal" onClick={() => closeModal(setModalComplemento, !!inputComplemento.trim())}>
          <div onClick={e => e.stopPropagation()} style={MODAL_STYLE}>
            <div style={MODAL_HEADER_STYLE}>
              <h2 style={{ margin: 0, fontSize: 18 }}>Adicionar Observacao Complementar</h2>
              <button onClick={() => closeModal(setModalComplemento, !!inputComplemento.trim())} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 4 }} aria-label="Fechar"><X size={18} /></button>
            </div>
            <div style={MODAL_BODY_STYLE}>
              <div style={{ padding: 12, background: 'var(--primary-bg)', borderRadius: 8, fontSize: 13, marginBottom: 12 }}>
                <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>PROFESSOR</span><div style={{ fontWeight: 600 }}>{modalComplemento.professor}</div>
                <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginTop: 8 }}>CURSO</span><div style={{ fontWeight: 600 }}>{modalComplemento.curso}</div>
                <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginTop: 8 }}>COMPETENCIA</span><div>{selectedComp ? competenciaLabel(selectedComp.mes, selectedComp.ano) : '-'}</div>
              </div>
              <label style={{ fontSize: 13, fontWeight: 600, display: 'block' }}>
                Observacao complementar
                <textarea rows={3} value={inputComplemento} onChange={(e) => setInputComplemento(e.target.value)}
                  placeholder="Digite a observacao complementar..."
                  style={{ marginTop: 4, width: '100%', padding: 10, borderRadius: 8, border: '1px solid var(--border)', fontSize: 13 }} />
              </label>
            </div>
            <div style={MODAL_FOOTER_STYLE}>
              <Button onClick={() => closeModal(setModalComplemento, !!inputComplemento.trim())} className="btn-secondary" style={{ fontSize: 12 }}>Cancelar</Button>
              <div style={{ flex: 1 }} />
              <Button onClick={handleSaveComplemento} disabled={actionLoading || !inputComplemento.trim()} style={{ fontSize: 12 }}>{actionLoading ? 'Salvando...' : 'Salvar complemento'}</Button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL REABRIR ─── */}
      {modalReabrir && (
        <div className="modal" onClick={() => closeModal(setModalReabrir, !!inputJustificativa.trim())}>
          <div onClick={e => e.stopPropagation()} style={MODAL_STYLE}>
            <div style={MODAL_HEADER_STYLE}>
              <h2 style={{ margin: 0, fontSize: 18, color: '#C53030' }}>Reabrir para Conferencia</h2>
              <button onClick={() => closeModal(setModalReabrir, !!inputJustificativa.trim())} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 4 }} aria-label="Fechar"><X size={18} /></button>
            </div>
            <div style={MODAL_BODY_STYLE}>
              <div style={{ background: '#FEF2F2', border: '1px solid #FCA5A5', padding: 12, borderRadius: 8, fontSize: 12, color: '#991B1B', display: 'flex', alignItems: 'start', gap: 8 }}>
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>Esta acao retirara a aprovacao do registro do professor <b>{modalReabrir.professor}</b> e o devolvera para conferencia.</div>
              </div>
              <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginTop: 12 }}>
                Justificativa Obrigatoria *
                <textarea rows={3} required value={inputJustificativa} onChange={(e) => setInputJustificativa(e.target.value)}
                  placeholder="Informe o motivo da reabertura..."
                  style={{ marginTop: 4, width: '100%', padding: 10, borderRadius: 8, border: '1px solid var(--border)', fontSize: 13 }} />
              </label>
            </div>
            <div style={MODAL_FOOTER_STYLE}>
              <Button onClick={() => closeModal(setModalReabrir, !!inputJustificativa.trim())} className="btn-secondary" style={{ fontSize: 12 }}>Cancelar</Button>
              <div style={{ flex: 1 }} />
              <Button onClick={handleReopenRecord} disabled={actionLoading || !inputJustificativa.trim()} style={{ background: '#C53030', color: 'white', fontSize: 12 }}>{actionLoading ? 'Salvando...' : 'Confirmar Reabertura'}</Button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL RESOLUCAO HERDADA ─── */}
      {modalResolucaoHerdada && (
        <div className="modal" onClick={() => closeModal(setModalResolucaoHerdada, !!justificativaResolucao.trim())}>
          <div onClick={e => e.stopPropagation()} style={MODAL_STYLE}>
            <div style={MODAL_HEADER_STYLE}>
              <h2 style={{ margin: 0, fontSize: 18 }}>Resolver Divergencia Herdada</h2>
              <button onClick={() => closeModal(setModalResolucaoHerdada, !!justificativaResolucao.trim())} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 4 }} aria-label="Fechar"><X size={18} /></button>
            </div>
            <div style={MODAL_BODY_STYLE}>
              <p style={{ margin: '0 0 12px', fontSize: 13 }}>
                <b>{modalResolucaoHerdada.registro.professor}</b> - {modalResolucaoHerdada.registro.disciplina} ({modalResolucaoHerdada.registro.turma})
              </p>
              {modalResolucaoHerdada.registro.divergencia_herdada_de && (
                <div style={{ padding: 12, background: '#FFFBEB', border: '1px solid #FDE68A', borderRadius: 8, fontSize: 12, marginBottom: 12 }}>
                  <div style={{ fontWeight: 600, color: '#92400e', marginBottom: 4 }}>Divergencia herdada de: {modalResolucaoHerdada.registro.divergencia_herdada_de}</div>
                  <div style={{ color: '#78350F' }}><b>Tipo:</b> {modalResolucaoHerdada.registro.divergencia_tipo}</div>
                  <div style={{ color: '#78350F', marginTop: 4 }}><b>Descricao:</b> {modalResolucaoHerdada.registro.divergencia_descricao}</div>
                </div>
              )}
              <p style={{ fontSize: 13, fontWeight: 600, margin: '0 0 8px' }}>A divergencia foi corrigida nesta competencia?</p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 10, border: '1px solid var(--border)', borderRadius: 8, cursor: 'pointer', background: modalResolucaoHerdada.resposta === 'corrigida' ? '#F0FDF4' : 'transparent' }}>
                  <input type='radio' name='resolucao_herdada_final' checked={modalResolucaoHerdada.resposta === 'corrigida'} onChange={() => setModalResolucaoHerdada({ ...modalResolucaoHerdada, resposta: 'corrigida' })} />
                  <div><b style={{ color: '#276749' }}>Sim, foi corrigida</b><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Aprovado como normal, sem divergencia</div></div>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 10, border: '1px solid var(--border)', borderRadius: 8, cursor: 'pointer', background: modalResolucaoHerdada.resposta === 'pendente' ? '#FEF2F2' : 'transparent' }}>
                  <input type='radio' name='resolucao_herdada_final' checked={modalResolucaoHerdada.resposta === 'pendente'} onChange={() => setModalResolucaoHerdada({ ...modalResolucaoHerdada, resposta: 'pendente' })} />
                  <div><b style={{ color: '#991B1B' }}>Nao, continua pendente</b><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Mantem como pendente, sera reapresentada na proxima competencia</div></div>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, padding: 10, border: '1px solid var(--border)', borderRadius: 8, cursor: 'pointer', background: modalResolucaoHerdada.resposta === 'verificar_depois' ? '#FFFBEB' : 'transparent' }}>
                  <input type='radio' name='resolucao_herdada_final' checked={modalResolucaoHerdada.resposta === 'verificar_depois'} onChange={() => setModalResolucaoHerdada({ ...modalResolucaoHerdada, resposta: 'verificar_depois' })} />
                  <div><b style={{ color: '#92400e' }}>Verificar depois</b><div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Mantem como pendente, sera reapresentada na proxima competencia</div></div>
                </label>
              </div>
              <label style={{ fontSize: 13, fontWeight: 600, marginTop: 12, display: 'block' }}>
                Justificativa (opcional)
                <textarea rows={2} value={justificativaResolucao} onChange={(e) => setJustificativaResolucao(e.target.value)}
                  placeholder="Observacao sobre a resolucao..."
                  style={{ marginTop: 4, width: '100%', padding: 10, borderRadius: 8, border: '1px solid var(--border)', fontSize: 13 }} />
              </label>
            </div>
            <div style={MODAL_FOOTER_STYLE}>
              <Button onClick={() => closeModal(setModalResolucaoHerdada, !!justificativaResolucao.trim())} className="btn-secondary" style={{ fontSize: 12 }}>Cancelar</Button>
              <div style={{ flex: 1 }} />
              <Button onClick={handleResolverHerdada} disabled={actionLoading || !modalResolucaoHerdada.resposta}
                style={{ background: modalResolucaoHerdada.resposta === 'corrigida' ? '#276749' : '#D69E2E', color: 'white', fontSize: 12 }}>
                {actionLoading ? 'Salvando...' : 'Confirmar'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL VER VERSÕES ─── */}
      {modalVersoes && (
        <div className="modal" onClick={() => closeModal(setModalVersoes)}>
          <div onClick={e => e.stopPropagation()} style={MODAL_STYLE}>
            <div style={MODAL_HEADER_STYLE}>
              <h2 style={{ margin: 0, fontSize: 18, display: 'flex', alignItems: 'center', gap: 8 }}>
                <History size={20} style={{ color: 'var(--primary)' }} />
                Versões do PDF Aprovado
              </h2>
              <button onClick={() => closeModal(setModalVersoes)} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 4 }} aria-label="Fechar"><X size={18} /></button>
            </div>
            <div style={MODAL_BODY_STYLE}>
              <div style={{ marginBottom: 16, fontSize: 13, color: 'var(--text-muted)' }}>
                Competência: <b>{selectedComp ? competenciaLabel(selectedComp.mes, selectedComp.ano) : '-'}</b>
              </div>
              {approvedVersions.length === 0 ? (
                <div style={{ padding: 24, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                  Nenhuma versão gerada para esta competência.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {approvedVersions.map((doc, idx) => (
                    <div
                      key={doc.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '12px 16px',
                        borderRadius: 8,
                        border: '1px solid var(--border)',
                        background: idx === 0 ? '#F0FDF4' : '#ffffff',
                        gap: 12,
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <Badge tone={idx === 0 ? 'green' : 'gray'}>v{doc.versao}</Badge>
                          <span style={{ fontWeight: 600, fontSize: 13 }}>{doc.nome_original}</span>
                          {idx === 0 && (
                            <span style={{ fontSize: 11, color: '#166534', fontWeight: 600, background: '#DCFCE7', padding: '2px 6px', borderRadius: 4 }}>
                              Mais recente
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)', display: 'flex', gap: 16 }}>
                          <span>Gerado em: {new Date(doc.created_at).toLocaleString('pt-BR')}</span>
                          {doc.tamanho_bytes ? <span>{Math.round(doc.tamanho_bytes / 1024)} KB</span> : null}
                        </div>
                      </div>
                      <Button
                        onClick={async () => {
                          setDownloadingDocId(doc.id);
                          try {
                            await downloadDocument(doc);
                          } catch (err: any) {
                            setMsg({ type: 'error', text: err.message || 'Erro ao baixar arquivo.' });
                          } finally {
                            setDownloadingDocId(null);
                          }
                        }}
                        disabled={downloadingDocId === doc.id}
                        className="btn-secondary"
                        style={{ fontSize: 12, padding: '6px 14px' }}
                      >
                        {downloadingDocId === doc.id ? (
                          <><Loader2 size={13} className="spin" style={{ marginRight: 4 }} /> Baixando...</>
                        ) : (
                          <><Download size={13} style={{ marginRight: 4 }} /> Baixar</>
                        )}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div style={MODAL_FOOTER_STYLE}>
              <div style={{ flex: 1 }} />
              <Button onClick={() => closeModal(setModalVersoes)} className="btn-secondary" style={{ fontSize: 12 }}>
                Fechar
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
