const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, "data");
const DB_FILE = path.join(DATA_DIR, "db.json");
const PUBLIC_DIR = path.join(ROOT, "public");
const MAX_TEXT = 120;

// Data local do servidor (não UTC): às 22h no Brasil o toISOString já
// apontaria para o dia seguinte e marcaria atrasos com um dia de antecedência.
function today() {
  const now = new Date();
  const mes = String(now.getMonth() + 1).padStart(2, "0");
  const dia = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${mes}-${dia}`;
}

function isIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function normalize(value) {
  return String(value || "").trim();
}

function isValidText(value) {
  return value.length > 0 && value.length <= MAX_TEXT;
}

function sameKey(a, b) {
  return a.toLowerCase() === b.toLowerCase();
}

function ensureDatabase() {
  fs.mkdirSync(DATA_DIR, { recursive: true });

  if (!fs.existsSync(DB_FILE)) {
    const data = {
      alunos: [
        { id: "a1", matricula: "20260001", nome: "Ana Souza" },
        { id: "a2", matricula: "20260002", nome: "Bruno Lima" },
        { id: "a3", matricula: "20260003", nome: "Carla Mendes" }
      ],
      equipamentos: [
        { id: "e1", patrimonio: "NOTE-001", nome: "Notebook Dell", ativo: true },
        { id: "e2", patrimonio: "OSC-001", nome: "Osciloscópio", ativo: true },
        { id: "e3", patrimonio: "PROJ-001", nome: "Projetor Epson", ativo: true }
      ],
      emprestimos: []
    };

    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
  }
}

function readDb() {
  ensureDatabase();
  return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
}

// Escrita em dois passos: um arquivo temporário renomeado por cima do
// definitivo. Se o processo morrer no meio, db.json continua íntegro.
function writeDb(db) {
  const temp = `${DB_FILE}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(db, null, 2));
  fs.renameSync(temp, DB_FILE);
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body)
  });
  res.end(body);
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";

    req.on("data", chunk => {
      body += chunk;
      if (body.length > 1024 * 1024) {
        reject(new Error("PAYLOAD_TOO_LARGE"));
        req.destroy();
      }
    });

    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });

    req.on("error", reject);
  });
}

function isLate(emprestimo) {
  return !emprestimo.dataDevolucao && emprestimo.dataPrevista < today();
}

function alunoTemPendencia(db, alunoId) {
  return db.emprestimos.some(
    emprestimo => emprestimo.alunoId === alunoId && isLate(emprestimo)
  );
}

function equipamentoEmprestado(db, equipamentoId) {
  return db.emprestimos.some(
    emprestimo =>
      emprestimo.equipamentoId === equipamentoId &&
      !emprestimo.dataDevolucao
  );
}

function diasDeAtraso(emprestimo) {
  if (!isLate(emprestimo)) return 0;
  const previsto = new Date(`${emprestimo.dataPrevista}T00:00:00Z`);
  const atual = new Date(`${today()}T00:00:00Z`);
  return Math.round((atual - previsto) / 86400000);
}

function decorateLoans(db) {
  return db.emprestimos.map(emprestimo => {
    const aluno = db.alunos.find(item => item.id === emprestimo.alunoId);
    const equipamento = db.equipamentos.find(
      item => item.id === emprestimo.equipamentoId
    );

    return {
      ...emprestimo,
      matricula: aluno?.matricula || "—",
      alunoNome: aluno?.nome || "Aluno removido",
      patrimonio: equipamento?.patrimonio || "—",
      equipamentoNome: equipamento?.nome || "Equipamento removido",
      atrasado: isLate(emprestimo),
      diasAtraso: diasDeAtraso(emprestimo)
    };
  });
}

function equipamentoDisponivel(db, equipamento) {
  return equipamento.ativo && !equipamentoEmprestado(db, equipamento.id);
}

