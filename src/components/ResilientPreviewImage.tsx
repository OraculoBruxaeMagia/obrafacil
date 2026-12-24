import React, { useEffect, useState } from 'react';
import { getReferenceImage } from '../lib/referenceImages';

interface ResilientPreviewImageProps {
  src: string;
  fallbackUrl?: string | null;
  tipoServico?: string;
  alt: string;
  className?: string;
  showIllustrativeBadge?: boolean;
  onActiveSrcChange?: (activeSrc: string, isIllustrative: boolean) => void;
}

/**
 * Renderiza a prévia visual com fallback em 3 níveis direto no navegador:
 * 1) src principal (Cloudflare Workers AI, OpenAI ou Google Gemini em base64)
 * 2) fallbackUrl (opcional)
 * 3) imagem arquitetônica local de referência conforme o tipo de serviço
 */
export const ResilientPreviewImage: React.FC<ResilientPreviewImageProps> = ({
  src,
  fallbackUrl,
  tipoServico,
  alt,
  className = '',
  showIllustrativeBadge = true,
  onActiveSrcChange,
}) => {
  const referenceSrc = getReferenceImage(tipoServico);
  const [stage, setStage] = useState<0 | 1 | 2>(0);

  useEffect(() => {
    setStage(0);
  }, [src, fallbackUrl, tipoServico]);

  const activeSrc =
    stage === 0
      ? src || fallbackUrl || referenceSrc
      : stage === 1
        ? fallbackUrl || referenceSrc
        : referenceSrc;

  const isIllustrative = stage === 2 || (!src && !fallbackUrl);

  useEffect(() => {
    if (onActiveSrcChange) {
      onActiveSrcChange(activeSrc, isIllustrative);
    }
  }, [activeSrc, isIllustrative, onActiveSrcChange]);

  const handleError = () => {
    setStage((prev) => {
      if (prev === 0) {
        return fallbackUrl && fallbackUrl !== src ? 1 : 2;
      }
      return 2;
    });
  };

  return (
    <>
      <img
        src={activeSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={handleError}
        className={className}
      />
      {showIllustrativeBadge && isIllustrative && (
        <span className="pointer-events-none absolute bottom-2.5 left-2.5 rounded-md bg-black/75 px-2.5 py-1 text-[11px] font-semibold text-white">
          Prévia Ilustrativa do Padrão Escolhido
        </span>
      )}
    </>
  );
};
