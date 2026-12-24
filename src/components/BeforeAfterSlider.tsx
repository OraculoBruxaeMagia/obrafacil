import React, { useState } from 'react';
import { Columns2, MoveHorizontal } from 'lucide-react';
import { ResilientPreviewImage } from './ResilientPreviewImage';

interface BeforeAfterSliderProps {
  beforeUrl: string;
  afterUrl: string;
  fallbackAfterUrl?: string | null;
  tipoServico?: string;
}

export const BeforeAfterSlider: React.FC<BeforeAfterSliderProps> = ({
  beforeUrl,
  afterUrl,
  fallbackAfterUrl,
  tipoServico,
}) => {
  const [split, setSplit] = useState(50);
  const [viewMode, setViewMode] = useState<'slider' | 'side-by-side'>('slider');

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[#14181F]">Comparador Antes e Depois</span>
        <div className="inline-flex items-center gap-1 rounded-lg bg-[#F4F5F7] p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('slider')}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-2.5 text-[11px] font-semibold transition ${
              viewMode === 'slider'
                ? 'bg-white text-[#14181F] shadow-sm'
                : 'text-slate-600 hover:text-[#14181F]'
            }`}
          >
            <MoveHorizontal className="h-3.5 w-3.5" />
            <span>Deslizante</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('side-by-side')}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-2.5 text-[11px] font-semibold transition ${
              viewMode === 'side-by-side'
                ? 'bg-white text-[#14181F] shadow-sm'
                : 'text-slate-600 hover:text-[#14181F]'
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
            <span>Lado a lado</span>
          </button>
        </div>
      </div>

      {viewMode === 'slider' ? (
        <>
          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-slate-900 select-none">
            {/* After image (full background with 3-level fallback) */}
            <ResilientPreviewImage
              src={afterUrl}
              fallbackUrl={fallbackAfterUrl}
              tipoServico={tipoServico}
              alt="Prévia Depois gerada por IA"
              className="absolute inset-0 h-full w-full object-cover"
            />

            {/* Before image (clipped left side) */}
            <div
              className="absolute inset-0 overflow-hidden"
              style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
            >
              <img
                src={beforeUrl}
                alt="Foto original do ambiente (Antes)"
                referrerPolicy="no-referrer"
                className="absolute inset-0 h-full w-full object-cover"
              />
            </div>

            {/* Divider line */}
            <div
              className="pointer-events-none absolute bottom-0 top-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.6)]"
              style={{ left: `${split}%` }}
            >
              <div className="absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[#14181F] shadow-lg">
                <MoveHorizontal className="h-4 w-4" />
              </div>
            </div>

            {/* Labels */}
            <span className="pointer-events-none absolute left-3 top-3 rounded-md bg-black/70 px-2 py-1 text-[11px] font-semibold text-white">
              Antes
            </span>
            <span className="pointer-events-none absolute right-3 top-3 rounded-md bg-[#C2410C]/90 px-2 py-1 text-[11px] font-semibold text-white">
              Depois (IA)
            </span>

            {/* Accessible range input spanning container */}
            <input
              type="range"
              min={0}
              max={100}
              value={split}
              onChange={(e) => setSplit(Number(e.target.value))}
              aria-label="Comparar foto antes e depois"
              className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
            />
          </div>
          <p className="text-center text-xs text-slate-500">
            Arraste a barra para comparar o ambiente atual com a simulação final.
          </p>
        </>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-slate-600">Antes</div>
            <div className="overflow-hidden rounded-xl bg-slate-100">
              <img
                src={beforeUrl}
                alt="Foto original do ambiente (Antes)"
                referrerPolicy="no-referrer"
                className="aspect-[4/3] w-full object-cover"
              />
            </div>
          </div>
          <div className="space-y-1">
            <div className="text-[11px] font-semibold text-[#C2410C]">Depois (IA)</div>
            <div className="relative overflow-hidden rounded-xl bg-slate-100">
              <ResilientPreviewImage
                src={afterUrl}
                fallbackUrl={fallbackAfterUrl}
                tipoServico={tipoServico}
                alt="Prévia Depois gerada por IA"
                className="aspect-[4/3] w-full object-cover"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
