-- ============================================================================
-- Adiciona campos de cabeçalho (cliente, cidade, gestor) em tomadores_reembolso
-- para que escolher um cliente já preencha todo o cabeçalho dos 2 modelos.
-- ============================================================================

begin;

alter table public.tomadores_reembolso
  add column if not exists cliente text not null default '',
  add column if not exists cidade  text not null default 'FORTALEZA',
  add column if not exists gestor  text not null default '';

update public.tomadores_reembolso
set cliente = 'WELLA', cidade = 'FORTALEZA'
where id = 'sb-monique' and cliente = '';

update public.tomadores_reembolso
set cliente = 'TIROLEZ', cidade = 'FORTALEZA'
where id = 'sb-thiago' and cliente = '';

commit;
