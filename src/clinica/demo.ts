/** Dados fictícios da demonstração, coerentes com os pacientes internados de exemplo */
import { finalizarVenda, dia, registrarCompra, somaDias, parcelar, totalVenda } from './regras';
import { adivinharRetorno } from './importar';
import { mesDe, ritmoDoMes, somaMes } from './metas';
import { gerarMensalidades, salvarPlano } from './planos';
import { itemDe } from './telas/Vendas';
import { EXEMPLO } from '../store';
import type { Banco } from './banco';
import type { Agendamento, Assinatura, Cliente, EspeciePet, FormaPagamento, Movimento, Pet, Produto, TipoAgenda, Venda } from './tipos';

const VET = EXEMPLO;

export function carregarDemo(banco: Banco) {
  const hoje = dia();
  const iso = (d: string, h = 10, m = 0) => new Date(`${d}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`).toISOString();
  const ha = (n: number) => somaDias(hoje, -n);

  const cli = (id: string, nome: string, telefone: string, extra: Partial<Cliente> = {}): Cliente => ({ id: `demo-c-${id}`, nome, telefone, cidade: 'Porto Nacional', uf: 'TO', criadoEm: iso(ha(500)), ...extra });
  const clientes = [
    cli('mariana', 'Mariana Alves', '(11) 98888-1111', { email: 'mariana@email.com' }), cli('rafael', 'Rafael Costa', '(11) 97777-2222'), cli('joao', 'João Pereira', '(11) 96666-3333'), cli('claudia', 'Cláudia Ramos', '(11) 95555-4444'),
    cli('beatriz', 'Beatriz Nunes', '(63) 99999-0001'), cli('marcos', 'Marcos Teixeira', '(63) 99999-0002', { ultimaVisitaAntiga: ha(410) }), cli('helena', 'Helena Prado', '(63) 99999-0003', { ultimaVisitaAntiga: ha(230) }), cli('paulo', 'Paulo Sérgio Lima', '(63) 99999-0004'), cli('livia', 'Lívia Martins', '(63) 99999-0005', { ultimaVisitaAntiga: ha(120) }),
  ];
  const pet = (id: string, dono: string, nome: string, especie: EspeciePet, raca: string, sexo: Pet['sexo'], nascimento: string, kg: number, castrado = true): Pet => ({ id: `demo-p-${id}`, clienteId: `demo-c-${dono}`, nome, especie, raca, sexo, castrado, nascimento, pesos: [{ id: `demo-kg-${id}`, data: iso(ha(60)), kg }], criadoEm: iso(ha(500)) });
  const pets = [
    pet('thor', 'mariana', 'Thor', 'canina', 'Golden Retriever', 'macho', ha(2200), 32.4), pet('luna', 'rafael', 'Luna', 'felina', 'SRD', 'femea', ha(1480), 4.2), pet('mel', 'joao', 'Mel', 'canina', 'SRD', 'femea', ha(125), 5.8, false), pet('pipoca', 'claudia', 'Pipoca', 'canina', 'Shih-tzu', 'femea', ha(3300), 6.1),
    pet('bob', 'beatriz', 'Bob', 'canina', 'Labrador', 'macho', ha(1095), 28), pet('nina', 'beatriz', 'Nina', 'felina', 'Siamês', 'femea', ha(730), 3.9), pet('rex', 'marcos', 'Rex', 'canina', 'Pastor Alemão', 'macho', ha(2600), 34), pet('amora', 'helena', 'Amora', 'canina', 'Poodle', 'femea', ha(1500), 5.2), pet('fred', 'paulo', 'Fred', 'canina', 'Bulldog Francês', 'macho', ha(900), 12.5), pet('kiwi', 'livia', 'Kiwi', 'ave', 'Calopsita', 'macho', ha(600), 0.1, false),
  ];
  // carteirinha: o número que o cliente e o animal tinham no sistema antigo
  clientes.forEach((c, i) => { c.codigoAntigo = String(1001 + i); });
  pets.forEach((p, i) => { p.codigoAntigo = String(2001 + i); });
  const prod = (id: string, nome: string, categoria: string, custo: number, preco: number, minimo = 0, extra: Partial<Produto> = {}): Produto => {
    const r = adivinharRetorno(nome, categoria);
    return { id: `demo-i-${id}`, tipo: 'produto', nome, categoria, unidade: 'UN', custo, preco, controlaEstoque: true, estoqueMinimo: minimo, recorrenciaDias: r?.dias, tipoRetorno: r?.tipo, grupoRetorno: r?.grupo, fiscal: { ncm: categoria === 'Rações' ? '23091000' : '30049099' }, ativo: true, criadoEm: iso(ha(400)), ...extra };
  };
  const serv = (id: string, nome: string, categoria: string, preco: number, extra: Partial<Produto> = {}) => prod(id, nome, categoria, 0, preco, 0, { tipo: 'servico', controlaEstoque: false, fiscal: {}, ...extra });
  const produtos = [
    prod('v10', 'Vacina V10', 'Vacinas', 38, 110, 5, { fiscal: { ncm: '30024290' } }), prod('raiva', 'Vacina Antirrábica', 'Vacinas', 18, 70, 5, { fiscal: { ncm: '30024290' } }), prod('nexgard', 'NexGard 10 a 25 kg', 'Antiparasitários', 58, 95, 4), prod('bravecto', 'Bravecto 20 a 40 kg', 'Antiparasitários', 165, 255, 3), prod('drontal', 'Drontal Plus', 'Antiparasitários', 24, 42, 5),
    prod('racao', 'Ração Premium Adulto 15 kg', 'Rações', 135, 199, 3, { recorrenciaDias: 45, tipoRetorno: 'racao', grupoRetorno: 'Ração' }), prod('dipirona', 'Dipirona injetável', 'Medicamentos', 0.4, 2.5, 50, { unidade: 'ML' }), prod('shampoo', 'Shampoo dermatológico', 'Higiene', 32, 64, 2),
    serv('consulta', 'Consulta', 'Consultas', 150, { comissaoPct: 30 }), serv('diaria', 'Diária de internação', 'Internação', 180), serv('hemograma', 'Hemograma completo', 'Exames', 70), serv('banho', 'Banho e tosa', 'Banho e tosa', 80), serv('pacote', 'Pacote 4 banhos', 'Banho e tosa', 280, { sessoesPacote: 4 }), serv('taxi', 'Taxi Dog', 'Taxi Dog', 25),
  ];
  const mapa = new Map(produtos.map((p) => [p.id, p]));
  banco.gravar([...clientes.map((dados) => ({ colecao: 'clientes' as const, dados })), ...pets.map((dados) => ({ colecao: 'pets' as const, dados })), ...produtos.map((dados) => ({ colecao: 'produtos' as const, dados }))]);

  const forn = { id: 'demo-f-1', nome: 'Distribuidora Pet Norte', telefone: '(63) 3333-0000' };
  const it = (id: string, qtd: number, lote?: string, validade?: string) => ({ produtoId: `demo-i-${id}`, nome: mapa.get(`demo-i-${id}`)!.nome, qtd, custoUnit: mapa.get(`demo-i-${id}`)!.custo, lote, validade });
  const itens = [it('v10', 25, 'V1023', somaDias(hoje, 45)), it('raiva', 25, 'R552', somaDias(hoje, 200)), it('nexgard', 12, 'N88', somaDias(hoje, 400)), it('bravecto', 6, 'B17', somaDias(hoje, 500)), it('drontal', 7, 'D31', somaDias(hoje, 25)), it('racao', 9), it('dipirona', 200, 'DP9', somaDias(hoje, 300)), it('shampoo', 5)];
  const total = itens.reduce((s, i) => s + i.qtd * i.custoUnit, 0);
  banco.gravar([{ colecao: 'fornecedores', dados: forn }, ...registrarCompra({ id: 'demo-compra', fornecedorId: forn.id, fornecedorNome: forn.nome, numeroNota: '4821', data: ha(150), total, itens, por: 'Recepção' }, mapa, [{ vencimento: ha(120), valor: total / 2 }, { vencimento: somaDias(hoje, 3), valor: total / 2 }], iso(ha(150))).map((o) => (o.colecao === 'lancamentos' && o.dados.vencimento < hoje ? { ...o, dados: { ...o.dados, pagoEm: o.dados.vencimento } } : o))]);
  for (let m = 5; m >= 0; m--) {
    const venc = `${dia(new Date(new Date().getFullYear(), new Date().getMonth() - m, 5)).slice(0, 7)}-05`;
    banco.gravar([['Aluguel', 320, 'Aluguel'], ['Energia elétrica', 90 + m * 4, 'Energia']].map(([descricao, valor, categoria]) => ({ colecao: 'lancamentos' as const, dados: { id: `demo-l-${m}-${categoria}`, tipo: 'despesa' as const, descricao: descricao as string, categoria: categoria as string, valor: valor as number, vencimento: venc, pagoEm: venc < hoje ? venc : undefined } })));
  }

  const caixa = { id: 'demo-caixa', abertoEm: iso(hoje, 0, 5), abertoPor: 'Recepção', valorInicial: 150, movimentos: [] };
  banco.gravar([{ colecao: 'caixas', dados: caixa }]);
  let n = 0;
  const vender = (quando: string, dono: string | null, animal: string | null, lista: [string, number][], forma: FormaPagamento | null, prazo?: string) => {
    const c = clientes.find((x) => x.id === `demo-c-${dono}`);
    const agora = quando === hoje ? iso(hoje, 0, 10 + n) : iso(quando, 9 + (n % 8), 15);
    const v: Venda = { id: `demo-v-${++n}`, clienteId: c?.id, clienteNome: c?.nome ?? 'Consumidor', petId: animal ? `demo-p-${animal}` : undefined, data: agora, status: 'aberta', desconto: 0, pagamentos: [], atendente: 'Recepção', criadoEm: agora, itens: lista.map(([id, qtd], k) => itemDe(mapa.get(`demo-i-${id}`)!, { id: `demo-vi-${n}-${k}`, qtd, profissional: id === 'consulta' ? VET : undefined })) };
    // sem forma de pagamento: ticket esperando no caixa
    if (!forma) return banco.gravar([{ colecao: 'vendas', dados: v }]);
    const valor = totalVenda(v);
    v.pagamentos = prazo ? parcelar(valor, 1, prazo, forma) : [{ id: `demo-pg-${n}`, forma, valor, recebido: true, recebidoEm: agora, recebidoPor: 'Recepção', caixaId: quando === hoje ? caixa.id : undefined, parcelas: forma === 'credito' ? 1 : undefined }];
    banco.gravar(finalizarVenda(v, mapa, banco.lista('movimentos') as Movimento[], agora, 'Recepção'));
  };
  vender(ha(148), 'beatriz', 'bob', [['consulta', 1], ['v10', 1]], 'credito');
  vender(ha(130), 'paulo', 'fred', [['consulta', 1], ['drontal', 1]], 'pix');
  vender(ha(118), 'claudia', 'pipoca', [['banho', 1], ['shampoo', 1]], 'debito');
  vender(ha(100), 'mariana', 'thor', [['bravecto', 1], ['racao', 1]], 'credito');
  vender(ha(92), 'rafael', 'luna', [['consulta', 1], ['hemograma', 1]], 'pix');
  vender(ha(75), 'joao', 'mel', [['v10', 1], ['consulta', 1]], 'pix');
  vender(ha(64), 'beatriz', 'nina', [['consulta', 1], ['raiva', 1]], 'credito');
  vender(ha(47), 'paulo', 'fred', [['racao', 1], ['nexgard', 1]], 'debito');
  vender(ha(40), 'mariana', 'thor', [['pacote', 1]], 'pix');
  vender(ha(33), 'beatriz', 'bob', [['nexgard', 1], ['racao', 2]], 'crediario', ha(3));
  vender(ha(24), 'paulo', 'fred', [['nexgard', 1], ['raiva', 1]], 'credito');
  vender(ha(15), 'claudia', 'pipoca', [['consulta', 1], ['hemograma', 1]], 'credito');
  vender(ha(6), null, null, [['racao', 1]], 'dinheiro');
  vender(hoje, 'beatriz', 'bob', [['consulta', 1], ['drontal', 1]], 'pix');
  vender(hoje, null, null, [['shampoo', 1]], 'dinheiro');
  vender(hoje, 'claudia', 'pipoca', [['consulta', 1], ['hemograma', 1]], null);
  vender(hoje, 'rafael', 'luna', [['raiva', 1]], null);

  const ag = (id: string, h: number, m: number, dono: string, animal: string, tipo: TipoAgenda, status: Agendamento['status'], profissional?: string, dur = 30): Agendamento => ({ id: `demo-a-${id}`, clienteId: `demo-c-${dono}`, petId: `demo-p-${animal}`, tipo, inicio: iso(hoje, h, m), duracaoMin: dur, status, profissional, criadoEm: iso(ha(2)) });
  banco.gravar([
    ag('1', 8, 30, 'beatriz', 'bob', 'consulta', 'concluido', VET), ag('2', 10, 0, 'paulo', 'fred', 'vacina', 'confirmado', VET), ag('3', 14, 0, 'claudia', 'pipoca', 'retorno', 'agendado', VET), ag('4', 15, 0, 'mariana', 'thor', 'banho_tosa', 'agendado', undefined, 60),
  ].map((dados) => ({ colecao: 'agendamentos' as const, dados })));
  banco.gravar([
    { colecao: 'atendimentos', dados: { id: 'demo-at-1', clienteId: 'demo-c-beatriz', petId: 'demo-p-bob', data: iso(hoje, 8, 35), tipo: 'Consulta', veterinario: VET, queixa: 'Coceira nas orelhas há uma semana.', exameFisico: 'Conduto auditivo com cerúmen escuro. Sem outras alterações.', peso: 28.4, temperatura: 38.6, fc: 96, fr: 24, mucosas: 'normocoradas', hidratacao: 'normal', diagnosticos: ['Otite externa'], conduta: 'Limpeza e tratamento tópico por 10 dias. Reavaliar em 15 dias.', retornoEm: somaDias(hoje, 15) } },
    { colecao: 'preventivos', dados: { id: 'demo-pr-1', clienteId: 'demo-c-marcos', petId: 'demo-p-rex', tipo: 'vacina', grupo: 'Múltipla canina (V8/V10)', nome: 'Vacina V10', data: ha(410), proximaEm: ha(45), aplicadoPor: VET } },
    { colecao: 'preventivos', dados: { id: 'demo-pr-2', clienteId: 'demo-c-claudia', petId: 'demo-p-pipoca', tipo: 'vacina', grupo: 'Antirrábica', nome: 'Vacina Antirrábica', data: ha(358), proximaEm: somaDias(hoje, 7), aplicadoPor: VET } },
    { colecao: 'preventivos', dados: { id: 'demo-pr-3', clienteId: 'demo-c-rafael', petId: 'demo-p-luna', tipo: 'vermifugo', grupo: 'Vermífugo', nome: 'Milbemax gatos', data: ha(90), proximaEm: hoje } },
  ]);

  // plano de saúde com dois assinantes (um em dia, outro atrasado) e o Taxi Dog do banho de hoje
  const plano = { id: 'demo-plano', nome: 'Plano Essencial', valor: 59.9, toleranciaDias: 3, ativo: true, criadoEm: iso(ha(200)), coberturas: [
    { id: 'demo-cob-1', alvo: 'p:demo-i-consulta', descontoPct: 100, limite: 4, periodo: 'ano' as const }, { id: 'demo-cob-2', alvo: 'c:Vacinas', descontoPct: 50, periodo: 'ano' as const, carenciaDias: 30 }, { id: 'demo-cob-3', alvo: 'g:petshop', descontoPct: 10, periodo: 'mes' as const },
  ] };
  const adesao = (id: string, dono: string, animal: string, desde: number): Assinatura => ({ id: `demo-as-${id}`, planoId: plano.id, clienteId: `demo-c-${dono}`, petId: `demo-p-${animal}`, valor: plano.valor, inicio: ha(desde), primeiroVencimento: ha(desde), status: 'ativa', criadoEm: iso(ha(desde)) });
  const adesoes = [adesao('1', 'mariana', 'thor', 70), adesao('2', 'helena', 'amora', 39)];
  banco.gravar([...salvarPlano(plano, undefined, [], false, iso(ha(200))), ...adesoes.map((dados) => ({ colecao: 'assinaturas' as const, dados }))]);
  const mensalidades = gerarMensalidades(adesoes, { planos: banco.mapa('planos'), clientes: banco.mapa('clientes'), pets: banco.mapa('pets'), vendas: banco.mapa('vendas') }, new Date().toISOString());
  banco.gravar(mensalidades.map((o) => {
    if (o.colecao !== 'vendas') return o;
    const [p] = o.dados.pagamentos;
    if (p.vencimento! > hoje || (o.dados.assinaturaId === 'demo-as-2' && p.vencimento! > ha(20))) return o;
    return { ...o, dados: { ...o.dados, quitadaEm: iso(p.vencimento!), pagamentos: [{ ...p, forma: 'pix' as const, recebido: true, recebidoEm: iso(p.vencimento!), recebidoPor: 'Recepção', vencimento: undefined }] } };
  }));
  banco.gravar([
    { colecao: 'transportes', dados: { id: 'demo-t-1', clienteId: 'demo-c-mariana', petId: 'demo-p-thor', data: hoje, tipo: 'ida_volta', horaBusca: '14:20', horaEntrega: '16:00', endereco: 'Rua das Mangueiras, 120 - Centro - Porto Nacional', valor: 25, status: 'agendado', agendamentoId: 'demo-a-4', criadoEm: iso(ha(2)) } },
    { colecao: 'transportes', dados: { id: 'demo-t-2', clienteId: 'demo-c-paulo', petId: 'demo-p-fred', data: hoje, tipo: 'buscar', horaBusca: '09:20', endereco: 'Av. Beira Rio, 45 - Jardim Brasília - Porto Nacional', valor: 25, status: 'concluido', agendamentoId: 'demo-a-2', criadoEm: iso(ha(2)) } },
  ]);

  // comissão por pessoa, e o faturamento dos meses anteriores como se viesse do sistema antigo
  banco.gravar([
    { colecao: 'comissoes', dados: { id: 'demo-vet', nomes: [VET], faixas: [{ desde: ha(400), categorias: { Consultas: 30, Exames: 10, Vacinas: 5 } }], criadoEm: iso(ha(400)) } },
    { colecao: 'comissoes', dados: { id: 'demo-atendente', nomes: ['Atendente (exemplo)'], faixas: [{ desde: ha(400), categorias: { Rações: 2, Antiparasitários: 3 } }], criadoEm: iso(ha(400)) } },
  ]);
  const mes = mesDe(hoje);
  const passado = [21400, 20800, 22300, 21900, 23100, 22600, 23800, 24500, 23900, 25200, 24800, 26100];
  const metas = [0, 0, 0, 22200, 22600, 23300, 23500, 24000, 24900, 25100, 25900, 25800];
  const r = ritmoDoMes(mes, new Map(), hoje);
  banco.gravar([
    ...passado.map((valor, i) => ({ colecao: 'metas' as const, dados: { id: somaMes(mes, i - 12), foraDoSistema: valor, valor: metas[i] || undefined, automatica: true, criadoEm: iso(ha(1)) } })),
    { colecao: 'metas', dados: { id: mes, foraDoSistema: Math.round((25400 * r.diasPassados) / r.diasTotal), criadoEm: iso(ha(1)) } },
  ]);
}
