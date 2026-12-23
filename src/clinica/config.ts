import type { Config } from '../types';
import type { ConfigGestao } from './tipos';

export const GESTAO_PADRAO: ConfigGestao = {
  exigirCpf: true,
  categoriasComissao: [],
  diasSumido: 180,
  diasAvisoRetorno: 15,
  diasAvisoValidade: 60,
  duracaoPadraoMin: 30,
  horaAbre: 8,
  horaFecha: 18,
  taxas: { debito: 0, credito: 0, creditoParcelado: 0, pix: 0 },
  categoriasProduto: ['Medicamentos', 'Vacinas', 'Antiparasitários', 'Rações', 'Petiscos', 'Higiene', 'Acessórios', 'Material hospitalar', 'Consultas', 'Cirurgias', 'Exames', 'Internação', 'Banho e tosa', 'Taxi Dog', 'Outros'],
  categoriasDespesa: ['Fornecedores', 'Aluguel', 'Energia', 'Água', 'Internet e telefone', 'Salários', 'Encargos e impostos', 'Comissões', 'Equipamentos', 'Manutenção', 'Marketing', 'Outros'],
  mensagens: {
    retorno: 'Olá, {tutor}! Aqui é da {clinica} 🐾\nO retorno de *{item}* do(a) *{pet}* é em *{data}*.\nVamos agendar?',
    sumido: 'Olá, {tutor}! Aqui é da {clinica} 🐾\nEstamos com saudade do(a) {pet}! Já faz um tempinho desde a última visita. Que tal agendar um check-up?',
    agenda: 'Olá, {tutor}! Confirmando o horário do(a) *{pet}* na {clinica}: *{data}* às *{hora}* ({item}).\nPodemos confirmar?',
    aniversario: 'Olá, {tutor}! Hoje é um dia especial: aniversário do(a) *{pet}*! 🎂🐾\nA equipe da {clinica} deseja muita saúde e carinho.',
    cobranca: 'Olá, {tutor}! Aqui é da {clinica}. Consta em aberto o valor de *{valor}* com vencimento em *{data}*. Podemos ajudar com o pagamento?',
    taxi: 'Olá, {tutor}! O Taxi Dog da {clinica} está a caminho para {item} o(a) *{pet}*. 🚗🐾',
  },
  bloqueios: [],
  termos: [
    { id: 'internacao', titulo: 'Termo de autorização para internação', tipo: 'termo', texto: 'Eu, {tutor}, CPF {cpf}, responsável pelo animal {pet} ({especie}, {raca}), autorizo sua internação na {clinica} e a realização dos procedimentos necessários ao tratamento.\n\nDeclaro que fui informado(a) sobre o estado clínico do animal, os riscos envolvidos e a estimativa de custos, e que me comprometo com o pagamento das despesas da internação.\n\nEm caso de emergência, autorizo a equipe a adotar as medidas necessárias caso não seja possível me contatar.' },
    { id: 'cirurgia', titulo: 'Termo de autorização para anestesia e cirurgia', tipo: 'termo', texto: 'Eu, {tutor}, CPF {cpf}, responsável pelo animal {pet} ({especie}, {raca}), autorizo a realização de anestesia e do procedimento cirúrgico: ______________________________.\n\nFui esclarecido(a) sobre os riscos do procedimento, incluindo complicações anestésicas e óbito, sobre os exames pré-operatórios recomendados e sobre os cuidados pós-operatórios sob minha responsabilidade.' },
    { id: 'eutanasia', titulo: 'Termo de consentimento para eutanásia', tipo: 'termo', texto: 'Eu, {tutor}, CPF {cpf}, responsável pelo animal {pet} ({especie}, {raca}), autorizo a realização de eutanásia, após ter sido esclarecido(a) pelo médico-veterinário sobre o diagnóstico, o prognóstico e as alternativas existentes.\n\nDestino do corpo: ______________________________.' },
    { id: 'altapedido', titulo: 'Termo de retirada sem alta médica', tipo: 'termo', texto: 'Eu, {tutor}, CPF {cpf}, responsável pelo animal {pet} ({especie}, {raca}), solicito sua retirada da {clinica} sem alta médica, ciente dos riscos informados pela equipe, inclusive agravamento do quadro e óbito, assumindo a responsabilidade por esta decisão.' },
    { id: 'saude', titulo: 'Atestado de saúde', tipo: 'atestado', texto: 'Atesto, para os devidos fins, que examinei nesta data o animal {pet} ({especie}, {raca}, {sexo}, {idade}), de responsabilidade de {tutor}, CPF {cpf}, que se encontra clinicamente saudável, sem sinais de doenças infectocontagiosas ou parasitárias no momento do exame.' },
  ],
  fiscal: {
    ativo: false, autoProduto: true, autoServico: false, ambiente: 'homologacao', cnpj: '', inscricaoMunicipal: '', codigoMunicipio: '1718204',
    opcaoSimples: '3', cfopPadrao: '5102', csosnPadrao: '102', pisCofinsPadrao: '', cstIbsCbsPadrao: '', classTribPadrao: '',
    codigoServicoPadrao: '050101', extrasItem: '', extrasServico: '',
  },
};

/** Configuração salva completada com os padrões (campos novos aparecem sem precisar migrar) */
export function gestao(cfg: Config): ConfigGestao {
  const g = cfg.gestao ?? {};
  return {
    ...GESTAO_PADRAO, ...g,
    taxas: { ...GESTAO_PADRAO.taxas, ...g.taxas },
    mensagens: { ...GESTAO_PADRAO.mensagens, ...g.mensagens },
    fiscal: { ...GESTAO_PADRAO.fiscal, ...g.fiscal },
  };
}

export function preencher(modelo: string, dados: Record<string, string | undefined>) {
  return modelo.replace(/\{(\w+)\}/g, (_, k: string) => dados[k] || (k === 'cpf' ? '____________________' : ''));
}
