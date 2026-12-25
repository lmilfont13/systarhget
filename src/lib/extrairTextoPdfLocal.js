/**
 * Extrai texto estruturado por linhas visuais de um PDF diretamente no navegador
 * usando pdfjs-dist carregado sob demanda (lazy import).
 * Retorna { texto: '', totalPaginas: 0 } em caso de falha para permitir fallback via IA.
 */
export async function extrairTextoPdfLocal(file, { maxPaginas = 40 } = {}) {
  try {
    const [{ getDocument, GlobalWorkerOptions }, workerMod] = await Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]);

    GlobalWorkerOptions.workerSrc = workerMod.default || workerMod;

    const buffer = await file.arrayBuffer();
    const loadingTask = getDocument({ data: buffer, isEvalSupported: false });
    const pdf = await loadingTask.promise;
    const totalPaginas = Math.min(pdf.numPages || 0, maxPaginas);
    const paginasTexto = [];

    for (let p = 1; p <= totalPaginas; p += 1) {
      const page = await pdf.getPage(p);
      const content = await page.getTextContent();
      const itens = (content.items || [])
        .filter((it) => it && typeof it.str === 'string' && it.str.trim() !== '')
        .map((it) => ({
          str: it.str,
          x: Array.isArray(it.transform) ? Number(it.transform[4]) || 0 : 0,
          y: Array.isArray(it.transform) ? Number(it.transform[5]) || 0 : 0,
        }));

      // Agrupa em linhas visuais por coordenada Y (tolerância <= 3px)
      itens.sort((a, b) => {
        if (Math.abs(b.y - a.y) > 3) return b.y - a.y;
        return a.x - b.x;
      });

      const linhas = [];
      let linhaAtual = null;
      for (const it of itens) {
        if (!linhaAtual || Math.abs(linhaAtual.y - it.y) > 3) {
          linhaAtual = { y: it.y, partes: [it] };
          linhas.push(linhaAtual);
        } else {
          linhaAtual.partes.push(it);
        }
      }

      const linhasStr = linhas.map((l) => {
        l.partes.sort((a, b) => a.x - b.x);
        return l.partes.map((part) => part.str.trim()).join(' ').replace(/\s+/g, ' ').trim();
      }).filter(Boolean);

      if (linhasStr.length > 0) {
        paginasTexto.push(linhasStr.join('\n'));
      }
    }

    return {
      texto: paginasTexto.join('\n').trim(),
      totalPaginas: pdf.numPages || 0,
    };
  } catch (err) {
    console.warn('extrairTextoPdfLocal falhou (usará fallback IA):', err);
    return { texto: '', totalPaginas: 0 };
  }
}
