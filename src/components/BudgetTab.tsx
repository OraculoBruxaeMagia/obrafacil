import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Download,
  FileText,
  ImagePlus,
  Loader2,
  Package,
  Save,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiFetch, compressImageToDataUrl } from '../lib/api';
import { calcularOrcamento, getDefaultEntradas } from '../lib/calculator';
import {
  extractSpecialMaterialsFromObservations,
  mergeSpecialMaterials,
} from '../lib/specialMaterials';
import type {
  AmbienteLocalObra,
  AnaliseProjetoIA,
  Cliente,
  ConfiguracoesProfissional,
  EntradasOrcamento,
  ItemMaterialEspecialObservacao,
  ItemMobiliarioSugerido,
  Orcamento,
  PadraoAcabamento,
  Perfil,
  TipoServico,
} from '../types/domain';
import { AMBIENTE_LOCAL_OPTIONS, formatBRL, formatPct } from '../types/domain';
import { BeforeAfterSlider } from './BeforeAfterSlider';
import { FurnitureSuggestionsCard } from './FurnitureSuggestionsCard';
import { OutputModal } from './OutputModals';
import { PaintAndOpeningsSection } from './PaintAndOpeningsSection';
import { ResilientPreviewImage } from './ResilientPreviewImage';

interface BudgetTabProps {
  cliente: Cliente;
  perfil: Perfil;
  config: ConfiguracoesProfissional;
  orcamentoInicial: Orcamento | null;
  onOrcamentoSaved: (orc: Orcamento) => void;
}

const SERVICOS: TipoServico[] = ['Pintura', 'Reforma', 'Construção', 'Pequenos Reparos'];
const ACABAMENTOS: PadraoAcabamento[] = ['Econômico', 'Médio', 'Alto'];

