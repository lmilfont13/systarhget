import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'sonner';
import Layout from './components/Layout';
import RequireAuth from './components/RequireAuth';
import Salvaguarda from './components/Salvaguarda';
import { AuthProvider } from './lib/auth';
import { supabaseSolicitante } from './lib/supabase';
import { PageSkeleton } from './components/ui';
import { telas } from './lib/rotas';
import SeloCartaGerada from './components/Lacre';

// Cada página vira um arquivo separado, baixado só quando é aberta.
// Telas pesadas (gerador de PDF, portal) deixam de pesar no primeiro carregamento.
const Dashboard = lazy(telas['/dashboard']);
const Templates = lazy(telas['/templates']);
const Documentos = lazy(telas['/documentos']);
const Downloads = lazy(telas['/downloads']);
const Configuracoes = lazy(telas['/configuracoes']);
const Funcionarios = lazy(telas['/funcionarios']);
const Empresas = lazy(telas['/empresas']);
const Lojas = lazy(telas['/lojas']);
const PortalPromotor = lazy(telas['/promotores']);
const LinkMagicoPromotor = lazy(telas['/acao']);
const HistoricoCartas = lazy(telas['/historico']);
const VisualizadorCarta = lazy(telas['/carta']);
const Estoque = lazy(telas['/estoque']);
const Envios = lazy(telas['/envios']);
const Reembolsos = lazy(telas['/reembolsos']);
const Despesas = lazy(telas['/despesas']);
const Contratacoes = lazy(telas['/contratacoes']);
const Auditoria = lazy(telas['/auditoria']);
const Login = lazy(telas['/login']);
const Pedir = lazy(telas['/pedir']);
const Solicitacoes = lazy(telas['/solicitacoes']);
const Supervisores = lazy(telas['/supervisores']);

function StandaloneFallback() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <PageSkeleton />
    </div>
  );
}

export default function App() {
  return (
    <Salvaguarda>
      <BrowserRouter>
        <AuthProvider>
        <Toaster
          position="bottom-right"
          richColors
          closeButton
          toastOptions={{ style: { fontFamily: 'var(--font-sans)' } }}
        />
        <SeloCartaGerada />
        <Routes>
          <Route path="login" element={<Suspense fallback={null}><Login /></Suspense>} />
          <Route path="/" element={<RequireAuth><Layout /></RequireAuth>}>
            <Route index element={<Navigate to="/dashboard" replace />} />
            <Route path="dashboard" element={<Dashboard />} />
            <Route path="templates" element={<Templates />} />
            <Route path="solicitacoes" element={<Solicitacoes />} />
            <Route path="supervisores" element={<Supervisores />} />
            <Route path="documentos" element={<Documentos />} />
            <Route path="funcionarios" element={<Funcionarios />} />
            <Route path="empresas" element={<Empresas />} />
            <Route path="lojas" element={<Lojas />} />
            <Route path="estoque" element={<Estoque />} />
            <Route path="envios" element={<Envios />} />
            <Route path="reembolsos" element={<Reembolsos />} />
            <Route path="despesas" element={<Despesas />} />
            <Route path="contratacoes" element={<Contratacoes />} />
            <Route path="downloads" element={<Downloads />} />
            <Route path="historico" element={<HistoricoCartas />} />
            <Route path="auditoria" element={<Auditoria />} />
            <Route path="configuracoes" element={<Configuracoes />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Route>
          <Route path="promotores" element={<Suspense fallback={<StandaloneFallback />}><PortalPromotor /></Suspense>} />
          {/* Sessão própria: dá pra ficar logado aqui e no admin ao mesmo tempo, em abas diferentes */}
          <Route path="pedir" element={
            <Suspense fallback={<StandaloneFallback />}>
              <AuthProvider client={supabaseSolicitante}>
                <Pedir />
              </AuthProvider>
            </Suspense>
          } />
          <Route path="carta/:id" element={<Suspense fallback={<StandaloneFallback />}><VisualizadorCarta /></Suspense>} />
          <Route path="acao/:token" element={<Suspense fallback={<StandaloneFallback />}><LinkMagicoPromotor /></Suspense>} />
        </Routes>
        </AuthProvider>
      </BrowserRouter>
    </Salvaguarda>
  );
}
