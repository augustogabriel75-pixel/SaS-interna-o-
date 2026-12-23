import { useEffect, useMemo, useRef } from 'react';
import { usePode } from '../auth';
import { NUVEM } from '../lib/supabase';
import { useStore } from '../store';
import { useDados, useLista, useMapa } from './dados';
import { aplicarPlano, gerarMensalidades, situacaoPlano, type ContextoPlano } from './planos';
import { dia } from './regras';
import type { Assinatura, Venda } from './tipos';

/** Plano de saúde dos animais, com o que é preciso para dar o desconto no ticket */
export function usePlanos() {
  const assinaturas = useLista('assinaturas');
  const planos = useMapa('planos');
  const produtos = useMapa('produtos');
  const vendas = useLista('vendas');
  const hoje = dia(useStore().agora);
  return useMemo(() => {
    const x: ContextoPlano = { assinaturas, planos, produtos, vendas, hoje };
    return { x, aplicar: (v: Venda) => (assinaturas.length ? aplicarPlano(v, x) : v), situacao: (petId?: string) => situacaoPlano(petId, x) };
  }, [assinaturas, planos, produtos, vendas, hoje]);
}

/** Operações que lançam as mensalidades que faltam de uma ou mais adesões */
export function useMensalidades() {
  const { banco } = useDados();
  return (lista?: Assinatura[]) => gerarMensalidades(lista ?? banco.lista('assinaturas'), { planos: banco.mapa('planos'), clientes: banco.mapa('clientes'), pets: banco.mapa('pets'), vendas: banco.mapa('vendas') }, new Date().toISOString());
}

/** Uma vez por dia em cada aparelho de quem cuida do caixa. Na nuvem, só depois de confirmar que os dados estão em dia. */
export function useGerarMensalidades() {
  const { banco, gravar, carregado } = useDados();
  const pode = usePode();
  const hoje = dia(useStore().agora);
  const criar = useMensalidades();
  const criarRef = useRef(criar);
  criarRef.current = criar;
  useEffect(() => {
    if (!carregado || !pode.vender) return;
    let vivo = true;
    const rodar = async () => {
      if (NUVEM && !(await banco.sincronizar())) return;
      if (!vivo) return;
      window.removeEventListener('online', rodar);
      const ops = criarRef.current();
      for (let i = 0; i < ops.length; i += 100) gravar(ops.slice(i, i + 100));
    };
    window.addEventListener('online', rodar);
    void rodar();
    return () => { vivo = false; window.removeEventListener('online', rodar); };
  }, [carregado, pode.vender, hoje, banco, gravar]);
}
