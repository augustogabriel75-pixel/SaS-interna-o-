const TAGS = new Set(['P', 'DIV', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'H3', 'SPAN']);

/** Mantém só formatação simples. O texto vem do banco e de outras pessoas: nada de script, link ou evento passa. */
export function limparHtml(html: string): string {
  const origem = new DOMParser().parseFromString(html, 'text/html');
  const saida = document.implementation.createHTMLDocument('');
  const copiar = (de: Node, para: Node) => {
    for (const n of Array.from(de.childNodes)) {
      if (n.nodeType === Node.TEXT_NODE) para.appendChild(saida.createTextNode(n.textContent ?? ''));
      else if (n instanceof Element || n.nodeType === Node.ELEMENT_NODE) {
        const e = n as HTMLElement;
        if (['SCRIPT', 'STYLE', 'TEMPLATE', 'IFRAME', 'OBJECT', 'SVG', 'MATH', 'TITLE', 'NOSCRIPT'].includes(e.tagName.toUpperCase())) continue;
        if (!TAGS.has(e.tagName)) { copiar(e, para); continue; }
        const novo = saida.createElement(e.tagName);
        const alinha = e.style?.textAlign || e.getAttribute('align') || '';
        if (['center', 'right', 'justify'].includes(alinha)) novo.style.textAlign = alinha;
        copiar(e, novo);
        para.appendChild(novo);
      }
    }
  };
  copiar(origem.body, saida.body);
  return saida.body.innerHTML;
}
