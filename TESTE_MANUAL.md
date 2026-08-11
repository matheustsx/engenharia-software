# Roteiro de conferência — aula de devolução

Roteiro para outra dupla executar os três critérios de aceite de `DECISOES.md` sem precisar interpretar intenção.

## Preparação

1. Confirme `node --version` igual ou superior a 18.
2. Na pasta do projeto, apague a pasta `data/` se ela existir.
3. Execute `npm start`.
4. Abra `http://localhost:3000`.

A tela deve mostrar 3 alunos, 3 equipamentos disponíveis, 0 empréstimos ativos e 0 atrasos.

## Critério 1 — Empréstimo válido

1. Em `Registrar empréstimo`, selecione `20260001 — Ana Souza`.
2. Selecione `NOTE-001 — Notebook Dell`.
3. Deixe a data prevista sugerida (7 dias à frente) ou escolha qualquer data futura.
4. Clique em `Registrar empréstimo`.

**Passa se:** aparece `Empréstimo registrado.`; a tabela `Empréstimos ativos` mostra `NOTE-001 / 20260001` com o selo `No prazo`; na tabela `Equipamentos`, `NOTE-001` aparece como `Emprestado`; e `NOTE-001` sumiu da lista de seleção do formulário.

**Falha se:** o empréstimo é criado e `NOTE-001` continua selecionável, ou o contador `DISPONÍVEIS` não cai de 3 para 2.

### Verificação extra — repetição

Selecione outro aluno e tente emprestar `NOTE-001` novamente. Como ele não está mais na lista, use a API:

```bash
curl -s -X POST http://localhost:3000/api/emprestimos \
  -H "Content-Type: application/json" \
  -d '{"alunoId":"a2","equipamentoId":"e1","dataPrevista":"2099-01-01"}'
```

**Passa se:** a resposta é `{"code":"EQUIPAMENTO_INDISPONIVEL", ...}`.

## Critério 2 — Aluno com atraso é bloqueado

1. Encerre o servidor (`Ctrl+C`).
2. Abra `data/db.json`.
3. No único item de `emprestimos`, troque `dataPrevista` por uma data anterior a hoje (por exemplo `2026-01-10`). Salve.
4. Execute `npm start` e recarregue a página.
5. Confira que `NOTE-001` aparece na tabela `Atrasos` e que o contador `ATRASOS` está em 1.
6. Selecione `20260001 — Ana Souza`, selecione `OSC-001 — Osciloscópio`, qualquer data futura, e clique em `Registrar empréstimo`.

**Passa se:** aparece em vermelho `Aluno possui devolução atrasada. (PENDENCIA)`; a tabela `Empréstimos ativos` continua com exatamente uma linha; `OSC-001` continua `Disponível`; e o arquivo `data/db.json` continua com um único item em `emprestimos`.

**Falha se:** o empréstimo é criado, ou a mensagem apresentada é outra que não `PENDENCIA`.

### Verificação extra — o bloqueio é do aluno, não do sistema

Selecione `20260002 — Bruno Lima` e empreste `OSC-001` com data futura.

**Passa se:** o empréstimo é criado normalmente (`Empréstimo registrado.`).

## Critério 3 — Devolução libera aluno e equipamento

1. Na tabela `Empréstimos ativos`, clique em `Devolver` na linha de `NOTE-001`.
2. Observe o contador `ATRASOS` e as tabelas.

**Passa se:** aparece `Devolução registrada.`; a linha de `NOTE-001` some de `Empréstimos ativos` e de `Atrasos`; `ATRASOS` volta a 0; `NOTE-001` volta a `Disponível` e reaparece na lista de seleção.

3. Selecione novamente `20260001 — Ana Souza`, escolha `NOTE-001`, data futura, e registre.

**Passa se:** o empréstimo é aceito — o aluno deixou de estar bloqueado ao regularizar a devolução.

### Verificação extra — devolução repetida

Devolva o empréstimo recém-criado, e em seguida rode:

```bash
curl -s -X POST http://localhost:3000/api/emprestimos/<id-do-emprestimo>/devolucao
```

O `<id-do-emprestimo>` está em `data/db.json`.

**Passa se:** a resposta é `{"code":"DEVOLUCAO_JA_REGISTRADA", ...}`.

## Conferência automatizada

```bash
npm test
```

Executa os três critérios acima e mais 46 casos (data inexistente no calendário, JSON malformado, patrimônio repetido em caixa diferente, inativação de equipamento emprestado, dois pedidos simultâneos do mesmo equipamento, acesso a arquivo fora de `public/`).

**Passa se:** a última linha é `49 passaram, 0 falharam`.

O comando usa porta e diretório de dados próprios; `data/db.json` não é alterado, então pode ser executado antes, durante ou depois do roteiro manual.
