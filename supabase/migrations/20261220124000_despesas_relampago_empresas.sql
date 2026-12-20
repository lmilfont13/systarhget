-- ============================================================================
-- Modelos de despesas rápidas (Emissão Relâmpago) para todas as empresas
-- ============================================================================

begin;

insert into public.modelos_reembolso (id, nome, cliente, cidade, tomador_id, job, descricao, tipo_despesa, qtd, valor_unit)
values
  (
    'pop-trade-envios',
    'POP Trade — Envio Kit / Uniforme',
    'POP TRADE',
    'SÃO PAULO',
    'pop-trade',
    'ENVIOS CORREIOS',
    'Sedex {DATA} rastreio: ____ ref. ao envio do Kit uniforme e EPIs - {COMPETENCIA}',
    'Outras despesas',
    1,
    0
  ),
  (
    'boehringer-armazenamento',
    'Boehringer — Armazenamento / Comissão',
    'BOEHRINGER',
    'FORTALEZA',
    'trade-talentos',
    'ARMAZENAMENTO',
    'Serviço ARMAZENAMENTO - BOEHRINGER {DATA} ({COMPETENCIA})',
    'Outras despesas',
    1,
    150
  ),
  (
    'astra-brindes',
    'Astra — Envio de Brindes',
    'ASTRA',
    'JUAZEIRO DO NORTE',
    'ever-astra',
    'ENVIOS CORREIOS',
    'Sedex {DATA} rastreio: ____ - Envio de brindes para colaborador ({COMPETENCIA})',
    'Outras despesas',
    1,
    60.72
  ),
  (
    'jbs-motoboy',
    'JBS / Friboi — Motoboy Correção',
    'JBS',
    'FORTALEZA',
    'ever-jbs',
    'LOGISTICA',
    'Serviço {DATA}: Motoboy para correção de entrega (Deslocamento e redirecionamento de 1 VOLUME).',
    'Outras despesas',
    1,
    50
  ),
  (
    'ype-bota',
    'Ypê — Bota de Segurança CA 40016',
    'YPE',
    'FORTALEZA',
    'ever-ype',
    'EPI',
    '{DATA} BOTA CA 40016 - Colaborador:',
    'Material de trabalho',
    1,
    90
  ),
  (
    'vigor-motoboy-rateado',
    'Vigor — Motoboy Rateado (Pluxee)',
    'VIGOR',
    'FORTALEZA',
    'sb-vigor',
    'LOGISTICA',
    'Serviço de motoboy rateado {DATA} - Redirecionamento de cartões Pluxee - Colaborador:',
    'Outras despesas',
    1,
    25
  ),
  (
    'suvinil-bota',
    'Suvinil — Bota de Segurança',
    'SUVINIL SHERWIN WILLIAMS',
    'FORTALEZA',
    'sb-suvinil',
    'EPI',
    '{DATA} Bota de segurança - Colaborador:',
    'Material de trabalho',
    1,
    90
  ),
  (
    'seven-frete-rateado',
    'Seven / Philips — Frete Rateado',
    'PHILIPS',
    'FORTALEZA',
    'seven-trade',
    'LOGISTICA',
    '{DATA} Frete rateado - Motoboy Redirecionamento de 01 volume - Colaborador:',
    'Outras despesas',
    1,
    25
  )
on conflict (id) do nothing;

commit;
