/** Documentos da gestão da clínica. Datas-hora em ISO; datas puras em AAAA-MM-DD. Valores em reais. */

export interface Cliente {
  id: string;
  nome: string;
  telefone: string;
  telefone2?: string;
  telefoneFixo?: string;
  /** com quem falar em cada número */
  contato?: string;
  contato2?: string;
  contatoFixo?: string;
  email?: string;
  cpfCnpj?: string;
  rg?: string;
  nascimento?: string;
  cep?: string;
  logradouro?: string;
  numero?: string;
  complemento?: string;
  bairro?: string;
  cidade?: string;
  uf?: string;
  codigoMunicipio?: string;
  origem?: string;
  obs?: string;
  /** pediu para não receber mensagens */
  naoContatar?: boolean;
  /** última visita trazida do sistema antigo */
  ultimaVisitaAntiga?: string;
  /** contatos feitos pela tela de clientes sumidos */
  contatos?: Contato[];
  /** número da carteirinha (o mesmo do sistema antigo, quando importado) */
  codigoAntigo?: string;
  criadoEm: string;
}

export interface Contato { id: string; data: string; por: string; motivo: string }

export type EspeciePet = 'canina' | 'felina' | 'ave' | 'roedor' | 'reptil' | 'equina' | 'bovina' | 'outra';

export interface Pet {
  id: string;
  clienteId: string;
  nome: string;
  especie: EspeciePet;
  raca: string;
  sexo: 'macho' | 'femea';
  castrado: boolean;
  nascimento?: string;
  pelagem?: string;
  microchip?: string;
  alergias?: string;
  obs?: string;
  pesos: { id: string; data: string; kg: number }[];
  obitoEm?: string;
  codigoAntigo?: string;
  criadoEm: string;
}

export type TipoAgenda = 'consulta' | 'retorno' | 'vacina' | 'cirurgia' | 'exame' | 'banho_tosa' | 'outro';
export type StatusAgenda = 'agendado' | 'confirmado' | 'chegou' | 'em_atendimento' | 'concluido' | 'faltou' | 'cancelado';

export interface Agendamento {
  id: string;
  clienteId: string;
  petId?: string;
  tipo: TipoAgenda;
  inicio: string;
  duracaoMin: number;
  profissional?: string;
  status: StatusAgenda;
  /** série de repetição (banho semanal, por exemplo) */
  serieId?: string;
  obs?: string;
  criadoEm: string;
}

export interface Atendimento {
  id: string;
  clienteId: string;
  petId: string;
  data: string;
  tipo: string;
  veterinario: string;
  queixa?: string;
  anamnese?: string;
  exameFisico?: string;
  peso?: number;
  temperatura?: number;
  fc?: number;
  fr?: number;
  mucosas?: string;
  hidratacao?: string;
  diagnosticos: string[];
  exames?: string;
  conduta?: string;
  retornoEm?: string;
  agendamentoId?: string;
}

export type TipoDocumento = 'receita' | 'atestado' | 'termo' | 'exame' | 'anotacao' | 'outro';
export interface Documento {
  id: string;
  clienteId: string;
  petId: string;
  tipo: TipoDocumento;
  titulo: string;
  /** só o texto, para enviar por WhatsApp e buscar */
  texto: string;
  /** o mesmo conteúdo com negrito, listas e alinhamento */
  html?: string;
  /** receita de controle especial: imprime em duas vias */
  controlada?: boolean;
  obs?: string;
  data: string;
  autor: string;
}

export interface Anexo {
  id: string;
  petId: string;
  clienteId: string;
  nome: string;
  tipo: string;
  tamanho: number;
  data: string;
  por: string;
  /** caminho no armazenamento (nuvem) */
  caminho?: string;
  /** onde aparece na ficha; sem valor = exame */
  grupo?: 'exame' | 'anexo' | 'video';
  /** conteúdo embutido (modo demonstração) */
  conteudo?: string;
}

export type TipoRetorno = 'vacina' | 'vermifugo' | 'antiparasitario' | 'medicamento' | 'racao' | 'banho' | 'outro';

