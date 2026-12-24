import type { ItemMaterialEspecialObservacao } from '../types/domain';

function norm(text: string): string {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/**
 * Extrai materiais especiais mencionados nas "Observações técnicas / pedido do cliente"
 * por regras determinísticas (usado tanto diretamente quanto como garantia junto à IA).
 */
export function extractSpecialMaterialsFromObservations(params: {
  observacoes: string;
  largura?: number;
  comprimento?: number;
  padraoAcabamento?: string;
}): ItemMaterialEspecialObservacao[] {
  const raw = params.observacoes || '';
  const text = norm(raw);
  if (!text) return [];

  const areaPiso = Math.max(1, (Number(params.largura) || 2) * (Number(params.comprimento) || 2));
  const finishNorm = norm(params.padraoAcabamento || 'medio');
  const mult = finishNorm.includes('econom') ? 0.8 : finishNorm.includes('alto') ? 1.45 : 1.0;
  const price = (base: number) => Math.max(1, Math.round(base * mult));

  const out: ItemMaterialEspecialObservacao[] = [];

  // Tijolo de vidro / bloco de vidro
  if (/(tijolo|bloco)s?\s+de\s+vidro/.test(text)) {
    const isMeiaParede = /meia\s+parede|mureta|divisoria/.test(text);
    const areaEstimada = isMeiaParede ? 1.2 : Math.min(3.0, Math.max(1.2, areaPiso * 0.25));
    // ~25 blocos 19x19 cm por m² + 10% perda
    const qtdBlocos = Math.max(15, Math.ceil(areaEstimada * 25 * 1.1));
    out.push({
      id: 'obs_mat_bloco_vidro',
      tipo: 'Item Especial',
      especificacao: 'Blocos / tijolos de vidro translúcido 19×19×8 cm',
      unidadeCompra: 'un',
      quantidade: qtdBlocos,
      precoUnitario: price(24),
    });
    out.push({
      id: 'obs_mat_argamassa_vidro',
      tipo: 'Item Especial',
      especificacao: 'Argamassa branca especial para tijolo de vidro (saco 20 kg)',
      unidadeCompra: 'saco 20 kg',
      quantidade: Math.max(1, Math.ceil(qtdBlocos / 28)),
      precoUnitario: 58,
    });
    out.push({
      id: 'obs_mat_espacador_vidro',
      tipo: 'Item Especial',
      especificacao: 'Espaçadores plásticos para assentamento de tijolo de vidro',
      unidadeCompra: 'pct',
      quantidade: Math.max(1, Math.ceil(qtdBlocos / 25)),
      precoUnitario: 22,
    });
  }

  // Balcão / bancada / pia de vidro
  if (
    /(balcao|bancada|pia|tampo)[\s\w]{0,18}vidro/.test(text) ||
    /vidro[\s\w]{0,18}(balcao|bancada|pia|lavatorio)/.test(text)
  ) {
    out.push({
      id: 'obs_mat_bancada_vidro',
      tipo: 'Item Especial',
      especificacao: 'Bancada de vidro temperado (com furação para cuba e torneira)',
      unidadeCompra: 'un',
      quantidade: 1,
      precoUnitario: price(890),
    });
    out.push({
      id: 'obs_mat_cuba_vidro',
      tipo: 'Item Especial',
      especificacao: 'Cuba para lavatório / pia com válvula e sifão',
      unidadeCompra: 'kit',
      quantidade: 1,
      precoUnitario: price(340),
    });
    out.push({
      id: 'obs_mat_suporte_bancada',
      tipo: 'Item Especial',
      especificacao: 'Suportes / mãos francesas reforçadas em inox ou aço preto',
      unidadeCompra: 'par',
      quantidade: 1,
      precoUnitario: price(110),
    });
  }

  // Box de vidro / blindex (evita duplicar se já pediu meia parede de tijolo de vidro sem porta)
  if (/box\s*(de\s*)?(vidro|blindex|temperado|acrilico)/.test(text) || /blindex/.test(text)) {
    out.push({
      id: 'obs_mat_box_vidro',
      tipo: 'Item Especial',
      especificacao: 'Box de vidro temperado 8 mm com kit trilho/ferragens',
      unidadeCompra: 'kit',
      quantidade: 1,
      precoUnitario: price(1180),
    });
  }

  // Nicho embutido
  if (/nicho\s*(embutido|box|banheiro|iluminado)?/.test(text)) {
    out.push({
      id: 'obs_mat_nicho',
      tipo: 'Item Especial',
      especificacao: 'Nicho embutido em porcelanato ou pedra (30×60 cm)',
      unidadeCompra: 'un',
      quantidade: 1,
      precoUnitario: price(280),
    });
  }

  // Espelho sob medida
  if (/\bespelho\b/.test(text)) {
    out.push({
      id: 'obs_mat_espelho',
      tipo: 'Item Especial',
      especificacao: 'Espelho lapidado sob medida com kit de fixação',
      unidadeCompra: 'un',
      quantidade: 1,
      precoUnitario: price(420),
    });
  }

  // Fita de LED / iluminação embutida / sanca iluminada
  if (/\b(fita\s*de\s*led|led|retroiluminad[oa])\b/.test(text)) {
    out.push({
      id: 'obs_mat_fita_led',
      tipo: 'Item Especial',
      especificacao: 'Fita de LED 3000K + fonte driver 12V e perfil alumínio',
      unidadeCompra: 'kit 5 m',
      quantidade: 1,
      precoUnitario: price(145),
    });
  }

  // Painel ripado / ripado de madeira
  if (/ripad[oa]/.test(text)) {
    out.push({
      id: 'obs_mat_painel_ripado',
      tipo: 'Item Especial',
      especificacao: 'Painel ripado em MDF / madeira freijó ou laminado',
      unidadeCompra: 'm²',
      quantidade: Math.max(2, Math.round(areaPiso * 0.4)),
      precoUnitario: price(240),
    });
  }

  // Forro de gesso / drywall / sanca
  if (/\b(gesso|drywall|sanca|rebaixo)\b/.test(text)) {
    out.push({
      id: 'obs_mat_forro_gesso',
      tipo: 'Item Especial',
      especificacao: 'Forro de gesso / drywall acartonado com perfis e massa',
      unidadeCompra: 'm²',
      quantidade: Math.max(2, Math.ceil(areaPiso)),
      precoUnitario: price(95),
    });
  }

  // Bancada de mármore / granito / quartzo
  if (/(bancada|balcao|pia|soleira)[\s\w]{0,18}(marmore|granito|quartzo)/.test(text)) {
    out.push({
      id: 'obs_mat_bancada_pedra',
      tipo: 'Item Especial',
      especificacao: 'Bancada / soleira em mármore, granito ou quartzo sob medida',
      unidadeCompra: 'm linear',
      quantidade: 2,
      precoUnitario: price(680),
    });
  }

  // Chuveiro / ducha nova
  if (/\b(chuveiro|ducha)\b/.test(text)) {
    out.push({
      id: 'obs_mat_ducha',
      tipo: 'Item Especial',
      especificacao: 'Chuveiro / ducha com registro e acabamento',
      unidadeCompra: 'un',
      quantidade: 1,
      precoUnitario: price(290),
    });
  }

  return out;
}

/**
 * Mescla novos itens detectados com itens existentes preservando
 * edições manuais de preço/quantidade feitas pelo profissional.
 */
export function mergeSpecialMaterials(
  existing: ItemMaterialEspecialObservacao[],
  incoming: ItemMaterialEspecialObservacao[]
): ItemMaterialEspecialObservacao[] {
  const byKey = new Map<string, ItemMaterialEspecialObservacao>();
  for (const it of existing) {
    byKey.set(it.id || norm(it.especificacao), it);
  }
  const merged = [...existing];
  for (const item of incoming) {
    const idKey = item.id;
    const nameKey = norm(item.especificacao);
    const alreadyExists =
      byKey.has(idKey) ||
      merged.some(
        (m) =>
          m.id === idKey ||
          norm(m.especificacao) === nameKey ||
          (nameKey.length >= 12 &&
            (norm(m.especificacao).includes(nameKey.slice(0, 14)) ||
              nameKey.includes(norm(m.especificacao).slice(0, 14))))
      );
    if (!alreadyExists) {
      merged.push(item);
      byKey.set(idKey, item);
    }
  }
  return merged;
}