async function handleApi(req, res, url) {
  const parts = url.pathname.split("/").filter(Boolean);
  const method = req.method;

  if (method === "GET" && url.pathname === "/api/dashboard") {
    const db = readDb();
    const loans = decorateLoans(db);

    return sendJson(res, 200, {
      alunos: db.alunos,
      equipamentos: db.equipamentos.map(equipamento => ({
        ...equipamento,
        disponivel: equipamentoDisponivel(db, equipamento)
      })),
      emprestimos: loans,
      atrasados: loans.filter(item => item.atrasado),
      ativos: loans.filter(item => !item.dataDevolucao)
    });
  }

  if (method === "POST" && url.pathname === "/api/alunos") {
    const body = await parseBody(req);
    const nome = normalize(body.nome);
    const matricula = normalize(body.matricula);

    // O corpo é lido antes do banco: reler aqui garante que a validação
    // enxergue o que outra requisição gravou enquanto este corpo chegava.
    const db = readDb();

    if (!isValidText(nome) || !isValidText(matricula)) {
      return sendJson(res, 400, {
        code: "DADOS_INVALIDOS",
        message: `Nome e matrícula são obrigatórios e limitados a ${MAX_TEXT} caracteres.`
      });
    }

    if (db.alunos.some(item => sameKey(item.matricula, matricula))) {
      return sendJson(res, 409, { code: "MATRICULA_DUPLICADA", message: "A matrícula já está cadastrada." });
    }

    const aluno = { id: crypto.randomUUID(), nome, matricula };
    db.alunos.push(aluno);
    writeDb(db);
    return sendJson(res, 201, aluno);
  }

  if (method === "POST" && url.pathname === "/api/equipamentos") {
    const body = await parseBody(req);
    const nome = normalize(body.nome);
    const patrimonio = normalize(body.patrimonio);
    const db = readDb();

    if (!isValidText(nome) || !isValidText(patrimonio)) {
      return sendJson(res, 400, {
        code: "DADOS_INVALIDOS",
        message: `Nome e patrimônio são obrigatórios e limitados a ${MAX_TEXT} caracteres.`
      });
    }

    if (db.equipamentos.some(item => sameKey(item.patrimonio, patrimonio))) {
      return sendJson(res, 409, { code: "PATRIMONIO_DUPLICADO", message: "O patrimônio já está cadastrado." });
    }

    const equipamento = {
      id: crypto.randomUUID(),
      nome,
      patrimonio,
      ativo: true
    };

    db.equipamentos.push(equipamento);
    writeDb(db);
    return sendJson(res, 201, equipamento);
  }

  if (method === "PATCH" && parts[0] === "api" && parts[1] === "equipamentos" && parts.length === 3) {
    const body = await parseBody(req);
    const db = readDb();
    const equipamento = db.equipamentos.find(item => item.id === parts[2]);

    if (!equipamento) {
      return sendJson(res, 404, {
        code: "EQUIPAMENTO_NAO_ENCONTRADO",
        message: "Equipamento não encontrado."
      });
    }

    if (typeof body.ativo !== "boolean") {
      return sendJson(res, 400, {
        code: "DADOS_INVALIDOS",
        message: "O campo ativo deve ser true ou false."
      });
    }

    if (!body.ativo && equipamentoEmprestado(db, equipamento.id)) {
      return sendJson(res, 409, {
        code: "EQUIPAMENTO_EMPRESTADO",
        message: "Não é possível inativar um equipamento emprestado."
      });
    }

    equipamento.ativo = body.ativo;
    writeDb(db);

    return sendJson(res, 200, {
      ...equipamento,
      disponivel: equipamentoDisponivel(db, equipamento)
    });
  }

  if (method === "POST" && url.pathname === "/api/emprestimos") {
    const body = await parseBody(req);
    const alunoId = normalize(body.alunoId);
    const equipamentoId = normalize(body.equipamentoId);
    const dataPrevista = normalize(body.dataPrevista);
    const db = readDb();

    if (!alunoId || !equipamentoId || !dataPrevista) {
      return sendJson(res, 400, {
        code: "DADOS_INVALIDOS",
        message: "Aluno, equipamento e data prevista são obrigatórios."
      });
    }

    if (!isIsoDate(dataPrevista)) {
      return sendJson(res, 400, {
        code: "DATA_INVALIDA",
        message: "A data prevista deve estar no formato AAAA-MM-DD e existir no calendário."
      });
    }

    const aluno = db.alunos.find(item => item.id === alunoId);
    const equipamento = db.equipamentos.find(item => item.id === equipamentoId);

    if (!aluno) {
      return sendJson(res, 404, {
        code: "ALUNO_NAO_ENCONTRADO",
        message: "Aluno não encontrado."
      });
    }

    if (!equipamento) {
      return sendJson(res, 404, {
        code: "EQUIPAMENTO_NAO_ENCONTRADO",
        message: "Equipamento não encontrado."
      });
    }

    if (!equipamento.ativo) {
      return sendJson(res, 409, {
        code: "EQUIPAMENTO_INATIVO",
        message: "O equipamento está inativo."
      });
    }

    if (dataPrevista < today()) {
      return sendJson(res, 400, {
        code: "DATA_RETROATIVA",
        message: "A data prevista não pode ser anterior à data atual."
      });
    }

    // Pendência do aluno é avaliada antes da disponibilidade do equipamento:
    // aluno bloqueado recebe sempre PENDENCIA, independente do equipamento.
    if (alunoTemPendencia(db, alunoId)) {
      return sendJson(res, 409, {
        code: "PENDENCIA",
        message: "Aluno possui devolução atrasada."
      });
    }

    if (equipamentoEmprestado(db, equipamentoId)) {
      return sendJson(res, 409, {
        code: "EQUIPAMENTO_INDISPONIVEL",
        message: "O equipamento já está emprestado."
      });
    }

    const emprestimo = {
      id: crypto.randomUUID(),
      alunoId,
      equipamentoId,
      dataEmprestimo: today(),
      dataPrevista,
      dataDevolucao: null
    };

    db.emprestimos.push(emprestimo);
    writeDb(db);

    return sendJson(res, 201, {
      ...emprestimo,
      matricula: aluno.matricula,
      alunoNome: aluno.nome,
      patrimonio: equipamento.patrimonio,
      equipamentoNome: equipamento.nome,
      atrasado: false,
      diasAtraso: 0
    });
  }

  if (method === "POST" && parts[0] === "api" && parts[1] === "emprestimos" && parts[3] === "devolucao") {
    const id = parts[2];
    const db = readDb();
    const emprestimo = db.emprestimos.find(item => item.id === id);

    if (!emprestimo) {
      return sendJson(res, 404, {
        code: "EMPRESTIMO_NAO_ENCONTRADO",
        message: "Empréstimo não encontrado."
      });
    }

    if (emprestimo.dataDevolucao) {
      return sendJson(res, 409, {
        code: "DEVOLUCAO_JA_REGISTRADA",
        message: "A devolução já foi registrada."
      });
    }

    emprestimo.dataDevolucao = today();
    writeDb(db);

    return sendJson(res, 200, decorateLoans(db).find(item => item.id === id));
  }

  return sendJson(res, 404, {
    code: "ROTA_NAO_ENCONTRADA",
    message: "Rota não encontrada."
  });
}

