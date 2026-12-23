# Como colocar o VetClin no ar

## Já usa a versão de internação? Atualize nesta ordem

1. **Baixe um backup** no Painel administrativo (na versão nova: **Cadastros** → **Funcionários e acessos**).
2. **Primeiro o banco**: Supabase → **SQL Editor** → **New query** → cole todo o [`supabase/schema.sql`](supabase/schema.sql) → **Run**. Pode rodar de novo sem perder nada: as internações e os usuários continuam.
3. **Depois o site**: publique a versão nova (junte a branch nova à branch que o Netlify publica, ou troque a *Production branch* no Netlify).
4. Em **Cadastros** → **Importar do sistema antigo**, clique em **Criar cadastro a partir das internações** para aproveitar tutores e pacientes que já estão no sistema.
5. Siga a etapa 7 (trazer os dados do sistema antigo) e a etapa 8 (nota fiscal).

---

## Instalação do zero

São 3 etapas: **Supabase** (banco de dados e login), **Netlify** (site) e **primeiro acesso**.
Leva uns 20 minutos. Use o e-mail da VetClin em tudo.

---

## 1. Supabase — banco de dados

1. Entre em **supabase.com** → *Start your project* → entre com o e-mail da VetClin.
2. Clique em **New project**:
   - Name: `vetclin`
   - Database password: crie uma senha forte e **guarde** (não é usada no dia a dia, mas é a chave mestra do banco).
   - Region: **South America (São Paulo)**.
   - Plano: **Free**.
3. Quando o projeto terminar de criar, no menu lateral abra **SQL Editor** → **New query**.
4. Abra o arquivo [`supabase/schema.sql`](supabase/schema.sql) deste repositório, copie **todo** o conteúdo, cole no editor e clique em **Run**. Deve aparecer *Success*.
5. Menu **Authentication** → **Sign In / Providers** → **Email**:
   - Desligue **Confirm email** e salve. Assim, quando você cadastrar um profissional com senha provisória, ele já consegue entrar na hora.
   - (Se preferir deixar ligado, cada pessoa precisa clicar no link que chega no e-mail antes do primeiro acesso.)
6. Menu **Project Settings** → **API Keys** (ou **Data API**). Copie dois valores:
   - **Project URL** — algo como `https://abcdxyz.supabase.co`
   - **anon public key** (ou **Publishable key**) — um texto longo.

   ⚠️ A chave *service_role* / *secret* só vai na variável `SUPABASE_SERVICE_ROLE_KEY` do Netlify (etapa 8). Nunca use em variável que comece com `VITE_`.

## 2. Netlify — o site

1. Entre em **netlify.com** → *Sign up* com a conta do GitHub.
2. **Add new site** → **Import an existing project** → **GitHub** → escolha o repositório `SaS-interna-o-`.
3. Em *Branch to deploy*, escolha a branch do sistema (a branch principal do repositório).
   As configurações de build já vêm do arquivo `netlify.toml` — não precisa mexer.
4. Antes de publicar, em **Environment variables** (ou depois em *Site configuration → Environment variables*), adicione:

   | Key | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | o Project URL do passo 1.6 |
   | `VITE_SUPABASE_ANON_KEY` | a anon/publishable key do passo 1.6 |

5. Clique em **Deploy**. Em 1–2 minutos o site fica no ar num endereço como `vetclin-internacao.netlify.app`
   (dá para trocar o nome em *Site configuration → Change site name*, ou ligar um domínio próprio).
6. Volte no Supabase → **Authentication** → **URL Configuration** e coloque esse endereço em **Site URL**.
   É para onde vai o link de “Esqueci minha senha”.

> Se mudar as variáveis depois, faça um novo deploy (*Deploys → Trigger deploy*), porque elas entram no site na hora da construção.

## 3. Primeiro acesso

1. Abra o endereço do site. Vai aparecer **Primeiro acesso**: crie a conta do **administrador** (seu nome, e-mail da VetClin e uma senha).
   Só a primeira conta vira administradora automaticamente.
2. No menu do topo, abra **Cadastros** → **Funcionários e acessos** → **Novo funcionário** e cadastre cada pessoa:
   - **Nome, e-mail e senha provisória**: é com eles que a pessoa entra. Cada uma precisa de um e-mail próprio.
   - **Cargo**: recepcionista, atendente, médico-veterinário, auxiliar etc. Ao escolher, as permissões mais comuns do cargo já vêm marcadas.
   - **O que pode fazer**: marque ou desmarque o que quiser para aquela pessoa. O que não estiver marcado some da tela dela e também é recusado pelo banco.
   - **Comissão por tipo de serviço**: a % em consultas, exames, banho etc. A mudança vale a partir da data informada e não altera o que já foi vendido.
   - **CRMV** do veterinário, que sai na assinatura dos documentos.
3. Passe para cada pessoa o endereço do site, o e-mail e a senha provisória. Ela pode trocar a senha em “Esqueci minha senha”.
4. Em **Configurações** → **Clínica, notas e mensagens**, confira nome, endereço e telefone. As alas e os boxes ficam em **Internação** → **Configurações**.

Para tirar o acesso de alguém: **Cadastros** → **Funcionários e acessos** → **Bloquear**. O histórico do que a pessoa fez continua salvo.

## 4. Instalar como aplicativo (celular e computador)

