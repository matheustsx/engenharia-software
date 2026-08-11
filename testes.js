// Suíte de testes de ponta a ponta. Sobe o servidor real em uma porta e em um
// diretório de dados separados, exercita cada regra pela API e confere o
// código de erro devolvido. Executar com: npm test
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const PORT = process.env.TEST_PORT || 3999;
const BASE = `http://127.0.0.1:${PORT}`;
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "emprestimo-teste-"));
const DB_FILE = path.join(DATA_DIR, "db.json");

let passed = 0;
let failed = 0;

function check(nome, condicao, detalhe = "") {
  if (condicao) {
    passed++;
    console.log(`  ok   ${nome}`);
  } else {
    failed++;
    console.log(`  FALHA ${nome}${detalhe ? ` — ${detalhe}` : ""}`);
  }
}

async function api(method, rota, body) {
  const response = await fetch(`${BASE}${rota}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body)
  });

  const texto = await response.text();
  let data = null;
  try {
    data = JSON.parse(texto);
  } catch {
    data = texto;
  }

  return { status: response.status, data, headers: response.headers };
}

function checkErro(nome, resposta, status, code) {
  check(
    nome,
    resposta.status === status && resposta.data?.code === code,
    `esperado ${status}/${code}, veio ${resposta.status}/${resposta.data?.code}`
  );
}

function readDb() {
  return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
}

function writeDb(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

function dataRelativa(dias) {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mes}-${dia}`;
}

async function aguardarServidor() {
  for (let tentativa = 0; tentativa < 50; tentativa++) {
    try {
      await fetch(`${BASE}/api/dashboard`);
      return;
    } catch {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }
  throw new Error("Servidor não respondeu em 5 segundos.");
}

async function executar() {
  const dashboard = await api("GET", "/api/dashboard");
  const aluno = dashboard.data.alunos[0];
  const aluno2 = dashboard.data.alunos[1];
  const equipamento = dashboard.data.equipamentos[0];
  const equipamento2 = dashboard.data.equipamentos[1];
  const equipamento3 = dashboard.data.equipamentos[2];

  console.log("\nCadastro de alunos");
  check("dashboard responde 200", dashboard.status === 200);
  const novoAluno = await api("POST", "/api/alunos", { nome: "Diego Alves", matricula: "20260010" });
  check("aluno novo é criado com 201", novoAluno.status === 201 && novoAluno.data.id);
  checkErro(
    "matrícula repetida é recusada",
    await api("POST", "/api/alunos", { nome: "Outro", matricula: "20260010" }),
    409,
    "MATRICULA_DUPLICADA"
  );
  checkErro(
    "matrícula repetida com espaços é recusada",
    await api("POST", "/api/alunos", { nome: "Outro", matricula: "  20260010  " }),
    409,
    "MATRICULA_DUPLICADA"
  );
  checkErro(
    "nome vazio é recusado",
    await api("POST", "/api/alunos", { nome: "   ", matricula: "20260011" }),
    400,
    "DADOS_INVALIDOS"
  );
  checkErro(
    "nome acima de 120 caracteres é recusado",
    await api("POST", "/api/alunos", { nome: "x".repeat(121), matricula: "20260012" }),
    400,
    "DADOS_INVALIDOS"
  );

  console.log("\nCadastro de equipamentos");
  const novoEquipamento = await api("POST", "/api/equipamentos", { nome: "Multímetro", patrimonio: "MULT-001" });
  check("equipamento novo é criado com 201", novoEquipamento.status === 201);
  check("equipamento novo nasce ativo", novoEquipamento.data.ativo === true);
  checkErro(
    "patrimônio repetido é recusado",
    await api("POST", "/api/equipamentos", { nome: "Outro", patrimonio: "MULT-001" }),
    409,
    "PATRIMONIO_DUPLICADO"
  );
  checkErro(
    "patrimônio repetido em caixa diferente é recusado",
    await api("POST", "/api/equipamentos", { nome: "Outro", patrimonio: "mult-001" }),
    409,
    "PATRIMONIO_DUPLICADO"
  );

  console.log("\nEmpréstimo");
  const emprestimo = await api("POST", "/api/emprestimos", {
    alunoId: aluno.id,
    equipamentoId: equipamento.id,
    dataPrevista: dataRelativa(7)
  });
  check("empréstimo válido é criado com 201", emprestimo.status === 201, JSON.stringify(emprestimo.data));
  check("empréstimo nasce sem data de devolução", emprestimo.data.dataDevolucao === null);
  checkErro(
    "mesmo equipamento não é emprestado duas vezes",
    await api("POST", "/api/emprestimos", {
      alunoId: aluno2.id,
      equipamentoId: equipamento.id,
      dataPrevista: dataRelativa(7)
    }),
    409,
    "EQUIPAMENTO_INDISPONIVEL"
  );
  check(
    "equipamento emprestado sai da lista de disponíveis",
    (await api("GET", "/api/dashboard")).data.equipamentos.find(item => item.id === equipamento.id).disponivel === false
  );
  check(
    "aluno sem pendência pode ter um segundo equipamento",
    (await api("POST", "/api/emprestimos", {
      alunoId: aluno.id,
      equipamentoId: equipamento2.id,
      dataPrevista: dataRelativa(7)
    })).status === 201
  );

  console.log("\nEntradas inválidas no empréstimo");
  checkErro(
    "aluno inexistente é recusado",
    await api("POST", "/api/emprestimos", {
      alunoId: "nao-existe",
      equipamentoId: equipamento3.id,
      dataPrevista: dataRelativa(1)
    }),
    404,
    "ALUNO_NAO_ENCONTRADO"
  );
  checkErro(
    "equipamento inexistente é recusado",
    await api("POST", "/api/emprestimos", {
      alunoId: aluno.id,
      equipamentoId: "nao-existe",
      dataPrevista: dataRelativa(1)
    }),
    404,
    "EQUIPAMENTO_NAO_ENCONTRADO"
  );
  checkErro(
    "campo obrigatório ausente é recusado",
    await api("POST", "/api/emprestimos", { alunoId: aluno.id }),
    400,
    "DADOS_INVALIDOS"
  );
  checkErro(
    "data que não é data é recusada",
    await api("POST", "/api/emprestimos", {
      alunoId: aluno.id,
      equipamentoId: equipamento3.id,
      dataPrevista: "amanha"
    }),
    400,
    "DATA_INVALIDA"
  );
  checkErro(
    "data inexistente no calendário é recusada",
    await api("POST", "/api/emprestimos", {
      alunoId: aluno.id,
      equipamentoId: equipamento3.id,
      dataPrevista: "2026-02-30"
    }),
    400,
    "DATA_INVALIDA"
  );
  checkErro(
    "data anterior à data atual é recusada",
    await api("POST", "/api/emprestimos", {
      alunoId: aluno.id,
      equipamentoId: equipamento3.id,
      dataPrevista: dataRelativa(-1)
    }),
    400,
    "DATA_RETROATIVA"
  );
  check(
    "data igual à data atual é aceita",
    (await api("POST", "/api/emprestimos", {
      alunoId: aluno2.id,
      equipamentoId: equipamento3.id,
      dataPrevista: dataRelativa(0)
    })).status === 201
  );

  console.log("\nDevolução");
  const alvo = emprestimo.data.id;
  const devolucao = await api("POST", `/api/emprestimos/${alvo}/devolucao`);
  check("devolução responde 200", devolucao.status === 200);
  check("devolução grava a data", Boolean(devolucao.data.dataDevolucao));
  checkErro(
    "segunda devolução do mesmo empréstimo é recusada",
    await api("POST", `/api/emprestimos/${alvo}/devolucao`),
    409,
    "DEVOLUCAO_JA_REGISTRADA"
  );
  checkErro(
    "devolução de empréstimo inexistente é recusada",
    await api("POST", "/api/emprestimos/nao-existe/devolucao"),
    404,
    "EMPRESTIMO_NAO_ENCONTRADO"
  );
  check(
    "equipamento devolvido volta a ficar disponível",
    (await api("GET", "/api/dashboard")).data.equipamentos.find(item => item.id === equipamento.id).disponivel === true
  );

  console.log("\nPendência por atraso");
  const db = readDb();
  const pendente = db.emprestimos.find(item => item.alunoId === aluno.id && !item.dataDevolucao);
  pendente.dataPrevista = dataRelativa(-2);
  writeDb(db);

  const relatorio = await api("GET", "/api/dashboard");
  check("empréstimo vencido aparece no relatório de atrasos", relatorio.data.atrasados.some(item => item.id === pendente.id));
  check("relatório informa os dias de atraso", relatorio.data.atrasados.find(item => item.id === pendente.id).diasAtraso === 2);
  checkErro(
    "aluno com atraso não pega outro equipamento",
    await api("POST", "/api/emprestimos", {
      alunoId: aluno.id,
      equipamentoId: equipamento.id,
      dataPrevista: dataRelativa(3)
    }),
    409,
    "PENDENCIA"
  );
  check(
    "recusa por pendência não cria registro",
    readDb().emprestimos.filter(item => item.equipamentoId === equipamento.id && !item.dataDevolucao).length === 0
  );
  check(
    "outro aluno sem pendência continua podendo pegar",
    (await api("POST", "/api/emprestimos", {
      alunoId: novoAluno.data.id,
      equipamentoId: equipamento.id,
      dataPrevista: dataRelativa(3)
    })).status === 201
  );

  await api("POST", `/api/emprestimos/${pendente.id}/devolucao`);
  check(
    "após a devolução o atraso some do relatório",
    (await api("GET", "/api/dashboard")).data.atrasados.every(item => item.id !== pendente.id)
  );
  check(
    "após a devolução o aluno volta a poder pegar equipamento",
    (await api("POST", "/api/emprestimos", {
      alunoId: aluno.id,
      equipamentoId: equipamento2.id,
      dataPrevista: dataRelativa(3)
    })).status === 201 ||
      (await api("GET", "/api/dashboard")).data.emprestimos.some(
        item => item.alunoId === aluno.id && !item.dataDevolucao
      )
  );

  console.log("\nEquipamento ativo e inativo");
  const paraInativar = novoEquipamento.data.id;
  check("inativar equipamento livre responde 200", (await api("PATCH", `/api/equipamentos/${paraInativar}`, { ativo: false })).status === 200);
  checkErro(
    "equipamento inativo não é emprestado",
    await api("POST", "/api/emprestimos", {
      alunoId: novoAluno.data.id,
      equipamentoId: paraInativar,
      dataPrevista: dataRelativa(3)
    }),
    409,
    "EQUIPAMENTO_INATIVO"
  );
  check("reativar equipamento responde 200", (await api("PATCH", `/api/equipamentos/${paraInativar}`, { ativo: true })).status === 200);

  const emprestado = readDb().emprestimos.find(item => !item.dataDevolucao);
  checkErro(
    "equipamento emprestado não pode ser inativado",
    await api("PATCH", `/api/equipamentos/${emprestado.equipamentoId}`, { ativo: false }),
    409,
    "EQUIPAMENTO_EMPRESTADO"
  );
  checkErro(
    "valor não booleano em ativo é recusado",
    await api("PATCH", `/api/equipamentos/${paraInativar}`, { ativo: "sim" }),
    400,
    "DADOS_INVALIDOS"
  );
  checkErro(
    "inativar equipamento inexistente é recusado",
    await api("PATCH", "/api/equipamentos/nao-existe", { ativo: false }),
    404,
    "EQUIPAMENTO_NAO_ENCONTRADO"
  );

  console.log("\nRequisições malformadas");
  checkErro("corpo que não é JSON é recusado", await api("POST", "/api/alunos", "{isso nao e json"), 400, "JSON_INVALIDO");
  checkErro("rota desconhecida é recusada", await api("GET", "/api/naoexiste"), 404, "ROTA_NAO_ENCONTRADA");
  checkErro("método errado em rota conhecida é recusado", await api("GET", "/api/alunos"), 404, "ROTA_NAO_ENCONTRADA");

  console.log("\nConcorrência");
  const livre = (await api("GET", "/api/dashboard")).data.equipamentos.find(item => item.disponivel);
  const simultaneas = await Promise.all([
    api("POST", "/api/emprestimos", { alunoId: aluno2.id, equipamentoId: livre.id, dataPrevista: dataRelativa(5) }),
    api("POST", "/api/emprestimos", { alunoId: novoAluno.data.id, equipamentoId: livre.id, dataPrevista: dataRelativa(5) })
  ]);
  const criados = simultaneas.filter(item => item.status === 201).length;
  const recusados = simultaneas.filter(item => item.data?.code === "EQUIPAMENTO_INDISPONIVEL").length;
  check("dois pedidos simultâneos criam apenas um empréstimo", criados === 1 && recusados === 1, `criados=${criados} recusados=${recusados}`);
  check(
    "banco não guarda dois empréstimos ativos do mesmo equipamento",
    readDb().emprestimos.filter(item => item.equipamentoId === livre.id && !item.dataDevolucao).length === 1
  );

  console.log("\nArquivos estáticos");
  const css = await fetch(`${BASE}/styles.css`);
  check("styles.css é servido como text/css", css.status === 200 && css.headers.get("content-type").startsWith("text/css"));
  const html = await fetch(`${BASE}/`);
  check("a raiz devolve o HTML", html.status === 200 && (await html.text()).includes("<title>"));
  check("arquivo inexistente devolve 404", (await fetch(`${BASE}/nao-existe.css`)).status === 404);
  const traversal = await fetch(`${BASE}/../server.js`);
  check("caminho para fora de public é bloqueado", traversal.status === 403 || traversal.status === 404);
}

const servidor = spawn(process.execPath, [path.join(__dirname, "server.js")], {
  env: { ...process.env, PORT: String(PORT), DATA_DIR },
  stdio: ["ignore", "ignore", "inherit"]
});

(async () => {
  try {
    await aguardarServidor();
    await executar();
  } catch (error) {
    failed++;
    console.error("\nErro inesperado durante os testes:", error);
  } finally {
    servidor.kill();
    fs.rmSync(DATA_DIR, { recursive: true, force: true });

    console.log(`\n${passed} passaram, ${failed} falharam`);
    process.exit(failed === 0 ? 0 : 1);
  }
})();
