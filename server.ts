import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import { GoogleGenAI } from '@google/genai';
import { createClient } from '@supabase/supabase-js';
import {
  estimateBrazilianFurniturePrice,
  formatFurnitureDimensionsCm,
  isFurnitureCoherentWithRoom,
  normalizeBrazilianFixtureName,
  normalizeFurnitureDimensionsCm,
} from './src/lib/furniturePricing.ts';
import {
  extractSpecialMaterialsFromObservations,
  mergeSpecialMaterials,
} from './src/lib/specialMaterials.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(__dirname, 'data');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const DB_FILE = path.resolve(DATA_DIR, 'db.json');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

// Signing key: read from env or generate ephemeral in-memory random bytes (never hardcoded)
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const SUPABASE_URL = process.env.SUPABASE_URL?.trim() || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
const IS_SUPABASE_ADMIN_READY = Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);
const supabaseAdmin = IS_SUPABASE_ADMIN_READY
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
  : null;

// Gemini server-side client factory (accepts subscriber key or server env fallback)
function getGeminiClient(apiKeyOverride?: string): GoogleGenAI {
  const apiKey = (apiKeyOverride || process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// ---------------------------------------------------------------------------
// Types & AI Provider Defaults
// ---------------------------------------------------------------------------
type UserRole = 'admin' | 'assinante';
type UserStatus = 'ativo' | 'bloqueado' | 'vencido';
type AIProvider = 'cloudflare' | 'openai' | 'gemini';

const ALLOWED_AI_PROVIDERS: AIProvider[] = ['cloudflare', 'openai', 'gemini'];

const AI_DEFAULT_MODELS: Record<
  AIProvider,
  { text: string; editImage: string; createImage: string }
> = {
  cloudflare: {
    text: 'gemini-2.5-flash',
    editImage: '@cf/black-forest-labs/flux-1-schnell',
    createImage: '@cf/black-forest-labs/flux-1-schnell',
  },
  openai: {
    text: 'gpt-4o-mini',
    editImage: 'gpt-image-1',
    createImage: 'gpt-image-1',
  },
  gemini: {
    text: 'gemini-2.5-flash',
    editImage: 'gemini-2.5-flash-image',
    createImage: 'gemini-2.5-flash-image',
  },
};

const QUOTA_ERROR_MSG =
  'Os créditos/cota desta chave de IA acabaram. Confira suas credenciais em Configurações > Configuração de IA.';

function normalizeProvider(raw: unknown): AIProvider {
  const s = String(raw || '').trim().toLowerCase();
  return ALLOWED_AI_PROVIDERS.includes(s as AIProvider) ? (s as AIProvider) : 'cloudflare';
}

function maskApiKey(key?: string | null): string {
  if (!key || !key.trim()) return '';
  const k = key.trim();
  if (k.length <= 8) return '••••••••';
  return `${k.slice(0, 4)}••••${k.slice(-4)}`;
}

function isQuotaError(msg: string, status?: number): boolean {
  const lower = msg.toLowerCase();
  return (
    status === 429 ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('insufficient_quota') ||
    lower.includes('rate limit') ||
    lower.includes('credit') ||
    lower.includes('exceeded')
  );
}

function isAuthError(msg: string, status?: number): boolean {
  const lower = msg.toLowerCase();
  return (
    status === 401 ||
    status === 403 ||
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('invalid') ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthorized')
  );
}

function extractJsonObject(rawText: string): Record<string, unknown> {
  const cleaned = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  try {
    return JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
    }
    throw new Error('Resposta da IA não retornou JSON válido.');
  }
}

interface ResolvedAIConfig {
  provider: AIProvider;
  accountId: string;
  apiKey: string;
  textModel: string;
  editImageModel: string;
  createImageModel: string;
  source: 'usuario' | 'fallback_servidor' | 'nao_configurado';
}

function getEffectiveModels(user: StoredUser, provider: AIProvider) {
  const defaults = AI_DEFAULT_MODELS[provider];
  return {
    textModel: (user.ia_modelo_texto || '').trim() || defaults.text,
    editImageModel: (user.ia_modelo_imagem_editar || '').trim() || defaults.editImage,
    createImageModel: (user.ia_modelo_imagem_criar || '').trim() || defaults.createImage,
  };
}

function getServerFallbackProviders(): AIProvider[] {
  const list: AIProvider[] = [];
  if (process.env.CLOUDFLARE_ACCOUNT_ID?.trim() && process.env.CLOUDFLARE_API_TOKEN?.trim()) {
    list.push('cloudflare');
  }
  if (process.env.OPENAI_API_KEY?.trim()) {
    list.push('openai');
  }
  if (process.env.GEMINI_API_KEY?.trim()) {
    list.push('gemini');
  }
  return list;
}

function resolveUserAIConfig(user: StoredUser): ResolvedAIConfig {
  const provider = normalizeProvider(user.ia_provider);
  const userKey = (user.ia_api_key || '').trim();
  const userAccountId = (user.ia_account_id || '').trim();
  const envCfAccountId = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const envCfToken = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
  const envOpenAiKey = (process.env.OPENAI_API_KEY || '').trim();
  const envGeminiKey = (process.env.GEMINI_API_KEY || '').trim();

  if (provider === 'cloudflare') {
    if (userAccountId && userKey) {
      return {
        provider: 'cloudflare',
        accountId: userAccountId,
        apiKey: userKey,
        textModel: AI_DEFAULT_MODELS.cloudflare.text,
        editImageModel: AI_DEFAULT_MODELS.cloudflare.editImage,
        createImageModel: AI_DEFAULT_MODELS.cloudflare.createImage,
        source: 'usuario',
      };
    }
    if (envCfAccountId && envCfToken) {
      return {
        provider: 'cloudflare',
        accountId: envCfAccountId,
        apiKey: envCfToken,
        textModel: AI_DEFAULT_MODELS.cloudflare.text,
        editImageModel: AI_DEFAULT_MODELS.cloudflare.editImage,
        createImageModel: AI_DEFAULT_MODELS.cloudflare.createImage,
        source: 'fallback_servidor',
      };
    }
    if (envOpenAiKey) {
      return {
        provider: 'openai',
        accountId: '',
        apiKey: envOpenAiKey,
        textModel: AI_DEFAULT_MODELS.openai.text,
        editImageModel: AI_DEFAULT_MODELS.openai.editImage,
        createImageModel: AI_DEFAULT_MODELS.openai.createImage,
        source: 'fallback_servidor',
      };
    }
    return {
      provider: 'cloudflare',
      accountId: userAccountId,
      apiKey: userKey,
      textModel: AI_DEFAULT_MODELS.cloudflare.text,
      editImageModel: AI_DEFAULT_MODELS.cloudflare.editImage,
      createImageModel: AI_DEFAULT_MODELS.cloudflare.createImage,
      source: 'nao_configurado',
    };
  }

  if (provider === 'openai') {
    if (userKey) {
      return {
        provider: 'openai',
        accountId: '',
        apiKey: userKey,
        textModel: AI_DEFAULT_MODELS.openai.text,
        editImageModel: AI_DEFAULT_MODELS.openai.editImage,
        createImageModel: AI_DEFAULT_MODELS.openai.createImage,
        source: 'usuario',
      };
    }
    if (envOpenAiKey) {
      return {
        provider: 'openai',
        accountId: '',
        apiKey: envOpenAiKey,
        textModel: AI_DEFAULT_MODELS.openai.text,
        editImageModel: AI_DEFAULT_MODELS.openai.editImage,
        createImageModel: AI_DEFAULT_MODELS.openai.createImage,
        source: 'fallback_servidor',
      };
    }
    if (envCfAccountId && envCfToken) {
      return {
        provider: 'cloudflare',
        accountId: envCfAccountId,
        apiKey: envCfToken,
        textModel: AI_DEFAULT_MODELS.cloudflare.text,
        editImageModel: AI_DEFAULT_MODELS.cloudflare.editImage,
        createImageModel: AI_DEFAULT_MODELS.cloudflare.createImage,
        source: 'fallback_servidor',
      };
    }
    return {
      provider: 'openai',
      accountId: '',
      apiKey: '',
      textModel: AI_DEFAULT_MODELS.openai.text,
      editImageModel: AI_DEFAULT_MODELS.openai.editImage,
      createImageModel: AI_DEFAULT_MODELS.openai.createImage,
      source: 'nao_configurado',
    };
  }

  // gemini
  if (userKey) {
    return {
      provider: 'gemini',
      accountId: '',
      apiKey: userKey,
      textModel: AI_DEFAULT_MODELS.gemini.text,
      editImageModel: AI_DEFAULT_MODELS.gemini.editImage,
      createImageModel: AI_DEFAULT_MODELS.gemini.createImage,
      source: 'usuario',
    };
  }
  if (envGeminiKey) {
    return {
      provider: 'gemini',
      accountId: '',
      apiKey: envGeminiKey,
      textModel: AI_DEFAULT_MODELS.gemini.text,
      editImageModel: AI_DEFAULT_MODELS.gemini.editImage,
      createImageModel: AI_DEFAULT_MODELS.gemini.createImage,
      source: 'fallback_servidor',
    };
  }
  return {
    provider: 'gemini',
    accountId: '',
    apiKey: '',
    textModel: AI_DEFAULT_MODELS.gemini.text,
    editImageModel: AI_DEFAULT_MODELS.gemini.editImage,
    createImageModel: AI_DEFAULT_MODELS.gemini.createImage,
    source: 'nao_configurado',
  };
}

function resolveVisionConfig(user: StoredUser): { provider: 'openai' | 'gemini'; apiKey: string; textModel: string } | null {
  const provider = normalizeProvider(user.ia_provider);
  const userKey = (user.ia_api_key || '').trim();
  if ((provider === 'openai' || provider === 'gemini') && userKey) {
    const models = getEffectiveModels(user, provider);
    return { provider, apiKey: userKey, textModel: models.textModel };
  }
  const fallbackGemini = (process.env.GEMINI_API_KEY || '').trim();
  if (fallbackGemini) {
    return { provider: 'gemini', apiKey: fallbackGemini, textModel: AI_DEFAULT_MODELS.gemini.text };
  }
  const fallbackOpenAi = (process.env.OPENAI_API_KEY || '').trim();
  if (fallbackOpenAi) {
    return { provider: 'openai', apiKey: fallbackOpenAi, textModel: AI_DEFAULT_MODELS.openai.text };
  }
  return null;
}

interface StoredUser {
  id: string;
  nome: string;
  empresa: string;
  telefone: string;
  email: string;
  passwordHash: string;
  passwordSalt: string;
  role: UserRole;
  status: UserStatus;
  ia_provider?: AIProvider;
  ia_account_id?: string;
  ia_api_key?: string;
  ia_modelo_texto?: string;
  ia_modelo_imagem?: string;
  ia_modelo_imagem_editar?: string;
  ia_modelo_imagem_criar?: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredDatabase {
  users: StoredUser[];
  configs: Record<string, Record<string, unknown>>;
  clientes: Array<Record<string, unknown> & { id: string; ownerId: string }>;
  orcamentos: Array<Record<string, unknown> & { id: string; ownerId: string; clienteId: string }>;
  despesas: Array<Record<string, unknown> & { id: string; ownerId: string; clienteId: string }>;
  uploads: Record<string, { ownerId: string; mimeType: string; createdAt: string }>;
}

const DEFAULT_MATERIAIS = [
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

const DEFAULT_DIARIAS = [
  { id: 'pintor', funcao: 'Pintor', valorDiaria: 220.0 },
  { id: 'pedreiro', funcao: 'Pedreiro', valorDiaria: 260.0 },
  { id: 'ajudante', funcao: 'Ajudante', valorDiaria: 140.0 },
  { id: 'marido_aluguel', funcao: 'Marido de Aluguel', valorDiaria: 280.0 },
];

function createDefaultConfig(userId: string) {
  return {
    userId,
    percentualEncargos: 0,
    tipoImposto: 'simples',
    percentualImposto: 6,
    valorMeiMensal: 75.9,
    margemLucroPadrao: 25,
    precosMateriais: DEFAULT_MATERIAIS,
    diariasFuncoes: DEFAULT_DIARIAS,
    updatedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Database helpers (atomic local JSON store)
// ---------------------------------------------------------------------------
function loadDb(): StoredDatabase {
  if (!fs.existsSync(DB_FILE)) {
    const empty: StoredDatabase = {
      users: [],
      configs: {},
      clientes: [],
      orcamentos: [],
      despesas: [],
      uploads: {},
    };
    saveDb(empty);
    return empty;
  }
  const raw = fs.readFileSync(DB_FILE, 'utf-8');
  const parsed = JSON.parse(raw) as Partial<StoredDatabase>;
  return {
    users: Array.isArray(parsed.users) ? parsed.users : [],
    configs: parsed.configs && typeof parsed.configs === 'object' ? parsed.configs : {},
    clientes: Array.isArray(parsed.clientes) ? parsed.clientes : [],
    orcamentos: Array.isArray(parsed.orcamentos) ? parsed.orcamentos : [],
    despesas: Array.isArray(parsed.despesas) ? parsed.despesas : [],
    uploads: parsed.uploads && typeof parsed.uploads === 'object' ? parsed.uploads : {},
  };
}

function saveDb(db: StoredDatabase): void {
  const tmpFile = `${DB_FILE}.tmp.${process.pid}`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

// ---------------------------------------------------------------------------
// Password hashing & HMAC token signing
// ---------------------------------------------------------------------------
function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function signToken(payload: { uid: string; role: UserRole; exp: number }): string {
  const data = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token: string): { uid: string; role: UserRole; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf-8')) as {
      uid: string;
      role: UserRole;
      exp: number;
    };
    if (!parsed.uid || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function signFileUrl(filename: string): string {
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(`file:${filename}`).digest('base64url');
  return `/api/uploads/${encodeURIComponent(filename)}?s=${sig}`;
}

function verifyFileSignature(filename: string, sig: string): boolean {
  if (!sig) return false;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(`file:${filename}`).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function publicPerfil(user: StoredUser) {
  const provider = normalizeProvider(user.ia_provider);
  const models = getEffectiveModels(user, provider);
  return {
    id: user.id,
    nome: user.nome,
    empresa: user.empresa,
    telefone: user.telefone,
    email: user.email,
    role: user.role,
    status: user.status,
    ia_provider: provider,
    ia_account_id: (user.ia_account_id || '').trim(),
    ia_modelo_texto: models.textModel,
    ia_modelo_imagem_editar: models.editImageModel,
    ia_modelo_imagem_criar: models.createImageModel,
    ia_has_api_key: Boolean(user.ia_api_key && user.ia_api_key.trim()),
    ia_api_key_masked: maskApiKey(user.ia_api_key),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

// Re-hydrate signed URLs for saved records so images keep working after server restarts
function signRecordUrls<T extends Record<string, unknown>>(obj: T): T {
  const copy: Record<string, unknown> = { ...obj };
  for (const key of ['fotoOriginalUrl', 'fotoDepoisUrl', 'comprovanteUrl']) {
    const val = copy[key];
    if (typeof val === 'string' && val.startsWith('/api/uploads/')) {
      const cleanName = val.replace('/api/uploads/', '').split('?')[0];
      if (/^[a-zA-Z0-9._-]+$/.test(cleanName)) {
        copy[key] = signFileUrl(cleanName);
      }
    }
  }
  return copy as T;
}

// Sync optional env-configured admin credentials on boot (env var always overrides)
function ensureEnvAdmin() {
  const envEmail = process.env.ADMIN_INITIAL_EMAIL?.trim().toLowerCase();
  const envPassword = process.env.ADMIN_INITIAL_PASSWORD?.trim();
  if (!envEmail || !envPassword || envPassword.length < 6) return;

  const db = loadDb();
  const existing = db.users.find((u) => u.email.toLowerCase() === envEmail);
  const { hash, salt } = hashPassword(envPassword);
  const now = new Date().toISOString();
  if (existing) {
    existing.passwordHash = hash;
    existing.passwordSalt = salt;
    existing.role = 'admin';
    existing.status = 'ativo';
    existing.updatedAt = now;
  } else {
    db.users.push({
      id: crypto.randomUUID(),
      nome: 'Administrador',
      empresa: 'ObraCerta Admin',
      telefone: '',
      email: envEmail,
      passwordHash: hash,
      passwordSalt: salt,
      role: 'admin',
      status: 'ativo',
      createdAt: now,
      updatedAt: now,
    });
  }
  saveDb(db);
}

ensureEnvAdmin();

// Safe base64 image persistence
function saveImageDataUrl(dataUrl: string, ownerId: string): { filename: string; url: string; mimeType: string } {
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) {
    throw new Error('Formato de imagem não suportado. Envie JPG, PNG ou WebP.');
  }
  const mimeType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
  const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > 8 * 1024 * 1024) {
    throw new Error('Imagem deve ter até 8 MB.');
  }

  const filename = `${crypto.randomUUID()}.${ext}`;
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw new Error('Nome de arquivo inválido.');
  }
  fs.writeFileSync(resolved, buffer);

  const db = loadDb();
  db.uploads[filename] = { ownerId, mimeType, createdAt: new Date().toISOString() };
  saveDb(db);

  return { filename, url: signFileUrl(filename), mimeType };
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) return null;
  return { mimeType: match[1] === 'image/jpg' ? 'image/jpeg' : match[1], data: match[2] };
}

function readUploadAsBase64(urlOrName: string, ownerId: string): { mimeType: string; data: string } | null {
  const cleanName = urlOrName.replace('/api/uploads/', '').split('?')[0];
  if (!/^[a-zA-Z0-9._-]+$/.test(cleanName)) return null;
  const db = loadDb();
  const meta = db.uploads[cleanName];
  if (!meta || meta.ownerId !== ownerId) return null;
  const resolved = path.resolve(UPLOADS_DIR, cleanName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) return null;
  return {
    mimeType: meta.mimeType,
    data: fs.readFileSync(resolved).toString('base64'),
  };
}

// ---------------------------------------------------------------------------
// Auth middleware
// ---------------------------------------------------------------------------
interface AuthedRequest extends Request {
  user?: StoredUser;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) {
    res.status(401).json({ error: 'Sessão expirada ou não autenticada. Faça login novamente.' });
    return;
  }
  const verified = verifyToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Token inválido ou expirado. Faça login novamente.' });
    return;
  }
  const db = loadDb();
  const user = db.users.find((u) => u.id === verified.uid);
  if (!user) {
    res.status(401).json({ error: 'Conta não encontrada.' });
    return;
  }
  if (user.status !== 'ativo') {
    const label = user.status === 'vencido' ? 'vencida' : 'bloqueada';
    res.status(403).json({
      error: `Sua assinatura está ${label}. Entre em contato com o suporte para reativar seu acesso.`,
      code: 'SUBSCRIPTION_INACTIVE',
      status: user.status,
    });
    return;
  }
  req.user = user;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ error: 'Acesso restrito ao administrador.' });
    return;
  }
  next();
}

// ---------------------------------------------------------------------------
// Express App
// ---------------------------------------------------------------------------
const app = express();
app.use(express.json({ limit: '15mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, supabaseAdminReady: IS_SUPABASE_ADMIN_READY });
});

// Bootstrap status (first-run admin claim form when no admin exists yet)
app.get('/api/auth/bootstrap-status', (_req, res) => {
  const db = loadDb();
  const hasAdmin = db.users.some((u) => u.role === 'admin');
  res.json({
    needsAdminSetup: !hasAdmin,
    supabaseConfigured: IS_SUPABASE_ADMIN_READY,
    hasSubscribers: db.users.some((u) => u.role === 'assinante'),
  });
});

// One-time atomic first-run admin setup
app.post('/api/auth/bootstrap-admin', (req, res) => {
  const db = loadDb();
  if (db.users.some((u) => u.role === 'admin')) {
    res.status(409).json({ error: 'O administrador inicial já foi configurado.' });
    return;
  }

  const nome = String(req.body?.nome || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const senha = String(req.body?.senha || '');
  const criarAssinanteInicial = Boolean(req.body?.criarAssinanteInicial);
  const subNome = String(req.body?.assinanteNome || '').trim();
  const subEmail = String(req.body?.assinanteEmail || '').trim().toLowerCase();
  const subEmpresa = String(req.body?.assinanteEmpresa || '').trim();
  const subTelefone = String(req.body?.assinanteTelefone || '').trim();
  const subSenha = String(req.body?.assinanteSenha || '');

  if (!nome || !email || !email.includes('@') || senha.length < 6) {
    res.status(400).json({ error: 'Informe nome, e-mail válido e senha com pelo menos 6 caracteres.' });
    return;
  }

  const now = new Date().toISOString();
  const { hash, salt } = hashPassword(senha);
  const adminUser: StoredUser = {
    id: crypto.randomUUID(),
    nome,
    empresa: 'Administração ObraCerta',
    telefone: '',
    email,
    passwordHash: hash,
    passwordSalt: salt,
    role: 'admin',
    status: 'ativo',
    createdAt: now,
    updatedAt: now,
  };
  db.users.push(adminUser);

  if (criarAssinanteInicial && subEmail && subEmail !== email && subSenha.length >= 6) {
    const subHash = hashPassword(subSenha);
    const subId = crypto.randomUUID();
    db.users.push({
      id: subId,
      nome: subNome || 'Construtor',
      empresa: subEmpresa || 'Obras & Reformas',
      telefone: subTelefone,
      email: subEmail,
      passwordHash: subHash.hash,
      passwordSalt: subHash.salt,
      role: 'assinante',
      status: 'ativo',
      createdAt: now,
      updatedAt: now,
    });
    db.configs[subId] = createDefaultConfig(subId);
  }

  saveDb(db);

  const token = signToken({
    uid: adminUser.id,
    role: adminUser.role,
    exp: Date.now() + 1000 * 60 * 60 * 12,
  });
  res.status(201).json({ token, perfil: publicPerfil(adminUser) });
});

// Login
app.post('/api/auth/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const senha = String(req.body?.senha || '');

  if (!email || !senha) {
    res.status(400).json({ error: 'Informe seu e-mail e senha.' });
    return;
  }

  const db = loadDb();
  const user = db.users.find((u) => u.email.toLowerCase() === email);
  if (!user || !verifyPassword(senha, user.passwordSalt, user.passwordHash)) {
    res.status(401).json({ error: 'E-mail ou senha incorretos.' });
    return;
  }

  // Consult table perfis -> status !== 'ativo'
  if (user.status !== 'ativo') {
    const label = user.status === 'vencido' ? 'vencida' : 'bloqueada';
    res.status(403).json({
      error: `Assinatura ${label}. O acesso foi encerrado. Entre em contato com o administrador para regularizar.`,
      code: 'SUBSCRIPTION_INACTIVE',
      status: user.status,
    });
    return;
  }

  const token = signToken({
    uid: user.id,
    role: user.role,
    exp: Date.now() + 1000 * 60 * 60 * 12,
  });
  res.json({ token, perfil: publicPerfil(user) });
});

// Me
app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ perfil: publicPerfil(req.user!) });
});

