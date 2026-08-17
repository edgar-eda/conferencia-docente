import { BarChart2, Clock } from 'lucide-react';

export default function Consolidado() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div>
        <h1 style={{ margin: 0 }}>Consolidado</h1>
        <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: 14 }}>
          Relatório consolidado de competências e carga horária.
        </p>
      </div>

      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
          padding: '64px 24px',
          border: '2px dashed var(--border)',
          borderRadius: 16,
          background: 'var(--primary-bg)',
          textAlign: 'center',
        }}
      >
        <BarChart2 size={48} style={{ color: 'var(--primary)', opacity: 0.5 }} />
        <div>
          <h2 style={{ margin: '0 0 8px', fontSize: 20, color: 'var(--text)' }}>
            Em desenvolvimento
          </h2>
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 14, maxWidth: 420 }}>
            O relatório consolidado de competências, valores e aprovações estará disponível em breve.
          </p>
        </div>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            color: 'var(--text-muted)',
            background: '#F8FAFC',
            border: '1px solid var(--border)',
            padding: '6px 14px',
            borderRadius: 20,
          }}
        >
          <Clock size={13} />
          Previsto para próxima versão
        </div>
      </div>
    </div>
  );
}