function serveStatic(res, pathname) {
  const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  const filePath = path.join(PUBLIC_DIR, relative);

  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Forbidden");
  }

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Not Found");
  }

  const ext = path.extname(filePath);
  const contentTypes = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml"
  };

  res.writeHead(200, {
    "Content-Type": contentTypes[ext] || "application/octet-stream"
  });

  res.end(fs.readFileSync(filePath));
}

// Fila de execução: as requisições de API são atendidas uma por vez, então
// ler o banco, validar e gravar nunca se intercala com outra requisição.
let queue = Promise.resolve();

function serialize(task) {
  const result = queue.then(task, task);
  queue = result.catch(() => {});
  return result;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);

  if (!url.pathname.startsWith("/api/")) {
    try {
      serveStatic(res, url.pathname);
    } catch (error) {
      console.error(error);
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Internal Server Error");
    }
    return;
  }

  serialize(async () => {
    try {
      await handleApi(req, res, url);
    } catch (error) {
      if (res.headersSent) return;

      if (error.message === "INVALID_JSON") {
        return sendJson(res, 400, {
          code: "JSON_INVALIDO",
          message: "O corpo da requisição não é um JSON válido."
        });
      }

      if (error.message === "PAYLOAD_TOO_LARGE") {
        return sendJson(res, 413, {
          code: "PAYLOAD_MUITO_GRANDE",
          message: "O corpo da requisição excede o limite de 1 MB."
        });
      }

      console.error(error);

      sendJson(res, 500, {
        code: "ERRO_INTERNO",
        message: "Não foi possível concluir a operação."
      });
    }
  });
});

ensureDatabase();

server.listen(PORT, () => {
  console.log(`Sistema de empréstimo disponível em http://localhost:${PORT}`);
});