/** Aplicação ou compra de um item recorrente. A última de cada grupo do pet define a data do próximo retorno. */
export interface Preventivo {
  id: string;
  clienteId: string;
  petId: string;
  tipo: TipoRetorno;
  /** itens do mesmo grupo se substituem: comprar outro carrapaticida encerra o aviso do anterior */
  grupo: string;
  nome: string;
  data: string;
  proximaEm?: string;
  lote?: string;
  validade?: string;
  fabricante?: string;
  dose?: string;
  aplicadoPor?: string;
  produtoId?: string;
  vendaId?: string;
  obs?: string;
  cancelado?: boolean;
  /** tutor avisou que não vai repetir */
  dispensado?: boolean;
  contatos?: Contato[];
}

export interface FiscalProduto {
  ncm?: string;
  cest?: string;
  cfop?: string;
  origem?: string;
  csosn?: string;
  /** reforma tributária (IBS/CBS) */
  cstIbsCbs?: string;
  classTrib?: string;
  /** serviço: código de tributação nacional do ISS (6 dígitos) */
  codigoServico?: string;
}

export interface Produto {
  id: string;
  tipo: 'produto' | 'servico';
  nome: string;
  categoria: string;
  codigo?: string;
  codigoBarras?: string;
  unidade: string;
  custo: number;
  preco: number;
  controlaEstoque: boolean;
  estoqueMinimo: number;
  comissaoPct?: number;
  /** dias até o cliente precisar de novo (0 = não gera retorno) */
  recorrenciaDias?: number;
  tipoRetorno?: TipoRetorno;
  grupoRetorno?: string;
  /** pacote: quantas sessões a venda deste serviço dá direito */
  sessoesPacote?: number;
  fiscal: FiscalProduto;
  /** medicamentos da internação cobrados com este item (nomes normalizados), aprendido na aba Conta */
  medicamentos?: string[];
  /** código deste produto em cada fornecedor (CNPJ → código), aprendido na importação do XML */
  codigosFornecedor?: Record<string, { codigo: string; fator: number }>;
  ativo: boolean;
  criadoEm: string;
}

export type TipoMovimento = 'entrada' | 'venda' | 'estorno' | 'ajuste' | 'uso_interno' | 'perda';
export interface Movimento {
  id: string;
  produtoId: string;
  tipo: TipoMovimento;
  data: string;
  /** positivo entra, negativo sai */
  qtd: number;
  custoUnit?: number;
  lote?: string;
  validade?: string;
  vendaId?: string;
  compraId?: string;
  por: string;
  obs?: string;
}

export type FormaPagamento = 'dinheiro' | 'pix' | 'debito' | 'credito' | 'boleto' | 'crediario' | 'transferencia';
export interface Pagamento {
  id: string;
  forma: FormaPagamento;
  valor: number;
  parcelas?: number;
  taxaPct?: number;
  recebido: boolean;
  recebidoEm?: string;
  recebidoPor?: string;
  vencimento?: string;
  caixaId?: string;
}

export interface ItemVenda {
  id: string;
  produtoId: string;
  tipo: 'produto' | 'servico';
  nome: string;
  unidade: string;
  qtd: number;
  preco: number;
  desconto: number;
  custo: number;
  petId?: string;
  profissional?: string;
  comissaoPct?: number;
  /** de onde veio: diaria ou rx:<prescrição> na internação; at:<atendimento> ou prev:<aplicação> na ficha */
  /** … ou taxi:<viagem> do Taxi Dog */
  origem?: string;
  /** desconto dado pelo plano de saúde do animal */
  plano?: { assinaturaId: string; coberturaId: string; nome: string; qtd: number };
  /** cobrar sem usar o plano */
  semPlano?: boolean;
}

export type StatusVenda = 'orcamento' | 'aberta' | 'finalizada' | 'cancelada';
export interface Venda {
  id: string;
  numero?: number;
  clienteId?: string;
  clienteNome: string;
  petId?: string;
  internacaoId?: string;
  /** mensalidade do plano de saúde: adesão e mês (AAAA-MM) */
  assinaturaId?: string;
  competencia?: string;
  /** usar o plano mesmo com mensalidade vencida */
  planoLiberado?: boolean;
  data: string;
  status: StatusVenda;
  itens: ItemVenda[];
  desconto: number;
  pagamentos: Pagamento[];
  /** dia em que a última parcela foi recebida */
  quitadaEm?: string;
  /** CPF/CNPJ na nota, quando diferente do cadastro */
  documentoNota?: string;
  atendente: string;
  obs?: string;
  canceladaEm?: string;
  motivoCancelamento?: string;
  /** veio de backup: não gera nota de novo */
  importada?: boolean;
  criadoEm: string;
}

