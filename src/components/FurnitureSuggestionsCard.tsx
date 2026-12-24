import React, { useState } from 'react';
import { Armchair, Check, ExternalLink, Loader2, Pencil, RefreshCw } from 'lucide-react';
import type { ItemMobiliarioSugerido } from '../types/domain';
import { formatBRL } from '../types/domain';
import {
  buildFurnitureSearchUrl,
  formatFurnitureDimensionsCm,
} from '../lib/furniturePricing';

interface FurnitureSuggestionsCardProps {
  items: ItemMobiliarioSugerido[];
  loading: boolean;
  source?: 'ia_visao' | 'catalogo_curado' | null;
  aviso?: string | null;
  incluirNaProposta: boolean;
  onToggleIncluirNaProposta: (next: boolean) => void;
  onUpdateItemPrice: (id: string, nextPrice: number) => void;
  onRefresh: () => void;
}

export const FurnitureSuggestionsCard: React.FC<FurnitureSuggestionsCardProps> = ({
  items,
  loading,
  source,
  aviso,
  incluirNaProposta,
  onToggleIncluirNaProposta,
  onUpdateItemPrice,
  onRefresh,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftValue, setDraftValue] = useState('');

  const totalEstimado = items.reduce(
    (acc, it) => acc + (Number(it.precoEstimado) > 0 ? Number(it.precoEstimado) : 0),
    0
  );

  const startEdit = (it: ItemMobiliarioSugerido) => {
    setEditingId(it.id);
    setDraftValue(String(Math.round(Number(it.precoEstimado) || 0)));
  };

  const commitEdit = (id: string) => {
    const parsed = Number(draftValue.replace(/[^\d.,]/g, '').replace(',', '.'));
    if (Number.isFinite(parsed) && parsed >= 0) {
      onUpdateItemPrice(id, Math.round(parsed));
    }
    setEditingId(null);
  };

  return (
    <section className="rounded-2xl border border-[#E2E5EA] bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <Armchair className="mt-0.5 h-4 w-4 shrink-0 text-[#C2410C]" />
          <div>
            <h3 className="font-display text-sm font-bold text-[#14181F]">
              Mobiliário e Decoração Sugeridos (Visual da Prévia)
            </h3>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Preços médios do varejo brasileiro (clique no valor para editar).{' '}
              <strong>Valor separado</strong> do orçamento da construtora.
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={onRefresh}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-[#14181F] hover:bg-slate-50 disabled:opacity-60"
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C2410C]" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5 text-[#C2410C]" />
          )}
          <span>{loading ? 'Analisando foto…' : 'Atualizar lista'}</span>
        </button>
      </div>

      {!loading && source === 'ia_visao' && items.length > 0 && (
        <p className="mt-2 text-[11px] font-medium text-emerald-700">
          Itens e cores identificados na imagem gerada com tabela média do varejo brasileiro.
        </p>
      )}

      {loading && items.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-[#C2410C]" />
          <span>Analisando os móveis, luminárias e cores reais da prévia…</span>
        </div>
      ) : items.length === 0 ? (
        <div className="mt-3 rounded-xl border border-dashed border-slate-200 px-3 py-5 text-center text-xs text-slate-500">
          Clique em &ldquo;Atualizar lista&rdquo; para identificar os móveis e a decoração visíveis na imagem gerada.
        </div>
      ) : (
        <>
          <div className="mt-3 divide-y divide-[#E2E5EA]">
            {items.map((it) => {
              const isEditing = editingId === it.id;
              const searchUrl = buildFurnitureSearchUrl(it.item, it.cor);
              const dimsLabel =
                formatFurnitureDimensionsCm(it.larguraCm, it.alturaCm) || it.dimensoes;
              return (
                <div key={it.id} className="flex items-start justify-between gap-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[#14181F]">{it.item}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {it.categoria} · Estilo {it.estilo} · Cor {it.cor} · {dimsLabel}
                    </div>
                    <a
                      href={searchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 underline decoration-slate-300 underline-offset-2 hover:text-[#C2410C] hover:decoration-[#C2410C]"
                    >
                      <span>Pesquisar preço</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>

                  <div className="shrink-0">
                    {isEditing ? (
                      <div className="flex items-center gap-1">
                        <span className="text-[11px] text-slate-500">R$</span>
                        <input
                          type="number"
                          min={0}
                          step={10}
                          autoFocus
                          value={draftValue}
                          onChange={(e) => setDraftValue(e.target.value)}
                          onBlur={() => commitEdit(it.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitEdit(it.id);
                            } else if (e.key === 'Escape') {
                              setEditingId(null);
                            }
                          }}
                          className="w-24 rounded-lg border border-[#C2410C] bg-white px-2 py-1 text-right font-mono text-xs font-semibold text-[#14181F] outline-none tabular-nums"
                        />
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => commitEdit(it.id)}
                          aria-label="Salvar valor"
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-[#C2410C] text-white hover:bg-[#9A3412]"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => startEdit(it)}
                        title="Clique para editar o valor estimado"
                        className="group inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-xs font-medium text-slate-700 tabular-nums hover:bg-slate-100 hover:text-[#14181F]"
                      >
                        <span>~{formatBRL(Number(it.precoEstimado) || 0)}</span>
                        <Pencil className="h-3 w-3 text-slate-400 group-hover:text-[#C2410C]" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {totalEstimado > 0 && (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-[#F4F5F7] px-3 py-2.5 text-xs">
              <span className="font-medium text-slate-600">
                Estimativa à parte (não somada à obra)
              </span>
              <span className="font-mono font-bold text-[#14181F] tabular-nums">
                ~{formatBRL(totalEstimado)}
              </span>
            </div>
          )}

          <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={incluirNaProposta}
              onChange={(e) => onToggleIncluirNaProposta(e.target.checked)}
              className="h-4 w-4 accent-[#C2410C]"
            />
            <span>Incluir como página opcional na &ldquo;Proposta para o Cliente&rdquo; (WhatsApp e PDF)</span>
          </label>
        </>
      )}
    </section>
  );
};
