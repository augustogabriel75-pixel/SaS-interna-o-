import { describe, expect, it } from 'vitest';
import { adivinharRetorno, CAMPOS, decodificar, lerData, lerEspecie, lerTabela, montarImportacao, sugerirMapa, type Contexto, type TipoImportacao } from './importar';
import { cadastroDaInternacao, diarias } from './regras';
import type { Cliente, Pet, Preventivo, Produto } from './tipos';
import type { Paciente } from '../types';

const ctx = (x: Partial<Contexto> = {}): Contexto => ({ clientes: [], pets: [], produtos: [], preventivos: [], comMovimento: new Set(), agora: '2026-06-10T12:00:00.000Z', por: 'Ana', ligarRetornos: true, ...x });
const importar = (tipo: TipoImportacao, texto: string, c = ctx()) => { const [cab, ...ls] = lerTabela(texto); return montarImportacao(tipo, ls, sugerirMapa(tipo, cab), c); };
const de = <T>(r: ReturnType<typeof importar>, col: string) => r.ops.filter((o) => o.colecao === col).map((o) => o.dados as unknown as T);

describe('leitura', () => {
  it('detecta o separador e respeita aspas e quebras de linha', () => {
    expect(lerTabela('Nome;Obs\r\n"Silva; Ana";"linha 1\nlinha ""2"""\r\n\r\n')).toEqual([['Nome', 'Obs'], ['Silva; Ana', 'linha 1\nlinha "2"']]);
    expect(lerTabela('a\tb\n1,5\t2')).toEqual([['a', 'b'], ['1,5', '2']]);
  });
  it('lê arquivo antigo em Windows-1252', () => { expect(decodificar(new Uint8Array([0x4a, 0x6f, 0xe3, 0x6f]).buffer)).toBe('João'); });
  it('datas', () => {
    expect([lerData('05/03/2024'), lerData('5/3/24 10:00'), lerData('2024-03-05T00:00'), lerData('45356'), lerData('31/02/2024'), lerData('00/00/0000'), lerData('')]).toEqual(['2024-03-05', '2024-03-05', '2024-03-05', '2024-03-05', undefined, undefined, undefined]);
  });
  it('espécie pela palavra ou pela raça', () => { expect([lerEspecie('Canina'), lerEspecie('GATO'), lerEspecie('', 'Siamês'), lerEspecie('Coelho'), lerEspecie('')]).toEqual(['canina', 'felina', 'felina', 'roedor', 'outra']); });
  it('reconhece itens recorrentes', () => {
    expect(adivinharRetorno('Vacina V10 Vanguard')).toMatchObject({ tipo: 'vacina', dias: 365, grupo: 'Múltipla canina (V8/V10)' });
    expect(adivinharRetorno('BRAVECTO 20-40KG')).toMatchObject({ tipo: 'antiparasitario', dias: 84 });
    expect(adivinharRetorno('NexGard 4kg')!.grupo).toBe(adivinharRetorno('Simparic 10mg')!.grupo);
    expect(adivinharRetorno('Ração Golden 15kg')).toBeUndefined();
    expect(adivinharRetorno('Dipirona')).toBeUndefined();
  });
  it('todo campo tem sinônimo que leva a ele', () => {
    for (const t of Object.keys(CAMPOS) as TipoImportacao[]) for (const c of CAMPOS[t]) expect(sugerirMapa(t, [c.sin[0]])[c.k], `${t}.${c.k}`).toBe(0);
  });
});

