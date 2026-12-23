# VetClin — Sistema de gestão para clínica veterinária

Sistema web completo: clientes e pets, agenda, prontuário, vacinas e retornos, vendas, caixa, estoque, financeiro, nota fiscal e **internação** com mapa de boxes, prescrição com cálculo automático de dose, checagem de medicações por horário, monitoramento, calculadora de soro e boletim médico para o tutor.

## Duas áreas

- **Clínica** (`src/App.tsx`): menu no topo, listagens em tabela, ficha do animal com botões e **Registrar Ticket**.
- **Internação** (`src/AppInternacao.tsx`): interface própria, com menu lateral e mapa de boxes, aberta pelo botão **Internação** do menu.

## Gestão da clínica

| Módulo | O que faz |
| --- | --- |
| **Clientes e pets** | Cadastro, ficha com consumo, dívidas e histórico; prontuário, peso, exames e arquivos. |
| **Agenda** | Mês, semana ou dia, filtros por funcionário, tipo e retorno de vacina, datas bloqueadas, recorrência, conflito de horário, confirmação por WhatsApp. |
| **Ficha do cliente** | Animais, ticket, financeiro, orçamento, anotações, recibo e cadastro completo em abas. |
| **Receituário** | Receita comum ou controlada (duas vias), pedidos de exame, termos e atestados com modelos e texto formatado. |
| **Atendimento** | Consulta com exame físico, diagnósticos, conduta e retorno; receitas, atestados e termos para imprimir. |
| **Vacinas e retornos** | Vender ou aplicar vacina, vermífugo, carrapaticida, ração etc. já agenda o próximo aviso. Quando o pet renova, o aviso antigo some. |
| **Clientes sumidos** | Quem não vem há 60, 90, 180 dias ou mais, com mensagem pronta no WhatsApp. |
| **Tickets e caixa** | Ticket registrado na ficha do animal e recebido na recepção (Pendente / Pago), venda rápida de balcão, orçamento, pacotes, parcelas, fiado, abertura e fechamento de caixa. |
| **Planos de saúde** | Planos da própria clínica com cobertura por item, categoria ou grupo, desconto, limite e carência. O desconto entra sozinho no ticket e as mensalidades são lançadas em Contas a receber. |
| **Taxi Dog** | Viagens do dia com endereço no mapa, situação, aviso por WhatsApp, cobrança no ticket e roteiro para imprimir. Pode ser marcado junto com o horário na agenda. |
| **Nota fiscal** | NFC-e dos produtos (e NFS-e dos serviços, opcional) emitida sozinha quando todos os pagamentos da venda são marcados como recebidos. Usa a [Focus NFe](https://focusnfe.com.br). |
| **Estoque** | Lotes e validade, estoque mínimo, sugestão de compra, uso interno, entrada pelo XML do fornecedor. |
| **Financeiro** | Resultado, contas a pagar e receber, fluxo de caixa, comissões, itens mais vendidos. |
| **Metas** | Todo mês calcula uma meta realista de faturamento pela média dos últimos meses, época do ano e crescimento de 3% a 10%. Mostra quanto falta, quanto precisa por dia e a previsão. |
| **Funcionários e acessos** | Cargo, permissões marcadas uma a uma, login e comissão por tipo de serviço de cada pessoa. |
| **Conferência do cadastro** | CPF válido e não repetido, data de nascimento e bloqueio de menor de 18 anos. |
| **Conta da internação** | Lança diárias e medicações aplicadas no ticket do paciente (ficha do animal > Internação). |
| **Importar dados** | Traz clientes, pets, produtos e vacinas de planilhas de outro sistema, sem duplicar. |

## Internação

| Módulo | O que faz |
| --- | --- |
| **Mapa de internação** | Boxes por ala (Cães, Gatos, UTI, Isolamento), ocupação, gravidade (estável/atenção/crítico), próxima medicação, atrasos, soro em curso, alta prevista. |
| **Agenda de medicações** | Todas as doses de todos os pacientes nas próximas 2/6/12/24 h, com destaque para as atrasadas e botão de checagem rápida. |
| **Nova internação** | Dados do paciente e tutor, box, entrada, alta prevista, queixa, anamnese, alergias, jejum/isolamento e **diagnóstico por seleção** (~150 diagnósticos organizados por sistema, com busca e opção de texto livre). |
| **Prescrição** | Bulário com ~80 fármacos (Cerenia/maropitant, opioides, dipirona, AINEs, antibióticos, corticoides, anticonvulsivantes, insulinas...). Escolhe o fármaco → sugere a dose da espécie → **calcula mg e mL/comprimidos pelo peso**, alerta dose fora da faixa e contraindicações em gatos, gera os horários (SID, BID, TID, QID...), duração, SOS, diluição. |
| **Mapa de execução** | Grade de 24 h por medicação. Toque no horário → aplicado / não aplicado (com motivo), responsável e hora real. |
| **Monitoramento** | Comeu / bebeu / vomitou / urinou / fezes em botões rápidos, temperatura, FC, FR, PAS, glicemia, TPC, SpO₂, peso, escala de dor, consciência, mucosas, hidratação. Valores fora da referência em vermelho e gráficos de evolução. |
| **Soro / fluidoterapia** | Manutenção (AAHA ou mL/kg/dia), déficit por % de desidratação, perdas, mL/h, gotas/min (macro e micro), seg/gota, bolus de choque. Calculadora de **KCl** (tabela de Scott + limite 0,5 mEq/kg/h) e de **infusão contínua (CRI)**. |
| **Boletim médico** | Gerado automaticamente com base nos registros (alimentação, água, vômito, urina, fezes, dor, parâmetros, tratamento em linguagem leiga, alta prevista). Editável, com envio direto pelo **WhatsApp**, copiar, imprimir/PDF e histórico. |
| **Alta** | Alta, óbito ou transferência; receita para casa (copia medicações orais), orientações prontas, retorno, sumário de alta para impressão e envio ao tutor. Libera o box automaticamente. |
| **Profissionais** | Cadastro da equipe (veterinários com CRMV, enfermeiros, auxiliares, estagiários, recepção), ativar/desativar e quem está de plantão. O CRMV do veterinário responsável assina o boletim e a alta. |
| **Configurações** | Dados da clínica, alas e quantidade de boxes, backup/restauração. |

> As doses do bulário são referências da literatura veterinária para apoio à decisão. A prescrição final é sempre responsabilidade do médico-veterinário.

## Como rodar

```bash
npm install
npm run dev        # desenvolvimento em http://localhost:5173
npm run build      # gera a versão de produção em dist/
npm test           # testes das regras; os de testes/ precisam de um Supabase local
npm run build:single  # arquivo único de demonstração (dist-single/index.html)
```

## Versão em nuvem (login, níveis de acesso e modo sem internet)

Com as variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` configuradas, o sistema roda em nuvem:

- **Login** por profissional (Supabase Auth), com “Esqueci minha senha”.
- **Painel administrativo**: criar usuários, liberar/bloquear acesso, histórico de atividades (quem checou, prescreveu, deu alta) e backup.
- **Níveis de acesso**: Administrador, Médico-veterinário, Auxiliar/Enfermagem e Recepção/Caixa, com permissões que podem ser ligadas e desligadas por pessoa (`perfis.permissoes`). As regras valem também no banco (RLS + gatilhos em `supabase/schema.sql`), não só nas telas.
- **Tempo real**: todos os computadores e celulares veem as mudanças na hora.
- **Modo sem internet**: o app fica instalado no aparelho (PWA), os dados ficam numa cópia local (IndexedDB) e as alterações são enviadas sozinhas quando a conexão volta, com mesclagem automática quando duas pessoas mexem no mesmo paciente.

Sem essas variáveis, o sistema roda em **modo demonstração**, com os dados só no navegador.

👉 Passo a passo para publicar (Supabase + Netlify): **[COMO-PUBLICAR.md](COMO-PUBLICAR.md)**

## Estrutura

```
src/
  clinica/     gestão: regras, sincronização, importação, XML de compra e telas
  data/        bulário (medicamentos) e diagnósticos
  lib/         Supabase, mesclagem da sincronização, modo offline
  utils/       cálculos (dose, soro, KCl, CRI), boletim, impressão, formatação
  components/  modal, chips, calculadoras, checagem de dose, seletor de diagnóstico
  pages/       mapa, agenda, internação, pacientes, calculadoras, bulário, configurações
  pages/paciente/  abas da ficha do paciente
netlify/       emissão das notas fiscais no servidor
supabase/      tabelas, permissões e gatilhos
testes/        testes contra um Supabase de verdade
```
