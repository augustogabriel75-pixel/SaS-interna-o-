/** Importação das planilhas exportadas do sistema antigo (CSV ou colado do Excel) */
import { normalizar, RACAS_CAES, RACAS_GATOS } from '../data/diagnosticos';
import { numero, novoId, somaDias, menorDeIdade, fmtDia } from './regras';
import type { Cliente, EspeciePet, Operacao, Pet, Preventivo, Produto, TipoRetorno } from './tipos';

export type TipoImportacao = 'clientes' | 'pets' | 'produtos' | 'vacinas';

/** Exportações antigas costumam vir em Windows-1252; as novas, em UTF-8 */
export function decodificar(b: ArrayBuffer) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1252').decode(b); }
}

export function lerTabela(texto: string): string[][] {
  const t = texto.replace(/^\ufeff/, '');
  const primeira = t.slice(0, t.search(/\r?\n|$/));
  const sep = ['\t', ';', ',', '|'].map((s) => [s, primeira.split(s).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const linhas: string[][] = [];
  let linha: string[] = [];
  let cel = '';
  let aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c !== '"') cel += c;
      else if (t[i + 1] === '"') { cel += '"'; i++; } else aspas = false;
    } else if (c === '"' && !cel) aspas = true;
    else if (c === sep) { linha.push(cel.trim()); cel = ''; } else if (c === '\n') { linha.push(cel.trim()); linhas.push(linha); linha = []; cel = ''; } else if (c !== '\r') cel += c;
  }
  linha.push(cel.trim());
  linhas.push(linha);
  return linhas.filter((l) => l.some(Boolean));
}

interface CampoImp { k: string; r: string; sin: string[]; obrigatorio?: boolean }
const TUTOR: CampoImp[] = [
  { k: 'tutor', r: 'Nome do tutor', sin: ['tutor', 'proprietario', 'cliente', 'nome do cliente', 'nome do proprietario', 'responsavel', 'nome cliente', 'dono'] },
  { k: 'codigoCliente', r: 'Código do cliente', sin: ['codigo do cliente', 'cod cliente', 'codigo cliente', 'id cliente', 'codigo do proprietario', 'cod proprietario', 'carteirinha do cliente', 'n carteirinha do cliente', 'nº carteirinha do cliente', 'id do cliente'] },
  { k: 'telefone', r: 'Telefone do tutor', sin: ['celular', 'telefone', 'whatsapp', 'fone', 'tel', 'telefone 1', 'contato', 'telefones'] },
  { k: 'cpf', r: 'CPF do tutor', sin: ['cpf', 'cpf cnpj', 'cpf/cnpj', 'documento', 'cnpj'] },
];
const PET: CampoImp[] = [
  { k: 'pet', r: 'Nome do animal', sin: ['animal', 'pet', 'nome do animal', 'nome do pet', 'paciente', 'nome animal', 'nome pet'] },
  { k: 'especie', r: 'Espécie', sin: ['especie'] },
  { k: 'raca', r: 'Raça', sin: ['raca'] },
  { k: 'sexo', r: 'Sexo', sin: ['sexo', 'genero'] },
  { k: 'nascimentoPet', r: 'Nascimento do animal', sin: ['nascimento do animal', 'data de nascimento do animal', 'nascimento pet', 'dt nascimento animal'] },
  { k: 'castrado', r: 'Castrado', sin: ['castrado', 'esterilizado', 'castrada'] },
  { k: 'pelagem', r: 'Pelagem', sin: ['pelagem', 'cor', 'pelo'] },
  { k: 'microchip', r: 'Microchip', sin: ['microchip', 'chip', 'n microchip'] },
  { k: 'peso', r: 'Peso', sin: ['peso', 'peso kg', 'ultimo peso'] },
  { k: 'obito', r: 'Óbito (sim/não ou data)', sin: ['obito', 'falecido', 'morto', 'vivo morto'] },
];