describe('importação', () => {
  it('clientes: maiúsculas, animal na mesma linha e repetidos', () => {
    const r = importar('clientes', 'Código;Nome;Celular;CPF;Última visita;Animal;Espécie\n1;MARIA DA SILVA;(63) 99999-1111;529.982.247-25;10/01/2025;REX;Canina\n1;MARIA DA SILVA;(63) 99999-1111;529.982.247-25;10/01/2025;MIMI;Felina\n2;;;;;;');
    expect(de<Cliente>(r, 'clientes')).toMatchObject([{ nome: 'Maria da Silva', codigoAntigo: '1', ultimaVisitaAntiga: '2025-01-10' }]);
    expect(de<Pet>(r, 'pets').map((p) => [p.nome, p.especie])).toEqual([['Rex', 'canina'], ['Mimi', 'felina']]);
    expect(r.problemas).toEqual([{ linha: 4, motivo: 'Sem nome' }]);
  });
  it('repetir a importação não duplica nem sobrescreve', () => {
    const t = 'Nome;Celular;Bairro\nJoão Souza;63988887777;Centro';
    const c = { ...de<Cliente>(importar('clientes', t), 'clientes')[0], bairro: 'Jardim Brasília', telefone: '(63) 98888-7777' };
    const r = importar('clientes', t, ctx({ clientes: [c] }));
    expect(r.ops).toEqual([]);
    expect(r.repetidos).toBe(1);
    expect(de<Cliente>(importar('clientes', 'Nome;Celular;E-mail\nJoão Souza;63988887777;J@X.COM', ctx({ clientes: [c] })), 'clientes')).toMatchObject([{ id: c.id, bairro: 'Jardim Brasília', email: 'j@x.com' }]);
  });
  it('homônimos com telefones diferentes são pessoas diferentes', () => {
    const r = importar('clientes', 'Nome;Celular\nAna Lima;63911110000\nAna Lima;63922220000');
    expect(de(r, 'clientes')).toHaveLength(2);
    const cs = de<Cliente>(r, 'clientes');
    expect(importar('pets', 'Animal;Proprietário\nBob;Ana Lima', ctx({ clientes: cs })).problemas[0].motivo).toContain('mais de um cliente');
    expect(de<Pet>(importar('pets', 'Animal;Proprietário;Telefone\nBob;Ana Lima;(63) 92222-0000', ctx({ clientes: cs })), 'pets')[0].clienteId).toBe(cs[1].id);
  });
  it('animais: cria o tutor que falta uma vez só', () => {
    const r = importar('pets', 'Nome\tProprietário\tEspécie\tSexo\tNascimento\tPeso\nThor\tCarlos\tCão\tMacho\t01/02/2020\t12,5\nLua\tCarlos\tGato\tFêmea\t\t');
    expect(de(r, 'clientes')).toHaveLength(1);
    expect(de<Pet>(r, 'pets')).toMatchObject([{ nome: 'Thor', nascimento: '2020-02-01', pesos: [{ kg: 12.5 }] }, { nome: 'Lua', especie: 'felina', sexo: 'femea', pesos: [] }]);
  });
  it('produtos: preço, saldo, NCM e aviso de retorno', () => {
    const r = importar('produtos', 'Descrição;Preço de venda;Preço de custo;Estoque;NCM;Categoria\nVacina Antirrábica;R$ 1.080,50;30,00;12;3002.42.90;Vacinas\nConsulta;150,00;;;;Consultas\nVacina Antirrábica;80;30;5;;');
    expect(de<Produto>(r, 'produtos')).toMatchObject([{ preco: 1080.5, custo: 30, recorrenciaDias: 365, fiscal: { ncm: '30024290' }, tipo: 'produto' }, { nome: 'Consulta', tipo: 'servico', controlaEstoque: false }]);
    expect(r.ops.filter((o) => o.colecao === 'movimentos')).toHaveLength(1);
    expect(r.repetidos).toBe(1);
  });
  it('vacinas: usa a próxima da planilha ou calcula, e aponta o que não achou', () => {
    const cs = importar('clientes', 'Nome;Celular;Animal\nMaria;63999991111;Rex');
    const c = ctx({ clientes: de(cs, 'clientes'), pets: de(cs, 'pets') });
    const r = importar('vacinas', 'Animal;Tutor;Vacina;Data;Próxima\nREX;Maria;V10;01/06/2026;22/06/2026\nRex;Maria;Antirrábica;01/06/2026;\nTotó;Maria;V10;01/06/2026;\nRex;Maria;V10;ontem;', c);
    expect(de<Preventivo>(r, 'preventivos').map((p) => p.proximaEm)).toEqual(['2026-06-22', '2027-06-01']);
    expect(r.problemas.map((p) => p.linha)).toEqual([4, 5]);
    expect(importar('vacinas', 'Animal;Tutor;Vacina;Data\nRex;Maria;V10;01/06/2026', { ...c, preventivos: de(r, 'preventivos') }).repetidos).toBe(1);
  });
});

describe('internação ligada ao cadastro', () => {
  const p = { nome: 'Thor', especie: 'canina', raca: 'SRD', sexo: 'macho', castrado: false, peso: 10, dataEntrada: '2026-06-01T10:00:00Z', status: 'internado', tutor: { nome: 'Mariana Alves', telefone: '(63) 98888-1111' } } as unknown as Paciente;
  it('cria uma vez e depois reaproveita', () => {
    const r = cadastroDaInternacao(p, [], [], '2026-06-01T10:00:00Z');
    expect(r.ops.map((o) => o.colecao)).toEqual(['clientes', 'pets']);
    const cs = [r.ops[0].dados as Cliente], ps = [r.ops[1].dados as Pet];
    expect(cadastroDaInternacao({ ...p, tutor: { nome: 'mariana', telefone: '63988881111' } } as Paciente, cs, ps, '')).toEqual({ ops: [], clienteId: cs[0].id, petId: ps[0].id });
    expect(cadastroDaInternacao({ ...p, nome: 'Mel' } as Paciente, cs, ps, '').ops.map((o) => o.colecao)).toEqual(['pets']);
  });
  it('diárias', () => {
    const h = (n: number) => new Date(Date.UTC(2026, 0, 1) + n * 3600_000).toISOString();
    expect([1, 24, 25, 26, 49.5].map((n) => diarias(h(0), h(n)))).toEqual([1, 1, 1, 2, 3]);
  });
});
