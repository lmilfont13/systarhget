import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search, CornerDownLeft, FilePlus2, UserPlus, ExternalLink, FileSignature,
  ClipboardCheck, Stethoscope, Wallet,
} from 'lucide-react';
import { listarFuncionarios } from '../lib/dados';
import { listarContratacoesBanco, listarExamesBanco } from '../lib/homologacao';
import { listarDespesasBanco } from '../lib/despesas';
import { NAV_ITEMS } from '../lib/navigation';
import { cn } from '../lib/cn';

const normalize = (s) =>
  String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

const ACTIONS = [
  { id: 'a-doc',    name: 'Gerar documento',       hint: 'Ações', icon: FilePlus2,    href: '/documentos',    keywords: 'carta nova emitir pdf' },
  { id: 'a-desp',   name: 'Nova despesa',          hint: 'Ações', icon: Wallet,       href: '/despesas?novo=1', keywords: 'lancar despesa reembolso cobrar financeiro' },
  { id: 'a-func',   name: 'Cadastrar funcionário', hint: 'Ações', icon: UserPlus,     href: '/funcionarios',  keywords: 'novo promotor pessoa' },
  { id: 'a-portal', name: 'Abrir portal do promotor', hint: 'Ações', icon: ExternalLink, href: '/promotores', keywords: 'portal externo promotor' },
];

