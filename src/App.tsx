import { useCallback, useEffect, useState } from 'react';
import { HardHat, LogOut, Settings, Shield, Users } from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard';
import { ClientsView } from './components/ClientsView';
import { LoginView } from './components/LoginView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { SettingsView } from './components/SettingsView';
import { apiFetch, setAuthToken, setUnauthorizedHandler } from './lib/api';
import type { ConfiguracoesProfissional, Perfil } from './types/domain';
import { DEFAULT_DIARIAS, DEFAULT_MATERIAIS } from './types/domain';

type SubscriberTab = 'clientes' | 'config';

function buildEmptyConfig(userId: string): ConfiguracoesProfissional {
  return {
    userId,
    percentualEncargos: 0,
    tipoImposto: 'simples',
    percentualImposto: 6,
    valorMeiMensal: 75.9,
    margemLucroPadrao: 25,
    precosMateriais: DEFAULT_MATERIAIS,
    diariasFuncoes: DEFAULT_DIARIAS,
    updatedAt: new Date().toISOString(),
  };
}

export default function App() {
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [config, setConfig] = useState<ConfiguracoesProfissional | null>(null);
  const [activeTab, setActiveTab] = useState<SubscriberTab>('clientes');
  const [blockedMessage, setBlockedMessage] = useState<string | null>(null);

  const handleLogout = useCallback((reason?: string) => {
    setAuthToken(null);
    setPerfil(null);
    setConfig(null);
    setActiveTab('clientes');
    if (reason) setBlockedMessage(reason);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler((message, code) => {
      if (code === 'SUBSCRIPTION_INACTIVE') {
        handleLogout(message);
      } else {
        handleLogout('Sua sessão expirou. Faça login novamente.');
      }
    });
    return () => setUnauthorizedHandler(null);
  }, [handleLogout]);

  const handleAuthenticated = async (token: string, userPerfil: Perfil) => {
    setAuthToken(token);
    setPerfil(userPerfil);
    setBlockedMessage(null);
    if (userPerfil.role === 'assinante') {
      try {
        const res = await apiFetch<{ config: ConfiguracoesProfissional }>('/api/config');
        setConfig(res.config);
      } catch {
        setConfig(buildEmptyConfig(userPerfil.id));
      }
    }
  };

  if (!perfil) {
    return (
      <>
        <LoginView
          onAuthenticated={handleAuthenticated}
          blockedMessage={blockedMessage}
          onClearBlocked={() => setBlockedMessage(null)}
        />
        <OfflineIndicator />
      </>
    );
  }

  const isAdmin = perfil.role === 'admin';

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[#F4F5F7] text-[#14181F]">
      {/* Compact Sticky Top Bar */}
      <header className="no-print sticky top-0 z-30 border-b border-[#E2E5EA] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#14181F]">
              <HardHat className="h-4 w-4 text-[#EA580C]" />
            </div>
            <span className="truncate font-display text-base font-bold tracking-tight whitespace-nowrap">
              ObraCerta
            </span>
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-6 md:flex">
            {isAdmin ? (
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#14181F] whitespace-nowrap">
                <Shield className="h-4 w-4 text-[#C2410C]" />
                Área Administrativa
              </span>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setActiveTab('clientes')}
                  className={`py-1 text-sm font-semibold transition whitespace-nowrap ${
                    activeTab === 'clientes'
                      ? 'border-b-2 border-[#C2410C] text-[#14181F]'
                      : 'text-slate-500 hover:text-[#14181F]'
                  }`}
                >
                  Clientes e Obras
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('config')}
                  className={`py-1 text-sm font-semibold transition whitespace-nowrap ${
                    activeTab === 'config'
                      ? 'border-b-2 border-[#C2410C] text-[#14181F]'
                      : 'text-slate-500 hover:text-[#14181F]'
                  }`}
                >
                  Configurações Padrão
                </button>
              </>
            )}
          </nav>

          {/* Right actions */}
          <div className="flex shrink-0 items-center gap-2">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => handleLogout()}
              aria-label="Sair da conta"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sair</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className={`mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-7 ${!isAdmin ? 'pb-24 md:pb-10' : 'pb-10'}`}>
        {isAdmin ? (
          <AdminDashboard />
        ) : activeTab === 'clientes' ? (
          <ClientsView
            perfil={perfil}
            config={config ?? buildEmptyConfig(perfil.id)}
          />
        ) : (
          <SettingsView
            config={config ?? buildEmptyConfig(perfil.id)}
            onSaved={(updated) => setConfig(updated)}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar (subscriber only) — compact height */}
      {!isAdmin && (
        <nav
          aria-label="Navegação principal"
          className="no-print pb-safe fixed bottom-0 left-0 right-0 z-30 border-t border-[#E2E5EA] bg-white/95 backdrop-blur-md md:hidden"
        >
          <div className="grid h-14 grid-cols-2">
            <button
              type="button"
              onClick={() => setActiveTab('clientes')}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${
                activeTab === 'clientes' ? 'text-[#C2410C]' : 'text-slate-500'
              }`}
            >
              <Users className="h-5 w-5" />
              <span>Clientes</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('config')}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition ${
                activeTab === 'config' ? 'text-[#C2410C]' : 'text-slate-500'
              }`}
            >
              <Settings className="h-5 w-5" />
              <span>Configurações</span>
            </button>
          </div>
        </nav>
      )}

      <OfflineIndicator />
    </div>
  );
}