export const BudgetTab: React.FC<BudgetTabProps> = ({
  cliente,
  perfil,
  config,
  orcamentoInicial,
  onOrcamentoSaved,
}) => {
  const [orcamentoId, setOrcamentoId] = useState<string | null>(orcamentoInicial?.id ?? null);
  const [entradas, setEntradas] = useState<EntradasOrcamento>(() =>
    orcamentoInicial?.entradas
      ? { ...getDefaultEntradas(orcamentoInicial.entradas.tipoServico), ...orcamentoInicial.entradas }
      : { ...getDefaultEntradas('Pintura'), margemLucroPct: config.margemLucroPadrao || 25 }
  );
  const [analiseIA, setAnaliseIA] = useState<AnaliseProjetoIA | null>(
    orcamentoInicial?.analiseIA ?? null
  );
  const [fotoOriginalUrl, setFotoOriginalUrl] = useState<string | null>(
    orcamentoInicial?.fotoOriginalUrl ?? null
  );
  const [fotoAntesBase64, setFotoAntesBase64] = useState<string | null>(null);
  const [fotoDepoisUrl, setFotoDepoisUrl] = useState<string | null>(
    orcamentoInicial?.fotoDepoisUrl ?? null
  );
  const [fotoDepoisFallbackUrl, setFotoDepoisFallbackUrl] = useState<string | null>(null);
  const [activeDownloadUrl, setActiveDownloadUrl] = useState<string | null>(null);
  const [previewAviso, setPreviewAviso] = useState<string | null>(null);

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [analyzingIA, setAnalyzingIA] = useState(false);
  const [generatingPreview, setGeneratingPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [outputMode, setOutputMode] = useState<'proposta' | 'deposito' | null>(null);
  const [incluirImagemNaProposta, setIncluirImagemNaProposta] = useState(true);
  const [mobiliarioSugerido, setMobiliarioSugerido] = useState<ItemMobiliarioSugerido[]>(
    orcamentoInicial?.analiseIA?.mobiliarioSugerido ?? []
  );
  const [loadingFurniture, setLoadingFurniture] = useState(false);
  const [extractingMaterials, setExtractingMaterials] = useState(false);
  const [furnitureSource, setFurnitureSource] = useState<'ia_visao' | 'catalogo_curado' | null>(null);
  const [furnitureAviso, setFurnitureAviso] = useState<string | null>(null);
  const [incluirMoveisNaProposta, setIncluirMoveisNaProposta] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const calculo = useMemo(() => calcularOrcamento(entradas, config), [entradas, config]);

  const handleSelectServico = (tipo: TipoServico) => {
    setEntradas((prev) => ({
      ...prev,
      tipoServico: tipo,
      titulo: tipo === 'Pequenos Reparos' ? 'Reparo Rápido' : `${tipo} — ${cliente.nome.split(' ')[0]}`,
      incluirPintura: tipo === 'Pintura' || tipo === 'Reforma' || tipo === 'Construção',
      incluirPiso: tipo === 'Reforma' || tipo === 'Construção',
      incluirAlvenaria: tipo === 'Construção',
      incluirEletricaHidraulica: tipo === 'Reforma' || tipo === 'Construção' || tipo === 'Pequenos Reparos',
      aluguelEquipamento: tipo === 'Construção' ? 320 : tipo === 'Reforma' ? 180 : 0,
      cacambaEntulho: tipo === 'Construção' ? 450 : tipo === 'Reforma' ? 380 : 0,
      deslocamentoCombustivel: tipo === 'Pequenos Reparos' ? 45 : 120,
      alimentacao: tipo === 'Pequenos Reparos' ? 35 : 90,
      diasVisitasExtras: tipo === 'Pequenos Reparos' ? 0 : 1,
    }));
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setFeedback(null);
    setPreviewAviso(null);
    try {
      const dataUrl = await compressImageToDataUrl(file, 1280, 0.82);
      setFotoAntesBase64(dataUrl);
      const res = await apiFetch<{ url: string }>('/api/uploads', {
        method: 'POST',
        body: JSON.stringify({ dataUrl }),
      });
      setFotoOriginalUrl(res.url);
      setFotoDepoisUrl(null);
      setFeedback({ type: 'ok', text: 'Foto do ambiente enviada. Clique em "Analisar escopo com IA" ou "Gerar Antes e Depois" para criar a prévia.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Falha ao enviar foto.',
      });
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const hasSourcePhoto = Boolean(fotoAntesBase64 || fotoOriginalUrl);

  const requestVisualPreview = async (promptOverride?: string): Promise<boolean> => {
    const isEditMode = Boolean(fotoAntesBase64 || fotoOriginalUrl);
    setGeneratingPreview(true);
    setPreviewAviso(null);

    try {
      const res = await apiFetch<{
        foto_depois_url?: string;
        fotoDepoisUrl?: string;
        fallback_url?: string;
        error?: string;
        aviso?: string;
      }>('/api/ai/before-after', {
        method: 'POST',
        body: JSON.stringify({
          modo: isEditMode ? 'editar' : 'criar',
          foto_antes: isEditMode ? fotoAntesBase64 || '' : '',
          fotoDataUrl: isEditMode ? fotoAntesBase64 || '' : '',
          fotoUrl: isEditMode ? fotoOriginalUrl || '' : '',
          tipoServico: entradas.tipoServico,
          padraoAcabamento: entradas.padraoAcabamento,
          largura: entradas.largura,
          comprimento: entradas.comprimento,
          peDireito: entradas.peDireito,
          paginacaoPiso: entradas.paginacaoPiso,
          observacoes: entradas.observacoes,
          estiloVisualIA: entradas.estiloVisualIA,
          ambienteLocal: entradas.ambienteLocal || 'sala',
          promptCustom: promptOverride ?? '',
        }),
      });
      const nextPrimary = res.foto_depois_url || res.fotoDepoisUrl || '';
      if (nextPrimary) {
        setFotoDepoisUrl(nextPrimary);
        setFotoDepoisFallbackUrl(res.fallback_url || null);
        setActiveDownloadUrl(nextPrimary);
        if (res.aviso || res.error) setPreviewAviso(res.aviso || res.error || null);
        setMobiliarioSugerido([]);
        setFurnitureSource(null);
        setFurnitureAviso(null);
        void fetchFurnitureSuggestions(nextPrimary);
      } else {
        setPreviewAviso(
          res.error ||
            res.aviso ||
            'Não foi possível gerar a prévia visual. Confira suas credenciais em Configurações > Configuração de IA.'
        );
      }
      return Boolean(nextPrimary);
    } catch (err) {
      setPreviewAviso(
        err instanceof Error
          ? err.message
          : 'Não foi possível gerar a prévia visual. Confira suas credenciais em Configurações > Configuração de IA.'
      );
      return false;
    } finally {
      setGeneratingPreview(false);
    }
  };

  const fetchFurnitureSuggestions = async (previewUrlOverride?: string) => {
    const targetPreviewUrl = previewUrlOverride ?? fotoDepoisUrl ?? '';
    const cacheBuster = Date.now();
    setLoadingFurniture(true);
    setFurnitureAviso(null);
    if (targetPreviewUrl) {
      setMobiliarioSugerido([]);
      setFurnitureSource(null);
    }
    try {
      const res = await apiFetch<{
        itens: ItemMobiliarioSugerido[];
        source?: 'ia_visao' | 'catalogo_curado';
        aviso?: string;
      }>(`/api/ai/suggest-furniture?_ts=${cacheBuster}`, {
        method: 'POST',
        cache: 'no-store',
        body: JSON.stringify({
          _ts: cacheBuster,
          foto_depois_url: targetPreviewUrl,
          ambienteLocal: entradas.ambienteLocal || 'sala',
          largura: entradas.largura,
          comprimento: entradas.comprimento,
          padraoAcabamento: entradas.padraoAcabamento,
          observacoes: entradas.observacoes,
        }),
      });
      if (Array.isArray(res.itens)) {
        setMobiliarioSugerido(res.itens);
        setFurnitureSource(res.source ?? null);
        setFurnitureAviso(res.aviso ?? null);
        setAnaliseIA((prev) =>
          prev
            ? { ...prev, mobiliarioSugerido: res.itens }
            : {
                diagnosticoAmbiente: '',
                escopoSugerido: [],
                riscosObservados: [],
                materiaisAdicionaisSugeridos: [],
                estimativaHoras: calculo.horasTrabalhadas,
                diasSecagemSugeridos: calculo.diasSecagem,
                custosInvisiveisSugeridos: {
                  deslocamentoCombustivel: entradas.deslocamentoCombustivel,
                  alimentacao: entradas.alimentacao,
                  aluguelEquipamento: entradas.aluguelEquipamento,
                  cacambaEntulho: entradas.cacambaEntulho,
                },
                promptEdicaoAntesDepois: '',
                mobiliarioSugerido: res.itens,
              }
        );
      }
    } catch {
      setFurnitureAviso('Não foi possível analisar os móveis da imagem neste momento.');
    } finally {
      setLoadingFurniture(false);
    }
  };

  const handleUpdateFurniturePrice = (id: string, nextPrice: number) => {
    setMobiliarioSugerido((prev) => {
      const updated = prev.map((it) =>
        it.id === id ? { ...it, precoEstimado: nextPrice } : it
      );
      setAnaliseIA((prevIa) =>
        prevIa ? { ...prevIa, mobiliarioSugerido: updated } : prevIa
      );
      return updated;
    });
  };

  const handleExtractMaterialsFromObs = async (silent = false) => {
    const obsClean = (entradas.observacoes || '').trim();
    if (!obsClean) return;

    // 1. Instant deterministic extraction so key items (tijolo de vidro, bancada de vidro, etc.) appear immediately
    const localItems = extractSpecialMaterialsFromObservations({
      observacoes: obsClean,
      largura: entradas.largura,
      comprimento: entradas.comprimento,
      padraoAcabamento: entradas.padraoAcabamento,
    });
    if (localItems.length > 0) {
      setEntradas((prev) => ({
        ...prev,
        materiaisEspeciaisObservacoes: mergeSpecialMaterials(
          prev.materiaisEspeciaisObservacoes || [],
          localItems
        ),
      }));
    }

    // 2. Enrich via backend Llama 3.1 / configured LLM
    setExtractingMaterials(true);
    try {
      const res = await apiFetch<{ materiais?: ItemMaterialEspecialObservacao[] }>(
        '/api/ai/extract-materials',
        {
          method: 'POST',
          cache: 'no-store',
          body: JSON.stringify({
            observacoes: obsClean,
            ambienteLocal: entradas.ambienteLocal || 'sala',
            tipoServico: entradas.tipoServico,
            padraoAcabamento: entradas.padraoAcabamento,
            largura: entradas.largura,
            comprimento: entradas.comprimento,
          }),
        }
      );
      const serverItems = Array.isArray(res.materiais) ? res.materiais : [];
      if (serverItems.length > 0) {
        setEntradas((prev) => ({
          ...prev,
          materiaisEspeciaisObservacoes: mergeSpecialMaterials(
            prev.materiaisEspeciaisObservacoes || [],
            serverItems
          ),
        }));
      }
      if (!silent) {
        const totalDetected = mergeSpecialMaterials(localItems, serverItems).length;
        setFeedback({
          type: 'ok',
          text:
            totalDetected > 0
              ? `${totalDetected} item(ns) especial(is) identificado(s) nas observações e incluído(s) na lista de materiais.`
              : 'Nenhum material especial extra encontrado nas observações.',
        });
      }
    } catch {
      if (!silent && localItems.length > 0) {
        setFeedback({
          type: 'ok',
          text: `${localItems.length} item(ns) especial(is) identificado(s) pelas observações e incluído(s) na lista.`,
        });
      }
    } finally {
      setExtractingMaterials(false);
    }
  };

  const handleUpdateSpecialMaterial = (
    id: string,
    patch: Partial<Pick<ItemMaterialEspecialObservacao, 'quantidade' | 'precoUnitario'>>
  ) => {
    setEntradas((prev) => ({
      ...prev,
      materiaisEspeciaisObservacoes: (prev.materiaisEspeciaisObservacoes || []).map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    }));
  };

  const handleRemoveSpecialMaterial = (id: string) => {
    setEntradas((prev) => ({
      ...prev,
      materiaisEspeciaisObservacoes: (prev.materiaisEspeciaisObservacoes || []).filter(
        (item) => item.id !== id
      ),
    }));
  };

  const handleAnalyzeIA = async () => {
    setAnalyzingIA(true);
    setFeedback(null);
    setPreviewAviso(null);
    if (entradas.observacoes.trim()) {
      void handleExtractMaterialsFromObs(true);
    }
    try {
      const res = await apiFetch<{ analise: AnaliseProjetoIA }>('/api/ai/analyze-project', {
        method: 'POST',
        body: JSON.stringify({
          tipoServico: entradas.tipoServico,
          padraoAcabamento: entradas.padraoAcabamento,
          largura: entradas.largura,
          comprimento: entradas.comprimento,
          peDireito: entradas.peDireito,
          paginacaoPiso: entradas.paginacaoPiso,
          observacoes: entradas.observacoes,
          ambienteLocal: entradas.ambienteLocal || 'sala',
          fotoDataUrl: fotoAntesBase64 || '',
          fotoUrl: fotoOriginalUrl || '',
        }),
      });
      setAnaliseIA(res.analise);
      if (res.analise.custosInvisiveisSugeridos) {
        const ci = res.analise.custosInvisiveisSugeridos;
        setEntradas((prev) => ({
          ...prev,
          deslocamentoCombustivel: ci.deslocamentoCombustivel ?? prev.deslocamentoCombustivel,
          alimentacao: ci.alimentacao ?? prev.alimentacao,
          aluguelEquipamento: ci.aluguelEquipamento ?? prev.aluguelEquipamento,
          cacambaEntulho: ci.cacambaEntulho ?? prev.cacambaEntulho,
          diasSecagemExtras:
            typeof res.analise.diasSecagemSugeridos === 'number'
              ? res.analise.diasSecagemSugeridos
              : prev.diasSecagemExtras,
        }));
      }

      if (fotoAntesBase64 || fotoOriginalUrl) {
        const okPreview = await requestVisualPreview(res.analise.promptEdicaoAntesDepois);
        if (okPreview) {
          setFeedback({
            type: 'ok',
            text: 'Análise técnica e prévia Antes e Depois geradas! Veja o comparador acima da lista de materiais.',
          });
        } else {
          setFeedback({
            type: 'ok',
            text: 'Análise técnica concluída, mas houve um erro ao gerar a prévia visual (veja o aviso acima da lista de materiais). O orçamento continua disponível para salvar.',
          });
        }
      } else {
        setFeedback({ type: 'ok', text: 'Análise técnica da IA concluída e custos invisíveis atualizados.' });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao analisar projeto com IA. Você ainda pode salvar o orçamento matemático normalmente.',
      });
    } finally {
      setAnalyzingIA(false);
    }
  };

  const handleGeneratePreview = async () => {
    setFeedback(null);
    if (entradas.observacoes.trim()) {
      void handleExtractMaterialsFromObs(true);
    }
    const ok = await requestVisualPreview();
    if (ok) {
      setFeedback({
        type: 'ok',
        text: hasSourcePhoto
          ? 'Prévia Antes e Depois gerada com sucesso! Confira o comparador acima da lista de materiais.'
          : 'Projeto visual gerado do zero com sucesso! Ele também aparecerá na proposta do cliente.',
      });
    }
  };

  const handleSaveOrcamento = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ orcamento: Orcamento }>(
        `/api/clientes/${encodeURIComponent(cliente.id)}/orcamentos`,
        {
          method: 'POST',
          body: JSON.stringify({
            id: orcamentoId,
            entradas,
            calculo,
            analiseIA:
              analiseIA || mobiliarioSugerido.length > 0
                ? { ...(analiseIA as AnaliseProjetoIA), mobiliarioSugerido }
                : null,
            fotoOriginalUrl: fotoOriginalUrl || fotoAntesBase64,
            fotoDepoisUrl,
            foto_depois_url: fotoDepoisUrl,
          }),
        }
      );
      setOrcamentoId(res.orcamento.id);
      onOrcamentoSaved(res.orcamento);
      setFeedback({
        type: 'ok',
        text: 'Orçamento salvo! A aba "Custos Reais vs. Orçado" já usa este valor como referência.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Falha ao salvar orçamento.',
      });
    } finally {
      setSaving(false);
    }
  };

  const isQuickMode = entradas.tipoServico === 'Pequenos Reparos';

  return (
    <div className="space-y-6 pb-8">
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

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left column: Inputs */}
        <div className="space-y-5 lg:col-span-7">
          {/* Tipo de serviço e acabamento */}
          <section className="rounded-2xl border border-[#E2E5EA] bg-white p-4 sm:p-5">
            <h3 className="font-display text-sm font-bold text-[#14181F]">Tipo de serviço</h3>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {SERVICOS.map((tipo) => (
                <button
                  key={tipo}
                  type="button"
                  onClick={() => handleSelectServico(tipo)}
                  className={`min-h-[44px] rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                    entradas.tipoServico === tipo
                      ? 'border-[#14181F] bg-[#14181F] text-white'
                      : 'border-slate-200 bg-[#F4F5F7] text-slate-700 hover:bg-slate-200/70'
                  }`}
                >
                  {tipo}
                </button>
              ))}
            </div>
            {isQuickMode && (
              <p className="mt-2.5 text-xs text-slate-600">
                Modo rápido ativo: foto e prévia visual de IA são opcionais. Preencha as medidas e gere a proposta na hora.
              </p>
            )}

            <div className="mt-5">
              <span className="block text-xs font-semibold text-slate-700">Padrão de acabamento</span>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {ACABAMENTOS.map((acab) => (
                  <button
                    key={acab}
                    type="button"
                    onClick={() => setEntradas((p) => ({ ...p, padraoAcabamento: acab }))}
                    className={`min-h-[42px] rounded-xl border px-2 text-xs font-semibold transition ${
                      entradas.padraoAcabamento === acab
                        ? 'border-[#C2410C] bg-orange-50 text-[#9A3412]'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {acab}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5">
              <span className="block text-xs font-semibold text-slate-700">Etapas incluídas no cálculo</span>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {[
                  { key: 'incluirPintura' as const, label: 'Pintura / massa (10% perda)' },
                  { key: 'incluirPiso' as const, label: 'Piso / argamassa' },
                  { key: 'incluirAlvenaria' as const, label: 'Alvenaria / cimento (12%)' },
                  { key: 'incluirEletricaHidraulica' as const, label: 'Fios e canos (10% perda)' },
                ].map((opt) => (
                  <label
                    key={opt.key}
                    className="flex min-h-[42px] cursor-pointer items-center gap-2 rounded-xl border border-[#E2E5EA] px-3 py-2 text-xs font-medium text-[#14181F]"
                  >
                    <input
                      type="checkbox"
                      checked={entradas[opt.key]}
                      onChange={(e) =>
                        setEntradas((p) => ({ ...p, [opt.key]: e.target.checked }))
                      }
                      className="h-4 w-4 accent-[#C2410C]"
                    />
                    <span className="leading-tight">{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </section>

          {/* Medidas e paginação */}
          <section className="rounded-2xl border border-[#E2E5EA] bg-white p-4 sm:p-5">
            <h3 className="font-display text-sm font-bold text-[#14181F]">Medidas do ambiente</h3>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Largura (m)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0.5"
                  value={entradas.largura}
                  onChange={(e) => setEntradas((p) => ({ ...p, largura: Number(e.target.value) || 0 }))}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm tabular-nums outline-none focus:border-[#C2410C]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Comprimento (m)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0.5"
                  value={entradas.comprimento}
                  onChange={(e) => setEntradas((p) => ({ ...p, comprimento: Number(e.target.value) || 0 }))}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm tabular-nums outline-none focus:border-[#C2410C]"
                />
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label className="mb-1 block text-xs font-medium text-slate-600">Pé-direito (m)</label>
                <input
                  type="number"
                  step="0.05"
                  min="1.8"
                  value={entradas.peDireito}
                  onChange={(e) => setEntradas((p) => ({ ...p, peDireito: Number(e.target.value) || 0 }))}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm tabular-nums outline-none focus:border-[#C2410C]"
                />
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <span className="mb-1.5 block text-xs font-medium text-slate-600">Paginação do piso</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEntradas((p) => ({ ...p, paginacaoPiso: 'reta' }))}
                    className={`min-h-[42px] rounded-xl border text-xs font-semibold ${
                      entradas.paginacaoPiso === 'reta'
                        ? 'border-[#14181F] bg-[#14181F] text-white'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    Reta (10%)
                  </button>
                  <button
                    type="button"
                    onClick={() => setEntradas((p) => ({ ...p, paginacaoPiso: 'diagonal' }))}
                    className={`min-h-[42px] rounded-xl border text-xs font-semibold ${
                      entradas.paginacaoPiso === 'diagonal'
                        ? 'border-[#14181F] bg-[#14181F] text-white'
                        : 'border-slate-200 bg-white text-slate-700'
                    }`}
                  >
                    Diagonal ({entradas.perdaDiagonalPct}%)
                  </button>
                </div>
              </div>

              {entradas.paginacaoPiso === 'diagonal' && (
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-600">
                    Perda diagonal (15% a 20%)
                  </label>
                  <input
                    type="range"
                    min={15}
                    max={20}
                    step={1}
                    value={entradas.perdaDiagonalPct}
                    onChange={(e) =>
                      setEntradas((p) => ({ ...p, perdaDiagonalPct: Number(e.target.value) }))
                    }
                    className="mt-2 w-full accent-[#C2410C]"
                  />
                  <div className="flex justify-between font-mono text-[11px] text-slate-500">
                    <span>15%</span>
                    <span className="font-semibold text-[#C2410C]">{entradas.perdaDiagonalPct}%</span>
                    <span>20%</span>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-[#E2E5EA] pt-3 text-xs text-slate-600">
              <span>
                Área piso: <strong className="font-mono text-[#14181F] tabular-nums">{calculo.areaPiso.toFixed(1).replace('.', ',')} m²</strong>
              </span>
              <span>
                Área paredes (líq.): <strong className="font-mono text-[#14181F] tabular-nums">{calculo.areaParedesLiquida.toFixed(1).replace('.', ',')} m²</strong>
              </span>
            </div>

            <div className="mt-3">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-medium text-slate-600">
                  Observações técnicas / pedido do cliente
                </label>
                <button
                  type="button"
                  disabled={extractingMaterials || !entradas.observacoes.trim()}
                  onClick={() => void handleExtractMaterialsFromObs(false)}
                  className="inline-flex min-h-[28px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 text-[11px] font-semibold text-[#14181F] hover:bg-slate-50 disabled:opacity-50"
                >
                  {extractingMaterials ? (
                    <Loader2 className="h-3 w-3 animate-spin text-[#C2410C]" />
                  ) : (
                    <Sparkles className="h-3 w-3 text-[#C2410C]" />
                  )}
                  <span>
                    {extractingMaterials ? 'Detectando…' : 'Detectar materiais do pedido'}
                  </span>
                </button>
              </div>
              <textarea
                rows={3}
                value={entradas.observacoes}
                onChange={(e) => setEntradas((p) => ({ ...p, observacoes: e.target.value }))}
                placeholder="Ex.: box meia parede de tijolo de vidro, balcão da pia de vidro, nicho embutido, pintura branco gelo..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-[#C2410C]"
              />
            </div>
          </section>

          {/* Tintas multi-cores, Portas/Janelas/Aberturas e Kit Automático de Insumos */}
          <PaintAndOpeningsSection
            entradas={entradas}
            areaParedesBruta={calculo.areaParedesBruta}
            areaAberturas={calculo.areaAberturas || 0}
            areaParedesLiquida={calculo.areaParedesLiquida}
            onChange={setEntradas}
          />

          {/* Custos invisíveis e margem */}
          <section className="rounded-2xl border border-[#E2E5EA] bg-white p-4 sm:p-5">
            <h3 className="font-display text-sm font-bold text-[#14181F]">
              Custos invisíveis e margem
            </h3>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Combustível (R$)</label>
                <input
                  type="number"
                  min="0"
                  step="5"
                  value={entradas.deslocamentoCombustivel}
                  onChange={(e) =>
                    setEntradas((p) => ({ ...p, deslocamentoCombustivel: Number(e.target.value) || 0 }))
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm tabular-nums outline-none focus:border-[#C2410C]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Alimentação (R$)</label>
                <input
                  type="number"
                  min="0"
                  step="5"
                  value={entradas.alimentacao}
                  onChange={(e) =>
                    setEntradas((p) => ({ ...p, alimentacao: Number(e.target.value) || 0 }))
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm tabular-nums outline-none focus:border-[#C2410C]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Equipamento (R$)</label>
                <input
                  type="number"
                  min="0"
                  step="10"
                  value={entradas.aluguelEquipamento}
                  onChange={(e) =>
                    setEntradas((p) => ({ ...p, aluguelEquipamento: Number(e.target.value) || 0 }))
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm tabular-nums outline-none focus:border-[#C2410C]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Caçamba (R$)</label>
                <input
                  type="number"
                  min="0"
                  step="10"
                  value={entradas.cacambaEntulho}
                  onChange={(e) =>
                    setEntradas((p) => ({ ...p, cacambaEntulho: Number(e.target.value) || 0 }))
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm tabular-nums outline-none focus:border-[#C2410C]"
                />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Visitas / desloc. (dias)</label>
                <input
                  type="number"
                  min="0"
                  max="30"
                  value={entradas.diasVisitasExtras}
                  onChange={(e) =>
                    setEntradas((p) => ({ ...p, diasVisitasExtras: Number(e.target.value) || 0 }))
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm tabular-nums outline-none focus:border-[#C2410C]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Dias secagem/cura</label>
                <input
                  type="number"
                  min="0"
                  max="30"
                  value={entradas.diasSecagemExtras ?? calculo.diasSecagem}
                  onChange={(e) =>
                    setEntradas((p) => ({ ...p, diasSecagemExtras: Number(e.target.value) || 0 }))
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm tabular-nums outline-none focus:border-[#C2410C]"
                />
              </div>
              <div className="col-span-2 sm:col-span-1">
                <label className="mb-1 block text-xs font-medium text-slate-600">Margem lucro (%)</label>
                <input
                  type="number"
                  min="0"
                  max="70"
                  step="1"
                  value={entradas.margemLucroPct}
                  onChange={(e) =>
                    setEntradas((p) => ({ ...p, margemLucroPct: Number(e.target.value) || 0 }))
                  }
                  className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 font-mono text-sm tabular-nums outline-none focus:border-[#C2410C]"
                />
              </div>
            </div>
          </section>

          {/* Foto e IA */}
          <section className="rounded-2xl border border-[#E2E5EA] bg-white p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-[#14181F]">
                Foto do ambiente e Projeto IA {isQuickMode ? '(opcional)' : ''}
              </h3>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handlePhotoUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#14181F] hover:bg-slate-50"
              >
                {uploadingPhoto ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Camera className="h-3.5 w-3.5 text-[#C2410C]" />
                )}
                <span>{fotoOriginalUrl ? 'Trocar foto' : 'Enviar foto'}</span>
              </button>
            </div>

            {hasSourcePhoto && (
              <div className="mt-4">
                <div className="relative overflow-hidden rounded-xl bg-slate-100">
                  <img
                    src={fotoAntesBase64 || fotoOriginalUrl || ''}
                    alt="Foto atual do ambiente"
                    referrerPolicy="no-referrer"
                    className="aspect-[4/3] w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setFotoOriginalUrl(null);
                      setFotoAntesBase64(null);
                      setFotoDepoisUrl(null);
                      setFotoDepoisFallbackUrl(null);
                      setPreviewAviso(null);
                    }}
                    aria-label="Remover foto"
                    className="absolute right-2.5 top-2.5 flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-black/65 text-white hover:bg-black/85"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}

            <div className="mt-4">
              <label className="mb-1 block text-xs font-medium text-slate-600">
                {hasSourcePhoto
                  ? 'Estilo desejado para prévia "Antes e Depois" (Modo Reforma/Foto Real)'
                  : 'Descrição visual para construir do zero (Modo Construção do Zero)'}
              </label>
              <input
                type="text"
                value={entradas.estiloVisualIA}
                onChange={(e) => setEntradas((p) => ({ ...p, estiloVisualIA: e.target.value }))}
                placeholder={
                  hasSourcePhoto
                    ? 'Ex.: paredes branco quente, porcelanato bege claro, rodapé branco'
                    : 'Ex.: edícula moderna com área gourmet, churrasqueira revestida e iluminação quente'
                }
                className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-xs outline-none focus:border-[#C2410C]"
              />
              <p className="mt-1 text-[11px] text-slate-500">
                {hasSourcePhoto
                  ? 'Com foto enviada: a IA edita a imagem real mantendo a estrutura do ambiente.'
                  : 'Sem foto enviada: "Gerar Projeto Visual" cria a imagem da construção pronta com base nas medidas e descrição.'}
              </p>
            </div>

            <div className="mt-4">
              <label
                htmlFor="ambiente-local-obra"
                className="mb-1 block text-xs font-medium text-slate-600"
              >
                Ambiente / Local da Obra
              </label>
              <select
                id="ambiente-local-obra"
                value={entradas.ambienteLocal || 'sala'}
                onChange={(e) =>
                  setEntradas((p) => ({
                    ...p,
                    ambienteLocal: e.target.value as AmbienteLocalObra,
                  }))
                }
                className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-[#14181F] outline-none focus:border-[#C2410C]"
              >
                {AMBIENTE_LOCAL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {previewAviso && (
              <div
                role="status"
                className="mt-3 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <span>{previewAviso}</span>
              </div>
            )}

            <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                disabled={analyzingIA || generatingPreview}
                onClick={handleAnalyzeIA}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#14181F] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
              >
                {analyzingIA ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4 text-[#FB923C]" />
                )}
                <span>{analyzingIA ? 'Analisando…' : 'Analisar escopo com IA'}</span>
              </button>

              <button
                type="button"
                disabled={generatingPreview || analyzingIA}
                onClick={handleGeneratePreview}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#C2410C] bg-orange-50 px-4 py-2.5 text-xs font-semibold text-[#9A3412] transition hover:bg-orange-100 disabled:opacity-50"
              >
                {generatingPreview ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ImagePlus className="h-4 w-4" />
                )}
                <span>
                  {generatingPreview
                    ? 'Gerando imagem…'
                    : hasSourcePhoto
                      ? 'Gerar Antes e Depois'
                      : 'Gerar Projeto Visual'}
                </span>
              </button>
            </div>

            {analiseIA && (
              <div className="mt-4 space-y-3 rounded-xl bg-[#F4F5F7] p-4 text-xs text-slate-700">
                <div>
                  <span className="font-semibold text-[#14181F]">Diagnóstico IA: </span>
                  {analiseIA.diagnosticoAmbiente}
                </div>
                {analiseIA.riscosObservados?.length > 0 && (
                  <div>
                    <div className="font-semibold text-[#14181F]">Pontos de atenção</div>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {analiseIA.riscosObservados.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {analiseIA.materiaisAdicionaisSugeridos?.length > 0 && (
                  <div>
                    <span className="font-semibold text-[#14181F]">Extras sugeridos: </span>
                    {analiseIA.materiaisAdicionaisSugeridos.join(', ')}.
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Right column: Automatic Calculation Summary & 1-click outputs */}
        <div className="space-y-5 lg:col-span-5">
          <div className="lg:sticky lg:top-20 space-y-5">
            {/* Final Price Card */}
            <section className="rounded-2xl bg-[#14181F] p-5 text-white">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs text-slate-300">Preço final sugerido ao cliente</div>
                  <div className="mt-1 font-mono text-3xl font-bold text-[#FB923C] tabular-nums">
                    {formatBRL(calculo.valorCobrado)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-300">Lucro líquido previsto</div>
                  <div className="mt-1 font-mono text-sm font-semibold text-emerald-400 tabular-nums">
                    {formatBRL(calculo.lucroPrevisto)}
                  </div>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/15 pt-4 text-xs">
                <div>
                  <span className="text-slate-400">Horas trabalhadas</span>
                  <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                    {calculo.horasTrabalhadas} h
                  </div>
                </div>
                <div>
                  <span className="text-slate-400">Prazo em dias corridos</span>
                  <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                    {calculo.diasCorridos} dias
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {calculo.diasExecucao} exec. + {calculo.diasSecagem} sec. + {calculo.diasVisitas} vis.
                  </div>
                </div>
              </div>

              <div className="mt-5 grid gap-2.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveOrcamento}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#C2410C] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#EA580C] disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  <span>{saving ? 'Salvando…' : 'Salvar orçamento'}</span>
                </button>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setOutputMode('proposta')}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-[#14181F] transition hover:bg-slate-100"
                  >
                    <FileText className="h-4 w-4 text-[#C2410C]" />
                    <span>Proposta cliente</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOutputMode('deposito')}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
                  >
                    <Package className="h-4 w-4 text-[#FB923C]" />
                    <span>Lista depósito</span>
                  </button>
                </div>
              </div>
            </section>

            {/* Cost Breakdown */}
            <section className="rounded-2xl border border-[#E2E5EA] bg-white p-4 sm:p-5">
              <h3 className="font-display text-sm font-bold text-[#14181F]">
                Composição interna de custos
              </h3>
              <dl className="mt-3 space-y-2 text-xs sm:text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-600">Materiais (embalagens fechadas)</dt>
                  <dd className="font-mono font-medium tabular-nums">{formatBRL(calculo.custoMateriais)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-600">Mão de obra ({calculo.maoObra.map((m) => m.funcao).join(', ')})</dt>
                  <dd className="font-mono font-medium tabular-nums">{formatBRL(calculo.custoMaoObra)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-600">Custos invisíveis</dt>
                  <dd className="font-mono font-medium tabular-nums">{formatBRL(calculo.custosInvisiveis.total)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-600">Encargos ({formatPct(calculo.encargosPct, 1)})</dt>
                  <dd className="font-mono font-medium tabular-nums">{formatBRL(calculo.encargosValor)}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-slate-600">
                    Imposto ({config.tipoImposto === 'mei_fixo' ? 'MEI fixo' : formatPct(calculo.impostoPct, 1)})
                  </dt>
                  <dd className="font-mono font-medium tabular-nums">{formatBRL(calculo.impostoValor)}</dd>
                </div>
                <div className="flex justify-between gap-2 border-t border-[#E2E5EA] pt-2 font-semibold text-[#14181F]">
                  <dt>Custo total orçado</dt>
                  <dd className="font-mono tabular-nums">{formatBRL(calculo.custoTotalOrcado)}</dd>
                </div>
              </dl>
            </section>

            {/* Prévia Visual (Antes e Depois ou Projeto Construído do Zero) — logo acima da lista de materiais */}
            {(generatingPreview || fotoDepoisUrl) && (
              <section className="rounded-2xl border border-[#E2E5EA] bg-white p-4 sm:p-5">
                {generatingPreview ? (
                  <div className="flex flex-col items-center justify-center gap-2.5 py-10 text-center">
                    <Loader2 className="h-7 w-7 animate-spin text-[#C2410C]" />
                    <div className="text-sm font-semibold text-[#14181F]">
                      {hasSourcePhoto
                        ? 'Preparando comparador Antes e Depois…'
                        : 'Preparando projeto visual da obra pronta…'}
                    </div>
                    <p className="text-xs text-slate-500">
                      Processando a imagem com o provedor configurado da construtora.
                    </p>
                  </div>
                ) : fotoDepoisUrl && hasSourcePhoto ? (
                  <BeforeAfterSlider
                    beforeUrl={fotoAntesBase64 || fotoOriginalUrl || fotoDepoisUrl}
                    afterUrl={fotoDepoisUrl}
                    fallbackAfterUrl={fotoDepoisFallbackUrl}
                    tipoServico={entradas.tipoServico}
                  />
                ) : fotoDepoisUrl ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-sm font-bold text-[#14181F]">
                        Projeto visual da obra pronta
                      </h3>
                      <span className="text-[11px] font-medium text-[#C2410C]">
                        Construção do zero · IA
                      </span>
                    </div>
                    <div className="relative overflow-hidden rounded-xl bg-slate-100">
                      <ResilientPreviewImage
                        src={fotoDepoisUrl}
                        fallbackUrl={fotoDepoisFallbackUrl}
                        tipoServico={entradas.tipoServico}
                        alt="Projeto visual da construção pronta"
                        className="aspect-[4/3] w-full object-cover"
                        onActiveSrcChange={(activeSrc) => setActiveDownloadUrl(activeSrc)}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          checked={incluirImagemNaProposta}
                          onChange={(e) => setIncluirImagemNaProposta(e.target.checked)}
                          className="h-4 w-4 accent-[#C2410C]"
                        />
                        <span>Incluir na Proposta do Cliente</span>
                      </label>
                      <a
                        href={activeDownloadUrl || fotoDepoisUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        download={`projeto-${entradas.tipoServico.toLowerCase().replace(/\s+/g, '-')}.jpg`}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#14181F] hover:bg-slate-50"
                      >
                        <Download className="h-3.5 w-3.5 text-[#C2410C]" />
                        <span>Baixar imagem</span>
                      </a>
                    </div>
                  </div>
                ) : null}
              </section>
            )}

            {/* Closed-pack materials */}
            <section className="rounded-2xl border border-[#E2E5EA] bg-white p-4 sm:p-5">
              <h3 className="font-display text-sm font-bold text-[#14181F]">
                Materiais, tintas, esquadrias e insumos
              </h3>
              <div className="mt-3 divide-y divide-[#E2E5EA]">
                {calculo.materiais.map((m) => {
                  const isSpecial = m.id.startsWith('obs_mat_');
                  const specialRaw = isSpecial
                    ? (entradas.materiaisEspeciaisObservacoes || []).find((s) => s.id === m.id)
                    : undefined;

                  return (
                    <div key={m.id} className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-start sm:justify-between sm:gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-[#14181F]">
                          <span className="mr-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#C2410C]">
                            {m.tipo}
                          </span>
                          {m.especificacao}
                        </div>
                        {isSpecial && specialRaw ? (
                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                            <label className="inline-flex items-center gap-1">
                              <span>Qtd ({specialRaw.unidadeCompra}):</span>
                              <input
                                type="number"
                                min={1}
                                step={1}
                                value={specialRaw.quantidade}
                                onChange={(e) =>
                                  handleUpdateSpecialMaterial(specialRaw.id, {
                                    quantidade: Math.max(1, Math.round(Number(e.target.value) || 1)),
                                  })
                                }
                                className="w-16 rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#14181F] tabular-nums outline-none focus:border-[#C2410C]"
                              />
                            </label>
                            <label className="inline-flex items-center gap-1">
                              <span>Unit. R$:</span>
                              <input
                                type="number"
                                min={0}
                                step={5}
                                value={specialRaw.precoUnitario}
                                onChange={(e) =>
                                  handleUpdateSpecialMaterial(specialRaw.id, {
                                    precoUnitario: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className="w-20 rounded-md border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#14181F] tabular-nums outline-none focus:border-[#C2410C]"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => handleRemoveSpecialMaterial(specialRaw.id)}
                              aria-label="Remover item especial"
                              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="text-[11px] text-slate-500">
                            {m.perdaPct > 0
                              ? `Base ${m.consumoBase} ${m.unidadeBase} + ${m.perdaPct}% perda = ${m.detalheEmbalagens}`
                              : `Quantidade: ${m.detalheEmbalagens}`}
                          </div>
                        )}
                      </div>
                      <div className="shrink-0 font-mono text-xs font-semibold text-[#14181F] tabular-nums">
                        {formatBRL(m.custoTotal)}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 flex items-center justify-between border-t border-[#E2E5EA] pt-2.5 text-xs">
                <span className="font-medium text-slate-600">Total materiais e insumos</span>
                <span className="font-mono font-bold text-[#14181F] tabular-nums">
                  {formatBRL(calculo.custoMateriais)}
                </span>
              </div>
            </section>

            {/* Mobilie Igual ao Projeto (separado do orçamento da construtora) */}
            {(fotoDepoisUrl || mobiliarioSugerido.length > 0 || loadingFurniture) && (
              <FurnitureSuggestionsCard
                items={mobiliarioSugerido}
                loading={loadingFurniture}
                source={furnitureSource}
                aviso={furnitureAviso}
                incluirNaProposta={incluirMoveisNaProposta}
                onToggleIncluirNaProposta={setIncluirMoveisNaProposta}
                onUpdateItemPrice={handleUpdateFurniturePrice}
                onRefresh={() => void fetchFurnitureSuggestions()}
              />
            )}
          </div>
        </div>
      </div>

      {outputMode && (
        <OutputModal
          mode={outputMode}
          cliente={cliente}
          perfil={perfil}
          entradas={entradas}
          calculo={calculo}
          analiseIA={analiseIA}
          fotoOriginalUrl={fotoOriginalUrl}
          fotoDepoisUrl={fotoDepoisUrl}
          fotoDepoisFallbackUrl={fotoDepoisFallbackUrl}
          incluirImagemNaProposta={incluirImagemNaProposta}
          mobiliarioSugerido={mobiliarioSugerido}
          incluirMoveisNaProposta={incluirMoveisNaProposta}
          onClose={() => setOutputMode(null)}
        />
      )}
    </div>
  );
};
