-- Sincronização automática de Despesas via e-mail IMAP + IA
-- + categoria 'despesa' em emails_monitorados.

alter table public.controle_despesas
  add column if not exists email_message_id text,
  add column if not exists email_origem text;

create index if not exists idx_controle_despesas_email_msg
  on public.controle_despesas (email_message_id)
  where email_message_id is not null;

alter table public.emails_monitorados
  drop constraint if exists emails_monitorados_categoria_check;

alter table public.emails_monitorados
  add constraint emails_monitorados_categoria_check
  check (categoria = any (array['pd'::text, 'desligamento'::text, 'exame_aso'::text, 'admissao'::text, 'ativos'::text, 'ressalva'::text, 'despesa'::text, 'triagem'::text]));
