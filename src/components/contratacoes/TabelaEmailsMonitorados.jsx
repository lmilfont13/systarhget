import { Bell, BellOff, ClipboardPaste, Plus, Search, Trash2, X } from 'lucide-react';
import { CATEGORIAS_ASSUNTO } from '../../lib/homologacao';

function formatarDataHoraCurta(isoStr) {
  if (!isoStr) return '';
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return '';
  const dia = String(dt.getDate()).padStart(2, '0');
  const mes = String(dt.getMonth() + 1).padStart(2, '0');
  const hora = String(dt.getHours()).padStart(2, '0');
  const min = String(dt.getMinutes()).padStart(2, '0');
  return `${dia}/${mes} ${hora}:${min}`;
}

export default function TabelaEmailsMonitorados({
  emailsMonitorados,
  emailsFiltrados,
  categoriaEmailFiltro,
  setCategoriaEmailFiltro,
  filtroMonitorEmail,
  setFiltroMonitorEmail,
  busca,
  setBusca,
  onLimpar,
  onAlternarMonitoramento,
  onReanalisar,
  onCadastrarManual,
  onRemover,
}) {
  const temFiltro = Boolean(busca.trim() || categoriaEmailFiltro !== 'todas' || filtroMonitorEmail !== 'todos');

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-soft px-5 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {[{ id: 'todas', label: 'Todas' }, ...CATEGORIAS_ASSUNTO].map((cat) => {
            const ativa = categoriaEmailFiltro === cat.id;
            const qtd = cat.id === 'todas'
              ? emailsMonitorados.length
              : emailsMonitorados.filter((e) => e.categoria === cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoriaEmailFiltro(cat.id)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  ativa
                    ? 'bg-ink text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {cat.label} <span className="tabular-nums opacity-70">{qtd}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filtroMonitorEmail}
            onChange={(e) => setFiltroMonitorEmail(e.target.value)}
            className="h-8 rounded-lg border border-line bg-white px-2 text-xs text-slate-600"
            aria-label="Filtrar por monitoramento"
          >
            <option value="todos">Monitorar: Todos</option>
            <option value="on">Monitorando (ON)</option>
            <option value="off">Arquivados (OFF)</option>
          </select>

          <div className="relative w-48 sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Filtrar assunto ou remetente..."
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
        </div>
      </div>

      {emailsFiltrados.length === 0 ? (
        <div className="p-8 text-sm text-slate-500">
          Nenhum e-mail classificado nesta visualização. Clique em <strong>Sincronizar E-mails</strong> para atualizar.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line-soft text-[11px] font-medium uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-5 py-2.5">Assunto &amp; Categoria</th>
                <th className="px-5 py-2.5">Data / Anexos</th>
                <th className="px-5 py-2.5">Monitorar</th>
                <th className="px-5 py-2.5 text-right"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {emailsFiltrados.map((em) => {
                const cat = CATEGORIAS_ASSUNTO.find((c) => c.id === em.categoria) || CATEGORIAS_ASSUNTO[CATEGORIAS_ASSUNTO.length - 1];
                const anexosArr = Array.isArray(em.anexos) ? em.anexos : [];
                return (
                  <tr key={em.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 align-middle">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ring-inset ${cat.badgeClass}`}>
                          {cat.label}
                        </span>
                        <span className="font-medium text-ink">{em.assunto}</span>
                        {em.total_extraidos > 0 && (
                          <span className="text-[11px] text-emerald-700">
                            · {em.total_extraidos} extraído(s)
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 max-w-xl truncate text-xs text-slate-500">
                        {[em.empresa_nome || null, em.remetente || null].filter(Boolean).join(' · ') || '—'}
                      </p>
                    </td>
                    <td className="px-5 py-3 align-middle text-xs tabular-nums text-slate-500">
                      <div>{em.ultima_data ? formatarDataHoraCurta(em.ultima_data) : '—'}</div>
                      {anexosArr.length > 0 && (
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          {anexosArr.length} anexo(s)
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3 align-middle">
                      <button
                        type="button"
                        onClick={() => onAlternarMonitoramento(em)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset transition-colors ${
                          em.monitorando
                            ? 'bg-emerald-50 text-emerald-700 ring-emerald-200 hover:bg-emerald-100'
                            : 'bg-slate-100 text-slate-500 ring-slate-200 hover:bg-slate-200/70'
                        }`}
                        title={em.monitorando ? 'Clique para parar de monitorar nas próximas leituras' : 'Clique para voltar a monitorar'}
                      >
                        {em.monitorando ? <Bell className="h-3 w-3" /> : <BellOff className="h-3 w-3" />}
                        {em.monitorando ? 'ON' : 'OFF'}
                      </button>
                    </td>
                    <td className="px-5 py-3 text-right align-middle">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onReanalisar(em)}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
                          title="Reanalisar texto com IA"
                        >
                          <ClipboardPaste className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onCadastrarManual(em)}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
                          title="Cadastrar manual"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemover(em)}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Excluir"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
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
