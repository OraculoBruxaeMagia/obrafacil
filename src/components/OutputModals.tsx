import React, { useState } from 'react';
import { Check, Copy, Printer, X } from 'lucide-react';
import { copyToClipboard } from '../lib/api';
import { ResilientPreviewImage } from './ResilientPreviewImage';
import type {
  AnaliseProjetoIA,
  Cliente,
  EntradasOrcamento,
  ItemMobiliarioSugerido,
  Perfil,
  ResultadoCalculo,
} from '../types/domain';
import { formatBRL } from '../types/domain';

interface ProposalModalProps {
  mode: 'proposta' | 'deposito';
  cliente: Cliente;
  perfil: Perfil;
  entradas: EntradasOrcamento;
  calculo: ResultadoCalculo;
  analiseIA: AnaliseProjetoIA | null;
  fotoOriginalUrl: string | null;
  fotoDepoisUrl: string | null;
  fotoDepoisFallbackUrl?: string | null;
  incluirImagemNaProposta?: boolean;
  mobiliarioSugerido?: ItemMobiliarioSugerido[];
  incluirMoveisNaProposta?: boolean;
  onClose: () => void;
}

export const OutputModal: React.FC<ProposalModalProps> = ({
  mode,
  cliente,
  perfil,
  entradas,
  calculo,
  analiseIA,
  fotoOriginalUrl,
  fotoDepoisUrl,
  fotoDepoisFallbackUrl,
  incluirImagemNaProposta = true,
  mobiliarioSugerido = [],
  incluirMoveisNaProposta = false,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  const showFurnitureInProposta =
    incluirMoveisNaProposta && Array.isArray(mobiliarioSugerido) && mobiliarioSugerido.length > 0;
  const totalMoveisEstimado = showFurnitureInProposta
    ? mobiliarioSugerido.reduce(
        (acc, it) => acc + (Number(it.precoEstimado) > 0 ? Number(it.precoEstimado) : 0),
        0
      )
    : 0;

  const escopo =
    analiseIA?.escopoSugerido && analiseIA.escopoSugerido.length > 0
      ? analiseIA.escopoSugerido
      : [
          `Execução de ${entradas.tipoServico} em padrão ${entradas.padraoAcabamento}`,
          `Área de referência: ${calculo.areaPiso.toFixed(1).replace('.', ',')} m² de piso / ${calculo.areaParedesLiquida.toFixed(1).replace('.', ',')} m² de paredes líquidas`,
          'Proteção do ambiente, execução técnica e limpeza final básica',
        ];

  const buildWhatsAppProposta = () => {
    const linhas = [
      `*PROPOSTA DE ORÇAMENTO — ${perfil.empresa || perfil.nome}*`,
      ``,
      `Olá, ${cliente.nome}! Segue a proposta para sua obra:`,
      `• *Serviço:* ${entradas.tipoServico} (Acabamento ${entradas.padraoAcabamento})`,
      `• *Endereço:* ${cliente.endereco}`,
      `• *Prazo estimado:* ${calculo.diasCorridos} dias corridos`,
      ``,
      `*Escopo previsto:*`,
      ...escopo.map((item) => `- ${item}`),
      ``,
      `*Materiais, tintas, esquadrias e insumos previstos:*`,
      ...calculo.materiais.map((m) => `- [${m.tipo}] ${m.especificacao}: ${m.detalheEmbalagens}`),
      ``,
      `*Investimento total da obra:* ${formatBRL(calculo.valorCobrado)}`,
    ];

    if (showFurnitureInProposta) {
      linhas.push(
        ``,
        `*MOBILIÁRIO E DECORAÇÃO SUGERIDOS (LISTA COMPLEMENTAR — À PARTE):*`,
        ...mobiliarioSugerido.map(
          (it) =>
            `- ${it.item} (${it.estilo}, cor ${it.cor}, ${it.dimensoes})${
              it.precoEstimado ? ` — ref. ~${formatBRL(it.precoEstimado)}` : ''
            }`
        ),
        totalMoveisEstimado > 0
          ? `_Estimativa dos móveis à parte: ~${formatBRL(totalMoveisEstimado)} (não incluído no valor da obra)._`
          : `_Itens opcionais para compra direta pelo cliente (não incluídos no valor da obra)._`
      );
    }

    linhas.push(
      ``,
      `Qualquer dúvida fico à disposição!`,
      `${perfil.nome}${perfil.telefone ? ` · ${perfil.telefone}` : ''}`
    );
    return linhas.join('\n');
  };

  const buildWhatsAppDeposito = () => {
    const linhas = [
      `*LISTA DE MATERIAIS PARA O DEPÓSITO*`,
      `Obra: ${cliente.nome} — ${entradas.tipoServico}`,
      `Endereço de entrega: ${cliente.endereco}`,
      ``,
      ...calculo.materiais.map(
        (m, idx) =>
          `${idx + 1}. [${m.tipo}] ${m.especificacao} — *${m.detalheEmbalagens}*${
            m.perdaPct > 0 ? ` (já com ${m.perdaPct}% perda)` : ''
          }`
      ),
      ``,
      `Favor confirmar disponibilidade e valor total com frete.`,
    ];
    return linhas.join('\n');
  };

  const handleCopy = async () => {
    const text = mode === 'proposta' ? buildWhatsAppProposta() : buildWhatsAppDeposito();
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4">
      <div className="print-area max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 sm:max-w-2xl sm:rounded-2xl sm:p-7">
        {/* Top bar (hidden when printing) */}
        <div className="no-print flex items-center justify-between gap-3 border-b border-[#E2E5EA] pb-4">
          <div>
            <h2 className="font-display text-lg font-bold text-[#14181F]">
              {mode === 'proposta' ? 'Proposta para o cliente' : 'Lista para o depósito'}
            </h2>
            <p className="text-xs text-slate-500">
              {mode === 'proposta'
                ? 'Custos internos, encargos e margem de lucro ficam ocultos.'
                : 'Apenas materiais de construção, tintas, aberturas e acessórios (sem móveis).'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Printable Document Content */}
        {mode === 'proposta' ? (
          <div className="mt-5 space-y-5 text-sm text-[#14181F]">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E2E5EA] pb-4">
              <div>
                <div className="font-display text-xl font-bold">{perfil.empresa || perfil.nome}</div>
                <div className="mt-0.5 text-xs text-slate-500">
                  {perfil.nome}
                  {perfil.telefone ? ` · ${perfil.telefone}` : ''}
                </div>
              </div>
              <div className="text-left sm:text-right">
                <div className="text-xs text-slate-500">Proposta comercial</div>
                <div className="font-semibold">{cliente.nome}</div>
                <div className="text-xs text-slate-500">{cliente.endereco}</div>
              </div>
            </div>

            {incluirImagemNaProposta && fotoOriginalUrl && fotoDepoisUrl ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="mb-1 text-xs font-semibold text-slate-500">Situação atual (Antes)</div>
                  <img
                    src={fotoOriginalUrl}
                    alt="Foto antes"
                    referrerPolicy="no-referrer"
                    className="aspect-[4/3] w-full rounded-xl object-cover"
                  />
                </div>
                <div>
                  <div className="mb-1 text-xs font-semibold text-[#C2410C]">Prévia estimada (Depois)</div>
                  <div className="relative overflow-hidden rounded-xl bg-slate-100">
                    <ResilientPreviewImage
                      src={fotoDepoisUrl}
                      fallbackUrl={fotoDepoisFallbackUrl}
                      tipoServico={entradas.tipoServico}
                      alt="Prévia depois"
                      className="aspect-[4/3] w-full object-cover"
                    />
                  </div>
                </div>
              </div>
            ) : incluirImagemNaProposta && fotoDepoisUrl ? (
              <div>
                <div className="mb-1 text-xs font-semibold text-[#C2410C]">
                  Prévia visual do projeto pronto (IA)
                </div>
                <div className="relative overflow-hidden rounded-xl bg-slate-100">
                  <ResilientPreviewImage
                    src={fotoDepoisUrl}
                    fallbackUrl={fotoDepoisFallbackUrl}
                    tipoServico={entradas.tipoServico}
                    alt="Prévia visual da construção pronta"
                    className="aspect-[4/3] w-full object-cover"
                  />
                </div>
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#F4F5F7] p-4 sm:grid-cols-3">
              <div>
                <div className="text-xs text-slate-500">Serviço</div>
                <div className="mt-0.5 font-semibold">{entradas.tipoServico}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Padrão</div>
                <div className="mt-0.5 font-semibold">{entradas.padraoAcabamento}</div>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <div className="text-xs text-slate-500">Prazo estimado</div>
                <div className="mt-0.5 font-mono font-semibold tabular-nums">
                  {calculo.diasCorridos} dias corridos
                </div>
              </div>
            </div>

            <div>
              <h3 className="mb-2 font-display text-sm font-bold">Escopo do serviço</h3>
              <ul className="space-y-1.5 text-slate-700">
                {escopo.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C2410C]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="mb-2 font-display text-sm font-bold">
                Materiais, tintas, esquadrias e acessórios previstos
              </h3>
              <div className="divide-y divide-[#E2E5EA] rounded-xl border border-[#E2E5EA]">
                {calculo.materiais.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs sm:text-sm"
                  >
                    <span className="text-slate-700">
                      <span className="mr-1.5 text-[11px] font-semibold text-slate-500">
                        [{m.tipo}]
                      </span>
                      {m.especificacao}
                    </span>
                    <span className="shrink-0 font-mono font-medium text-[#14181F] tabular-nums">
                      {m.detalheEmbalagens}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-[#14181F] p-5 text-white">
              <div>
                <div className="text-xs text-slate-300">Valor total da obra</div>
                <div className="text-xs text-slate-400">Sujeito à vistoria final no local</div>
              </div>
              <div className="font-mono text-2xl font-bold text-[#FB923C] tabular-nums">
                {formatBRL(calculo.valorCobrado)}
              </div>
            </div>

            {showFurnitureInProposta && (
              <div className="border-t border-[#E2E5EA] pt-5 print:break-before-page">
                <div className="mb-2">
                  <h3 className="font-display text-sm font-bold text-[#14181F]">
                    Mobiliário e Decoração Sugeridos (Lista Complementar)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Itens sugeridos para compor o ambiente conforme a prévia visual. Compra direta pelo cliente — <strong>não incluídos no valor da obra</strong>.
                  </p>
                </div>
                <div className="divide-y divide-[#E2E5EA] rounded-xl border border-[#E2E5EA]">
                  {mobiliarioSugerido.map((it) => (
                    <div
                      key={it.id}
                      className="flex items-start justify-between gap-3 px-3.5 py-2.5 text-xs sm:text-sm"
                    >
                      <div>
                        <div className="font-medium text-[#14181F]">{it.item}</div>
                        <div className="text-[11px] text-slate-500">
                          {it.categoria} · Estilo {it.estilo} · Cor {it.cor} · {it.dimensoes}
                        </div>
                      </div>
                      {Number(it.precoEstimado) > 0 && (
                        <span className="shrink-0 font-mono text-xs font-medium text-slate-600 tabular-nums">
                          ~{formatBRL(Number(it.precoEstimado))}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
                {totalMoveisEstimado > 0 && (
                  <div className="mt-2 flex items-center justify-between rounded-xl bg-[#F4F5F7] px-3.5 py-2.5 text-xs">
                    <span className="font-medium text-slate-600">
                      Estimativa de referência (à parte da obra)
                    </span>
                    <span className="font-mono font-semibold text-[#14181F] tabular-nums">
                      ~{formatBRL(totalMoveisEstimado)}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="mt-5 space-y-4 text-sm text-[#14181F]">
            <div className="rounded-xl bg-[#F4F5F7] p-4">
              <div className="font-semibold">Cliente: {cliente.nome}</div>
              <div className="mt-0.5 text-xs text-slate-600">
                Entrega: {cliente.endereco} · Serviço: {entradas.tipoServico}
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-[#E2E5EA]">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-[#F4F5F7] text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Tipo</th>
                    <th className="px-3 py-2.5">Especificação</th>
                    <th className="px-3 py-2.5 text-right">Qtd. fechada</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E5EA]">
                  {calculo.materiais.map((m) => (
                    <tr key={m.id}>
                      <td className="px-3 py-2.5 font-medium text-slate-600">{m.tipo}</td>
                      <td className="px-3 py-2.5 text-[#14181F]">
                        {m.especificacao}
                        {m.perdaPct > 0 && (
                          <span className="ml-1 text-xs text-slate-500">({m.perdaPct}% perda)</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                        {m.detalheEmbalagens}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Action buttons */}
        <div className="no-print mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-[#14181F] hover:bg-slate-50"
          >
            <Printer className="h-4 w-4" />
            <span>Imprimir / PDF</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            <span>{copied ? 'Copiado para WhatsApp!' : 'Copiar para WhatsApp'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
