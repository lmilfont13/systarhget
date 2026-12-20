-- ============================================================================
-- Adiciona POP TRADE MARKETING E CONSULTORIA LTDA aos tomadores padrão
-- ============================================================================

begin;

insert into public.tomadores_reembolso (
  id, label, cliente, cidade, gestor, razao_social, cnpj, endereco, contato, telefone, email, spar_empresa
)
values (
  'pop-trade',
  'POP TRADE — Barbara Carvalho',
  'POP TRADE',
  'SAO PAULO',
  '',
  'POP TRADE MARKETING E CONSULTORIA LTDA',
  '07.272.350/0001-56',
  'Rua Luis Correa de Melo, 92 - Andar 26 Vila Cruzeiro - São Paulo/SP CEP: 04726-220',
  'Barbara Carvalho | RH Atende',
  '21 97482-6253',
  '',
  'temporarios'
)
on conflict (id) do nothing;

commit;
