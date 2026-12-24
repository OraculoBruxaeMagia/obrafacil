export type UserRole = 'admin' | 'assinante';
export type UserStatus = 'ativo' | 'bloqueado' | 'vencido';
export type AIProvider = 'cloudflare' | 'openai' | 'gemini';

export interface AIProviderPreset {
  id: AIProvider;
  label: string;
  optionLabel: string;
  tierNote: string;
  requiresKey: boolean;
  requiresAccountId?: boolean;
  defaultTextModel: string;
  defaultEditImageModel: string;
  defaultCreateImageModel: string;
  keyPlaceholder: string;
  docsHint: string;
  helpUrl?: string;
  helpLabel?: string;
}

export const AI_PROVIDER_PRESETS: Record<AIProvider, AIProviderPreset> = {
  cloudflare: {
    id: 'cloudflare',
    label: 'Cloudflare Workers AI',
    optionLabel: 'Cloudflare Workers AI (Grátis diariamente — Recomendado)',
    tierNote: 'Grátis diariamente',
    requiresKey: true,
    requiresAccountId: true,
    defaultTextModel: 'gemini-2.5-flash',
    defaultEditImageModel: '@cf/black-forest-labs/flux-1-schnell',
    defaultCreateImageModel: '@cf/black-forest-labs/flux-1-schnell',
    keyPlaceholder: 'Cole seu Cloudflare API Token…',
    docsHint:
      'Gera prévias fotorealistas com FLUX.1 Schnell usando a cota gratuita diária da Cloudflare.',
    helpUrl: 'https://dash.cloudflare.com',
    helpLabel: 'Obter Account ID e Token grátis em cloudflare.com > AI > Workers AI',
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    optionLabel: 'OpenAI (Edição direta na foto real — Pago por uso)',
    tierNote: 'Pago por uso',
    requiresKey: true,
    defaultTextModel: 'gpt-4o-mini',
    defaultEditImageModel: 'gpt-image-1',
    defaultCreateImageModel: 'gpt-image-1',
    keyPlaceholder: 'sk-proj-...',
    docsHint:
      'Edita diretamente sobre a foto real enviada usando o modelo gpt-image-1.',
    helpUrl: 'https://platform.openai.com/api-keys',
    helpLabel: 'Gerenciar chave na OpenAI',
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    optionLabel: 'Google Gemini (Requer faturamento ativo)',
    tierNote: 'Requer faturamento ativo',
    requiresKey: true,
    defaultTextModel: 'gemini-2.5-flash',
    defaultEditImageModel: 'gemini-2.5-flash-image',
    defaultCreateImageModel: 'gemini-2.5-flash-image',
    keyPlaceholder: 'AIza...',
    docsHint:
      'Usa sua chave do Google AI Studio com o modelo gemini-2.5-flash-image.',
    helpUrl: 'https://aistudio.google.com/apikey',
    helpLabel: 'Gerenciar chave no Google AI Studio',
  },
};

export interface ConfiguracaoIA {
  ia_provider: AIProvider;
  ia_account_id: string;
  ia_modelo_texto: string;
  ia_modelo_imagem_editar: string;
  ia_modelo_imagem_criar: string;
  ia_has_api_key: boolean;
  ia_api_key_masked: string;
  has_server_fallback?: boolean;
  server_fallback_providers?: AIProvider[];
}

