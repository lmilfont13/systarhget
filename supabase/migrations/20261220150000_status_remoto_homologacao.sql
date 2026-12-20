-- ============================================================================
-- Adiciona status 'remoto' em contratacoes_homologacao para homologações
-- conduzidas remotamente (Teams / online) não constarem como pendência.
-- ============================================================================

begin;

alter table public.contratacoes_homologacao
  drop constraint if exists contratacoes_homologacao_status_check;

alter table public.contratacoes_homologacao
  add constraint contratacoes_homologacao_status_check
  check (status in ('pendente', 'apto', 'homologado', 'remoto', 'cancelado'));

commit;
