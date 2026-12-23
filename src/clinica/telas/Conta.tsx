import { useMemo, useState } from 'react';
import { BedDouble, Pill, Plus, ReceiptText } from 'lucide-react';
import { usePode } from '../../auth';
import { useStore } from '../../store';
import { Badge, Vazio, useToast } from '../../components/ui';
import { ir } from '../../router';
import { normalizar } from '../../data/diagnosticos';
import { quantidadeAdministrar } from '../../utils/calc';
import { useDados, useLista, useMapa } from '../dados';
import { BuscaProduto, Num, SITUACAO, useUsuario } from '../comum';
import { cadastroDaInternacao, diarias, moeda, novoId, r3, situacaoVenda, soma, totalItem, totalVenda } from '../regras';
import type { Paciente } from '../../types';
import type { Operacao, Produto, Venda } from '../tipos';
import { itemDe } from './Vendas';
import { usePlanos } from '../usoPlano';

/** Conta da internação: junta diárias, medicações aplicadas e outros itens numa comanda */
export default function Conta({ p }: { p: Paciente }) {
  const { gravar } = useDados();
  const { atualizarPaciente, agora } = useStore();
  const pode = usePode();
  const toast = useToast();
  const eu = useUsuario();
  const clientes = useLista('clientes');
  const pets = useLista('pets');
  const produtos = useLista('produtos');
  const mapa = useMapa('produtos');
  const todas = useLista('vendas');
  const { aplicar } = usePlanos();
  const contas = useMemo(() => todas.filter((v) => v.internacaoId === p.id && v.status !== 'cancelada'), [todas, p.id]);
  const aberta = contas.find((v) => v.status === 'aberta');
  const itens = contas.flatMap((v) => v.itens);
  const cobrado = (origem: string) => r3(itens.filter((i) => i.origem === origem).reduce((s, i) => s + i.qtd, 0));

  const lancar = (prod: Produto, qtd: number, origem?: string, extra: Operacao[] = []) => {
    if (!(qtd > 0)) return;
    const ops = [...extra];
    let { clienteId, petId } = p;
    if (!clienteId || !petId || !clientes.some((c) => c.id === clienteId)) {
      const r = cadastroDaInternacao(p, clientes, pets, new Date().toISOString());
      ops.push(...r.ops);
      ({ clienteId, petId } = r);
      atualizarPaciente(p.id, (x) => { x.clienteId = r.clienteId; x.petId = r.petId; });
    }
    const v: Venda = aberta ?? { id: novoId(), clienteId, clienteNome: p.tutor.nome, petId, internacaoId: p.id, data: new Date().toISOString(), status: 'aberta', itens: [], desconto: 0, pagamentos: [], atendente: eu, criadoEm: new Date().toISOString() };
    const igual = v.itens.find((i) => i.produtoId === prod.id && i.origem === origem && i.preco === prod.preco);
    ops.push({ colecao: 'vendas', dados: aplicar({ ...v, itens: igual ? v.itens.map((i) => (i === igual ? { ...i, qtd: r3(i.qtd + qtd) } : i)) : [...v.itens, itemDe(prod, { qtd, origem })] }) });
    gravar(ops);
    toast(`${prod.nome} lançado na conta`);
  };

  const dias = diarias(p.dataEntrada, p.alta?.data ?? agora.toISOString());
  const diariasFalta = dias - cobrado('diaria');
  const opcoesDiaria = produtos.filter((x) => x.ativo && x.tipo === 'servico' && (x.categoria === 'Internação' || /diaria|internac/.test(normalizar(x.nome)))).sort((a, b) => a.nome.localeCompare(b.nome));
  const [diariaId, setDiariaId] = useState('');
  const diaria = mapa.get(diariaId) ?? mapa.get(itens.find((i) => i.origem === 'diaria')?.produtoId ?? '') ?? opcoesDiaria[0];

  const meds = p.prescricoes.map((rx) => ({ rx, doses: p.aplicacoes.filter((a) => a.prescricaoId === rx.id && a.status === 'aplicado').length })).filter((x) => x.doses > 0);

  if (!pode.vender) return <Vazio titulo="Seu nível de acesso não mostra a conta" />;
  return (
    <div className="aba-conteudo">
      <section className="cartao"><div className="secao-cab"><h2 className="cartao-titulo">Conta até agora: {moeda(soma(contas.map(totalVenda)))}</h2>{aberta && <button className="btn btn-primario" onClick={() => ir(`/venda/${aberta.id}`)}><ReceiptText size={16} /> Conferir e receber</button>}</div>
        {!contas.length && <p className="muted sem-margem">Lance as diárias, as medicações e os outros itens abaixo. Eles ficam num ticket pendente até a alta.</p>}
        {contas.map((v) => <div key={v.id} className="aba-conteudo"><div className="linha-inline"><a href={`#/venda/${v.id}`}>{v.status === 'aberta' ? 'Ticket pendente' : 'Ticket'} nº {v.numero ?? '…'}</a><Badge tom={SITUACAO[situacaoVenda(v)].tom}>{SITUACAO[situacaoVenda(v)].r}</Badge></div><table className="tabela tabela-compacta"><tbody>{v.itens.map((i) => <tr key={i.id}><td>{i.nome}</td><td className="num">{i.qtd.toLocaleString('pt-BR')} {i.unidade}</td><td className="num">{moeda(totalItem(i))}</td></tr>)}</tbody></table></div>)}
      </section>
      <section className="cartao"><h2 className="cartao-titulo"><BedDouble size={17} /> Diárias</h2>
        {!opcoesDiaria.length ? <p className="muted sem-margem">Cadastre um serviço na categoria “Internação” em <a href="#/estoque">Estoque</a> para cobrar as diárias.</p> : <div className="linha-inline">
          <select aria-label="Diária" value={diaria?.id ?? ''} onChange={(e) => setDiariaId(e.target.value)}>{opcoesDiaria.map((x) => <option key={x.id} value={x.id}>{x.nome} ({moeda(x.preco)})</option>)}</select>
          <span className="muted">{dias} diária(s) até agora, {cobrado('diaria')} lançada(s)</span>
          <button className="btn btn-secundario" disabled={diariasFalta <= 0 || !diaria} onClick={() => lancar(diaria!, diariasFalta, 'diaria')}><Plus size={15} /> {diariasFalta > 0 ? `Lançar ${diariasFalta}` : 'Em dia'}</button></div>}
      </section>
      <section className="cartao"><h2 className="cartao-titulo"><Pill size={17} /> Medicações aplicadas</h2>
        {!meds.length && <p className="muted sem-margem">Nenhuma dose marcada como aplicada.</p>}
        {meds.map(({ rx, doses }) => <LinhaMed key={rx.id} p={p} rx={rx} doses={doses} cobrado={cobrado(`rx:${rx.id}`)} produtos={produtos} onLancar={(prod, qtd, aprender) => lancar(prod, qtd, `rx:${rx.id}`, aprender && pode.estoque ? [{ colecao: 'produtos', dados: { ...prod, medicamentos: [...(prod.medicamentos ?? []), normalizar(rx.nome)] } }] : [])} />)}
        <small className="muted">Produto em ML ou comprimido: cobra a quantidade aplicada. Outras unidades: cobra por aplicação.</small>
      </section>
      <section className="cartao"><h2 className="cartao-titulo">Outros itens</h2><BuscaProduto onEscolher={(x) => lancar(x, 1)} placeholder="Exame, procedimento, material…" /></section>
    </div>
  );
}