export interface Perfil {
  id: string;
  nome: string;
  empresa: string;
  telefone: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  ia_provider?: AIProvider;
  ia_account_id?: string;
  ia_modelo_texto?: string;
  ia_modelo_imagem_editar?: string;
  ia_modelo_imagem_criar?: string;
  ia_has_api_key?: boolean;
  ia_api_key_masked?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialPreco {
  id: string;
  nome: string;
  categoria: 'pintura' | 'alvenaria' | 'piso' | 'eletrica_hidraulica';
  unidadeEmbalagem: string;
  conteudoPorEmbalagem: string;
  precoUnitario: number;
  perdaPadraoPct: number;
}

export interface DiariaFuncao {
  id: string;
  funcao: 'Pintor' | 'Pedreiro' | 'Ajudante' | 'Marido de Aluguel';
  valorDiaria: number;
}

export interface ConfiguracoesProfissional {
  userId: string;
  percentualEncargos: number;
  tipoImposto: 'simples' | 'mei_fixo';
  percentualImposto: number;
  valorMeiMensal: number;
  margemLucroPadrao: number;
  precosMateriais: MaterialPreco[];
  diariasFuncoes: DiariaFuncao[];
  updatedAt: string;
}

export interface Cliente {
  id: string;
  ownerId: string;
  nome: string;
  telefone: string;
  endereco: string;
  observacoes: string;
  createdAt: string;
  updatedAt: string;
}

export type TipoServico = 'Pintura' | 'Reforma' | 'Construção' | 'Pequenos Reparos';
export type PadraoAcabamento = 'Econômico' | 'Médio' | 'Alto';
export type PaginacaoPiso = 'reta' | 'diagonal';
export type AmbienteLocalObra =
  | 'fachada'
  | 'sala'
  | 'cozinha'
  | 'banheiro'
  | 'quarto'
  | 'escritorio';

export const AMBIENTE_LOCAL_OPTIONS: ReadonlyArray<{
  value: AmbienteLocalObra;
  label: string;
}> = [
  { value: 'fachada', label: 'Fachada / Área Externa' },
  { value: 'sala', label: 'Sala de Estar / Jantar' },
  { value: 'cozinha', label: 'Cozinha / Área Gourmet' },
  { value: 'banheiro', label: 'Banheiro / Lavabo' },
  { value: 'quarto', label: 'Quarto / Suíte' },
  { value: 'escritorio', label: 'Escritório / Loja Comercial' },
];

export type TipoAbertura =
  | 'Porta interna'
  | 'Porta de entrada'
  | 'Janela de correr'
  | 'Basculante'
  | 'Vitraux';

export type MaterialAbertura =
  | 'Alumínio Preto'
  | 'Madeira Maciça'
  | 'Blindex/Vidro Temperado'
  | 'PVC Branco';

export const TIPOS_ABERTURA_OPTIONS: readonly TipoAbertura[] = [
  'Porta interna',
  'Porta de entrada',
  'Janela de correr',
  'Basculante',
  'Vitraux',
];

export const MATERIAIS_ABERTURA_OPTIONS: readonly MaterialAbertura[] = [
  'Alumínio Preto',
  'Madeira Maciça',
  'Blindex/Vidro Temperado',
  'PVC Branco',
];

export interface CorTintaItem {
  id: string;
  rotulo: string; // Ex.: "Cor Principal", "Parede Destaque"
  corTonalidade: string; // Ex.: "Cinza Urbano Fosco"
  areaM2: number | null; // null = usa área restante do ambiente
  demaos?: number;
}

export interface AberturaItem {
  id: string;
  tipo: TipoAbertura;
  largura: number;
  altura: number;
  quantidade: number;
  materialEstilo: MaterialAbertura;
  cor: string;
}

export interface ItemMobiliarioSugerido {
  id: string;
  item: string;
  tipoChave?: string;
  categoria: string;
  estilo: string;
  cor: string;
  larguraCm?: number;
  alturaCm?: number;
  dimensoes: string;
  precoEstimado?: number;
}

export interface ItemMaterialEspecialObservacao {
  id: string;
  especificacao: string;
  unidadeCompra: string;
  quantidade: number;
  precoUnitario: number;
  tipo?: string;
}

export interface EntradasOrcamento {
  titulo: string;
  tipoServico: TipoServico;
  padraoAcabamento: PadraoAcabamento;
  largura: number;
  comprimento: number;
  peDireito: number;
  paginacaoPiso: PaginacaoPiso;
  perdaDiagonalPct: number; // 15 a 20
  incluirPintura: boolean;
  incluirPiso: boolean;
  incluirAlvenaria: boolean;
  incluirEletricaHidraulica: boolean;
  areaParedeManual: number | null;
  m2PorCaixaPiso: number;
  demaoTinta: number;
  deslocamentoCombustivel: number;
  alimentacao: number;
  aluguelEquipamento: number;
  cacambaEntulho: number;
  diasVisitasExtras: number;
  diasSecagemExtras: number | null;
  margemLucroPct: number;
  observacoes: string;
  estiloVisualIA: string;
  ambienteLocal?: AmbienteLocalObra;
  coresTinta?: CorTintaItem[];
  aberturas?: AberturaItem[];
  excluirFerramentasEquipe?: boolean;
  corRejunte?: string;
  materiaisEspeciaisObservacoes?: ItemMaterialEspecialObservacao[];
}

export interface ItemMaterialCalculado {
  id: string;
  tipo: string;
  especificacao: string;
  unidadeCompra: string;
  consumoBase: number;
  unidadeBase: string;
  perdaPct: number;
  consumoComPerda: number;
  quantidadeEmbalagens: number;
  detalheEmbalagens: string;
  precoUnitarioRef: number;
  custoTotal: number;
}

export interface ItemMaoObraCalculado {
  funcao: string;
  quantidadeProfissionais: number;
  dias: number;
  valorDiaria: number;
  subtotal: number;
}

export interface ResultadoCalculo {
  areaPiso: number;
  areaParedesBruta: number;
  areaAberturas?: number;
  areaParedesLiquida: number;
  areaTeto: number;
  materiais: ItemMaterialCalculado[];
  custoMateriais: number;
  maoObra: ItemMaoObraCalculado[];
  custoMaoObra: number;
  horasTrabalhadas: number;
  diasExecucao: number;
  diasSecagem: number;
  diasVisitas: number;
  diasCorridos: number;
  custosInvisiveis: {
    deslocamentoCombustivel: number;
    alimentacao: number;
    aluguelEquipamento: number;
    cacambaEntulho: number;
    total: number;
  };
  encargosPct: number;
  encargosValor: number;
  impostoPct: number;
  impostoValor: number;
  margemLucroPct: number;
  custoDiretoOrcado: number;
  custoBaseComEncargos: number;
  custoTotalOrcado: number; // Direto + Encargos + Imposto
  valorCobrado: number;
  lucroPrevisto: number;
  alertaMargem: boolean;
}

export interface AnaliseProjetoIA {
  diagnosticoAmbiente: string;
  escopoSugerido: string[];
  riscosObservados: string[];
  materiaisAdicionaisSugeridos: string[];
  estimativaHoras: number;
  diasSecagemSugeridos: number;
  custosInvisiveisSugeridos: {
    deslocamentoCombustivel: number;
    alimentacao: number;
    aluguelEquipamento: number;
    cacambaEntulho: number;
  };
  promptEdicaoAntesDepois: string;
  mobiliarioSugerido?: ItemMobiliarioSugerido[];
}

export interface Orcamento {
  id: string;
  ownerId: string;
  clienteId: string;
  entradas: EntradasOrcamento;
  calculo: ResultadoCalculo;
  analiseIA: AnaliseProjetoIA | null;
  fotoOriginalUrl: string | null;
  fotoDepoisUrl: string | null;
  valorCobrado: number;
  custoTotalOrcado: number;
  updatedAt: string;
  createdAt: string;
}

export type CategoriaDespesa =
  | 'material'
  | 'funcionario'
  | 'encargo'
  | 'imposto'
  | 'deslocamento'
  | 'equipamento'
  | 'outro';

export interface DespesaObra {
  id: string;
  ownerId: string;
  clienteId: string;
  categoria: CategoriaDespesa;
  descricao: string;
  data: string; // YYYY-MM-DD
  valor: number;
  comprovanteUrl: string | null;
  createdAt: string;
}

export const CATEGORIA_DESPESA_LABELS: Record<CategoriaDespesa, string> = {
  material: 'Material',
  funcionario: 'Funcionário / Mão de obra',
  encargo: 'Encargo trabalhista',
  imposto: 'Imposto da obra',
  deslocamento: 'Deslocamento / Combustível',
  equipamento: 'Aluguel de equipamento',
  outro: 'Outro',
};

export const DEFAULT_MATERIAIS: MaterialPreco[] = [
  { id: 'tinta_18l', nome: 'Tinta acrílica fosca', categoria: 'pintura', unidadeEmbalagem: 'Lata 18 L', conteudoPorEmbalagem: '18 L', precoUnitario: 389.0, perdaPadraoPct: 10 },
  { id: 'tinta_36l', nome: 'Tinta acrílica fosca', categoria: 'pintura', unidadeEmbalagem: 'Galão 3,6 L', conteudoPorEmbalagem: '3,6 L', precoUnitario: 98.0, perdaPadraoPct: 10 },
  { id: 'massa_corrida', nome: 'Massa corrida PVA', categoria: 'pintura', unidadeEmbalagem: 'Balde 18 L', conteudoPorEmbalagem: '25 kg / 18 L', precoUnitario: 84.0, perdaPadraoPct: 10 },
  { id: 'selador', nome: 'Selador acrílico', categoria: 'pintura', unidadeEmbalagem: 'Lata 18 L', conteudoPorEmbalagem: '18 L', precoUnitario: 149.0, perdaPadraoPct: 10 },
  { id: 'selador_36l', nome: 'Selador acrílico', categoria: 'pintura', unidadeEmbalagem: 'Galão 3,6 L', conteudoPorEmbalagem: '3,6 L', precoUnitario: 42.0, perdaPadraoPct: 10 },
  { id: 'cimento_50kg', nome: 'Cimento CP-II', categoria: 'alvenaria', unidadeEmbalagem: 'Saco 50 kg', conteudoPorEmbalagem: '50 kg', precoUnitario: 36.5, perdaPadraoPct: 12 },
  { id: 'areia', nome: 'Areia média lavada', categoria: 'alvenaria', unidadeEmbalagem: 'Metro cúbico (m³)', conteudoPorEmbalagem: '1 m³', precoUnitario: 155.0, perdaPadraoPct: 12 },
  { id: 'tijolo', nome: 'Tijolo cerâmico 9×14×19', categoria: 'alvenaria', unidadeEmbalagem: 'Unidade', conteudoPorEmbalagem: '1 un', precoUnitario: 1.15, perdaPadraoPct: 12 },
  { id: 'porcelanato', nome: 'Porcelanato acetinado', categoria: 'piso', unidadeEmbalagem: 'Caixa (2,0 m²)', conteudoPorEmbalagem: '2,0 m²', precoUnitario: 168.0, perdaPadraoPct: 10 },
  { id: 'argamassa', nome: 'Argamassa AC-II', categoria: 'piso', unidadeEmbalagem: 'Saco 20 kg', conteudoPorEmbalagem: '20 kg', precoUnitario: 28.9, perdaPadraoPct: 10 },
  { id: 'fio_cabo', nome: 'Fio elétrico flexível 2,5 mm²', categoria: 'eletrica_hidraulica', unidadeEmbalagem: 'Rolo 100 m', conteudoPorEmbalagem: '100 m', precoUnitario: 215.0, perdaPadraoPct: 10 },
  { id: 'cano_pvc', nome: 'Tubo PVC soldável 25 mm', categoria: 'eletrica_hidraulica', unidadeEmbalagem: 'Barra 6 m', conteudoPorEmbalagem: '6 m', precoUnitario: 34.0, perdaPadraoPct: 10 },
];

export const DEFAULT_DIARIAS: DiariaFuncao[] = [
  { id: 'pintor', funcao: 'Pintor', valorDiaria: 220.0 },
  { id: 'pedreiro', funcao: 'Pedreiro', valorDiaria: 260.0 },
  { id: 'ajudante', funcao: 'Ajudante', valorDiaria: 140.0 },
  { id: 'marido_aluguel', funcao: 'Marido de Aluguel', valorDiaria: 280.0 },
];

export function formatBRL(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(Number.isFinite(value) ? value : 0);
}

export function formatPct(value: number, digits = 1): string {
  return `${(Number.isFinite(value) ? value : 0).toFixed(digits).replace('.', ',')}%`;
}

export function formatDateBR(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('T')[0].split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}
