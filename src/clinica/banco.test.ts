import { describe, expect, it, vi } from 'vitest';
import { Banco, type Guarda, type LinhaServidor, type Lote, type Linha, type Servidor } from './banco';
import type { Cliente, Operacao } from './tipos';

/** Servidor de mentira com as mesmas regras de versão do gravar_lote */
class Nuvem {
  linhas = new Map<string, LinhaServidor>();
  relogio = 0;
  recusar = false;
  servidor(estado: { online: boolean; perderResposta?: boolean }): Servidor {
    return {
      enviar: async (ops) => {
        if (!estado.online) return { tipo: 'rede' };
        if (this.recusar) return { tipo: 'recusado', motivo: 'sem permissão' };
        ops = JSON.parse(JSON.stringify(ops));
        const conf = ops.map((o) => [o, this.linhas.get(o.colecao + o.id)] as const).filter(([o, l]) => l && l.versao !== o.versao && JSON.stringify(l.dados) !== JSON.stringify(o.dados)).map(([, l]) => l!);
        if (conf.length) return { tipo: 'conflito', registros: JSON.parse(JSON.stringify(conf)) };
        const registros = ops.map((o) => {
          const l = { colecao: o.colecao, id: o.id, dados: o.dados, excluido: o.excluido, versao: (this.linhas.get(o.colecao + o.id)?.versao ?? 0) + 1, atualizado_em: String(++this.relogio).padStart(6, '0') };
          this.linhas.set(o.colecao + o.id, l);
          return l;
        });
        if (estado.perderResposta) { estado.perderResposta = false; return { tipo: 'rede' }; }
        return { tipo: 'ok', registros: JSON.parse(JSON.stringify(registros)) };
      },
      buscar: async (cursor, receber) => {
        if (!estado.online) return false;
        const l = [...this.linhas.values()].filter((x) => !cursor || x.atualizado_em! > cursor);
        if (l.length) receber(JSON.parse(JSON.stringify(l)), String(this.relogio).padStart(6, '0'));
        return true;
      },
    };
  }
}
function memoria(): Guarda {
  const linhas = new Map<string, Linha>(), lotes = new Map<string, Lote>();
  let cursor: string | undefined;
  const c = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
  return {
    ler: async () => c({ linhas: [...linhas.values()], lotes: [...lotes.values()], cursor }),
    salvar: async (ls, rm, lt, ft, cur) => { c(ls).forEach((l) => linhas.set(`${l.colecao}:${l.id}`, l)); rm.forEach((k) => linhas.delete(k)); c(lt).forEach((l) => lotes.set(l.id, l)); ft.forEach((k) => lotes.delete(k)); cursor = cur; },
  };
}
const cli = (x: Partial<Cliente>): Operacao => ({ colecao: 'clientes', dados: { id: 'c', nome: 'Ana', telefone: '1', criadoEm: 'x', ...x } });
const espera = () => new Promise((r) => setTimeout(r, 5));
async function aparelho(n: Nuvem, estado = { online: true, perderResposta: false }, guarda = memoria()) {
  const erro = vi.fn();
  const b = new Banco(guarda, n.servidor(estado), { erro });
  await b.abrir();
  await b.sincronizar();
  return { b, estado, erro, guarda };
}

describe('banco offline', () => {
  it('grava sem internet, sobrevive a fechar o aplicativo e envia depois', async () => {
    const n = new Nuvem(), a = await aparelho(n, { online: false, perderResposta: false });
    a.b.gravar([cli({})]);
    await espera();
    expect(n.linhas.size).toBe(0);
    const de_novo = await aparelho(n, { online: true, perderResposta: false }, a.guarda);
    expect(de_novo.b.mapa('clientes').get('c')!.nome).toBe('Ana');
    expect(de_novo.b.pendentes).toBe(0);
    expect(n.linhas.size).toBe(1);
  });
  it('junta campos diferentes alterados por duas pessoas, com várias alterações na fila', async () => {
    const n = new Nuvem(), a = await aparelho(n);
    a.b.gravar([cli({})]);
    await espera();
    const b = await aparelho(n);
    a.estado.online = false;
    a.b.gravar([cli({ telefone: '2' })]);
    a.b.gravar([cli({ telefone: '2', email: 'a@a' })]);
    b.b.gravar([cli({ nome: 'Ana Maria' })]);
    await espera();
    a.estado.online = true;
    await a.b.sincronizar();
    await b.b.sincronizar();
    const final = { id: 'c', nome: 'Ana Maria', telefone: '2', email: 'a@a', criadoEm: 'x' };
    expect(a.b.mapa('clientes').get('c')).toEqual(final);
    expect(b.b.mapa('clientes').get('c')).toEqual(final);
    expect(n.linhas.get('clientesc')!.dados).toEqual(final);
  });
  it('resposta perdida não duplica nem trava a fila', async () => {
    const n = new Nuvem(), a = await aparelho(n);
    a.estado.perderResposta = true;
    a.b.gravar([cli({})]);
    await espera();
    expect(a.b.pendentes).toBe(1);
    await a.b.sincronizar();
    expect(a.b.pendentes).toBe(0);
    expect(a.b.lista('clientes')).toHaveLength(1);
  });
  it('gravação recusada volta ao que está no servidor e avisa', async () => {
    const n = new Nuvem(), a = await aparelho(n);
    a.b.gravar([cli({})]);
    await espera();
    n.recusar = true;
    a.b.gravar([cli({ nome: 'X' }), cli({ id: 'novo' })]);
    await espera();
    expect(a.b.lista('clientes').map((c) => c.nome)).toEqual(['Ana']);
    expect(a.erro).toHaveBeenCalledWith('sem permissão');
    expect(a.b.pendentes).toBe(0);
  });
  it('mensalidade lançada em dois aparelhos não desfaz o pagamento do primeiro', async () => {
    const mens = (recebido: boolean) => ({ colecao: 'vendas', dados: { id: 'mens-a-2026-01', status: 'finalizada', itens: [], criadoEm: String(Math.random()), pagamentos: [{ id: 'p', valor: 50, recebido }] } }) as unknown as Operacao;
    const n = new Nuvem(), a = await aparelho(n), b = await aparelho(n);
    b.estado.online = false;
    b.b.gravar([mens(false)]);
    a.b.gravar([mens(false)]);
    await espera();
    a.b.gravar([mens(true)]);
    await espera();
    b.estado.online = true;
    await b.b.sincronizar();
    await a.b.sincronizar();
    for (const x of [a, b]) expect(x.b.mapa('vendas').get('mens-a-2026-01')!.pagamentos[0].recebido).toBe(true);
    expect(b.b.pendentes).toBe(0);
  });
  it('exclusão chega nos outros aparelhos', async () => {
    const n = new Nuvem(), a = await aparelho(n);
    a.b.gravar([cli({})]);
    await espera();
    const b = await aparelho(n);
    b.b.gravar([{ ...cli({}), excluir: true } as Operacao]);
    await espera();
    await a.b.sincronizar();
    expect(a.b.lista('clientes')).toEqual([]);
  });
});
