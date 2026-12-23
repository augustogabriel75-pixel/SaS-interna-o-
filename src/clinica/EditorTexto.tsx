import { useEffect, useRef, type ReactNode } from 'react';
import { AlignCenter, AlignLeft, AlignRight, Bold, Heading, Italic, List, ListOrdered, Redo2, Underline, Undo2 } from 'lucide-react';
import { limparHtml } from '../utils/htmlSeguro';

const BOTOES: ([string, string, ReactNode, string?] | null)[] = [
  ['undo', 'Desfazer', <Undo2 size={16} />], ['redo', 'Refazer', <Redo2 size={16} />], null,
  ['bold', 'Negrito', <Bold size={16} />], ['italic', 'Itálico', <Italic size={16} />], ['underline', 'Sublinhado', <Underline size={16} />], ['formatBlock', 'Título', <Heading size={16} />, 'H3'], null,
  ['justifyLeft', 'Alinhar à esquerda', <AlignLeft size={16} />], ['justifyCenter', 'Centralizar', <AlignCenter size={16} />], ['justifyRight', 'Alinhar à direita', <AlignRight size={16} />], null,
  ['insertUnorderedList', 'Lista', <List size={16} />], ['insertOrderedList', 'Lista numerada', <ListOrdered size={16} />],
];

/** Texto com formatação simples. `inicial` só é lido ao montar: troque a `key` para carregar outro conteúdo. */
export function EditorTexto({ id, rotulo, inicial, onChange }: { id: string; rotulo: string; inicial: string; onChange: (html: string, texto: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current!.innerHTML = limparHtml(inicial);
    document.execCommand('defaultParagraphSeparator', false, 'p');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const avisar = () => { const e = ref.current!; onChange(limparHtml(e.innerHTML), e.innerText.replace(/\n{3,}/g, '\n\n').trim()); };
  const rodar = (cmd: string, valor?: string) => {
    ref.current!.focus();
    if (cmd === 'formatBlock' && document.queryCommandValue('formatBlock').toUpperCase() === valor) valor = 'P';
    document.execCommand(cmd, false, valor);
    avisar();
  };
  return (
    <div className="editor">
      <div className="editor-barra" role="toolbar" aria-label="Formatação">
        {BOTOES.map((b, i) => (b ? <button key={i} type="button" title={b[1]} aria-label={b[1]} onMouseDown={(e) => e.preventDefault()} onClick={() => rodar(b[0], b[3])}>{b[2]}</button> : <span key={i} />))}
      </div>
      <div ref={ref} id={id} className="editor-area" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label={rotulo} onInput={avisar}
        onPaste={(e) => { const h = e.clipboardData.getData('text/html'); if (!h) return; e.preventDefault(); document.execCommand('insertHTML', false, limparHtml(h)); }} />
    </div>
  );
}
