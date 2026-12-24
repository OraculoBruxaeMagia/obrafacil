import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AIProvider, ConfiguracaoIA } from '../types/domain';
import { AI_PROVIDER_PRESETS } from '../types/domain';

const PROVIDER_ORDER: AIProvider[] = ['cloudflare', 'openai', 'gemini'];

export const AISettingsSection: React.FC = () => {
  const [provider, setProvider] = useState<AIProvider>('cloudflare');
  const [accountIdInput, setAccountIdInput] = useState('');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [hasSavedKey, setHasSavedKey] = useState(false);
  const [maskedKey, setMaskedKey] = useState('');
  const [serverFallbacks, setServerFallbacks] = useState<AIProvider[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<ConfiguracaoIA>('/api/config/ia')
      .then((res) => {
        if (!active) return;
        const p: AIProvider =
          res.ia_provider && AI_PROVIDER_PRESETS[res.ia_provider]
            ? res.ia_provider
            : 'cloudflare';
        setProvider(p);
        setAccountIdInput(res.ia_account_id || '');
        setHasSavedKey(Boolean(res.ia_has_api_key));
        setMaskedKey(res.ia_api_key_masked || '');
        setServerFallbacks(res.server_fallback_providers || []);
      })
      .catch((err) => {
        if (!active) return;
        setSaveFeedback({
          type: 'err',
          text: err instanceof Error ? err.message : 'Erro ao carregar configuração de IA.',
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleProviderChange = (next: AIProvider) => {
    setProvider(next);
    setShowKey(false);
    setTestResult(null);
    setSaveFeedback(null);
  };

  const hasCurrentServerFallback = serverFallbacks.includes(provider);

  const handleTestKey = async () => {
    setTesting(true);
    setTestResult(null);
    setSaveFeedback(null);
    try {
      const res = await apiFetch<{ ok: boolean; message?: string; error?: string }>(
        '/api/config/ia/test',
        {
          method: 'POST',
          body: JSON.stringify({
            ia_provider: provider,
            ia_account_id: accountIdInput.trim(),
            ia_api_key: apiKeyInput.trim(),
          }),
        }
      );
      if (res.ok) {
        setTestResult({ ok: true, text: res.message || 'Conexão OK' });
      } else {
        setTestResult({ ok: false, text: res.error || 'Falha na validação das credenciais.' });
      }
    } catch (err) {
      setTestResult({
        ok: false,
        text: err instanceof Error ? err.message : 'Erro ao testar a conexão de IA.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveFeedback(null);
    try {
      const res = await apiFetch<ConfiguracaoIA>('/api/config/ia', {
        method: 'PUT',
        body: JSON.stringify({
          ia_provider: provider,
          ia_account_id: provider === 'cloudflare' ? accountIdInput.trim() : accountIdInput.trim(),
          ia_api_key: apiKeyInput.trim(),
        }),
      });
      setAccountIdInput(res.ia_account_id || '');
      setHasSavedKey(Boolean(res.ia_has_api_key));
      setMaskedKey(res.ia_api_key_masked || '');
      setServerFallbacks(res.server_fallback_providers || []);
      setApiKeyInput('');
      setSaveFeedback({
        type: 'ok',
        text: 'Configurações de IA salvas no seu perfil da construtora.',
      });
    } catch (err) {
      setSaveFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao salvar configurações de IA.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async () => {
    setSaving(true);
    setSaveFeedback(null);
    setTestResult(null);
    try {
      const res = await apiFetch<ConfiguracaoIA>('/api/config/ia', {
        method: 'PUT',
        body: JSON.stringify({
          ia_provider: provider,
          ia_account_id: '',
          ia_api_key: '',
          clearApiKey: true,
        }),
      });
      setAccountIdInput('');
      setHasSavedKey(Boolean(res.ia_has_api_key));
      setMaskedKey('');
      setApiKeyInput('');
      setServerFallbacks(res.server_fallback_providers || []);
      setSaveFeedback({
        type: 'ok',
        text: 'Credenciais salvas foram removidas do seu perfil.',
      });
    } catch (err) {
      setSaveFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erro ao remover credenciais.',
      });
    } finally {
      setSaving(false);
    }
  };

  const currentPreset = AI_PROVIDER_PRESETS[provider];
  const canTest =
    provider === 'cloudflare'
      ? Boolean(
          (accountIdInput.trim() && (apiKeyInput.trim() || hasSavedKey)) || hasCurrentServerFallback
        )
      : Boolean(apiKeyInput.trim() || hasSavedKey || hasCurrentServerFallback);

  if (loading) {
    return (
      <div className="rounded-2xl border border-[#E2E5EA] bg-white p-8 text-center text-sm text-slate-500">
        Carregando configurações de IA…
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-5">
      {saveFeedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${
            saveFeedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {saveFeedback.text}
        </div>
      )}

      <section className="space-y-5 rounded-2xl border border-[#E2E5EA] bg-white p-5 sm:p-6">
        <div>
          <h2 className="font-display text-base font-bold text-[#14181F]">
            Configuração de IA da Construtora
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            Escolha o motor para gerar prévias <strong>Antes e Depois</strong> e <strong>Projetos do Zero</strong>. Suas credenciais ficam isoladas apenas no seu perfil.
          </p>
        </div>

        {/* Seletor de provedor */}
        <div>
          <label htmlFor="ia-provider" className="mb-1.5 block text-xs font-semibold text-slate-700">
            Provedor de IA
          </label>
          <select
            id="ia-provider"
            value={provider}
            onChange={(e) => handleProviderChange(e.target.value as AIProvider)}
            className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-[#14181F] outline-none transition focus:border-[#C2410C] focus:ring-2 focus:ring-orange-100"
          >
            {PROVIDER_ORDER.map((id) => {
              const p = AI_PROVIDER_PRESETS[id];
              return (
                <option key={p.id} value={p.id}>
                  {p.optionLabel}
                </option>
              );
            })}
          </select>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>{currentPreset.docsHint}</span>
            {currentPreset.helpUrl && (
              <a
                href={currentPreset.helpUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-[#C2410C] hover:underline"
              >
                <span>{currentPreset.helpLabel}</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              </a>
            )}
          </div>
        </div>

        {/* Campos dinâmicos conforme provedor */}
        {provider === 'cloudflare' ? (
          <div className="space-y-4">
            <div>
              <label
                htmlFor="ia-account-id"
                className="mb-1.5 block text-xs font-semibold text-slate-700"
              >
                Cloudflare Account ID
              </label>
              <input
                id="ia-account-id"
                type="text"
                autoComplete="off"
                value={accountIdInput}
                onChange={(e) => {
                  setAccountIdInput(e.target.value);
                  setTestResult(null);
                }}
                placeholder="Ex.: a1b2c3d4e5f67890abcdef1234567890"
                className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3.5 font-mono text-sm text-[#14181F] outline-none transition focus:border-[#C2410C] focus:ring-2 focus:ring-orange-100"
              />
            </div>

            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="ia-api-key" className="block text-xs font-semibold text-slate-700">
                  Cloudflare API Token
                </label>
                {hasSavedKey && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700">
                    <KeyRound className="h-3.5 w-3.5" />
                    <span>Token salvo: {maskedKey}</span>
                  </span>
                )}
              </div>

              <div className="relative">
                <input
                  id="ia-api-key"
                  type={showKey ? 'text' : 'password'}
                  autoComplete="off"
                  value={apiKeyInput}
                  onChange={(e) => {
                    setApiKeyInput(e.target.value);
                    setTestResult(null);
                  }}
                  placeholder={
                    hasSavedKey
                      ? 'Digite para substituir o token salvo…'
                      : currentPreset.keyPlaceholder
                  }
                  className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-11 font-mono text-sm text-[#14181F] outline-none transition focus:border-[#C2410C] focus:ring-2 focus:ring-orange-100"
                />
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  aria-label={showKey ? 'Ocultar token' : 'Exibir token'}
                  className="absolute right-1 top-1/2 flex min-h-[40px] min-w-[40px] -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="ia-api-key" className="block text-xs font-semibold text-slate-700">
                Chave da API (API Key)
              </label>
              {hasSavedKey && (
                <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700">
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Chave salva: {maskedKey}</span>
                </span>
              )}
            </div>

            <div className="relative">
              <input
                id="ia-api-key"
                type={showKey ? 'text' : 'password'}
                autoComplete="off"
                value={apiKeyInput}
                onChange={(e) => {
                  setApiKeyInput(e.target.value);
                  setTestResult(null);
                }}
                placeholder={
                  hasSavedKey
                    ? 'Digite para substituir a chave salva…'
                    : currentPreset.keyPlaceholder
                }
                className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white pl-3.5 pr-11 font-mono text-sm text-[#14181F] outline-none transition focus:border-[#C2410C] focus:ring-2 focus:ring-orange-100"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? 'Ocultar chave' : 'Exibir chave'}
                className="absolute right-1 top-1/2 flex min-h-[40px] min-w-[40px] -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
        )}

        <div className="flex items-start gap-2 rounded-xl bg-[#F4F5F7] px-3 py-2.5 text-xs text-slate-600">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#C2410C]" />
          <span>
            Suas credenciais ficam salvas apenas para a própria construtora e são enviadas exclusivamente pelo servidor.
            {!hasSavedKey && hasCurrentServerFallback
              ? ' Há uma credencial padrão do servidor disponível como reserva.'
              : ''}
          </span>
        </div>

        {(hasSavedKey || accountIdInput) && (
          <button
            type="button"
            disabled={saving}
            onClick={handleClearKey}
            className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-red-700 hover:underline"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Remover credenciais salvas</span>
          </button>
        )}

        {/* Test result banner */}
        {testResult && (
          <div
            role="status"
            className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
              testResult.ok
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-red-200 bg-red-50 text-red-900'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
            ) : (
              <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" />
            )}
            <div>
              <p className="font-semibold">{testResult.ok ? 'Conexão OK' : 'Falha ao conectar'}</p>
              <p className="mt-0.5 text-xs">{testResult.text}</p>
            </div>
          </div>
        )}

        {/* Action buttons */}
        <div className="flex flex-col gap-2.5 pt-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={testing || !canTest}
            onClick={handleTestKey}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-[#14181F] transition hover:bg-slate-50 disabled:opacity-50"
          >
            {testing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4 text-[#C2410C]" />
            )}
            <span>{testing ? 'Testando…' : 'Testar Conexão'}</span>
          </button>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#C2410C] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#9A3412] disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            <span>{saving ? 'Salvando…' : 'Salvar Configurações de IA'}</span>
          </button>
        </div>
      </section>
    </form>
  );
};
