import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './AuthContext';
import { Layout } from './components';
import Login from './pages/Login';
import Inicio from './pages/Inicio';
import Documentos from './pages/Documentos';
import Conferencia from './pages/Conferencia';
import Finalizacao from './pages/Finalizacao';
import Usuarios from './pages/Usuarios';
import { hasPermission } from './lib/permissions';
import type { Role } from './types';

const qc = new QueryClient();

function ProtectedRoute({ perm, children }: { perm: string; children: React.ReactNode }) {
  const { profile, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="center">Carregando...</div>;
  if (!profile) return <Navigate to="/" replace />;
  if (!hasPermission(profile.perfil as Role, perm as any)) {
    return (
      <div style={{ padding: 40, textAlign: 'center' }}>
        <div style={{
          background: '#FEF2F2', border: '1px solid #FCA5A5', borderRadius: 12,
          padding: 24, maxWidth: 480, margin: '60px auto',
        }}>
          <h2 style={{ margin: '0 0 8px', color: '#991B1B', fontSize: 18 }}>Permissao insuficiente</h2>
          <p style={{ margin: 0, color: '#991B1B', fontSize: 14 }}>
            Voce nao tem acesso a esta pagina. Redirecionando para o Inicio...
          </p>
        </div>
        <Navigate to="/" replace state={{ from: location.pathname }} />
      </div>
    );
  }
  return children;
}

function Inner() {
  const { user, loading } = useAuth();
  if (loading) return <div className="center">Carregando...</div>;
  if (!user) return <Login />;
  return (
    <Layout>
      <Routes>
        <Route
          path="/"
          element={
            <ProtectedRoute perm="inicio">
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
        <Route path="/finalizados" element={<Navigate to="/finalizacao" replace />} />
        <Route path="/importar" element={<Navigate to="/documentos" replace />} />
        <Route path="/competencias" element={<Navigate to="/conferencia" replace />} />
        <Route path="/conferencia-adm" element={<Navigate to="/conferencia" replace />} />
        <Route path="/conferencia-diretor" element={<Navigate to="/conferencia" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <BrowserRouter>
          <Inner />
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