export interface Caixa {
  id: string;
  abertoEm: string;
  abertoPor: string;
  valorInicial: number;
  movimentos: { id: string; tipo: 'sangria' | 'suprimento'; valor: number; motivo: string; data: string; por: string }[];
  fechadoEm?: string;
  fechadoPor?: string;
  valorContado?: number;
  valorEsperado?: number;
  obs?: string;
}

export interface Pacote {
  id: string;
  clienteId: string;
  petId?: string;
  produtoId: string;
  nome: string;
  sessoes: number;
  usos: { id: string; data: string; por: string }[];
  vendaId: string;
  data: string;
  cancelado?: boolean;
}

/** Plano de saúde da própria clínica */
export interface Cobertura {
  id: string;
  /** p:<produto>, c:<categoria> ou g:<clinica|petshop|produto> */
  alvo: string;
  /** 100 = grátis */
  descontoPct: number;
  /** quantas vezes no período (sem valor = à vontade) */
  limite?: number;
  periodo: 'mes' | 'ano';
  carenciaDias?: number;
}
export interface Plano {
  id: string;
  nome: string;
  valor: number;
  coberturas: Cobertura[];
  /** dias de atraso aceitos antes de parar de dar o desconto */
  toleranciaDias: number;
  obs?: string;
  ativo: boolean;
  criadoEm: string;
}
/** Adesão de um animal a um plano */
export interface Assinatura {
  id: string;
  planoId: string;
  clienteId: string;
  petId: string;
  valor: number;
  inicio: string;
  primeiroVencimento: string;
  /** voltou de uma suspensão: não cobra os meses parados */
  cobrarDesde?: string;
  status: 'ativa' | 'suspensa' | 'cancelada';
  canceladaEm?: string;
  motivo?: string;
  obs?: string;
  criadoEm: string;
}

/** Meta de faturamento de um mês. id = AAAA-MM */
export interface Meta {
  id: string;
  valor?: number;
  /** calculada pelo sistema, sem ninguém ter mudado */
  automatica?: boolean;
  /** faturado no sistema antigo ou por fora, para o cálculo ter histórico */
  foraDoSistema?: number;
  criadoEm: string;
}
/** Comissão de um funcionário. id = id do perfil. Cada mudança abre uma faixa nova e o que já foi vendido não muda. */
export interface FaixaComissao { desde: string; padrao?: number; categorias: Record<string, number> }
export interface ComissaoFuncionario {
  id: string;
  /** o nome atual e os antigos, porque a venda guarda o nome */
  nomes: string[];
  faixas: FaixaComissao[];
  criadoEm: string;
}

/** Viagem do Taxi Dog */
export interface Transporte {
  id: string;
  clienteId: string;
  petId?: string;
  data: string;
  tipo: 'buscar' | 'levar' | 'ida_volta';
  horaBusca?: string;
  horaEntrega?: string;
  endereco: string;
  motorista?: string;
  valor: number;
  status: 'agendado' | 'buscando' | 'na_clinica' | 'levando' | 'concluido' | 'cancelado';
  agendamentoId?: string;
  obs?: string;
  criadoEm: string;
}

export interface Fornecedor { id: string; nome: string; cnpj?: string; telefone?: string; email?: string; contato?: string; obs?: string }

export interface Compra {
  id: string;
  fornecedorId?: string;
  fornecedorNome: string;
  numeroNota?: string;
  chave?: string;
  data: string;
  total: number;
  itens: { produtoId: string; nome: string; qtd: number; custoUnit: number; lote?: string; validade?: string }[];
  por: string;
}

