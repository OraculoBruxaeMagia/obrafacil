/**
 * Motor determinístico de preços médios do varejo brasileiro para mobiliário,
 * iluminação, têxteis e decoração — nunca depende de valores chutados por IA.
 */

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function getFinishMultiplier(padraoAcabamento: string): number {
  const norm = normalizeText(padraoAcabamento || 'medio');
  if (norm.includes('econom')) return 0.75;
  if (norm.includes('alto') || norm.includes('luxo') || norm.includes('premium')) return 1.65;
  return 1.0;
}

export function normalizeBrazilianFixtureName(nome: string): string {
  return (nome || '')
    .replace(/\btocador\b/gi, 'Bancada com cuba')
    .replace(/\bvaidade\b/gi, 'Bancada com cuba')
    .replace(/\barm[áa]rio\s+de\s+vaidade\b/gi, 'Gabinete com cuba')
    .replace(/\s+/g, ' ')
    .trim();
}

export function estimateBrazilianFurniturePrice(params: {
  nome?: string;
  tipoChave?: string;
  categoria?: string;
  padraoAcabamento?: string;
}): number {
  const text = normalizeText(
    `${params.tipoChave || ''} ${params.nome || ''} ${params.categoria || ''}`
  );
  const cat = normalizeText(params.categoria || '');
  const mult = getFinishMultiplier(params.padraoAcabamento || 'medio');

  let base = 850;
  if (cat.includes('decor')) base = 260;
  else if (cat.includes('ilum')) base = 240;
  else if (cat.includes('text')) base = 480;
  else if (cat.includes('eletron')) base = 1490;

  if (/\b(smart\s*tv|televisao|televisor|\btv\b)/.test(text)) {
    base = 2790;
  } else if (/\b(vaso\s*sanitario|bacia\s*(?:acoplada|sanitaria)|privada|sanitario)\b/.test(text)) {
    base = 650;
  } else if (/\b(box\s*(?:de\s*)?vidro|box\s*blindex|blindex|box\s*(?:do\s*)?chuveiro|divisoria\s*(?:de\s*)?vidro|box\s*meia\s*parede|parede\s*(?:de\s*)?tijolo\s*de\s*vidro|tijolo\s*de\s*vidro)\b/.test(text)) {
    base = 1380;
  } else if (/\b(bancada|pia|gabinete|lavatorio|cuba|tocador)\b/.test(text)) {
    base = 1150;
  } else if (/\b(espelheira|espelho)\b/.test(text)) {
    base = 420;
  } else if (/\b(chuveiro|ducha)\b/.test(text)) {
    base = 280;
  } else if (/\b(cama|colchao|box\s*queen|box\s*casal|box\s*solteiro|guarda[\s-]*roupa|roupeiro|cabeceira)\b/.test(text)) {
    base = 2800;
  } else if (/\b(sofa|estofado|recamier|poltrona\s*de\s*sala|chaise)\b/.test(text)) {
    base = 3600;
  } else if (/\b(mesa\s*de\s*jantar|mesa\s*jantar|conjunto\s*mesa|mesa\s*com\s*\d+\s*cadeiras|jantar)\b/.test(text)) {
    base = 3100;
  } else if (/\b(rack|painel\s*(?:de|para)?\s*tv|aparador|buffet|home\s*theater|estante)\b/.test(text)) {
    base = 1400;
  } else if (/\b(lustre|pendente\s*de\s*cristal|pendente\s*grande)\b/.test(text)) {
    base = 1250;
  } else if (/\b(luminaria|plafon|spot|spots|trilho\s*de\s*spots|arandela|abajur|pendente|fita\s*de\s*led|led)\b/.test(text)) {
    base = 240;
  } else if (/\b(tapete|passadeira)\b/.test(text)) {
    base = 980;
  } else if (/\b(cortina|persiana|voil|blackout|blecaute)\b/.test(text)) {
    base = 890;
  } else if (/\b(quadro|tela\s*decorativa|gravura|pintura\s*em\s*tela|poster\s*emoldurado)\b/.test(text)) {
    base = 520;
  } else if (/\b(vaso\s*com\s*planta|vaso|planta|folhagem|cachepo|arranjo|paisagismo|arvore\s*ornamental|saboneteira|porta[\s-]*toalha|porta[\s-]*escova|bandeja\s*decorativa|decoracao|objeto\s*decorativo)\b/.test(text)) {
    base = 180;
  }

  return Math.max(120, Math.round(base * mult));
}

