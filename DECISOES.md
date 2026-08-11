# DECISÕES — Trabalho 1

Sistema de controle de empréstimo de equipamentos de laboratório.

Referências de código citadas neste documento apontam para `server.js` (regras e API),
`public/app.js` (interface) e `testes.js` (verificação automatizada).

---

## 1. Decisões assumidas

### 1.1 Identificação do aluno
O pedido não especifica como um aluno é identificado. Assumimos que cada aluno possui uma matrícula única, verificada no cadastro.

Se o cliente esperasse identificar alunos por CPF, o impacto seria: trocar o campo verificado em `POST /api/alunos` (bloco `MATRICULA_DUPLICADA` em `server.js`), acrescentar validação de dígito verificador, alterar o formulário `#student-form` em `public/index.html` e migrar os registros já gravados em `data/db.json`, que não possuem esse campo — alunos existentes ficariam sem chave até serem recadastrados.

### 1.2 Identificação do equipamento
O pedido não especifica como um equipamento é identificado. Assumimos um código patrimonial único por equipamento.

Se o cliente esperasse identificar por número de série do fabricante, o impacto seria: renomear o campo `patrimonio` em todos os registros de `data/db.json`, alterar a verificação `PATRIMONIO_DUPLICADO` e as colunas exibidas em `renderEquipment` e `renderLoans`. Equipamentos sem número de série cadastrado não poderiam mais ser emprestados até o dado ser preenchido.

### 1.3 Um equipamento físico possui apenas um empréstimo ativo
O pedido diz que o aluno pega o equipamento e devolve depois, mas não diz se o mesmo equipamento pode estar com mais de um aluno. Assumimos no máximo um empréstimo ativo por equipamento.

Se o cliente esperasse compartilhamento simultâneo, o impacto seria: remover a verificação `equipamentoEmprestado` do fluxo de criação, remover o filtro `disponivel` do `GET /api/dashboard` e definir um novo significado para "o que está emprestado e para quem" — a resposta deixaria de ser um aluno e passaria a ser uma lista, alterando a tabela de empréstimos ativos.

### 1.4 Um aluno pode possuir vários equipamentos ao mesmo tempo
O pedido não informa limite por aluno. Assumimos que não há limite, desde que o aluno não tenha pendência.

Se o cliente esperasse um teto (por exemplo dois por aluno), o impacto seria: acrescentar contagem de empréstimos ativos do aluno antes da criação e um novo código de recusa (`LIMITE_EXCEDIDO`). Empréstimos já gravados acima do teto continuariam válidos, e seria preciso decidir se eles bloqueiam devoluções ou apenas novos empréstimos.

### 1.5 Pendência significa devolução atrasada
O pedido afirma que aluno com pendência não pode pegar mais nada, mas não define pendência. Assumimos que pendência é possuir ao menos um empréstimo ativo com `dataPrevista` anterior à data atual — função `alunoTemPendencia`.

Se o cliente também considerasse dano, perda ou multa, o impacto seria: criar campos de estado no empréstimo (por exemplo `situacao: devolvido | perdido | danificado`), alterar `alunoTemPendencia` para consultar esses estados e acrescentar uma tela de baixa que registre o motivo — hoje a devolução é um único botão sem motivo.

### 1.6 Não há multa por atraso
O pedido pede relatório de atrasos e não menciona multa. Assumimos que o sistema apenas registra e exibe o atraso em dias (`diasAtraso`).

Se o cliente esperasse multa, o impacto seria: definir valor por dia, guardar o valor devido por empréstimo, registrar pagamentos como entidade nova e incluir a dívida em `alunoTemPendencia`. O relatório de atrasos passaria a somar valores, e empréstimos já devolvidos precisariam ser reprocessados para cobrar retroativamente.

### 1.7 A data prevista de devolução é informada por quem registra
O pedido não informa como o prazo é definido. Assumimos que o operador informa a data prevista, obrigatória.

Se o cliente esperasse prazo fixo da instituição, o impacto seria: remover o campo do formulário, calcular a data no servidor durante a criação do empréstimo e decidir o comportamento de empréstimos já gravados com prazos diferentes do padrão — eles ficariam inconsistentes com a nova regra.