// ---------------------------------------------------------------------------
// Admin routes (role === 'admin', never exposes service_role_key)
// ---------------------------------------------------------------------------
app.get('/api/admin/assinantes', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const busca = String(req.query.q || '').trim().toLowerCase();
  const db = loadDb();
  let list = db.users.filter((u) => u.role === 'assinante');
  if (busca) {
    list = list.filter(
      (u) =>
        u.nome.toLowerCase().includes(busca) ||
        u.email.toLowerCase().includes(busca) ||
        u.empresa.toLowerCase().includes(busca)
    );
  }
  list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json({
    assinantes: list.map(publicPerfil),
    mode: IS_SUPABASE_ADMIN_READY ? 'supabase' : 'local',
  });
});

app.post('/api/admin/assinantes', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  const nome = String(req.body?.nome || '').trim();
  const empresa = String(req.body?.empresa || '').trim();
  const telefone = String(req.body?.telefone || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const senha = String(req.body?.senha || '');
  const statusRaw = String(req.body?.status || 'ativo');
  const status: UserStatus =
    statusRaw === 'bloqueado' || statusRaw === 'vencido' ? statusRaw : 'ativo';

  if (!nome || !email || !email.includes('@') || senha.length < 6) {
    res.status(400).json({ error: 'Preencha nome, e-mail válido e senha inicial (mín. 6 caracteres).' });
    return;
  }

  const db = loadDb();
  const existingLocal = db.users.find((u) => u.email.toLowerCase() === email);
  if (existingLocal && existingLocal.role === 'admin') {
    res.status(409).json({ error: 'Este e-mail pertence a uma conta administrativa.' });
    return;
  }

  let userId: string = existingLocal?.id || crypto.randomUUID();
  const now = new Date().toISOString();

  // If Supabase Admin env vars are present, provision/recover user via supabaseAdmin securely server-side
  if (supabaseAdmin) {
    try {
      const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
        email,
        password: senha,
        email_confirm: true,
      });

      if (createErr) {
        const msg = String(createErr.message || '').toLowerCase();
        const code = String((createErr as { code?: string }).code || '').toLowerCase();
        const isAlreadyRegistered =
          code === 'email_exists' ||
          msg.includes('already been registered') ||
          msg.includes('already registered') ||
          msg.includes('already exists');

        if (!isAlreadyRegistered) {
          res.status(400).json({
            error: createErr.message || 'Falha ao criar usuário no Supabase Auth.',
          });
          return;
        }

        // Locate existing auth user by email via listUsers()
        let foundUser: { id: string; email?: string } | null = null;
        for (let page = 1; page <= 20; page += 1) {
          const { data: listData, error: listErr } = await supabaseAdmin.auth.admin.listUsers({
            page,
            perPage: 1000,
          });
          if (listErr) {
            res.status(400).json({
              error: `Usuário já existe, mas falhou ao localizar conta: ${listErr.message}`,
            });
            return;
          }
          const users = listData?.users || [];
          const match = users.find((u) => (u.email || '').trim().toLowerCase() === email);
          if (match) {
            foundUser = match;
            break;
          }
          if (users.length < 1000) break;
        }

        if (!foundUser) {
          res.status(400).json({
            error: 'O e-mail já está registrado no Auth, mas não foi possível localizar o usuário.',
          });
          return;
        }

        // Prevent overwriting an existing admin account in Supabase perfis
        const { data: existingPerfil } = await supabaseAdmin
          .from('perfis')
          .select('role')
          .eq('id', foundUser.id)
          .maybeSingle();
        if (existingPerfil?.role === 'admin') {
          res.status(409).json({ error: 'Este e-mail pertence a uma conta administrativa.' });
          return;
        }

        const { error: updErr } = await supabaseAdmin.auth.admin.updateUserById(foundUser.id, {
          password: senha,
          email_confirm: true,
        });
        if (updErr) {
          res.status(400).json({
            error: `Falha ao atualizar senha do usuário existente: ${updErr.message}`,
          });
          return;
        }

        userId = foundUser.id;
      } else if (created?.user?.id) {
        userId = created.user.id;
      }

      const { error: upsertErr } = await supabaseAdmin.from('perfis').upsert(
        {
          id: userId,
          nome,
          empresa,
          telefone,
          email,
          role: 'assinante',
          status: status || 'ativo',
          updated_at: now,
        },
        { onConflict: 'id' }
      );

      if (upsertErr) {
        res.status(400).json({
          error: `Falha ao gravar perfil em public.perfis: ${upsertErr.message}`,
        });
        return;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro desconhecido';
      res.status(502).json({
        error: `Não foi possível comunicar com o servidor Supabase: ${msg}`,
      });
      return;
    }
  }

  const { hash, salt } = hashPassword(senha);
  let savedUser: StoredUser;
  const idxById = db.users.findIndex((u) => u.id === userId || u.email.toLowerCase() === email);
  if (idxById >= 0) {
    const prev = db.users[idxById];
    savedUser = {
      ...prev,
      id: userId,
      nome,
      empresa,
      telefone,
      email,
      passwordHash: hash,
      passwordSalt: salt,
      role: 'assinante',
      status: status || 'ativo',
      updatedAt: now,
    };
    db.users[idxById] = savedUser;
  } else {
    savedUser = {
      id: userId,
      nome,
      empresa,
      telefone,
      email,
      passwordHash: hash,
      passwordSalt: salt,
      role: 'assinante',
      status: status || 'ativo',
      createdAt: now,
      updatedAt: now,
    };
    db.users.push(savedUser);
  }

  if (!db.configs[userId]) {
    db.configs[userId] = createDefaultConfig(userId);
  }
  saveDb(db);

  res.status(200).json({ assinante: publicPerfil(savedUser) });
});

