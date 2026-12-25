import { useState } from 'react';
import { Link2, MessageCircle, Save, Send, Stethoscope, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import { STATUS_EXAME, TIPOS_EXAME } from '../../lib/homologacao';
import { Button } from '../ui';

function PainelExameForm({ exame, InputDataBr, onSalvar, onExcluir, onWhatsApp, onEmail, onLinkMagico }) {
  const [form, setForm] = useState({
    colaborador_nome: exame.colaborador_nome || '',
    cpf: exame.cpf || '',
    telefone: exame.telefone || '',
    empresa_nome: exame.empresa_nome || '',
    tipo_exame: exame.tipo_exame || 'Demissional',
    status: exame.status || 'solicitar',
    clinica_nome: exame.clinica_nome || '',
    clinica_endereco: exame.clinica_endereco || '',
    data_agendamento: exame.data_agendamento || '',
    horario: exame.horario || '',
    data_realizacao: exame.data_realizacao || '',
    resultado: exame.resultado || '',
    observacoes: exame.observacoes || '',
  });
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    if (!form.colaborador_nome.trim()) {
      toast.error('Informe o nome do colaborador.');
      return;
    }
    setSalvando(true);
    try {
      await onSalvar({ ...exame, ...form });
      toast.success('Exame ASO salvo!');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3.5 py-2.5">
        <span className="text-xs font-medium text-slate-600">Situação do ASO</span>
        <select
          value={form.status}
          onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
          className="h-8 rounded-lg border border-line bg-white px-2.5 text-xs font-medium text-ink"
        >
          {STATUS_EXAME.map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Colaborador</label>
          <input
            type="text"
            value={form.colaborador_nome}
            onChange={(e) => setForm((p) => ({ ...p, colaborador_nome: e.target.value }))}
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Tipo de exame</label>
          <select
            value={form.tipo_exame}
            onChange={(e) => setForm((p) => ({ ...p, tipo_exame: e.target.value }))}
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          >
            {TIPOS_EXAME.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Cliente / Empresa</label>
          <input
            type="text"
            value={form.empresa_nome}
            onChange={(e) => setForm((p) => ({ ...p, empresa_nome: e.target.value }))}
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">CPF</label>
          <input
            type="text"
            value={form.cpf}
            onChange={(e) => setForm((p) => ({ ...p, cpf: e.target.value }))}
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Telefone / WhatsApp</label>
          <input
            type="text"
            value={form.telefone}
            onChange={(e) => setForm((p) => ({ ...p, telefone: e.target.value }))}
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Clínica</label>
          <input
            type="text"
            value={form.clinica_nome}
            onChange={(e) => setForm((p) => ({ ...p, clinica_nome: e.target.value }))}
            placeholder="Nome da clínica credenciada"
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Endereço da clínica</label>
          <input
            type="text"
            value={form.clinica_endereco}
            onChange={(e) => setForm((p) => ({ ...p, clinica_endereco: e.target.value }))}
            placeholder="Rua, número, bairro"
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Data agendada</label>
          <InputDataBr
            value={form.data_agendamento}
            onChange={(iso) => setForm((p) => ({ ...p, data_agendamento: iso }))}
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Horário</label>
          <input
            type="text"
            value={form.horario}
            onChange={(e) => setForm((p) => ({ ...p, horario: e.target.value }))}
            placeholder="Ex.: 08:30"
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs tabular-nums text-ink"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Data de realização</label>
          <InputDataBr
            value={form.data_realizacao}
            onChange={(iso) => setForm((p) => ({ ...p, data_realizacao: iso }))}
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Resultado</label>
          <select
            value={form.resultado}
            onChange={(e) => setForm((p) => ({ ...p, resultado: e.target.value }))}
            className="h-9 w-full rounded-lg border border-line bg-white px-3 text-xs text-ink"
          >
            <option value="">Não informado</option>
            <option value="Apto">Apto</option>
            <option value="Apto com restrições">Apto com restrições</option>
            <option value="Inapto">Inapto</option>
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="mb-1 block text-[11px] font-medium text-slate-600">Observações</label>
          <textarea
            rows={2}
            value={form.observacoes}
            onChange={(e) => setForm((p) => ({ ...p, observacoes: e.target.value }))}
            className="w-full rounded-lg border border-line bg-white p-2.5 text-xs text-ink"
          />
        </div>
      </div>

      {exame.email_origem && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
          Origem: {exame.email_origem}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-soft pt-3">
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => onWhatsApp({ ...exame, ...form })}>
            <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
            WhatsApp
          </Button>
          <Button size="sm" variant="secondary" onClick={() => onEmail({ ...exame, ...form })}>
            <Send className="h-3.5 w-3.5" />
            E-mail
          </Button>
          {onLinkMagico && (
            <Button size="sm" variant="secondary" onClick={() => onLinkMagico({ ...exame, ...form })} title="Gerar link para o promotor enviar foto do ASO">
              <Link2 className="h-3.5 w-3.5 text-brand-600" />
              Link ASO
            </Button>
          )}
          <button
            type="button"
            onClick={() => onExcluir(exame)}
            className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
            title="Excluir exame"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
        <Button size="sm" onClick={salvar} disabled={salvando}>
          <Save className="h-3.5 w-3.5" />
          {salvando ? 'Salvando...' : 'Salvar exame'}
        </Button>
      </div>
    </div>
  );
}

export default function GavetaExameAso({
  exame,
  InputDataBr,
  onClose,
  onSalvar,
  onExcluir,
  onWhatsApp,
  onEmail,
  onLinkMagico,
}) {
  if (!exame) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-slate-950/25 backdrop-blur-[1px]"
        onClick={onClose}
      />
      <aside className="relative z-10 flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-line-soft px-6 py-5">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-sky-700">
              <Stethoscope className="h-3.5 w-3.5" />
              Exame ASO · {exame.tipo_exame}
            </span>
            <h2 className="mt-0.5 truncate text-lg font-semibold text-ink">
              {exame.colaborador_nome}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-ink"
            title="Fechar (Esc)"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <PainelExameForm
            key={exame.id}
            exame={exame}
            InputDataBr={InputDataBr}
            onSalvar={onSalvar}
            onExcluir={onExcluir}
            onWhatsApp={onWhatsApp}
            onEmail={onEmail}
            onLinkMagico={onLinkMagico}
          />
        </div>
      </aside>
    </div>
  );
}