### 1.8 A data prevista não pode ser anterior à data atual
O pedido não define comportamento para data inválida. Assumimos que a data prevista deve ser igual ou posterior ao dia do registro; caso contrário a operação é recusada com `DATA_RETROATIVA`.

Se o cliente precisasse registrar empréstimos antigos ainda em aberto (carga inicial do acervo), o impacto seria: remover essa validação e acrescentar o campo `dataEmprestimo` ao formulário, hoje sempre preenchido com a data atual. Empréstimos importados já nasceriam atrasados e bloqueariam os alunos imediatamente.

### 1.9 Cada cadastro representa uma unidade física, não um estoque
O pedido fala em equipamentos sem mencionar quantidade. Assumimos uma unidade por cadastro, portanto não existe empréstimo de quantidade zero ou maior que um.

Se o cliente esperasse estoque por modelo, o impacto seria: acrescentar `quantidadeTotal` e `quantidadeDisponivel` ao equipamento, trocar a verificação booleana `equipamentoEmprestado` por comparação numérica, tratar o caso de estoque zero como recusa própria e registrar quantidade em cada empréstimo. A devolução deixaria de liberar "o" equipamento e passaria a devolver unidades.

### 1.10 Devolução é uma operação única e definitiva
O pedido não diz o que acontece se a devolução for registrada duas vezes. Assumimos que empréstimo já devolvido recusa nova devolução com `DEVOLUCAO_JA_REGISTRADA`.

Se o cliente esperasse corrigir devoluções lançadas por engano, o impacto seria: criar uma operação de estorno que limpe `dataDevolucao`, e decidir o que fazer quando o equipamento já foi emprestado a outro aluno nesse intervalo — hoje o estorno criaria dois empréstimos ativos do mesmo equipamento, situação que a regra 1.3 proíbe.

### 1.11 Empréstimos não são apagados após a devolução
O pedido exige controle de empréstimos e devoluções. Assumimos que o registro permanece em `data/db.json` com `dataDevolucao` preenchida.

Se o cliente esperasse expurgo periódico, o impacto seria: acrescentar rotina de exclusão e aceitar que o histórico do aluno desapareça — a decisão 1.5 depende do histórico apenas para empréstimos abertos, então o bloqueio continuaria funcionando, mas a apuração de reincidência ficaria impossível.

### 1.12 Equipamento já emprestado é recusado, sem fila
O pedido não explica o que fazer quando alguém tenta pegar equipamento já emprestado. Assumimos recusa imediata com `EQUIPAMENTO_INDISPONIVEL` e nenhum registro criado.

Se o cliente esperasse reserva ou fila de espera, o impacto seria: criar entidade de reserva com prioridade e validade, alterar a devolução para notificar o próximo da fila e impedir que o balcão empreste a quem não é o primeiro. A interface passaria a ter dois fluxos distintos onde hoje existe um botão.

### 1.13 Equipamento pode ser inativado e reativado
O pedido não menciona equipamentos fora de circulação. Assumimos o campo `ativo`, alterável por `PATCH /api/equipamentos/:id`, e que apenas equipamento ativo pode ser emprestado (`EQUIPAMENTO_INATIVO`).

Se o cliente não quisesse esse estado, o impacto seria: remover o campo, a rota, a coluna de situação e o botão em `renderEquipment`. Ver também a seção 4.1: esta foi uma decisão originada da ferramenta de IA, e não do pedido.

### 1.14 Equipamento emprestado não pode ser inativado
O pedido não trata do conflito entre inativar e emprestar. Assumimos que a inativação é recusada enquanto houver empréstimo ativo (`EQUIPAMENTO_EMPRESTADO`), para que a devolução nunca fique bloqueada.

Se o cliente esperasse inativar imediatamente um equipamento perdido em poder do aluno, o impacto seria: permitir a inativação com empréstimo aberto e decidir se esse empréstimo continua contando como pendência do aluno indefinidamente — hoje contaria, e o aluno ficaria bloqueado para sempre sem meio de regularizar.

### 1.15 Aluno ou equipamento inexistente causa recusa, sem cadastro implícito
O pedido pressupõe que aluno e equipamento existem. Assumimos recusa com `ALUNO_NAO_ENCONTRADO` ou `EQUIPAMENTO_NAO_ENCONTRADO` e nenhum registro parcial.

