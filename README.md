# ISpeak by Isabella

Plataforma de inglês da professora Isabella: site responsivo (celular e computador), instalável como app (PWA), hospedado no GitHub Pages, com banco de dados e login no **Firebase** (plano gratuito Spark, sem cartão).




## Minhas Aulas e Agenda (ligadas)
- **A aula nasce só na Agenda:** agendada, ou "Aula já dada" (marca como dada na hora, exige pacote e abre Minhas Aulas para registrar o tema). Minhas Aulas → "Aula dada agora" abre esse formulário da Agenda já preenchido.
- **Minhas Aulas é o diário:** lista as aulas de hoje e as já dadas. "Registrar tema" abre uma janela com o tema, as observações, o homework e o Board da aula. A data, o horário e os alunos vêm da Agenda e são mudados lá. Registrar o tema da aula de hoje já a marca como dada.
- Excluir o tema deixa a aula na Agenda (continua dada), só sem tema.

## Minhas Aulas (antes "Conteúdos") + exercícios
- No formulário de Conteúdos, **Homework desta aula** busca no banco de homework (`lib/busca-homework.js`), por título, conteúdo ou nível, e liga até 10 exercícios à aula.
- Fica salvo em `aulas/<id>.homeworks = [{ id, titulo }]`. O título vai junto para o aluno ver o nome sem precisar ler o homework.
- Na página Conteúdos do aluno, cada exercício vira um botão que abre `aluno-homework-fazer.html?id=…`. Rascunhos aparecem marcados para a professora (o aluno não consegue abri-los até serem publicados).


## Homework: refazer só o que errou + salvamento automático
- Ao reabrir um homework, ou tocar em **Refazer só as que errei**, as questões que o aluno acertou no último envio (`entregas.detalhes`, pontos = 1) vêm preenchidas e travadas. As erradas vêm em branco. Há também a opção **Refazer tudo do zero**.
- **Rascunho:** enquanto o aluno responde, as respostas são salvas sozinhas, cerca de 1 segundo depois de cada mudança, em `rascunhos/<hw>_<uid>` e no aparelho. Ao voltar, ele continua de onde parou, mesmo em outro aparelho. Ao enviar, o rascunho é apagado e vira o envio oficial.

## Financeiro (pacotes de aulas)
- Cada aluno compra **pacotes** (`pacotes/<id>`: aulas, valor, início, pago).
- O consumo **não é gravado**: `financeiro-api.js` calcula a partir da Agenda. Cada aula com status **dada** (`realizada`) ou **falta** gasta 1 aula, na ordem das datas, do pacote mais antigo com saldo. Desfazer devolve a aula ao pacote.
- **Aula registrada em Conteúdos sempre entra na Agenda** (`registrarDada`, `origem: "conteudos"`) já como dada. Assim desconta do pacote e aparece nas aulas concluídas do aluno. Excluir o registro em Conteúdos devolve a aula ao pacote.
- **Pacote obrigatório:** registrar em Conteúdos, "Pronto", "Aula dada" e "Faltou" exigem pacote com aula disponível (`alunosSemPacote`). Sem pacote, o registro é bloqueado e aparece um atalho para `prof-financeiro.html?novo=<uid>`. Agendar só avisa.
- Aulas antigas, de antes dessa regra, aparecem como "Não descontada do pacote", com o botão **Descontar do pacote**.
- **Falta / aviso em cima da hora** = conta como dada. **Cancelada** (aviso com antecedência) não consome.
- ### Pix
  - A chave fica em `config/pix` (tela **Chave Pix** no Financeiro), **nunca no código**: o repositório é público.
  - `lib/pix.js` monta o "Pix Copia e Cola" (BR Code do Banco Central, com CRC16) com o valor de cada pacote e desenha o QR Code no aparelho (`vendor/qrcode.js`, MIT). O dinheiro vai direto para a conta da professora.
  - O aluno toca em **Já paguei** (grava só `aviso_pagamento`); a professora confere no banco e toca em **Marcar como pago**. Ela também pode marcar como pago quando o aluno paga por outro meio.
- Pacote não pago, ou aulas dadas além de todos os pacotes, deixam o **aviso de pendência** (cartão logo abaixo da logo) em todas as páginas do aluno (`avisoPendencia`, chamada em `requireRole`).


