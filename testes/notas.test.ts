/** Fila de notas contra o banco real, com a Focus NFe simulada. Mesmas variáveis de nuvem.test.ts. */
import { createClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it } from 'vitest';
import { processarNotas, type Ambiente } from '../netlify/lib/processar';

const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: servico } = process.env;

describe.skipIf(!url || !servico)('fila de notas', () => {
  const banco = createClient(url ?? 'http://x', servico ?? 'x', { auth: { persistSession: false, autoRefreshToken: false } });
  let focus: Map<string, { status: string; corpo?: Record<string, unknown> }>;
  let chamadas: string[];
  let falha: 'nenhuma' | 'rede' | 'resposta-perdida' | 'rejeicao' | 'cancelamento-negado' | 'assincrona';
  const json = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s });
  const amb: Ambiente = {
    banco, token: () => 'tok',
    buscar: (async (u: string, o: RequestInit) => {
      const [, ref] = /[/=]((?:nfce|nfse)-[^/?]+)$/.exec(u)!;
      chamadas.push(`${o.method} ${ref}`);
      if (falha === 'rede') throw new TypeError('fetch failed');
      const n = focus.get(ref);
      const ok = { status: 'autorizado', numero: '10', serie: '1', chave_nfe: 'NFe1', caminho_danfe: '/x.html' };
      if (o.method === 'GET') return n ? json(n.status === 'autorizado' ? ok : n) : json({ codigo: 'nao_encontrado' }, 404);
      if (o.method === 'DELETE') {
        if (falha === 'cancelamento-negado') return json({ status: 'erro_cancelamento', mensagem_sefaz: 'Prazo de cancelamento superior ao previsto' });
        focus.set(ref, { status: 'cancelado' });
        return json({ status: 'cancelado' });
      }
      if (n?.status === 'autorizado') return json({ codigo: 'already_processed', mensagem: 'já autorizada' }, 422);
      if (falha === 'rejeicao') return json({ status: 'erro_autorizacao', mensagem_sefaz: 'Rejeição: NCM inexistente' }, 201);
      if (falha === 'assincrona') { focus.set(ref, { status: 'processando_autorizacao' }); return json({ status: 'processando_autorizacao' }, 202); }
      focus.set(ref, { status: 'autorizado', corpo: JSON.parse(o.body as string) });
      if (falha === 'resposta-perdida') throw new TypeError('fetch failed');
      return json(ok, 201);
    }) as unknown as typeof fetch,
  };
  let v: string;
  const nota = async (id = `nfce-${v}`) => (await banco.from('registros').select('dados').eq('id', id).maybeSingle()).data?.dados;
  /** libera a espera de 2 minutos entre tentativas */
  const liberar = () => banco.rpc('atualizar_nota', { p_id: `nfce-${v}`, p_campos: { reservadaEm: null } });
  const rodar = () => processarNotas(amb, 50);

  beforeEach(async () => {
    focus = new Map(); chamadas = []; falha = 'nenhuma';
    await banco.from('registros').delete().eq('colecao', 'notas');
    await banco.from('config').upsert({ id: 1, dados: { gestao: { fiscal: { ativo: true, autoProduto: true, autoServico: true, cnpj: '11222333000181' } } } });
    v = crypto.randomUUID();
    await banco.from('registros').upsert([
      { colecao: 'produtos', id: 'r', dados: { id: 'r', fiscal: { ncm: '23091000' } } },
      { colecao: 'produtos', id: 's1', dados: { id: 's1', fiscal: {} } },
      { colecao: 'produtos', id: 's2', dados: { id: 's2', fiscal: { codigoServico: '050801' } } },
    ]);
    await banco.from('registros').insert({ colecao: 'vendas', id: v, dados: {
      id: v, clienteNome: 'Ana', status: 'finalizada', desconto: 0, pagamentos: [{ id: '1', forma: 'pix', valor: 100, recebido: true }],
      itens: [['r', 'produto', 40], ['s1', 'servico', 35], ['s2', 'servico', 25]].map(([p, tipo, preco]) => ({ id: p, produtoId: p, tipo, nome: p, unidade: 'UN', qtd: 1, preco, desconto: 0, custo: 0 })),
    } });
  });

  it('emite produto e uma nota de serviço por código', async () => {
    await rodar();
    await rodar();
    expect(await nota()).toMatchObject({ status: 'autorizada', valor: 40, numero: '10', urlPdf: 'https://homologacao.focusnfe.com.br/x.html' });
    expect(await nota(`nfse-${v}`)).toMatchObject({ status: 'autorizada', valor: 35, codigoServico: '050101' });
    expect(await nota(`nfse-${v}-050801`)).toMatchObject({ status: 'autorizada', valor: 25 });
    chamadas = [];
    await rodar();
    expect(chamadas).toEqual([]);
  });
  it('sem rede fica na fila; resposta perdida não emite duas vezes', async () => {
    falha = 'rede';
    await rodar();
    expect(await nota()).toMatchObject({ status: 'pendente', erro: expect.stringContaining('nova tentativa') });
    falha = 'resposta-perdida';
    await liberar(); await rodar();
    falha = 'nenhuma';
    await liberar(); await rodar();
    expect(await nota()).toMatchObject({ status: 'autorizada' });
    expect(chamadas.filter((c) => c === `POST nfce-${v}`)).toHaveLength(2); // uma que nem chegou e uma que autorizou
  });
  it('rejeição para na tela com o motivo e não insiste sozinha', async () => {
    falha = 'rejeicao';
    await rodar();
    expect(await nota()).toMatchObject({ status: 'erro', erro: 'Rejeição: NCM inexistente' });
    await rodar(); // a segunda nota de serviço nasce na primeira rodada e só é tentada aqui
    chamadas = [];
    await rodar();
    expect(chamadas).toEqual([]);
  });
  it('autorização assíncrona é acompanhada até o fim', async () => {
    falha = 'assincrona';
    await rodar();
    expect(await nota()).toMatchObject({ status: 'processando' });
    focus.set(`nfce-${v}`, { status: 'autorizado' });
    await rodar();
    expect(await nota()).toMatchObject({ status: 'autorizada' });
  });
  it('venda cancelada cancela a nota; se a SEFAZ negar, avisa', async () => {
    const cancelar = async () => {
      const { data } = await banco.from('registros').select('dados').eq('id', v).single();
      await banco.from('registros').update({ dados: { ...data!.dados, status: 'cancelada' } }).eq('id', v);
    };
    await rodar();
    await cancelar();
    falha = 'cancelamento-negado';
    await rodar();
    expect(await nota()).toMatchObject({ status: 'autorizada', erroCancelamento: expect.stringContaining('Prazo'), cancelarPedido: false });
    await banco.rpc('atualizar_nota', { p_id: `nfce-${v}`, p_campos: { cancelarPedido: true, justificativa: 'Cancelamento pedido de novo' } });
    falha = 'nenhuma';
    await rodar();
    expect(await nota()).toMatchObject({ status: 'cancelada' });
  });
  it('venda cancelada antes da emissão nem chega à SEFAZ', async () => {
    const { data } = await banco.from('registros').select('dados').eq('id', v).single();
    await banco.from('registros').update({ dados: { ...data!.dados, status: 'cancelada' } }).eq('id', v);
    await rodar();
    expect(await nota()).toMatchObject({ status: 'cancelada' });
    expect(chamadas).toEqual([]);
  });
});
