-- Cobranças diretas via SMTP (histórico/follow-up) e agendamento automático de sync + boletim WhatsApp.

create extension if not exists pg_cron;
create extension if not exists pg_net;

create table if not exists public.homologacao_cobrancas (
  id uuid primary key default gen_random_uuid(),
  contratacao_id uuid references public.contratacoes_homologacao(id) on delete set null,
  setor text,
  tipo text not null default 'cobranca' check (tipo in ('cobranca', 'entrega', 'lote_setor')),
  para text not null,
  cc text,
  assunto text not null,
  corpo text not null,
  enviado_por text,
  enviado_em timestamptz not null default now()
);

create index if not exists idx_homologacao_cobrancas_contratacao_enviado
  on public.homologacao_cobrancas (contratacao_id, enviado_em desc);

create index if not exists idx_homologacao_cobrancas_enviado
  on public.homologacao_cobrancas (enviado_em desc);

alter table public.homologacao_cobrancas enable row level security;

drop policy if exists "admin gerencia homologacao_cobrancas" on public.homologacao_cobrancas;
create policy "admin gerencia homologacao_cobrancas"
  on public.homologacao_cobrancas
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create table if not exists public.homologacao_sync_logs (
  id uuid primary key default gen_random_uuid(),
  origem text not null default 'cron' check (origem in ('cron', 'manual', 'boletim')),
  novos integer not null default 0,
  atualizados integer not null default 0,
  total_emails integer not null default 0,
  whatsapp_enviado boolean not null default false,
  resumo text,
  erro text,
  executado_em timestamptz not null default now()
);

create index if not exists idx_homologacao_sync_logs_executado
  on public.homologacao_sync_logs (executado_em desc);

alter table public.homologacao_sync_logs enable row level security;

drop policy if exists "admin le homologacao_sync_logs" on public.homologacao_sync_logs;
create policy "admin le homologacao_sync_logs"
  on public.homologacao_sync_logs
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());