- **Android (Chrome)**: abra o site → menu ⋮ → **Instalar aplicativo** / **Adicionar à tela inicial**.
- **iPhone (Safari)**: abra o site → botão Compartilhar → **Adicionar à Tela de Início**.
- **Computador (Chrome/Edge)**: ícone de instalar na barra de endereço.

Fica com o ícone da VetClin e abre em tela cheia, como um aplicativo.

## 5. Como funciona sem internet

- Cada aparelho precisa ter **entrado com internet pelo menos uma vez**.
- Sem internet, o sistema continua abrindo e funcionando: checar medicação, registrar monitoramento, prescrever etc.
  O sistema mostra **“Sem internet”** (na clínica, no alto à direita; na internação, no rodapé do menu).
- Tudo fica guardado no aparelho e é **enviado sozinho quando a internet volta**.
- Se duas pessoas mexerem no mesmo paciente ao mesmo tempo, o sistema junta as duas coisas (por exemplo: uma checou a medicação e a outra registrou a temperatura — ficam as duas). Só se as duas mudarem **exatamente o mesmo campo** vale a última enviada.
- Precisam de internet: login no primeiro acesso do aparelho, cadastro de usuários, histórico de atividades e envio de boletim pelo WhatsApp.

## 6. Cuidados com o plano gratuito

- O Supabase gratuito **pausa o projeto depois de 7 dias sem nenhum uso**. Com a clínica usando todo dia isso não acontece; se pausar, é só entrar no supabase.com e clicar em *Restore*.
- O plano gratuito **não guarda cópias automáticas**. Uma vez por semana: **Cadastros** → **Funcionários e acessos** → **Sincronização e backup** → **Baixar backup** e guarde o arquivo (Google Drive, pendrive).
- Limites do plano gratuito (500 MB de banco, 50 mil usuários) atendem a clínica por bastante tempo. O que mais ocupa espaço são os arquivos anexados (exames, fotos), com 1 GB no plano gratuito.
- Quando a clínica crescer ou quiser backup automático diário, o plano **Pro** do Supabase resolve sem mudar nada no sistema.

> O sistema agora guarda vendas e financeiro. Para usar no lugar do sistema pago, o backup semanal deixa de ser opcional; o plano **Pro** do Supabase, com cópia diária automática, é o mais seguro.

## 7. Trazer os dados do sistema antigo

1. No sistema antigo, exporte as listas de **clientes**, **animais**, **produtos** e **vacinas** em Excel ou CSV. Se não achar o botão, peça ao suporte: os dados são da clínica.
2. No VetClin, abra **Cadastros** → **Importar do sistema antigo** e envie um arquivo por vez, começando pelos clientes. Também dá para copiar as linhas no Excel e colar. Arquivo `.xlsx`: abra no Excel e salve como CSV, ou copie e cole.
3. Confira as colunas na prévia e confirme. Repetir a importação não duplica. Cliente com data de nascimento de menor de 18 anos entra sem a data e aparece na lista para conferir.
4. Inclua a coluna **última visita** se o sistema antigo tiver: é ela que faz o filtro de clientes sumidos funcionar desde o primeiro dia.
5. Anote no sistema antigo o **faturamento de cada um dos últimos 12 meses** e digite em **Financeiro** → **Metas**, na coluna **Fora daqui**. Com isso a meta já começa realista.
6. Use os dois sistemas juntos por 2 a 4 semanas antes de cancelar o antigo.

## 8. Nota fiscal automática

A nota é enviada à SEFAZ pela **Focus NFe**, um serviço pago à parte (consulte o preço no site deles). O sistema não emite nota sem isso.

1. Com o **contador**, separe: certificado digital **A1**, inscrição estadual, credenciamento para **NFC-e** no Tocantins, **CSC** (código e número) e o NCM, CFOP e CSOSN dos produtos. Confirme também as regras de IBS/CBS para a sua empresa.
2. Crie a conta em **focusnfe.com.br**, cadastre a clínica, o certificado e o CSC. Eles fornecem dois *tokens*: homologação (testes) e produção.
3. No Netlify → **Environment variables**, adicione:

   | Key | Value |
   | --- | --- |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API Keys → *service_role* / *secret* |
   | `FOCUS_TOKEN_HOMOLOGACAO` | token de homologação da Focus |
   | `FOCUS_TOKEN_PRODUCAO` | token de produção da Focus |

   Marque como secretas e faça um novo deploy.
4. No VetClin → **Configurações** → **Clínica, notas e mensagens** → **Nota fiscal**: ligue, preencha o CNPJ, deixe o ambiente em **Homologação (teste)** e clique em **Conferir ligação**.
5. Preencha o **NCM** dos produtos em Estoque. Sem ele a nota fica com erro e o sistema avisa qual produto falta.
6. Faça algumas vendas de teste e mostre as notas ao contador. Só depois troque para **Produção**.

**Como funciona:** quando o último pagamento da venda é marcado como recebido, a nota dos produtos entra na fila e sai em segundos. Se a internet ou a SEFAZ caírem, o sistema tenta de novo a cada 5 minutos. As recusadas aparecem em **Notas fiscais** com o motivo. Cancelar a venda pede o cancelamento da nota, que tem prazo curto na SEFAZ.

> Em venda a prazo, a regra fiscal costuma pedir a nota na entrega do produto, e não no recebimento. Confirme com o contador; se for o caso, use o botão **Emitir nota de produtos** na própria venda.