Se o cliente esperasse cadastrar durante o empréstimo, o impacto seria: transformar a criação do empréstimo em operação composta que grava três entidades, e definir o que acontece se o empréstimo for recusado depois do cadastro — hoje não existe rollback, então o aluno ficaria cadastrado sem empréstimo.

### 1.16 Requisições de escrita são atendidas uma por vez
O pedido não trata de dois operadores simultâneos. Assumimos serialização: as requisições de API entram em uma fila (`serialize` em `server.js`), de modo que ler o banco, validar e gravar nunca se intercala com outra requisição. Dois pedidos simultâneos do mesmo equipamento resultam em um `201` e um `409 EQUIPAMENTO_INDISPONIVEL` — verificado em `testes.js`, bloco "Concorrência".

Se o cliente precisasse de vários operadores em máquinas diferentes com alto volume, o impacto seria: trocar o arquivo JSON por banco transacional e substituir a fila por transação com restrição de unicidade sobre "empréstimo ativo por equipamento". A fila atual protege um único processo; dois processos apontando para o mesmo arquivo voltariam a perder gravações.

### 1.17 Requisição repetida não é idempotente
O pedido não informa o que acontece quando a mesma solicitação chega duas vezes. Assumimos que a segunda tentativa encontra o equipamento indisponível e é recusada — não existe reconhecimento de repetição.

Se o cliente esperasse idempotência (duplo clique, reenvio de rede), o impacto seria: exigir um identificador de operação enviado pelo cliente, armazená-lo junto ao empréstimo e devolver o mesmo `201` original quando o identificador se repetir. Sem isso, um reenvio após sucesso sempre produz erro visível ao operador.

### 1.18 O relatório de atrasos mostra apenas empréstimos ainda abertos
O pedido pede relatório dos atrasos sem definir o recorte. Assumimos apenas empréstimos ativos cuja data prevista já passou, com o número de dias de atraso.

Se o cliente esperasse histórico de atrasos já resolvidos, o impacto seria: incluir empréstimos devolvidos comparando `dataDevolucao` com `dataPrevista` em vez da data atual, e separar o relatório em duas seções — o número exibido hoje ("dias de atraso") mudaria de significado entre as linhas abertas e as encerradas.

### 1.19 O atraso é medido pela data local do servidor
O pedido não especifica qual relógio determina o atraso. Assumimos a data local da máquina que executa o servidor (função `today`).

Se o cliente esperasse fuso fixo da instituição ou data oficial de outro sistema, o impacto seria: parametrizar o fuso e recalcular `isLate` e `diasAtraso`. O efeito é observável: usar UTC em vez da data local faria o sistema considerar o dia seguinte a partir das 21h no horário de Brasília, marcando como atrasados empréstimos que ainda estão no prazo.

### 1.20 Não há autenticação nem perfis de acesso
O pedido menciona aluno e técnico, mas não exige login. Assumimos operação sem autenticação, com o sistema usado no balcão pelo técnico.

Se o cliente esperasse acesso do próprio aluno, o impacto seria: acrescentar autenticação, sessão e autorização por rota, além de separar as telas — hoje qualquer pessoa com acesso à página pode cadastrar, emprestar, devolver e inativar equipamentos. Enquanto isso não existir, o sistema não deve ser publicado fora da rede do laboratório.

### 1.21 Data é aceita apenas no formato AAAA-MM-DD e precisa existir no calendário
O pedido não trata de erro de digitação na data. Assumimos validação de formato e de existência: `"amanha"` e `"2026-02-30"` são recusados com `DATA_INVALIDA`.

Se o cliente esperasse digitação livre em formato brasileiro, o impacto seria: converter `DD/MM/AAAA` na entrada e na exibição, e decidir o comportamento para anos com dois dígitos. Sem essa validação, uma data não reconhecida é comparada como texto e passa pela regra 1.8 sem ser detectada.

### 1.22 A pendência do aluno é verificada antes da disponibilidade do equipamento
O pedido não define qual recusa prevalece quando o aluno está bloqueado e o equipamento também está emprestado. Assumimos que `PENDENCIA` tem precedência, para que o motivo apresentado ao operador seja sempre o do aluno.