## Tips, Avisos e sininho
- `posts/<id>` (tipo `tip` ou `aviso`): a professora publica, oculta ou deixa como rascunho; alunos leem só o publicado.
- Tips têm imagem (guardada em `imagens/`, como no homework) e link opcionais. O texto aceita parágrafos, **negrito** e links automáticos (`formatarTexto`).
- Avisos ativos aparecem em destaque na página inicial do aluno.
- **Sininho** (`lib/sininho.js`, instalado por `requireRole` nas páginas do aluno): conta o que foi publicado depois de `perfis/<uid>.notif_lidas_em`. Abrir o sininho marca tudo como lido, valendo em todos os aparelhos.


## Limpar histórico / excluir aluno
- Fica na página de cada aluno (**Meus Alunos → aluno → Zona de cuidado**). Usa `limparHistorico` e `excluirAluno`, em `alunos-api.js`.
- **Limpar histórico:** a professora escolhe homeworks (`entregas`, `resultados`), aulas (`agenda`, `aulas`) e/ou financeiro (`pacotes`). Aulas em grupo não são apagadas: o aluno só sai da lista.
- **Excluir aluno:** apaga tudo isso mais `perfis/<uid>` e o convite. Para confirmar, é preciso digitar o primeiro nome do aluno.
- O login do aluno continua existindo no Firebase Authentication, mas sem perfil ele não entra ("Sua conta não tem perfil"). Se ele for pré-cadastrado de novo, o primeiro acesso reaproveita esse login quando ele usa a mesma senha. Para apagar o login de vez: Firebase → Authentication → Usuários → excluir.


## Rotina da professora
- **Painel "Hoje"** (tela inicial): mostra as aulas do dia com alertas por aluno (sem pacote, última aula do pacote, pagamento pendente, mensalidade em atraso), a confirmação de cada um e os botões Abrir/Usar Board, Entrar na sala, Confirmar e Enviar link (WhatsApp), Encerrar aula.
- **Encerrar aula** (`lib/encerrar-aula.js`): uma janela com presença (dada ou falta), até qual página cada aluno vê no Board, tema, observações e homework. Salvar faz tudo: Agenda (desconta do pacote), Minhas Aulas e Boards. Também abre pela Agenda e por Pendências.
- **Pendências** (`prof-pendencias.html`, com número na tela inicial):
  - aulas que passaram sem presença;
  - pedidos para remarcar;
  - aulas dadas sem tema;
  - Boards ainda abertos;
  - Pix para conferir;
  - pagamentos pendentes;
  - pacotes para renovar;
  - homework para corrigir.
- **WhatsApp semiautomático** (`lib/whats-ui.js`, `lib/rotina-api.js`): o botão abre o WhatsApp com a mensagem pronta. Há três mensagens: aula agendada, pedido de confirmação (com o link `confirmar.html?id=…`) e o link da sala.
- **Confirmação do aluno:** em `confirmar.html` (que volta para a mesma página depois de entrar) ou em Próximas aulas, ele toca "Confirmo" ou "Preciso remarcar". A resposta fica em `agenda.confirmacoes[uid]`.
- **Sala do Teams:** `config/aulas.link_sala`, cadastrada na Agenda. Se a própria aula tiver um link em "Local ou link", ele vale no lugar da sala.
- **Horários de costume:** `rotinas/<uid>` guarda dia, hora e duração. "Agendar as próximas 4 semanas" cria as aulas e não repete as que já existem.
- **Lembretes para o aluno:** pacote na última aula ou acabado; mensalidade a até 5 dias do vencimento.
- **Relatório do mês** (`relatorio.html`): aulas, faltas, temas, Boards e notas dos homeworks. Dá para imprimir ou salvar em PDF e compartilhar. A professora abre pela página do aluno; o aluno, por Minhas Aulas.

## Aluno mensal x por pacote
- No **pré-cadastro**, a professora escolhe a cobrança: **Por pacote** (como antes) ou **Mensal** (valor, dia de vencimento, aulas por mês e a partir de qual mês). Dá para editar o plano no próprio pré-cadastro (✎) e, depois do primeiro acesso, em **Financeiro → Plano**.
- O plano fica no convite (`cobranca`, `mensal_valor`, `mensal_dia`, `mensal_aulas`, `mensal_inicio`). Cada mês pago fica em `mensalidades/<uid>_<AAAA-MM>` (`lib/mensal-api.js`).
- **Mensal:** o Financeiro mostra só se está **em dia** ou **em atraso** (quais meses), o próximo vencimento e as aulas dadas no mês ("1 de 4"). "Marcar dez como pago" registra o mês. O aluno paga por Pix e toca "Já paguei"; se atrasar, vê a faixa "Mensalidade em atraso".
- Aluno mensal **não precisa de pacote**: aula dada, Pronto, Board e Minhas Aulas não pedem pacote para ele.

