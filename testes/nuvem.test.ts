/**
 * Testes contra um Supabase de verdade (local). Rodam só com as variáveis definidas:
 *   npx supabase start  →  aplicar supabase/schema.sql  →
 *   SUPABASE_URL=... SUPABASE_ANON_KEY=... SUPABASE_SERVICE_ROLE_KEY=... npx vitest run testes
 * Use um projeto vazio: os testes criam usuários e vendas.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, it } from 'vitest';

const { SUPABASE_URL: url, SUPABASE_ANON_KEY: anon, SUPABASE_SERVICE_ROLE_KEY: servico } = process.env;
const opcoes = { auth: { persistSession: false, autoRefreshToken: false } };
const AGORA = new Date().toISOString();
const id = () => crypto.randomUUID();

type Doc = { id: string; [k: string]: unknown };
const op = (colecao: string, dados: Doc, versao = 0, excluido = false) => ({ colecao, id: dados.id, dados, versao, excluido });
const pg = (valor: number, recebido: boolean) => ({ id: id(), forma: 'pix', valor, recebido });
const venda = (x: Partial<Doc> = {}): Doc => ({ id: id(), clienteNome: 'Ana', status: 'finalizada', desconto: 0, itens: [{ id: 'i', tipo: 'produto', qtd: 2, preco: 10, desconto: 0 }], pagamentos: [pg(20, true)], data: AGORA, ...x });

describe.skipIf(!url || !anon || !servico)('banco na nuvem', () => {
  let raiz: SupabaseClient;
  const u: Record<string, SupabaseClient> = {};
  const gravar = (c: SupabaseClient, ...ops: ReturnType<typeof op>[]) => c.rpc('gravar_lote', { operacoes: ops });
  const nota = async (v: Doc, tipo = 'nfce') => (await raiz.from('registros').select('dados').eq('colecao', 'notas').eq('id', `${tipo}-${v.id}`).maybeSingle()).data?.dados;

  beforeAll(async () => {
    raiz = createClient(url!, servico!, opcoes);
    for (const papel of ['admin', 'veterinario', 'auxiliar', 'recepcao', 'bloqueado']) {
      const email = `${papel}-${Date.now()}@teste.local`;
      const { data, error } = await raiz.auth.admin.createUser({ email, password: 'senha123', email_confirm: true, user_metadata: { nome: papel } });
      if (error) throw error;
      const r = await raiz.from('perfis').update({ papel: papel === 'bloqueado' ? 'admin' : papel, ativo: papel !== 'bloqueado' }).eq('id', data.user.id);
      if (r.error) throw r.error;
      u[papel] = createClient(url!, anon!, opcoes);
      await u[papel].auth.signInWithPassword({ email, password: 'senha123' });
    }
    await raiz.from('config').upsert({ id: 1, dados: { gestao: { fiscal: { ativo: true, autoProduto: true, autoServico: false } } } });
  });

  it('numera as vendas e emite a nota só quando tudo foi recebido', async () => {
    const v = venda({ pagamentos: [pg(5, true), pg(15, false)] });
    const r = await gravar(u.recepcao, op('vendas', v));
    expect(r.error).toBeNull();
    const salvo = r.data.registros[0];
    expect(salvo.dados.numero).toBeGreaterThan(0);
    expect(await nota(v)).toBeUndefined();
    salvo.dados.pagamentos[1].recebido = true;
    expect((await gravar(u.recepcao, op('vendas', salvo.dados, salvo.versao))).data.ok).toBe(true);
    expect(await nota(v)).toMatchObject({ status: 'pendente', vendaNumero: salvo.dados.numero });
  });
  it('não cria nota de produto para venda só de serviço nem para orçamento', async () => {
    const servico = venda({ itens: [{ id: 'i', tipo: 'servico', qtd: 1, preco: 20, desconto: 0 }] });
    const orc = venda({ status: 'orcamento' });
    await gravar(u.recepcao, op('vendas', servico), op('vendas', orc));
    expect([await nota(servico), await nota(orc)]).toEqual([undefined, undefined]);
    expect((await u.recepcao.rpc('pedir_nota', { p_venda: servico.id, p_tipo: 'nfse' })).error).toBeNull();
    expect(await nota(servico, 'nfse')).toMatchObject({ status: 'pendente' });
    expect((await u.recepcao.rpc('pedir_nota', { p_venda: orc.id, p_tipo: 'nfce' })).error?.message).toMatch(/Finalize/);
  });
  it('venda fechada: itens travados e cancelamento só pelo administrador, que cancela a nota junto', async () => {
    const v = venda();
    const s = (await gravar(u.recepcao, op('vendas', v))).data.registros[0];
    expect((await gravar(u.admin, op('vendas', { ...s.dados, itens: [] }, s.versao))).error?.message).toMatch(/itens alterados/);
    const cancelada = { ...s.dados, status: 'cancelada' };
    expect((await gravar(u.recepcao, op('vendas', cancelada, s.versao))).error?.message).toMatch(/não cancela/);
    expect((await gravar(u.admin, op('vendas', cancelada, s.versao))).data.ok).toBe(true);
    expect(await nota(v)).toMatchObject({ cancelarPedido: true });
  });
  it('lote é tudo ou nada', async () => {
    const c = { id: id(), nome: 'Zé' };
    const r = await gravar(u.recepcao, op('clientes', c), op('lancamentos', { id: id() }));
    expect(r.error?.message).toMatch(/financeiro/);
    expect((await raiz.from('registros').select('id').eq('id', c.id)).data).toEqual([]);
  });
  it('avisa o conflito e aceita repetição do mesmo lote', async () => {
    const c = { id: id(), nome: 'Zé' };
    await gravar(u.recepcao, op('clientes', c));
    expect((await gravar(u.recepcao, op('clientes', c))).data.ok).toBe(true);
    expect((await gravar(u.admin, op('clientes', { ...c, nome: 'José' }, 1))).data.ok).toBe(true);
    const r = await gravar(u.recepcao, op('clientes', { ...c, telefone: '1' }, 1));
    expect(r.data).toMatchObject({ ok: false, conflitos: [{ versao: 2, dados: { nome: 'José' } }] });
  });
  it('respeita os níveis de acesso', async () => {
    const erro = async (p: string, ...ops: ReturnType<typeof op>[]) => (await gravar(u[p], ...ops)).error?.message ?? null;
    const novo = (x = {}) => ({ id: id(), ...x });
    expect(await erro('bloqueado', op('clientes', novo()))).toMatch(/sem acesso/);
    expect(await erro('auxiliar', op('vendas', venda()))).toMatch(/não permite/);
    expect(await erro('auxiliar', op('movimentos', novo({ tipo: 'uso_interno' })))).toBeNull();
    expect(await erro('auxiliar', op('movimentos', novo({ tipo: 'entrada' })))).toMatch(/uso interno/);
    expect(await erro('recepcao', op('atendimentos', novo()))).toMatch(/veterinário/);
    expect(await erro('veterinario', op('atendimentos', novo()))).toBeNull();
    expect(await erro('recepcao', op('documentos', novo({ tipo: 'receita' })))).toMatch(/receita/);
    expect(await erro('recepcao', op('documentos', novo({ tipo: 'termo' })))).toBeNull();
    expect(await erro('admin', op('notas', novo()))).toMatch(/servidor/);
    expect(await erro('admin', op('planos', novo()))).toBeNull();
    expect(await erro('recepcao', op('planos', novo()))).toMatch(/planos/);
    const adesao = novo();
    expect(await erro('auxiliar', op('assinaturas', adesao))).toMatch(/não permite/);
    expect(await erro('recepcao', op('assinaturas', adesao))).toBeNull();
    expect(await erro('recepcao', op('assinaturas', adesao, 1, true))).toMatch(/exclui/);
    expect(await erro('auxiliar', op('transportes', novo()))).toBeNull();
    const c = novo();
    await gravar(u.recepcao, op('clientes', c));
    expect(await erro('recepcao', op('clientes', c, 1, true))).toMatch(/exclui/);
    const m = novo({ tipo: 'entrada', qtd: 1 });
    await gravar(u.admin, op('movimentos', m));
    expect(await erro('admin', op('movimentos', { ...m, qtd: 9 }, 1))).toMatch(/não pode ser alterada/);
  });
  it('sem a função, ninguém lê ou grava por fora', async () => {
    await gravar(u.admin, op('lancamentos', { id: id() }));
    expect((await u.recepcao.from('registros').select('id').eq('colecao', 'lancamentos')).data).toEqual([]);
    expect((await u.admin.from('registros').select('id').eq('colecao', 'lancamentos')).data!.length).toBeGreaterThan(0);
    expect((await u.bloqueado.from('registros').select('id').limit(1)).data).toEqual([]);
    expect((await u.admin.from('registros').insert({ colecao: 'clientes', id: 'x', dados: {} })).error).not.toBeNull();
    expect((await u.admin.rpc('reservar_notas')).error).not.toBeNull();
    expect((await u.admin.rpc('criar_nota', { v: venda(), p_tipo: 'nfce' })).error).not.toBeNull();
    const visitante = createClient(url!, anon!, opcoes);
    expect((await visitante.rpc('gravar_lote', { operacoes: [] })).error).not.toBeNull();
    expect((await visitante.from('registros').select('id').limit(1)).data ?? []).toEqual([]);
  });
  it('a mesma nota não é reservada duas vezes', async () => {
    const [a, b] = await Promise.all([raiz.rpc('reservar_notas', { limite: 100 }), raiz.rpc('reservar_notas', { limite: 100 })]);
    const ids = [...a.data, ...b.data].map((x: Doc) => x.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('permissões marcadas no perfil valem no servidor', async () => {
    const quem = async (c: SupabaseClient) => (await c.auth.getUser()).data.user!.id;
    const marcar = async (c: SupabaseClient, permissoes: Record<string, boolean> | null) => { const r = await raiz.from('perfis').update({ permissoes }).eq('id', await quem(c)); expect(r.error).toBeNull(); };
    const { recepcao, auxiliar } = u;
    const conta = { id: id(), tipo: 'despesa', valor: 10 };
    const meta = { id: `2001-${String(Date.now()).slice(-2)}`, valor: 100 };
    const comissao = { id: id(), nomes: ['X'], faixas: [] };
    expect((await gravar(u.admin, op('comissoes', comissao))).error).toBeNull();
    const ve = async (c: SupabaseClient, d: Doc) => (await c.from('registros').select('id').eq('id', d.id)).data!.length;
    expect(await ve(recepcao, comissao)).toBe(0);
    expect((await gravar(recepcao, op('metas', meta))).error?.message).toMatch(/financeiro/);
    await marcar(recepcao, { financeiro: true, estoque: false, cancelar: true });
    expect((await gravar(recepcao, op('lancamentos', conta), op('metas', meta))).error).toBeNull();
    expect(await ve(recepcao, comissao)).toBe(1);
    // ver a comissão não dá direito de mudar
    expect((await gravar(recepcao, op('comissoes', { ...comissao, nomes: ['Y'] }, 1))).error?.message).toMatch(/administrador define/);
    expect((await gravar(recepcao, op('produtos', { id: id(), nome: 'P' }))).error?.message).toMatch(/estoque/);
    const v = venda();
    const s = (await gravar(recepcao, op('vendas', v))).data.registros[0];
    expect((await gravar(recepcao, op('vendas', { ...s.dados, status: 'cancelada' }, s.versao))).data.ok).toBe(true);
    await marcar(recepcao, { vender: false });
    expect((await gravar(recepcao, op('vendas', venda()))).error?.message).toMatch(/tickets/);
    expect((await recepcao.rpc('pedir_nota', { p_venda: v.id, p_tipo: 'nfce' })).error?.message).toMatch(/notas/);
    await marcar(auxiliar, { atender: true, internar: true });
    expect((await gravar(auxiliar, op('atendimentos', { id: id() }))).error).toBeNull();
    const pac = { id: id(), nome: 'Rex', status: 'internado' };
    expect((await auxiliar.from('pacientes').insert({ id: pac.id, dados: pac })).error).toBeNull();
    await raiz.from('pacientes').delete().eq('id', pac.id);
    // ninguém muda as próprias permissões
    await recepcao.from('perfis').update({ permissoes: { financeiro: true }, papel: 'admin' }).eq('id', await quem(recepcao));
    expect((await raiz.from('perfis').select('papel, permissoes').eq('id', await quem(recepcao)).single()).data).toEqual({ papel: 'recepcao', permissoes: { vender: false } });
    await marcar(recepcao, null);
    await marcar(auxiliar, null);
  });
  it('cliente menor de idade não entra, nem pelo administrador', async () => {
    const ano = new Date().getFullYear();
    const c = { id: id(), nome: 'Zé', nascimento: `${ano - 17}-01-01` };
    expect((await gravar(u.admin, op('clientes', c))).error?.message).toMatch(/menor de idade/);
    const adulto = { ...c, nascimento: `${ano - 19}-01-01` };
    const s = (await gravar(u.recepcao, op('clientes', adulto))).data.registros[0];
    expect((await gravar(u.recepcao, op('clientes', c, s.versao))).error?.message).toMatch(/menor de idade/);
    expect((await gravar(u.recepcao, op('clientes', { id: id(), nome: 'Sem data', nascimento: '' }))).error).toBeNull();
  });
  it('recepção não altera internação', async () => {
    const p = { id: id(), nome: 'Rex', status: 'internado' };
    expect((await u.recepcao.from('pacientes').insert({ id: p.id, dados: p })).error).not.toBeNull();
    expect((await u.veterinario.from('pacientes').insert({ id: p.id, dados: p })).error).toBeNull();
    expect((await u.recepcao.from('pacientes').update({ dados: { ...p, nome: 'X' } }).eq('id', p.id)).error).not.toBeNull();
    await raiz.from('pacientes').delete().eq('id', p.id);
  });
  it('venda restaurada de backup mantém o número e não emite nota de novo', async () => {
    const v = venda({ numero: 900001, importada: true });
    expect((await gravar(u.admin, op('vendas', v))).data.ok).toBe(true);
    expect((await raiz.from('registros').select('dados').eq('id', v.id).single()).data!.dados.numero).toBe(900001);
    expect(await nota(v)).toBeUndefined();
    const nova = venda();
    await gravar(u.admin, op('vendas', nova));
    expect((await raiz.from('registros').select('dados').eq('id', nova.id).single()).data!.dados.numero).toBeGreaterThan(900001);
  });
});
