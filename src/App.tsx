import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './AuthContext';
import { Layout } from './components';
import Login from './pages/Login';
import Inicio from './pages/Inicio';
import Documentos from './pages/Documentos';
import Conferencia from './pages/Conferencia';
import Finalizacao from './pages/Finalizacao';
import Usuarios from './pages/Usuarios';
import CriarSenha from './pages/CriarSenha';
import RedefinirSenha from './pages/RedefinirSenha';
import AlterarSenha from './pages/AlterarSenha';
import { hasPermission, getDefaultRoute } from './lib/permissions';
import type { Role } from './types';
import { useEffect } from 'react';

const qc = new QueryClient();

// ─── Proteção de rota com redirecionamento e mensagem ─────────────────────
function ProtectedRoute({ perm, children }: { perm: string; children: React.ReactNode }) {
  const { profile, loading } = useAuth();
  const location = useLocation();

  if (loading) return <div className="center">Carregando...</div>;
  if (!profile) return <Navigate to="/" replace />;

  if (!hasPermission(profile.perfil as Role, perm as any)) {
    return (
      <Navigate
        to="/"
        replace
        state={{ permissionDenied: true, from: location.pathname }}
      />
    );
  }
  return children;
}

// ─── Mensagem de acesso negado (exibida no Início) ────────────────────────
function AccessDeniedBanner() {
  const location = useLocation();
  const navigate = useNavigate();
  const denied = (location.state as any)?.permissionDenied;

  useEffect(() => {
    if (denied) {
      // Limpar o state para não exibir novamente se o usuário recarregar
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!denied) return null;

  return (
    <div
      role="alert"
      style={{
        background: '#FEF2F2',
        border: '1px solid #FCA5A5',
        borderRadius: 10,
        padding: '14px 18px',
        marginBottom: 20,
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        fontSize: 14,
        color: '#991B1B',
      }}
    >
      <span style={{ fontSize: 18 }}>🔒</span>
      <span>Você não possui permissão para acessar esta área.</span>
    </div>
  );
}

// ─── Erro de autenticação inline (conta inativa / sem perfil) ─────────────
function AuthErrorBanner() {
  const { authError, clearAuthError } = useAuth();
  if (!authError) return null;
  return (
    <div
      style={{
        position: 'fixed',
        top: 16,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 10000,
        background: '#FEF2F2',
        border: '1px solid #FCA5A5',
        borderRadius: 10,
        padding: '14px 20px',
        fontSize: 14,
        color: '#991B1B',
        maxWidth: 520,
        boxShadow: '0 4px 16px rgba(0,0,0,.12)',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
      }}
      role="alert"
    >
      <span>⚠️</span>
      <span>{authError}</span>
      <button
        onClick={clearAuthError}
        style={{ marginLeft: 'auto', background: 'none', border: 0, cursor: 'pointer', color: '#991B1B', fontSize: 18, lineHeight: 1 }}
        aria-label="Fechar"
      >
        ×
      </button>
    </div>
  );
}

function Inner() {
  const { user, profile, loading } = useAuth();
  if (loading) return <div className="center">Carregando...</div>;
  if (!user || !profile) return <Login />;

  return (
    <Layout>
      <AuthErrorBanner />
      <Routes>
        <Route
          path="/"
          element={
            <ProtectedRoute perm="inicio">
              <AccessDeniedBanner />
              <Inicio />
            </ProtectedRoute>
          }
        />
        <Route
          path="/conferencia"
          element={
            <ProtectedRoute perm="conferencia">
              <Conferencia />
            </ProtectedRoute>
          }
        />
        <Route
          path="/finalizacao"
          element={
            <ProtectedRoute perm="finalizacao">
              <Finalizacao />
            </ProtectedRoute>
          }
        />
        <Route
          path="/documentos"
          element={
            <ProtectedRoute perm="documentos">
              <Documentos />
            </ProtectedRoute>
          }
        />
        <Route
          path="/usuarios"
          element={
            <ProtectedRoute perm="usuarios">
              <Usuarios />
            </ProtectedRoute>
          }
        />

        <Route
          path="/alterar-senha"
          element={
            <ProtectedRoute perm="inicio">
              <AlterarSenha />
            </ProtectedRoute>
          }
        />

        {/* Compatibilidade com rotas antigas */}
        <Route path="/finalizados"       element={<Navigate to="/finalizacao" replace />} />
        <Route path="/importar"          element={<Navigate to="/documentos"  replace />} />
        <Route path="/competencias"      element={<Navigate to="/conferencia" replace />} />
        <Route path="/conferencia-adm"   element={<Navigate to="/conferencia" replace />} />
        <Route path="/conferencia-diretor" element={<Navigate to={getDefaultRoute(profile?.perfil as Role)} replace />} />

        {/* Qualquer rota desconhecida → destino padrão do perfil */}
        <Route path="*" element={<Navigate to={getDefaultRoute(profile?.perfil as Role)} replace />} />
      </Routes>
    </Layout>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Rotas públicas (fora do layout autenticado) */}
            <Route path="/criar-senha"    element={<CriarSenha />} />
            <Route path="/redefinir-senha" element={<RedefinirSenha />} />

            {/* Tudo mais vai para Inner (login ou app) */}
            <Route path="/*" element={<Inner />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