Se o cliente esperasse a ordem inversa, o impacto seria: trocar a ordem dos dois blocos na criação do empréstimo. A mudança altera o código devolvido em um caso concreto e, portanto, invalidaria o critério de aceite 2 se ele fosse executado com um equipamento já emprestado.

### 1.23 Matrícula e patrimônio são comparados sem espaços e sem diferenciar maiúsculas
O pedido não trata de variação de digitação. Assumimos que `"MULT-001"`, `"mult-001"` e `" MULT-001 "` são o mesmo código, e o valor é gravado como digitado (após remoção de espaços nas pontas).

Se o cliente usasse códigos em que a caixa distingue itens diferentes, o impacto seria: remover a normalização em `sameKey` e aceitar que o acervo passe a conter pares quase idênticos, indistinguíveis na lista de seleção do empréstimo.

### 1.24 Textos são limitados a 120 caracteres
O pedido não define tamanho de campo. Assumimos limite de 120 caracteres para nome, matrícula e patrimônio, com recusa `DADOS_INVALIDOS`.

Se o cliente precisasse de descrições longas, o impacto seria: elevar o limite e revisar a exibição em tabela, que hoje quebra em duas linhas e assume valores curtos. Sem limite algum, um único registro pode inflar `data/db.json` e degradar toda leitura, já que o arquivo é lido inteiro a cada requisição.

### 1.25 Erro do operador não gera erro interno
O pedido não trata de entradas malformadas. Assumimos que corpo inválido responde `400 JSON_INVALIDO`, corpo acima de 1 MB responde `413 PAYLOAD_MUITO_GRANDE`, e `500 ERRO_INTERNO` fica reservado para falha do próprio sistema.

Se o cliente monitorasse os erros do servidor, o impacto seria nenhum agora, mas na versão anterior deste código todo JSON malformado era contabilizado como falha interna — o alarme dispararia por erro de digitação de operador.

### 1.26 Dados digitados pelo operador são escapados antes de ir para a tela
O pedido não trata de conteúdo dos nomes. Assumimos escape de HTML na exibição (`escapeHtml` em `public/app.js`), porque nome e patrimônio são inseridos na página via `innerHTML`.

Se o cliente quisesse formatação nos nomes, o impacto seria: permitir um conjunto restrito de marcação e sanitizar o restante. Sem escape, cadastrar um aluno chamado `<img src=x onerror=alert(1)>` executa código na máquina do técnico a cada abertura do sistema.

### 1.27 A gravação do banco é feita por arquivo temporário renomeado
O pedido não trata de falha de energia ou encerramento abrupto. Assumimos escrita em `db.json.tmp` seguida de `rename`, operação atômica no sistema de arquivos.

Se o cliente aceitasse o risco, o impacto seria: voltar à gravação direta, na qual uma interrupção no meio da escrita deixa `data/db.json` truncado — o sistema não sobe mais, pois `readDb` falha ao interpretar o arquivo, e todo o acervo precisa ser digitado novamente.

### 1.28 Não existe exclusão nem edição de alunos e equipamentos
O pedido não menciona correção de cadastro. Assumimos apenas inclusão, além da inativação de equipamentos.

Se o cliente esperasse excluir registros, o impacto seria: decidir o destino dos empréstimos que apontam para o registro excluído. O sistema já prevê o caso na exibição (`"Aluno removido"` em `decorateLoans`), mas a regra de pendência deixaria de encontrar o aluno e o bloqueio por atraso pararia de funcionar para ele.

### 1.29 Devolução é sempre registrada na data atual
O pedido não informa se a devolução pode ser lançada com atraso administrativo. Assumimos que `dataDevolucao` recebe a data atual do servidor, sem campo editável.

Se o cliente esperasse informar a data real de entrega, o impacto seria: acrescentar o campo, validar que ele não é anterior ao empréstimo nem posterior a hoje, e revisar a regra 1.18 — um equipamento entregue na sexta e lançado na segunda aparece hoje como três dias mais atrasado do que foi.

### 1.30 O sistema é entregue com dados de demonstração
O pedido não menciona carga inicial. Assumimos que a primeira execução cria três alunos e três equipamentos de exemplo, para que o sistema possa ser conferido em outra máquina sem digitação prévia.

