import React from 'react';
import { DoorOpen, Paintbrush, Plus, Trash2, Wrench } from 'lucide-react';
import type {
  AberturaItem,
  CorTintaItem,
  EntradasOrcamento,
  MaterialAbertura,
  TipoAbertura,
} from '../types/domain';
import { MATERIAIS_ABERTURA_OPTIONS, TIPOS_ABERTURA_OPTIONS } from '../types/domain';

interface PaintAndOpeningsSectionProps {
  entradas: EntradasOrcamento;
  areaParedesBruta: number;
  areaAberturas: number;
  areaParedesLiquida: number;
  onChange: (updater: (prev: EntradasOrcamento) => EntradasOrcamento) => void;
}

const DEFAULT_ABERTURA_SIZES: Record<TipoAbertura, { largura: number; altura: number }> = {
  'Porta interna': { largura: 0.8, altura: 2.1 },
  'Porta de entrada': { largura: 1.0, altura: 2.1 },
  'Janela de correr': { largura: 1.5, altura: 1.2 },
  Basculante: { largura: 0.6, altura: 0.6 },
  Vitraux: { largura: 0.8, altura: 0.5 },
};

export const PaintAndOpeningsSection: React.FC<PaintAndOpeningsSectionProps> = ({
  entradas,
  areaParedesBruta,
  areaAberturas,
  areaParedesLiquida,
  onChange,
}) => {
  const showPintura = entradas.incluirPintura || entradas.tipoServico === 'Pintura';
  const cores: CorTintaItem[] =
    Array.isArray(entradas.coresTinta) && entradas.coresTinta.length > 0
      ? entradas.coresTinta
      : [
          {
            id: 'cor_principal',
            rotulo: 'Cor Principal',
            corTonalidade: 'Branco Neve Acetinado',
            areaM2: null,
          },
        ];
  const aberturas: AberturaItem[] = Array.isArray(entradas.aberturas) ? entradas.aberturas : [];

  const handleAddCor = () => {
    const newId = `cor_${Date.now()}`;
    onChange((prev) => ({
      ...prev,
      coresTinta: [
        ...(prev.coresTinta && prev.coresTinta.length > 0 ? prev.coresTinta : cores),
        {
          id: newId,
          rotulo: 'Parede Destaque',
          corTonalidade: 'Cinza Urbano Fosco',
          areaM2: 12,
        },
      ],
    }));
  };

  const handleUpdateCor = (id: string, patch: Partial<CorTintaItem>) => {
    onChange((prev) => ({
      ...prev,
      coresTinta: (prev.coresTinta && prev.coresTinta.length > 0 ? prev.coresTinta : cores).map(
        (c) => (c.id === id ? { ...c, ...patch } : c)
      ),
    }));
  };

  const handleRemoveCor = (id: string) => {
    onChange((prev) => {
      const next = (prev.coresTinta || cores).filter((c) => c.id !== id);
      return {
        ...prev,
        coresTinta:
          next.length > 0
            ? next
            : [
                {
                  id: 'cor_principal',
                  rotulo: 'Cor Principal',
                  corTonalidade: 'Branco Neve Acetinado',
                  areaM2: null,
                },
              ],
      };
    });
  };

  const handleAddAbertura = () => {
    const newItem: AberturaItem = {
      id: `ab_${Date.now()}`,
      tipo: 'Porta interna',
      largura: 0.8,
      altura: 2.1,
      quantidade: 1,
      materialEstilo: 'Alumínio Preto',
      cor: 'Preto Fosco',
    };
    onChange((prev) => ({
      ...prev,
      aberturas: [...(prev.aberturas || []), newItem],
    }));
  };

  const handleUpdateAbertura = (id: string, patch: Partial<AberturaItem>) => {
    onChange((prev) => ({
      ...prev,
      aberturas: (prev.aberturas || []).map((a) => (a.id === id ? { ...a, ...patch } : a)),
    }));
  };

  const handleRemoveAbertura = (id: string) => {
    onChange((prev) => ({
      ...prev,
      aberturas: (prev.aberturas || []).filter((a) => a.id !== id),
    }));
  };

  return (
    <div className="space-y-4">
      {/* 1. Detalhamento de Tintas e Paredes de Destaque */}
      {showPintura && (
        <section className="rounded-2xl border border-[#E2E5EA] bg-white p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Paintbrush className="h-4 w-4 text-[#C2410C]" />
              <h3 className="font-display text-sm font-bold text-[#14181F]">
                Tintas e Paredes de Destaque
              </h3>
            </div>
            <button
              type="button"
              onClick={handleAddCor}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-[#14181F] hover:bg-slate-50"
            >
              <Plus className="h-3.5 w-3.5 text-[#C2410C]" />
              <span>Adicionar cor / destaque</span>
            </button>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Cada cor/tonalidade é calculada separadamente em latas (18 L) e galões (3,6 L), já com 10% de perda. Deixe a metragem em branco na Cor Principal para usar o restante automático do ambiente.
          </p>

          <div className="mt-3 space-y-3">
            {cores.map((cor) => (
              <div
                key={cor.id}
                className="rounded-xl border border-[#E2E5EA] bg-[#F8F9FB] p-3"
              >
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Aplicação
                    </label>
                    <input
                      type="text"
                      value={cor.rotulo}
                      onChange={(e) => handleUpdateCor(cor.id, { rotulo: e.target.value })}
                      placeholder="Cor Principal"
                      className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs outline-none focus:border-[#C2410C]"
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Cor / Tonalidade e acabamento
                    </label>
                    <input
                      type="text"
                      value={cor.corTonalidade}
                      onChange={(e) =>
                        handleUpdateCor(cor.id, { corTonalidade: e.target.value })
                      }
                      placeholder="Ex.: Cinza Urbano Fosco"
                      className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs outline-none focus:border-[#C2410C]"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:col-span-4">
                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-600">
                        Área (m²)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={cor.areaM2 ?? ''}
                        onChange={(e) =>
                          handleUpdateCor(cor.id, {
                            areaM2: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        placeholder="Restante"
                        className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2.5 font-mono text-xs tabular-nums outline-none focus:border-[#C2410C]"
                      />
                    </div>
                    <div className="flex items-end gap-1.5">
                      <div className="flex-1">
                        <label className="mb-1 block text-[11px] font-medium text-slate-600">
                          Demãos
                        </label>
                        <input
                          type="number"
                          min="1"
                          max="4"
                          value={cor.demaos ?? entradas.demaoTinta}
                          onChange={(e) =>
                            handleUpdateCor(cor.id, {
                              demaos: Math.max(1, Math.min(4, Number(e.target.value) || 2)),
                            })
                          }
                          className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs tabular-nums outline-none focus:border-[#C2410C]"
                        />
                      </div>
                      {cores.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveCor(cor.id)}
                          aria-label="Remover cor"
                          className="flex min-h-[40px] min-w-[36px] shrink-0 items-center justify-center rounded-lg border border-red-200 bg-white text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 2. Portas, Janelas e Aberturas */}
      <section className="rounded-2xl border border-[#E2E5EA] bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <DoorOpen className="h-4 w-4 text-[#C2410C]" />
            <h3 className="font-display text-sm font-bold text-[#14181F]">
              Portas, Janelas e Aberturas
            </h3>
          </div>
          <button
            type="button"
            onClick={handleAddAbertura}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-[#14181F] hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5 text-[#C2410C]" />
            <span>Adicionar abertura</span>
          </button>
        </div>

        <p className="mt-1 text-xs text-slate-500">
          As áreas das esquadrias cadastradas são descontadas automaticamente das paredes (pintura/reboco/alvenaria) e listadas com medida, material e cor.
        </p>

        {aberturas.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 rounded-xl bg-[#F4F5F7] px-3 py-2 text-xs text-slate-600">
            <span>
              Parede bruta:{' '}
              <strong className="font-mono text-[#14181F] tabular-nums">
                {areaParedesBruta.toFixed(1).replace('.', ',')} m²
              </strong>
            </span>
            <span>
              Aberturas:{' '}
              <strong className="font-mono text-[#C2410C] tabular-nums">
                −{areaAberturas.toFixed(2).replace('.', ',')} m²
              </strong>
            </span>
            <span>
              Parede líquida:{' '}
              <strong className="font-mono text-emerald-700 tabular-nums">
                {areaParedesLiquida.toFixed(1).replace('.', ',')} m²
              </strong>
            </span>
          </div>
        )}

        {aberturas.length === 0 ? (
          <div className="mt-3 rounded-xl border border-dashed border-slate-200 px-3 py-4 text-center text-xs text-slate-500">
            Nenhuma abertura específica cadastrada (usando desconto automático padrão).
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            {aberturas.map((ab) => (
              <div
                key={ab.id}
                className="rounded-xl border border-[#E2E5EA] bg-[#F8F9FB] p-3 space-y-2.5"
              >
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-12">
                  <div className="col-span-2 sm:col-span-4">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Tipo
                    </label>
                    <select
                      value={ab.tipo}
                      onChange={(e) => {
                        const nextTipo = e.target.value as TipoAbertura;
                        const def = DEFAULT_ABERTURA_SIZES[nextTipo];
                        handleUpdateAbertura(ab.id, {
                          tipo: nextTipo,
                          largura: def.largura,
                          altura: def.altura,
                        });
                      }}
                      className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs outline-none focus:border-[#C2410C]"
                    >
                      {TIPOS_ABERTURA_OPTIONS.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Larg. (m)
                    </label>
                    <input
                      type="number"
                      min="0.2"
                      step="0.05"
                      value={ab.largura}
                      onChange={(e) =>
                        handleUpdateAbertura(ab.id, {
                          largura: Math.max(0.2, Number(e.target.value) || 0.8),
                        })
                      }
                      className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs tabular-nums outline-none focus:border-[#C2410C]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Alt. (m)
                    </label>
                    <input
                      type="number"
                      min="0.2"
                      step="0.05"
                      value={ab.altura}
                      onChange={(e) =>
                        handleUpdateAbertura(ab.id, {
                          altura: Math.max(0.2, Number(e.target.value) || 2.1),
                        })
                      }
                      className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs tabular-nums outline-none focus:border-[#C2410C]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Qtd.
                    </label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={ab.quantidade}
                      onChange={(e) =>
                        handleUpdateAbertura(ab.id, {
                          quantidade: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                        })
                      }
                      className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-xs tabular-nums outline-none focus:border-[#C2410C]"
                    />
                  </div>
                  <div className="flex items-end justify-end sm:col-span-2">
                    <button
                      type="button"
                      onClick={() => handleRemoveAbertura(ab.id)}
                      className="inline-flex min-h-[40px] w-full items-center justify-center gap-1 rounded-lg border border-red-200 bg-white px-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Remover</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Material / Estilo
                    </label>
                    <select
                      value={ab.materialEstilo}
                      onChange={(e) =>
                        handleUpdateAbertura(ab.id, {
                          materialEstilo: e.target.value as MaterialAbertura,
                        })
                      }
                      className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2 text-xs outline-none focus:border-[#C2410C]"
                    >
                      {MATERIAIS_ABERTURA_OPTIONS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">
                      Cor da esquadria
                    </label>
                    <input
                      type="text"
                      value={ab.cor}
                      onChange={(e) => handleUpdateAbertura(ab.id, { cor: e.target.value })}
                      placeholder="Ex.: Preto Fosco, Branco, Mogno"
                      className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-xs outline-none focus:border-[#C2410C]"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Kit Automático de Insumos e Ferramentas */}
      {(showPintura || entradas.incluirPiso) && (
        <section className="rounded-2xl border border-[#E2E5EA] bg-white p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Wrench className="h-4 w-4 text-[#C2410C]" />
            <h3 className="font-display text-sm font-bold text-[#14181F]">
              Kit Automático de Insumos e Acessórios
            </h3>
          </div>
          <div className="mt-3 space-y-3">
            {entradas.incluirPiso && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Cor do rejunte (revestimento)
                </label>
                <input
                  type="text"
                  value={entradas.corRejunte ?? 'Bege Claro / Corda'}
                  onChange={(e) => onChange((p) => ({ ...p, corRejunte: e.target.value }))}
                  placeholder="Ex.: Bege Claro, Cinza Platina, Branco, Preto"
                  className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs outline-none focus:border-[#C2410C]"
                />
              </div>
            )}

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#E2E5EA] bg-[#F8F9FB] px-3 py-2.5 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={Boolean(entradas.excluirFerramentasEquipe)}
                onChange={(e) =>
                  onChange((p) => ({ ...p, excluirFerramentasEquipe: e.target.checked }))
                }
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#C2410C]"
              />
              <span>
                <strong className="text-[#14181F]">Excluir ferramentas que a equipe já possui</strong>{' '}
                (oculta rolo, suporte/garfo, pincel/trincha, bandeja e cunhas reutilizáveis, mantendo consumíveis como lixas, fita crepe, lona e espaçadores).
              </span>
            </label>
          </div>
        </section>
      )}
    </div>
  );
};