/** Conta a pagar ou receita avulsa (o que vem das vendas não é repetido aqui) */
export interface Lancamento {
  id: string;
  tipo: 'despesa' | 'receita';
  descricao: string;
  categoria: string;
  valor: number;
  vencimento: string;
  pagoEm?: string;
  forma?: FormaPagamento;
  fornecedorId?: string;
  compraId?: string;
  serieId?: string;
  obs?: string;
}

export type StatusNota = 'pendente' | 'processando' | 'autorizada' | 'erro' | 'cancelada';
export interface Nota {
  id: string;
  tipo: 'nfce' | 'nfse';
  vendaId: string;
  vendaNumero?: number;
  clienteId?: string | null;
  clienteNome?: string;
  status: StatusNota;
  tentativas: number;
  criadaEm: string;
  valor?: number;
  numero?: string;
  serie?: string;
  chave?: string;
  urlPdf?: string;
  urlXml?: string;
  urlConsulta?: string;
  autorizadaEm?: string;
  ambiente?: 'homologacao' | 'producao';
  erro?: string;
  erroCancelamento?: string;
  cancelarPedido?: boolean;
  /** NFS-e: código de tributação desta nota, quando a venda tem mais de um */
  codigoServico?: string;
  justificativa?: string;
  /** criada no modo demonstração: não existe na SEFAZ */
  simulada?: boolean;
}

export interface Colecoes {
  clientes: Cliente;
  pets: Pet;
  agendamentos: Agendamento;
  atendimentos: Atendimento;
  documentos: Documento;
  anexos: Anexo;
  preventivos: Preventivo;
  produtos: Produto;
  movimentos: Movimento;
  vendas: Venda;
  caixas: Caixa;
  pacotes: Pacote;
  planos: Plano;
  assinaturas: Assinatura;
  transportes: Transporte;
  metas: Meta;
  comissoes: ComissaoFuncionario;
  fornecedores: Fornecedor;
  compras: Compra;
  lancamentos: Lancamento;
  notas: Nota;
}
export type Colecao = keyof Colecoes;
export const COLECOES: Colecao[] = ['clientes', 'pets', 'agendamentos', 'atendimentos', 'documentos', 'anexos', 'preventivos', 'produtos', 'movimentos', 'vendas', 'caixas', 'pacotes', 'planos', 'assinaturas', 'transportes', 'metas', 'comissoes', 'fornecedores', 'compras', 'lancamentos', 'notas'];

export type Operacao = { [C in Colecao]: { colecao: C; dados: Colecoes[C]; excluir?: boolean } }[Colecao];

// ───────── Configuração (fica em config.gestao)
export interface ConfigFiscal {
  ativo: boolean;
  autoProduto: boolean;
  autoServico: boolean;
  ambiente: 'homologacao' | 'producao';
  cnpj: string;
  inscricaoMunicipal: string;
  codigoMunicipio: string;
  /** 1 = não optante, 2 = MEI, 3 = Simples Nacional (ME/EPP) */
  opcaoSimples: '1' | '2' | '3';
  cfopPadrao: string;
  csosnPadrao: string;
  pisCofinsPadrao: string;
  cstIbsCbsPadrao: string;
  classTribPadrao: string;
  codigoServicoPadrao: string;
  /** JSON com campos adicionais exigidos pela SEFAZ/prefeitura, aplicados a cada item ou à nota de serviço */
  extrasItem: string;
  extrasServico: string;
}

export interface ConfigGestao {
  /** cliente novo só é cadastrado com CPF e data de nascimento */
  exigirCpf: boolean;
  /** categorias em que algum funcionário tem comissão própria (sem as porcentagens); '*' = todas */
  categoriasComissao: string[];
  diasSumido: number;
  diasAvisoRetorno: number;
  diasAvisoValidade: number;
  duracaoPadraoMin: number;
  horaAbre: number;
  horaFecha: number;
  taxas: { debito: number; credito: number; creditoParcelado: number; pix: number };
  categoriasProduto: string[];
  categoriasDespesa: string[];
  mensagens: { retorno: string; sumido: string; agenda: string; aniversario: string; cobranca: string; taxi: string };
  termos: { id: string; titulo: string; tipo: TipoDocumento; texto: string }[];
  /** dias sem atendimento na agenda */
  bloqueios: { id: string; de: string; ate: string; motivo: string }[];
  fiscal: ConfigFiscal;
}
