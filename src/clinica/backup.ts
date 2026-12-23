import { useRef } from 'react';
import { useStore } from '../store';
import { NUVEM } from '../lib/supabase';
import { useToast } from '../components/ui';
import { baixarArquivo } from './comum';
import { useDados } from './dados';
import { dia } from './regras';
import type { Operacao, Venda } from './tipos';

export type DocsClinica = { colecao: Operacao['colecao']; dados: { id: string } }[];

/** Backup completo: internações (com todo o histórico) e cadastros, vendas, estoque e financeiro */
export function useBackup() {
  const { db, carregarHistorico } = useStore();
  const { banco, gravar, sincronizar } = useDados();
  const toast = useToast();
  const atual = useRef(db);
  atual.current = db;

  const exportar = async () => {
    if (NUVEM) {
      try {
        await Promise.all([carregarHistorico(), sincronizar()]);
        await new Promise((r) => setTimeout(r, 200)); // espera a tela receber o histórico
      } catch {
        toast('Sem internet: o backup leva só o que está neste aparelho', 'info');
      }
    }
    baixarArquivo(`vetclin-backup-${dia()}.json`, JSON.stringify({ ...atual.current, clinica: banco.exportar() }), 'application/json');
  };

  /** Só devolve o que falta: nada do que já está no sistema é sobrescrito, e as vendas voltam sem gerar nota de novo */
  const restaurarClinica = (docs: DocsClinica) => {
    const ops = docs
      .filter((o) => !(NUVEM && o.colecao === 'notas') && !banco.mapa(o.colecao).has(o.dados.id))
      .map((o) => (o.colecao === 'vendas' ? { ...o, dados: { ...(o.dados as unknown as Venda), importada: true } } : o)) as Operacao[];
    for (let i = 0; i < ops.length; i += 200) gravar(ops.slice(i, i + 200));
    return ops.length;
  };
  return { exportar, restaurarClinica };
}