Se o cliente instalasse isso em produção, o impacto seria: os registros fictícios entrariam no acervo real e precisariam ser excluídos — o que a decisão 1.28 não permite. Ver seção 4.2.

---

## 2. Perguntas ao cliente

### Pergunta 1 — O que exatamente caracteriza uma pendência?

**Resposta plausível A: apenas empréstimo com prazo vencido.**
Impacto: a regra atual permanece. `alunoTemPendencia` continua consultando somente `dataPrevista` e `dataDevolucao`.

**Resposta plausível B: também equipamento perdido ou danificado.**
Impacto: o empréstimo passa a ter estado de encerramento (`devolvido`, `perdido`, `danificado`) em vez do campo `dataDevolucao` isolado; a devolução deixa de ser um botão e passa a exigir a escolha do motivo; `alunoTemPendencia` consulta o novo estado. Um aluno com equipamento perdido ficaria bloqueado permanentemente, então seria preciso definir também como se dá a baixa da pendência.

**Resposta plausível C: também multa não paga.**
Impacto: entra controle de valores e pagamentos, e o bloqueio passa a depender de um saldo. O relatório de atrasos ganha coluna de valor e o técnico passa a operar dinheiro, o que exige registro de quem recebeu — ou seja, arrasta junto a autenticação descartada na decisão 1.20.

Esta é a pergunta de maior impacto porque "aluno com pendência não pode pegar mais nada" é a única regra de negócio explícita do pedido, e o termo central dela não está definido.

### Pergunta 2 — Cada cadastro é uma unidade física ou um modelo com várias unidades?

**Resposta plausível A: uma unidade física por cadastro.**
Impacto: a estrutura atual é adequada. Disponibilidade é booleana e o empréstimo aponta para o equipamento exato que saiu do laboratório.

**Resposta plausível B: um cadastro representa várias unidades iguais.**
Impacto: equipamento ganha `quantidadeTotal` e `quantidadeDisponivel`; o empréstimo passa a registrar quantidade; a devolução devolve unidades; a regra 1.3 deixa de existir e o caso "quantidade zero" vira uma recusa nova. O relatório muda de sentido: deixa de responder "qual aparelho está com quem" e passa a responder "quantos faltam", que é justamente o que o pedido diz não querer ("não queremos que os equipamentos sumam" pressupõe rastrear a peça).

### Pergunta 3 — O prazo de devolução é definido pelo operador ou é fixo da instituição?

**Resposta plausível A: o operador informa a data caso a caso.**
Impacto: implementação atual. O campo permanece obrigatório no formulário.

**Resposta plausível B: prazo fixo (por exemplo 7 dias corridos).**
Impacto: o campo sai da tela, a data passa a ser calculada no servidor e o operador perde a capacidade de conceder prazos diferentes — o que muda quem responde pelo atraso. Também é preciso decidir se o prazo conta dias corridos ou dias letivos; com dias letivos, entra um calendário acadêmico como nova fonte de dados.

**Resposta plausível C: prazo por categoria de equipamento.**
Impacto: equipamento ganha categoria, e o cálculo do prazo consulta uma tabela de prazos por categoria. Todos os equipamentos já cadastrados precisariam ser classificados antes que a regra pudesse ser aplicada.

---

## 3. Critérios de aceite

Os três critérios abaixo são executáveis por outra dupla, do zero, em qualquer máquina com Node.js 18+.

**Preparação comum (uma vez):** com o repositório na máquina, apague a pasta `data/` se existir, execute `npm start` e abra `http://localhost:3000`. A primeira execução cria os alunos `20260001 — Ana Souza`, `20260002 — Bruno Lima`, `20260003 — Carla Mendes` e os equipamentos `NOTE-001`, `OSC-001`, `PROJ-001`.

### Critério 1 — Empréstimo válido cria registro e retira o equipamento da lista de disponíveis

**Entrada:** na tela, selecionar aluno `20260001`, equipamento `NOTE-001`, data prevista igual ao dia seguinte à data atual, e clicar em `Registrar empréstimo`.

**Resultado esperado:** o servidor responde `201`; a linha `NOTE-001 / 20260001` passa a constar em `Empréstimos ativos` com situação `No prazo`; `NOTE-001` aparece como `Emprestado` na tabela `Equipamentos` e deixa de constar na lista de seleção do formulário de empréstimo.

