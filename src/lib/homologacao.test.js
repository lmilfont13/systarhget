import { describe, expect, it } from 'vitest';
import {
  avaliarSemaforoHomologacao,
  avaliarStatusCobranca,
  calcularPrazoClt10Dias,
  confrontarDocumentosLegais,
  cruzarComCadastro,
  documentosFaltantes,
  documentosObrigatorios,
  ehHomologacao,
  encontrarExameVinculado,
  enriquecerComCadastro,
  extrairDadosFuncionario,
  extrairMesCompetencia,
  filaDoProcesso,
  filtrarPorPeriodoCompetencia,
  filtrarProximasHomologacoes,
  gerarCobrancasPorSetor,
  gerarCsvHomologacoes,
  gerarEmailCobrancaDocs,
  gerarEmailCobrancaExame,
  gerarEmailEntregaTarhget,
  gerarMensagemCobrancaDocs,
  gerarMensagemWhatsAppExame,
  gerarTextoResumoDiretoria,
  montarDadosInfograficoDiretoria,
  montarLinkWhatsApp,
  obterTelefoneColaborador,
  ordenarExamesPorUrgencia,
  ordenarPorUrgencia,
  parsearAtivosParaEstoque,
  sugerirDestinatariosEmail,
} from './homologacao';

const funcionarios = [
  { id: 'f1', nome: 'Maria José da Silva', cpf: '123.456.789-00', rg: '1234567', ctps: '99887' },
];