app.patch('/api/admin/assinantes/:id/status', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  const id = String(req.params.id || '');
  const statusRaw = String(req.body?.status || '');
  if (!['ativo', 'bloqueado', 'vencido'].includes(statusRaw)) {
    res.status(400).json({ error: 'Status inválido. Use ativo, bloqueado ou vencido.' });
    return;
  }
  const status = statusRaw as UserStatus;

  const db = loadDb();
  const user = db.users.find((u) => u.id === id && u.role === 'assinante');
  if (!user) {
    res.status(404).json({ error: 'Assinante não encontrado.' });
    return;
  }

  if (IS_SUPABASE_ADMIN_READY) {
    await fetch(`${SUPABASE_URL}/rest/v1/perfis?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      },
      body: JSON.stringify({ status, updated_at: new Date().toISOString() }),
    }).catch(() => {});
  }

  user.status = status;
  user.updatedAt = new Date().toISOString();
  saveDb(db);

  res.json({ assinante: publicPerfil(user) });
});

// ---------------------------------------------------------------------------
// Subscriber Settings (Configurações Padrão)
// ---------------------------------------------------------------------------
app.get('/api/config', requireAuth, (req: AuthedRequest, res) => {
  const db = loadDb();
  const uid = req.user!.id;
  if (!db.configs[uid]) {
    db.configs[uid] = createDefaultConfig(uid);
    saveDb(db);
  }
  res.json({ config: db.configs[uid] });
});

app.put('/api/config', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const body = req.body || {};
  const precos = Array.isArray(body.precosMateriais) ? body.precosMateriais : DEFAULT_MATERIAIS;
  const diarias = Array.isArray(body.diariasFuncoes) ? body.diariasFuncoes : DEFAULT_DIARIAS;

  const updated = {
    userId: uid,
    percentualEncargos: Math.max(0, Math.min(200, Number(body.percentualEncargos) || 0)),
    tipoImposto: body.tipoImposto === 'mei_fixo' ? 'mei_fixo' : 'simples',
    percentualImposto: Math.max(0, Math.min(50, Number(body.percentualImposto) || 0)),
    valorMeiMensal: Math.max(0, Number(body.valorMeiMensal) || 0),
    margemLucroPadrao: Math.max(0, Math.min(80, Number(body.margemLucroPadrao) || 25)),
    precosMateriais: precos.map((m: Record<string, unknown>) => ({
      id: String(m.id || crypto.randomUUID()),
      nome: String(m.nome || 'Material').slice(0, 100),
      categoria: ['pintura', 'alvenaria', 'piso', 'eletrica_hidraulica'].includes(String(m.categoria))
        ? String(m.categoria)
        : 'pintura',
      unidadeEmbalagem: String(m.unidadeEmbalagem || 'Unidade').slice(0, 60),
      conteudoPorEmbalagem: String(m.conteudoPorEmbalagem || '').slice(0, 40),
      precoUnitario: Math.max(0, Number(m.precoUnitario) || 0),
      perdaPadraoPct: Math.max(0, Math.min(50, Number(m.perdaPadraoPct) || 10)),
    })),
    diariasFuncoes: diarias.map((d: Record<string, unknown>) => ({
      id: String(d.id || crypto.randomUUID()),
      funcao: String(d.funcao || 'Ajudante').slice(0, 60),
      valorDiaria: Math.max(0, Number(d.valorDiaria) || 0),
    })),
    updatedAt: new Date().toISOString(),
  };

  const db = loadDb();
  db.configs[uid] = updated;
  saveDb(db);
  res.json({ config: updated });
});

// ---------------------------------------------------------------------------
// Subscriber AI BYOK Config (saved in perfis table per authenticated user)
// ---------------------------------------------------------------------------
app.get('/api/config/ia', requireAuth, (req: AuthedRequest, res) => {
  const user = req.user!;
  const provider = normalizeProvider(user.ia_provider);
  const models = getEffectiveModels(user, provider);
  const serverFallbackProviders = getServerFallbackProviders();
  res.json({
    ia_provider: provider,
    ia_account_id: (user.ia_account_id || '').trim(),
    ia_modelo_texto: models.textModel,
    ia_modelo_imagem_editar: models.editImageModel,
    ia_modelo_imagem_criar: models.createImageModel,
    ia_has_api_key: Boolean(user.ia_api_key && user.ia_api_key.trim()),
    ia_api_key_masked: maskApiKey(user.ia_api_key),
    has_server_fallback: serverFallbackProviders.length > 0,
    server_fallback_providers: serverFallbackProviders,
  });
});

app.put('/api/config/ia', requireAuth, async (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const provider = normalizeProvider(req.body?.ia_provider);
  const defaults = AI_DEFAULT_MODELS[provider];
  const modeloTexto = String(req.body?.ia_modelo_texto || '').trim().slice(0, 140) || defaults.text;
  const modeloImagemEditar =
    String(req.body?.ia_modelo_imagem_editar || req.body?.ia_modelo_imagem || '')
      .trim()
      .slice(0, 140) || defaults.editImage;
  const modeloImagemCriar =
    String(req.body?.ia_modelo_imagem_criar || req.body?.ia_modelo_imagem || '')
      .trim()
      .slice(0, 140) || defaults.createImage;
  const newAccountId =
    typeof req.body?.ia_account_id === 'string' ? req.body.ia_account_id.trim().slice(0, 160) : undefined;
  const newKeyRaw = typeof req.body?.ia_api_key === 'string' ? req.body.ia_api_key.trim() : '';
  const clearApiKey = Boolean(req.body?.clearApiKey);

  const db = loadDb();
  const user = db.users.find((u) => u.id === uid);
  if (!user) {
    res.status(404).json({ error: 'Perfil não encontrado.' });
    return;
  }

  user.ia_provider = provider;
  user.ia_modelo_texto = modeloTexto;
  user.ia_modelo_imagem_editar = modeloImagemEditar;
  user.ia_modelo_imagem_criar = modeloImagemCriar;
  if (clearApiKey) {
    user.ia_api_key = '';
    user.ia_account_id = '';
  } else {
    if (newAccountId !== undefined) {
      user.ia_account_id = newAccountId;
    }
    if (newKeyRaw) {
      user.ia_api_key = newKeyRaw.slice(0, 300);
    }
  }
  user.updatedAt = new Date().toISOString();
  saveDb(db);

  if (IS_SUPABASE_ADMIN_READY) {
    await fetch(`${SUPABASE_URL}/rest/v1/perfis?id=eq.${encodeURIComponent(uid)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      },
      body: JSON.stringify({
        ia_provider: user.ia_provider,
        ia_account_id: user.ia_account_id || null,
        ia_api_key: user.ia_api_key || null,
        ia_modelo_texto: user.ia_modelo_texto,
        ia_modelo_imagem_editar: user.ia_modelo_imagem_editar,
        ia_modelo_imagem_criar: user.ia_modelo_imagem_criar,
        updated_at: user.updatedAt,
      }),
    }).catch(() => {});
  }

  const serverFallbackProviders = getServerFallbackProviders();
  res.json({
    ia_provider: user.ia_provider,
    ia_account_id: (user.ia_account_id || '').trim(),
    ia_modelo_texto: user.ia_modelo_texto,
    ia_modelo_imagem_editar: user.ia_modelo_imagem_editar,
    ia_modelo_imagem_criar: user.ia_modelo_imagem_criar,
    ia_has_api_key: Boolean(user.ia_api_key && user.ia_api_key.trim()),
    ia_api_key_masked: maskApiKey(user.ia_api_key),
    has_server_fallback: serverFallbackProviders.length > 0,
    server_fallback_providers: serverFallbackProviders,
  });
});