**Mesmo critério pela API:**
```bash
curl -s -X POST http://localhost:3000/api/emprestimos \
  -H "Content-Type: application/json" \
  -d '{"alunoId":"a1","equipamentoId":"e1","dataPrevista":"2099-01-01"}' -w "\n%{http_code}\n"
```
Resposta esperada: corpo com `"dataDevolucao": null` e status `201`. Repetindo o mesmo comando: status `409` e corpo com `"code":"EQUIPAMENTO_INDISPONIVEL"`.

### Critério 2 — Aluno com devolução vencida recebe recusa `PENDENCIA` e nenhum empréstimo é criado

**Entrada:** partindo do critério 1 já executado, encerre o servidor, abra `data/db.json`, troque o valor de `dataPrevista` do empréstimo do aluno `a1` por uma data um dia anterior à data atual, salve e execute `npm start` novamente. Em seguida, na tela, selecione o aluno `20260001`, o equipamento `OSC-001`, qualquer data futura e clique em `Registrar empréstimo`.

**Resultado esperado:** o servidor responde `409` com `"code":"PENDENCIA"`; a mensagem `Aluno possui devolução atrasada. (PENDENCIA)` aparece abaixo do formulário; a tabela `Empréstimos ativos` continua com exatamente uma linha; `OSC-001` permanece como `Disponível`; e o arquivo `data/db.json` continua com o mesmo número de itens em `emprestimos`.

**Mesmo critério pela API:**
```bash
curl -s -X POST http://localhost:3000/api/emprestimos \
  -H "Content-Type: application/json" \
  -d '{"alunoId":"a1","equipamentoId":"e2","dataPrevista":"2099-01-01"}' -w "\n%{http_code}\n"
```
Resposta esperada: `{"code":"PENDENCIA","message":"Aluno possui devolução atrasada."}` e status `409`.

### Critério 3 — A devolução remove o atraso do relatório e libera o equipamento

**Entrada:** partindo do critério 2 (aluno `20260001` com `NOTE-001` atrasado), clique em `Devolver` na linha de `NOTE-001` na tabela `Empréstimos ativos`.

**Resultado esperado:** o servidor responde `200` com `dataDevolucao` preenchida com a data atual; a linha some de `Empréstimos ativos` e de `Atrasos`; o contador `ATRASOS` passa a `0`; `NOTE-001` volta a `Disponível`; e um novo empréstimo de `OSC-001` para o aluno `20260001`, que era recusado no critério 2, passa a ser aceito com `201`. Clicar em `Devolver` duas vezes para o mesmo empréstimo produz `409` com `"code":"DEVOLUCAO_JA_REGISTRADA"`.

### Verificação automatizada

Os três critérios, junto de outros 46 casos (data inexistente no calendário, JSON malformado, patrimônio repetido, inativação de equipamento emprestado, dois pedidos simultâneos do mesmo equipamento, travessia de diretório), são executados por:

```bash
npm test
```

O comando sobe o servidor em porta e diretório de dados próprios, não altera `data/db.json`, e termina com `49 passaram, 0 falharam`.

---

## 4. Decisões da ferramenta de IA

### 4.1 O campo `ativo` em equipamentos
A ferramenta criou o campo `ativo` no cadastro de equipamentos e a validação que impede emprestar equipamento inativo (`EQUIPAMENTO_INATIVO` em `server.js`). Isso não foi pedido: o texto do cliente não menciona equipamento em manutenção ou fora de circulação.

É plausível porque laboratório tem equipamento quebrado, e emprestar um aparelho em manutenção é um erro caro.

Pode ser inadequado porque cria um segundo conceito de indisponibilidade convivendo com o primeiro: o equipamento pode estar indisponível por estar emprestado ou por estar inativo, e o técnico precisa entender a diferença entre `EQUIPAMENTO_INDISPONIVEL` e `EQUIPAMENTO_INATIVO` para saber o que fazer. Se o cliente quisesse apenas "o que está emprestado e para quem", o campo é ruído. Removê-lo custa: apagar o campo dos registros, a rota `PATCH /api/equipamentos/:id`, a validação, a coluna de situação e o botão de inativar.

