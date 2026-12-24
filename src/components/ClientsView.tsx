import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  MapPin,
  Phone,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type {
  Cliente,
  ConfiguracoesProfissional,
  DespesaObra,
  Orcamento,
  Perfil,
} from '../types/domain';
import { formatBRL } from '../types/domain';
import { BudgetTab } from './BudgetTab';
import { FinanceTab } from './FinanceTab';

interface ClienteComResumo extends Cliente {
  resumo?: {
    temOrcamento: boolean;
    valorCobrado: number;
    tipoServico: string;
    qtdDespesas: number;
    totalGastoLancado: number;
  };
}

interface ClientsViewProps {
  perfil: Perfil;
  config: ConfiguracoesProfissional;
}

export const ClientsView: React.FC<ClientsViewProps> = ({ perfil, config }) => {
  const [clientes, setClientes] = useState<ClienteComResumo[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [showNewModal, setShowNewModal] = useState(false);

  // Selected client workspace
  const [selectedClient, setSelectedClient] = useState<ClienteComResumo | null>(null);
  const [subTab, setSubTab] = useState<'orcamento' | 'financeiro'>('orcamento');
  const [orcamentoAtual, setOrcamentoAtual] = useState<Orcamento | null>(null);
  const [despesas, setDespesas] = useState<DespesaObra[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // New client form
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [endereco, setEndereco] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [clientToDelete, setClientToDelete] = useState<ClienteComResumo | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadClientes = useCallback(async (q = '') => {
    setLoading(true);
    try {
      const res = await apiFetch<{ clientes: ClienteComResumo[] }>(
        `/api/clientes${q ? `?q=${encodeURIComponent(q)}` : ''}`
      );
      setClientes(res.clientes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar clientes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      loadClientes(search);
    }, 180);
    return () => clearTimeout(t);
  }, [search, loadClientes]);

  const openClient = async (cliente: ClienteComResumo) => {
    setSelectedClient(cliente);
    setSubTab('orcamento');
    setLoadingDetail(true);
    setOrcamentoAtual(null);
    setDespesas([]);
    try {
      const [orcRes, despRes] = await Promise.all([
        apiFetch<{ orcamentos: Orcamento[] }>(
          `/api/clientes/${encodeURIComponent(cliente.id)}/orcamentos`
        ),
        apiFetch<{ despesas: DespesaObra[] }>(
          `/api/clientes/${encodeURIComponent(cliente.id)}/despesas`
        ),
      ]);
      setOrcamentoAtual(orcRes.orcamentos[0] ?? null);
      setDespesas(despRes.despesas ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar dados do cliente.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ cliente: ClienteComResumo }>('/api/clientes', {
        method: 'POST',
        body: JSON.stringify({ nome, telefone, endereco, observacoes }),
      });
      setNome('');
      setTelefone('');
      setEndereco('');
      setObservacoes('');
      setShowNewModal(false);
      await loadClientes(search);
      await openClient(res.cliente);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cadastrar cliente.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClient = (cliente: ClienteComResumo, e: React.MouseEvent) => {
    e.stopPropagation();
    setClientToDelete(cliente);
  };

  const confirmDeleteClient = async () => {
    if (!clientToDelete) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/clientes/${encodeURIComponent(clientToDelete.id)}`, { method: 'DELETE' });
      setClientes((prev) => prev.filter((c) => c.id !== clientToDelete.id));
      if (selectedClient?.id === clientToDelete.id) setSelectedClient(null);
      setClientToDelete(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao remover cliente.');
    } finally {
      setDeleting(false);
    }
  };

  if (selectedClient) {
    return (
      <div className="space-y-5">
        {/* Back & client summary */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <button
              type="button"
              onClick={() => {
                setSelectedClient(null);
                loadClientes(search);
              }}
              aria-label="Voltar para lista de clientes"
              className="flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-xl border border-[#E2E5EA] bg-white text-[#14181F] hover:bg-slate-50"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-display text-xl font-bold tracking-tight text-[#14181F] sm:text-2xl">
                {selectedClient.nome}
              </h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Phone className="h-3.5 w-3.5" />
                  {selectedClient.telefone}
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" />
                  {selectedClient.endereco}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Two subtabs */}
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-200/70 p-1">
          <button
            type="button"
            onClick={() => setSubTab('orcamento')}
            className={`min-h-[44px] rounded-lg px-2 py-2 text-xs font-semibold transition sm:text-sm ${
              subTab === 'orcamento'
                ? 'bg-white text-[#14181F] shadow-sm'
                : 'text-slate-600 hover:text-[#14181F]'
            }`}
          >
            Orçamento e Projeto IA
          </button>
          <button
            type="button"
            onClick={() => setSubTab('financeiro')}
            className={`min-h-[44px] rounded-lg px-2 py-2 text-xs font-semibold transition sm:text-sm ${
              subTab === 'financeiro'
                ? 'bg-white text-[#14181F] shadow-sm'
                : 'text-slate-600 hover:text-[#14181F]'
            }`}
          >
            Custos Reais vs. Orçado
          </button>
        </div>

        {loadingDetail ? (
          <div className="rounded-2xl border border-[#E2E5EA] bg-white p-10 text-center text-sm text-slate-500">
            Carregando obra…
          </div>
        ) : subTab === 'orcamento' ? (
          <BudgetTab
            cliente={selectedClient}
            perfil={perfil}
            config={config}
            orcamentoInicial={orcamentoAtual}
            onOrcamentoSaved={(orc) => setOrcamentoAtual(orc)}
          />
        ) : (
          <FinanceTab
            cliente={selectedClient}
            config={config}
            orcamento={orcamentoAtual}
            despesas={despesas}
            onDespesasChange={setDespesas}
          />
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#14181F]">
            Clientes e Obras
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Toque em um cliente para abrir o orçamento com IA e o controle financeiro real.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowNewModal(true)}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#C2410C] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#9A3412] whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Novo cliente</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
          {error}
        </div>
      )}

      {/* Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar cliente por nome, telefone ou endereço…"
          className="min-h-[46px] w-full rounded-xl border border-[#E2E5EA] bg-white pl-10 pr-4 text-sm text-[#14181F] outline-none transition focus:border-[#C2410C] focus:ring-2 focus:ring-orange-100"
        />
      </div>

      {/* List */}
      <div className="overflow-hidden rounded-2xl border border-[#E2E5EA] bg-white">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Carregando clientes…</div>
        ) : clientes.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-semibold text-[#14181F]">Nenhum cliente cadastrado ainda</p>
            <p className="mt-1 text-xs text-slate-500">
              Adicione seu primeiro cliente para gerar um orçamento com perda técnica automática e lista do depósito.
            </p>
            <button
              type="button"
              onClick={() => setShowNewModal(true)}
              className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#14181F] px-4 text-sm font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              <span>Cadastrar primeiro cliente</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E5EA]">
            {clientes.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => openClient(c)}
                className="flex w-full items-center justify-between gap-3 p-4 text-left transition hover:bg-slate-50 sm:p-5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <span className="truncate font-semibold text-[#14181F]">{c.nome}</span>
                    {c.resumo?.tipoServico && (
                      <>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="text-xs font-medium text-[#C2410C]">
                          {c.resumo.tipoServico}
                        </span>
                      </>
                    )}
                  </div>
                  <div className="mt-1 truncate text-xs text-slate-500">
                    {c.endereco} · {c.telefone}
                  </div>
                  {c.resumo?.temOrcamento && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
                      <span className="font-mono font-semibold text-[#14181F] tabular-nums">
                        Orçado: {formatBRL(c.resumo.valorCobrado)}
                      </span>
                      <span className="text-slate-500 tabular-nums">
                        {c.resumo.qtdDespesas} despesa{c.resumo.qtdDespesas !== 1 ? 's' : ''} ({formatBRL(c.resumo.totalGastoLancado)})
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <span
                    role="button"
                    tabIndex={0}
                    aria-label={`Excluir ${c.nome}`}
                    onClick={(e) => handleDeleteClient(c, e)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        handleDeleteClient(c, e as unknown as React.MouseEvent);
                      }
                    }}
                    className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-4 w-4" />
                  </span>
                  <ChevronRight className="h-5 w-5 text-slate-400" />
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* New Client Modal / Bottom Sheet */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 sm:max-w-md sm:rounded-2xl sm:p-6">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-lg font-bold text-[#14181F]">Novo cliente</h2>
              <button
                type="button"
                onClick={() => setShowNewModal(false)}
                aria-label="Fechar"
                className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateClient} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Nome do cliente *</label>
                <input
                  type="text"
                  required
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Ex.: Mariana Souza"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm outline-none focus:border-[#C2410C]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Telefone / WhatsApp *</label>
                <input
                  type="tel"
                  required
                  value={telefone}
                  onChange={(e) => setTelefone(e.target.value)}
                  placeholder="(11) 99999-1234"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm outline-none focus:border-[#C2410C]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Endereço da obra *</label>
                <input
                  type="text"
                  required
                  value={endereco}
                  onChange={(e) => setEndereco(e.target.value)}
                  placeholder="Rua das Palmeiras, 120 — Centro"
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm outline-none focus:border-[#C2410C]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Observações</label>
                <textarea
                  rows={2}
                  value={observacoes}
                  onChange={(e) => setObservacoes(e.target.value)}
                  placeholder="Horário permitido em condomínio, acessos, preferências…"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-[#C2410C]"
                />
              </div>

              <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="min-h-[44px] rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] rounded-xl bg-[#C2410C] px-5 text-sm font-semibold text-white hover:bg-[#9A3412] disabled:opacity-60"
                >
                  {saving ? 'Salvando…' : 'Salvar cliente'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete confirmation modal */}
      {clientToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="font-display text-lg font-bold text-[#14181F]">Excluir cliente?</h3>
            <p className="mt-2 text-sm text-slate-600">
              Tem certeza que deseja remover <strong>{clientToDelete.nome}</strong> e todos os orçamentos e despesas desta obra? Esta ação não pode ser desfeita.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setClientToDelete(null)}
                className="min-h-[42px] rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={confirmDeleteClient}
                className="min-h-[42px] rounded-xl bg-red-700 px-4 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-60"
              >
                {deleting ? 'Removendo…' : 'Sim, excluir'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