function LinhaMed({ p, rx, doses, cobrado, produtos, onLancar }: { p: Paciente; rx: Paciente['prescricoes'][number]; doses: number; cobrado: number; produtos: Produto[]; onLancar: (x: Produto, qtd: number, aprender: boolean) => void }) {
  const nome = normalizar(rx.nome);
  const conhecido = produtos.find((x) => x.ativo && x.medicamentos?.includes(nome)) ?? produtos.find((x) => x.ativo && normalizar(x.nome).startsWith(nome.split(' ')[0]));
  const [outro, setOutro] = useState<Produto | null>(null);
  const [trocar, setTrocar] = useState(false);
  const prod = outro ?? conhecido;
  const porDose = prod && /^(ML|CP|COMP|CAPS?|G)$/.test(prod.unidade) ? r3(quantidadeAdministrar(rx, p.peso)) : 1;
  const sugerido = Math.max(0, r3(doses * porDose - cobrado));
  const [qtd, setQtd] = useState<number>();
  return (
    <div className="item-simples item-med-conta">
      <span className="flex1"><b>{rx.nome}</b> <small className="muted">{doses} dose(s) aplicada(s){cobrado > 0 && `, ${cobrado.toLocaleString('pt-BR')} já lançada(s)`}</small>{prod && !trocar && <small className="bloco muted">Cobrar como {prod.nome} a {moeda(prod.preco)}/{prod.unidade} <button className="link" onClick={() => setTrocar(true)}>trocar</button></small>}</span>
      {!prod || trocar ? <BuscaProduto placeholder="Cobrar como qual item?" onEscolher={(x) => { setOutro(x); setTrocar(false); setQtd(undefined); }} />
        : sugerido > 0 ? <><Num className="input-curto" aria-label={`Quantidade de ${rx.nome}`} valor={qtd ?? sugerido} onChange={setQtd} /><button className="btn btn-sm btn-secundario" onClick={() => { onLancar(prod, qtd ?? sugerido, !prod.medicamentos?.includes(nome)); setQtd(undefined); }}><Plus size={14} /> Lançar</button></> : <Badge tom="ok">Em dia</Badge>}
    </div>
  );
}
