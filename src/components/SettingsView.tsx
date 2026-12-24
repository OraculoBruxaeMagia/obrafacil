import React, { useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { ConfiguracoesProfissional, DiariaFuncao, MaterialPreco } from '../types/domain';
import { DEFAULT_DIARIAS, DEFAULT_MATERIAIS, formatBRL } from '../types/domain';
import { AISettingsSection } from './AISettingsSection';

interface SettingsViewProps {
  config: ConfiguracoesProfissional;
  onSaved: (updated: ConfiguracoesProfissional) => void;
}

const CATEGORIA_LABELS: Record<MaterialPreco['categoria'], string> = {
  pintura: 'Pintura e preparação',
  piso: 'Piso e argamassa',
  alvenaria: 'Alvenaria e estrutura',
  eletrica_hidraulica: 'Elétrica e hidráulica',
};

export const SettingsView: React.FC<SettingsViewProps> = ({ config, onSaved }) => {
  const [sectionTab, setSectionTab] = useState<'custos' | 'ia'>('custos');
  const [form, setForm] = useState<ConfiguracoesProfissional>(config);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const updateMaterialPrice = (id: string, preco: number) => {
    setForm((prev) => ({
      ...prev,
      precosMateriais: prev.precosMateriais.map((m) =>
        m.id === id ? { ...m, precoUnitario: Math.max(0, preco) } : m
      ),
    }));
  };

  const updateDiaria = (id: string, valor: number) => {
    setForm((prev) => ({
      ...prev,
      diariasFuncoes: prev.diariasFuncoes.map((d) =>
        d.id === id ? { ...d, valorDiaria: Math.max(0, valor) } : d
      ),
    }));
  };

  const handleRestoreDefaults = () => {
    setForm((prev) => ({
      ...prev,
      precosMateriais: DEFAULT_MATERIAIS,
      diariasFuncoes: DEFAULT_DIARIAS,
    }));
    setFeedback({ type: 'ok', text: 'Preços de referência restaurados. Clique em Salvar para confirmar.' });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ config: ConfiguracoesProfissional }>('/api/config', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      onSaved(res.config);
      setForm(res.config);
      setFeedback({ type: 'ok', text: 'Configurações padrão salvas com sucesso.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao salvar configurações.',
      });
    } finally {
      setSaving(false);
    }
  };

  const categorias: MaterialPreco['categoria'][] = [
    'pintura',
    'alvenaria',
    'piso',
    'eletrica_hidraulica',
  ];

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#14181F]">
            Configurações da Construtora
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Defina encargos, impostos, preços de referência e sua própria chave de IA.
          </p>
        </div>
        {sectionTab === 'custos' && (
          <button
            type="submit"
            form="config-custos-form"
            disabled={saving}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#C2410C] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#9A3412] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'Salvando…' : 'Salvar configurações'}</span>
          </button>
        )}
      </div>

      {/* Sub-tab switcher */}
      <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-200/70 p-1 sm:inline-grid sm:w-auto sm:min-w-[340px]">
        <button
          type="button"
          onClick={() => setSectionTab('custos')}
          className={`min-h-[42px] rounded-lg px-4 py-2 text-xs font-semibold transition sm:text-sm whitespace-nowrap ${
            sectionTab === 'custos'
              ? 'bg-white text-[#14181F] shadow-sm'
              : 'text-slate-600 hover:text-[#14181F]'
          }`}
        >
          Custos e Referências
        </button>
        <button
          type="button"
          onClick={() => setSectionTab('ia')}
          className={`min-h-[42px] rounded-lg px-4 py-2 text-xs font-semibold transition sm:text-sm whitespace-nowrap ${
            sectionTab === 'ia'
              ? 'bg-white text-[#14181F] shadow-sm'
              : 'text-slate-600 hover:text-[#14181F]'
          }`}
        >
          Configuração de IA
        </button>
      </div>

      {sectionTab === 'ia' ? (
        <AISettingsSection />
      ) : (
        <form id="config-custos-form" onSubmit={handleSave} className="space-y-6">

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

      {/* Encargos, Impostos e Margem */}
      <section className="rounded-2xl border border-[#E2E5EA] bg-white p-5 sm:p-6">
        <h2 className="font-display text-base font-bold text-[#14181F]">
          Encargos, impostos e margem
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Encargos sobre mão de obra (%)
            </label>
            <input
              type="number"
              step="0.5"
              min="0"
              max="200"
              value={form.percentualEncargos}
              onChange={(e) =>
                setForm((p) => ({ ...p, percentualEncargos: Number(e.target.value) || 0 }))
              }
              className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm tabular-nums outline-none focus:border-[#C2410C]"
            />
            <p className="mt-1 text-xs text-slate-500">
              INSS, FGTS, provisões (use 0% para diarista).
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Regime de imposto
            </label>
            <select
              value={form.tipoImposto}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  tipoImposto: e.target.value === 'mei_fixo' ? 'mei_fixo' : 'simples',
                }))
              }
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm outline-none focus:border-[#C2410C]"
            >
              <option value="simples">Percentual (Simples / NF)</option>
              <option value="mei_fixo">Valor fixo mensal MEI</option>
            </select>
          </div>

          {form.tipoImposto === 'simples' ? (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Imposto sobre nota fiscal (%)
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="50"
                value={form.percentualImposto}
                onChange={(e) =>
                  setForm((p) => ({ ...p, percentualImposto: Number(e.target.value) || 0 }))
                }
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm tabular-nums outline-none focus:border-[#C2410C]"
              />
              <p className="mt-1 text-xs text-slate-500">Ex.: 6% (Anexo III Simples).</p>
            </div>
          ) : (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Valor fixo mensal MEI (R$)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.valorMeiMensal}
                onChange={(e) =>
                  setForm((p) => ({ ...p, valorMeiMensal: Number(e.target.value) || 0 }))
                }
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm tabular-nums outline-none focus:border-[#C2410C]"
              />
              <p className="mt-1 text-xs text-slate-500">DAS fixo aplicado por obra.</p>
            </div>
          )}

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Margem de lucro padrão (%)
            </label>
            <input
              type="number"
              step="0.5"
              min="0"
              max="75"
              value={form.margemLucroPadrao}
              onChange={(e) =>
                setForm((p) => ({ ...p, margemLucroPadrao: Number(e.target.value) || 0 }))
              }
              className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 font-mono text-sm tabular-nums outline-none focus:border-[#C2410C]"
            />
            <p className="mt-1 text-xs text-slate-500">Sobre o valor final cobrado.</p>
          </div>
        </div>
      </section>

      {/* Diárias por função */}
      <section className="rounded-2xl border border-[#E2E5EA] bg-white p-5 sm:p-6">
        <h2 className="font-display text-base font-bold text-[#14181F]">
          Valor da diária por função
        </h2>
        <p className="mt-1 text-xs text-slate-500">
          Base de cálculo para 8 horas trabalhadas (sem contar encargos).
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {form.diariasFuncoes.map((d: DiariaFuncao) => (
            <div key={d.id} className="rounded-xl bg-[#F4F5F7] p-3.5">
              <label className="mb-1.5 block text-xs font-semibold text-[#14181F]">
                {d.funcao}
              </label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-500">
                  R$
                </span>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={d.valorDiaria}
                  onChange={(e) => updateDiaria(d.id, Number(e.target.value) || 0)}
                  className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 font-mono text-sm tabular-nums outline-none focus:border-[#C2410C]"
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Tabela de preços de materiais */}
      <section className="rounded-2xl border border-[#E2E5EA] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-bold text-[#14181F]">
              Preços de referência dos materiais
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Valores por embalagem fechada comprável na sua região.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRestoreDefaults}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Restaurar valores médios</span>
          </button>
        </div>

        <div className="mt-5 space-y-6">
          {categorias.map((cat) => {
            const itens = form.precosMateriais.filter((m) => m.categoria === cat);
            if (itens.length === 0) return null;
            return (
              <div key={cat}>
                <h3 className="mb-2 text-xs font-semibold text-slate-500">
                  {CATEGORIA_LABELS[cat]}
                </h3>
                <div className="divide-y divide-[#E2E5EA] overflow-hidden rounded-xl border border-[#E2E5EA]">
                  {itens.map((m) => (
                    <div
                      key={m.id}
                      className="flex flex-col gap-2 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#14181F]">{m.nome}</div>
                        <div className="text-xs text-slate-500">
                          {m.unidadeEmbalagem} · Perda técnica padrão {m.perdaPadraoPct}%
                        </div>
                      </div>
                      <div className="flex items-center gap-3 sm:shrink-0">
                        <div className="relative w-36">
                          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-slate-500">
                            R$
                          </span>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            aria-label={`Preço ${m.nome} ${m.unidadeEmbalagem}`}
                            value={m.precoUnitario}
                            onChange={(e) =>
                              updateMaterialPrice(m.id, Number(e.target.value) || 0)
                            }
                            className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 font-mono text-sm tabular-nums outline-none focus:border-[#C2410C]"
                          />
                        </div>
                        <span className="hidden w-24 text-right font-mono text-xs text-slate-400 tabular-nums md:inline">
                          {formatBRL(m.precoUnitario)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
        </form>
      )}
    </div>
  );
};
