import type {
  ConfiguracoesProfissional,
  DespesaObra,
  EntradasOrcamento,
  ItemMaoObraCalculado,
  ItemMaterialCalculado,
  MaterialPreco,
  PadraoAcabamento,
  ResultadoCalculo,
  TipoServico,
} from '../types/domain';
import { DEFAULT_DIARIAS, DEFAULT_MATERIAIS } from '../types/domain';

const MULTIPLICADOR_ACABAMENTO: Record<PadraoAcabamento, number> = {
  'Econômico': 0.88,
  'Médio': 1.0,
  'Alto': 1.32,
};

function getMaterialPrice(
  lista: MaterialPreco[],
  id: string,
  fallbackId?: string
): MaterialPreco {
  const found =
    lista.find((m) => m.id === id) ||
    (fallbackId ? lista.find((m) => m.id === fallbackId) : undefined) ||
    DEFAULT_MATERIAIS.find((m) => m.id === id) ||
    DEFAULT_MATERIAIS[0];
  return found;
}

function getDiaria(config: ConfiguracoesProfissional, funcao: string): number {
  const found =
    config.diariasFuncoes.find((d) => d.funcao === funcao) ||
    DEFAULT_DIARIAS.find((d) => d.funcao === funcao);
  return found ? Number(found.valorDiaria) || 0 : 200;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Converte litros necessários em latas de 18 L e galões de 3,6 L
 * escolhendo a combinação fechada mais econômica.
 */
function calcularLatasEGaloes(
  litrosComPerda: number,
  preco18: number,
  preco36: number
): { latas18: number; galoes36: number; totalLitrosComprados: number; custo: number; detalhe: string } {
  if (litrosComPerda <= 0) {
    return { latas18: 0, galoes36: 0, totalLitrosComprados: 0, custo: 0, detalhe: '0 emb.' };
  }
  const latasInteiras = Math.floor(litrosComPerda / 18);
  const resto = litrosComPerda - latasInteiras * 18;
  const galoesParaResto = resto > 0.001 ? Math.ceil(resto / 3.6) : 0;

  const opcaoMistaLatas = latasInteiras;
  const opcaoMistaGaloes = galoesParaResto;
  const custoMisto = opcaoMistaLatas * preco18 + opcaoMistaGaloes * preco36;

  const opcaoSoLata = Math.ceil(litrosComPerda / 18);
  const custoSoLata = opcaoSoLata * preco18;

  let latas18 = opcaoMistaLatas;
  let galoes36 = opcaoMistaGaloes;
  let custo = custoMisto;

  if (custoSoLata <= custoMisto) {
    latas18 = opcaoSoLata;
    galoes36 = 0;
    custo = custoSoLata;
  }

  const partes: string[] = [];
  if (latas18 > 0) partes.push(`${latas18} lata${latas18 > 1 ? 's' : ''} 18 L`);
  if (galoes36 > 0) partes.push(`${galoes36} gal${galoes36 > 1 ? 'ões' : 'ão'} 3,6 L`);
  const totalLitrosComprados = round2(latas18 * 18 + galoes36 * 3.6);

  return {
    latas18,
    galoes36,
    totalLitrosComprados,
    custo: round2(custo),
    detalhe: `${partes.join(' + ')} (${totalLitrosComprados.toFixed(1).replace('.', ',')} L)`,
  };
}

export function getDefaultEntradas(tipoServico: TipoServico = 'Pintura'): EntradasOrcamento {
  return {
    titulo: tipoServico === 'Pequenos Reparos' ? 'Reparo Rápido' : `${tipoServico} Residencial`,
    tipoServico,
    padraoAcabamento: 'Médio',
    largura: 4.0,
    comprimento: 5.0,
    peDireito: 2.8,
    paginacaoPiso: 'reta',
    perdaDiagonalPct: 18,
    incluirPintura: tipoServico === 'Pintura' || tipoServico === 'Reforma' || tipoServico === 'Construção',
    incluirPiso: tipoServico === 'Reforma' || tipoServico === 'Construção',
    incluirAlvenaria: tipoServico === 'Construção',
    incluirEletricaHidraulica: tipoServico === 'Reforma' || tipoServico === 'Construção' || tipoServico === 'Pequenos Reparos',
    areaParedeManual: null,
    m2PorCaixaPiso: 2.0,
    demaoTinta: 2,
    deslocamentoCombustivel: tipoServico === 'Pequenos Reparos' ? 45 : 120,
    alimentacao: tipoServico === 'Pequenos Reparos' ? 35 : 90,
    aluguelEquipamento: tipoServico === 'Construção' ? 320 : tipoServico === 'Reforma' ? 180 : 0,
    cacambaEntulho: tipoServico === 'Construção' ? 450 : tipoServico === 'Reforma' ? 380 : 0,
    diasVisitasExtras: tipoServico === 'Pequenos Reparos' ? 0 : 1,
    diasSecagemExtras: null,
    margemLucroPct: 25,
    observacoes: '',
    estiloVisualIA: 'moderno, limpo, iluminação natural, acabamento impecável brasileiro',
    ambienteLocal: tipoServico === 'Construção' ? 'fachada' : 'sala',
    coresTinta: [
      {
        id: 'cor_principal',
        rotulo: 'Cor Principal',
        corTonalidade: 'Branco Neve Acetinado',
        areaM2: null,
      },
    ],
    aberturas: [],
    excluirFerramentasEquipe: false,
    corRejunte: 'Bege Claro / Corda',
  };
}

export function calcularOrcamento(
  entradas: EntradasOrcamento,
  config: ConfiguracoesProfissional
): ResultadoCalculo {
  const largura = Math.max(0.5, Number(entradas.largura) || 0);
  const comprimento = Math.max(0.5, Number(entradas.comprimento) || 0);
  const peDireito = Math.max(1.8, Number(entradas.peDireito) || 2.8);
  const multAcab = MULTIPLICADOR_ACABAMENTO[entradas.padraoAcabamento] ?? 1.0;

  const areaPiso = round2(largura * comprimento);
  const perimetro = 2 * (largura + comprimento);
  const areaParedesBruta = round2(perimetro * peDireito);
  const aberturas = Array.isArray(entradas.aberturas) ? entradas.aberturas : [];
  const areaAberturas = round2(
    aberturas.reduce((acc, ab) => {
      const aw = Math.max(0, Number(ab.largura) || 0);
      const ah = Math.max(0, Number(ab.altura) || 0);
      const aq = Math.max(1, Math.floor(Number(ab.quantidade) || 1));
      return acc + aw * ah * aq;
    }, 0)
  );
  const areaParedesLiquida =
    entradas.areaParedeManual && entradas.areaParedeManual > 0
      ? round2(Math.max(0, entradas.areaParedeManual))
      : aberturas.length > 0
        ? round2(Math.max(0, areaParedesBruta - areaAberturas))
        : round2(Math.max(areaParedesBruta * 0.88, areaParedesBruta - 3.6));
  const areaTeto = areaPiso;
  const areaPinturaTotal = round2(
    areaParedesLiquida + (entradas.tipoServico === 'Pequenos Reparos' ? 0 : areaTeto * 0.7)
  );

  const materiais: ItemMaterialCalculado[] = [];
  const precos = config.precosMateriais.length > 0 ? config.precosMateriais : DEFAULT_MATERIAIS;
  const excluirFerramentas = Boolean(entradas.excluirFerramentasEquipe);

  // 1. PINTURA MULTI-CORES + KIT AUTOMÁTICO (10% perda técnica obrigatória)
  if (entradas.incluirPintura || entradas.tipoServico === 'Pintura') {
    const perdaPintura = 10;
    const demaosPadrao = Math.max(1, Math.min(4, Number(entradas.demaoTinta) || 2));
    const areaRef =
      entradas.tipoServico === 'Pequenos Reparos'
        ? Math.max(8, areaParedesLiquida * 0.4)
        : areaPinturaTotal;

    const coresRaw = Array.isArray(entradas.coresTinta) && entradas.coresTinta.length > 0
      ? entradas.coresTinta
      : [
          {
            id: 'cor_principal',
            rotulo: 'Cor Principal',
            corTonalidade: 'Tinta acrílica fosca',
            areaM2: null,
          },
        ];

    const explicitTotal = coresRaw.reduce(
      (acc, c) => acc + (c.areaM2 && Number(c.areaM2) > 0 ? Number(c.areaM2) : 0),
      0
    );
    const autoCount = coresRaw.filter((c) => !(c.areaM2 && Number(c.areaM2) > 0)).length;
    const areaRestantePorCor =
      autoCount > 0 ? round2(Math.max(0, areaRef - explicitTotal) / autoCount) : 0;

    const matTinta18 = getMaterialPrice(precos, 'tinta_18l');
    const matTinta36 = getMaterialPrice(precos, 'tinta_36l');
    let areaTotalPintadaEfetiva = 0;

    coresRaw.forEach((corItem, idx) => {
      const areaCor =
        corItem.areaM2 && Number(corItem.areaM2) > 0
          ? round2(Number(corItem.areaM2))
          : areaRestantePorCor;
      if (areaCor <= 0) return;

      areaTotalPintadaEfetiva += areaCor;
      const demaosCor = Math.max(
        1,
        Math.min(4, Number(corItem.demaos) || demaosPadrao)
      );
      const litrosBase = (areaCor * demaosCor) / 10;
      const litrosComPerda = litrosBase * (1 + perdaPintura / 100);
      const tintaComb = calcularLatasEGaloes(
        litrosComPerda,
        matTinta18.precoUnitario * multAcab,
        matTinta36.precoUnitario * multAcab
      );
      const rotuloLimpo = (corItem.rotulo || `Cor ${idx + 1}`).trim();
      const tonalidadeLimpa = (corItem.corTonalidade || 'Tonalidade padrão').trim();
      materiais.push({
        id: `tinta_${corItem.id || idx}`,
        tipo: 'Pintura',
        especificacao: `${rotuloLimpo}: ${tonalidadeLimpa} (${areaCor.toFixed(1).replace('.', ',')} m², ${demaosCor} demãos)`,
        unidadeCompra: 'Lata 18 L / Galão 3,6 L',
        consumoBase: round2(litrosBase),
        unidadeBase: 'L',
        perdaPct: perdaPintura,
        consumoComPerda: round2(litrosComPerda),
        quantidadeEmbalagens: tintaComb.latas18 + tintaComb.galoes36,
        detalheEmbalagens: tintaComb.detalhe,
        precoUnitarioRef: round2(matTinta18.precoUnitario * multAcab),
        custoTotal: tintaComb.custo,
      });
    });

    const areaBasePrep = Math.max(areaRef, areaTotalPintadaEfetiva);

    // Massa corrida (10% perda)
    const baldesMassaBase = areaBasePrep / 28;
    const baldesMassaComPerda = baldesMassaBase * (1 + perdaPintura / 100);
    const qtdBaldesMassa = Math.max(1, Math.ceil(baldesMassaComPerda));
    const matMassa = getMaterialPrice(precos, 'massa_corrida');
    const precoMassa = round2(matMassa.precoUnitario * multAcab);
    materiais.push({
      id: 'massa_corrida',
      tipo: 'Preparação',
      especificacao: 'Massa corrida PVA (balde 18 L / 25 kg)',
      unidadeCompra: 'Balde 18 L',
      consumoBase: round2(baldesMassaBase),
      unidadeBase: 'baldes',
      perdaPct: perdaPintura,
      consumoComPerda: round2(baldesMassaComPerda),
      quantidadeEmbalagens: qtdBaldesMassa,
      detalheEmbalagens: `${qtdBaldesMassa} balde${qtdBaldesMassa > 1 ? 's' : ''} 18 L`,
      precoUnitarioRef: precoMassa,
      custoTotal: round2(qtdBaldesMassa * precoMassa),
    });

    // Selador acrílico (10% perda)
    if (entradas.tipoServico !== 'Pequenos Reparos') {
      const litrosSeladorBase = areaBasePrep / 5.5;
      const litrosSeladorPerda = litrosSeladorBase * (1 + perdaPintura / 100);
      const matSel18 = getMaterialPrice(precos, 'selador');
      const matSel36 = getMaterialPrice(precos, 'selador_36l');
      const selComb = calcularLatasEGaloes(
        litrosSeladorPerda,
        matSel18.precoUnitario * multAcab,
        matSel36.precoUnitario * multAcab
      );
      materiais.push({
        id: 'selador_acrilico',
        tipo: 'Preparação',
        especificacao: 'Selador acrílico pigmentado',
        unidadeCompra: 'Lata 18 L / Galão 3,6 L',
        consumoBase: round2(litrosSeladorBase),
        unidadeBase: 'L',
        perdaPct: perdaPintura,
        consumoComPerda: round2(litrosSeladorPerda),
        quantidadeEmbalagens: selComb.latas18 + selComb.galoes36,
        detalheEmbalagens: selComb.detalhe,
        precoUnitarioRef: round2(matSel18.precoUnitario * multAcab),
        custoTotal: selComb.custo,
      });
    }

    // Kit automático de consumíveis de pintura (sempre incluídos)
    const qtdLixa120 = Math.max(4, Math.ceil((areaBasePrep / 10) * 1.1));
    const qtdLixa220 = Math.max(4, Math.ceil((areaBasePrep / 12) * 1.1));
    const qtdFitaCrepe = Math.max(2, Math.ceil(perimetro / 14));
    const qtdLona = Math.max(1, Math.ceil(areaPiso / 16));

    materiais.push(
      {
        id: 'kit_lixa_120',
        tipo: 'Acessório Pintura',
        especificacao: 'Lixa para parede grão 120',
        unidadeCompra: 'Folha',
        consumoBase: Math.max(3, Math.ceil(areaBasePrep / 10)),
        unidadeBase: 'fls',
        perdaPct: 10,
        consumoComPerda: qtdLixa120,
        quantidadeEmbalagens: qtdLixa120,
        detalheEmbalagens: `${qtdLixa120} folhas`,
        precoUnitarioRef: 3.5,
        custoTotal: round2(qtdLixa120 * 3.5),
      },
      {
        id: 'kit_lixa_220',
        tipo: 'Acessório Pintura',
        especificacao: 'Lixa para parede grão 220 (acabamento fino)',
        unidadeCompra: 'Folha',
        consumoBase: Math.max(3, Math.ceil(areaBasePrep / 12)),
        unidadeBase: 'fls',
        perdaPct: 10,
        consumoComPerda: qtdLixa220,
        quantidadeEmbalagens: qtdLixa220,
        detalheEmbalagens: `${qtdLixa220} folhas`,
        precoUnitarioRef: 3.8,
        custoTotal: round2(qtdLixa220 * 3.8),
      },
      {
        id: 'kit_fita_crepe',
        tipo: 'Acessório Pintura',
        especificacao: 'Fita crepe larga (48 mm × 50 m)',
        unidadeCompra: 'Rolo',
        consumoBase: Math.max(2, Math.ceil(perimetro / 16)),
        unidadeBase: 'rolos',
        perdaPct: 10,
        consumoComPerda: qtdFitaCrepe,
        quantidadeEmbalagens: qtdFitaCrepe,
        detalheEmbalagens: `${qtdFitaCrepe} rolo${qtdFitaCrepe > 1 ? 's' : ''}`,
        precoUnitarioRef: 18.9,
        custoTotal: round2(qtdFitaCrepe * 18.9),
      },
      {
        id: 'kit_lona_plastica',
        tipo: 'Acessório Pintura',
        especificacao: 'Lona plástica protetora para piso e móveis (4×4 m)',
        unidadeCompra: 'Unidade',
        consumoBase: qtdLona,
        unidadeBase: 'un',
        perdaPct: 0,
        consumoComPerda: qtdLona,
        quantidadeEmbalagens: qtdLona,
        detalheEmbalagens: `${qtdLona} unidade${qtdLona > 1 ? 's' : ''}`,
        precoUnitarioRef: 24.0,
        custoTotal: round2(qtdLona * 24.0),
      }
    );

    // Ferramentas reutilizáveis (excluídas se a equipe já possuir)
    if (!excluirFerramentas) {
      const qtdRolos = Math.max(1, Math.ceil(areaBasePrep / 80));
      const qtdTrinchas = Math.max(1, Math.ceil(areaBasePrep / 100));
      materiais.push(
        {
          id: 'kit_rolo_23cm',
          tipo: 'Ferramenta Pintura',
          especificacao: 'Rolo de lã anti-respingo (23 cm)',
          unidadeCompra: 'Unidade',
          consumoBase: qtdRolos,
          unidadeBase: 'un',
          perdaPct: 0,
          consumoComPerda: qtdRolos,
          quantidadeEmbalagens: qtdRolos,
          detalheEmbalagens: `${qtdRolos} un`,
          precoUnitarioRef: 34.9,
          custoTotal: round2(qtdRolos * 34.9),
        },
        {
          id: 'kit_suporte_rolo',
          tipo: 'Ferramenta Pintura',
          especificacao: 'Suporte / Garfo para rolo (23 cm)',
          unidadeCompra: 'Unidade',
          consumoBase: 1,
          unidadeBase: 'un',
          perdaPct: 0,
          consumoComPerda: 1,
          quantidadeEmbalagens: 1,
          detalheEmbalagens: '1 un',
          precoUnitarioRef: 22.0,
          custoTotal: 22.0,
        },
        {
          id: 'kit_trincha_2pol',
          tipo: 'Ferramenta Pintura',
          especificacao: 'Pincel / Trincha (2 polegadas) para recortes',
          unidadeCompra: 'Unidade',
          consumoBase: qtdTrinchas,
          unidadeBase: 'un',
          perdaPct: 0,
          consumoComPerda: qtdTrinchas,
          quantidadeEmbalagens: qtdTrinchas,
          detalheEmbalagens: `${qtdTrinchas} un`,
          precoUnitarioRef: 16.5,
          custoTotal: round2(qtdTrinchas * 16.5),
        },
        {
          id: 'kit_bandeja_pintura',
          tipo: 'Ferramenta Pintura',
          especificacao: 'Bandeja de pintura grande (23 cm)',
          unidadeCompra: 'Unidade',
          consumoBase: 1,
          unidadeBase: 'un',
          perdaPct: 0,
          consumoComPerda: 1,
          quantidadeEmbalagens: 1,
          detalheEmbalagens: '1 un',
          precoUnitarioRef: 19.9,
          custoTotal: 19.9,
        }
      );
    }
  }

  // 2. PISO / PORCELANATO + KIT DE ASSENTAMENTO (10% reta, 15% a 20% diagonal)
  if (entradas.incluirPiso) {
    const perdaPiso =
      entradas.paginacaoPiso === 'diagonal'
        ? Math.min(20, Math.max(15, Number(entradas.perdaDiagonalPct) || 18))
        : 10;
    const m2PorCaixa = Math.max(0.5, Number(entradas.m2PorCaixaPiso) || 2.0);
    const m2ComPerda = areaPiso * (1 + perdaPiso / 100);
    const caixas = Math.max(1, Math.ceil(m2ComPerda / m2PorCaixa));
    const matPiso = getMaterialPrice(precos, 'porcelanato');
    const precoCaixa = round2(matPiso.precoUnitario * multAcab);

    materiais.push({
      id: 'porcelanato',
      tipo: 'Revestimento',
      especificacao: `Porcelanato acetinado — paginação ${entradas.paginacaoPiso} (caixa ${m2PorCaixa.toFixed(2).replace('.', ',')} m²)`,
      unidadeCompra: 'Caixa fechada',
      consumoBase: areaPiso,
      unidadeBase: 'm²',
      perdaPct: perdaPiso,
      consumoComPerda: round2(m2ComPerda),
      quantidadeEmbalagens: caixas,
      detalheEmbalagens: `${caixas} caixa${caixas > 1 ? 's' : ''} (${round2(caixas * m2PorCaixa).toFixed(2).replace('.', ',')} m²)`,
      precoUnitarioRef: precoCaixa,
      custoTotal: round2(caixas * precoCaixa),
    });

    // Argamassa AC-II (10% perda, ~4,5 m² por saco 20 kg)
    const sacosArgBase = areaPiso / 4.5;
    const sacosArgPerda = sacosArgBase * 1.1;
    const qtdSacosArg = Math.max(1, Math.ceil(sacosArgPerda));
    const matArg = getMaterialPrice(precos, 'argamassa');
    const precoArg = round2(matArg.precoUnitario * multAcab);
    materiais.push({
      id: 'argamassa',
      tipo: 'Revestimento',
      especificacao: 'Argamassa colante AC-II (saco 20 kg)',
      unidadeCompra: 'Saco 20 kg',
      consumoBase: round2(sacosArgBase),
      unidadeBase: 'sacos',
      perdaPct: 10,
      consumoComPerda: round2(sacosArgPerda),
      quantidadeEmbalagens: qtdSacosArg,
      detalheEmbalagens: `${qtdSacosArg} saco${qtdSacosArg > 1 ? 's' : ''} 20 kg`,
      precoUnitarioRef: precoArg,
      custoTotal: round2(qtdSacosArg * precoArg),
    });

    // Rejunte com cor escolhida (~0,45 kg/m² -> pacotes 1 kg)
    const corRejunte = (entradas.corRejunte || 'Bege Claro / Corda').trim();
    const kgRejunteBase = areaPiso * 0.45;
    const kgRejuntePerda = kgRejunteBase * 1.1;
    const qtdPacotesRejunte = Math.max(1, Math.ceil(kgRejuntePerda));
    materiais.push({
      id: 'kit_rejunte',
      tipo: 'Revestimento',
      especificacao: `Rejunte flexível — cor ${corRejunte} (pacote 1 kg)`,
      unidadeCompra: 'Pacote 1 kg',
      consumoBase: round2(kgRejunteBase),
      unidadeBase: 'kg',
      perdaPct: 10,
      consumoComPerda: round2(kgRejuntePerda),
      quantidadeEmbalagens: qtdPacotesRejunte,
      detalheEmbalagens: `${qtdPacotesRejunte} pct 1 kg`,
      precoUnitarioRef: 16.5,
      custoTotal: round2(qtdPacotesRejunte * 16.5),
    });

    // Espaçadores niveladores (~12 clipes/m² -> pacotes 100 un)
    const pctEspacadores = Math.max(1, Math.ceil((areaPiso * 12 * 1.1) / 100));
    materiais.push({
      id: 'kit_espacadores',
      tipo: 'Acessório Piso',
      especificacao: 'Espaçadores niveladores de piso (pacote 100 un)',
      unidadeCompra: 'Pacote 100 un',
      consumoBase: Math.ceil(areaPiso * 12),
      unidadeBase: 'un',
      perdaPct: 10,
      consumoComPerda: pctEspacadores * 100,
      quantidadeEmbalagens: pctEspacadores,
      detalheEmbalagens: `${pctEspacadores} pct (100 un)`,
      precoUnitarioRef: 26.0,
      custoTotal: round2(pctEspacadores * 26.0),
    });

    // Cunhas niveladoras (ferramenta reutilizável)
    if (!excluirFerramentas) {
      const pctCunhas = Math.max(1, Math.ceil(areaPiso / 20));
      materiais.push({
        id: 'kit_cunhas',
        tipo: 'Ferramenta Piso',
        especificacao: 'Cunhas niveladoras reutilizáveis (pacote 50 un)',
        unidadeCompra: 'Pacote 50 un',
        consumoBase: pctCunhas,
        unidadeBase: 'pct',
        perdaPct: 0,
        consumoComPerda: pctCunhas,
        quantidadeEmbalagens: pctCunhas,
        detalheEmbalagens: `${pctCunhas} pct (50 un)`,
        precoUnitarioRef: 32.0,
        custoTotal: round2(pctCunhas * 32.0),
      });
    }
  }

  // 3. ALVENARIA / CONSTRUÇÃO COMPLETA (12% perda técnica obrigatória)
  if (entradas.incluirAlvenaria) {
    const perdaAlvenaria = 12;
    const areaAlvenaria = areaParedesLiquida;

    // Tijolo baiano (~33 un/m²)
    const tijolosBase = areaAlvenaria * 33;
    const tijolosPerda = tijolosBase * (1 + perdaAlvenaria / 100);
    const qtdTijolos = Math.max(50, Math.ceil(tijolosPerda / 50) * 50);
    const matTijolo = getMaterialPrice(precos, 'tijolo');
    materiais.push({
      id: 'tijolo',
      tipo: 'Alvenaria',
      especificacao: 'Tijolo cerâmico / Bloco 9×14×19 cm (lote fechado)',
      unidadeCompra: 'Unidade (lotes de 50)',
      consumoBase: round2(tijolosBase),
      unidadeBase: 'un',
      perdaPct: perdaAlvenaria,
      consumoComPerda: round2(tijolosPerda),
      quantidadeEmbalagens: qtdTijolos,
      detalheEmbalagens: `${qtdTijolos} un`,
      precoUnitarioRef: matTijolo.precoUnitario,
      custoTotal: round2(qtdTijolos * matTijolo.precoUnitario),
    });

    // Cimento 50 kg (12% perda)
    const sacosCimBase = areaAlvenaria * 0.22 + (entradas.incluirPiso ? areaPiso * 0.14 : 0);
    const sacosCimPerda = sacosCimBase * (1 + perdaAlvenaria / 100);
    const qtdCimento = Math.max(1, Math.ceil(sacosCimPerda));
    const matCimento = getMaterialPrice(precos, 'cimento_50kg');
    materiais.push({
      id: 'cimento_50kg',
      tipo: 'Alvenaria',
      especificacao: 'Cimento CP-II (saco 50 kg)',
      unidadeCompra: 'Saco 50 kg',
      consumoBase: round2(sacosCimBase),
      unidadeBase: 'sacos',
      perdaPct: perdaAlvenaria,
      consumoComPerda: round2(sacosCimPerda),
      quantidadeEmbalagens: qtdCimento,
      detalheEmbalagens: `${qtdCimento} saco${qtdCimento > 1 ? 's' : ''} 50 kg`,
      precoUnitarioRef: matCimento.precoUnitario,
      custoTotal: round2(qtdCimento * matCimento.precoUnitario),
    });

    // Areia média (12% perda)
    const m3AreiaBase = areaAlvenaria * 0.045 + (entradas.incluirPiso ? areaPiso * 0.025 : 0);
    const m3AreiaPerda = m3AreiaBase * (1 + perdaAlvenaria / 100);
    const qtdAreia = Math.max(1, Math.ceil(m3AreiaPerda));
    const matAreia = getMaterialPrice(precos, 'areia');
    materiais.push({
      id: 'areia',
      tipo: 'Alvenaria',
      especificacao: 'Areia média lavada',
      unidadeCompra: 'm³ fechado',
      consumoBase: round2(m3AreiaBase),
      unidadeBase: 'm³',
      perdaPct: perdaAlvenaria,
      consumoComPerda: round2(m3AreiaPerda),
      quantidadeEmbalagens: qtdAreia,
      detalheEmbalagens: `${qtdAreia} m³`,
      precoUnitarioRef: matAreia.precoUnitario,
      custoTotal: round2(qtdAreia * matAreia.precoUnitario),
    });

    // Brita nº 1 (12% perda)
    const m3BritaBase = Math.max(0.4, areaPiso * 0.05);
    const m3BritaPerda = m3BritaBase * (1 + perdaAlvenaria / 100);
    const qtdBrita = Math.max(1, Math.ceil(m3BritaPerda));
    materiais.push({
      id: 'kit_brita',
      tipo: 'Alvenaria',
      especificacao: 'Brita nº 1 (pedra britada para concreto)',
      unidadeCompra: 'm³ fechado',
      consumoBase: round2(m3BritaBase),
      unidadeBase: 'm³',
      perdaPct: perdaAlvenaria,
      consumoComPerda: round2(m3BritaPerda),
      quantidadeEmbalagens: qtdBrita,
      detalheEmbalagens: `${qtdBrita} m³`,
      precoUnitarioRef: 165.0,
      custoTotal: round2(qtdBrita * 165.0),
    });

    // Cal hidratada (sacos 20 kg)
    const sacosCalBase = Math.max(1, areaAlvenaria * 0.12);
    const sacosCalPerda = sacosCalBase * (1 + perdaAlvenaria / 100);
    const qtdCal = Math.max(1, Math.ceil(sacosCalPerda));
    materiais.push({
      id: 'kit_cal',
      tipo: 'Alvenaria',
      especificacao: 'Cal hidratada CH-I (saco 20 kg)',
      unidadeCompra: 'Saco 20 kg',
      consumoBase: round2(sacosCalBase),
      unidadeBase: 'sacos',
      perdaPct: perdaAlvenaria,
      consumoComPerda: round2(sacosCalPerda),
      quantidadeEmbalagens: qtdCal,
      detalheEmbalagens: `${qtdCal} saco${qtdCal > 1 ? 's' : ''} 20 kg`,
      precoUnitarioRef: 21.5,
      custoTotal: round2(qtdCal * 21.5),
    });

    // Vergalhões / Treliças (barras de 12 m)
    const barrasAcoBase = Math.max(2, (perimetro * 1.4) / 12);
    const qtdBarrasAco = Math.max(2, Math.ceil(barrasAcoBase * (1 + perdaAlvenaria / 100)));
    materiais.push({
      id: 'kit_vergalhoes',
      tipo: 'Estrutura',
      especificacao: 'Vergalhões CA-50 8 mm / Treliça (barra 12 m)',
      unidadeCompra: 'Barra 12 m',
      consumoBase: round2(barrasAcoBase),
      unidadeBase: 'barras',
      perdaPct: perdaAlvenaria,
      consumoComPerda: qtdBarrasAco,
      quantidadeEmbalagens: qtdBarrasAco,
      detalheEmbalagens: `${qtdBarrasAco} barra${qtdBarrasAco > 1 ? 's' : ''} 12 m`,
      precoUnitarioRef: 48.0,
      custoTotal: round2(qtdBarrasAco * 48.0),
    });

    // Arame recozido nº 18 (kg)
    const kgArame = Math.max(1, Math.ceil(qtdBarrasAco * 0.35));
    materiais.push({
      id: 'kit_arame_recozido',
      tipo: 'Estrutura',
      especificacao: 'Arame recozido nº 18 (rolo 1 kg)',
      unidadeCompra: 'kg',
      consumoBase: kgArame,
      unidadeBase: 'kg',
      perdaPct: 10,
      consumoComPerda: kgArame,
      quantidadeEmbalagens: kgArame,
      detalheEmbalagens: `${kgArame} kg`,
      precoUnitarioRef: 24.0,
      custoTotal: round2(kgArame * 24.0),
    });
  }

  // 3.5. ESQUADRIAS / PORTAS, JANELAS E ABERTURAS (descontadas da área de parede)
  aberturas.forEach((ab, idx) => {
    const aw = Math.max(0.2, Number(ab.largura) || 0.8);
    const ah = Math.max(0.2, Number(ab.altura) || 2.1);
    const aq = Math.max(1, Math.floor(Number(ab.quantidade) || 1));
    const corLabel = (ab.cor || 'Padrão').trim();
    const baseByType: Record<string, number> = {
      'Porta interna': 420,
      'Porta de entrada': 1150,
      'Janela de correr': 780,
      Basculante: 340,
      Vitraux: 290,
    };
    const matMult: Record<string, number> = {
      'Alumínio Preto': 1.15,
      'Madeira Maciça': 1.35,
      'Blindex/Vidro Temperado': 1.25,
      'PVC Branco': 1.1,
    };
    const unitPrice = round2(
      (baseByType[ab.tipo] || 500) * (matMult[ab.materialEstilo] || 1) * multAcab
    );
    materiais.push({
      id: `abertura_${ab.id || idx}`,
      tipo: 'Esquadria',
      especificacao: `${ab.tipo} ${aw.toFixed(2).replace('.', ',')}×${ah.toFixed(2).replace('.', ',')} m — ${ab.materialEstilo}, cor ${corLabel}`,
      unidadeCompra: 'Unidade',
      consumoBase: aq,
      unidadeBase: 'un',
      perdaPct: 0,
      consumoComPerda: aq,
      quantidadeEmbalagens: aq,
      detalheEmbalagens: `${aq} un (${round2(aw * ah * aq).toFixed(2).replace('.', ',')} m²)`,
      precoUnitarioRef: unitPrice,
      custoTotal: round2(aq * unitPrice),
    });
  });

  // 4. FIOS E CANOS (10% perda técnica obrigatória)
  if (entradas.incluirEletricaHidraulica) {
    const perdaInfra = 10;
    const metrosFioBase = entradas.tipoServico === 'Pequenos Reparos' ? 18 : Math.max(35, perimetro * 3.2);
    const metrosFioPerda = metrosFioBase * (1 + perdaInfra / 100);
    const rolosFio = Math.max(1, Math.ceil(metrosFioPerda / 100));
    const matFio = getMaterialPrice(precos, 'fio_cabo');
    materiais.push({
      id: 'fio_cabo',
      tipo: 'Elétrica',
      especificacao: 'Fio elétrico flexível 2,5 mm² (rolo 100 m)',
      unidadeCompra: 'Rolo 100 m',
      consumoBase: round2(metrosFioBase),
      unidadeBase: 'm',
      perdaPct: perdaInfra,
      consumoComPerda: round2(metrosFioPerda),
      quantidadeEmbalagens: rolosFio,
      detalheEmbalagens: `${rolosFio} rolo${rolosFio > 1 ? 's' : ''} 100 m`,
      precoUnitarioRef: matFio.precoUnitario,
      custoTotal: round2(rolosFio * matFio.precoUnitario),
    });

    const metrosCanoBase = entradas.tipoServico === 'Pequenos Reparos' ? 4 : Math.max(6, Math.round(perimetro * 0.7));
    const metrosCanoPerda = metrosCanoBase * (1 + perdaInfra / 100);
    const barrasCano = Math.max(1, Math.ceil(metrosCanoPerda / 6));
    const matCano = getMaterialPrice(precos, 'cano_pvc');
    materiais.push({
      id: 'cano_pvc',
      tipo: 'Hidráulica',
      especificacao: 'Tubo PVC soldável 25 mm (barra 6 m)',
      unidadeCompra: 'Barra 6 m',
      consumoBase: round2(metrosCanoBase),
      unidadeBase: 'm',
      perdaPct: perdaInfra,
      consumoComPerda: round2(metrosCanoPerda),
      quantidadeEmbalagens: barrasCano,
      detalheEmbalagens: `${barrasCano} barra${barrasCano > 1 ? 's' : ''} 6 m`,
      precoUnitarioRef: matCano.precoUnitario,
      custoTotal: round2(barrasCano * matCano.precoUnitario),
    });
  }

  // 4.5. ITENS ESPECIAIS EXTRAÍDOS DAS OBSERVAÇÕES / PEDIDO DO CLIENTE
  const especiais = Array.isArray(entradas.materiaisEspeciaisObservacoes)
    ? entradas.materiaisEspeciaisObservacoes
    : [];
  for (const item of especiais) {
    const qtd = Math.max(0, Number(item.quantidade) || 0);
    const unitPrice = Math.max(0, Number(item.precoUnitario) || 0);
    if (!item.especificacao?.trim() || qtd <= 0) continue;
    materiais.push({
      id: item.id.startsWith('obs_mat_') ? item.id : `obs_mat_${item.id}`,
      tipo: item.tipo || 'Item Especial',
      especificacao: item.especificacao.trim(),
      unidadeCompra: item.unidadeCompra || 'un',
      consumoBase: qtd,
      unidadeBase: item.unidadeCompra || 'un',
      perdaPct: 0,
      consumoComPerda: qtd,
      quantidadeEmbalagens: qtd,
      detalheEmbalagens: `${qtd} ${item.unidadeCompra || 'un'}`,
      precoUnitarioRef: round2(unitPrice),
      custoTotal: round2(qtd * unitPrice),
    });
  }

  const custoMateriais = round2(materiais.reduce((acc, item) => acc + item.custoTotal, 0));

  // 5. HORAS TRABALHADAS VS. DIAS CORRIDOS
  let horasBase = 0;
  if (entradas.tipoServico === 'Pequenos Reparos') {
    horasBase = Math.max(4, Math.min(16, Math.round(4 + areaPiso * 0.25)));
  } else {
    if (entradas.incluirPintura || entradas.tipoServico === 'Pintura') horasBase += areaPinturaTotal * 0.42;
    if (entradas.incluirPiso) horasBase += areaPiso * (entradas.paginacaoPiso === 'diagonal' ? 1.15 : 0.9);
    if (entradas.incluirAlvenaria) horasBase += areaParedesLiquida * 1.4;
    if (entradas.incluirEletricaHidraulica) horasBase += 10;
    horasBase = Math.max(8, Math.ceil(horasBase));
  }

  const diasExecucao = Math.max(1, Math.ceil(horasBase / 8));
  const diasSecagemPadrao =
    entradas.tipoServico === 'Construção'
      ? 4
      : entradas.tipoServico === 'Reforma'
      ? 2
      : entradas.tipoServico === 'Pintura'
      ? 1
      : 0;
  const diasSecagem =
    entradas.diasSecagemExtras !== null && entradas.diasSecagemExtras >= 0
      ? Math.floor(entradas.diasSecagemExtras)
      : diasSecagemPadrao;
  const diasVisitas = Math.max(0, Math.floor(Number(entradas.diasVisitasExtras) || 0));
  const diasCorridos = diasExecucao + diasSecagem + diasVisitas;

  // 6. MÃO DE OBRA
  const maoObra: ItemMaoObraCalculado[] = [];
  if (entradas.tipoServico === 'Pintura') {
    const diariaPintor = getDiaria(config, 'Pintor');
    maoObra.push({
      funcao: 'Pintor',
      quantidadeProfissionais: 1,
      dias: diasExecucao,
      valorDiaria: diariaPintor,
      subtotal: round2(diariaPintor * diasExecucao),
    });
    if (diasExecucao >= 2) {
      const diariaAj = getDiaria(config, 'Ajudante');
      const diasAj = Math.ceil(diasExecucao * 0.5);
      maoObra.push({
        funcao: 'Ajudante',
        quantidadeProfissionais: 1,
        dias: diasAj,
        valorDiaria: diariaAj,
        subtotal: round2(diariaAj * diasAj),
      });
    }
  } else if (entradas.tipoServico === 'Pequenos Reparos') {
    const diariaMarido = getDiaria(config, 'Marido de Aluguel');
    maoObra.push({
      funcao: 'Marido de Aluguel',
      quantidadeProfissionais: 1,
      dias: diasExecucao,
      valorDiaria: diariaMarido,
      subtotal: round2(diariaMarido * diasExecucao),
    });
  } else {
    const diariaPed = getDiaria(config, 'Pedreiro');
    const diariaAj = getDiaria(config, 'Ajudante');
    const diasPed = entradas.tipoServico === 'Construção' ? diasExecucao : Math.ceil(diasExecucao * 0.8);
    maoObra.push({
      funcao: 'Pedreiro',
      quantidadeProfissionais: 1,
      dias: diasPed,
      valorDiaria: diariaPed,
      subtotal: round2(diariaPed * diasPed),
    });
    maoObra.push({
      funcao: 'Ajudante',
      quantidadeProfissionais: 1,
      dias: diasExecucao,
      valorDiaria: diariaAj,
      subtotal: round2(diariaAj * diasExecucao),
    });
    if (entradas.incluirPintura) {
      const diariaPintor = getDiaria(config, 'Pintor');
      const diasPintor = Math.max(1, Math.ceil(diasExecucao * 0.35));
      maoObra.push({
        funcao: 'Pintor',
        quantidadeProfissionais: 1,
        dias: diasPintor,
        valorDiaria: diariaPintor,
        subtotal: round2(diariaPintor * diasPintor),
      });
    }
  }

  const custoMaoObra = round2(maoObra.reduce((acc, m) => acc + m.subtotal, 0));

  // 7. CUSTOS INVISÍVEIS
  const deslocamentoCombustivel = Math.max(0, Number(entradas.deslocamentoCombustivel) || 0);
  const alimentacao = Math.max(0, Number(entradas.alimentacao) || 0);
  const aluguelEquipamento = Math.max(0, Number(entradas.aluguelEquipamento) || 0);
  const cacambaEntulho = Math.max(0, Number(entradas.cacambaEntulho) || 0);
  const totalInvisiveis = round2(
    deslocamentoCombustivel + alimentacao + aluguelEquipamento + cacambaEntulho
  );

  // 8. ENCARGOS, IMPOSTO E MARGEM DE LUCRO
  const encargosPct = Math.max(0, Number(config.percentualEncargos) || 0);
  const encargosValor = round2(custoMaoObra * (encargosPct / 100));

  const custoDiretoOrcado = round2(custoMateriais + custoMaoObra + totalInvisiveis);
  const custoBaseComEncargos = round2(custoDiretoOrcado + encargosValor);

  const impostoPct =
    config.tipoImposto === 'mei_fixo' ? 0 : Math.max(0, Number(config.percentualImposto) || 0);
  const margemLucroPct = Math.max(0, Number(entradas.margemLucroPct) || 0);

  const alertaMargem = impostoPct + margemLucroPct >= 85;
  const divisor = Math.max(0.15, 1 - (impostoPct + margemLucroPct) / 100);
  const meiRateio = config.tipoImposto === 'mei_fixo' ? Math.max(0, Number(config.valorMeiMensal) || 0) : 0;

  const valorCobrado = round2((custoBaseComEncargos + meiRateio) / divisor);
  const impostoValor =
    config.tipoImposto === 'mei_fixo' ? round2(meiRateio) : round2(valorCobrado * (impostoPct / 100));
  const custoTotalOrcado = round2(custoBaseComEncargos + impostoValor);
  const lucroPrevisto = round2(valorCobrado - custoTotalOrcado);

  return {
    areaPiso,
    areaParedesBruta,
    areaAberturas,
    areaParedesLiquida,
    areaTeto,
    materiais,
    custoMateriais,
    maoObra,
    custoMaoObra,
    horasTrabalhadas: horasBase,
    diasExecucao,
    diasSecagem,
    diasVisitas,
    diasCorridos,
    custosInvisiveis: {
      deslocamentoCombustivel,
      alimentacao,
      aluguelEquipamento,
      cacambaEntulho,
      total: totalInvisiveis,
    },
    encargosPct,
    encargosValor,
    impostoPct,
    impostoValor,
    margemLucroPct,
    custoDiretoOrcado,
    custoBaseComEncargos,
    custoTotalOrcado,
    valorCobrado,
    lucroPrevisto,
    alertaMargem,
  };
}

export interface ComparativoFinanceiroReal {
  somaMaterial: number;
  somaFuncionario: number;
  somaDeslocamento: number;
  somaEquipamento: number;
  somaOutro: number;
  custoDiretoReal: number;
  encargosManuais: number;
  encargosOrigem: 'manual' | 'automatico';
  encargosAplicado: number;
  impostoManuais: number;
  impostoOrigem: 'manual' | 'automatico';
  impostoAplicado: number;
  custoTotalReal: number;
  valorCobrado: number;
  custoTotalOrcado: number;
  lucroLiquidoReal: number;
  desvioValor: number;
  desvioPct: number;
}

export function calcularComparativoReal(
  despesas: DespesaObra[],
  valorCobrado: number,
  custoTotalOrcado: number,
  percentualEncargos: number,
  percentualImposto: number
): ComparativoFinanceiroReal {
  const soma = (cat: DespesaObra['categoria']) =>
    round2(despesas.filter((d) => d.categoria === cat).reduce((acc, d) => acc + (Number(d.valor) || 0), 0));

  const somaMaterial = soma('material');
  const somaFuncionario = soma('funcionario');
  const somaDeslocamento = soma('deslocamento');
  const somaEquipamento = soma('equipamento');
  const somaOutro = soma('outro');
  const encargosManuais = soma('encargo');
  const impostoManuais = soma('imposto');

  const custoDiretoReal = round2(
    somaMaterial + somaFuncionario + somaDeslocamento + somaEquipamento + somaOutro
  );

  const temEncargoManual = despesas.some((d) => d.categoria === 'encargo');
  const encargosOrigem: 'manual' | 'automatico' = temEncargoManual ? 'manual' : 'automatico';
  const encargosAplicado = temEncargoManual
    ? encargosManuais
    : round2(somaFuncionario * (Math.max(0, percentualEncargos) / 100));

  const temImpostoManual = despesas.some((d) => d.categoria === 'imposto');
  const impostoOrigem: 'manual' | 'automatico' = temImpostoManual ? 'manual' : 'automatico';
  const impostoAplicado = temImpostoManual
    ? impostoManuais
    : round2(valorCobrado * (Math.max(0, percentualImposto) / 100));

  const custoTotalReal = round2(custoDiretoReal + encargosAplicado + impostoAplicado);
  const lucroLiquidoReal = round2(valorCobrado - custoTotalReal);
  const desvioValor = round2(custoTotalReal - custoTotalOrcado);
  const desvioPct =
    custoTotalOrcado > 0 ? round2(((custoTotalReal - custoTotalOrcado) / custoTotalOrcado) * 100) : 0;

  return {
    somaMaterial,
    somaFuncionario,
    somaDeslocamento,
    somaEquipamento,
    somaOutro,
    custoDiretoReal,
    encargosManuais,
    encargosOrigem,
    encargosAplicado,
    impostoManuais,
    impostoOrigem,
    impostoAplicado,
    custoTotalReal,
    valorCobrado,
    custoTotalOrcado,
    lucroLiquidoReal,
    desvioValor,
    desvioPct,
  };
}