export const CAMPOS: Record<TipoImportacao, CampoImp[]> = {
  clientes: [
    { k: 'nome', r: 'Nome', sin: ['nome', 'nome completo', ...TUTOR[0].sin], obrigatorio: true },
    { k: 'codigo', r: 'Código no sistema antigo', sin: ['codigo', 'cod', 'id', 'carteirinha', ...TUTOR[1].sin] },
    TUTOR[2],
    { k: 'telefone2', r: 'Outro celular', sin: ['celular 2', 'celular secundario', 'celular (secundario)', 'telefone 2', 'fone 2', 'outro telefone', 'telefone comercial'] },
    { k: 'telefoneFixo', r: 'Telefone fixo', sin: ['telefone fixo', 'telefone residencial', 'telefone', 'fone'] },
    { k: 'rg', r: 'RG', sin: ['rg', 'identidade', 'rg ie'] },
    { k: 'email', r: 'E-mail', sin: ['email', 'e-mail', 'e mail'] },
    TUTOR[3],
    { k: 'nascimento', r: 'Nascimento', sin: ['nascimento', 'data de nascimento', 'dt nascimento', 'data nascimento', 'aniversario'] },
    { k: 'cep', r: 'CEP', sin: ['cep'] },
    { k: 'logradouro', r: 'Endereço', sin: ['endereco', 'logradouro', 'rua'] },
    { k: 'numero', r: 'Número', sin: ['numero', 'n', 'nº', 'num'] },
    { k: 'complemento', r: 'Complemento', sin: ['complemento'] },
    { k: 'bairro', r: 'Bairro', sin: ['bairro'] },
    { k: 'cidade', r: 'Cidade', sin: ['cidade', 'municipio'] },
    { k: 'uf', r: 'Estado', sin: ['uf', 'estado'] },
    { k: 'ultimaVisita', r: 'Última visita', sin: ['ultima visita', 'ultimo atendimento', 'ultima compra', 'ultima consulta', 'data ultima visita', 'ultimo movimento'] },
    { k: 'obs', r: 'Observações', sin: ['observacao', 'observacoes', 'obs'] },
    PET[0], PET[1], PET[2], PET[3],
  ],
  pets: [{ ...PET[0], sin: [...PET[0].sin, 'nome'], obrigatorio: true }, ...TUTOR, ...PET.slice(1, 4), { ...PET[4], sin: [...PET[4].sin, 'nascimento', 'data de nascimento', 'data nascimento', 'dt nascimento'] }, ...PET.slice(5),
    { k: 'codigo', r: 'Código do animal', sin: ['codigo', 'cod', 'id', 'codigo do animal', 'cod animal', 'ficha', 'prontuario', 'carteirinha', 'carteirinha do animal', 'n carteirinha do animal', 'nº carteirinha do animal', 'id do animal', 'id animal'] }, { k: 'obs', r: 'Observações', sin: ['observacao', 'observacoes', 'obs'] }],
  produtos: [
    { k: 'nome', r: 'Nome', sin: ['nome', 'produto', 'descricao', 'servico', 'item', 'nome do produto'], obrigatorio: true },
    { k: 'tipo', r: 'Tipo (produto/serviço)', sin: ['tipo'] },
    { k: 'categoria', r: 'Categoria', sin: ['categoria', 'grupo', 'secao', 'departamento'] },
    { k: 'preco', r: 'Preço de venda', sin: ['preco', 'preco de venda', 'valor', 'preco venda', 'valor de venda', 'venda', 'valor venda'] },
    { k: 'custo', r: 'Custo', sin: ['custo', 'preco de custo', 'valor de custo', 'preco custo', 'compra', 'preco de compra'] },
    { k: 'saldo', r: 'Quantidade em estoque', sin: ['estoque', 'saldo', 'quantidade', 'qtd', 'estoque atual', 'qtde', 'quantidade em estoque', 'saldo atual'] },
    { k: 'minimo', r: 'Estoque mínimo', sin: ['estoque minimo', 'minimo', 'qtd minima', 'quantidade minima'] },
    { k: 'codigoBarras', r: 'Código de barras', sin: ['codigo de barras', 'ean', 'gtin', 'cod barras', 'barras', 'cod. barras'] },
    { k: 'codigo', r: 'Código interno', sin: ['codigo', 'cod', 'id', 'referencia', 'sku'] },
    { k: 'unidade', r: 'Unidade', sin: ['unidade', 'un', 'und', 'unid'] },
    { k: 'ncm', r: 'NCM', sin: ['ncm'] }, { k: 'cest', r: 'CEST', sin: ['cest'] }, { k: 'cfop', r: 'CFOP', sin: ['cfop'] }, { k: 'csosn', r: 'CSOSN', sin: ['csosn'] },
    { k: 'lote', r: 'Lote', sin: ['lote'] }, { k: 'validade', r: 'Validade', sin: ['validade', 'data de validade', 'vencimento'] },
  ],
  vacinas: [
    { ...PET[0], obrigatorio: true }, ...TUTOR,
    { k: 'nome', r: 'Vacina / produto', sin: ['vacina', 'produto', 'nome', 'protocolo', 'medicamento', 'nome da vacina', 'item', 'descricao'], obrigatorio: true },
    { k: 'data', r: 'Data da aplicação', sin: ['data', 'data da aplicacao', 'aplicacao', 'data aplicacao', 'aplicada em', 'data de aplicacao', 'aplicado em'], obrigatorio: true },
    { k: 'proxima', r: 'Próxima dose', sin: ['proxima', 'proxima dose', 'proxima aplicacao', 'reforco', 'revacinacao', 'data proxima', 'retorno', 'vencimento', 'proxima data', 'data prevista'] },
    { k: 'lote', r: 'Lote', sin: ['lote'] },
    { k: 'aplicador', r: 'Aplicado por', sin: ['veterinario', 'aplicado por', 'profissional', 'responsavel tecnico', 'aplicador'] },
  ],
};