app.post('/api/config/ia/test', requireAuth, async (req: AuthedRequest, res) => {
  const user = req.user!;
  const provider = normalizeProvider(req.body?.ia_provider || user.ia_provider);
  const typedAccountId =
    typeof req.body?.ia_account_id === 'string' ? req.body.ia_account_id.trim() : '';
  const typedKey = typeof req.body?.ia_api_key === 'string' ? req.body.ia_api_key.trim() : '';

  if (provider === 'cloudflare') {
    const accountId =
      typedAccountId ||
      (user.ia_account_id && user.ia_account_id.trim()) ||
      (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
    const apiKey =
      typedKey ||
      (user.ia_api_key && user.ia_api_key.trim()) ||
      (process.env.CLOUDFLARE_API_TOKEN || '').trim();

    if (!accountId || !apiKey) {
      res.json({
        ok: false,
        error: 'Informe o Cloudflare Account ID e o Cloudflare API Token para testar a conexão.',
      });
      return;
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 25_000);
    try {
      const cfUrl = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/@cf/black-forest-labs/flux-1-schnell`;
      const r = await fetch(cfUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          prompt: 'clean modern brazilian living room',
          steps: 1,
        }),
        signal: ctrl.signal,
      });
      const data = (await r.json().catch(() => null)) as {
        success?: boolean;
        result?: { image?: string };
        errors?: Array<{ message?: string; code?: number }>;
      } | null;

      if (r.ok && data?.result?.image) {
        res.json({
          ok: true,
          message:
            'Conexão OK — Cloudflare Workers AI (@cf/black-forest-labs/flux-1-schnell) respondeu corretamente.',
        });
        return;
      }

      const apiMsg =
        data?.errors?.map((e) => e.message).filter(Boolean).join('; ') || `HTTP ${r.status}`;
      res.json({
        ok: false,
        error: `Cloudflare Workers AI recusou a requisição: ${apiMsg}`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao conectar.';
      res.json({
        ok: false,
        error: `Falha ao contatar Cloudflare Workers AI: ${msg}`,
      });
    } finally {
      clearTimeout(timer);
    }
    return;
  }

  const apiKey =
    typedKey ||
    (user.ia_api_key && user.ia_api_key.trim()) ||
    (provider === 'openai'
      ? (process.env.OPENAI_API_KEY || '').trim()
      : (process.env.GEMINI_API_KEY || '').trim());

  if (!apiKey) {
    res.json({ ok: false, error: 'Informe a Chave da API (API Key) para testar a conexão.' });
    return;
  }

  try {
    if (provider === 'gemini') {
      const ai = getGeminiClient(apiKey);
      const result = await ai.models.generateContent({
        model: AI_DEFAULT_MODELS.gemini.text,
        contents: 'Responda apenas com a palavra: OK',
      });
      if (!result.text) {
        res.json({ ok: true, message: 'Conexão OK (chave Google Gemini validada).' });
        return;
      }
      res.json({
        ok: true,
        message: 'Conexão OK — chave Google Gemini validada com sucesso.',
      });
      return;
    }

    if (provider === 'openai') {
      const r = await fetch('https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      if (!r.ok) {
        const errJson = (await r.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        const apiMsg = errJson?.error?.message || `HTTP ${r.status}`;
        if (isQuotaError(apiMsg, r.status)) {
          res.json({
            ok: false,
            error: `Cota excedida ou sem créditos na conta OpenAI: ${apiMsg}`,
          });
          return;
        }
        res.json({
          ok: false,
          error: `Chave OpenAI inválida ou sem permissão: ${apiMsg}`,
        });
        return;
      }
      res.json({ ok: true, message: 'Conexão OK — chave OpenAI autenticada.' });
      return;
    }

    res.json({ ok: false, error: 'Provedor não suportado.' });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erro ao conectar.';
    if (isQuotaError(msg)) {
      res.json({ ok: false, error: `Cota excedida nesta chave de API: ${msg}` });
      return;
    }
    if (isAuthError(msg)) {
      res.json({ ok: false, error: `Chave inválida ou sem permissão: ${msg}` });
      return;
    }
    res.json({ ok: false, error: `Falha ao validar chave: ${msg}` });
  }
});

// ---------------------------------------------------------------------------
// Clients (isolated strictly by req.user.id)
// ---------------------------------------------------------------------------
app.get('/api/clientes', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const q = String(req.query.q || '').trim().toLowerCase();
  const db = loadDb();
  let list = db.clientes.filter((c) => c.ownerId === uid);
  if (q) {
    list = list.filter(
      (c) =>
        String(c.nome || '').toLowerCase().includes(q) ||
        String(c.endereco || '').toLowerCase().includes(q) ||
        String(c.telefone || '').toLowerCase().includes(q)
    );
  }
  list.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  // Attach quick summary of latest budget & expenses
  const enriched = list.map((c) => {
    const orcamentos = db.orcamentos.filter((o) => o.ownerId === uid && o.clienteId === c.id);
    const latestOrc = orcamentos.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0];
    const despesas = db.despesas.filter((d) => d.ownerId === uid && d.clienteId === c.id);
    const totalGastoDireto = despesas.reduce((acc, d) => acc + (Number(d.valor) || 0), 0);
    return {
      ...c,
      resumo: {
        temOrcamento: Boolean(latestOrc),
        valorCobrado: latestOrc ? Number(latestOrc.valorCobrado) || 0 : 0,
        tipoServico: latestOrc ? String((latestOrc.entradas as Record<string, unknown>)?.tipoServico || '') : '',
        qtdDespesas: despesas.length,
        totalGastoLancado: Math.round(totalGastoDireto * 100) / 100,
      },
    };
  });
  res.json({ clientes: enriched });
});

app.post('/api/clientes', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const nome = String(req.body?.nome || '').trim();
  const telefone = String(req.body?.telefone || '').trim();
  const endereco = String(req.body?.endereco || '').trim();
  const observacoes = String(req.body?.observacoes || '').trim();

  if (!nome || !telefone || !endereco) {
    res.status(400).json({ error: 'Informe nome, telefone/WhatsApp e endereço da obra.' });
    return;
  }

  const now = new Date().toISOString();
  const cliente = {
    id: crypto.randomUUID(),
    ownerId: uid,
    nome: nome.slice(0, 120),
    telefone: telefone.slice(0, 40),
    endereco: endereco.slice(0, 240),
    observacoes: observacoes.slice(0, 1000),
    createdAt: now,
    updatedAt: now,
  };
  const db = loadDb();
  db.clientes.push(cliente);
  saveDb(db);
  res.status(201).json({ cliente });
});

app.patch('/api/clientes/:id', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const id = String(req.params.id || '');
  const db = loadDb();
  const cliente = db.clientes.find((c) => c.id === id && c.ownerId === uid);
  if (!cliente) {
    res.status(404).json({ error: 'Cliente não encontrado.' });
    return;
  }
  if (req.body?.nome) cliente.nome = String(req.body.nome).trim().slice(0, 120);
  if (req.body?.telefone) cliente.telefone = String(req.body.telefone).trim().slice(0, 40);
  if (req.body?.endereco) cliente.endereco = String(req.body.endereco).trim().slice(0, 240);
  if (typeof req.body?.observacoes === 'string') cliente.observacoes = req.body.observacoes.trim().slice(0, 1000);
  cliente.updatedAt = new Date().toISOString();
  saveDb(db);
  res.json({ cliente });
});

app.delete('/api/clientes/:id', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const id = String(req.params.id || '');
  const db = loadDb();
  const idx = db.clientes.findIndex((c) => c.id === id && c.ownerId === uid);
  if (idx === -1) {
    res.status(404).json({ error: 'Cliente não encontrado.' });
    return;
  }
  db.clientes.splice(idx, 1);
  db.orcamentos = db.orcamentos.filter((o) => !(o.ownerId === uid && o.clienteId === id));
  db.despesas = db.despesas.filter((d) => !(d.ownerId === uid && d.clienteId === id));
  saveDb(db);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Orçamentos (strict owner + client check)
// ---------------------------------------------------------------------------
app.get('/api/clientes/:clienteId/orcamentos', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const clienteId = String(req.params.clienteId || '');
  const db = loadDb();
  const cliente = db.clientes.find((c) => c.id === clienteId && c.ownerId === uid);
  if (!cliente) {
    res.status(404).json({ error: 'Cliente não encontrado.' });
    return;
  }
  const orcamentos = db.orcamentos
    .filter((o) => o.ownerId === uid && o.clienteId === clienteId)
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
    .map(signRecordUrls);
  res.json({ orcamentos });
});

app.post('/api/clientes/:clienteId/orcamentos', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const clienteId = String(req.params.clienteId || '');
  const db = loadDb();
  const cliente = db.clientes.find((c) => c.id === clienteId && c.ownerId === uid);
  if (!cliente) {
    res.status(404).json({ error: 'Cliente não encontrado.' });
    return;
  }

  const now = new Date().toISOString();
  const id = typeof req.body?.id === 'string' && req.body.id ? req.body.id : crypto.randomUUID();
  const existingIdx = db.orcamentos.findIndex((o) => o.id === id && o.ownerId === uid && o.clienteId === clienteId);

  const resolveUploadOrDataUrl = (u: unknown): string | null => {
    if (typeof u !== 'string' || !u) return null;
    if (u.startsWith('/api/uploads/')) return u.split('?')[0];
    if (u.startsWith('data:image/')) {
      try {
        const saved = saveImageDataUrl(u, uid);
        return saved.url.split('?')[0];
      } catch {
        return null;
      }
    }
    return null;
  };

  const rawFotoOriginal = req.body?.fotoOriginalUrl ?? req.body?.foto_antes;
  const rawFotoDepois = req.body?.fotoDepoisUrl ?? req.body?.foto_depois_url;

  const payload = {
    id,
    ownerId: uid,
    clienteId,
    entradas: req.body?.entradas || {},
    calculo: req.body?.calculo || {},
    analiseIA: req.body?.analiseIA || null,
    fotoOriginalUrl: resolveUploadOrDataUrl(rawFotoOriginal),
    fotoDepoisUrl: resolveUploadOrDataUrl(rawFotoDepois),
    valorCobrado: Math.max(0, Number(req.body?.calculo?.valorCobrado ?? req.body?.valorCobrado) || 0),
    custoTotalOrcado: Math.max(0, Number(req.body?.calculo?.custoTotalOrcado ?? req.body?.custoTotalOrcado) || 0),
    updatedAt: now,
    createdAt: existingIdx >= 0 ? String(db.orcamentos[existingIdx].createdAt || now) : now,
  };

  if (existingIdx >= 0) {
    db.orcamentos[existingIdx] = payload;
  } else {
    db.orcamentos.push(payload);
  }
  cliente.updatedAt = now;
  saveDb(db);
  const signed = signRecordUrls(payload);
  res.status(existingIdx >= 0 ? 200 : 201).json({
    orcamento: { ...signed, foto_depois_url: signed.fotoDepoisUrl },
  });
});

// ---------------------------------------------------------------------------
// Despesas reais da obra
// ---------------------------------------------------------------------------
app.get('/api/clientes/:clienteId/despesas', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const clienteId = String(req.params.clienteId || '');
  const db = loadDb();
  const cliente = db.clientes.find((c) => c.id === clienteId && c.ownerId === uid);
  if (!cliente) {
    res.status(404).json({ error: 'Cliente não encontrado.' });
    return;
  }
  const despesas = db.despesas
    .filter((d) => d.ownerId === uid && d.clienteId === clienteId)
    .sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')))
    .map(signRecordUrls);
  res.json({ despesas });
});

app.post('/api/clientes/:clienteId/despesas', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const clienteId = String(req.params.clienteId || '');
  const db = loadDb();
  const cliente = db.clientes.find((c) => c.id === clienteId && c.ownerId === uid);
  if (!cliente) {
    res.status(404).json({ error: 'Cliente não encontrado.' });
    return;
  }

  const allowedCats = ['material', 'funcionario', 'encargo', 'imposto', 'deslocamento', 'equipamento', 'outro'];
  const categoria = String(req.body?.categoria || '');
  const descricao = String(req.body?.descricao || '').trim();
  const data = String(req.body?.data || new Date().toISOString().slice(0, 10));
  const valor = Number(req.body?.valor);

  if (!allowedCats.includes(categoria) || !descricao || !Number.isFinite(valor) || valor < 0) {
    res.status(400).json({ error: 'Preencha categoria, descrição e valor válido.' });
    return;
  }

  const rawComprovante = typeof req.body?.comprovanteUrl === 'string' && req.body.comprovanteUrl.startsWith('/api/uploads/')
    ? req.body.comprovanteUrl.split('?')[0]
    : null;

  const despesa = {
    id: crypto.randomUUID(),
    ownerId: uid,
    clienteId,
    categoria,
    descricao: descricao.slice(0, 200),
    data: /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : new Date().toISOString().slice(0, 10),
    valor: Math.round(valor * 100) / 100,
    comprovanteUrl: rawComprovante,
    createdAt: new Date().toISOString(),
  };

  db.despesas.push(despesa);
  cliente.updatedAt = new Date().toISOString();
  saveDb(db);
  res.status(201).json({ despesa: signRecordUrls(despesa) });
});

app.delete('/api/clientes/:clienteId/despesas/:id', requireAuth, (req: AuthedRequest, res) => {
  const uid = req.user!.id;
  const clienteId = String(req.params.clienteId || '');
  const id = String(req.params.id || '');
  const db = loadDb();
  const idx = db.despesas.findIndex((d) => d.id === id && d.ownerId === uid && d.clienteId === clienteId);
  if (idx === -1) {
    res.status(404).json({ error: 'Despesa não encontrada.' });
    return;
  }
  db.despesas.splice(idx, 1);
  saveDb(db);
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Authenticated Uploads (site photos & expense receipts)
// ---------------------------------------------------------------------------
app.post('/api/uploads', requireAuth, (req: AuthedRequest, res) => {
  const dataUrl = String(req.body?.dataUrl || '');
  if (!dataUrl) {
    res.status(400).json({ error: 'Envie uma imagem válida.' });
    return;
  }
  try {
    const saved = saveImageDataUrl(dataUrl, req.user!.id);
    res.status(201).json({ url: saved.url, filename: saved.filename });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Falha ao salvar imagem.' });
  }
});

app.get('/api/uploads/:filename', (req, res) => {
  const filename = String(req.params.filename || '');
  const sig = String(req.query.s || '');
  if (!/^[a-zA-Z0-9._-]+$/.test(filename) || !verifyFileSignature(filename, sig)) {
    res.status(403).json({ error: 'Acesso negado ao arquivo.' });
    return;
  }
  const resolved = path.resolve(UPLOADS_DIR, filename);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Arquivo não encontrado.' });
    return;
  }
  const db = loadDb();
  const meta = db.uploads[filename];
  res.setHeader('Content-Type', meta?.mimeType || 'image/jpeg');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  fs.createReadStream(resolved).pipe(res);
});

// ---------------------------------------------------------------------------
// AI Technical Analysis (JSON Budget Assistance — never blocks budgeting)
// ---------------------------------------------------------------------------
function buildLocalTechnicalAnalysis(params: {
  tipoServico: string;
  padraoAcabamento: string;
  largura: number;
  comprimento: number;
  peDireito: number;
  paginacaoPiso: string;
  observacoes: string;
}) {
  const area = Math.max(1, params.largura * params.comprimento);
  const perimetro = 2 * (params.largura + params.comprimento);
  const areaParede = Math.max(1, perimetro * params.peDireito * 0.85);
  const isReparo = params.tipoServico === 'Pequenos Reparos';
  const isConstrucao = params.tipoServico === 'Construção';
  const estimativaHoras = isReparo ? 6 : Math.round(area * (isConstrucao ? 3.2 : 1.4) + areaParede * 0.35);
  const diasSecagemSugeridos = isReparo ? 0 : params.tipoServico === 'Pintura' ? 1 : isConstrucao ? 5 : 2;
  const promptEn = `Realistic architectural photo after ${params.tipoServico.toLowerCase()} renovation, ${params.padraoAcabamento.toLowerCase()} finish grade, clean modern Brazilian house construction, ${params.largura}m x ${params.comprimento}m room, natural daylight, high detail, 8k`;

  return {
    diagnosticoAmbiente: `Estimativa técnica automática para ${params.tipoServico} (${area.toFixed(1).replace('.', ',')} m² de piso e ${areaParede.toFixed(1).replace('.', ',')} m² de paredes líquidas) em padrão ${params.padraoAcabamento}.${params.observacoes ? ` Observação considerada: ${params.observacoes}.` : ''}`,
    escopoSugerido: [
      `Preparação e proteção do ambiente (${area.toFixed(1).replace('.', ',')} m²)`,
      `Execução de ${params.tipoServico} com paginação ${params.paginacaoPiso} e acabamento ${params.padraoAcabamento}`,
      'Conferência de nível, arremates, limpeza final e entrega ao cliente',
    ],
    riscosObservados: [
      'Confirmar possíveis pontos ocultos de umidade ou rede elétrica/hidráulica na vistoria inicial',
      'Considerar margem de perda técnica na compra de materiais em embalagens fechadas',
    ],
    materiaisAdicionaisSugeridos: isReparo
      ? ['Fita crepe', 'Lona plástica', 'Massa rápida']
      : ['Lona de proteção', 'Fita crepe larga', 'Espaçadores/niveladores', 'Sacos de entulho reforçados'],
    estimativaHoras,
    diasSecagemSugeridos,
    custosInvisiveisSugeridos: {
      deslocamentoCombustivel: isReparo ? 45 : 120,
      alimentacao: isReparo ? 35 : 90,
      aluguelEquipamento: isConstrucao ? 320 : params.tipoServico === 'Reforma' ? 180 : 0,
      cacambaEntulho: isConstrucao ? 450 : params.tipoServico === 'Reforma' ? 380 : 0,
    },
    promptEdicaoAntesDepois: promptEn,
  };
}

app.post('/api/ai/analyze-project', requireAuth, async (req: AuthedRequest, res) => {
  const {
    tipoServico = 'Reforma',
    padraoAcabamento = 'Médio',
    largura = 4,
    comprimento = 5,
    peDireito = 2.8,
    paginacaoPiso = 'reta',
    observacoes = '',
    ambienteLocal = 'sala',
    fotoDataUrl = '',
    fotoUrl = '',
  } = req.body || {};

  const visionCfg = resolveVisionConfig(req.user!);

  const localFallback = () =>
    buildLocalTechnicalAnalysis({
      tipoServico: String(tipoServico),
      padraoAcabamento: String(padraoAcabamento),
      largura: Number(largura) || 4,
      comprimento: Number(comprimento) || 5,
      peDireito: Number(peDireito) || 2.8,
      paginacaoPiso: String(paginacaoPiso),
      observacoes: String(observacoes || ''),
    });

  if (!visionCfg) {
    res.json({
      analise: localFallback(),
      provider: 'calculo_local',
      source: 'calculo_local',
    });
    return;
  }

  const promptText = `Você é um engenheiro civil e orçamentista brasileiro experiente em obras residenciais e pequenos reparos.
Analise os dados abaixo (e a foto do ambiente, se fornecida) e responda ESTRITAMENTE em JSON válido (sem markdown) em Português do Brasil com as chaves exatas:
{
  "diagnosticoAmbiente": "string",
  "escopoSugerido": ["string"],
  "riscosObservados": ["string"],
  "materiaisAdicionaisSugeridos": ["string"],
  "estimativaHoras": number,
  "diasSecagemSugeridos": number,
  "custosInvisiveisSugeridos": {
    "deslocamentoCombustivel": number,
    "alimentacao": number,
    "aluguelEquipamento": number,
    "cacambaEntulho": number
  },
  "promptEdicaoAntesDepois": "string (prompt curto em inglês fotorrealista mantendo a mesma arquitetura e ângulo da foto após concluir o serviço)"
}

Dados da obra:
- Ambiente / local da obra: ${AMBIENTE_PT_LABELS[normalizeAmbienteLocal(ambienteLocal)]}
- Tipo de serviço: ${tipoServico}
- Padrão de acabamento: ${padraoAcabamento}
- Dimensões: ${largura} m (largura) x ${comprimento} m (comprimento), pé-direito ${peDireito} m
- Paginação do piso: ${paginacaoPiso}
- Observações do profissional: ${observacoes || 'Nenhuma'}`;

  let sourceImage: { mimeType: string; data: string } | null = null;
  if (typeof fotoDataUrl === 'string' && fotoDataUrl.startsWith('data:')) {
    sourceImage = parseDataUrl(fotoDataUrl);
  } else if (typeof fotoUrl === 'string' && fotoUrl.startsWith('/api/uploads/')) {
    sourceImage = readUploadAsBase64(fotoUrl, req.user!.id);
  }

  try {
    let rawJsonText = '';

    if (visionCfg.provider === 'gemini') {
      const ai = getGeminiClient(visionCfg.apiKey);
      const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [];
      if (sourceImage) {
        parts.push({ inlineData: { data: sourceImage.data, mimeType: sourceImage.mimeType } });
      }
      parts.push({ text: promptText });

      const response = await ai.models.generateContent({
        model: visionCfg.textModel,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction:
            'Responda sempre em Português do Brasil (exceto promptEdicaoAntesDepois, em inglês). Retorne apenas JSON válido.',
          responseMimeType: 'application/json',
        },
      });
      rawJsonText = response.text?.trim() || '{}';
    } else {
      const content: Array<Record<string, unknown>> = [{ type: 'text', text: promptText }];
      if (sourceImage) {
        content.push({
          type: 'image_url',
          image_url: { url: `data:${sourceImage.mimeType};base64,${sourceImage.data}` },
        });
      }
      const r = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${visionCfg.apiKey}`,
        },
        body: JSON.stringify({
          model: visionCfg.textModel,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content: 'Você é um engenheiro civil brasileiro. Retorne apenas um objeto JSON válido.',
            },
            { role: 'user', content },
          ],
        }),
      });
      if (!r.ok) {
        throw new Error(`OpenAI HTTP ${r.status}`);
      }
      const data = (await r.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawJsonText = data.choices?.[0]?.message?.content || '{}';
    }

    const analise = extractJsonObject(rawJsonText);
    res.json({ analise, provider: visionCfg.provider, source: 'ia_visao' });
  } catch (err) {
    console.warn('[analyze-project:fallback]', err instanceof Error ? err.message : err);
    res.json({
      analise: localFallback(),
      provider: 'calculo_local',
      source: 'calculo_local_fallback',
    });
  }
});

