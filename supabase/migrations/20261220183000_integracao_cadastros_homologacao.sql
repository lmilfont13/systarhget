-- Integração de Contratações/Homologação com Configurações, Boletim por E-mail,
-- Logística Reversa (solicitacoes_correios) e Auditoria.

create table if not exists public.homologacao_config (
  id text primary key default 'padrao',
  setores_emails jsonb not null default '{"dp_ponto":"dpponto.trade@gpssa.com.br","financeiro_bko":"financeiro.bko@gtrademark.com.br","homologacao_trade":"homologacaotrade@gpssa.com.br","rh_atende":""}'::jsonb,
  cc_padrao text not null default 'luciano.milfont@tarhgetfortaleza.com.br',
  boletim_emails text not null default 'luciano.milfont@tarhgetfortaleza.com.br',
  boletim_por_email boolean not null default true,
  atualizado_em timestamptz not null default now()
);

insert into public.homologacao_config (id)
values ('padrao')
on conflict (id) do nothing;

alter table public.homologacao_config enable row level security;

drop policy if exists "admin gerencia homologacao_config" on public.homologacao_config;
create policy "admin gerencia homologacao_config"
  on public.homologacao_config
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

alter table public.homologacao_sync_logs
  add column if not exists email_boletim_enviado boolean not null default false;

alter table public.solicitacoes_correios enable row level security;

drop policy if exists "systarhget_admin" on public.solicitacoes_correios;
create policy "systarhget_admin"
  on public.solicitacoes_correios
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop trigger if exists systarhget_auditoria on public.homologacao_cobrancas;
create trigger systarhget_auditoria
  after insert or update or delete on public.homologacao_cobrancas
  for each row execute function public.audit_trigger();

drop trigger if exists systarhget_auditoria on public.homologacao_config;
create trigger systarhget_auditoria
  after insert or update or delete on public.homologacao_config
  for each row execute function public.audit_trigger();

drop trigger if exists systarhget_auditoria on public.solicitacoes_correios;
create trigger systarhget_auditoria
  after insert or update or delete on public.solicitacoes_correios
  for each row execute function public.audit_trigger();
