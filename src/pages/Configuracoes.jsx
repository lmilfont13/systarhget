import { useEffect, useState } from 'react';
import { Save, MailCheck } from 'lucide-react';
import { toast } from 'sonner';
import {
  carregarConfigHomologacao,
  CONFIG_HOMOLOGACAO_PADRAO,
  salvarConfigHomologacao,
  SETORES_COBRANCA,
} from '../lib/homologacao';

const DEFAULTS = {
  razaoSocial: '',
  cnpj: '',
  email: '',
  telefone: '',
  endereco: '',
};

export default function Configuracoes() {
  const [formData, setFormData] = useState(() => {
    try {
      const saved = localStorage.getItem('companySettings');
      if (saved) return JSON.parse(saved);
    } catch {
      // configurações salvas inválidas: começa em branco
    }
    return DEFAULTS;
  });
  const [homologCfg, setHomologCfg] = useState(CONFIG_HOMOLOGACAO_PADRAO);
  const [carregandoHomolog, setCarregandoHomolog] = useState(true);
  const [salvandoHomolog, setSalvandoHomolog] = useState(false);

  useEffect(() => {
    let ativo = true;
    carregarConfigHomologacao()
      .then((cfg) => {
        if (ativo) setHomologCfg(cfg);
      })
      .catch((err) => console.error('Erro ao carregar config de homologações:', err))
      .finally(() => {
        if (ativo) setCarregandoHomolog(false);
      });
    return () => { ativo = false; };
  }, []);

  const handleSaveHomolog = async (e) => {
    e.preventDefault();
    setSalvandoHomolog(true);
    try {
      const salvo = await salvarConfigHomologacao(homologCfg);
      setHomologCfg({
        ...CONFIG_HOMOLOGACAO_PADRAO,
        ...salvo,
        setores_emails: {
          ...CONFIG_HOMOLOGACAO_PADRAO.setores_emails,
          ...(salvo.setores_emails || {}),
        },
      });
      toast.success('Configurações de homologação e boletim salvas!');
    } catch (err) {
      console.error('Erro ao salvar config de homologações:', err);
      toast.error('Não consegui salvar as configurações de homologação.');
    } finally {
      setSalvandoHomolog(false);
    }
  };
  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    localStorage.setItem('companySettings', JSON.stringify(formData));
    toast.success('Configurações salvas com sucesso!');
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-[1.625rem] font-semibold tracking-tight text-ink">Configurações da Empresa</h1>
        <p className="mt-1 text-sm text-gray-500">
          Estes dados serão usados para preencher automaticamente os placeholders globais (ex: {'{{razao_social}}'}) nos seus templates.
        </p>
      </div>

      <div className="bg-white rounded-xl border border-line overflow-hidden">
        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          <div className="grid grid-cols-1 gap-y-6 gap-x-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="razaoSocial" className="block text-sm font-medium leading-6 text-gray-900">
                Razão Social
              </label>
              <div className="mt-2">
                <input
                  type="text"
                  name="razaoSocial"
                  id="razaoSocial"
                  value={formData.razaoSocial}
                  onChange={handleChange}
                  className="block w-full rounded-md border-0 py-2.5 px-3.5 text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 sm:text-sm sm:leading-6 transition-all"
                  placeholder="Sua Empresa LTDA"
                />
              </div>
            </div>

            <div>
              <label htmlFor="cnpj" className="block text-sm font-medium leading-6 text-gray-900">
                CNPJ
              </label>
              <div className="mt-2">
                <input
                  type="text"
                  name="cnpj"
                  id="cnpj"
                  value={formData.cnpj}
                  onChange={handleChange}
                  className="block w-full rounded-md border-0 py-2.5 px-3.5 text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 sm:text-sm sm:leading-6 transition-all"
                  placeholder="00.000.000/0001-00"
                />
              </div>
            </div>

            <div>
              <label htmlFor="telefone" className="block text-sm font-medium leading-6 text-gray-900">
                Telefone
              </label>
              <div className="mt-2">
                <input
                  type="text"
                  name="telefone"
                  id="telefone"
                  value={formData.telefone}
                  onChange={handleChange}
                  className="block w-full rounded-md border-0 py-2.5 px-3.5 text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 sm:text-sm sm:leading-6 transition-all"
                  placeholder="(00) 00000-0000"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="email" className="block text-sm font-medium leading-6 text-gray-900">
                E-mail Corporativo
              </label>
              <div className="mt-2">
                <input
                  type="email"
                  name="email"
                  id="email"
                  value={formData.email}
                  onChange={handleChange}
                  className="block w-full rounded-md border-0 py-2.5 px-3.5 text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 sm:text-sm sm:leading-6 transition-all"
                  placeholder="contato@empresa.com.br"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="endereco" className="block text-sm font-medium leading-6 text-gray-900">
                Endereço Completo
              </label>
              <div className="mt-2">
                <input
                  type="text"
                  name="endereco"
                  id="endereco"
                  value={formData.endereco}
                  onChange={handleChange}
                  className="block w-full rounded-md border-0 py-2.5 px-3.5 text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 placeholder:text-gray-400 focus:ring-2 focus:ring-inset focus:ring-indigo-600 sm:text-sm sm:leading-6 transition-all"
                  placeholder="Rua Exemplo, 123 - Centro, Cidade - UF"
                />
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-gray-100 flex justify-end">
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-md bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 transition-colors"
            >
              <Save className="w-4 h-4" />
              Salvar Configurações
            </button>
          </div>
        </form>
      </div>

      {/* Painel de Homologações — E-mails de Setores e Boletim Diário */}
      <div className="bg-white rounded-xl border border-line overflow-hidden">
        <div className="border-b border-line-soft px-6 py-4 flex items-center gap-2.5">
          <MailCheck className="w-5 h-5 text-brand-600" />
          <div>
            <h2 className="text-base font-semibold text-ink">
              Homologações — E-mails de Setores e Boletim Diário
            </h2>
            <p className="text-xs text-slate-500">
              Usados na cobrança em lote, como sugestão de destinatário e no disparo automático das 08h00 (Seg–Sáb).
            </p>
          </div>
        </div>
        <form onSubmit={handleSaveHomolog} className="p-6 space-y-5">
          {carregandoHomolog ? (
            <p className="text-sm text-slate-500">Carregando configurações...</p>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {SETORES_COBRANCA.map((setor) => (
                  <div key={setor.id}>
                    <label
                      htmlFor={`setor-${setor.id}`}
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Setor: {setor.nome}
                    </label>
                    <input
                      id={`setor-${setor.id}`}
                      type="text"
                      value={homologCfg.setores_emails?.[setor.id] ?? ''}
                      onChange={(e) =>
                        setHomologCfg((prev) => ({
                          ...prev,
                          setores_emails: {
                            ...(prev.setores_emails || {}),
                            [setor.id]: e.target.value,
                          },
                        }))
                      }
                      placeholder={setor.email || 'email@empresa.com.br'}
                      className="block w-full rounded-md border border-line py-2 px-3 text-sm text-ink"
                    />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 pt-2 border-t border-line-soft">
                <div>
                  <label htmlFor="ccPadrao" className="block text-xs font-medium text-slate-700 mb-1">
                    CC padrão nas cobranças
                  </label>
                  <input
                    id="ccPadrao"
                    type="text"
                    value={homologCfg.cc_padrao || ''}
                    onChange={(e) => setHomologCfg((prev) => ({ ...prev, cc_padrao: e.target.value }))}
                    placeholder="luciano.milfont@tarhgetfortaleza.com.br"
                    className="block w-full rounded-md border border-line py-2 px-3 text-sm text-ink"
                  />
                </div>
                <div>
                  <label htmlFor="boletimEmails" className="block text-xs font-medium text-slate-700 mb-1">
                    E-mail(s) do Boletim Diário (separe por vírgula)
                  </label>
                  <input
                    id="boletimEmails"
                    type="text"
                    value={homologCfg.boletim_emails || ''}
                    onChange={(e) => setHomologCfg((prev) => ({ ...prev, boletim_emails: e.target.value }))}
                    placeholder="vanessa.freitas@tarhgetfortaleza.com.br"
                    className="block w-full rounded-md border border-line py-2 px-3 text-sm text-ink"
                  />
                </div>
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={homologCfg.boletim_por_email !== false}
                  onChange={(e) =>
                    setHomologCfg((prev) => ({ ...prev, boletim_por_email: e.target.checked }))
                  }
                  className="rounded border-line"
                />
                Enviar boletim diário por e-mail via Hostinger SMTP (além do WhatsApp)
              </label>

              <div className="pt-3 border-t border-gray-100 flex justify-end">
                <button
                  type="submit"
                  disabled={salvandoHomolog}
                  className="inline-flex items-center gap-2 rounded-md bg-brand-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 disabled:opacity-60 transition-colors"
                >
                  <Save className="w-4 h-4" />
                  {salvandoHomolog ? 'Salvando...' : 'Salvar Config. de Homologações'}
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