export type Mapa = Record<string, number | undefined>;
export function sugerirMapa(tipo: TipoImportacao, cabecalho: string[]): Mapa {
  const cab = cabecalho.map((h) => normalizar(h).replace(/[._*:]+/g, ' ').replace(/\s+/g, ' ').trim());
  const usados = new Set<number>();
  const mapa: Mapa = {};
  for (const exato of [true, false]) {
    for (const c of CAMPOS[tipo]) {
      if (mapa[c.k] !== undefined) continue;
      for (const s of c.sin) {
        const i = cab.findIndex((h, n) => !usados.has(n) && (exato ? h === s : s.length > 4 && h.startsWith(s)));
        if (i >= 0) { mapa[c.k] = i; usados.add(i); break; }
      }
    }
  }
  return mapa;
}

/** 25/12/2024, 25-12-24, 2024-12-25 (com ou sem hora) ou número de série do Excel */
export function lerData(s?: string): string | undefined {
  const t = (s ?? '').trim();
  const iso = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const br = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/);
  let a: number, m: number, d: number;
  if (iso) [a, m, d] = [+iso[1], +iso[2], +iso[3]];
  else if (br) { [d, m, a] = [+br[1], +br[2], +br[3]]; if (a < 100) a += a > (new Date().getFullYear() % 100) + 10 ? 1900 : 2000; } else if (/^\d{5}(\.\d+)?$/.test(t)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(+t) * 86400_000).toISOString().slice(0, 10);
  else return undefined;
  const x = new Date(Date.UTC(a, m - 1, d));
  return a >= 1900 && x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : undefined;
}

export function lerEspecie(s: string | undefined, raca = ''): EspeciePet {
  const t = normalizar(s ?? '');
  const r = normalizar(raca);
  if (/^(cao|caes|canin|cachorr|cadela|dog)/.test(t)) return 'canina';
  if (/^(gat|felin|cat)/.test(t)) return 'felina';
  if (/^(ave|passar|calops|papagai|periquit|galinha|galo)/.test(t)) return 'ave';
  if (/(roedor|coelho|hamster|porquinho|lagomorfo|chinchila)/.test(t)) return 'roedor';
  if (/(reptil|jabuti|cobra|iguana|tartaruga|cagado)/.test(t)) return 'reptil';
  if (/(equin|caval|egua|muar|asinin)/.test(t)) return 'equina';
  if (/(bovin|vaca|boi|bezerr)/.test(t)) return 'bovina';
  if (!t && r && r !== 'srd') {
    if (RACAS_GATOS.some((x) => normalizar(x) === r)) return 'felina';
    if (RACAS_CAES.some((x) => normalizar(x) === r)) return 'canina';
  }
  return 'outra';
}