## Meus Alunos → página do aluno
- **Continuar de onde parou:** mostra o último Board do aluno. Se ele foi concluído com limite de páginas, o botão "Continuar da página N" abre o Board já nessa página (`folha.html?pagina=N`). "Usar em outra aula" abre o Board original.
- **Aulas:** linha do tempo com cada aula da agenda (ou registrada), o tema, os Boards e o homework daquela aula, com a nota do aluno em cada um.

## Página inicial (index.html)
- Apresentação do curso com a caixa de **login sempre à vista**: no computador fica ao lado do título; no celular, logo abaixo. O botão **Entrar** do topo leva até ela e deixa o e-mail pronto para digitar.
- Seções: A teacher (única foto do site), Diferenciais, Modalidades, Metodologia (cartões sem foto), Plataforma, Planos e Contato (WhatsApp com mensagem pronta e e-mail). Estilo em `assets/css/site.css`.
- **Preços** ficam escritos em `index.html`, na seção `#planos`. Para mudar, é só trocar os valores ali.
- No app instalado no celular, a página mostra só o login.

## Boards (PDF → atividade web)
- A professora envia o PDF em **Boards**. A conversão acontece **no navegador dela** (`lib/materiais-api.js` + `vendor/pdfjs`, pdf.js, Apache-2.0):
  - cada página vira uma imagem JPEG de 1600 px, **sem as anotações do PDF**, ou seja, sem o que foi preenchido;
  - as lacunas `____` viram campos de resposta;
  - os links (ex.: vídeo do YouTube) viram botões.
- **O PDF não é guardado.** Ficam só `materiais/<id>` (título, nível, capa) e `materiais/<id>/paginas/pNNN` (imagem, campos, links). Uma página ocupa cerca de 100–400 KB, dentro do limite de 1 MB por documento.
- `lib/lousa.js` mostra as páginas com os campos e as ferramentas: digitar, texto livre, caneta, marca-texto, borracha, desfazer e limpar página. No modo **Ajustar campos**, a professora cria, move, redimensiona e apaga campos, e tudo é salvo sozinho.
- Lacunas que já vêm com a resposta impressa (páginas de gabarito do livro) não viram campos.
- **O original fica sempre em branco**: o modo Testar não grava nada.

## Board do aluno (a cópia do Board para cada aluno, na aula)
- No Board, **Usar em aula** → escolhe uma **aula da agenda** (2 semanas para trás e para frente). Cada aluno da aula ganha um Board em branco (`lib/folhas-api.js`), ligado à aula (`aula` = id na agenda).
- **Pacote obrigatório:** sem pacote ativo para aquela aula, não cria, e mostra o atalho para criar o pacote em Financeiro.
- **Concluir aula** trava o Board para o aluno (fica como gabarito). Se a aula ainda estiver só agendada, ela também é marcada como **dada** na Agenda, o que desconta do pacote. **Reabrir** libera de novo.
- `folhas/<id>` guarda material, aluno, aula, data, hora, `concluida` e `importado`. O que foi escrito e riscado fica em `folhas/<id>/estado/pNNN`, em mapas (`campos`, `textos`, `tracos`).
- **Tempo real** (`folha.html`): cada lado grava só o que mudou (`setDoc` com `merge` + `deleteField`) e escuta o outro (`onSnapshot`).
- **Onde o aluno está:** a página do aluno grava `folhas/<id>/presenca/aluno` (`pagina`, `ativo`, `em`) ao rolar e a cada 25 s. A professora vê "Ana está na página 3", e o número da página fica verde.
- **Celular:** com caneta ou marca-texto, um dedo desenha e dois dedos rolam a página.
- **✓ e ✗:** carimbos verde e vermelho (`selos` no estado da página). A borracha apaga.
- **Tamanho:** A− e A+ (de 60% a 300%), logo depois do lápis. Vale para o texto em que o cursor está e para os próximos textos, traços de caneta e marca-texto (`s` no traço), ✓ e ✗.
- **Setinha** (primeiro botão): clique para selecionar e arraste para mover textos, ✓/✗, traços e imagens. Delete apaga o que está selecionado, e desfazer traz de volta. Os campos continuam aceitando digitação.
- **Camadas:** a página fica no fundo; por cima, as imagens coladas; depois a tinta; e na frente, campos, textos e ✓/✗. Os controles da imagem (mover, × apagar, canto para o tamanho) só aparecem depois de clicar nela, e ficam por cima de tudo. Clicar fora esconde; Delete apaga a imagem selecionada.
- **Tela cheia** (botão ⛶, `lib/apresentacao.js`): uma página por tela, com as mesmas ferramentas, ‹ › e as setas do teclado para trocar de página, e Esc para sair. No iPhone, onde o navegador não permite tela cheia, a página ocupa a tela toda.
- **Colar imagem (professora):** Ctrl+V ou o botão de imagem cola o print ou a figura copiada na página que está na tela. No celular, o botão abre a galeria. A imagem é reduzida para até 1000 px e fica em `folhas/<id>/imagens/<id>`. Arrastar move, o canto muda o tamanho, e × ou a borracha apagam.
- **Concluir aula → até qual página o aluno vê** (`liberado_ate`). As páginas seguintes ficam escondidas para o aluno ("A teacher libera a continuação na próxima aula"). "Aluno vê até a página X · alterar" muda o limite sem reabrir. Reabrir libera todas.
- **Importar PDF preenchido:** para guardar gabaritos antigos. A professora escolhe o aluno e a aula (ou uma data, se a aula não estiver na agenda). As anotações do PDF viram o Board concluído do aluno:
  - texto digitado em cima de uma lacuna vira a resposta do campo; o resto vira texto livre;
  - caneta vira traço; marca-texto vira marca-texto.