// ---------------------------------------------------------------------------
// Image Generation — Cloudflare Workers AI, OpenAI gpt-image-1, Google Gemini
//   - Authenticated server-side proxy so credentials never leak to browsers
// ---------------------------------------------------------------------------
async function generateCloudflareImage(
  accountId: string,
  apiKey: string,
  promptEng: string
): Promise<string> {
  const cleanAccountId = accountId.trim();
  const cleanKey = apiKey.trim();
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cleanAccountId)}/ai/run/@cf/black-forest-labs/flux-1-schnell`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 35_000);
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cleanKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        prompt: promptEng,
        steps: 4,
      }),
      signal: ctrl.signal,
    });
    const data = (await r.json().catch(() => null)) as {
      success?: boolean;
      result?: { image?: string };
      errors?: Array<{ message?: string; code?: number }>;
    } | null;
    if (!r.ok || !data?.result?.image) {
      const apiMsg =
        data?.errors?.map((e) => e.message).filter(Boolean).join('; ') || `HTTP ${r.status}`;
      throw new Error(`Cloudflare Workers AI: ${apiMsg}`);
    }
    return `data:image/jpeg;base64,${data.result.image}`;
  } finally {
    clearTimeout(timer);
  }
}
type AmbienteLocalObra = 'fachada' | 'sala' | 'cozinha' | 'banheiro' | 'quarto' | 'escritorio';

const AMBIENTE_PT_LABELS: Record<AmbienteLocalObra, string> = {
  fachada: 'Fachada / Área Externa',
  sala: 'Sala de Estar / Jantar',
  cozinha: 'Cozinha / Área Gourmet',
  banheiro: 'Banheiro / Lavabo',
  quarto: 'Quarto / Suíte',
  escritorio: 'Escritório / Loja Comercial',
};

const AMBIENTE_EN_MAP: Record<AmbienteLocalObra, { isExterior: boolean; enName: string }> = {
  fachada: { isExterior: true, enName: 'house facade' },
  sala: { isExterior: false, enName: 'living and dining room' },
  cozinha: { isExterior: false, enName: 'kitchen and gourmet area' },
  banheiro: { isExterior: false, enName: 'bathroom' },
  quarto: { isExterior: false, enName: 'bedroom suite' },
  escritorio: { isExterior: false, enName: 'office and commercial store interior' },
};

function normalizeAmbienteLocal(raw: unknown): AmbienteLocalObra {
  const s = String(raw || '').trim().toLowerCase();
  if (s in AMBIENTE_EN_MAP) return s as AmbienteLocalObra;
  return 'sala';
}

const PT_TO_EN_TERMS: ReadonlyArray<[RegExp, string]> = [
  [/\bporcelanato\b/gi, 'porcelain tile'],
  [/\blaminado\b/gi, 'laminate floor'],
  [/\bvin[ií]lico\b/gi, 'vinyl wood floor'],
  [/\bcer[âa]mica\b/gi, 'ceramic tile'],
  [/\bcimento queimado\b/gi, 'polished concrete'],
  [/\bmadeira\b/gi, 'wood'],
  [/\bm[áa]rmore\b/gi, 'marble'],
  [/\bgranito\b/gi, 'granite'],
  [/\bquartzo\b/gi, 'quartz'],
  [/\bbancada\b/gi, 'countertop'],
  [/\bgesso\b/gi, 'gypsum drywall ceiling'],
  [/\bsanca\b/gi, 'recessed ceiling cove'],
  [/\bforro\b/gi, 'ceiling'],
  [/\bilumina[çc][ãa]o quente\b/gi, 'warm lighting'],
  [/\bilumina[çc][ãa]o natural\b/gi, 'natural lighting'],
  [/\bilumina[çc][ãa]o\b/gi, 'lighting'],
  [/\bspots? de led\b/gi, 'recessed LED spotlights'],
  [/\bbranco quente\b/gi, 'warm white'],
  [/\bbranco gelo\b/gi, 'cool off-white'],
  [/\bbranc[oa]s?\b/gi, 'white'],
  [/\bcinza claro\b/gi, 'light gray'],
  [/\bcinza escuro\b/gi, 'dark gray'],
  [/\bcinza\b/gi, 'gray'],
  [/\bbege claro\b/gi, 'light beige'],
  [/\bbege\b/gi, 'beige'],
  [/\bpret[oa]s?\b/gi, 'black'],
  [/\bverde\b/gi, 'green'],
  [/\bazul\b/gi, 'blue'],
  [/\bamarel[oa]\b/gi, 'yellow'],
  [/\brodap[ée]\b/gi, 'baseboard'],
  [/\bparedes?\b/gi, 'walls'],
  [/\bteto\b/gi, 'ceiling'],
  [/\bpiso\b/gi, 'flooring'],
  [/\bportas?\b/gi, 'door'],
  [/\bjanelas?\b/gi, 'window'],
  [/\bport[ãa]o\b/gi, 'gate'],
  [/\bmuro\b/gi, 'perimeter wall'],
  [/\bchurrasqueira\b/gi, 'built-in BBQ grill'],
  [/\b[áa]rea gourmet\b/gi, 'gourmet patio'],
  [/\bed[íi]cula\b/gi, 'backyard guest pavilion'],
  [/\bpiscina\b/gi, 'swimming pool'],
  [/\bjardim\b/gi, 'landscaped garden'],
  [/\bcal[çc]ada\b/gi, 'paved sidewalk'],
  [/\btextura\b/gi, 'textured plaster'],
  [/\bgrafiato\b/gi, 'textured stucco'],
  [/\bbox\s*(?:com\s*)?meia\s+parede\s+de\s+tijolo\s+de\s+vidro\b/gi, 'a half-wall built with translucent glass blocks separating the shower stall'],
  [/\bmeia\s+parede\s+de\s+tijolo\s+de\s+vidro\b/gi, 'a half-wall built with translucent glass blocks separating the shower stall'],
  [/\btijolos?\s+de\s+vidro\b/gi, 'translucent glass blocks'],
  [/\bblocos?\s+de\s+vidro\b/gi, 'translucent glass blocks'],
  [/\bmeia\s+parede\b/gi, 'half-wall divider'],
  [/\bbalc[ãa]o\s+(?:da\s+)?pia\s+de\s+vidro\b/gi, 'glass vanity sink countertop'],
  [/\bbancada\s+(?:da\s+)?pia\s+de\s+vidro\b/gi, 'glass vanity sink countertop'],
  [/\bpia\s+de\s+vidro\b/gi, 'glass vanity sink countertop'],
  [/\bbalc[ãa]o\b/gi, 'vanity countertop'],
  [/\bcuba\b/gi, 'vessel sink basin'],
  [/\bnicho\b/gi, 'recessed shower niche'],
  [/\bbox\s+meia\s+parede\b/gi, 'shower enclosure with a half wall'],
  [/\bbox\s+de\s+vidro\b/gi, 'frameless glass shower enclosure'],
  [/\bespelho\b/gi, 'modern mirror'],
  [/\barm[áa]rios?\b/gi, 'cabinetry'],
  [/\bpainel ripado\b/gi, 'slatted wood wall panel'],
  [/\bchuveiro\b/gi, 'modern rainfall shower'],
  [/\bducha\b/gi, 'modern shower'],
  [/\bpintura\b/gi, 'paint'],
  [/\btinta\b/gi, 'paint'],
  [/\bfosca\b/gi, 'matte'],
  [/\bacetinad[oa]\b/gi, 'satin finish'],
  [/\bmodern[oa]\b/gi, 'modern'],
  [/\blimp[oa]\b/gi, 'clean'],
  [/\bminimalista\b/gi, 'minimalist'],
  [/\bacabamento impec[áa]vel brasileiro\b/gi, 'high-quality Brazilian finish'],
  [/\bacabamento\b/gi, 'finish'],
  [/\bdiagonal\b/gi, 'diagonal layout'],
  [/\breta\b/gi, 'straight layout'],
];

function adaptDescriptionBasicEn(rawText: string): string {
  let out = rawText.replace(/\s+/g, ' ').trim();
  for (const [pattern, replacement] of PT_TO_EN_TERMS) {
    out = out.replace(pattern, replacement);
  }
  return out.slice(0, 420);
}

async function callCloudflareTextModel(params: {
  accountId: string;
  apiKey: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens?: number;
  temperature?: number;
}): Promise<string> {
  const { accountId, apiKey, systemPrompt, userPrompt, maxTokens = 280, temperature = 0.2 } = params;
  const cfTextUrl = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    accountId.trim()
  )}/ai/run/@cf/meta/llama-3.1-8b-instruct`;

  const resp = await fetch(cfTextUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey.trim()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
      max_tokens: maxTokens,
      temperature,
    }),
  });

  const json = (await resp.json().catch(() => null)) as {
    success?: boolean;
    result?: { response?: unknown };
    errors?: Array<{ message?: string }>;
  } | null;

  if (!resp.ok || json?.success === false) {
    const errMsg = json?.errors?.map((e) => e.message).filter(Boolean).join('; ') || `HTTP ${resp.status}`;
    throw new Error(`Cloudflare Llama 3.1: ${errMsg}`);
  }

  const rawResp = json?.result?.response;
  if (typeof rawResp === 'string') return rawResp.trim();
  if (rawResp && typeof rawResp === 'object') return JSON.stringify(rawResp);
  return '';
}

async function translateScopeToFluxPromptEn(params: {
  rawObservacoes: string;
  ambienteLabel: string;
  ambienteKey: AmbienteLocalObra;
  categoria: string;
  padraoAcabamento: string;
  areaM2: number;
  largura: number;
  comprimento: number;
  peDireito: number;
  paginacaoPiso: string;
  aiCfg: ResolvedAIConfig;
  visionCfg: { provider: 'openai' | 'gemini'; apiKey: string; textModel: string } | null;
}): Promise<string> {
  const {
    rawObservacoes,
    ambienteLabel,
    ambienteKey,
    categoria,
    padraoAcabamento,
    areaM2,
    largura,
    comprimento,
    peDireito,
    paginacaoPiso,
    aiCfg,
    visionCfg,
  } = params;
  const cleaned = rawObservacoes.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';

  const areaStr = areaM2.toFixed(1).replace('.', ',');
  const systemPrompt =
    'You are an architectural prompt engineer. Return ONLY the final English photorealistic image generation prompt, with no quotes, no preamble, and no explanations.';
  const userPrompt = `Traduza e transforme fielmente o pedido do cliente em um prompt fotorealista de arquitetura em inglês.
- Inclua instruções espaciais claras para estruturas dividindo o ambiente (ex: 'meia parede de tijolo de vidro' -> 'a half-wall built with translucent glass blocks separating the shower stall').
- Inclua obrigatoriamente cada material, cor e estrutura mencionada pelo cliente (ex: 'balcao da pia de vidro' -> 'glass vanity sink countertop').
- Aplique o padrão brasileiro e restrições negativas obrigatórias: 'Brazilian modern ${ambienteKey === 'banheiro' ? 'bathroom' : 'interior'}, no wall radiator, no towel warmer radiator${ambienteKey === 'banheiro' && !/banheira|hidro|ofuro|ofurô/i.test(cleaned) ? ', no bathtub' : ''}'.
- Retorne apenas o prompt em inglês.

Dados da obra:
- Ambiente: ${ambienteLabel}
- Categoria: ${categoria}
- Padrão de acabamento: ${padraoAcabamento}
- Dimensões: ${largura}m × ${comprimento}m (${areaStr}m², pé-direito ${peDireito}m)
- Paginação do piso: ${paginacaoPiso}
- Pedido do cliente / observações técnicas: ${cleaned.slice(0, 700)}`;

  try {
    if (aiCfg.provider === 'cloudflare' && aiCfg.accountId.trim() && aiCfg.apiKey.trim()) {
      const translated = await callCloudflareTextModel({
        accountId: aiCfg.accountId,
        apiKey: aiCfg.apiKey,
        systemPrompt,
        userPrompt,
        maxTokens: 320,
        temperature: 0.15,
      });
      const cleanOut = translated.replace(/^["'`]+|["'`]+$/g, '').replace(/\s+/g, ' ').trim();
      if (cleanOut) return cleanOut.slice(0, 900);
    } else if (visionCfg?.provider === 'gemini') {
      const ai = getGeminiClient(visionCfg.apiKey);
      const result = await ai.models.generateContent({
        model: visionCfg.textModel,
        contents: userPrompt,
        config: { systemInstruction: systemPrompt, temperature: 0.15 },
      });
      const translated = (result.text || '').replace(/^["'`]+|["'`]+$/g, '').replace(/\s+/g, ' ').trim();
      if (translated) return translated.slice(0, 900);
    } else if (visionCfg?.provider === 'openai') {
      const r = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${visionCfg.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: visionCfg.textModel,
          max_tokens: 320,
          temperature: 0.15,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (r.ok) {
        const data = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
        const translated = (data.choices?.[0]?.message?.content || '')
          .replace(/^["'`]+|["'`]+$/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        if (translated) return translated.slice(0, 900);
      }
    }
  } catch (err) {
    console.warn('[before-after:translate-prompt]', err instanceof Error ? err.message : err);
  }

  // Deterministic fallback when no text LLM is available
  const basic = adaptDescriptionBasicEn(cleaned);
  const noBathtub =
    ambienteKey === 'banheiro' && !/banheira|hidro|ofuro|ofurô/i.test(cleaned)
      ? ', strictly no bathtub'
      : '';
  return `${basic}${noBathtub}`;
}

const SERVICE_EN_MAP: Record<string, string> = {
  Pintura: 'freshly painted smooth walls',
  Reforma: 'full renovation',
  Construção: 'newly built structure',
  'Pequenos Reparos': 'restored and repaired finishes',
};

const FINISH_EN_MAP: Record<string, string> = {
  Econômico: 'clean neat economical finish',
  Médio: 'mid-range modern contemporary finish',
  Alto: 'high-end luxury modern architectural finish',
};

async function extractPhotoStructureEn(
  sourceImage: { mimeType: string; data: string },
  visionCfg: { provider: 'openai' | 'gemini'; apiKey: string; textModel: string } | null
): Promise<string> {
  if (!visionCfg) return '';
  const instruction =
    'In one short English sentence (max 35 words), describe ONLY the fixed architectural structure and camera angle of this photo: room or exterior type, camera perspective, wall/door/window/gate/roof positions. Ignore mess or damage.';
  try {
    if (visionCfg.provider === 'gemini') {
      const ai = getGeminiClient(visionCfg.apiKey);
      const result = await ai.models.generateContent({
        model: visionCfg.textModel,
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { data: sourceImage.data, mimeType: sourceImage.mimeType } },
              { text: instruction },
            ],
          },
        ],
      });
      return (result.text || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    }
    const r = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${visionCfg.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: visionCfg.textModel,
        max_tokens: 80,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: instruction },
              {
                type: 'image_url',
                image_url: { url: `data:${sourceImage.mimeType};base64,${sourceImage.data}` },
              },
            ],
          },
        ],
      }),
    });
    if (!r.ok) return '';
    const data = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return (data.choices?.[0]?.message?.content || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  } catch {
    return '';
  }
}

