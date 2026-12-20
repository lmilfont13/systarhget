-- ============================================================================
-- Campos operacionais completos para Homologação:
-- matrícula, cidade, local, data de desligamento (prazo 10d CLT),
-- controle de ativos/logística reversa e ressalva pós-homologação.
-- ============================================================================

begin;

alter table public.contratacoes_homologacao
  add column if not exists matricula text not null default '',
  add column if not exists cidade text not null default '',
  add column if not exists local_homologacao text not null default '',
  add column if not exists data_desligamento date,
  add column if not exists ativos_info text not null default '',
  add column if not exists ressalva_pos_homologacao text not null default '';

commit;