/** Reconhece itens recorrentes pelo nome. Os prazos são os usuais de bula e podem ser mudados no cadastro. */
export function adivinharRetorno(nome: string, categoria = ''): { tipo: TipoRetorno; grupo: string; dias: number } | undefined {
  const n = normalizar(nome);
  const anti = (dias: number) => ({ tipo: 'antiparasitario' as const, grupo: 'Carrapaticida / antipulgas', dias });
  if (/bravecto/.test(n)) return anti(84);
  if (/seresto/.test(n)) return anti(240);
  if (/simparic/.test(n)) return anti(35);
  if (/nexgard|credeli|frontline|frontmax|advocate|advantage|revolution|effipro|capstar|carrapat|antipulga|anti pulga/.test(n) || /carrapat|antipulga|ectoparasit/.test(normalizar(categoria))) return anti(30);
  if (/vermifug|drontal|milbemax|endogard|canex|vermivet|chemital|panacur/.test(n)) return { tipo: 'vermifugo', grupo: 'Vermífugo', dias: 90 };
  const vac = (grupo: string) => ({ tipo: 'vacina' as const, grupo, dias: 365 });
  if (/antirr|raiva/.test(n)) return vac('Antirrábica');
  if (/\bv ?(8|10|11|12)\b|polivalente|multipla canina|vanguard|dhppi|octupla|decupla/.test(n)) return vac('Múltipla canina (V8/V10)');
  if (/\bv ?(3|4|5)\b|triplice felina|quadrupla|quintupla|multipla felina|feline|felv/.test(n)) return vac('Múltipla felina (V3/V4/V5)');
  if (/gripe|tosse dos canis|bordetella|bronchi|kc\b/.test(n)) return vac('Gripe canina');
  if (/giardia/.test(n)) return vac('Giárdia');
  if (/leish/.test(n)) return vac('Leishmaniose');
  if (/vacina/.test(n) || /vacina/.test(normalizar(categoria))) return vac(nome.trim());
  return undefined;
}

export interface Contexto { clientes: Cliente[]; pets: Pet[]; produtos: Produto[]; preventivos: Preventivo[]; comMovimento: Set<string>; agora: string; por: string; ligarRetornos: boolean }
export interface Resultado { ops: Operacao[]; novos: Record<string, number>; atualizados: number; repetidos: number; problemas: { linha: number; motivo: string }[] }

const so = (s?: string) => (s ?? '').replace(/\D/g, '');
const fim8 = (s?: string) => (so(s).length >= 8 ? so(s).slice(-8) : '');
const sim = (s?: string) => /^(s|sim|true|1|x|castrad|esteriliz)/.test(normalizar(s ?? ''));
/** O sistema antigo costuma exportar NOMES EM MAIÚSCULAS */
const arrumarNome = (s: string) => { const t = s.replace(/\s+/g, ' ').trim(); return t === t.toUpperCase() && /[A-Z]{3}/.test(t) ? t.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()).replace(/\b(D[aeo]s?|E)\b/g, (x) => x.toLowerCase()) : t; };