app.post('/api/ai/before-after', requireAuth, async (req: AuthedRequest, res) => {
  const aiCfg = resolveUserAIConfig(req.user!);
  const visionCfg = resolveVisionConfig(req.user!);

  const {
    modo = '',
    foto_antes = '',
    fotoDataUrl = '',
    fotoUrl = '',
    tipoServico = 'Reforma',
    padraoAcabamento = 'Médio',
    largura = 4,
    comprimento = 5,
    peDireito = 2.8,
    paginacaoPiso = 'reta',
    observacoes = '',
    estiloVisualIA = '',
    ambienteLocal = 'sala',
    promptCustom = '',
  } = req.body || {};

  const rawBase64Candidate =
    (typeof foto_antes === 'string' && foto_antes.startsWith('data:') && foto_antes) ||
    (typeof fotoDataUrl === 'string' && fotoDataUrl.startsWith('data:') && fotoDataUrl) ||
    '';

  let sourceImage: { mimeType: string; data: string } | null = null;
  if (modo !== 'criar') {
    if (rawBase64Candidate) {
      sourceImage = parseDataUrl(rawBase64Candidate);
    } else if (typeof fotoUrl === 'string' && fotoUrl.startsWith('/api/uploads/')) {
      sourceImage = readUploadAsBase64(fotoUrl, req.user!.id);
    } else if (
      typeof foto_antes === 'string' &&
      foto_antes.length > 100 &&
      !foto_antes.startsWith('/api/')
    ) {
      sourceImage = { mimeType: 'image/jpeg', data: foto_antes.trim() };
    }
  }

  const isEditMode = Boolean(sourceImage);
  const ambienteKey = normalizeAmbienteLocal(ambienteLocal);
  const ambienteInfo = AMBIENTE_EN_MAP[ambienteKey];
  const serviceEn = SERVICE_EN_MAP[String(tipoServico)] || 'full renovation';
  const finishEn = FINISH_EN_MAP[String(padraoAcabamento)] || 'modern contemporary finish';
  const w = Number(largura) > 0 ? Number(largura) : 4;
  const l = Number(comprimento) > 0 ? Number(comprimento) : 5;
  const h = Number(peDireito) > 0 ? Number(peDireito) : 2.8;
  const styleText = String(estiloVisualIA || '').trim();
  const obsText = String(observacoes || '').trim();
  const combinedDetailsRaw = [styleText, obsText, String(promptCustom || '').trim()]
    .filter(Boolean)
    .join(', ');

  const areaM2 = Number((w * l).toFixed(2));
  const [structureHint, translatedPromptEn] = await Promise.all([
    sourceImage && visionCfg ? extractPhotoStructureEn(sourceImage, visionCfg) : Promise.resolve(''),
    translateScopeToFluxPromptEn({
      rawObservacoes: combinedDetailsRaw,
      ambienteLabel: AMBIENTE_PT_LABELS[ambienteKey] || 'Sala de Estar',
      ambienteKey,
      categoria: String(tipoServico || 'Reforma'),
      padraoAcabamento: String(padraoAcabamento || 'Médio'),
      areaM2,
      largura: w,
      comprimento: l,
      peDireito: h,
      paginacaoPiso: String(paginacaoPiso || 'reta'),
      aiCfg,
      visionCfg,
    }),
  ]);

  const wantsBathtub = /banheira|hidro|ofuro|ofurô/i.test(combinedDetailsRaw);
  const brazilianConstraints = ambienteInfo.isExterior
    ? 'Brazilian modern residential facade, no European wall fixtures'
    : ambienteKey === 'banheiro'
      ? `Brazilian modern bathroom, no wall radiator${wantsBathtub ? '' : ', no bathtub, compact walk-in shower only'}`
      : 'Brazilian modern interior, no wall radiator';

  const floorLayoutEn = paginacaoPiso === 'diagonal' ? 'diagonal flooring layout' : 'straight flooring layout';
  const sceneLead = ambienteInfo.isExterior
    ? 'Realistic architectural exterior photo of a renovated modern Brazilian house facade'
    : `Realistic interior design architectural photo of a renovated Brazilian ${ambienteInfo.enName}`;

  const promptEng = [
    structureHint
      ? `Keep the exact camera angle and architectural structure: ${structureHint}.`
      : isEditMode
        ? ambienteInfo.isExterior
          ? 'Keep the exact exterior building architecture, roofline, gate, and camera perspective.'
          : 'Keep the exact room architecture, doors, windows, and camera perspective.'
        : '',
    translatedPromptEn
      ? `${translatedPromptEn}`
      : `${sceneLead}, ${serviceEn}, ${finishEn}`,
    brazilianConstraints,
    `${w}m x ${l}m (${areaM2.toFixed(1)} sqm), ceiling height ${h}m, ${floorLayoutEn}`,
    ambienteInfo.isExterior
      ? 'natural daylight, 8k photorealistic architectural photography, no text, no watermark'
      : 'natural indoor lighting, 8k photorealistic architectural photography, no text, no watermark',
  ]
    .filter(Boolean)
    .join(', ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200);

  let fotoDepoisDataUrl = '';
  let modelUsed = '';
  let errorMsg = '';

  // Check if credentials are configured
  if (aiCfg.provider === 'cloudflare') {
    if (!aiCfg.accountId || !aiCfg.apiKey) {
      res.json({
        modo: isEditMode ? 'editar' : 'criar',
        model: '@cf/black-forest-labs/flux-1-schnell',
        prompt_eng: promptEng,
        foto_depois_url: '',
        fotoDepoisUrl: '',
        provider: 'cloudflare',
        error:
          'Configure seu Cloudflare Account ID e Cloudflare API Token em Configurações > Configuração de IA para gerar a prévia visual.',
      });
      return;
    }

    try {
      fotoDepoisDataUrl = await generateCloudflareImage(aiCfg.accountId, aiCfg.apiKey, promptEng);
      modelUsed = '@cf/black-forest-labs/flux-1-schnell';
      try {
        saveImageDataUrl(fotoDepoisDataUrl, req.user!.id);
      } catch {
        // Keep base64 data URL directly
      }
    } catch (err) {
      errorMsg =
        err instanceof Error
          ? err.message
          : 'Erro desconhecido ao gerar imagem na Cloudflare Workers AI.';
      console.warn('[before-after:cloudflare]', errorMsg);
    }
  } else if (aiCfg.provider === 'openai') {
    if (!aiCfg.apiKey) {
      res.json({
        modo: isEditMode ? 'editar' : 'criar',
        model: 'gpt-image-1',
        prompt_eng: promptEng,
        foto_depois_url: '',
        fotoDepoisUrl: '',
        provider: 'openai',
        error:
          'Configure sua Chave da API da OpenAI em Configurações > Configuração de IA para gerar a prévia visual.',
      });
      return;
    }

    try {
      let r: globalThis.Response;
      if (isEditMode && sourceImage) {
        const imgBytes = Buffer.from(sourceImage.data, 'base64');
        const form = new FormData();
        form.append('model', 'gpt-image-1');
        form.append('prompt', promptEng);
        form.append('size', '1024x1024');
        form.append(
          'image',
          new Blob([new Uint8Array(imgBytes)], { type: sourceImage.mimeType }),
          sourceImage.mimeType === 'image/png' ? 'foto.png' : 'foto.jpg'
        );
        r = await fetch('https://api.openai.com/v1/images/edits', {
          method: 'POST',
          headers: { Authorization: `Bearer ${aiCfg.apiKey}` },
          body: form,
        });
      } else {
        r = await fetch('https://api.openai.com/v1/images/generations', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${aiCfg.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: 'gpt-image-1',
            prompt: promptEng,
            size: '1024x1024',
          }),
        });
      }

      const data = (await r.json().catch(() => null)) as {
        data?: Array<{ b64_json?: string }>;
        error?: { message?: string };
      } | null;

      if (!r.ok) {
        const apiMsg = data?.error?.message || `HTTP ${r.status}`;
        throw new Error(`OpenAI: ${apiMsg}`);
      }
      const b64 = data?.data?.[0]?.b64_json;
      if (!b64) {
        throw new Error('OpenAI não retornou dados base64 da imagem.');
      }
      fotoDepoisDataUrl = `data:image/png;base64,${b64}`;
      modelUsed = 'gpt-image-1';
      try {
        saveImageDataUrl(fotoDepoisDataUrl, req.user!.id);
      } catch {
        // Keep base64 data URL directly
      }
    } catch (err) {
      errorMsg =
        err instanceof Error ? err.message : 'Erro desconhecido ao gerar imagem na OpenAI.';
      console.warn('[before-after:openai]', errorMsg);
    }
  } else if (aiCfg.provider === 'gemini') {
    if (!aiCfg.apiKey) {
      res.json({
        modo: isEditMode ? 'editar' : 'criar',
        model: 'gemini-2.5-flash-image',
        prompt_eng: promptEng,
        foto_depois_url: '',
        fotoDepoisUrl: '',
        provider: 'gemini',
        error:
          'Configure sua Chave da API do Google Gemini em Configurações > Configuração de IA para gerar a prévia visual.',
      });
      return;
    }

    try {
      const ai = getGeminiClient(aiCfg.apiKey);
      const parts: Array<{ text: string } | { inlineData: { data: string; mimeType: string } }> = [];
      if (sourceImage) {
        parts.push({ inlineData: { data: sourceImage.data, mimeType: sourceImage.mimeType } });
      }
      parts.push({ text: promptEng });

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: [{ role: 'user', parts }],
        config: { responseModalities: ['IMAGE', 'TEXT'] },
      });
      const respParts = response.candidates?.[0]?.content?.parts ?? [];
      const imgPart = respParts.find((p) => Boolean(p.inlineData?.data));
      if (!imgPart?.inlineData?.data) {
        throw new Error('Google Gemini não retornou imagem para este prompt.');
      }
      const mime = imgPart.inlineData.mimeType || 'image/png';
      fotoDepoisDataUrl = `data:${mime};base64,${imgPart.inlineData.data}`;
      modelUsed = 'gemini-2.5-flash-image';
      try {
        saveImageDataUrl(fotoDepoisDataUrl, req.user!.id);
      } catch {
        // Keep base64 data URL directly
      }
    } catch (err) {
      const rawMsg =
        err instanceof Error ? err.message : 'Erro desconhecido ao gerar imagem no Google Gemini.';
      errorMsg = rawMsg.startsWith('Google Gemini') ? rawMsg : `Google Gemini: ${rawMsg}`;
      console.warn('[before-after:gemini]', errorMsg);
    }
  }

  res.json({
    modo: isEditMode ? 'editar' : 'criar',
    model: modelUsed,
    prompt_eng: promptEng,
    foto_depois_url: fotoDepoisDataUrl,
    fotoDepoisUrl: fotoDepoisDataUrl,
    provider: aiCfg.provider,
    error: errorMsg || undefined,
    aviso: errorMsg || undefined,
  });
});

// ---------------------------------------------------------------------------
// Furniture & Decor Suggestions ("Mobilie Igual ao Projeto" — separate from budget)
// ---------------------------------------------------------------------------
interface FurnitureSuggestion {
  id: string;
  item: string;
  tipoChave?: string;
  categoria: string;
  estilo: string;
  cor: string;
  larguraCm?: number;
  alturaCm?: number;
  dimensoes: string;
  precoEstimado: number;
}

