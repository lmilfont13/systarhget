-- Cursor incremental IMAP (UID > ultimo_uid) + fila de e-mails monitorados com classificação por assunto.
create table if not exists public.imap_sync_cursor (
  caixa_email text primary key,
  ultimo_uid_inbox bigint not null default 0,
  ultimo_uid_sent bigint not null default 0,
  ultima_sync_em timestamptz not null default now()
);

alter table public.imap_sync_cursor enable row level security;

drop policy if exists "admin gerencia imap_sync_cursor" on public.imap_sync_cursor;
create policy "admin gerencia imap_sync_cursor"
  on public.imap_sync_cursor
  for all
  using (public.is_admin())
  with check (public.is_admin());

create table if not exists public.emails_monitorados (
  id uuid primary key default gen_random_uuid(),
  thread_chave text not null unique,
  email_message_id text,
  assunto text not null,
  remetente text,
  ultima_data timestamptz,
  categoria text not null default 'triagem'
    check (categoria in ('pd', 'desligamento', 'exame_aso', 'admissao', 'ativos', 'ressalva', 'triagem')),
  empresa_nome text,
  monitorando boolean not null default true,
  total_mensagens int not null default 1,
  total_extraidos int not null default 0,
  anexos jsonb not null default '[]'::jsonb,
  trecho text,
  ultimo_uid_inbox bigint not null default 0,
  ultimo_uid_sent bigint not null default 0,
  analisado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create index if not exists idx_emails_monitorados_status_data
  on public.emails_monitorados (monitorando, ultima_data desc);

create index if not exists idx_emails_monitorados_categoria
  on public.emails_monitorados (categoria, monitorando);

alter table public.emails_monitorados enable row level security;

drop policy if exists "admin gerencia emails_monitorados" on public.emails_monitorados;
create policy "admin gerencia emails_monitorados"
  on public.emails_monitorados
  for all
  using (public.is_admin())
  with check (public.is_admin());

drop trigger if exists systarhget_auditoria on public.emails_monitorados;
create trigger systarhget_auditoria
  after insert or update or delete on public.emails_monitorados
  for each row execute function public.audit_trigger();

alter table public.contratacoes_homologacao
  add column if not exists monitorando boolean not null default true;

alter table public.homologacao_cobrancas
  drop constraint if exists homologacao_cobrancas_tipo_check;

alter table public.homologacao_cobrancas
  add constraint homologacao_cobrancas_tipo_check
  check (tipo = any (array['cobranca'::text, 'entrega'::text, 'lote_setor'::text, 'diretoria'::text]));
