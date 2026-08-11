# Sistema de Empréstimo de Equipamentos

Trabalho 1 — Engenharia de Software

Sistema web para controlar alunos, equipamentos, empréstimos, devoluções e atrasos de um laboratório.

As decisões tomadas no lugar do cliente estão em [`DECISOES.md`](DECISOES.md).
O roteiro de conferência para a aula de devolução está em [`TESTE_MANUAL.md`](TESTE_MANUAL.md).

## Requisitos

- Node.js 18 ou superior (`node --version`)
- Um navegador

Não há dependências para instalar, nem banco de dados para configurar. O projeto não usa `node_modules`.

## Execução

```bash
npm start
```

Abra `http://localhost:3000`.

Para usar outra porta: `PORT=4000 npm start`.

Os dados ficam em `data/db.json`, criado na primeira execução. Apagar a pasta `data/` devolve o sistema ao estado inicial.

## Testes

```bash
npm test
```

Sobe o servidor em porta e diretório de dados próprios (não toca em `data/db.json`), exercita 49 casos pela API e imprime o resultado. Saída esperada na última linha: `49 passaram, 0 falharam`.

## Dados de demonstração

Criados automaticamente na primeira execução:

| Matrícula | Aluno | | Patrimônio | Equipamento |
|---|---|---|---|---|
| 20260001 | Ana Souza | | NOTE-001 | Notebook Dell |
| 20260002 | Bruno Lima | | OSC-001 | Osciloscópio |
| 20260003 | Carla Mendes | | PROJ-001 | Projetor Epson |

Os identificadores desses registros são fixos (`a1`, `a2`, `a3`, `e1`, `e2`, `e3`), o que permite executar os critérios de aceite direto pela API.

## Funcionalidades

- Cadastro de alunos e de equipamentos.
- Registro de empréstimo, com recusa para aluno em atraso e para equipamento indisponível.
- Registro de devolução.
- Consulta do que está emprestado e para quem.
- Relatório de atrasos com o número de dias.
- Inativação e reativação de equipamento.

## API

| Método | Rota | Efeito |
|---|---|---|
| `GET` | `/api/dashboard` | Alunos, equipamentos (com `disponivel`), empréstimos, ativos e atrasados |
| `POST` | `/api/alunos` | `{ nome, matricula }` |
| `POST` | `/api/equipamentos` | `{ nome, patrimonio }` |
| `PATCH` | `/api/equipamentos/:id` | `{ ativo: true \| false }` |
| `POST` | `/api/emprestimos` | `{ alunoId, equipamentoId, dataPrevista }` (`AAAA-MM-DD`) |
| `POST` | `/api/emprestimos/:id/devolucao` | Registra a devolução na data atual |

Toda recusa devolve `{ code, message }`. Os códigos:

| Código | HTTP | Situação |
|---|---|---|
| `DADOS_INVALIDOS` | 400 | Campo obrigatório ausente, vazio ou acima de 120 caracteres |
| `DATA_INVALIDA` | 400 | Data fora do formato `AAAA-MM-DD` ou inexistente no calendário |
| `DATA_RETROATIVA` | 400 | Data prevista anterior à data atual |
| `JSON_INVALIDO` | 400 | Corpo da requisição não é JSON |
| `PAYLOAD_MUITO_GRANDE` | 413 | Corpo acima de 1 MB |
| `ALUNO_NAO_ENCONTRADO` | 404 | Aluno inexistente |
| `EQUIPAMENTO_NAO_ENCONTRADO` | 404 | Equipamento inexistente |
| `EMPRESTIMO_NAO_ENCONTRADO` | 404 | Empréstimo inexistente |
| `ROTA_NAO_ENCONTRADA` | 404 | Rota ou método não previsto |
| `MATRICULA_DUPLICADA` | 409 | Matrícula já cadastrada |
| `PATRIMONIO_DUPLICADO` | 409 | Patrimônio já cadastrado |
| `PENDENCIA` | 409 | Aluno com devolução vencida |
| `EQUIPAMENTO_INDISPONIVEL` | 409 | Equipamento já emprestado |
| `EQUIPAMENTO_INATIVO` | 409 | Equipamento fora de circulação |
| `EQUIPAMENTO_EMPRESTADO` | 409 | Tentativa de inativar equipamento emprestado |
| `DEVOLUCAO_JA_REGISTRADA` | 409 | Devolução repetida do mesmo empréstimo |

## Estrutura

```
server.js          Servidor HTTP, regras de negócio e API
testes.js          Suíte de testes de ponta a ponta
public/            Interface (HTML, CSS, JavaScript sem framework)
data/db.json       Persistência (criado na primeira execução)
DECISOES.md        Entregável 4.1
TESTE_MANUAL.md    Roteiro dos critérios de aceite
```

## Limites conhecidos

O sistema não implementa multa, reserva, autenticação, estoque por quantidade nem exclusão de cadastros. Cada uma dessas ausências é uma decisão registrada em `DECISOES.md`, com o impacto de mudá-la.

A persistência é um arquivo JSON lido e gravado por um único processo. As requisições de API são atendidas em série, o que impede duas gravações simultâneas se sobreporem — mas dois processos apontando para o mesmo arquivo perderiam gravações (decisão 1.16).