function buildCuratedFurnitureSuggestions(params: {
  ambienteLocal: AmbienteLocalObra;
  largura: number;
  comprimento: number;
  padraoAcabamento: string;
}): FurnitureSuggestion[] {
  const { ambienteLocal, largura, comprimento, padraoAcabamento } = params;
  const mult = padraoAcabamento === 'Alto' ? 1.55 : padraoAcabamento === 'Econômico' ? 0.72 : 1;
  const scale = (n: number) => Math.round((n * mult) / 10) * 10;
  const span = Math.max(2.0, Math.min(largura, comprimento));
  const sofaW = Math.min(2.6, Math.max(1.8, Number((span * 0.58).toFixed(2))));
  const rugW = Number(Math.min(largura - 0.8, 2.0).toFixed(2));
  const rugL = Number(Math.min(comprimento - 0.8, 2.5).toFixed(2));
  const fmtM = (n: number) => n.toFixed(2).replace('.', ',');

  const catalogs: Record<AmbienteLocalObra, FurnitureSuggestion[]> = {
    sala: [
      { id: 'f1', item: `Sofá retrátil 3 lugares`, categoria: 'Móvel', estilo: 'Contemporâneo', cor: 'Cinza claro', dimensoes: `${fmtM(sofaW)} × 0,95 m`, precoEstimado: scale(2690) },
      { id: 'f2', item: 'Mesa de jantar 6 lugares', categoria: 'Móvel', estilo: 'Moderno natural', cor: 'Madeira freijó / off-white', dimensoes: '1,60 × 0,90 m', precoEstimado: scale(2190) },
      { id: 'f3', item: 'Rack / Painel para TV com nichos', categoria: 'Móvel', estilo: 'Minimalista', cor: 'Freijó e preto fosco', dimensoes: '1,80 × 0,40 m', precoEstimado: scale(1150) },
      { id: 'f4', item: 'Pendente moderno acima da mesa', categoria: 'Iluminação', estilo: 'Industrial leve', cor: 'Preto fosco', dimensoes: 'Ø 0,45 m (luz 3000K)', precoEstimado: scale(420) },
      { id: 'f5', item: 'Tapete geométrico de pelo baixo', categoria: 'Têxtil', estilo: 'Escandinavo', cor: 'Bege e cinza', dimensoes: `${fmtM(Math.max(1.4, rugW))} × ${fmtM(Math.max(2.0, rugL))} m`, precoEstimado: scale(580) },
      { id: 'f6', item: 'Conjunto de vasos decorativos + planta', categoria: 'Decoração', estilo: 'Natural', cor: 'Terracota e verde', dimensoes: 'Alt. 0,45 m e 1,10 m', precoEstimado: scale(290) },
    ],
    cozinha: [
      { id: 'f1', item: 'Conjunto de banquetas altas para ilha/balcão (3 un)', categoria: 'Móvel', estilo: 'Contemporâneo', cor: 'Preto fosco e caramelo', dimensoes: 'Alt. assento 0,75 m', precoEstimado: scale(1290) },
      { id: 'f2', item: 'Mesa de apoio ou bancada gourmet', categoria: 'Móvel', estilo: 'Moderno', cor: 'Madeira natural e pedra clara', dimensoes: '1,80 × 0,65 m', precoEstimado: scale(1950) },
      { id: 'f3', item: 'Trilho com spots / Pendentes lineares', categoria: 'Iluminação', estilo: 'Minimalista', cor: 'Preto fosco (luz quente)', dimensoes: '1,20 m', precoEstimado: scale(490) },
      { id: 'f4', item: 'Torneira gourmet monocomando', categoria: 'Equipamento', estilo: 'Moderno', cor: 'Preto fosco ou inox escovado', dimensoes: 'Alt. 0,42 m', precoEstimado: scale(520) },
      { id: 'f5', item: 'Prateleiras metálicas decorativas', categoria: 'Decoração', estilo: 'Industrial leve', cor: 'Preto e madeira', dimensoes: '0,90 × 0,25 m (2 un)', precoEstimado: scale(340) },
      { id: 'f6', item: 'Kit porta-condimentos e tábuas de madeira', categoria: 'Decoração', estilo: 'Clean', cor: 'Bambu e vidro', dimensoes: 'Conjunto bancada', precoEstimado: scale(220) },
    ],
    banheiro: [
      { id: 'f1', item: 'Gabinete suspenso com cuba de apoio', categoria: 'Móvel', estilo: 'Contemporâneo', cor: 'Freijó e branco', dimensoes: '0,80 × 0,45 m', precoEstimado: scale(1180) },
      { id: 'f2', item: 'Espelho orgânico ou redondo com LED', categoria: 'Decoração', estilo: 'Moderno', cor: 'Moldura preta ou sem moldura', dimensoes: 'Ø 0,70 m', precoEstimado: scale(460) },
      { id: 'f3', item: 'Kit acessórios de banheiro (5 peças)', categoria: 'Equipamento', estilo: 'Minimalista', cor: 'Preto fosco', dimensoes: 'Padrão parede', precoEstimado: scale(320) },
      { id: 'f4', item: 'Arandelas laterais para espelho (par)', categoria: 'Iluminação', estilo: 'Clean', cor: 'Preto e globo leitoso', dimensoes: '0,15 × 0,25 m', precoEstimado: scale(380) },
      { id: 'f5', item: 'Prateleira/nicho embutido + cestos organizadores', categoria: 'Decoração', estilo: 'Spa natural', cor: 'Bege / bambu', dimensoes: '0,60 × 0,30 m', precoEstimado: scale(210) },
      { id: 'f6', item: 'Tapete antiderrapante atoalhado', categoria: 'Têxtil', estilo: 'Minimalista', cor: 'Off-white / areia', dimensoes: '0,50 × 0,80 m', precoEstimado: scale(95) },
    ],
    quarto: [
      { id: 'f1', item: 'Cama box queen com cabeceira estofada', categoria: 'Móvel', estilo: 'Contemporâneo', cor: 'Linho bege / cinza', dimensoes: '1,60 × 2,00 m', precoEstimado: scale(2490) },
      { id: 'f2', item: 'Par de mesas de cabeceira suspensas', categoria: 'Móvel', estilo: 'Minimalista', cor: 'Madeira clara', dimensoes: '0,45 × 0,35 m (2 un)', precoEstimado: scale(640) },
      { id: 'f3', item: 'Pendentes ou abajures laterais (par)', categoria: 'Iluminação', estilo: 'Aconchegante', cor: 'Dourado fosco / branco', dimensoes: 'Luz quente 2700K', precoEstimado: scale(440) },
      { id: 'f4', item: 'Guarda-roupa ou cômoda clean', categoria: 'Móvel', estilo: 'Moderno', cor: 'Branco fosco e puxador preto', dimensoes: '1,80 × 0,55 m', precoEstimado: scale(2150) },
      { id: 'f5', item: 'Tapete macio lateral/baixo da cama', categoria: 'Têxtil', estilo: 'Aconchegante', cor: 'Off-white texturizado', dimensoes: '1,50 × 2,00 m', precoEstimado: scale(520) },
      { id: 'f6', item: 'Cortina voil com blecaute', categoria: 'Têxtil', estilo: 'Natural', cor: 'Areia / branco quente', dimensoes: `${fmtM(Math.max(2.0, largura * 0.8))} × 2,60 m`, precoEstimado: scale(480) },
    ],
    escritorio: [
      { id: 'f1', item: 'Estação de trabalho / mesa reta', categoria: 'Móvel', estilo: 'Executivo moderno', cor: 'Madeira clara e pé preto', dimensoes: '1,60 × 0,70 m', precoEstimado: scale(1190) },
      { id: 'f2', item: 'Cadeira ergonômica giratória', categoria: 'Móvel', estilo: 'Corporativo clean', cor: 'Preta ou cinza mesh', dimensoes: 'Regulável', precoEstimado: scale(980) },
      { id: 'f3', item: 'Estante / armário baixo organizador', categoria: 'Móvel', estilo: 'Minimalista', cor: 'Branco e freijó', dimensoes: '1,40 × 0,40 m', precoEstimado: scale(890) },
      { id: 'f4', item: 'Luminária linear suspensa LED', categoria: 'Iluminação', estilo: 'Moderno', cor: 'Preto fosco (4000K)', dimensoes: '1,20 m', precoEstimado: scale(450) },
      { id: 'f5', item: 'Dupla de poltronas de espera + mesinha', categoria: 'Móvel', estilo: 'Contemporâneo', cor: 'Terracota / cinza', dimensoes: '0,65 × 0,65 m (cada)', precoEstimado: scale(1350) },
      { id: 'f6', item: 'Quadros minimalistas + planta alta', categoria: 'Decoração', estilo: 'Clean', cor: 'Moldura preta', dimensoes: '0,50 × 0,70 m', precoEstimado: scale(360) },
    ],
    fachada: [
      { id: 'f1', item: 'Arandelas externas efeito facho (kit 4 un)', categoria: 'Iluminação', estilo: 'Arquitetônico moderno', cor: 'Preto fosco IP65', dimensoes: '0,10 × 0,20 m (3000K)', precoEstimado: scale(520) },
      { id: 'f2', item: 'Número residencial retroiluminado em inox/LED', categoria: 'Decoração', estilo: 'Contemporâneo', cor: 'Preto escovado', dimensoes: 'Alt. 0,25 m', precoEstimado: scale(290) },
      { id: 'f3', item: 'Conjunto de vasos vietnamitas/cimento com paisagismo', categoria: 'Decoração', estilo: 'Tropical moderno', cor: 'Cinza grafite e folhagem', dimensoes: 'Alt. 0,70 m a 1,20 m', precoEstimado: scale(890) },
      { id: 'f4', item: 'Banco ou conjunto varanda (2 poltronas)', categoria: 'Móvel', estilo: 'Área externa', cor: 'Corda náutica / madeira', dimensoes: '1,40 × 0,60 m', precoEstimado: scale(1650) },
      { id: 'f5', item: 'Balizadores de jardim em LED (kit 4 un)', categoria: 'Iluminação', estilo: 'Moderno', cor: 'Preto fosco', dimensoes: 'Alt. 0,45 m', precoEstimado: scale(460) },
      { id: 'f6', item: 'Caixa de correio embutida / moderna', categoria: 'Equipamento', estilo: 'Minimalista', cor: 'Preto fosco / inox', dimensoes: '0,30 × 0,20 m', precoEstimado: scale(180) },
    ],
  };

  return catalogs[ambienteLocal] || catalogs.sala;
}

function extractFurnitureArray(raw: unknown): unknown[] {
  const unwrapParsed = (parsed: unknown): unknown[] => {
    if (Array.isArray(parsed)) return parsed;
    if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      for (const key of ['moveis', 'itens', 'items', 'objetos', 'furniture']) {
        if (Array.isArray(obj[key])) return obj[key] as unknown[];
      }
      // Accept the first array of objects containing nome/item if model used a custom key
      for (const val of Object.values(obj)) {
        if (
          Array.isArray(val) &&
          val.length > 0 &&
          typeof val[0] === 'object' &&
          val[0] !== null &&
          ('nome' in (val[0] as object) || 'item' in (val[0] as object))
        ) {
          return val;
        }
      }
    }
    return [];
  };

  if (Array.isArray(raw) || (raw && typeof raw === 'object')) {
    return unwrapParsed(raw);
  }
  if (typeof raw !== 'string') return [];

  const stripArtifacts = (input: string) =>
    input
      .replace(/```(?:json)?/gi, '')
      .replace(/```/g, '')
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/,\s*([}\]])/g, '$1')
      .trim();

  const text = stripArtifacts(raw);
  const candidates: string[] = [];

  const objMatch = text.match(/\{[\s\S]*\}/);
  if (objMatch?.[0]) candidates.push(stripArtifacts(objMatch[0]));

  const arrMatch = text.match(/\[[\s\S]*\]/);
  if (arrMatch?.[0]) candidates.push(stripArtifacts(arrMatch[0]));

  candidates.push(text);

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      const list = unwrapParsed(parsed);
      if (list.length > 0) return list;
    } catch {
      // Try next candidate
    }
  }
  return [];
}

function normalizeVisionFurniture(
  rawList: unknown[],
  ambienteKey: AmbienteLocalObra,
  padraoAcabamento: string,
  observacoes?: string
): FurnitureSuggestion[] {
  return rawList
    .slice(0, 14)
    .map((entry, idx) => {
      const obj = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
      const rawNome = String(obj.nome ?? obj.item ?? '').trim().slice(0, 120);
      const nome = normalizeBrazilianFixtureName(rawNome);
      const tipoChave = String(obj.tipo_chave ?? obj.tipoChave ?? '').trim().slice(0, 60);
      const categoria = String(obj.categoria || 'Móvel').trim().slice(0, 40);
      const cor = String(obj.cor_exata ?? obj.cor ?? '').trim().slice(0, 60);
      const { larguraCm, alturaCm } = normalizeFurnitureDimensionsCm(
        nome,
        obj.largura_cm ?? obj.larguraCm,
        obj.altura_cm ?? obj.alturaCm
      );
      const formattedDims = formatFurnitureDimensionsCm(larguraCm, alturaCm);
      const fallbackDims = String(obj.dimensoes_sugeridas ?? obj.dimensoes ?? 'Sob medida')
        .trim()
        .slice(0, 60);
      const precoEstimado = estimateBrazilianFurniturePrice({
        nome,
        tipoChave,
        categoria,
        padraoAcabamento,
      });
      return {
        id: `ia_mov_${idx}_${Date.now()}`,
        item: nome,
        tipoChave: tipoChave || undefined,
        categoria,
        estilo: String(obj.estilo || 'Contemporâneo').trim().slice(0, 50),
        cor: cor || 'Não especificada',
        larguraCm,
        alturaCm,
        dimensoes: formattedDims || fallbackDims || 'Sob medida',
        precoEstimado,
      };
    })
    .filter((x) =>
      Boolean(x.item) && isFurnitureCoherentWithRoom(ambienteKey, x.item, x.tipoChave, observacoes)
    );
}

async function resolvePreviewImageBase64(
  fotoDepoisUrl: string,
  ownerId: string
): Promise<{ mimeType: string; data: string } | null> {
  if (!fotoDepoisUrl || typeof fotoDepoisUrl !== 'string') return null;
  const trimmed = fotoDepoisUrl.trim();
  if (trimmed.startsWith('data:')) {
    const clean = trimmed.replace(/\s+/g, '');
    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(clean);
    if (match) {
      return {
        mimeType: match[1] === 'image/jpg' ? 'image/jpeg' : match[1],
        data: match[2],
      };
    }
    return parseDataUrl(trimmed);
  }
  if (trimmed.startsWith('/api/uploads/')) {
    return readUploadAsBase64(trimmed, ownerId);
  }
  return null;
}

