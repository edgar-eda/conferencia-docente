import { useMemo, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../lib/supabase';
import { Badge } from '../components';
import { competenciaLabel, professorKey } from '../lib/utils';
import type { Registro } from '../types';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  LabelList,
} from 'recharts';
import { Filter, X, ExternalLink } from 'lucide-react';

type EtapaFiltro = 'original' | 'em_conferencia' | 'finalizado' | '';

// Cores padronizadas (sem tom neon)
const COLOR_ORIGINAL = '#4F5F8D'; // Azul institucional
const COLOR_REVISADO = '#D69E2E'; // Laranja moderado
const COLOR_FINAL = '#2F8061'; // Verde aprovado
const COLOR_DIF_POS = '#D64545'; // Vermelho moderado
const COLOR_DIF_NEG = '#2F8061'; // Verde moderado
const COLOR_PENDENTE = '#718096'; // Cinza neutro
const COLOR_REVISAO = '#D64545'; // Vermelho moderado

function registroEtapa(r: Registro): 'original' | 'em_conferencia' | 'finalizado' {
  if (r.status_adm === 'aprovado') return 'finalizado';
  if (r.status_adm === 'pendente') return 'original';
  return 'em_conferencia';
}

function formatBRL(val: number | null | undefined): string {
  if (val == null) return '—';
  return `R$ ${val.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatAxisBRL(val: number): string {
  if (val === 0) return 'R$ 0';
  if (Math.abs(val) >= 1000) {
    const mil = val / 1000;
    return `R$ ${mil.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mil`;
  }
  return `R$ ${val.toLocaleString('pt-BR')}`;
}

function CustomCursoTooltip(props: any) {
  const { active, payload } = props;
  if (!active || !payload || !payload.length) return null;
  const data = payload[0].payload;
  return (
    <div
      style={{
        background: '#fff',
        border: '1px solid var(--border)',
        borderRadius: 8,
        padding: '10px 14px',
        boxShadow: 'var(--shadow-md)',
        fontSize: 12,
      }}
    >
      <b style={{ display: 'block', marginBottom: 6, fontSize: 13 }}>{data.curso}</b>
      <div>Valor Original: <b>{formatBRL(data.original)}</b></div>
      <div>Valor Aprovado: <b>{formatBRL(data.aprovado)}</b></div>
      <div>Diferenca: <b>{formatBRL(data.diferenca)}</b></div>
      <div>Percentual do Total: <b>{data.pctTotal}%</b></div>
      <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '6px 0' }} />
      <div>Professores: <b>{data.professoresCount}</b> | Turmas: <b>{data.turmasCount}</b> | Registros: <b>{data.registrosCount}</b></div>
    </div>
  );
}

function CustomProgressoTooltip(props: any) {
  const { active, payload } = props;
  if (!active || !payload || !payload.length) return null;
  const data = payload[0].payload;
  const tot = data.total || 1;
  const pPen = ((data.pendente / tot) * 100).toFixed(1);
  const pApr = ((data.aprovado / tot) * 100).toFixed(1);
  const pDiv = ((data.divergencia / tot) * 100).toFixed(1);
  const pHer = ((data.herdada / tot) * 100).toFixed(1);
  return (
    <div
      style={{
        background: '#fff',
        border: '1px solid var(--border)',
        borderRadius: 8,
        padding: '10px 14px',
        boxShadow: 'var(--shadow-md)',
        fontSize: 12,
      }}
    >
      <b style={{ display: 'block', marginBottom: 4, fontSize: 13 }}>{data.curso}</b>
      <div>Pendentes: <b>{data.pendente}</b> ({pPen}%)</div>
      <div>Aprovados: <b>{data.aprovado}</b> ({pApr}%)</div>
      <div>Divergencia Aberta: <b>{data.divergencia}</b> ({pDiv}%)</div>
      {data.herdada > 0 && <div>Divergencia Herdada: <b>{data.herdada}</b> ({pHer}%)</div>}
      <hr style={{ border: 0, borderTop: '1px solid var(--border)', margin: '6px 0' }} />
      <div>Total de Registros: <b>{data.total}</b> | Validacao: <b>{data.pctAprovado}%</b></div>
    </div>
  );
}

export default function Inicio() {
  const navigate = useNavigate();

  const { data: competencias = [], isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('competencias')
        .select('*,registros(*)')
        .order('ano', { ascending: false })
        .order('mes', { ascending: false })
        .order('versao', { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  const [selectedCompId, setSelectedCompId] = useState<string>('');
  const [filtroCurso, setFiltroCurso] = useState('');
  const [filtroEtapa, setFiltroEtapa] = useState<EtapaFiltro>('');
  const [cursoTopN, setCursoTopN] = useState<5 | 10 | 0>(10);

  const effectiveCompId = selectedCompId || (competencias.length > 0 ? competencias[0].id : '');
  const comp = competencias.find((c) => c.id === effectiveCompId);
  const allRows: Registro[] = comp ? (comp as any).registros || [] : [];

  const clearFilters = useCallback(() => {
    setFiltroCurso('');
    setFiltroEtapa('');
  }, []);

  const hasActiveFilters = Boolean(filtroCurso || filtroEtapa);

  const cursosOptions = useMemo(() => [...new Set(allRows.map((r) => r.curso))].sort(), [allRows]);

  const filteredRows = useMemo(() => {
    return allRows.filter((r) => {
      if (filtroCurso && r.curso !== filtroCurso) return false;
      if (filtroEtapa && registroEtapa(r) !== filtroEtapa) return false;
      return true;
    });
  }, [allRows, filtroCurso, filtroEtapa]);

    const stats = useMemo(() => {
    const rs = filteredRows;
    const total = rs.length;
    const pendentesAdm = rs.filter((r) => r.status_adm === 'pendente').length;
    const aprovados = rs.filter((r) => r.status_adm === 'aprovado' && r.divergencia_status === 'sem_divergencia').length;
    const divAbertas = rs.filter((r) => r.status_adm === 'aprovado' && r.divergencia_status === 'aberta').length;
    const divHerdadas = rs.filter((r) => r.status_adm === 'aprovado' && r.divergencia_status === 'herdada').length;
    const divResolvidas = rs.filter((r) => r.status_adm === 'aprovado' && r.divergencia_status === 'resolvida').length;
    const divergencias = divAbertas + divHerdadas + divResolvidas;
    const pct = total ? Math.round(((aprovados + divergencias) / total) * 100) : 0;

    const profs = new Set(rs.map((r) => professorKey(r)));
    const origTotal = rs.reduce((a, r) => a + (r.comp_sal || 0), 0);
    const aprovadoRows = rs.filter((r) => r.status_adm === 'aprovado');
    const aprovadoTotal = aprovadoRows.reduce((a, r) => a + (r.comp_sal || 0), 0);
    const diff = aprovadoTotal - origTotal;

    const hasAprovados = aprovadoRows.length > 0;

    return {
      total,
      pendentesAdm,
      aprovados,
      divAbertas,
      divHerdadas,
      divResolvidas,
      divergencias,
      pct,
      profs: profs.size,
      origTotal,
      hasAprovados,
      aprovadoTotal,
      diff,
    };
  }, [filteredRows]);

  // Gráfico Principal: Valores por Curso (BarChart layout="vertical")
  const chartValoresPorCurso = useMemo(() => {
    const map = new Map<
      string,
      {
        original: number;
        aprovado: number;
        profs: Set<string>;
        turmas: Set<string>;
        count: number;
      }
    >();

    filteredRows.forEach((r) => {
      const cur = map.get(r.curso) || {
        original: 0,
        aprovado: 0,
        profs: new Set<string>(),
        turmas: new Set<string>(),
        count: 0,
      };
      cur.original += r.comp_sal || 0;
      if (r.status_adm === 'aprovado') cur.aprovado += r.comp_sal || 0;
      cur.profs.add(professorKey(r));
      cur.turmas.add(r.turma);
      cur.count++;
      map.set(r.curso, cur);
    });

    const totalVal = stats.origTotal || 1;
    let items = [...map.entries()]
      .map(([name, v]) => {
        const pctTotal = ((v.original / totalVal) * 100).toFixed(1);
        const barLabel = `${formatAxisBRL(v.original)} | ${pctTotal}%`;
        return {
          curso: name,
          original: v.original,
          aprovado: v.aprovado,
          diferenca: v.aprovado - v.original,
          professoresCount: v.profs.size,
          turmasCount: v.turmas.size,
          registrosCount: v.count,
          pctTotal,
          barLabel,
        };
      })
      .sort((a, b) => b.original - a.original);

    if (cursoTopN > 0) {
      items = items.slice(0, cursoTopN);
    }
    return items;
  }, [filteredRows, stats.origTotal, cursoTopN]);

  // Gráfico Segundo: Progresso da Conferência por Curso
  const chartProgressoPorCurso = useMemo(() => {
    const map = new Map<
      string,
      {
        pendente: number;
        aprovado: number;
        divergencia: number;
        herdada: number;
        total: number;
      }
    >();

    filteredRows.forEach((r) => {
      const cur = map.get(r.curso) || { pendente: 0, aprovado: 0, divergencia: 0, herdada: 0, total: 0 };
      cur.total++;
      if (r.status_adm === 'aprovado' && r.divergencia_status === 'sem_divergencia') cur.aprovado++;
      else if (r.status_adm === 'aprovado' && r.divergencia_status === 'aberta') cur.divergencia++;
      else if (r.status_adm === 'aprovado' && r.divergencia_status === 'herdada') cur.herdada++;
      else cur.pendente++;

      map.set(r.curso, cur);
    });

    let items = [...map.entries()]
      .map(([name, v]) => ({
        curso: name,
        pendente: v.pendente,
        aprovado: v.aprovado,
        divergencia: v.divergencia,
        herdada: v.herdada,
        total: v.total,
        pctAprovado: v.total ? Math.round(((v.aprovado + v.divergencia + v.herdada) / v.total) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);

    if (cursoTopN > 0) {
      items = items.slice(0, cursoTopN);
    }
    return items;
  }, [filteredRows, cursoTopN]);

  // Tabela: Resumo dos Cursos
  const tabelaResumoCursos = useMemo(() => {
    const map = new Map<
      string,
      {
        curso: string;
        profs: Set<string>;
        turmas: Set<string>;
        registros: number;
        original: number;
        aprovado: number;
        aprovadosCount: number;
      }
    >();

    filteredRows.forEach((r) => {
      const cur = map.get(r.curso) || {
        curso: r.curso,
        profs: new Set<string>(),
        turmas: new Set<string>(),
        registros: 0,
        original: 0,
        aprovado: 0,
        aprovadosCount: 0,
      };
      cur.profs.add(professorKey(r));
      cur.turmas.add(r.turma);
      cur.registros++;
      cur.original += r.comp_sal || 0;
      if (r.status_adm === 'aprovado') {
        cur.aprovado += r.comp_sal || 0;
        cur.aprovadosCount++;
      }
      map.set(r.curso, cur);
    });

    return [...map.values()].sort((a, b) => b.original - a.original);
  }, [filteredRows]);

  const handleAbrirNaConferencia = useCallback(
    (curso: string) => {
      const compIdParam = effectiveCompId ? `&competencia=${encodeURIComponent(effectiveCompId)}` : '';
      navigate(`/conferencia?curso=${encodeURIComponent(curso)}${compIdParam}`);
    },
    [navigate, effectiveCompId]
  );

  if (isLoading) return <p style={{ padding: 24 }}>Carregando dados do Dashboard...</p>;

  if (competencias.length === 0) {
    return (
      <div className="db-container">
        <header className="db-header">
          <h1>Dashboard Gerencial</h1>
        </header>
        <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 12, padding: '48px 24px', textAlign: 'center' }}>
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>Nenhum documento importado no sistema.</p>
        </div>
      </div>
    );
  }

  const courseChartHeight = Math.max(380, chartValoresPorCurso.length * 45);

  return (
    <div className="db-container">
      {/* CABEÇALHO */}
      <header className="db-header">
        <h1>Dashboard Gerencial</h1>
        <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: 14 }}>
          Visão orçamentária e progresso da conferência de carga horária docente.
        </p>
      </header>

      {/* FILTROS GLOBAIS NO TOPO (Competência, Curso, Etapa, Limpar) */}
      <section className="db-filters-bar">
        <div className="db-filters-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
          <div className="db-filter-item">
            <label>Competência</label>
            <select
              value={effectiveCompId}
              onChange={(e) => {
                setSelectedCompId(e.target.value);
                clearFilters();
              }}
            >
              {competencias.map((c) => (
                <option key={c.id} value={c.id}>
                  {competenciaLabel(c.mes, c.ano)} v{c.versao}
                </option>
              ))}
            </select>
          </div>

          <div className="db-filter-item">
            <label>Curso</label>
            <select value={filtroCurso} onChange={(e) => setFiltroCurso(e.target.value)}>
              <option value="">Todos os cursos</option>
              {cursosOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="db-filter-item">
            <label>Etapa</label>
            <select value={filtroEtapa} onChange={(e) => setFiltroEtapa(e.target.value as EtapaFiltro)}>
              <option value="">Todas as etapas</option>
              <option value="original">Original</option>
              <option value="em_conferencia">Em conferência</option>
              <option value="finalizado">Finalizado</option>
            </select>
          </div>

          {hasActiveFilters && (
            <div className="db-filter-item" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={clearFilters}
                className="btn btn-secondary"
                style={{ fontSize: 12, padding: '8px 12px', height: 37 }}
              >
                <X size={14} /> Limpar filtros
              </button>
            </div>
          )}
        </div>

        {hasActiveFilters && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}>
            <Filter size={13} style={{ color: 'var(--text-muted)' }} />
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>Filtros ativos:</span>
            {filtroCurso && <Badge tone="blue">Curso: {filtroCurso}</Badge>}
            {filtroEtapa && <Badge tone="blue">Etapa: {filtroEtapa}</Badge>}
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>({filteredRows.length} registros)</span>
          </div>
        )}
      </section>

      {/* CARDS - LINHA PRINCIPAL DE MÉTRICAS */}
      <section className="db-section">
        <div className="db-cards-grid-5" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
          <div className="db-card-stat">
            <span className="lbl">Valor Original</span>
            <span className="val" style={{ color: COLOR_ORIGINAL }}>
              {formatBRL(stats.origTotal)}
            </span>
            <span className="sub">Soma de COMP. SAL.</span>
          </div>

          <div className="db-card-stat">
            <span className="lbl">Valor Aprovado</span>
            <span className="val" style={{ color: stats.hasAprovados ? COLOR_FINAL : 'var(--text-muted)' }}>
              {stats.hasAprovados ? formatBRL(stats.aprovadoTotal) : 'Ainda nao disponivel'}
            </span>
            <span className="sub">Aprovados</span>
          </div>

          <div className="db-card-stat">
            <span className="lbl">Diferenca</span>
            <span
              className="val"
              style={{
                color: !stats.hasAprovados
                  ? 'var(--text-muted)'
                  : stats.diff > 0
                  ? COLOR_DIF_POS
                  : stats.diff < 0
                  ? COLOR_DIF_NEG
                  : 'var(--text)',
              }}
            >
              {stats.hasAprovados ? formatBRL(stats.diff) : 'Ainda nao disponivel'}
            </span>
            <span className="sub">Impacto pos-aprovacao</span>
          </div>

          <div className="db-card-stat">
            <span className="lbl">Total Registros</span>
            <span className="val" style={{ color: COLOR_ORIGINAL }}>
              {stats.total.toLocaleString('pt-BR')}
            </span>
            <span className="sub">Linhas importadas</span>
          </div>

          <div className="db-card-stat">
            <span className="lbl">Professores</span>
            <span className="val" style={{ color: COLOR_ORIGINAL }}>
              {stats.profs.toLocaleString('pt-BR')}
            </span>
            <span className="sub">Docentes distintos</span>
          </div>

          <div className="db-card-stat">
            <span className="lbl">Progresso Geral</span>
            <span className="val" style={{ color: stats.pct === 100 ? COLOR_FINAL : COLOR_ORIGINAL }}>
              {stats.pct}%
            </span>
            <span className="sub">{stats.aprovados} de {stats.total} validados</span>
          </div>
        </div>

        {/* FAIXA COMPACTA - SITUAÇÃO DA CONFERÊNCIA */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid var(--border)',
            borderRadius: 12,
            padding: '14px 20px',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
            gap: 16,
            boxShadow: 'var(--shadow)',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>
              Pendentes
            </span>
            <span style={{ fontSize: 20, fontWeight: 700, color: COLOR_PENDENTE, marginTop: 2 }}>
              {stats.pendentesAdm.toLocaleString('pt-BR')}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>
              Aprovados
            </span>
            <span style={{ fontSize: 20, fontWeight: 700, color: COLOR_FINAL, marginTop: 2 }}>
              {stats.aprovados.toLocaleString('pt-BR')}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>
              Div. Abertas
            </span>
            <span style={{ fontSize: 20, fontWeight: 700, color: stats.divAbertas > 0 ? COLOR_DIF_POS : COLOR_PENDENTE, marginTop: 2 }}>
              {stats.divAbertas.toLocaleString('pt-BR')}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>
              Div. Herdadas
            </span>
            <span style={{ fontSize: 20, fontWeight: 700, color: stats.divHerdadas > 0 ? '#D69E2E' : COLOR_PENDENTE, marginTop: 2 }}>
              {stats.divHerdadas.toLocaleString('pt-BR')}
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <span style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>
              Div. Resolvidas
            </span>
            <span style={{ fontSize: 20, fontWeight: 700, color: COLOR_FINAL, marginTop: 2 }}>
              {stats.divResolvidas.toLocaleString('pt-BR')}
            </span>
          </div>
        </div>
      </section>

      {/* GRÁFICO PRINCIPAL: VALORES POR CURSO */}
      <section className="db-section">
        <div className="db-chart-card" style={{ width: '100%' }}>
          <div className="db-chart-header">
            <div className="db-chart-title-wrap">
              <h3 className="db-chart-title">Valores por Curso</h3>
              <span className="db-info-btn">
                ⓘ
                <span className="db-tooltip">
                  Origem: COMP. SAL. acumulado por curso. Exibe valor original e percentual do total orçamentário.
                </span>
              </span>
            </div>
            <div style={{ display: 'flex', gap: 4 }}>
              {[5, 10, 0].map((n) => (
                <button
                  key={n}
                  onClick={() => setCursoTopN(n as 5 | 10 | 0)}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 6,
                    border: '1px solid var(--border)',
                    background: cursoTopN === n ? 'var(--primary)' : 'white',
                    color: cursoTopN === n ? 'white' : 'var(--text)',
                    fontSize: 11,
                    cursor: 'pointer',
                    fontWeight: 600,
                  }}
                >
                  {n === 0 ? 'Todos' : `Top ${n}`}
                </button>
              ))}
            </div>
          </div>

          <div className="db-chart-body" style={{ minHeight: courseChartHeight }}>
            {chartValoresPorCurso.length === 0 ? (
              <div className="db-notice-box">
                <p>Nenhum dado encontrado para os filtros selecionados.</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={courseChartHeight}>
                <BarChart
                  data={chartValoresPorCurso}
                  layout="vertical"
                  margin={{ top: 10, right: 240, left: 140, bottom: 10 }}
                >
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
                  <XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={formatAxisBRL} />
                  <YAxis dataKey="curso" type="category" tick={{ fontSize: 11 }} width={130} />
                  <Tooltip content={<CustomCursoTooltip />} />
                  <Bar dataKey="original" name="Valor Original" fill={COLOR_ORIGINAL} radius={[0, 4, 4, 0]}>
                    <LabelList
                      dataKey="barLabel"
                      position="right"
                      formatter={(v: any) => String(v ?? '')}
                      style={{ fontSize: 11, fontWeight: 600, fill: '#2D3748' }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </section>

      {/* SEGUNDO GRÁFICO: PROGRESSO DA CONFERÊNCIA POR CURSO */}
      <section className="db-section">
        <div className="db-chart-card" style={{ width: '100%' }}>
          <div className="db-chart-header">
            <div className="db-chart-title-wrap">
              <h3 className="db-chart-title">Progresso da Conferência por Curso</h3>
              <span className="db-info-btn">
                ⓘ
                <span className="db-tooltip">
                  Origem: Quantidade de registros dividida por etapas de validação em cada curso (sem valores financeiros).
                </span>
              </span>
            </div>
            <div style={{ display: 'flex', gap: 4 }}>
              {[5, 10, 0].map((n) => (
                <button
                  key={n}
                  onClick={() => setCursoTopN(n as 5 | 10 | 0)}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 6,
                    border: '1px solid var(--border)',
                    background: cursoTopN === n ? 'var(--primary)' : 'white',
                    color: cursoTopN === n ? 'white' : 'var(--text)',
                    fontSize: 11,
                    cursor: 'pointer',
                    fontWeight: 600,
                  }}
                >
                  {n === 0 ? 'Todos' : `Top ${n}`}
                </button>
              ))}
            </div>
          </div>

          <div className="db-chart-body" style={{ minHeight: courseChartHeight }}>
            {chartProgressoPorCurso.length === 0 ? (
              <div className="db-notice-box">
                <p>Nenhum dado de progresso para os filtros selecionados.</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={courseChartHeight}>
                <BarChart
                  data={chartProgressoPorCurso}
                  layout="vertical"
                  margin={{ top: 10, right: 30, left: 140, bottom: 10 }}
                >
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#E2E8F0" />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis dataKey="curso" type="category" tick={{ fontSize: 11 }} width={130} />
                  <Tooltip content={<CustomProgressoTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 10 }} />
                  <Bar dataKey="pendente" name="Pendentes" stackId="st" fill={COLOR_PENDENTE} />
                  <Bar dataKey="aprovado" name="Aprovados" stackId="st" fill={COLOR_FINAL} />
                  <Bar dataKey="divergencia" name="Divergencia Aberta" stackId="st" fill={COLOR_DIF_POS} />
                  <Bar dataKey="herdada" name="Divergencia Herdada" stackId="st" fill="#D69E2E" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </section>

      {/* RESUMO DOS CURSOS (TABELA FINAL) */}
      <section className="db-section">
        <div className="db-table-card">
          <h3 style={{ margin: '0 0 16px', fontSize: 15, fontWeight: 700, color: 'var(--primary)' }}>
            Resumo dos Cursos
          </h3>

          <div style={{ overflowX: 'auto' }}>
            <table className="db-table">
              <thead>
                <tr>
                  <th>Curso</th>
                  <th style={{ textAlign: 'center' }}>Professores</th>
                  <th style={{ textAlign: 'center' }}>Turmas</th>
                  <th style={{ textAlign: 'center' }}>Registros</th>
                  <th style={{ textAlign: 'right' }}>Valor Original</th>
                  <th style={{ textAlign: 'right' }}>Valor Final</th>
                  <th style={{ textAlign: 'center' }}>Progresso</th>
                  <th style={{ textAlign: 'center' }}>Ação</th>
                </tr>
              </thead>
              <tbody>
                {tabelaResumoCursos.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: 24, color: 'var(--text-muted)' }}>
                      Nenhum curso encontrado com os filtros selecionados.
                    </td>
                  </tr>
                ) : (
                  tabelaResumoCursos.map((item) => {
                    const pctProg = item.registros ? Math.round((item.aprovadosCount / item.registros) * 100) : 0;
                    return (
                      <tr key={item.curso}>
                        <td>
                          <b style={{ color: 'var(--text)' }}>{item.curso}</b>
                        </td>
                        <td style={{ textAlign: 'center' }}>{item.profs.size}</td>
                        <td style={{ textAlign: 'center' }}>{item.turmas.size}</td>
                        <td style={{ textAlign: 'center' }}>{item.registros}</td>
                        <td style={{ textAlign: 'right' }}>{formatBRL(item.original)}</td>
                        <td style={{ textAlign: 'right' }}>{formatBRL(item.aprovado)}</td>
                        <td style={{ textAlign: 'center' }}>
                          <Badge tone={pctProg === 100 ? 'green' : pctProg > 0 ? 'amber' : 'gray'}>
                            {pctProg}%
                          </Badge>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <button
                            type="button"
                            onClick={() => handleAbrirNaConferencia(item.curso)}
                            className="btn btn-secondary"
                            style={{
                              fontSize: 11,
                              padding: '5px 10px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <ExternalLink size={12} /> Abrir na Conferencia
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