export function montarImportacao(tipo: TipoImportacao, linhas: string[][], mapa: Mapa, ctx: Contexto): Resultado {
  const out: Resultado = { ops: [], novos: {}, atualizados: 0, repetidos: 0, problemas: [] };
  const docs = new Map<string, Operacao>();
  const por = <T,>(ls: T[], ks: (x: T) => (string | false | undefined)[]) => { const m = new Map<string, T[]>(); const add = (x: T) => ks(x).forEach((k) => k && m.set(k, [...(m.get(k) ?? []).filter((y) => y !== x), x])); ls.forEach(add); return { m, add }; };
  const chCli = (c: Cliente) => [c.codigoAntigo && `cod:${c.codigoAntigo}`, so(c.cpfCnpj).length >= 11 && `doc:${so(c.cpfCnpj)}`, fim8(c.telefone) && `tel:${fim8(c.telefone)}:${normalizar(c.nome).split(' ')[0]}`, `nome:${normalizar(c.nome)}`];
  const cli = por(ctx.clientes, chCli);
  const pet = por(ctx.pets, (p) => [p.codigoAntigo && `cod:${p.codigoAntigo}`, `${p.clienteId}:${normalizar(p.nome)}`]);
  const guardar = (o: Operacao, rotulo?: string) => { const k = `${o.colecao}:${o.dados.id}`; if (!docs.has(k) && rotulo) out.novos[rotulo] = (out.novos[rotulo] ?? 0) + 1; docs.set(k, o); };
  const atual = <T extends { id: string }>(col: string, x: T): T => (docs.get(`${col}:${x.id}`)?.dados as T | undefined) ?? x;

  const acharCliente = (nome: string, codigo: string, tel: string, doc: string): Cliente | 'ambiguo' | undefined => {
    const pega = (k: string) => cli.m.get(k)?.[0];
    const forte = (codigo && pega(`cod:${codigo}`)) || (so(doc).length >= 11 && pega(`doc:${so(doc)}`)) || (fim8(tel) && pega(`tel:${fim8(tel)}:${normalizar(nome).split(' ')[0]}`));
    if (forte) return atual('clientes', forte);
    const mesmos = (nome && cli.m.get(`nome:${normalizar(nome)}`)) || [];
    // mesmo nome com telefones diferentes são pessoas diferentes
    const possiveis = fim8(tel) ? mesmos.filter((c) => !fim8(c.telefone)) : mesmos;
    return possiveis.length > 1 ? 'ambiguo' : possiveis[0] && atual('clientes', possiveis[0]);
  };
  const clienteDe = (v: (k: string) => string, criar: boolean): Cliente | string => {
    const nome = arrumarNome(v('tutor'));
    const c = acharCliente(nome, v('codigoCliente'), v('telefone'), v('cpf'));
    if (c === 'ambiguo') return `Há mais de um cliente chamado ${nome}: inclua telefone ou CPF na planilha`;
    if (c) return c;
    if (!nome) return 'Sem o nome do tutor';
    if (!criar) return `Tutor não encontrado: ${nome}`;
    const n: Cliente = { id: novoId(), nome, telefone: v('telefone'), cpfCnpj: v('cpf') || undefined, codigoAntigo: v('codigoCliente') || undefined, criadoEm: ctx.agora };
    guardar({ colecao: 'clientes', dados: n }, 'cliente(s)');
    cli.add(n);
    return n;
  };
  const salvarPet = (v: (k: string) => string, clienteId: string, codigo: string): Pet | undefined => {
    const nome = arrumarNome(v('pet'));
    if (!nome) return undefined;
    const existente = (codigo && pet.m.get(`cod:${codigo}`)?.[0]) || pet.m.get(`${clienteId}:${normalizar(nome)}`)?.[0];
    if (existente) { out.repetidos++; return existente; }
    const obito = v('obito');
    const kg = numero(v('peso'));
    const p: Pet = {
      id: novoId(), clienteId, nome, especie: lerEspecie(v('especie'), v('raca')), raca: arrumarNome(v('raca')) || 'SRD', sexo: /^f/.test(normalizar(v('sexo'))) ? 'femea' : 'macho', castrado: sim(v('castrado')),
      nascimento: lerData(v('nascimentoPet')), pelagem: v('pelagem') || undefined, microchip: v('microchip') || undefined, obs: tipo === 'pets' ? v('obs') || undefined : undefined,
      pesos: kg > 0 ? [{ id: novoId(), data: ctx.agora, kg }] : [], codigoAntigo: codigo || undefined, obitoEm: lerData(obito) ?? (sim(obito) || /^(obito|falecid|mort)/.test(normalizar(obito)) ? ctx.agora.slice(0, 10) : undefined), criadoEm: ctx.agora,
    };
    guardar({ colecao: 'pets', dados: p }, 'pet(s)');
    pet.add(p);
    return p;
  };

  const produtosPorNome = new Map(ctx.produtos.map((p) => [normalizar(p.nome), p]));
  const produtosPorBarras = new Map(ctx.produtos.filter((p) => p.codigoBarras).map((p) => [p.codigoBarras!, p]));
  const prevVistos = new Set(ctx.preventivos.map((p) => `${p.petId}|${normalizar(p.nome)}|${p.data}`));

  linhas.forEach((l, n) => {
    const v = (k: string) => (mapa[k] === undefined ? '' : (l[mapa[k]!] ?? '').trim());
    const falhou = (motivo: string) => out.problemas.push({ linha: n + 2, motivo });

    if (tipo === 'clientes') {
      const nome = arrumarNome(v('nome'));
      if (!nome) return falhou('Sem nome');
      const achado = acharCliente(nome, v('codigo'), v('telefone'), v('cpf'));
      if (achado === 'ambiguo') return falhou(`Já existe mais de um cliente chamado ${nome}`);
      const campos: Partial<Cliente> = {
        telefone: v('telefone'), telefone2: v('telefone2'), telefoneFixo: v('telefoneFixo'), rg: v('rg'), email: v('email').toLowerCase(), cpfCnpj: v('cpf'), nascimento: lerData(v('nascimento')), cep: v('cep'), logradouro: arrumarNome(v('logradouro')), numero: v('numero'),
        complemento: v('complemento'), bairro: arrumarNome(v('bairro')), cidade: arrumarNome(v('cidade')), uf: v('uf').toUpperCase().slice(0, 2), ultimaVisitaAntiga: lerData(v('ultimaVisita')), obs: v('obs'), codigoAntigo: v('codigo'),
      };
      if (menorDeIdade(campos.nascimento)) {
        // costuma ser a data do animal na coluna do dono: entra sem ela, para ser conferida
        out.problemas.push({ linha: n + 2, motivo: `${nome}: a data de nascimento (${fmtDia(campos.nascimento)}) é de menor de idade. O cliente entra sem a data: confira o cadastro` });
        campos.nascimento = undefined;
      }
      const cheios = Object.fromEntries(Object.entries(campos).filter(([, x]) => x)) as Partial<Cliente>;
      let c: Cliente;
      if (achado) {
        // só completa o que está vazio: o que foi corrigido aqui não é sobrescrito
        c = { ...achado };
        let mudou = false;
        for (const [k, x] of Object.entries(cheios)) if (!(c as unknown as Record<string, unknown>)[k]) { (c as unknown as Record<string, unknown>)[k] = x; mudou = true; }
        if (cheios.ultimaVisitaAntiga && cheios.ultimaVisitaAntiga > (achado.ultimaVisitaAntiga ?? '')) { c.ultimaVisitaAntiga = cheios.ultimaVisitaAntiga; mudou = true; }
        if (mudou) { if (!docs.has(`clientes:${c.id}`)) out.atualizados++; guardar({ colecao: 'clientes', dados: c }); } else out.repetidos++;
      } else {
        c = { id: novoId(), nome, criadoEm: ctx.agora, ...cheios, telefone: cheios.telefone ?? '' };
        guardar({ colecao: 'clientes', dados: c }, 'cliente(s)');
        cli.add(c);
      }
      salvarPet(v, c.id, '');
    } else if (tipo === 'pets') {
      if (!v('pet')) return falhou('Sem o nome do animal');
      const c = clienteDe(v, true);
      if (typeof c === 'string') return falhou(c);
      salvarPet(v, c.id, v('codigo'));
    } else if (tipo === 'produtos') {
      const nome = v('nome').replace(/\s+/g, ' ');
      if (!nome) return falhou('Sem nome');
      const barras = so(v('codigoBarras')).length >= 8 ? so(v('codigoBarras')) : '';
      if ((barras && produtosPorBarras.has(barras)) || produtosPorNome.has(normalizar(nome))) { out.repetidos++; return; }
      const servico = /^serv/.test(normalizar(v('tipo'))) || (!v('tipo') && /^(consulta|cirurgia|exame|banho|tosa|internacao|diaria|procedimento|castracao|servico)/.test(normalizar(`${v('categoria')}`)));
      const ret = ctx.ligarRetornos ? adivinharRetorno(nome, v('categoria')) : undefined;
      const fiscal = Object.fromEntries((['ncm', 'cest', 'cfop', 'csosn'] as const).map((k) => [k, so(v(k))]).filter(([, x]) => x));
      const p: Produto = {
        id: novoId(), tipo: servico ? 'servico' : 'produto', nome, categoria: v('categoria') ? arrumarNome(v('categoria')) : servico ? 'Outros' : ret?.tipo === 'vacina' ? 'Vacinas' : ret?.tipo === 'antiparasitario' ? 'Antiparasitários' : 'Outros',
        codigo: v('codigo') || undefined, codigoBarras: barras || undefined, unidade: v('unidade').toUpperCase().slice(0, 6) || 'UN', custo: numero(v('custo')), preco: numero(v('preco')), controlaEstoque: !servico, estoqueMinimo: numero(v('minimo')),
        recorrenciaDias: ret?.dias, tipoRetorno: ret?.tipo, grupoRetorno: ret?.grupo, fiscal, ativo: true, criadoEm: ctx.agora,
      };
      guardar({ colecao: 'produtos', dados: p }, servico ? 'serviço(s)' : 'produto(s)');
      produtosPorNome.set(normalizar(nome), p);
      if (barras) produtosPorBarras.set(barras, p);
      const saldo = numero(v('saldo'));
      if (!servico && saldo > 0) guardar({ colecao: 'movimentos', dados: { id: novoId(), produtoId: p.id, tipo: 'entrada', data: ctx.agora, qtd: saldo, custoUnit: p.custo, lote: v('lote') || undefined, validade: lerData(v('validade')), por: ctx.por, obs: 'Saldo do sistema antigo' } });
    } else {
      const data = lerData(v('data'));
      if (!v('nome')) return falhou('Sem o nome da vacina');
      if (!data) return falhou(`Data não reconhecida: ${v('data') || 'vazia'}`);
      const c = clienteDe(v, false);
      if (typeof c === 'string') return falhou(c);
      const p = pet.m.get(`${c.id}:${normalizar(v('pet'))}`)?.[0];
      if (!p) return falhou(`Animal não encontrado: ${v('pet')} de ${c.nome}`);
      const chave = `${p.id}|${normalizar(v('nome'))}|${data}`;
      if (prevVistos.has(chave)) { out.repetidos++; return; }
      prevVistos.add(chave);
      const prod = produtosPorNome.get(normalizar(v('nome')));
      const ret = adivinharRetorno(v('nome'));
      const dias = prod?.recorrenciaDias ?? ret?.dias;
      const proxima = lerData(v('proxima'));
      guardar({ colecao: 'preventivos', dados: { id: novoId(), clienteId: c.id, petId: p.id, tipo: prod?.tipoRetorno ?? ret?.tipo ?? 'vacina', grupo: prod?.grupoRetorno ?? ret?.grupo ?? v('nome'), nome: v('nome'), data, proximaEm: proxima && proxima > data ? proxima : dias ? somaDias(data, dias) : undefined, lote: v('lote') || undefined, aplicadoPor: v('aplicador') || undefined, produtoId: prod?.id } }, 'aplicação(ões)');
    }
  });
  // clientes primeiro, para os demais encontrarem o cadastro
  const ordem = ['clientes', 'pets', 'produtos', 'movimentos', 'preventivos'];
  out.ops = [...docs.values()].sort((a, b) => ordem.indexOf(a.colecao) - ordem.indexOf(b.colecao));
  return out;
}