async function callCloudflareVisionFurniture(params: {
  accountId: string;
  apiKey: string;
  previewImage: { mimeType: string; data: string };
  systemPrompt: string;
  userPrompt: string;
}): Promise<unknown[]> {
  const { accountId, apiKey, previewImage, systemPrompt, userPrompt } = params;
  const cleanAccountId = accountId.trim();
  const cleanApiKey = apiKey.trim();
  const cfVisionUrl = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    cleanAccountId
  )}/ai/run/@cf/meta/llama-3.2-11b-vision-instruct`;
  const buffer = Buffer.from(previewImage.data, 'base64');
  const imageBytes = [...new Uint8Array(buffer)];

  const runNative = async () =>
    fetch(cfVisionUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cleanApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        image: imageBytes,
        max_tokens: 1500,
        temperature: 0.1,
      }),
    });

  let resp = await runNative();
  let json = (await resp.json().catch(() => null)) as {
    success?: boolean;
    result?: { response?: unknown };
    errors?: Array<{ code?: number; message?: string }>;
  } | null;

  // Handle Meta Llama 3.2 one-time license agreement automatically if required
  const errSummary = (json?.errors || [])
    .map((e) => `${e.code ?? ''} ${e.message ?? ''}`)
    .join(' ')
    .toLowerCase();
  if (
    (!resp.ok || json?.success === false) &&
    (errSummary.includes('agree') || errSummary.includes('license') || errSummary.includes('5016'))
  ) {
    await fetch(cfVisionUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cleanApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ prompt: 'agree' }),
    }).catch(() => null);
    resp = await runNative();
    json = (await resp.json().catch(() => null)) as typeof json;
  }

  if (resp.ok && json?.success !== false && json?.result?.response !== undefined) {
    const items = extractFurnitureArray(json.result.response);
    if (items.length > 0) return items;
  }

  // Fallback to Cloudflare's OpenAI-compatible vision endpoint if native payload wasn't accepted
  const cfOpenAiUrl = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    cleanAccountId
  )}/ai/v1/chat/completions`;
  const compatResp = await fetch(cfOpenAiUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cleanApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: '@cf/meta/llama-3.2-11b-vision-instruct',
      temperature: 0.1,
      max_tokens: 1500,
      messages: [
        { role: 'system', content: systemPrompt },
        {
          role: 'user',
          content: [
            { type: 'text', text: userPrompt },
            {
              type: 'image_url',
              image_url: { url: `data:${previewImage.mimeType};base64,${previewImage.data}` },
            },
          ],
        },
      ],
    }),
  });
  const compatJson = (await compatResp.json().catch(() => null)) as {
    choices?: Array<{ message?: { content?: unknown } }>;
    errors?: Array<{ message?: string }>;
    error?: { message?: string };
  } | null;

  if (!compatResp.ok) {
    const nativeErr =
      json?.errors?.map((e) => e.message).filter(Boolean).join('; ') || `HTTP ${resp.status}`;
    const compatErr =
      compatJson?.error?.message ||
      compatJson?.errors?.map((e) => e.message).filter(Boolean).join('; ') ||
      `HTTP ${compatResp.status}`;
    throw new Error(`Cloudflare Vision: ${nativeErr} | ${compatErr}`);
  }

  const content = compatJson?.choices?.[0]?.message?.content;
  const parsedItems = extractFurnitureArray(content);
  if (parsedItems.length === 0) {
    throw new Error('Cloudflare Vision não retornou lista de móveis em JSON válido.');
  }
  return parsedItems;
}

app.post('/api/ai/suggest-furniture', requireAuth, async (req: AuthedRequest, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  const {
    foto_depois_url = '',
    ambienteLocal = 'sala',
    largura = 4,
    comprimento = 5,
    padraoAcabamento = 'Médio',
    observacoes = '',
  } = req.body || {};

  const ambienteKey = normalizeAmbienteLocal(ambienteLocal);
  const w = Number(largura) > 0 ? Number(largura) : 4;
  const l = Number(comprimento) > 0 ? Number(comprimento) : 5;
  const ambienteLabel = AMBIENTE_PT_LABELS[ambienteKey] || 'Sala de Estar';
  const fallbackItems = buildCuratedFurnitureSuggestions({
    ambienteLocal: ambienteKey,
    largura: w,
    comprimento: l,
    padraoAcabamento: String(padraoAcabamento || 'Médio'),
  }).map((it) => ({
    ...it,
    precoEstimado: estimateBrazilianFurniturePrice({
      nome: it.item,
      categoria: it.categoria,
      padraoAcabamento: String(padraoAcabamento || 'Médio'),
    }),
  }));

  const aiCfg = resolveUserAIConfig(req.user!);
  const previewImage = await resolvePreviewImageBase64(String(foto_depois_url || ''), req.user!.id);

  if (!previewImage) {
    res.json({
      itens: fallbackItems,
      source: 'catalogo_curado',
    });
    return;
  }

  const hasConfiguredKey =
    aiCfg.provider === 'cloudflare'
      ? Boolean(aiCfg.accountId.trim() && aiCfg.apiKey.trim())
      : Boolean(aiCfg.apiKey.trim());

  if (!hasConfiguredKey) {
    res.json({
      itens: fallbackItems,
      source: 'catalogo_curado',
    });
    return;
  }

  const systemPrompt =
    'Responda apenas com JSON válido em Português do Brasil, sem texto fora do JSON e sem markdown. Não informe preços.';

  const userPrompt = `Analise a foto deste ambiente (${ambienteLabel}) e liste os móveis, louças, luminárias, tapetes, quadros e eletrônicos realmente visíveis na imagem.
REGRAS DE NOMENCLATURA BRASILEIRA (OBRIGATÓRIO):
- Use nomes naturais usados em lojas de construção e decoração no Brasil (use "Bancada com cuba" em vez de "Tocador").
- Nunca liste "Banheira" se houver apenas box de chuveiro.
- Ignore completamente aquecedores ou radiadores europeus de parede.
Para cada item, informe:
- nome: nome comercial brasileiro real e específico do objeto visto na foto
- categoria: 'Móvel' | 'Iluminação' | 'Têxtil' | 'Decoração' | 'Eletrônico'
- estilo: estilo visual predominante
- cor_exata: cor real do objeto na foto
- largura_cm: largura aproximada em centímetros (número inteiro)
- altura_cm: altura aproximada em centímetros (número inteiro)
Retorne exclusivamente JSON válido: { "moveis": [ { "nome": "", "categoria": "", "estilo": "", "cor_exata": "", "largura_cm": 0, "altura_cm": 0 } ] }.`;

  try {
    let rawItems: unknown[] = [];
    let modelUsed = '';

    if (aiCfg.provider === 'cloudflare') {
      modelUsed = '@cf/meta/llama-3.2-11b-vision-instruct';
      rawItems = await callCloudflareVisionFurniture({
        accountId: aiCfg.accountId,
        apiKey: aiCfg.apiKey,
        previewImage,
        systemPrompt,
        userPrompt,
      });
    } else if (aiCfg.provider === 'openai') {
      modelUsed = 'gpt-4o-mini';
      const r = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${aiCfg.apiKey.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: modelUsed,
          temperature: 0.1,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            {
              role: 'user',
              content: [
                { type: 'text', text: userPrompt },
                {
                  type: 'image_url',
                  image_url: { url: `data:${previewImage.mimeType};base64,${previewImage.data}` },
                },
              ],
            },
          ],
        }),
      });
      if (!r.ok) {
        const errData = (await r.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(`OpenAI HTTP ${r.status}: ${errData?.error?.message || 'falha na leitura visual'}`);
      }
      const data = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
      rawItems = extractFurnitureArray(data.choices?.[0]?.message?.content || '{}');
    } else if (aiCfg.provider === 'gemini') {
      modelUsed = 'gemini-2.5-flash';
      const ai = getGeminiClient(aiCfg.apiKey.trim());
      const response = await ai.models.generateContent({
        model: modelUsed,
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { data: previewImage.data, mimeType: previewImage.mimeType } },
              { text: userPrompt },
            ],
          },
        ],
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      });
      rawItems = extractFurnitureArray(response.text?.trim() || '{}');
    }

    const normalized = normalizeVisionFurniture(
      rawItems,
      ambienteKey,
      String(padraoAcabamento || 'Médio'),
      String(observacoes || '')
    );
    if (normalized.length > 0) {
      res.json({
        itens: normalized,
        source: 'ia_visao',
        provider: aiCfg.provider,
        model: modelUsed,
      });
      return;
    }

    throw new Error('O modelo de visão não identificou móveis/itens em formato JSON válido.');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('[suggest-furniture:fallback]', msg);
    res.json({
      itens: fallbackItems,
      source: 'catalogo_curado',
      provider: aiCfg.provider,
    });
  }
});

// ---------------------------------------------------------------------------
// Special Materials Extraction from Client Observations (Llama 3.1 + Rules)
// ---------------------------------------------------------------------------
app.post('/api/ai/extract-materials', requireAuth, async (req: AuthedRequest, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const {
    observacoes = '',
    ambienteLocal = 'sala',
    tipoServico = 'Reforma',
    padraoAcabamento = 'Médio',
    largura = 3,
    comprimento = 3,
  } = req.body || {};

  const obsClean = String(observacoes || '').trim();
  if (!obsClean) {
    res.json({ materiais: [], source: 'vazio' });
    return;
  }

  const ruleItems = extractSpecialMaterialsFromObservations({
    observacoes: obsClean,
    largura: Number(largura) || 3,
    comprimento: Number(comprimento) || 3,
    padraoAcabamento: String(padraoAcabamento || 'Médio'),
  });

  const aiCfg = resolveUserAIConfig(req.user!);
  const visionCfg = resolveVisionConfig(req.user!);
  const ambienteKey = normalizeAmbienteLocal(ambienteLocal);
  const ambienteLabel = AMBIENTE_PT_LABELS[ambienteKey] || 'Ambiente interno';

  const systemPrompt =
    'Você é um orçamentista de obras brasileiro. Extraia APENAS materiais/itens especiais citados explicitamente nas observações do cliente (ex: tijolo de vidro + argamassa branca, bancada de vidro temperado + cuba + suporte/mão francesa, nicho, espelho, LED). NÃO repita materiais básicos genéricos de pintura/piso (como tinta comum, massa corrida, rejunte comum, tijolo cerâmico comum). Responda ESTRITAMENTE com JSON válido.';

  const userPrompt = `Extraia os materiais especiais citados neste pedido de obra e retorne JSON no formato:
{ "materiais": [ { "especificacao": "Nome técnico do material", "unidadeCompra": "un | m² | kit | saco 20 kg | par | m linear", "quantidade": 1, "precoUnitario": 100 } ] }

Contexto:
- Ambiente: ${ambienteLabel} (${largura}m × ${comprimento}m)
- Serviço: ${tipoServico}
- Padrão de acabamento: ${padraoAcabamento}
- Observações / pedido do cliente: ${obsClean.slice(0, 800)}`;

  let aiItems: Array<{
    id: string;
    especificacao: string;
    unidadeCompra: string;
    quantidade: number;
    precoUnitario: number;
    tipo: string;
  }> = [];
  let usedAI = false;

  try {
    let rawJsonText = '';
    if (aiCfg.provider === 'cloudflare' && aiCfg.accountId.trim() && aiCfg.apiKey.trim()) {
      rawJsonText = await callCloudflareTextModel({
        accountId: aiCfg.accountId,
        apiKey: aiCfg.apiKey,
        systemPrompt,
        userPrompt,
        maxTokens: 600,
        temperature: 0.1,
      });
      usedAI = true;
    } else if (visionCfg?.provider === 'gemini') {
      const ai = getGeminiClient(visionCfg.apiKey);
      const result = await ai.models.generateContent({
        model: visionCfg.textModel,
        contents: userPrompt,
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: 'application/json',
          temperature: 0.1,
        },
      });
      rawJsonText = result.text?.trim() || '{}';
      usedAI = true;
    } else if (visionCfg?.provider === 'openai') {
      const r = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${visionCfg.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: visionCfg.textModel,
          response_format: { type: 'json_object' },
          temperature: 0.1,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (r.ok) {
        const data = (await r.json()) as { choices?: Array<{ message?: { content?: string } }> };
        rawJsonText = data.choices?.[0]?.message?.content || '{}';
        usedAI = true;
      }
    }

    if (rawJsonText) {
      const parsed = extractJsonObject(rawJsonText);
      const rawArr = Array.isArray(parsed.materiais) ? parsed.materiais : [];
      aiItems = rawArr
        .slice(0, 12)
        .map((entry, idx) => {
          const obj = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
          const spec = String(obj.especificacao ?? obj.nome ?? '').trim().slice(0, 120);
          const unit = String(obj.unidadeCompra ?? obj.unidade ?? 'un').trim().slice(0, 30) || 'un';
          const qty = Math.max(1, Math.round(Number(obj.quantidade) || 1));
          const price = Math.max(1, Math.round(Number(obj.precoUnitario ?? obj.preco_unitario) || 50));
          return {
            id: `obs_mat_ai_${idx}_${Date.now()}`,
            tipo: 'Item Especial',
            especificacao: spec,
            unidadeCompra: unit,
            quantidade: qty,
            precoUnitario: price,
          };
        })
        .filter((x) => Boolean(x.especificacao));
    }
  } catch (err) {
    console.warn('[extract-materials:fallback]', err instanceof Error ? err.message : err);
  }

  // Always start with deterministic keyword items so key items (tijolo de vidro, bancada de vidro, etc.) are guaranteed
  const combined = mergeSpecialMaterials(ruleItems, aiItems);
  res.json({
    materiais: combined,
    source: usedAI ? 'ia_e_regras' : 'regras',
    provider: usedAI ? aiCfg.provider : undefined,
  });
});

// ---------------------------------------------------------------------------
// Vite dev middleware or static dist serving
// ---------------------------------------------------------------------------
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');
  const distIndex = path.resolve(distDir, 'index.html');

  if (isProd && fs.existsSync(distIndex)) {
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(distIndex);
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ObraCerta server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