describe('homologacao', () => {
  it('identifica documentos faltantes conforme tipo de contratação', () => {
    const obgAutonomo = documentosObrigatorios('Autônomo');
    expect(obgAutonomo.map((d) => d.id)).toEqual([
      'rg',
      'cpf',
      'comprovante_residencia',
      'dados_bancarios',
      'pis',
    ]);
    const faltam = documentosFaltantes(['rg', 'cpf'], 'Autônomo');
    expect(faltam.map((d) => d.id)).toEqual(['comprovante_residencia', 'dados_bancarios', 'pis']);
  });

  it('separa checklist de Homologação (PD sem SD = 9 itens, DSJC/APT com SD = 10 itens)', () => {
    expect(ehHomologacao('Homologação (PD)')).toBe(true);
    expect(ehHomologacao('CLT')).toBe(false);

    const pd = documentosObrigatorios('Homologação (PD)');
    expect(pd).toHaveLength(9);
    expect(pd.map((d) => d.id)).not.toContain('sd');

    const tc = documentosObrigatorios('Homologação (TC)');
    expect(tc).toHaveLength(9);
    expect(tc.map((d) => d.id)).not.toContain('sd');

    const dsjc = documentosObrigatorios('Homologação (DSJC)');
    expect(dsjc).toHaveLength(10);
    expect(dsjc.map((d) => d.id)).toContain('sd');

    const apt = documentosObrigatorios('Homologação (APT)');
    expect(apt).toHaveLength(10);
    expect(apt.map((d) => d.id)).toContain('sd');
  });

  it('cruza candidato com cadastro funcionarios e aproveita RG/CPF/CTPS apenas em admissão', () => {
    const resAdm = cruzarComCadastro(
      { candidato_nome: 'MARIA JOSE DA SILVA', tipo_contratacao: 'CLT' },
      funcionarios,
    );
    expect(resAdm.funcionario?.id).toBe('f1');
    expect(resAdm.docsDoCadastro).toEqual(['cpf', 'rg', 'ctps']);

    const resHom = cruzarComCadastro(
      { candidato_nome: 'MARIA JOSE DA SILVA', tipo_contratacao: 'Homologação (PD)' },
      funcionarios,
    );
    expect(resHom.funcionario?.id).toBe('f1');
    expect(resHom.docsDoCadastro).toEqual([]);
  });

  it('avalia semáforo como vermelho quando faltam docs e prazo <= 2 dias, e cancelado quando status cancelado', () => {
    const hoje = new Date(2026, 11, 20);
    const av = avaliarSemaforoHomologacao(
      {
        tipo_contratacao: 'Autônomo',
        documentos_entregues: ['rg'],
        data_homologacao: '2026-12-21',
      },
      hoje,
    );
    expect(av.nivel).toBe('vermelho');
    expect(av.diasRestantes).toBe(1);

    const avCancelado = avaliarSemaforoHomologacao(
      {
        tipo_contratacao: 'Homologação (TC)',
        status: 'cancelado',
        documentos_entregues: [],
      },
      hoje,
    );
    expect(avCancelado.nivel).toBe('cancelado');
    expect(avCancelado.label).toBe('Cancelado');

    const avRemoto = avaliarSemaforoHomologacao(
      {
        tipo_contratacao: 'Homologação (DSJC)',
        status: 'remoto',
        data_homologacao: '2026-12-10',
        documentos_entregues: [],
      },
      hoje,
    );
    expect(avRemoto).toEqual({
      nivel: 'remoto',
      label: 'Homologação Remota',
      faltantes: [],
      diasRestantes: null,
    });
  });

  it('gera mensagem de cobrança listando apenas documentos faltantes (admissão)', () => {
    const msg = gerarMensagemCobrancaDocs({
      candidato_nome: 'Carlos',
      empresa_nome: 'WELLA',
      tipo_contratacao: 'Autônomo',
      documentos_entregues: ['rg', 'cpf', 'comprovante_residencia'],
      data_homologacao: '2026-12-22',
    });
    expect(msg).toContain('Dados Bancários');
    expect(msg).toContain('PIS / PASEP / NIT');
    expect(msg).toContain('22/12/2026');
  });

  it('gera modelo de e-mail e mensagem no padrão Tarhget para Homologação (✔️ / ❌)', () => {
    const email = gerarEmailCobrancaDocs({
      candidato_nome: 'Mirna Dierle',
      empresa_nome: 'M. Dias Branco',
      cpf: '062.390.293-19',
      tipo_contratacao: 'Homologação (PD)',
      documentos_entregues: ['termo_desligamento', 'folha_ponto', 'espelho_saldo'],
      data_homologacao: '2026-12-24',
      observacoes: 'Homologação remota via Teams.',
    });
    expect(email.assunto).toContain('Homologação (PD)');
    expect(email.assunto).toContain('Mirna Dierle');
    expect(email.assunto).toContain('24/12/2026');
    expect(email.corpo).toContain('DADOS DO COLABORADOR');
    expect(email.corpo).toContain('✔️ DOCUMENTOS RECEBIDOS / CONFERIDOS');
    expect(email.corpo).toContain('❌ DOCUMENTOS PENDENTES');
    expect(email.corpo).toContain('TRCT (Termo de Rescisão do Contrato de Trabalho)');
    expect(email.corpo).toContain('Art. 477, § 6º da CLT');
    expect(email.corpo).toContain('Tarhget Log Consultoria e Serviços LTDA');

    const msg = gerarMensagemCobrancaDocs({
      candidato_nome: 'Mirna Dierle',
      empresa_nome: 'M. Dias Branco',
      tipo_contratacao: 'Homologação (PD)',
      documentos_entregues: ['termo_desligamento'],
      data_homologacao: '2026-12-24',
    });
    expect(msg).toContain('*Resumo de Homologação*');
    expect(msg).toContain('*✔️ Documentos recebidos / conferidos:*');
    expect(msg).toContain('*❌ Documentos pendentes:*');
  });

  it('confronta documentos recebidos com a exigência legal e destaca bloqueios de início/homologação', () => {
    const confAdm = confrontarDocumentosLegais(['rg', 'cpf'], 'CLT');
    expect(confAdm.categoria).toBe('admissao');
    expect(confAdm.totalRecebidos).toBe(2);
    expect(confAdm.conforme).toBe(false);
    expect(confAdm.bloqueiosAtivos.map((b) => b.id)).toContain('aso');
    expect(confAdm.bloqueiosAtivos.map((b) => b.id)).toContain('ctps');
    expect(confAdm.itens.find((i) => i.id === 'aso')?.baseLegal).toContain('NR-7');

    const confHom = confrontarDocumentosLegais(
      ['termo_desligamento', 'folha_ponto'],
      'Homologação (DSJC)',
    );
    expect(confHom.categoria).toBe('homologacao');
    expect(confHom.totalObrigatorios).toBe(10);
    expect(confHom.totalRecebidos).toBe(2);
    expect(confHom.bloqueiosAtivos.map((b) => b.id)).toEqual(['aso_dm', 'trct', 'sd']);
    expect(confHom.itens.every((i) => typeof i.motivo === 'string' && i.motivo.length > 5)).toBe(true);
  });

  it('dispensa ASO DM pela NR-7 quando vínculo <= 135 dias e exibe motivo contextual', () => {
    const thamires = {
      candidato_nome: 'THAMIRES CHAGAS NERIS',
      empresa_nome: 'KENVUE',
      tipo_contratacao: 'Homologação (DSJC)',
      status: 'remoto',
      data_admissao: '2026-09-08',
      data_homologacao: '2026-12-23',
      documentos_entregues: [
        'termo_desligamento',
        'agendamento_homologacao',
        'termo_convenio',
        'devolucao_ativos',
        'entrevista_desligamento',
        'folha_ponto',
        'espelho_saldo',
      ],
      observacoes: 'KENVUE, Fortaleza-CE, DSJC com desligamento em 15/12/2026. Homologação remota via Teams.',
    };
    const conf = confrontarDocumentosLegais(
      thamires.documentos_entregues,
      thamires.tipo_contratacao,
      thamires,
    );
    const aso = conf.itens.find((i) => i.id === 'aso_dm');
    const trct = conf.itens.find((i) => i.id === 'trct');

    expect(conf.diasVinculo).toBe(98);
    expect(aso?.dispensado).toBe(true);
    expect(aso?.statusConferencia).toBe('dispensado');
    expect(aso?.motivo).toContain('NR-7');
    expect(aso?.motivo).toContain('98 dia(s)');
    expect(conf.bloqueiosAtivos.map((b) => b.id)).toEqual(['trct', 'sd']);
    expect(conf.totalAtendidos).toBe(8);
    expect(trct?.motivo).toContain('remota');

    const email = gerarEmailCobrancaDocs(thamires);
    expect(email.faltantes.map((f) => f.id)).toEqual(['trct', 'sd']);
  });

  it('calcula prazo legal CLT de 10 dias corridos', () => {
    const ref = new Date(2026, 11, 20);
    const prazo = calcularPrazoClt10Dias(
      { tipo_contratacao: 'Homologação (PD)', data_desligamento: '2026-12-12', status: 'pendente' },
      ref,
    );
    expect(prazo?.dataLimiteClt).toBe('2026-12-22');
    expect(prazo?.diasRestantesClt).toBe(2);
    expect(prazo?.urgente).toBe(true);
    expect(prazo?.vencido).toBe(false);

    const prazoVencido = calcularPrazoClt10Dias(
      { tipo_contratacao: 'Homologação (PD)', data_desligamento: '2026-12-04', status: 'pendente' },
      ref,
    );
    expect(prazoVencido?.vencido).toBe(true);

    const prazoEncerrado = calcularPrazoClt10Dias(
      { tipo_contratacao: 'Homologação (PD)', data_desligamento: '2026-12-04', status: 'homologado' },
      ref,
    );
    expect(prazoEncerrado?.encerrado).toBe(true);
    expect(prazoEncerrado?.vencido).toBe(false);
  });

  it('agrupa cobranças em lote por setor e respeita opção incluirRemotos', () => {
    const base = [
      {
        id: '1',
        candidato_nome: 'Antonio Romario',
        empresa_nome: 'M. DIAS BRANCO',
        tipo_contratacao: 'Homologação (PD)',
        status: 'pendente',
        documentos_entregues: ['termo_desligamento', 'agendamento_homologacao'],
      },
      {
        id: '2',
        candidato_nome: 'Thamires',
        empresa_nome: 'KENVUE',
        tipo_contratacao: 'Homologação (DSJC)',
        status: 'remoto',
        documentos_entregues: ['termo_desligamento', 'folha_ponto', 'espelho_saldo'],
      },
    ];
    const semRemotos = gerarCobrancasPorSetor(base, { incluirRemotos: false });
    const dp = semRemotos.find((s) => s.id === 'dp_ponto');
    const bko = semRemotos.find((s) => s.id === 'financeiro_bko');
    const hom = semRemotos.find((s) => s.id === 'homologacao_trade');
    expect(dp?.email).toBe('dpponto.trade@gpssa.com.br');
    expect(bko?.email).toBe('financeiro.bko@gtrademark.com.br');
    expect(hom?.totalItens).toBe(1);

    const comRemotos = gerarCobrancasPorSetor(base, { incluirRemotos: true });
    expect(comRemotos.find((s) => s.id === 'homologacao_trade')?.totalItens).toBe(2);

    // Formatação vertical organizada + concordância singular (1 item) vs plural (2+ itens)
    expect(dp?.assunto).toContain('Pendência de Homologação — DP Ponto | Antonio Romario');
    expect(dp?.corpo).toContain('Para concluirmos a homologação abaixo');
    expect(dp?.corpo).toContain('solicitamos o envio do documento pendente:');
    expect(dp?.corpo).toContain('• Cliente: M. DIAS BRANCO');
    expect(dp?.corpo).toContain('• Pendente:\n  - Folha de Ponto (Tratada, Fechada e Assinada)');
    expect(dp?.corpo).not.toContain(' | Mat.: ');

    const homPlural = comRemotos.find((s) => s.id === 'homologacao_trade');
    expect(homPlural?.assunto).toContain('(2 colaboradores)');
    expect(homPlural?.corpo).toContain('Para concluirmos as homologações abaixo');
    expect(homPlural?.corpo).toContain('1. Antonio Romario');
    expect(homPlural?.corpo).toContain('2. Thamires');
  });

  it('omite cobrança de urgência quando não há pendências e formata CPF de 11 dígitos', () => {
    const todosDocsHomApt = [
      'termo_desligamento',
      'agendamento_homologacao',
      'termo_convenio',
      'aso_dm',
      'devolucao_ativos',
      'entrevista_desligamento',
      'folha_ponto',
      'espelho_saldo',
      'trct',
      'sd',
    ];
    const concluida = gerarEmailCobrancaDocs({
      candidato_nome: 'GEANE BATISTA',
      empresa_nome: 'SANOFI',
      cpf: '37124650330',
      matricula: '086429',
      tipo_contratacao: 'Homologação (APT)',
      status: 'homologado',
      data_homologacao: '2026-12-11',
      documentos_entregues: todosDocsHomApt,
      ressalva_pos_homologacao: 'Nome cortado na guia SD.',
    });
    expect(concluida.faltantes).toHaveLength(0);
    expect(concluida.corpo).toContain('• CPF: 371.246.503-30');
    expect(concluida.corpo).toContain('✅ SITUAÇÃO DOCUMENTAL');
    expect(concluida.corpo).not.toContain('❌');
    expect(concluida.corpo).toContain('encontra-se concluída, sem pendências documentais');
    expect(concluida.corpo).toContain('⚠️ RESSALVAS / PONTOS DE ATENÇÃO');
    expect(concluida.corpo).toContain('Nome cortado na guia SD.');
    expect(concluida.corpo).not.toContain('retorno com urgência');

    const apta = gerarEmailCobrancaDocs({
      candidato_nome: 'GEANE BATISTA',
      empresa_nome: 'SANOFI',
      cpf: '37124650330',
      tipo_contratacao: 'Homologação (APT)',
      status: 'apto',
      documentos_entregues: todosDocsHomApt,
    });
    expect(apta.corpo).toContain('apto para a homologação sem pendências');
    expect(apta.corpo).not.toContain('retorno com urgência');
  });

  it('gera e-mail de entrega padrão Tarhget organizado em bloco vertical com ativos e ressalva', () => {
    const out = gerarEmailEntregaTarhget({
      empresa_nome: 'SANOFI',
      matricula: '086429',
      candidato_nome: 'GEANE BATISTA',
      cpf: '371.246.503-30',
      cidade: 'FORTALEZA-CE',
      tipo_contratacao: 'Homologação (APT)',
      data_admissao: '2023-03-15',
      data_desligamento: '2026-11-25',
      data_homologacao: '2026-12-11',
      local_homologacao: 'TARHGET',
      documentos_entregues: ['devolucao_ativos', 'entrevista_desligamento', 'trct'],
      ativos_info: '3 polos, Galaxy A13',
      ressalva_pos_homologacao: 'Nome cortado na guia SD.',
    });
    expect(out.corpo).toContain('DADOS DO COLABORADOR');
    expect(out.corpo).not.toContain('CLIENTE | MATRÍCULA |');
    expect(out.corpo).toContain('• Cliente: SANOFI');
    expect(out.corpo).toContain('• Matrícula: 086429');
    expect(out.corpo).toContain('• Admissão: 15/03/2023');
    expect(out.corpo).toContain('• Desligamento: 25/11/2026');
    expect(out.corpo).toContain('• Homologação: 11/12/2026 (TARHGET)');
    expect(out.corpo).toContain('✔️ DOCUMENTOS EM ANEXO / CONFERIDOS');
    expect(out.corpo).toContain('  Ativos devolvidos: 3 polos, Galaxy A13');
    expect(out.corpo).toContain('  Link: https://forms.office.com/r/wLHYQHEKjn');
    expect(out.corpo).toContain('⚠️ RESSALVAS / PONTOS DE ATENÇÃO');
    expect(out.corpo).toContain('Nome cortado na guia SD.');

    const semPend = gerarEmailEntregaTarhget({
      empresa_nome: 'SANOFI',
      candidato_nome: 'GEANE BATISTA',
      tipo_contratacao: 'Homologação (APT)',
      documentos_entregues: [
        'termo_desligamento',
        'agendamento_homologacao',
        'termo_convenio',
        'aso_dm',
        'devolucao_ativos',
        'entrevista_desligamento',
        'folha_ponto',
        'espelho_saldo',
        'trct',
        'sd',
      ],
    });
    expect(semPend.corpo).toContain('✅ SITUAÇÃO DOCUMENTAL');
    expect(semPend.corpo).not.toContain('❌');
  });

  it('filtra próximas homologações e gera CSV UTF-8 com BOM', () => {
    const ref = new Date(2026, 11, 20);
    const items = [
      { id: 'a', candidato_nome: 'Mirna', tipo_contratacao: 'Homologação (PD)', data_homologacao: '2026-12-24', status: 'remoto', documentos_entregues: [] },
      { id: 'b', candidato_nome: 'Thamires', tipo_contratacao: 'Homologação (DSJC)', data_homologacao: '2026-12-23', status: 'remoto', documentos_entregues: [] },
      { id: 'c', candidato_nome: 'Cancelado', tipo_contratacao: 'Homologação (TC)', data_homologacao: '2026-12-21', status: 'cancelado', documentos_entregues: [] },
      { id: 'd', candidato_nome: 'Passado', tipo_contratacao: 'Homologação (PD)', data_homologacao: '2026-12-11', status: 'homologado', documentos_entregues: [] },
    ];
    const prox = filtrarProximasHomologacoes(items, ref, 7);
    expect(prox.map((p) => p.candidato_nome)).toEqual(['Thamires', 'Mirna']);
    expect(prox[0].diasAte).toBe(3);

    const csv = gerarCsvHomologacoes(items);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"Prazo 10d CLT"');
    expect(csv).toContain('"Mirna"');
  });

  it('avalia status de cobrança (< 24h anti-duplicação, >= 24h follow-up, sem alerta quando encerrado)', () => {
    const agora = new Date('2026-12-20T18:00:00Z');
    const cobrancas = [
      { id: 'c1', contratacao_id: 'h1', enviado_em: '2026-12-20T10:00:00Z', para: 'dp@gpssa.com.br', tipo: 'cobranca' },
      { id: 'c2', contratacao_id: 'h2', enviado_em: '2026-12-18T12:00:00Z', para: 'bko@gpssa.com.br', tipo: 'lote_setor' },
      { id: 'c3', contratacao_id: 'h3', enviado_em: '2026-12-18T12:00:00Z', para: 'dp@gpssa.com.br', tipo: 'cobranca' },
      { id: 'c4', contratacao_id: 'h4', enviado_em: '2026-12-18T12:00:00Z', para: 'dp@gpssa.com.br', tipo: 'cobranca' },
    ];

    const sem = avaliarStatusCobranca({ id: 'h0', status: 'pendente' }, cobrancas, agora);
    expect(sem.ultimaCobranca).toBeNull();
    expect(sem.recente24h).toBe(false);
    expect(sem.precisaFollowUp).toBe(false);

    const rec = avaliarStatusCobranca({ id: 'h1', status: 'pendente' }, cobrancas, agora);
    expect(rec.recente24h).toBe(true);
    expect(rec.precisaFollowUp).toBe(false);
    expect(Math.round(rec.horasDesdeCobranca)).toBe(8);

    const fol = avaliarStatusCobranca({ id: 'h2', status: 'pendente' }, cobrancas, agora);
    expect(fol.recente24h).toBe(false);
    expect(fol.precisaFollowUp).toBe(true);

    const hom = avaliarStatusCobranca({ id: 'h3', status: 'homologado' }, cobrancas, agora);
    expect(hom.precisaFollowUp).toBe(false);

    const rem = avaliarStatusCobranca({ id: 'h4', status: 'remoto' }, cobrancas, agora);
    expect(rem.precisaFollowUp).toBe(false);
  });

  it('extrai dados_extras de funcionarios (incluindo serial Excel) e cruza por CPF', () => {
    const funcDb = {
      id: 'u1',
      nome: 'PHELIPE GUIMARAES PINHEIRO',
      empresa_id: 'emp1',
      cargo: 'AGENTE',
      data_admissao: null,
      dados_extras: {
        CPF: '026.469.953-00',
        RG: '2000002024560',
        'Número Carteira Profissional': '0970759',
        'Cidade do Candidato': 'FORTALEZA',
        UF: 'CE',
        'Data Início': 42377,
        Status: 'Desligado',
      },
    };
    const dados = extrairDadosFuncionario(funcDb);
    expect(dados.cpf).toBe('026.469.953-00');
    expect(dados.ctps).toBe('0970759');
    expect(dados.cidade).toBe('FORTALEZA-CE');
    expect(dados.dataAdmissao).toBe('2016-01-08');
    expect(dados.desligado).toBe(true);

    const cruz = cruzarComCadastro(
      { candidato_nome: 'Nome Diferente', cpf: '02646995300', tipo_contratacao: 'CLT' },
      [funcDb],
    );
    expect(cruz.funcionario?.id).toBe('u1');
    expect(cruz.docsDoCadastro).toEqual(['cpf', 'rg', 'ctps']);

    const enr = enriquecerComCadastro(
      { candidato_nome: 'PHELIPE GUIMARAES PINHEIRO', cpf: '', cidade: '', data_admissao: null, empresa_nome: '' },
      funcDb,
      [{ id: 'emp1', nome: 'SPAR' }],
    );
    expect(enr.funcionario_id).toBe('u1');
    expect(enr.cpf).toBe('026.469.953-00');
    expect(enr.cidade).toBe('FORTALEZA-CE');
    expect(enr.data_admissao).toBe('2016-01-08');
    expect(enr.empresa_nome).toBe('SPAR');
  });

  it('sugere destinatários ignorando @docflow.local e usa e-mails customizados de setores', () => {
    const sug = sugerirDestinatariosEmail(
      {
        empresa_id: 'e1',
        empresa_nome: 'WELLA',
        email_origem: 'RES: Homologação (3 msg)',
      },
      {
        empresas: [
          { id: 'e1', nome: 'POP TRADE', email_responsavel: 'sem-email-123@docflow.local' },
          { id: 'e2', nome: 'WELLA', email_responsavel: 'rh@wella.com.br' },
        ],
        tomadores: [
          { id: 't1', cliente: 'WELLA', label: 'WELLA — Monique', email: 'msalves@evertrade.com.br' },
        ],
        emailsSetores: { dp_ponto: 'novo.ponto@gpssa.com.br' },
      },
    );
    const emails = sug.map((s) => s.email);
    expect(emails).not.toContain('sem-email-123@docflow.local');
    expect(emails).toContain('msalves@evertrade.com.br');
    expect(emails).toContain('rh@wella.com.br');
    expect(emails).toContain('novo.ponto@gpssa.com.br');

    const lote = gerarCobrancasPorSetor(
      [
        {
          id: '1',
          candidato_nome: 'Teste',
          tipo_contratacao: 'Homologação (PD)',
          status: 'pendente',
          documentos_entregues: [],
        },
      ],
      { emailsSetores: { dp_ponto: 'novo.ponto@gpssa.com.br' } },
    );
    expect(lote.find((s) => s.id === 'dp_ponto')?.email).toBe('novo.ponto@gpssa.com.br');
  });

  it('faz parse de ativos devolvidos em itens estruturados para o estoque', () => {
    const itens = parsearAtivosParaEstoque(
      '3 polos G, 1 bota 42, Galaxy A13 IMEI 356789012345678',
      { candidato_nome: 'GEANE', empresa_nome: 'SANOFI' },
    );
    expect(itens).toHaveLength(3);
    expect(itens[0]).toMatchObject({ tipo: 'Uniforme', quantidade: 3, tamanho: 'G', empresa: 'SANOFI' });
    expect(itens[1]).toMatchObject({ tipo: 'EPI', quantidade: 1, tamanho: '42' });
    expect(itens[2]).toMatchObject({ tipo: 'Celular', imei: '356789012345678' });
  });

  it('classifica filas (PD, desligamentos, admissões) e ordena por urgência CLT', () => {
    expect(filaDoProcesso({ tipo_contratacao: 'Homologação (PD)' })).toBe('pd');
    expect(filaDoProcesso({ tipo_contratacao: 'Homologação (DSJC)' })).toBe('desligamento');
    expect(filaDoProcesso({ tipo_contratacao: 'Homologação (APT)' })).toBe('desligamento');
    expect(filaDoProcesso({ tipo_contratacao: 'Homologação (TC)' })).toBe('desligamento');
    expect(filaDoProcesso({ tipo_contratacao: 'CLT' })).toBe('admissao');

    const ref = new Date(2026, 11, 20);
    const ordenados = ordenarPorUrgencia(
      [
        { id: 'canc', candidato_nome: 'Cancelado', tipo_contratacao: 'Homologação (TC)', status: 'cancelado' },
        { id: 'ok', candidato_nome: 'Concluída', tipo_contratacao: 'Homologação (PD)', status: 'homologado', data_homologacao: '2026-12-19' },
        { id: 'res', candidato_nome: 'Com Ressalva', tipo_contratacao: 'Homologação (APT)', status: 'homologado', ressalva_pos_homologacao: 'SD cortado' },
        { id: 'pend', candidato_nome: 'Pendente Normal', tipo_contratacao: 'Homologação (PD)', status: 'pendente', data_homologacao: '2026-12-28' },
        { id: 'urg', candidato_nome: 'CLT Urgente', tipo_contratacao: 'Homologação (PD)', status: 'pendente', data_desligamento: '2026-12-11' },
        { id: 'venc', candidato_nome: 'CLT Vencido', tipo_contratacao: 'Homologação (DSJC)', status: 'pendente', data_desligamento: '2026-12-05' },
      ],
      ref,
    );
    expect(ordenados.map((x) => x.id)).toEqual(['venc', 'urg', 'pend', 'res', 'ok', 'canc']);
  });

  it('ordena exames ASO por urgência e gera mensagens de WhatsApp e e-mail', () => {
    const ref = new Date(2026, 11, 20);
    const sorted = ordenarExamesPorUrgencia(
      [
        { id: 'real', colaborador_nome: 'Realizado', status: 'realizado', data_realizacao: '2026-12-18' },
        { id: 'ag2', colaborador_nome: 'Agendado Futuro', status: 'agendado', data_agendamento: '2026-12-25' },
        { id: 'ag1', colaborador_nome: 'Agendado Próximo', status: 'agendado', data_agendamento: '2026-12-21' },
        { id: 'enc', colaborador_nome: 'Encaminhado', status: 'encaminhado' },
        { id: 'sol', colaborador_nome: 'Solicitar', status: 'solicitar' },
        { id: 'fal', colaborador_nome: 'Faltou', status: 'faltou' },
        { id: 'dis', colaborador_nome: 'Dispensado', status: 'dispensado' },
      ],
      ref,
    );
    expect(sorted.map((x) => x.id)).toEqual(['fal', 'sol', 'enc', 'ag1', 'ag2', 'real', 'dis']);

    const wa = gerarMensagemWhatsAppExame({
      colaborador_nome: 'JOANA',
      tipo_exame: 'Demissional',
      status: 'agendado',
      clinica_nome: 'Clínica Central',
      clinica_endereco: 'Rua A, 100',
      data_agendamento: '2026-12-22',
      horario: '08:30',
    });
    expect(wa).toContain('ASO Demissional');
    expect(wa).toContain('Clínica Central');
    expect(wa).toContain('22/12/2026 às 08:30');
    expect(wa).toContain('documento oficial com foto');

    const mail = gerarEmailCobrancaExame({
      colaborador_nome: 'JOANA',
      empresa_nome: 'HERTZ',
      cpf: '01741169348',
      tipo_exame: 'Demissional',
      status: 'faltou',
      clinica_nome: 'Clínica Central',
    });
    expect(mail.assunto).toContain('ASO Demissional (Faltou) — JOANA');
    expect(mail.corpo).toContain('• CPF: 017.411.693-48');
    expect(mail.corpo).toContain('não compareceu');
    expect(mail.corpo).toContain('Tarhget Log Consultoria e Serviços LTDA');
  });

  it('agrega dados do infográfico executivo e gera resumo para Diretoria', () => {
    const ref = new Date(2026, 11, 24);
    const dados = montarDadosInfograficoDiretoria(
      [
        {
          id: '1',
          candidato_nome: 'MARIA',
          empresa_nome: 'M. DIAS',
          tipo_contratacao: 'Homologação (PD)',
          status: 'pendente',
          data_desligamento: '2026-12-10',
          documentos_entregues: ['termo_desligamento'],
        },
        {
          id: '2',
          candidato_nome: 'JOAO',
          empresa_nome: 'SANOFI',
          tipo_contratacao: 'Homologação (APT)',
          status: 'homologado',
          data_homologacao: '2026-12-11',
          documentos_entregues: [
            'termo_desligamento',
            'agendamento_homologacao',
            'termo_convenio',
            'aso_dm',
            'devolucao_ativos',
            'entrevista_desligamento',
            'folha_ponto',
            'espelho_saldo',
            'trct',
            'sd',
          ],
          ressalva_pos_homologacao: 'Nome cortado no SD',
        },
      ],
      [{ id: 'e1', status: 'agendado' }],
      { titulo: 'Desligamentos Dezembro', referencia: ref },
    );

    expect(dados.kpis.totalPessoas).toBe(2);
    expect(dados.kpis.feitas).toBe(1);
    expect(dados.kpis.remotas).toBe(0);
    expect(dados.kpis.concluidas).toBe(1);
    expect(dados.kpis.pendentes).toBe(1);
    expect(dados.kpis.taxaConclusaoPct).toBe(50);
    expect(dados.kpis.cltCriticos).toBe(1);
    expect(dados.kpis.examesAbertos).toBe(1);
    expect(dados.kpis.ressalvas).toBe(1);
    expect(dados.destaques.length).toBeGreaterThanOrEqual(2);
    expect(dados.porModalidade.map((m) => m.label)).toEqual(['PD', 'APT']);
    expect(dados.porModalidade[0].cor).toMatch(/^#/);
    expect(dados.porCliente.length).toBe(2);
    expect(dados.porCliente.find((c) => c.label === 'SANOFI')?.concluidas).toBe(1);
    expect(dados.gargalosPorSetor.find((g) => g.label === 'DP Ponto')?.count).toBe(1);

    const txt = gerarTextoResumoDiretoria(dados);
    expect(txt.assunto).toContain('Desligamentos Dezembro');
    expect(txt.corpoEmail).toContain('INDICADORES PRINCIPAIS');
    expect(txt.corpoEmail).toContain('Tarhget Log Consultoria e Serviços LTDA');
    expect(txt.resumoWhatsApp).toContain('Total: *2*');
  });

  it('filtra por mês/competência, vincula exame ASO e extrai telefone/wa.me', () => {
    const ref = new Date(2026, 11, 24);
    const items = [
      { id: '1', candidato_nome: 'MARIA SILVA', cpf: '123.456.789-01', data_homologacao: '2026-12-15' },
      { id: '2', candidato_nome: 'JOSE SOUZA', cpf: '999.888.777-66', data_desligamento: '2026-11-05' },
    ];
    expect(extrairMesCompetencia(items[0])).toBe('2026-12');
    expect(filtrarPorPeriodoCompetencia(items, 'mes_atual', ref).map((x) => x.id)).toEqual(['1']);
    expect(filtrarPorPeriodoCompetencia(items, '2026-11', ref).map((x) => x.id)).toEqual(['2']);
    expect(filtrarPorPeriodoCompetencia(items, '30d', ref).map((x) => x.id)).toEqual(['1']);
    expect(filtrarPorPeriodoCompetencia(items, 'todos', ref)).toHaveLength(2);

    const exames = [
      { id: 'ex1', contratacao_id: '99', cpf: '12345678901', colaborador_nome: 'OUTRO NOME', status: 'agendado' },
      { id: 'ex2', contratacao_id: null, cpf: '', colaborador_nome: 'jose souza', status: 'realizado' },
    ];
    expect(encontrarExameVinculado(items[0], exames)?.id).toBe('ex1');
    expect(encontrarExameVinculado(items[1], exames)?.id).toBe('ex2');

    const funcs = [{ id: 'f1', nome: 'MARIA SILVA', dados_extras: { CPF: '123.456.789-01', Celular: '(85) 98888-1234' } }];
    expect(obterTelefoneColaborador(items[0], funcs)).toBe('(85) 98888-1234');
    expect(montarLinkWhatsApp('(85) 98888-1234', 'Teste')).toBe('https://wa.me/5585988881234?text=Teste');
  });
});