Agravante: na versão anterior deste código o campo era gravado e validado, mas **nenhuma rota ou tela permitia alterá-lo**. A regra existia e era inalcançável — todo equipamento nascia ativo e assim permanecia. A decisão da ferramenta foi tomada pela metade e só foi percebida na releitura.

### 4.2 Dados de demonstração criados automaticamente
A ferramenta fez `ensureDatabase` popular três alunos e três equipamentos fictícios quando `data/db.json` não existe.

É plausível porque permite abrir o sistema em outra máquina e conferir o funcionamento sem digitar nada — inclusive é o que torna os critérios de aceite acima reproduzíveis.

Pode ser inadequado porque não há distinção entre carga de demonstração e uso real: em produção, "Ana Souza" e "Notebook Dell" entram no acervo e, pela decisão 1.28, não existe como excluí-los. O correto para uso real seria um comando explícito de carga inicial, separado da subida do servidor.

### 4.3 Prazo padrão de 7 dias preenchido no formulário
A ferramenta preencheu o campo de data prevista com a data atual mais sete dias (`resetDueDate` em `public/app.js`). O pedido não menciona prazo algum.

É plausível como conveniência de digitação, e o campo continua editável.

Pode ser inadequado porque um valor padrão vira política na prática: o operador com pressa aceita o que está na tela, e o laboratório passa a ter prazo de sete dias sem que ninguém tenha decidido isso. É uma regra de negócio introduzida por um valor padrão de interface — o tipo de decisão que não aparece em nenhuma discussão de requisito. Se o cliente tiver prazo próprio, o número precisa mudar em `resetDueDate` e, idealmente, sair da interface para o servidor.

### 4.4 Ordem das validações no empréstimo
A ferramenta escolheu verificar pendência do aluno antes da disponibilidade do equipamento. O pedido não estabelece precedência.

É plausível porque o bloqueio do aluno é a regra explícita do cliente e informar o motivo mais grave primeiro ajuda o atendimento.

Pode ser inadequado porque a ordem é invisível no código de quem lê a tela: quando aluno bloqueado pede equipamento já emprestado, o operador recebe `PENDENCIA` e devolve o equipamento errado à prateleira acreditando que ele estava livre. A decisão está registrada em 1.22 justamente por não ser óbvia.

---

## 5. Declaração de uso de IA

Ferramentas utilizadas:

- **ChatGPT (OpenAI)** — definição inicial da estrutura do sistema, geração do servidor HTTP, das regras de empréstimo e da interface, e primeira versão deste documento.
- **Claude Code (Anthropic)** — releitura do código gerado em busca de decisões não solicitadas e de casos não tratados, correção dos defeitos encontrados, escrita da suíte `testes.js` e revisão final deste documento.

Defeitos encontrados na releitura do código gerado e corrigidos:

1. O banco era lido antes de o corpo da requisição terminar de chegar, então dois pedidos simultâneos do mesmo equipamento eram ambos aceitos e a segunda gravação apagava a primeira. As requisições de API passaram a ser serializadas.
2. A data prevista não era validada: `"amanha"` passava pela comparação de texto e criava empréstimo com data inexistente.
3. JSON malformado enviado pelo operador respondia `500 ERRO_INTERNO` em vez de `400`.
4. Nomes digitados eram inseridos na página sem escape, permitindo execução de código a partir de um cadastro.
5. A data do sistema vinha em UTC, marcando atrasos com um dia de antecedência a partir das 21h no horário de Brasília.
6. O campo `ativo` era validado mas não podia ser alterado por nenhuma rota ou tela.
7. Qualquer arquivo estático inexistente respondia `200` com o conteúdo do `index.html`, incluindo `styles.css` quando o caminho estava errado.

Verificação manual realizada pela dupla: execução do sistema em máquina limpa a partir do `README.md`, conferência dos três critérios de aceite pela tela e pela API, leitura linha a linha de `server.js` para localizar regras não solicitadas, e execução de `npm test` com os 49 casos.

A responsabilidade técnica pelo código e pelas decisões entregues é integralmente da dupla.

---

Horas escrevendo ou gerando código: 6

Horas decidindo o que o sistema deveria fazer: 4