- **Onde aparece:**
  - Boards → "Boards dos alunos";
  - Agenda → na aula, "Boards desta aula" e "Usar um Board nesta aula";
  - Minhas Aulas (professora e aluno);
  - para o aluno: Meus Boards, "Abrir meu Board" em Próximas aulas e no sininho ("Board novo").
- **Exclusão:** excluir um Board apaga os Boards dos alunos feitos com ele. Limpar as aulas de um aluno (ou excluí-lo) apaga os Boards dele.

## Endereço do site
**https://ispeakbyisabella.com.br**: domínio no Registro.br apontando para o GitHub Pages.
- Zona DNS (Registro.br, modo avançado): 4 entradas **A** para `185.199.108.153`, `185.199.109.153`, `185.199.110.153` e `185.199.111.153`, mais um **CNAME** de `www` para `isabellamrlima-max.github.io`.
- GitHub → *Settings → Pages*: **Custom domain** = `ispeakbyisabella.com.br`, com **Enforce HTTPS** marcado.
- O endereço antigo (`isabellamrlima-max.github.io/plataforma-ingles/`) redireciona sozinho para o novo.

## Organização das pastas

```
plataforma-ingles/
├── index.html                  Login · primeiro acesso · esqueci a senha
├── configurar.html             Configuração inicial (cadastro da professora, uma vez só)
├── perfil.html                 Meu perfil (aluno e professora)
│
├── aluno.html                  Área do aluno (início)
├── aluno-homework.html         Escolher homework por nível e conteúdo
├── aluno-agenda.html           Minhas aulas: próximas aulas, link, salvar no calendário
├── aluno-tips.html             Tips (mini blog) e Avisos da professora
├── aluno-financeiro.html       Meu pacote: aulas restantes, pagamento, histórico
├── aluno-conteudos.html        Aulas que o aluno teve (tema, data, observações)
├── aluno-homework-fazer.html   Fazer o homework e ver a nota
│
├── professora.html             Área da professora (início)
├── prof-alunos.html            Meus Alunos (lista, nível, desempenho)
├── prof-aluno.html             Um aluno: tentativas, acertos e erros
├── prof-agenda.html            Agenda semanal: agendar, remarcar, cancelar, copiar semana
├── prof-materiais.html         Materiais: enviar PDF → vira atividade web
├── prof-material.html          Um material: testar (caneta, texto, marca-texto) e ajustar campos
├── prof-tips.html              Publicar Tips e Avisos (texto, imagem, link, rascunho)
├── prof-financeiro.html        Pacotes de aulas por aluno, pagamentos, a receber
├── prof-conteudos.html         Conteúdos: registrar aulas dadas e filtrar por aluno
├── prof-convites.html          Pré-cadastro de alunos
├── prof-homework.html          Banco de homework (lista)
├── prof-homework-editor.html   Criar / editar homework e questões
│
├── assets/
│   ├── css/
│   │   ├── brand.css           ← cores e fontes da marca (mude a marca só aqui)
│   │   └── app.css             estilos das telas
│   ├── fonts/                  Bodoni Moda e Jost (hospedadas no site)
│   ├── icons/
│   │   ├── sprite.svg          todos os ícones do site
│   │   └── *.png               ícone do app (monograma IS)
│   └── js/
│       ├── config.js           ← dados do Firebase (firebaseConfig)
│       ├── lib/
│       │   ├── firebase.js     conexão com o Firebase (único lugar que o carrega)
│       │   ├── core.js         login, perfil, avisos (todas as páginas)
│       │   ├── convites-api.js pré-cadastro e criação de conta
│       │   ├── aluno-novo.js   passo a passo do aluno novo (convite no WhatsApp e o que falta)
│       │   ├── alunos-api.js   desempenho dos alunos (área da professora)
│       │   ├── homework-api.js leitura e gravação de homework
│       │   ├── importar.js     importar homework de arquivo .json
│       │   └── questoes.js     motor dos 7 tipos de questão
│       └── pages/              um arquivo por página (mesmo nome do .html)
│
├── firebase/
│   └── firestore.rules         regras de segurança do banco
│
├── .github/workflows/publicar.yml  publica o site em ~20 s a cada envio
├── manifest.webmanifest        dados do app (nome, ícone, cores)
├── sw.js                       faz o site funcionar como app / offline
└── .nojekyll                   avisa o GitHub Pages para publicar tudo como está
```

