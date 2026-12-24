import React, { useCallback, useEffect, useState } from 'react';
import { Ban, CheckCircle2, Clock, Plus, Search, UserPlus, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Perfil, UserStatus } from '../types/domain';
import { formatDateBR } from '../types/domain';

const STATUS_LABEL: Record<UserStatus, string> = {
  ativo: 'Ativo',
  bloqueado: 'Bloqueado',
  vencido: 'Vencido',
};

const STATUS_CLASS: Record<UserStatus, string> = {
  ativo: 'text-emerald-700',
  bloqueado: 'text-red-700',
  vencido: 'text-amber-700',
};

export const AdminDashboard: React.FC = () => {
  const [assinantes, setAssinantes] = useState<Perfil[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [backendMode, setBackendMode] = useState<'local' | 'supabase'>('local');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showModal, setShowModal] = useState(false);

  // Create form
  const [nome, setNome] = useState('');
  const [empresa, setEmpresa] = useState('');
  const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [status, setStatus] = useState<UserStatus>('ativo');
  const [saving, setSaving] = useState(false);

  const loadAssinantes = useCallback(async (q = '') => {
    setLoading(true);
    try {
      const res = await apiFetch<{ assinantes: Perfil[]; mode: 'local' | 'supabase' }>(
        `/api/admin/assinantes${q ? `?q=${encodeURIComponent(q)}` : ''}`
      );
      setAssinantes(res.assinantes);
      setBackendMode(res.mode);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Erro ao listar assinantes.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      loadAssinantes(search);
    }, 180);
    return () => clearTimeout(t);
  }, [search, loadAssinantes]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await apiFetch('/api/admin/assinantes', {
        method: 'POST',
        body: JSON.stringify({ nome, empresa, telefone, email, senha, status }),
      });
      setFeedback({ type: 'ok', text: `Assinante ${nome} cadastrado com sucesso.` });
      setNome('');
      setEmpresa('');
      setTelefone('');
      setEmail('');
      setSenha('');
      setStatus('ativo');
      setShowModal(false);
      await loadAssinantes(search);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Falha ao cadastrar assinante.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (user: Perfil, nextStatus: UserStatus) => {
    setFeedback(null);
    try {
      await apiFetch(`/api/admin/assinantes/${encodeURIComponent(user.id)}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setAssinantes((prev) =>
        prev.map((item) => (item.id === user.id ? { ...item, status: nextStatus } : item))
      );
      setFeedback({
        type: 'ok',
        text: `Acesso de ${user.nome} atualizado para ${STATUS_LABEL[nextStatus].toLowerCase()}.`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Erro ao atualizar status.' });
    }
  };

  const totalAtivos = assinantes.filter((a) => a.status === 'ativo').length;
  const totalBloqueados = assinantes.filter((a) => a.status === 'bloqueado').length;
  const totalVencidos = assinantes.filter((a) => a.status === 'vencido').length;

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#14181F]">
            Assinantes e Acessos
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Cadastre compradores e libere ou bloqueie o acesso em tempo real via rota segura de back-end
            {backendMode === 'supabase' ? ' (Supabase Admin ativo).' : ' (pronto para Supabase Edge Function).'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#C2410C] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#9A3412] whitespace-nowrap shrink-0"
        >
          <UserPlus className="h-4 w-4" />
          <span>Novo assinante</span>
        </button>
      </div>

      {/* KPI summary */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-[#E2E5EA] bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Ativos</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-emerald-700 tabular-nums">
            {totalAtivos}
          </div>
        </div>
        <div className="rounded-2xl border border-[#E2E5EA] bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Bloqueados</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-red-700 tabular-nums">
            {totalBloqueados}
          </div>
        </div>
        <div className="rounded-2xl border border-[#E2E5EA] bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Vencidos</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-amber-700 tabular-nums">
            {totalVencidos}
          </div>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por nome, e-mail ou empresa…"
          className="min-h-[46px] w-full rounded-xl border border-[#E2E5EA] bg-white pl-10 pr-4 text-sm text-[#14181F] outline-none transition focus:border-[#C2410C] focus:ring-2 focus:ring-orange-100"
        />
      </div>

      {/* List */}
      <div className="overflow-hidden rounded-2xl border border-[#E2E5EA] bg-white">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Carregando assinantes…</div>
        ) : assinantes.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-[#14181F]">Nenhum assinante encontrado</p>
            <p className="mt-1 text-xs text-slate-500">
              Clique em "Novo assinante" para liberar o primeiro profissional.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E5EA]">
            {assinantes.map((u) => (
              <div
                key={u.id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="truncate font-semibold text-[#14181F]">{u.nome}</span>
                    <span aria-hidden="true" className="text-slate-300">·</span>
                    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${STATUS_CLASS[u.status]}`}>
                      {u.status === 'ativo' && <CheckCircle2 className="h-3.5 w-3.5" />}
                      {u.status === 'bloqueado' && <Ban className="h-3.5 w-3.5" />}
                      {u.status === 'vencido' && <Clock className="h-3.5 w-3.5" />}
                      {STATUS_LABEL[u.status]}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                    <span className="truncate">{u.email}</span>
                    {u.empresa && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{u.empresa}</span>
                      </>
                    )}
                    {u.telefone && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{u.telefone}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span>Cadastro {formatDateBR(u.createdAt)}</span>
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {u.status !== 'ativo' ? (
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(u, 'ativo')}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 whitespace-nowrap"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>Liberar acesso</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(u, 'vencido')}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 whitespace-nowrap"
                      >
                        <Clock className="h-3.5 w-3.5" />
                        <span>Marcar vencido</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(u, 'bloqueado')}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100 whitespace-nowrap"
                      >
                        <Ban className="h-3.5 w-3.5" />
                        <span>Bloquear</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create Subscriber Modal / Bottom Sheet */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 sm:max-w-lg sm:rounded-2xl sm:p-6">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-lg font-bold text-[#14181F]">
                Cadastrar novo assinante
              </h2>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Fechar"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Nome completo *</label>
                <input
                  type="text"
                  required
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Ex.: Marcos Andrade"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm outline-none focus:border-[#C2410C]"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Empresa</label>
                  <input
                    type="text"
                    value={empresa}
                    onChange={(e) => setEmpresa(e.target.value)}
                    placeholder="Andrade Construções"
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm outline-none focus:border-[#C2410C]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Telefone / WhatsApp</label>
                  <input
                    type="tel"
                    value={telefone}
                    onChange={(e) => setTelefone(e.target.value)}
                    placeholder="(11) 98888-7777"
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm outline-none focus:border-[#C2410C]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">E-mail *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="marcos@empresa.com.br"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm outline-none focus:border-[#C2410C]"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Senha inicial *</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    placeholder="Mín. 6 caracteres"
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm outline-none focus:border-[#C2410C]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Status inicial</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as UserStatus)}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm outline-none focus:border-[#C2410C]"
                  >
                    <option value="ativo">Ativo</option>
                    <option value="bloqueado">Bloqueado</option>
                    <option value="vencido">Vencido</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#C2410C] px-5 text-sm font-semibold text-white hover:bg-[#9A3412] disabled:opacity-60"
                >
                  <Plus className="h-4 w-4" />
                  <span>{saving ? 'Salvando…' : 'Cadastrar assinante'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