export default function CommandPalette({ onClose }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [pessoas, setPessoas] = useState([]);
  const [homologacoes, setHomologacoes] = useState([]);
  const [exames, setExames] = useState([]);
  const [despesas, setDespesas] = useState([]);
  const listRef = useRef(null);

  // Lista de promotores, homologações, ASOs e despesas (silencioso em caso de erro)
  useEffect(() => {
    let ativo = true;
    Promise.all([
      listarFuncionarios().catch(() => []),
      listarContratacoesBanco().catch(() => []),
      listarExamesBanco().catch(() => []),
      listarDespesasBanco().catch(() => []),
    ]).then(([listaP, listaH, listaEx, listaD]) => {
      if (!ativo) return;
      setPessoas(listaP.map((f) => ({
        f,
        busca: normalize(`${f.nome} ${f.dados_extras?.CPF ?? ''} ${String(f.dados_extras?.CPF ?? '').replace(/\D/g, '')} ${f.cargo ?? ''}`),
      })));
      setHomologacoes(listaH.map((h) => ({
        h,
        busca: normalize(`${h.candidato_nome} ${h.cpf ?? ''} ${String(h.cpf ?? '').replace(/\D/g, '')} ${h.empresa_nome ?? ''}`),
      })));
      setExames(listaEx.map((ex) => ({
        ex,
        busca: normalize(`${ex.colaborador_nome} ${ex.cpf ?? ''} ${String(ex.cpf ?? '').replace(/\D/g, '')} ${ex.empresa_nome ?? ''} ${ex.clinica_nome ?? ''}`),
      })));
      setDespesas(listaD.map((d) => ({
        d,
        busca: normalize(`${d.titulo} ${d.empresa_nome ?? ''} ${d.tomador_razao ?? ''} ${d.numero_documento ?? ''} ${d.competencia ?? ''}`),
      })));
    });
    return () => { ativo = false; };
  }, []);

  const results = useMemo(() => {
    const all = [
      ...ACTIONS,
      ...NAV_ITEMS.map((i) => ({ id: i.href, name: i.name, hint: i.group, icon: i.icon, href: i.href, keywords: i.keywords })),
    ];
    const q = normalize(query);
    if (!q) return all;

    const encontrados = q.length >= 2
      ? pessoas
          .filter((p) => p.busca.includes(q))
          .slice(0, 5)
          .map(({ f }) => ({
            id: `p-${f.id}`,
            name: f.nome,
            hint: f.dados_extras?.CPF ? `CPF ${f.dados_extras.CPF}` : f.cargo || 'Promotor',
            icon: FileSignature,
            href: `/documentos?func=${encodeURIComponent(f.id)}`,
            acao: 'Gerar carta',
          }))
      : [];

    const homologEncontradas = q.length >= 2
      ? homologacoes
          .filter((x) => x.busca.includes(q))
          .slice(0, 4)
          .map(({ h }) => ({
            id: `h-${h.id}`,
            name: h.candidato_nome,
            hint: [h.empresa_nome || null, h.tipo_contratacao || 'Homologação'].filter(Boolean).join(' · '),
            icon: ClipboardCheck,
            href: `/contratacoes?abrir=${encodeURIComponent(h.id)}`,
            acao: 'Abrir homologação',
          }))
      : [];

    const examesEncontrados = q.length >= 2
      ? exames
          .filter((x) => x.busca.includes(q))
          .slice(0, 4)
          .map(({ ex }) => ({
            id: `ex-${ex.id}`,
            name: ex.colaborador_nome,
            hint: [`ASO ${ex.tipo_exame || ''}`.trim(), ex.empresa_nome || null].filter(Boolean).join(' · '),
            icon: Stethoscope,
            href: `/contratacoes?fila=exames&exame=${encodeURIComponent(ex.id)}`,
            acao: 'Abrir ASO',
          }))
      : [];

    const despesasEncontradas = q.length >= 2
      ? despesas
          .filter((x) => x.busca.includes(q))
          .slice(0, 4)
          .map(({ d }) => ({
            id: `d-${d.id}`,
            name: d.titulo,
            hint: [d.empresa_nome || null, d.numero_documento ? `#${d.numero_documento}` : null].filter(Boolean).join(' · ') || 'Despesa',
            icon: Wallet,
            href: `/despesas?abrir=${encodeURIComponent(d.id)}`,
            acao: 'Abrir despesa',
          }))
      : [];

    const telas = all
      .map((item) => {
        const name = normalize(item.name);
        const score = name.startsWith(q) ? 3 : name.includes(q) ? 2 : normalize(item.keywords).includes(q) ? 1 : 0;
        return { item, score };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((r) => r.item);

    return [...encontrados, ...homologEncontradas, ...examesEncontrados, ...despesasEncontradas, ...telas];
  }, [query, pessoas, homologacoes, exames, despesas]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const go = (item) => {
    onClose();
    if (item) navigate(item.href);
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, results.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); go(results[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[12vh]" role="dialog" aria-modal="true" aria-label="Busca rápida">
      <div className="absolute inset-0 bg-ink/30 animate-overlay" onClick={onClose} />
      <div className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-white shadow-2xl animate-enter">
        <div className="flex items-center gap-3 border-b border-line-soft px-4">
          <Search className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => { setQuery(e.target.value); setActive(0); }}
            autoFocus
            onKeyDown={onKeyDown}
            placeholder="Buscar promotor, página ou ação…"
            className="h-14 w-full !border-0 bg-transparent text-[0.9375rem] text-ink !shadow-none outline-none"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-results"
            aria-activedescendant={results[active] ? `cmd-${results[active].id}` : undefined}
          />
          <span className="kbd text-slate-500">Esc</span>
        </div>

        <ul ref={listRef} id="command-results" role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
          {results.length === 0 && (
            <li className="px-3 py-8 text-center text-sm text-slate-500">Nada encontrado para “{query}”.</li>
          )}
          {results.map((item, index) => {
            const Icon = item.icon;
            const isActive = index === active;
            return (
              <li
                key={item.id}
                id={`cmd-${item.id}`}
                data-index={index}
                role="option"
                aria-selected={isActive}
                onMouseMove={() => setActive(index)}
                onClick={() => go(item)}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm',
                  isActive ? 'bg-brand-50 text-brand-800' : 'text-slate-700',
                )}
              >
                <Icon className={cn('h-4 w-4 shrink-0', isActive ? 'text-brand-600' : 'text-slate-400')} aria-hidden="true" />
                <span className="flex-1 truncate font-medium">{item.name}</span>
                <span className="hidden truncate text-xs text-slate-400 sm:inline">{item.hint}</span>
                {item.acao && (
                  <span className={cn('shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium', isActive ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-500')}>
                    {item.acao}
                  </span>
                )}
                {isActive && <CornerDownLeft className="h-3.5 w-3.5 text-brand-500" aria-hidden="true" />}
              </li>
            );
          })}
        </ul>
        <div className="flex items-center gap-4 border-t border-line-soft bg-slate-50 px-4 py-2 text-xs text-slate-500">
          <span className="flex items-center gap-1"><span className="kbd">↑</span><span className="kbd">↓</span> navegar</span>
          <span className="flex items-center gap-1"><span className="kbd">Enter</span> abrir</span>
          <span className="flex items-center gap-1"><span className="kbd">Esc</span> fechar</span>
          <span className="ml-auto hidden sm:inline">Digite o nome ou CPF para gerar a carta</span>
        </div>
      </div>
    </div>
  );
}
