import { ChevronRight, MessageCircle, Plus, Search, Send, Stethoscope, X } from 'lucide-react';
import { formatarDataBr } from '../../lib/mandabem';
import { STATUS_EXAME } from '../../lib/homologacao';
import { Button } from '../ui';

export default function TabelaExamesAso({
  carregando,
  examesFiltrados,
  exameSelecionadoId,
  statusExameMenuId,
  setStatusExameMenuId,
  filtroStatusExame,
  setFiltroStatusExame,
  filtroCliente,
  setFiltroCliente,
  clientesDisponiveis,
  busca,
  setBusca,
  onLimpar,
  onNovoExame,
  onSelecionarExame,
  onSalvarExame,
  onWhatsAppExame,
  onEmailExame,
}) {
  const temFiltro = Boolean(busca.trim() || filtroStatusExame !== 'todos' || filtroCliente !== 'todos');

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-5 py-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-2 text-sm font-medium text-ink">
            <Stethoscope className="h-4 w-4 text-sky-600" />
            Exames Médicos (ASO)
            <span className="text-xs font-normal tabular-nums text-slate-400">
              {examesFiltrados.length}
            </span>
          </span>
          <div className="flex items-center gap-1">
            {[
              { id: 'abertos', label: 'Abertos' },
              { id: 'concluidos', label: 'Concluídos' },
              { id: 'todos', label: 'Todos' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFiltroStatusExame(opt.id)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                  filtroStatusExame === opt.id
                    ? 'bg-ink text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {clientesDisponiveis.length > 0 && (
            <select
              value={filtroCliente}
              onChange={(e) => setFiltroCliente(e.target.value)}
              className="h-8 max-w-[170px] rounded-lg border border-line bg-white px-2 text-xs text-slate-600"
              aria-label="Filtrar ASOs por cliente"
            >
              <option value="todos">Todos os clientes</option>
              {clientesDisponiveis.map((emp) => (
                <option key={emp} value={emp}>{emp}</option>
              ))}
            </select>
          )}
          <div className="relative w-48 sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar colaborador, clínica..."
              className="h-8 w-full rounded-lg border border-transparent bg-slate-100/80 pl-8 pr-7 text-xs text-ink placeholder:text-slate-400 focus:border-line focus:bg-white focus:outline-none"
            />
            {busca && (
              <button
                type="button"
                onClick={() => setBusca('')}
                className="absolute right-2 top-2 rounded text-slate-400 hover:text-ink"
                title="Limpar busca"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {temFiltro && (
            <button
              type="button"
              onClick={onLimpar}
              className="text-xs font-medium text-slate-500 hover:text-ink"
            >
              Limpar
            </button>
          )}
          <Button size="sm" variant="secondary" onClick={onNovoExame}>
            <Plus className="h-3.5 w-3.5" />
            Novo
          </Button>
        </div>
      </div>

      {carregando ? (
        <p className="p-8 text-sm text-slate-400">Carregando...</p>
      ) : examesFiltrados.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 p-8 text-sm text-slate-500">
          <span>Nenhum exame médico (ASO) registrado nesta visualização.</span>
          <div className="flex items-center gap-2">
            {temFiltro && (
              <Button size="sm" variant="secondary" onClick={onLimpar}>
                Limpar filtros
              </Button>
            )}
            <Button size="sm" variant="secondary" onClick={onNovoExame}>
              <Plus className="h-3.5 w-3.5" />
              Cadastrar exame
            </Button>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line-soft text-[11px] font-medium uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-5 py-2.5">Colaborador</th>
                <th className="px-5 py-2.5">Clínica &amp; Data</th>
                <th className="px-5 py-2.5">Situação</th>
                <th className="px-5 py-2.5 text-right"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {examesFiltrados.map((ex) => {
                const st = STATUS_EXAME.find((s) => s.id === ex.status) || STATUS_EXAME[0];
                const menuAberto = statusExameMenuId === ex.id;
                const dataFmt = ex.status === 'realizado' && ex.data_realizacao
                  ? formatarDataBr(ex.data_realizacao)
                  : ex.data_agendamento
                    ? `${formatarDataBr(ex.data_agendamento)}${ex.horario ? ` · ${ex.horario}` : ''}`
                    : 'A agendar';
                return (
                  <tr
                    key={ex.id}
                    onClick={() => onSelecionarExame(ex.id)}
                    className={`group cursor-pointer transition-colors ${
                      exameSelecionadoId === ex.id ? 'bg-slate-50' : 'hover:bg-slate-50/70'
                    }`}
                  >
                    <td className="px-5 py-3.5 align-middle">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-ink">{ex.colaborador_nome}</span>
                        {ex.resultado && (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200">
                            {ex.resultado}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {[ex.empresa_nome || null, ex.tipo_exame].filter(Boolean).join(' · ')}
                      </p>
                    </td>
                    <td className="px-5 py-3.5 align-middle">
                      <div className={`text-xs tabular-nums ${ex.data_agendamento || ex.data_realizacao ? 'text-slate-700' : 'text-slate-400'}`}>
                        {dataFmt}
                      </div>
                      {ex.clinica_nome && (
                        <div className="mt-0.5 max-w-[220px] truncate text-[11px] text-slate-500">
                          {ex.clinica_nome}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3.5 align-middle">
                      <div className="relative inline-block" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setStatusExameMenuId(menuAberto ? null : ex.id)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-inset ring-line transition-colors hover:bg-slate-50"
                          aria-haspopup="menu"
                          aria-expanded={menuAberto}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                          {st.label}
                        </button>
                        {menuAberto && (
                          <div className="absolute left-0 top-full z-30 mt-1 w-40 overflow-hidden rounded-lg border border-line bg-white p-1 shadow-lg">
                            {STATUS_EXAME.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => {
                                  setStatusExameMenuId(null);
                                  onSalvarExame({ ...ex, status: opt.id });
                                }}
                                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                <span className={`h-1.5 w-1.5 rounded-full ${opt.dot}`} />
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right align-middle" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onWhatsAppExame(ex)}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-emerald-50 hover:text-emerald-700"
                          title="Abrir WhatsApp com lembrete de ASO"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onEmailExame(ex)}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
                          title="Enviar e-mail"
                        >
                          <Send className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelecionarExame(ex.id)}
                          className="rounded-md p-1 text-slate-300 group-hover:text-slate-500"
                          title="Abrir detalhes"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
