-- ============================================================================
-- Modelos anexados (PDF e planilhas Excel) para Reembolsos / Prestação de Contas
-- Permite guardar os arquivos por empresa no Supabase e preencher PDFs AcroForm.
-- ============================================================================

begin;

create table if not exists public.modelos_anexos_reembolso (
  id             uuid primary key default gen_random_uuid(),
  nome           text not null check (length(trim(nome)) > 0),
  empresa        text not null default '',
  tipo_arquivo   text not null check (tipo_arquivo in ('pdf', 'excel')),
  nome_arquivo   text not null,
  arquivo_base64 text not null,
  campos_pdf     jsonb not null default '[]'::jsonb,
  mapeamento     jsonb not null default '{}'::jsonb,
  observacao     text not null default '',
  criado_em      timestamptz not null default now()
);

alter table public.modelos_anexos_reembolso enable row level security;

drop policy if exists "systarhget_admin" on public.modelos_anexos_reembolso;
create policy "systarhget_admin" on public.modelos_anexos_reembolso
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop trigger if exists systarhget_auditoria on public.modelos_anexos_reembolso;
create trigger systarhget_auditoria
  after insert or update or delete on public.modelos_anexos_reembolso
  for each row execute function public.audit_trigger();

commit;
