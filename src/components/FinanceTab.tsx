import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Loader2,
  Plus,
  Receipt,
  Trash2,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { apiFetch, compressImageToDataUrl } from '../lib/api';
import { calcularComparativoReal } from '../lib/calculator';
import type {
  CategoriaDespesa,
  Cliente,
  ConfiguracoesProfissional,
  DespesaObra,
  Orcamento,
} from '../types/domain';
import {
  CATEGORIA_DESPESA_LABELS,
  formatBRL,
  formatDateBR,
  formatPct,
} from '../types/domain';

interface FinanceTabProps {
  cliente: Cliente;
  config: ConfiguracoesProfissional;
  orcamento: Orcamento | null;
  despesas: DespesaObra[];
  onDespesasChange: (list: DespesaObra[]) => void;
}

const CATEGORIAS: CategoriaDespesa[] = [
  'material',
  'funcionario',
  'encargo',
  'imposto',
  'deslocamento',
  'equipamento',
  'outro',
];

export const FinanceTab: React.FC<FinanceTabProps> = ({
  cliente,
  config,
  orcamento,
  despesas,
  onDespesasChange,
}) => {
  const [categoria, setCategoria] = useState<CategoriaDespesa>('material');
  const [descricao, setDescricao] = useState('');
  const [data, setData] = useState(() => new Date().toISOString().slice(0, 10));
  const [valor, setValor] = useState('');
  const [comprovanteUrl, setComprovanteUrl] = useState<string | null>(null);

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [previewImg, setPreviewImg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const valorCobrado = orcamento ? Number(orcamento.valorCobrado) || 0 : 0;
  const custoTotalOrcado = orcamento ? Number(orcamento.custoTotalOrcado) || 0 : 0;
  const pctEncargos = orcamento?.calculo?.encargosPct ?? config.percentualEncargos;
  const pctImposto =
    config.tipoImposto === 'mei_fixo'
      ? 0
      : orcamento?.calculo?.impostoPct ?? config.percentualImposto;

  const comp = useMemo(
    () =>
      calcularComparativoReal(
        despesas,
        valorCobrado,
        custoTotalOrcado,
        pctEncargos,
        pctImposto
      ),
    [despesas, valorCobrado, custoTotalOrcado, pctEncargos, pctImposto]
  );

  const handleUploadComprovante = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setFeedback(null);
    try {
      const dataUrl = await compressImageToDataUrl(file, 1280, 0.8);
      const res = await apiFetch<{ url: string }>('/api/uploads', {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      });
      setComprovanteUrl(res.url);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Erro ao anexar comprovante.' });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleAddDespesa = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericValor = Number(valor.replace(',', '.'));
    if (!descricao.trim() || !Number.isFinite(numericValor) || numericValor <= 0) {
      setFeedback({ type: 'err', text: 'Informe descrição e um valor maior que zero.' });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ despesa: DespesaObra }>(
        `/api/clientes/${encodeURIComponent(cliente.id)}/despesas`,
        {
          method: 'POST',
          body: JSON.stringify({
            categoria,
            descricao: descricao.trim(),
            data,
            valor: numericValor,
            comprovanteUrl,
          }),
        }
      );
      onDespesasChange([res.despesa, ...despesas]);
      setDescricao('');
      setValor('');
      setComprovanteUrl(null);
      setFeedback({ type: 'ok', text: 'Despesa lançada com sucesso.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Erro ao lançar despesa.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/clientes/${encodeURIComponent(cliente.id)}/despesas/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      onDespesasChange(despesas.filter((d) => d.id !== id));
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Erro ao excluir despesa.' });
    }
  };

  const desvioPositivo = comp.desvioPct > 0;

  return (
    <div className="space-y-6 pb-8">
      {!orcamento && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Salve um orçamento na aba <strong>"Orçamento e Projeto IA"</strong> para habilitar o comparativo automático de Orçado x Realizado e Lucro Líquido Real.
        </div>
      )}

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

      {/* Side-by-side KPI Comparison (Orçado x Realizado) */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#E2E5EA] bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Valor cobrado</div>
          <div className="mt-1 font-mono text-xl font-bold text-[#14181F] tabular-nums">
            {formatBRL(comp.valorCobrado)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Receita da obra</div>
        </div>

        <div className="rounded-2xl border border-[#E2E5EA] bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Lucro líquido real</div>
          <div
            className={`mt-1 font-mono text-xl font-bold tabular-nums ${
              comp.lucroLiquidoReal >= 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {formatBRL(comp.lucroLiquidoReal)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {orcamento ? `Previsto: ${formatBRL(orcamento.calculo.lucroPrevisto)}` : 'Aguardando orçamento'}
          </div>
        </div>

        <div className="rounded-2xl border border-[#E2E5EA] bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Custo total real</div>
          <div className="mt-1 font-mono text-xl font-bold text-[#14181F] tabular-nums">
            {formatBRL(comp.custoTotalReal)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Orçado: {formatBRL(comp.custoTotalOrcado)}
          </div>
        </div>

        <div
          className={`rounded-2xl border p-4 ${
            desvioPositivo
              ? 'border-red-200 bg-red-50 text-red-900'
              : 'border-emerald-200 bg-emerald-50 text-emerald-900'
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold">
            <span>Desvio (%)</span>
            {desvioPositivo ? (
              <TrendingUp className="h-4 w-4 text-red-700" />
            ) : (
              <TrendingDown className="h-4 w-4 text-emerald-700" />
            )}
          </div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums">
            {comp.desvioPct > 0 ? '+' : ''}
            {formatPct(comp.desvioPct, 1)}
          </div>
          <div className="mt-1 text-xs font-medium">
            {desvioPositivo ? 'Acima do orçado' : 'Dentro do orçamento'}
          </div>
        </div>
      </section>

      {/* Side-by-side table: Orçado x Realizado */}
      <section className="rounded-2xl border border-[#E2E5EA] bg-white p-4 sm:p-5">
        <h3 className="font-display text-sm font-bold text-[#14181F]">
          Comparativo detalhado (Orçado x Realizado)
        </h3>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[300px] text-left text-xs sm:text-sm">
            <thead className="border-b border-[#E2E5EA] text-xs font-semibold text-slate-500">
              <tr>
                <th className="py-2 pr-2">Componente</th>
                <th className="py-2 px-2 text-right">Orçado</th>
                <th className="py-2 pl-2 text-right">Realizado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E5EA]">
              <tr>
                <td className="py-2.5 pr-2 text-slate-700">
                  Custo Direto
                  <div className="text-[11px] text-slate-400">
                    Material + Func. + Desloc. + Equip. + Outro
                  </div>
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatBRL(orcamento?.calculo?.custoDiretoOrcado ?? 0)}
                </td>
                <td className="py-2.5 pl-2 text-right font-mono font-semibold text-[#14181F] tabular-nums whitespace-nowrap">
                  {formatBRL(comp.custoDiretoReal)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-2 text-slate-700">
                  Encargos s/ mão de obra
                  <div className="text-[11px] text-slate-400">
                    {comp.encargosOrigem === 'manual'
                      ? 'Lançamentos manuais de encargo'
                      : `Auto: mão de obra × ${formatPct(pctEncargos, 1)}`}
                  </div>
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatBRL(orcamento?.calculo?.encargosValor ?? 0)}
                </td>
                <td className="py-2.5 pl-2 text-right font-mono font-semibold text-[#14181F] tabular-nums whitespace-nowrap">
                  {formatBRL(comp.encargosAplicado)}
                </td>
              </tr>
              <tr>
                <td className="py-2.5 pr-2 text-slate-700">
                  Imposto da obra
                  <div className="text-[11px] text-slate-400">
                    {comp.impostoOrigem === 'manual'
                      ? 'Lançamentos manuais de imposto'
                      : `Auto: valor cobrado × ${formatPct(pctImposto, 1)}`}
                  </div>
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatBRL(orcamento?.calculo?.impostoValor ?? 0)}
                </td>
                <td className="py-2.5 pl-2 text-right font-mono font-semibold text-[#14181F] tabular-nums whitespace-nowrap">
                  {formatBRL(comp.impostoAplicado)}
                </td>
              </tr>
              <tr className="bg-[#F4F5F7] font-semibold">
                <td className="py-3 pl-2 pr-2 text-[#14181F]">Custo Total</td>
                <td className="py-3 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatBRL(comp.custoTotalOrcado)}
                </td>
                <td className="py-3 pl-2 pr-2 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatBRL(comp.custoTotalReal)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Quick expense entry form */}
        <form
          onSubmit={handleAddDespesa}
          className="space-y-4 rounded-2xl border border-[#E2E5EA] bg-white p-4 sm:p-5 lg:col-span-5"
        >
          <h3 className="font-display text-sm font-bold text-[#14181F]">
            Lançar despesa real
          </h3>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Categoria</label>
            <select
              value={categoria}
              onChange={(e) => setCategoria(e.target.value as CategoriaDespesa)}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm outline-none focus:border-[#C2410C]"
            >
              {CATEGORIAS.map((c) => (
                <option key={c} value={c}>
                  {CATEGORIA_DESPESA_LABELS[c]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Descrição</label>
            <input
              type="text"
              required
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Ex.: 2 latas de tinta Suvinil"
              className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm outline-none focus:border-[#C2410C]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Data</label>
              <input
                type="date"
                required
                value={data}
                onChange={(e) => setData(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm outline-none focus:border-[#C2410C]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Valor (R$)</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={valor}
                onChange={(e) => setValor(e.target.value)}
                placeholder="0,00"
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm tabular-nums outline-none focus:border-[#C2410C]"
              />
            </div>
          </div>

          <div>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleUploadComprovante}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-[#F4F5F7] px-3 text-xs font-semibold text-slate-700 hover:bg-slate-200/60"
            >
              {uploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Camera className="h-4 w-4 text-[#C2410C]" />
              )}
              <span>
                {comprovanteUrl ? 'Comprovante anexado (trocar)' : 'Anexar foto da nota / cupom (opcional)'}
              </span>
            </button>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#C2410C] px-4 text-sm font-semibold text-white transition hover:bg-[#9A3412] disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            <span>{saving ? 'Lançando…' : 'Registrar despesa'}</span>
          </button>
        </form>

        {/* Expense list */}
        <section className="rounded-2xl border border-[#E2E5EA] bg-white lg:col-span-7">
          <div className="border-b border-[#E2E5EA] px-4 py-3.5 sm:px-5">
            <h3 className="font-display text-sm font-bold text-[#14181F]">
              Lançamentos da obra ({despesas.length})
            </h3>
          </div>

          {despesas.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Nenhuma despesa registrada ainda. Lance compras de material, diárias ou notas fiscais ao lado.
            </div>
          ) : (
            <div className="divide-y divide-[#E2E5EA]">
              {despesas.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[#14181F]">{d.descricao}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                      <span>{CATEGORIA_DESPESA_LABELS[d.categoria]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDateBR(d.data)}</span>
                      {d.comprovanteUrl && (
                        <>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => setPreviewImg(d.comprovanteUrl)}
                            className="inline-flex items-center gap-1 font-medium text-[#C2410C] hover:underline"
                          >
                            <Receipt className="h-3 w-3" />
                            <span>Ver nota</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-mono text-sm font-semibold text-[#14181F] tabular-nums">
                      {formatBRL(d.valor)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDelete(d.id)}
                      aria-label={`Excluir ${d.descricao}`}
                      className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Receipt preview modal */}
      {previewImg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setPreviewImg(null)}
        >
          <div className="max-h-[90vh] max-w-lg overflow-hidden rounded-2xl bg-white p-2">
            <img
              src={previewImg}
              alt="Comprovante da despesa"
              referrerPolicy="no-referrer"
              className="max-h-[82vh] w-full rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
};
