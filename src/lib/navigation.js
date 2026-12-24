import {
  LayoutDashboard, FileText, History, Package, Truck, Receipt, Wallet, ClipboardCheck, Users, Building2,
  Store, FileSignature, Download, ShieldCheck, Settings, Inbox, UserCheck,
} from 'lucide-react';

/** Navegação principal, agrupada pelo tipo de trabalho. */
export const NAV_GROUPS = [
  {
    label: 'Operação',
    items: [
      { href: '/dashboard',  name: 'Painel',          icon: LayoutDashboard, keywords: 'inicio resumo dashboard' },
      { href: '/solicitacoes', name: 'Pedidos de carta', icon: Inbox,         keywords: 'solicitacoes supervisores agentes caixa de entrada' },
      { href: '/documentos', name: 'Gerar documentos', icon: FileText,        keywords: 'carta pdf emitir gerar' },
      { href: '/historico',  name: 'Histórico de cartas', icon: History,     keywords: 'cartas geradas emitidas' },
      { href: '/estoque',    name: 'Estoque',          icon: Package,         keywords: 'materiais uniforme produtos' },
      { href: '/envios',     name: 'Envios (Manda Bem)', icon: Truck,         keywords: 'mandabem correios frete rastreio fatura' },
      { href: '/reembolsos', name: 'Reembolsos / Recibos', icon: Receipt,       keywords: 'recibo spar reembolso despesa prestacao contas' },
      { href: '/despesas',   name: 'Controle de Despesas', icon: Wallet,        keywords: 'despesas financeiro cobrar vencido programado recebido contas receber pagar' },
      { href: '/contratacoes', name: 'Contratações / Docs', icon: ClipboardCheck, keywords: 'contratacao homologacao outlook email documentos candidato' },
    ],
  },
  {
    label: 'Cadastros',
    items: [
      { href: '/funcionarios', name: 'Funcionários', icon: Users,         keywords: 'promotores pessoas colaboradores cpf' },
      { href: '/empresas',     name: 'Empresas',     icon: Building2,     keywords: 'agencias clientes cnpj' },
      { href: '/lojas',        name: 'Lojas',        icon: Store,         keywords: 'pdv redes supermercados' },
      { href: '/templates',    name: 'Templates',    icon: FileSignature, keywords: 'modelos layout pdf' },
      { href: '/supervisores', name: 'Supervisores', icon: UserCheck,     keywords: 'solicitantes acesso desativar excluir contas' },
    ],
  },
  {
    label: 'Sistema',
    items: [
      { href: '/downloads',     name: 'Downloads',     icon: Download,    keywords: 'arquivos baixar' },
      { href: '/auditoria',     name: 'Auditoria',     icon: ShieldCheck, keywords: 'log registro' },
      { href: '/configuracoes', name: 'Configurações', icon: Settings,    keywords: 'empresa carimbo ajustes' },
    ],
  },
];

export const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items.map((i) => ({ ...i, group: g.label })));

export function findNavItem(pathname) {
  if (pathname === '/' || pathname === '') return NAV_ITEMS.find((i) => i.href === '/dashboard');
  return NAV_ITEMS.find((i) => pathname === i.href || pathname.startsWith(`${i.href}/`));
}
