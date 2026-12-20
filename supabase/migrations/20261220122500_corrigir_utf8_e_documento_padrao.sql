-- ============================================================================
-- 1. Adiciona documento_padrao em tomadores_reembolso ('spar', 'nd' ou 'recibo')
-- 2. Regrava textos acentuados em UTF-8 limpo nas tabelas de reembolso
-- ============================================================================

begin;

alter table public.tomadores_reembolso
  add column if not exists documento_padrao text not null default 'spar'
  check (documento_padrao in ('spar', 'nd', 'recibo'));

-- Atualiza tomadores com UTF-8 limpo e documento_padrao vinculado
update public.tomadores_reembolso set
  label = 'WELLA — Monique Alves (SB Serviços Temp.)',
  endereco = 'Av. Brig. Faria Lima, 2369 Conj 1102 Sala 02 - Jardim Paulistano - São Paulo/SP CEP: 01452-922',
  contato = 'Monique Alves | Analista sênior',
  documento_padrao = 'spar'
where id = 'sb-monique';

update public.tomadores_reembolso set
  label = 'TIROLEZ — Thiago Favacho (SB Serviços Temp.)',
  endereco = 'Ever Promo Sb Serviços Temp. LTDA - Av. Brig. Faria Lima, 2369 Conj 1102 Sala 02 - Jardim Paulistano - São Paulo/SP CEP: 01452-922',
  documento_padrao = 'spar'
where id = 'sb-thiago';

update public.tomadores_reembolso set
  label = 'POP TRADE — Barbara Carvalho',
  cidade = 'SÃO PAULO',
  endereco = 'Rua Luis Correa de Melo, 92 - Andar 26 Vila Cruzeiro - São Paulo/SP CEP: 04726-220',
  documento_padrao = 'nd'
where id = 'pop-trade';

update public.tomadores_reembolso set
  label = 'ALLIS / BOEHRINGER — Trade e Talentos (Barbara Carvalho)',
  razao_social = 'Trade e Talentos Soluções em Trade e Pessoas S/A',
  documento_padrao = 'nd'
where id = 'trade-talentos';

update public.tomadores_reembolso set
  label = 'ASTRA — Ever Merchandising (Thiago Medeiros)',
  endereco = 'Rua Do Paraíso 148 Sala 05 Paraíso - São Paulo/SP CEP: 04103-000',
  contato = 'Thiago Medeiros | Operação Executivo',
  documento_padrao = 'spar'
where id = 'ever-astra';

update public.tomadores_reembolso set
  label = 'JBS / FRIBOI — Ever Merchandising (Yasmin Tomazzoni)',
  endereco = 'Rua Do Paraíso 148 Sala 05 Paraíso - São Paulo/SP CEP: 04103-000',
  documento_padrao = 'spar'
where id = 'ever-jbs';

update public.tomadores_reembolso set
  label = 'YPÊ — 0701 Ever Merchandising (Monique Alves)',
  cliente = 'YPÊ',
  endereco = 'Rua do Paraíso, 148 - 16º Andar Sala 4 - São Paulo/SP',
  contato = 'Monique Alves | Analista sênior',
  documento_padrao = 'spar'
where id = 'ever-ype';

update public.tomadores_reembolso set
  label = 'IRWIN / STANLEY — Plus Trade (Stefane de Souza)',
  razao_social = 'PLUS TRADE DO BRASIL PREST SERV - MATRIZ',
  endereco = 'Rua Serra de Botucatu 878 Sala 01 Vila Gomes Cardim - São Paulo/SP CEP: 03317-000',
  documento_padrao = 'spar'
where id = 'plus-irwin';

update public.tomadores_reembolso set
  label = 'VIGOR — SB Serviços Temp. (Barbara Davila)',
  endereco = 'Ever Promo Sb Serviços Temp. LTDA - Av. Brig Faria Lima 2369 Conj 1102 Sala 02 - São Paulo/SP CEP: 01452-922',
  contato = 'BARBARA DAVILA | Coordenadora de Operações',
  documento_padrao = 'spar'
where id = 'sb-vigor';

update public.tomadores_reembolso set
  label = 'SUVINIL / SHERWIN WILLIAMS — SB Filial (Beatriz Sampaio)',
  razao_social = 'SB SERVICOS DE TRADE MARKETING - FILIAL',
  endereco = 'Av. Brig. Faria Lima 2369 Conj 1102 SALA 03 Jardim Paulistano - São Paulo/SP CEP: 01452-922',
  contato = 'BEATRIZ SAMPAIO | Operação Suvinil',
  documento_padrao = 'spar'
where id = 'sb-suvinil';

update public.tomadores_reembolso set
  label = 'SEVEN / PHILIPS — Seven Trade (Barbara Carvalho)',
  endereco = 'Rua Demóstenes, 729 Bairro Campo Belo Sala 01 - São Paulo/SP CEP: 04614-013',
  documento_padrao = 'nd'
where id = 'seven-trade';

-- Atualiza modelos de despesa com UTF-8 limpo
update public.modelos_reembolso set
  nome = 'Wella — Armazenamento MPDV',
  descricao = 'ARMAZENAMENTO MPDV {COMPETENCIA}'
where id = 'wella-armazenamento';

update public.modelos_reembolso set
  nome = 'Tirolez — Logística Fracionada',
  descricao = 'Serviço de Armazenamento Exclusivo e Logística Fracionada ({COMPETENCIA}): Locação de 03 estruturas metálicas verticalizadas de uso estritamente exclusivo. Inclui gestão operacional do estoque com triagem, recebimento, organização manual por SKU e controle de enxoval fracionado.'
where id = 'tirolez-logistica';

update public.modelos_reembolso set
  nome = 'Irwin / Stanley — Armazenamento MPDV',
  descricao = 'ARMAZENAMENTO MPDV IRWIN E STANLEY - {COMPETENCIA}'
where id = 'irwin-armazenamento';

update public.modelos_reembolso set
  nome = 'Motoboy — Redirecionamento / Entrega',
  descricao = 'Serviço {DATA}: Motoboy para correção de entrega (Deslocamento e redirecionamento de 1 VOLUME).'
where id = 'motoboy-redirecionamento';

update public.modelos_reembolso set
  nome = 'EPI — Bota de Segurança',
  descricao = '{DATA} Bota CA 40016 - Colaborador:'
where id = 'epi-bota';

commit;
