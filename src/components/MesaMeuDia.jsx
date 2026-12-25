import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ClipboardCheck,
  Wallet,
  CalendarDays,
  FileSignature,
  Stethoscope,
  MessageCircle,
  ArrowUpRight,
  Check,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  gerarMensagemCobrancaDocs,
  gerarMensagemWhatsAppExame,
  montarLinkWhatsApp,
} from '../lib/homologacao';
import { gerarMensagemCobrancaDespesa } from '../lib/despesas';
import { Panel, Button } from './ui';

const LIMITE_INICIAL = 8;

const VISUAL_TIPO = {
  homologacao_clt: { icon: ClipboardCheck, bg: 'bg-rose-50 text-rose-700' },
  homologacao_agenda: { icon: CalendarDays, bg: 'bg-indigo-50 text-indigo-700' },
  despesa_vencida: { icon: Wallet, bg: 'bg-rose-50 text-rose-700' },
  despesa_vence_breve: { icon: Wallet, bg: 'bg-amber-50 text-amber-700' },
  pedidos_carta: { icon: FileSignature, bg: 'bg-sky-50 text-sky-700' },
  exame_aso: { icon: Stethoscope, bg: 'bg-teal-50 text-teal-700' },
};

function badgeClassPorPrioridade(prioridade) {
  if (prioridade === 1) return 'bg-rose-50 text-rose-700 ring-rose-200';
  if (prioridade === 2) return 'bg-amber-50 text-amber-800 ring-amber-200';
  return 'bg-slate-100 text-slate-600 ring-slate-200';
}

export default function MesaMeuDia({ fila, onDarBaixaDespesa, baixandoId = null }) {
  const [filtroPrio, setFiltroPrio] = useState('todos');
  const [mostrarTodos, setMostrarTodos] = useState(false);

  const itens = fila?.itens || [];
  const contadores = fila?.contadores || { criticos: 0, urgentes: 0, atencao: 0, total: 0 };

  const filtrados = filtroPrio === 'todos'
    ? itens
    : itens.filter((i) => String(i.prioridade) === filtroPrio);

  const visiveis = mostrarTodos ? filtrados : filtrados.slice(0, LIMITE_INICIAL);

  async function acionarWhatsApp(item) {
    let texto = '';
    let telefone = '';
    if (item.tipo === 'despesa_vencida' || item.tipo === 'despesa_vence_breve') {
      texto = gerarMensagemCobrancaDespesa(item.registro).textoWhatsApp;
      telefone = item.registro?.contato_telefone || '';
    } else if (item.tipo === 'homologacao_clt' || item.tipo === 'homologacao_agenda') {
      texto = gerarMensagemCobrancaDocs(item.registro);
      telefone = item.registro?.telefone || '';
    } else if (item.tipo === 'exame_aso') {
      texto = gerarMensagemWhatsAppExame(item.registro);
      telefone = item.registro?.telefone || '';
    }
    if (!texto) return;

    const link = montarLinkWhatsApp(telefone, texto);
    if (link) {
      window.open(link, '_blank', 'noopener,noreferrer');
      toast.success('WhatsApp aberto com a mensagem pronta!');
    } else {
      await navigator.clipboard.writeText(texto).catch(() => {});
      toast.warning('Sem telefone cadastrado — mensagem copiada para colar no WhatsApp.');
    }
  }

  return (
    <Panel
      title="Meu Dia — Fila de Decisões"
      icon={Sparkles}
      className="mt-6"
      actions={
        contadores.total > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'todos', label: 'Todos', qtd: contadores.total, cls: 'bg-ink text-white' },
              {
                id: '1',
                label: 'Críticos',
                qtd: contadores.criticos,
                cls: 'bg-rose-600 text-white',
                inativa: 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200 hover:bg-rose-100',
              },
              {
                id: '2',
                label: 'Hoje / Urgentes',
                qtd: contadores.urgentes,
                cls: 'bg-amber-500 text-white',
                inativa: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200 hover:bg-amber-100',
              },
              {
                id: '3',
                label: 'Atenção',
                qtd: contadores.atencao,
                cls: 'bg-slate-700 text-white',
                inativa: 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200 hover:bg-slate-200/70',
              },
            ].map((pill) => {
              if (pill.id !== 'todos' && pill.qtd === 0) return null;
              const ativa = filtroPrio === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => {
                    setFiltroPrio(ativa && pill.id !== 'todos' ? 'todos' : pill.id);
                    setMostrarTodos(false);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    ativa
                      ? pill.cls
                      : pill.inativa || 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  <span>{pill.label}</span>
                  <span className="tabular-nums opacity-85">{pill.qtd}</span>
                </button>
              );
            })}
          </div>
        ) : null
      }
      bodyClassName="p-0"
    >
      {contadores.total === 0 ? (
        <div className="flex items-center gap-3 px-5 py-6 text-sm text-emerald-800 bg-emerald-50/40 rounded-b-xl">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="font-semibold text-emerald-950">Tudo em dia por aqui</p>
            <p className="text-xs text-emerald-800/80">
              Nenhuma homologação crítica, despesa vencida, pedido de carta ou exame ASO pendente.
            </p>
          </div>
        </div>
      ) : visiveis.length === 0 ? (
        <p className="px-5 py-6 text-center text-xs text-slate-500">
          Nenhum item nesta faixa de prioridade.
        </p>
      ) : (
        <>
          <ul className="divide-y divide-line-soft">
            {visiveis.map((item) => {
              const vis = VISUAL_TIPO[item.tipo] || { icon: ClipboardCheck, bg: 'bg-slate-100 text-slate-600' };
              const Icone = vis.icon;
              const ehDespesa = item.tipo === 'despesa_vencida' || item.tipo === 'despesa_vence_breve';
              const ehPedido = item.tipo === 'pedidos_carta';
              const estaBaixando = ehDespesa && baixandoId === item.registro?.id;

              return (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50/70 transition-colors"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${vis.bg}`}>
                      <Icone className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-medium text-ink">{item.titulo}</p>
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ring-inset ${badgeClassPorPrioridade(item.prioridade)}`}
                        >
                          {item.badge}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {item.subtitulo}
                        {item.meta ? <span className="text-slate-400"> · {item.meta}</span> : null}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {ehDespesa && onDarBaixaDespesa && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={Boolean(baixandoId)}
                        onClick={() => onDarBaixaDespesa(item.registro)}
                        title="Marcar esta despesa como recebida hoje"
                      >
                        {estaBaixando ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                        ) : (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        )}
                        Dar baixa
                      </Button>
                    )}

                    {!ehPedido && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => acionarWhatsApp(item)}
                        title="Abrir WhatsApp ou copiar mensagem pronta"
                      >
                        <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                        <span className="hidden sm:inline">WhatsApp</span>
                      </Button>
                    )}

                    <Button as={Link} to={item.rota} size="sm" variant={ehPedido ? 'primary' : 'secondary'}>
                      {ehPedido ? 'Revisar' : 'Abrir'}
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>

          {filtrados.length > LIMITE_INICIAL && (
            <div className="border-t border-line-soft px-5 py-2.5 text-center">
              <button
                type="button"
                onClick={() => setMostrarTodos((v) => !v)}
                className="text-xs font-medium text-brand-700 hover:text-brand-800 hover:underline"
              >
                {mostrarTodos
                  ? 'Mostrar menos'
                  : `Mostrar todos (${filtrados.length})`}
              </button>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