export function isFurnitureCoherentWithRoom(
  ambienteLocal: string,
  nome: string,
  tipoChave?: string,
  observacoes?: string
): boolean {
  const room = normalizeText(ambienteLocal || 'sala');
  const text = normalizeText(`${tipoChave || ''} ${nome || ''}`);
  const obs = normalizeText(observacoes || '');

  // Ignora radiadores / aquecedores europeus de parede (fora do padrão brasileiro)
  if (/\b(radiador|aquecedor\s*(?:de\s*)?parede|toalheiro\s*aquecido|wall\s*radiator|heater)\b/.test(text)) {
    return false;
  }

  // Nunca listar banheira se não foi solicitada nas observações
  if (/\b(banheira|hidromassagem|ofuro|bathtub)\b/.test(text) && !/\b(banheira|hidro|ofuro)\b/.test(obs)) {
    return false;
  }

  // Cama / Guarda-roupa / Cabeceira só devem aparecer em quartos
  const isBedroomOnly =
    /\b(cama|colchao|box\s*queen|box\s*casal|box\s*solteiro|guarda[\s-]*roupa|roupeiro|cabeceira|criado[\s-]*mudo|mesa\s*de\s*cabeceira)\b/.test(
      text
    );
  if (isBedroomOnly && room !== 'quarto') {
    return false;
  }

  // Banheiro não costuma ter sofá, cama ou mesa de jantar
  if (room === 'banheiro' && /\b(sofa|mesa\s*de\s*jantar|rack|painel\s*tv|smart\s*tv|\btv\b)\b/.test(text)) {
    return false;
  }

  // Fachada externa não deve listar móveis internos como sofá de sala, cama, TV, rack
  if (room === 'fachada' && /\b(sofa\s*retratil|rack|smart\s*tv|\btv\b|cama|guarda[\s-]*roupa|mesa\s*de\s*jantar|cortina)\b/.test(text)) {
    return false;
  }

  return true;
}

export function buildFurnitureSearchUrl(itemName: string, color?: string): string {
  const cleanColor =
    color && !['nao especificada', 'não especificada', 'neutro'].includes(color.trim().toLowerCase())
      ? color.trim()
      : '';
  const query = `${itemName.trim()} ${cleanColor}`.trim();
  return `https://www.google.com/search?tbm=shop&q=${encodeURIComponent(query)}`;
}

export function normalizeFurnitureDimensionsCm(
  nome: string,
  rawLarguraCm: unknown,
  rawAlturaCm: unknown
): { larguraCm?: number; alturaCm?: number } {
  const parseCm = (v: unknown): number | undefined => {
    const n =
      typeof v === 'number'
        ? v
        : Number(String(v ?? '').replace(/[^\d.,]/g, '').replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) return undefined;
    // Handle accidental meter values (e.g. 1.8 instead of 180)
    if (n < 10 && String(v ?? '').includes('.')) return Math.round(n * 100);
    if (n < 10 && String(v ?? '').includes(',')) return Math.round(n * 100);
    return Math.round(n);
  };

  let larguraCm = parseCm(rawLarguraCm);
  let alturaCm = parseCm(rawAlturaCm);

  if (larguraCm && alturaCm && alturaCm > larguraCm) {
    const text = normalizeText(nome || '');
    const isHorizontalPiece =
      /\b(rack|painel\s*(?:de|para)?\s*tv|sofa|estofado|aparador|buffet|mesa\s*de\s*jantar|mesa\s*jantar|mesa\s*de\s*centro|bancada|smart\s*tv|\btv\b|televisao|televisor|tapete|banqueta|banco)\b/.test(
        text
      );
    if (isHorizontalPiece) {
      [larguraCm, alturaCm] = [alturaCm, larguraCm];
    }
  }

  return { larguraCm, alturaCm };
}

export function formatFurnitureDimensionsCm(
  larguraCm?: number,
  alturaCm?: number
): string | null {
  const w = Number(larguraCm);
  const h = Number(alturaCm);
  const hasW = Number.isFinite(w) && w > 0;
  const hasH = Number.isFinite(h) && h > 0;
  if (hasW && hasH) {
    return `Largura: ${(w / 100).toFixed(2).replace('.', ',')}m × Altura: ${(h / 100)
      .toFixed(2)
      .replace('.', ',')}m`;
  }
  if (hasW) {
    return `Largura: ${(w / 100).toFixed(2).replace('.', ',')}m`;
  }
  if (hasH) {
    return `Altura: ${(h / 100).toFixed(2).replace('.', ',')}m`;
  }
  return null;
}
