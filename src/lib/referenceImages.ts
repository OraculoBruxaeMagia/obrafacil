import refPintura from '../assets/images/ref_pintura_1797912869186.jpg';
import refReforma from '../assets/images/ref_reforma_1797912868992.jpg';
import refConstrucao from '../assets/images/ref_construcao_1797912868972.jpg';
import refReparos from '../assets/images/ref_reparos_1797912870116.jpg';
import type { TipoServico } from '../types/domain';

export const REFERENCE_IMAGES: Record<TipoServico, string> = {
  Pintura: refPintura,
  Reforma: refReforma,
  Construção: refConstrucao,
  'Pequenos Reparos': refReparos,
};

export function getReferenceImage(tipoServico?: string): string {
  if (tipoServico && tipoServico in REFERENCE_IMAGES) {
    return REFERENCE_IMAGES[tipoServico as TipoServico];
  }
  return refReforma;
}