**Regras para manter organizado**
- Cada página nova = um `.html` na raiz + um `.js` com o mesmo nome em `assets/js/pages/`.
- Páginas só da professora começam com `prof-`; só do aluno, com `aluno-`.
- Tudo que fala com o Firebase fica em `assets/js/lib/` (as páginas não usam o Firebase direto).
- Cores e fontes só em `brand.css`. Ícones novos só em `sprite.svg`.
- Mudou as regras? Atualize `firebase/firestore.rules` **e** cole de novo no console do Firebase.
- Não é preciso mudar número de versão: a publicação roda `scripts/versao.mjs`, que calcula a impressão digital de cada arquivo e escreve em `sw.js` e `versao.json`. Arquivo novo entra sozinho na lista.

## Configuração do Firebase (passo a passo)

1. **Criar o projeto:** [console.firebase.google.com](https://console.firebase.google.com) → *Criar um projeto* → nome `ispeak` → pode desligar o Google Analytics → *Criar*.
2. **Login por e-mail:** menu *Criação* (Build) → **Authentication** → *Vamos começar* → **E-mail/senha** → ativar só a primeira chave → *Salvar*.
3. **Banco de dados:** *Criação* → **Firestore Database** → *Criar banco de dados* → local **southamerica-east1 (São Paulo)** → **modo de produção** → *Criar*.
4. **Regras de segurança:** ainda no Firestore, aba **Regras** → apague o que estiver lá → cole todo o conteúdo de `firebase/firestore.rules` → **Publicar**.
5. **Dados do site:** ⚙️ *Configurações do projeto* → *Geral* → em *Seus apps*, clique no ícone **`</>`** (Web) → apelido `ispeak-site` → **não** marque Firebase Hosting → *Registrar app*. Copie os valores de `firebaseConfig` para `assets/js/config.js`.
6. **Endereço autorizado:** *Authentication* → *Configurações* → **Domínios autorizados** → *Adicionar domínio* → `ispeakbyisabella.com.br`, `www.ispeakbyisabella.com.br` e `isabellamrlima-max.github.io`.
7. **E-mails em português:** *Authentication* → *Modelos* → ícone de idioma → **Português (Brasil)**.
8. **Publicar e cadastrar a professora:** suba os arquivos no GitHub, abra `…/configurar.html`, informe e-mail e nascimento da professora. Depois: login → **Primeiro acesso** com os mesmos dados.
   ⚠️ Faça isso logo depois de publicar: a página só funciona uma vez.

## Como funciona o acesso

- A **professora** é cadastrada uma única vez em `configurar.html` e ativa a conta em "Primeiro acesso".
- Ela cadastra os **alunos** em *Pré-cadastrar aluno* (e-mail + nascimento + nível).
- O convite vai pelo WhatsApp com o link `…/#primeiro-acesso` (já abre na tela certa).
- O aluno usa "Primeiro acesso", confirma esses dados e cria a senha.
- Depois disso, *Pendências → Aluno novo* mostra o que falta: nível, pacote e primeira aula.
- O banco só aceita criar um perfil que bata com um convite livre, e só a professora vê a lista de convites.

## Níveis

- Cada aluno faz homework do **nível dele e dos anteriores** (Básico → Iniciante e Básico; Intermediário → Iniciante, Básico e Intermediário…).
- Aluno **sem nível** definido vê todos os homeworks.
- O nível vem do pré-cadastro e pode ser trocado em **Meus Alunos → aluno → Nível**.
- A regra também está no banco (`firestore.rules`): o aluno não consegue abrir homework acima do nível dele nem pelo endereço.

## Homework

- **Tipos de questão:** múltipla escolha, completar frase, marcar figura, associar, verdadeiro ou falso, ordenar palavras e resposta escrita.
- **Completar frase:** a resposta vai entre colchetes — `I [wake up] at 7.` Mais de uma resposta aceita: `[don't|do not]`.
- **Gabarito protegido:** fica separado das questões. O aluno só consegue ler depois de enviar as respostas.
- **Nota:** de 0 a 10, só com as questões automáticas (completar e associar valem pontos parciais). Resposta escrita fica "aguardando correção da professora". Todas as respostas enviadas ficam guardadas.
- **Imagens e fotos:** são reduzidas e guardadas dentro do próprio banco (sem Cloud Storage, que hoje exige plano pago).

## Importar homework pronto

Na página **Homework** da professora, o botão **Importar** lê um arquivo `.json` com um ou vários homeworks.
Antes de gravar, mostra cada homework, quantas questões tem e qualquer erro (questão por questão). Tudo entra como **rascunho**: revise no editor e publique.
O formato do arquivo está explicado no topo de `assets/js/lib/importar.js`.

## Limites do plano gratuito (Spark)

Por dia: 50 mil leituras, 20 mil gravações, 20 mil exclusões. Total: 1 GB de dados. Para uma turma de professora particular, sobra muito. O Firebase **não pausa** o projeto por falta de uso.

## Atualização rápida do site

- **Publicação:** cada envio para o GitHub é publicado em cerca de 20 segundos (acompanhe na aba *Actions* → *Publicar site*).

- O app abre com a **cópia guardada no aparelho**. Ao abrir, ao voltar para ele e a cada 10 minutos, confere `versao.json`; se há versão nova, baixa **só os arquivos que mudaram** e **atualiza sozinho** (ou mostra o aviso “Atualizar”, se a pessoa estiver escrevendo). No Board e na aula ao vivo nunca recarrega no meio: a próxima página já abre na nova. Emergência: qualquer página com `?atualizar=1`.
- Se a pessoa estiver **digitando** ou no meio de um **homework / editor não salvo**, aparece o aviso *“Nova versão do ISpeak disponível — Atualizar”*, para não perder nada.
- **Perfil → Atualizar o app**: força a atualização na hora.
- **Link de emergência:** qualquer página com `?atualizar=1` no fim (ex.: `…/plataforma-ingles/?atualizar=1`) apaga as cópias guardadas e carrega a versão nova.

## Instalar como app

- `lib/instalar.js` identifica o aparelho e mostra um convite no login e nas páginas iniciais:
  - **iPhone/iPad:** passo a passo (Compartilhar → *Adicionar à Tela de Início*). A Apple não permite um botão de instalar.
  - **Android (Chrome):** botão **Instalar app**. O aviso do navegador (`beforeinstallprompt`) é guardado cedo em `core.js`.
  - **Navegador interno** (WhatsApp, Instagram): pede para abrir no Safari ou no Chrome.
- Não aparece mais para quem já instalou: ao abrir pelo app, grava `perfis/<uid>.app_instalado = true`, que vale em todos os navegadores da conta. "Agora não" esconde por 7 dias; o botão **Instalar o app** do Perfil mostra de novo.

## Testar no computador

Na pasta do projeto: `python3 -m http.server 8000` → abrir `http://localhost:8000`.
Com `config.js` vazio, o site abre em **modo demonstração** (botões para ver as duas áreas).
