import { useState, useEffect } from 'react';
import { Building2, Plus, Trash2, Edit2, Loader2, X, Save, Image as ImageIcon, Eye } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';
import { invalidar } from '../lib/dados';
import DossieCliente360 from '../components/DossieCliente360';

export default function Empresas() {
  const [empresas, setEmpresas] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Modal State
  const [editModal, setEditModal] = useState({ isOpen: false, data: null });
  const [dossieEmpresa, setDossieEmpresa] = useState(null);
  const [imageErrors, setImageErrors] = useState({});

  async function fetchEmpresas() {
    try {
      const { data, error } = await supabase
        .from('empresas')
        .select('*')
        .order('criado_em', { ascending: false });

      if (error) {
        throw error;
      }
      setEmpresas(data || []);
    } catch (error) {
      console.error('Erro ao buscar empresas:', error);
      toast.error('Erro ao carregar empresas do banco.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sincronização intencional ao carregar/alterar seleção
    fetchEmpresas();
  }, []);

  const handleImageUpload = async (e, field) => {
    const file = e.target.files[0];
    if (!file) return;
    
    if (file.size > 1024 * 1024 * 2) {
      toast.error('A imagem deve ter no máximo 2MB');
      return;
    }

    setIsSubmitting(true);
    try {
      const reader = new FileReader();
      reader.onload = () => {
        setEditModal(prev => ({
          ...prev,
          data: { ...prev.data, [field]: reader.result }
        }));
        setImageErrors(prev => ({ ...prev, [field]: false }));
        toast.success('Upload de imagem processado com sucesso!');
        setIsSubmitting(false);
      };
      reader.onerror = () => {
        toast.error('Erro ao ler a imagem.');
        setIsSubmitting(false);
      };
      reader.readAsDataURL(file);
    } catch (error) {
      console.error('Erro no upload:', error);
      toast.error('Erro ao processar imagem.');
      setIsSubmitting(false);
    }
  };

  const openNew = () => {
    setImageErrors({});
    setEditModal({
      isOpen: true,
      data: {
        nome: '',
        email_responsavel: '',
        rodape: '',
        logo_url: '',
        carimbo_url: '',
        carimbo_funcionario_url: '',
        assinatura_responsavel_url: '',
        modelo_carimbo: 'unico'
      }
    });
  };

  const saveEmpresa = async () => {
    const { id, nome, email_responsavel, rodape, logo_url, carimbo_url, carimbo_funcionario_url, assinatura_responsavel_url, modelo_carimbo } = editModal.data;
    if (!nome) {
      toast.error('O nome da empresa é obrigatório.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = { 
        nome, 
        email_responsavel: email_responsavel ? email_responsavel.trim() : `sem-email-${Date.now()}@docflow.local`, 
        rodape, 
        logo_url, 
        carimbo_url, 
        carimbo_funcionario_url, 
        assinatura_responsavel_url,
        modelo_carimbo: modelo_carimbo === 'separado' ? 'separado' : 'unico'
      };

      if (id) {
        const { error } = await supabase.from('empresas').update(payload).eq('id', id);
        if (error) throw error;
        invalidar('empresas');
        setEmpresas(prev => prev.map(e => e.id === id ? { ...e, ...payload } : e));
        toast.success('Empresa atualizada!');
      } else {
        const { data, error } = await supabase.from('empresas').insert([payload]).select();
        if (error) throw error;
        invalidar('empresas');
        setEmpresas(prev => [data[0], ...prev]);
        toast.success('Empresa cadastrada!');
      }
      
      setEditModal({ isOpen: false, data: null });
    } catch (error) {
      console.error(error);
      const errMsg = error.message || error.details || (typeof error === 'object' ? JSON.stringify(error) : String(error));
      toast.error(`Erro ao salvar: ${errMsg}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Excluir esta empresa?')) return;
    try {
      const { error } = await supabase.from('empresas').delete().eq('id', id);
      if (error) throw error;
      invalidar('empresas');
      setEmpresas(prev => prev.filter(e => e.id !== id));
      toast.success('Empresa excluída.');
    } catch {
      toast.error('Erro ao excluir.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-[1.625rem] font-semibold tracking-tight text-ink">Empresas</h1>
          <p className="mt-1 text-sm text-gray-500">
            Gerencie as empresas para injetar automaticamente Logo, Carimbo e Rodapé nas cartas.
          </p>
        </div>
        <button 
          onClick={openNew}
          className="inline-flex items-center gap-2 rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
        >
          <Plus className="w-4 h-4" />
          Nova Empresa
        </button>
      </div>

      <div className="bg-white rounded-xl border border-line overflow-hidden">
        {isLoading ? (
          <div className="p-8 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-indigo-500" /></div>
        ) : empresas.length === 0 ? (
          <div className="p-12 text-center text-sm text-gray-500">Nenhuma empresa cadastrada.</div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {empresas.map((empresa) => (
              <li key={empresa.id} className="flex items-center justify-between p-6 hover:bg-gray-50/50">
                <div className="flex items-center gap-4">
                  {empresa.logo_url ? (
                    <img src={empresa.logo_url} alt="Logo" className="w-12 h-12 object-contain rounded-md bg-white border border-gray-200 p-1" />
                  ) : (
                    <div className="w-12 h-12 rounded-md bg-indigo-50 flex items-center justify-center">
                      <Building2 className="w-6 h-6 text-indigo-400" />
                    </div>
                  )}
                  <div>
                    <button
                      type="button"
                      onClick={() => setDossieEmpresa(empresa)}
                      className="text-left text-sm font-semibold text-gray-900 hover:text-indigo-700"
                    >
                      {empresa.nome}
                      <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 align-middle text-[11px] font-medium text-slate-500">
                        {empresa.modelo_carimbo === 'separado' ? 'Carimbos separados' : 'Carimbo único'}
                      </span>
                    </button>
                    <p className="text-xs text-gray-500">{(empresa.email_responsavel && !empresa.email_responsavel.includes('sem-email-')) ? empresa.email_responsavel : 'Sem e-mail'}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setDossieEmpresa(empresa)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    Dossiê 360º
                  </button>
                  <button onClick={() => {
                    setImageErrors({});
                    setEditModal({ isOpen: true, data: { ...empresa, email_responsavel: empresa.email_responsavel?.includes('sem-email-') ? '' : empresa.email_responsavel } });
                  }} className="p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-md">
                    <Edit2 className="w-4 h-4" />
                  </button>
                  <button onClick={() => handleDelete(empresa.id)} className="p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-md">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {editModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-lg shadow-xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-gray-100 flex justify-between bg-gray-50">
              <h3 className="text-lg font-semibold">{editModal.data.id ? 'Editar Empresa' : 'Nova Empresa'}</h3>
              <button onClick={() => setEditModal({ isOpen: false, data: null })}><X className="w-5 h-5 text-gray-400" /></button>
            </div>
            
            <div className="p-6 overflow-y-auto space-y-6">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700">Nome da Empresa</label>
                  <input type="text" value={editModal.data.nome} onChange={e => setEditModal(p => ({...p, data: {...p.data, nome: e.target.value}}))} className="mt-1 block w-full rounded-md border-gray-300 py-2 px-3 border focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700">E-mail Responsável</label>
                  <input type="email" value={editModal.data.email_responsavel} onChange={e => setEditModal(p => ({...p, data: {...p.data, email_responsavel: e.target.value}}))} className="mt-1 block w-full rounded-md border-gray-300 py-2 px-3 border focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm" />
                </div>
                <div className="col-span-2">
                  <label className="block text-sm font-medium text-gray-700">Texto do Rodapé</label>
                  <textarea value={editModal.data.rodape || ''} onChange={e => setEditModal(p => ({...p, data: {...p.data, rodape: e.target.value}}))} rows={3} className="mt-1 block w-full rounded-md border-gray-300 py-2 px-3 border focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm" placeholder="Ex: Matriz - Rua Paulista, 1000..."></textarea>
                </div>
              <fieldset className="border-t border-gray-100 pt-4">
                <legend className="text-sm font-medium text-gray-700">Carimbo nas cartas</legend>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {[
                    ['unico', 'Carimbo único', 'A assinatura do responsável vai por cima do carimbo da empresa, num bloco só.'],
                    ['separado', 'Imagens separadas', 'Carimbo do responsável (com a assinatura) à esquerda e o da empresa à direita.'],
                  ].map(([valor, titulo, texto]) => {
                    const ativo = (editModal.data.modelo_carimbo || 'unico') === valor;
                    return (
                      <label key={valor} className={`flex cursor-pointer gap-3 rounded-lg border p-3 transition-colors ${ativo ? 'border-brand-400 bg-brand-50/60' : 'border-gray-200 hover:border-gray-300'}`}>
                        <input
                          type="radio"
                          name="modelo_carimbo"
                          value={valor}
                          checked={ativo}
                          onChange={() => setEditModal(p => ({ ...p, data: { ...p.data, modelo_carimbo: valor } }))}
                          className="mt-0.5 accent-brand-600"
                        />
                        <span>
                          <span className="block text-sm font-semibold text-gray-900">{titulo}</span>
                          <span className="block text-xs text-gray-500">{texto}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
                {(editModal.data.modelo_carimbo || 'unico') === 'unico' && (
                  <p className="mt-2 text-xs text-gray-400">No carimbo único, a imagem "Carimbo Resp." não entra na carta.</p>
                )}
              </fieldset>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-4 border-t border-gray-100">
                {/* Logo Upload */}
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-2">Logomarca</label>
                  <div className="border-2 border-dashed border-gray-300 rounded-lg p-2 text-center hover:bg-gray-50 transition-colors h-32 flex flex-col justify-center">
                    {editModal.data.logo_url ? (
                      <div className="relative group h-full flex items-center justify-center">
                        <img 
                          src={editModal.data.logo_url} 
                          alt="Logo" 
                          className={`max-h-24 object-contain ${imageErrors.logo_url ? 'hidden' : ''}`} 
                          onLoad={() => setImageErrors(prev => ({ ...prev, logo_url: false }))}
                          onError={() => setImageErrors(prev => ({ ...prev, logo_url: true }))}
                        />
                        {imageErrors.logo_url && (
                          <div className="flex flex-col items-center text-gray-400">
                            <ImageIcon className="w-6 h-6 mb-1" />
                            <span className="text-xs">URL corrompida</span>
                          </div>
                        )}
                        <label className="absolute inset-0 bg-black/50 text-white flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 cursor-pointer transition-opacity rounded-md">
                          <ImageIcon className="w-4 h-4 mb-1" />
                          <span className="text-xs">Trocar</span>
                          <input type="file" accept="image/png, image/jpeg" className="hidden" onChange={e => handleImageUpload(e, 'logo_url')} />
                        </label>
                      </div>
                    ) : (
                      <label className="cursor-pointer flex flex-col items-center">
                        <ImageIcon className="w-6 h-6 text-gray-400 mb-1" />
                        <span className="text-xs text-indigo-600 font-medium">Upload Logo</span>
                        <input type="file" accept="image/png, image/jpeg" className="hidden" onChange={e => handleImageUpload(e, 'logo_url')} />
                      </label>
                    )}
                  </div>
                </div>

                {/* Carimbo Empresa Upload */}
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-2">Carimbo Empresa</label>
                  <div className="border-2 border-dashed border-gray-300 rounded-lg p-2 text-center hover:bg-gray-50 transition-colors h-32 flex flex-col justify-center">
                    {editModal.data.carimbo_url ? (
                      <div className="relative group h-full flex items-center justify-center">
                        <img 
                          src={editModal.data.carimbo_url} 
                          alt="Carimbo" 
                          className={`max-h-24 object-contain mix-blend-multiply ${imageErrors.carimbo_url ? 'hidden' : ''}`} 
                          onLoad={() => setImageErrors(prev => ({ ...prev, carimbo_url: false }))}
                          onError={() => setImageErrors(prev => ({ ...prev, carimbo_url: true }))}
                        />
                        {imageErrors.carimbo_url && (
                          <div className="flex flex-col items-center text-gray-400">
                            <ImageIcon className="w-6 h-6 mb-1" />
                            <span className="text-xs">URL corrompida</span>
                          </div>
                        )}
                        <label className="absolute inset-0 bg-black/50 text-white flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 cursor-pointer transition-opacity rounded-md">
                          <ImageIcon className="w-4 h-4 mb-1" />
                          <span className="text-xs">Trocar</span>
                          <input type="file" accept="image/png, image/jpeg" className="hidden" onChange={e => handleImageUpload(e, 'carimbo_url')} />
                        </label>
                      </div>
                    ) : (
                      <label className="cursor-pointer flex flex-col items-center">
                        <ImageIcon className="w-6 h-6 text-gray-400 mb-1" />
                        <span className="text-xs text-indigo-600 font-medium">Upload Carimbo</span>
                        <input type="file" accept="image/png, image/jpeg" className="hidden" onChange={e => handleImageUpload(e, 'carimbo_url')} />
                      </label>
                    )}
                  </div>
                </div>

                {/* Carimbo Responsável Upload */}
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-2">Carimbo Resp.</label>
                  <div className="border-2 border-dashed border-gray-300 rounded-lg p-2 text-center hover:bg-gray-50 transition-colors h-32 flex flex-col justify-center">
                    {editModal.data.carimbo_funcionario_url ? (
                      <div className="relative group h-full flex items-center justify-center">
                        <img 
                          src={editModal.data.carimbo_funcionario_url} 
                          alt="Carimbo Resp" 
                          className={`max-h-24 object-contain mix-blend-multiply ${imageErrors.carimbo_funcionario_url ? 'hidden' : ''}`} 
                          onLoad={() => setImageErrors(prev => ({ ...prev, carimbo_funcionario_url: false }))}
                          onError={() => setImageErrors(prev => ({ ...prev, carimbo_funcionario_url: true }))}
                        />
                        {imageErrors.carimbo_funcionario_url && (
                          <div className="flex flex-col items-center text-gray-400">
                            <ImageIcon className="w-6 h-6 mb-1" />
                            <span className="text-xs">URL corrompida</span>
                          </div>
                        )}
                        <label className="absolute inset-0 bg-black/50 text-white flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 cursor-pointer transition-opacity rounded-md">
                          <ImageIcon className="w-4 h-4 mb-1" />
                          <span className="text-xs">Trocar</span>
                          <input type="file" accept="image/png, image/jpeg" className="hidden" onChange={e => handleImageUpload(e, 'carimbo_funcionario_url')} />
                        </label>
                      </div>
                    ) : (
                      <label className="cursor-pointer flex flex-col items-center">
                        <ImageIcon className="w-6 h-6 text-gray-400 mb-1" />
                        <span className="text-xs text-indigo-600 font-medium">Upload Carimbo Resp</span>
                        <input type="file" accept="image/png, image/jpeg" className="hidden" onChange={e => handleImageUpload(e, 'carimbo_funcionario_url')} />
                      </label>
                    )}
                  </div>
                </div>

                {/* Assinatura Responsável Upload */}
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-2">Assinatura Resp.</label>
                  <div className="border-2 border-dashed border-gray-300 rounded-lg p-2 text-center hover:bg-gray-50 transition-colors h-32 flex flex-col justify-center">
                    {editModal.data.assinatura_responsavel_url ? (
                      <div className="relative group h-full flex items-center justify-center">
                        <img 
                          src={editModal.data.assinatura_responsavel_url} 
                          alt="Assinatura Resp" 
                          className={`max-h-24 object-contain mix-blend-multiply ${imageErrors.assinatura_responsavel_url ? 'hidden' : ''}`} 
                          onLoad={() => setImageErrors(prev => ({ ...prev, assinatura_responsavel_url: false }))}
                          onError={() => setImageErrors(prev => ({ ...prev, assinatura_responsavel_url: true }))}
                        />
                        {imageErrors.assinatura_responsavel_url && (
                          <div className="flex flex-col items-center text-gray-400">
                            <ImageIcon className="w-6 h-6 mb-1" />
                            <span className="text-xs">URL corrompida</span>
                          </div>
                        )}
                        <label className="absolute inset-0 bg-black/50 text-white flex flex-col items-center justify-center opacity-0 group-hover:opacity-100 cursor-pointer transition-opacity rounded-md">
                          <ImageIcon className="w-4 h-4 mb-1" />
                          <span className="text-xs">Trocar</span>
                          <input type="file" accept="image/png, image/jpeg" className="hidden" onChange={e => handleImageUpload(e, 'assinatura_responsavel_url')} />
                        </label>
                      </div>
                    ) : (
                      <label className="cursor-pointer flex flex-col items-center">
                        <ImageIcon className="w-6 h-6 text-gray-400 mb-1" />
                        <span className="text-xs text-indigo-600 font-medium">Upload Assinatura</span>
                        <input type="file" accept="image/png, image/jpeg" className="hidden" onChange={e => handleImageUpload(e, 'assinatura_responsavel_url')} />
                      </label>
                    )}
                  </div>
                </div>

              </div>
      </div>
            </div>

            <div className="px-6 py-4 border-t border-gray-200 bg-gray-50 flex justify-end gap-3">
              <button onClick={() => setEditModal({ isOpen: false, data: null })} className="px-4 py-2 text-sm text-gray-700 bg-white border border-gray-300 rounded-md">Cancelar</button>
              <button onClick={saveEmpresa} disabled={isSubmitting} className="inline-flex items-center gap-2 px-6 py-2 text-sm text-white bg-indigo-600 rounded-md hover:bg-indigo-700">
                {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Salvar Empresa
              </button>
            </div>
          </div>
        </div>
      )}

      {dossieEmpresa && (
        <DossieCliente360
          empresa={dossieEmpresa}
          onClose={() => setDossieEmpresa(null)}
        />
      )}
    </div>
  );
}
