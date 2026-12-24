-- ObraCerta — Esquema Supabase (PostgreSQL + RLS + Storage)
-- Execute este script no SQL Editor do seu projeto Supabase.

create extension if not exists "pgcrypto";

-- 1. Perfis de acesso (ligado ao auth.users)
create table if not exists public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  empresa text not null default '',
  telefone text not null default '',
  email text not null unique,
  role text not null default 'assinante' check (role in ('admin', 'assinante')),
  status text not null default 'ativo' check (status in ('ativo', 'bloqueado', 'vencido')),
  ia_provider text not null default 'cloudflare' check (ia_provider in ('cloudflare', 'openai', 'gemini')),
  ia_account_id text,
  ia_api_key text,
  ia_modelo_texto text,
  ia_modelo_imagem_editar text,
  ia_modelo_imagem_criar text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Caso a tabela perfis já exista, execute:
-- alter table public.perfis
--   add column if not exists ia_provider text not null default 'cloudflare',
--   add column if not exists ia_account_id text,
--   add column if not exists ia_api_key text,
--   add column if not exists ia_modelo_texto text,
--   add column if not exists ia_modelo_imagem_editar text,
--   add column if not exists ia_modelo_imagem_criar text;

alter table public.perfis enable row level security;

create or replace function public.is_active_admin()
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from public.perfis
    where id = auth.uid() and role = 'admin' and status = 'ativo'
  );
$$;

create policy "Usuário lê o próprio perfil" on public.perfis
  for select using (id = auth.uid() or public.is_active_admin());

create policy "Admin gerencia perfis" on public.perfis
  for all using (public.is_active_admin());

-- 2. Configurações padrão do assinante
create table if not exists public.configuracoes_profissional (
  user_id uuid primary key references public.perfis(id) on delete cascade,
  percentual_encargos numeric(5,2) not null default 0,
  tipo_imposto text not null default 'simples' check (tipo_imposto in ('simples', 'mei_fixo')),
  percentual_imposto numeric(5,2) not null default 6,
  valor_mei_mensal numeric(10,2) not null default 75.90,
  margem_lucro_padrao numeric(5,2) not null default 25,
  precos_materiais jsonb not null default '[]'::jsonb,
  diarias_funcoes jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.configuracoes_profissional enable row level security;

create policy "Assinante gerencia própria configuração" on public.configuracoes_profissional
  for all using (
    user_id = auth.uid() and exists (
      select 1 from public.perfis where id = auth.uid() and status = 'ativo'
    )
  );

-- 3. Clientes (isolados por assinante)
create table if not exists public.clientes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.perfis(id) on delete cascade,
  nome text not null,
  telefone text not null,
  endereco text not null,
  observacoes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_clientes_owner on public.clientes(owner_id);
alter table public.clientes enable row level security;

create policy "Assinante acessa apenas seus clientes" on public.clientes
  for all using (
    owner_id = auth.uid() and exists (
      select 1 from public.perfis where id = auth.uid() and status = 'ativo'
    )
  );

-- 4. Orçamentos e Projeto IA
create table if not exists public.orcamentos (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.perfis(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  titulo text not null,
  tipo_servico text not null check (tipo_servico in ('Pintura', 'Reforma', 'Construção', 'Pequenos Reparos')),
  padrao_acabamento text not null check (padrao_acabamento in ('Econômico', 'Médio', 'Alto')),
  entradas jsonb not null,
  calculo jsonb not null,
  analise_ia jsonb,
  foto_original_url text,
  foto_depois_url text,
  valor_cobrado numeric(12,2) not null default 0,
  custo_total_orcado numeric(12,2) not null default 0,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_orcamentos_cliente on public.orcamentos(cliente_id);
alter table public.orcamentos enable row level security;

create policy "Assinante acessa apenas seus orçamentos" on public.orcamentos
  for all using (
    owner_id = auth.uid() and exists (
      select 1 from public.perfis where id = auth.uid() and status = 'ativo'
    )
  );

-- 5. Despesas Reais da Obra
create table if not exists public.despesas_obra (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.perfis(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  categoria text not null check (categoria in ('material', 'funcionario', 'encargo', 'imposto', 'deslocamento', 'equipamento', 'outro')),
  descricao text not null,
  data_lancamento date not null default current_date,
  valor numeric(12,2) not null check (valor >= 0),
  comprovante_url text,
  created_at timestamptz not null default now()
);

create index if not exists idx_despesas_cliente on public.despesas_obra(cliente_id);
alter table public.despesas_obra enable row level security;

create policy "Assinante acessa apenas suas despesas" on public.despesas_obra
  for all using (
    owner_id = auth.uid() and exists (
      select 1 from public.perfis where id = auth.uid() and status = 'ativo'
    )
  );

-- 6. Storage Buckets privados (fotos de obras e comprovantes)
insert into storage.buckets (id, name, public)
values ('fotos-obras', 'fotos-obras', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('comprovantes', 'comprovantes', false)
on conflict (id) do nothing;

create policy "Dono acessa fotos-obras" on storage.objects
  for all using (
    bucket_id = 'fotos-obras' and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "Dono acessa comprovantes" on storage.objects
  for all using (
    bucket_id = 'comprovantes' and auth.uid()::text = (storage.foldername(name))[1]
  );
