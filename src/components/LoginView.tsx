import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowRight, Eye, EyeOff, HardHat, Lock, ShieldCheck } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import type { Perfil } from '../types/domain';
import { PWAInstallButton } from './PWAInstallButton';

interface LoginViewProps {
  onAuthenticated: (token: string, perfil: Perfil) => void;
  blockedMessage?: string | null;
  onClearBlocked?: () => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  onAuthenticated,
  blockedMessage,
  onClearBlocked,
}) => {
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [checkingSetup, setCheckingSetup] = useState(true);

  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subscriptionBlocked, setSubscriptionBlocked] = useState<string | null>(blockedMessage || null);

  // First-run setup fields
  const [setupNome, setSetupNome] = useState('');
  const [setupEmail, setSetupEmail] = useState('');
  const [setupSenha, setSetupSenha] = useState('');
  const [criarAssinante, setCriarAssinante] = useState(true);
  const [subNome, setSubNome] = useState('');
  const [subEmpresa, setSubEmpresa] = useState('');
  const [subTelefone, setSubTelefone] = useState('');
  const [subEmail, setSubEmail] = useState('');
  const [subSenha, setSubSenha] = useState('');

  useEffect(() => {
    if (blockedMessage) setSubscriptionBlocked(blockedMessage);
  }, [blockedMessage]);

  useEffect(() => {
    let active = true;
    apiFetch<{ needsAdminSetup: boolean }>('/api/auth/bootstrap-status')
      .then((res) => {
        if (active) setNeedsAdminSetup(res.needsAdminSetup);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setCheckingSetup(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubscriptionBlocked(null);
    onClearBlocked?.();
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; perfil: Perfil }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, senha }),
      });
      onAuthenticated(res.token, res.perfil);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'SUBSCRIPTION_INACTIVE') {
        setSubscriptionBlocked(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Falha ao entrar.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; perfil: Perfil }>('/api/auth/bootstrap-admin', {
        method: 'POST',
        body: JSON.stringify({
          nome: setupNome,
          email: setupEmail,
          senha: setupSenha,
          criarAssinanteInicial: criarAssinante,
          assinanteNome: subNome,
          assinanteEmpresa: subEmpresa,
          assinanteTelefone: subTelefone,
          assinanteEmail: subEmail,
          assinanteSenha: subSenha,
        }),
      });
      onAuthenticated(res.token, res.perfil);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao configurar acesso inicial.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[#F4F5F7]">
      <div className="mx-auto grid min-h-screen max-w-6xl lg:grid-cols-2 lg:items-stretch">
        {/* Left brand panel (desktop) */}
        <div className="hidden flex-col justify-between bg-[#14181F] p-12 text-white lg:flex">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EA580C]">
              <HardHat className="h-5 w-5 text-white" />
            </div>
            <span className="font-display text-xl font-bold tracking-tight">ObraCerta</span>
          </div>

          <div className="max-w-md space-y-6">
            <h1 className="font-display text-4xl font-bold leading-tight tracking-tight text-white [text-wrap:balance]">
              Orçamentos com perda técnica real e controle financeiro da obra.
            </h1>
            <p className="text-base leading-relaxed text-slate-300">
              Feito para pequenos construtores, empreiteiros e maridos de aluguel. Calcule latas de 18 L, sacos fechados, encargos, impostos e compare o orçado com cada nota fiscal lançada.
            </p>
            <div className="grid grid-cols-2 gap-6 border-t border-white/15 pt-6 text-sm">
              <div>
                <div className="font-mono text-xl font-semibold text-[#FB923C] tabular-nums">10–20%</div>
                <div className="mt-1 text-slate-300">Perda técnica automática por material</div>
              </div>
              <div>
                <div className="font-mono text-xl font-semibold text-[#FB923C] tabular-nums">1 clique</div>
                <div className="mt-1 text-slate-300">Proposta WhatsApp e lista do depósito</div>
              </div>
            </div>
          </div>

          <div className="text-xs text-slate-400">
            ObraCerta · Gestão de Obras e Orçamentos com IA
          </div>
        </div>

        {/* Right form panel */}
        <div className="flex flex-col justify-center px-5 py-10 sm:px-10 lg:px-16">
          <div className="mx-auto w-full max-w-md">
            <div className="mb-8 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 lg:hidden">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#14181F]">
                  <HardHat className="h-5 w-5 text-[#EA580C]" />
                </div>
                <span className="font-display text-lg font-bold tracking-tight text-[#14181F]">
                  ObraCerta
                </span>
              </div>
              <div className="ml-auto">
                <PWAInstallButton compact />
              </div>
            </div>

            {subscriptionBlocked && (
              <div
                role="alert"
                className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
                  <div>
                    <p className="font-semibold">Acesso interrompido</p>
                    <p className="mt-1 text-red-800">{subscriptionBlocked}</p>
                  </div>
                </div>
              </div>
            )}

            {checkingSetup ? (
              <div className="rounded-2xl border border-[#E2E5EA] bg-white p-8 text-center text-sm text-slate-500">
                Verificando acesso…
              </div>
            ) : needsAdminSetup ? (
              <form
                onSubmit={handleSetup}
                className="space-y-5 rounded-2xl border border-[#E2E5EA] bg-white p-6 sm:p-8"
              >
                <div className="flex items-start gap-3">
                  <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-[#C2410C]" />
                  <div>
                    <h2 className="font-display text-xl font-bold text-[#14181F]">
                      Configuração Inicial
                    </h2>
                    <p className="mt-1 text-sm text-slate-600">
                      Crie a conta de administrador principal para liberar o sistema e cadastrar assinantes.
                    </p>
                  </div>
                </div>

                {error && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
                    {error}
                  </div>
                )}

                <div className="space-y-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Nome do administrador
                    </label>
                    <input
                      type="text"
                      required
                      value={setupNome}
                      onChange={(e) => setSetupNome(e.target.value)}
                      placeholder="Ex.: Carlos Silva"
                      className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-[#14181F] outline-none transition focus:border-[#C2410C] focus:ring-2 focus:ring-orange-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      E-mail do administrador
                    </label>
                    <input
                      type="email"
                      required
                      value={setupEmail}
                      onChange={(e) => setSetupEmail(e.target.value)}
                      placeholder="admin@suaempresa.com.br"
                      className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-[#14181F] outline-none transition focus:border-[#C2410C] focus:ring-2 focus:ring-orange-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Senha inicial (mínimo 6 caracteres)
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={setupSenha}
                      onChange={(e) => setSetupSenha(e.target.value)}
                      placeholder="Crie uma senha forte"
                      className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-[#14181F] outline-none transition focus:border-[#C2410C] focus:ring-2 focus:ring-orange-100"
                    />
                  </div>
                </div>

                <div className="border-t border-slate-200 pt-4">
                  <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-sm font-medium text-[#14181F]">
                    <input
                      type="checkbox"
                      checked={criarAssinante}
                      onChange={(e) => setCriarAssinante(e.target.checked)}
                      className="h-4 w-4 accent-[#C2410C]"
                    />
                    <span>Já cadastrar também uma conta de assinante</span>
                  </label>

                  {criarAssinante && (
                    <div className="mt-3 space-y-3 rounded-xl bg-[#F4F5F7] p-4">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-600">
                            Nome do profissional
                          </label>
                          <input
                            type="text"
                            value={subNome}
                            onChange={(e) => setSubNome(e.target.value)}
                            placeholder="João Mendes"
                            className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus:border-[#C2410C]"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-600">
                            Empresa
                          </label>
                          <input
                            type="text"
                            value={subEmpresa}
                            onChange={(e) => setSubEmpresa(e.target.value)}
                            placeholder="Mendes Reformas"
                            className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus:border-[#C2410C]"
                          />
                        </div>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-600">
                            WhatsApp
                          </label>
                          <input
                            type="tel"
                            value={subTelefone}
                            onChange={(e) => setSubTelefone(e.target.value)}
                            placeholder="(11) 99999-0000"
                            className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus:border-[#C2410C]"
                          />
                        </div>
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-600">
                            E-mail do assinante
                          </label>
                          <input
                            type="email"
                            required={criarAssinante}
                            value={subEmail}
                            onChange={(e) => setSubEmail(e.target.value)}
                            placeholder="joao@reformas.com.br"
                            className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus:border-[#C2410C]"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-slate-600">
                          Senha do assinante (mín. 6 caracteres)
                        </label>
                        <input
                          type="password"
                          required={criarAssinante}
                          minLength={6}
                          value={subSenha}
                          onChange={(e) => setSubSenha(e.target.value)}
                          placeholder="Senha inicial do assinante"
                          className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus:border-[#C2410C]"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#C2410C] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#9A3412] disabled:opacity-60"
                >
                  <span>{loading ? 'Configurando…' : 'Concluir configuração e entrar'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            ) : (
              <form
                onSubmit={handleLogin}
                className="space-y-5 rounded-2xl border border-[#E2E5EA] bg-white p-6 sm:p-8"
              >
                <div>
                  <h2 className="font-display text-2xl font-bold tracking-tight text-[#14181F]">
                    Entrar no ObraCerta
                  </h2>
                  <p className="mt-1.5 text-sm text-slate-600">
                    Acesse com seu e-mail e senha de administrador ou assinante.
                  </p>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
                  >
                    {error}
                  </div>
                )}

                <div className="space-y-4">
                  <div>
                    <label htmlFor="login-email" className="mb-1.5 block text-xs font-semibold text-slate-700">
                      E-mail
                    </label>
                    <input
                      id="login-email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="voce@empresa.com.br"
                      className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-[#14181F] outline-none transition focus:border-[#C2410C] focus:ring-2 focus:ring-orange-100"
                    />
                  </div>

                  <div>
                    <label htmlFor="login-senha" className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Senha
                    </label>
                    <div className="relative">
                      <input
                        id="login-senha"
                        type={showPass ? 'text' : 'password'}
                        autoComplete="current-password"
                        required
                        value={senha}
                        onChange={(e) => setSenha(e.target.value)}
                        placeholder="Sua senha"
                        className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-11 text-sm text-[#14181F] outline-none transition focus:border-[#C2410C] focus:ring-2 focus:ring-orange-100"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass((v) => !v)}
                        aria-label={showPass ? 'Ocultar senha' : 'Mostrar senha'}
                        className="absolute right-1 top-1/2 flex min-h-[40px] min-w-[40px] -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                      >
                        {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#C2410C] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#9A3412] disabled:opacity-60"
                >
                  <Lock className="h-4 w-4" />
                  <span>{loading ? 'Verificando acesso…' : 'Entrar'}</span>
                </button>

                <p className="text-center text-xs text-slate-500">
                  Acesso validado pela tabela <span className="font-mono">perfis</span> com bloqueio imediato de assinaturas inativas.
                </p>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
