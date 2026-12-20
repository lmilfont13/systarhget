-- ============================================================================
-- Novos clientes/tomadores e modelos de despesas extraídos de D:\POP_Despesas_Organizadas
-- ============================================================================

begin;

insert into public.tomadores_reembolso (
  id, label, cliente, cidade, gestor, razao_social, cnpj, endereco, contato, telefone, email, spar_empresa
)
values
  (
    'trade-talentos',
    'ALLIS / BOEHRINGER — Trade e Talentos (Barbara Carvalho)',
    'BOEHRINGER',
    'FORTALEZA',
    '',
    'Trade e Talentos Soluções em Trade e Pessoas S/A',
    '03.528.670/0001-73',
    'Av. Marcos Penteado de Ulhoa Rodrigues, 690 Andar 1 Sala 1 - CEP: 06460-040 Barueri - SP',
    'BARBARA CARVALHO | RH Atende',
    '21 97482-6253',
    '',
    'temporarios'
  ),
  (
    'ever-astra',
    'ASTRA — Ever Merchandising (Thiago Medeiros)',
    'ASTRA',
    'JUAZEIRO DO NORTE',
    '',
    'EVER MERCHANDISING',
    '26.520.012/0001-30',
    'Rua Do Paraiso 148 Sala 05 Paraiso - São Paulo/SP CEP: 04103-000',
    'Thiago Medeiros | Operação Executivo',
    '(11) 9.8365-1330',
    '',
    'temporarios'
  ),
  (
    'ever-jbs',
    'JBS / FRIBOI — Ever Merchandising (Yasmin Tomazzoni)',
    'JBS',
    'FORTALEZA',
    '',
    'EVER MERCHANDISING',
    '26.520.012/0001-30',
    'Rua Do Paraiso 148 Sala 05 Paraiso - São Paulo/SP CEP: 04103-000',
    'Yasmin Tomazzoni',
    '11 95039-7045',
    'yomazzoni@evertrade.com.br',
    'temporarios'
  ),
  (
    'ever-ype',
    'YPÊ — 0701 Ever Merchandising (Monique Alves)',
    'YPE',
    'FORTALEZA',
    '',
    '0701-EVER MERCHANDISING',
    '26.520.012/0001-30',
    'Rua do Paraíso, 148 - 16º Andar Sala 4 - São Paulo/SP',
    'Monique Alves | Analista sênior',
    '11 91444-7150',
    'msalves@evertrade.com.br',
    'temporarios'
  ),
  (
    'plus-irwin',
    'IRWIN / STANLEY — Plus Trade (Stefane de Souza)',
    'IRWIN | STANLEY',
    'FORTALEZA',
    '',
    'PLUS TRADE DO BRASIL PREST SERV – MATRIZ',
    '26.096.401/0001-80',
    'Rua Serra de Botucatu 878 Sala 01 Vila Gomes Cardim - São Paulo/SP CEP: 03317-000',
    'Stefane de Souza | Op. Backoffice',
    '11 97340-9874',
    'ssilva@evertrade.com.br',
    'temporarios'
  ),
  (
    'sb-vigor',
    'VIGOR — SB Serviços Temp. (Barbara Davila)',
    'VIGOR',
    'FORTALEZA',
    '',
    'SB SERVICOS TEMP. LTDA',
    '02.859.937/0001-42',
    'Ever Promo Sb Serviços Temp. LTDA - Av. Brig Faria Lima 2369 Conj 1102 Sala 02 - São Paulo/SP CEP: 01452-922',
    'BARBARA DAVILA | Coordenadora de Operações',
    '',
    'bdavila@evertrade.com.br',
    'temporarios'
  ),
  (
    'sb-suvinil',
    'SUVINIL / SHERWIN WILLIAMS — SB Filial (Beatriz Sampaio)',
    'SUVINIL SHERWIN WILLIAMS',
    'FORTALEZA',
    '',
    'SB SERVICOS DE TRADE MARKETING – FILIAL',
    '04.285.644/0002-05',
    'Av. Brig. Faria Lima 2369 Conj 1102 SALA 03 Jardim Paulistano - São Paulo/SP CEP: 01452-922',
    'BEATRIZ SAMPAIO | Operação Suvinil',
    '(16) 99624-4524',
    '',
    'temporarios'
  ),
  (
    'seven-trade',
    'SEVEN / PHILIPS — Seven Trade (Barbara Carvalho)',
    'PHILIPS',
    'FORTALEZA',
    '',
    'SEVEN TRADE MARKETING E CONSULTORIA LTDA',
    '13.375.691/0001-50',
    'Rua Demostenes, 729 Bairro Campo Belo Sala 01 - São Paulo/SP CEP: 04614-013',
    'BARBARA CARVALHO | RH Atende',
    '21 97482-6253',
    '',
    'temporarios'
  )
on conflict (id) do nothing;

insert into public.modelos_reembolso (id, nome, cliente, cidade, tomador_id, job, descricao, tipo_despesa, qtd, valor_unit)
values
  (
    'irwin-armazenamento',
    'Irwin / Stanley — Armazenamento MPDV',
    'IRWIN | STANLEY',
    'FORTALEZA',
    'plus-irwin',
    'ARMAZENAMENTO',
    'ARMAZENAMENTO MPDV IRWIN E STANLEY - {COMPETENCIA}',
    'Outras despesas',
    1,
    519
  ),
  (
    'motoboy-redirecionamento',
    'Motoboy — Redirecionamento / Entrega',
    '',
    'FORTALEZA',
    '',
    'LOGISTICA',
    'Serviço {DATA}: Motoboy para correção de entrega (Deslocamento e redirecionamento de 1 VOLUME).',
    'Outras despesas',
    1,
    50
  ),
  (
    'epi-bota',
    'EPI — Bota de Segurança',
    '',
    'FORTALEZA',
    '',
    'EPI',
    '{DATA} Bota CA 40016 - Colaborador:',
    'Material de trabalho',
    1,
    90
  )
on conflict (id) do nothing;

commit;
