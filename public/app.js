const state = {
  alunos: [],
  equipamentos: [],
  emprestimos: [],
  atrasados: []
};

const $ = selector => document.querySelector(selector);

// Nomes e patrimônios são digitados pelo operador e vão para innerHTML.
// Sem escapar, um nome como <img src=x onerror=...> seria executado.
function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function todayLocal() {
  const now = new Date();
  const mes = String(now.getMonth() + 1).padStart(2, "0");
  const dia = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${mes}-${dia}`;
}

function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "UTC"
  }).format(new Date(`${value}T00:00:00Z`));
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function setFeedback(id, message, error = false) {
  const element = $(id);
  element.textContent = message;
  element.style.color = error ? "#f0a5af" : "#9ad6aa";
}

async function request(url, options = {}) {
  const response = await fetch(url, {
    headers: {
      "Content-Type": "application/json"
    },
    ...options
  });

  const data = await response.json();

  if (!response.ok) {
    const error = new Error(data.message || "Não foi possível concluir a operação.");
    error.code = data.code;
    throw error;
  }

  return data;
}

async function load() {
  const data = await request("/api/dashboard");

  state.alunos = data.alunos;
  state.equipamentos = data.equipamentos;
  state.emprestimos = data.emprestimos;
  state.atrasados = data.atrasados;

  renderStats();
  renderSelects();
  renderEquipment();
  renderLoans();
  renderLateLoans();
}

function renderStats() {
  const ativos = state.emprestimos.filter(item => !item.dataDevolucao).length;
  const disponiveis = state.equipamentos.filter(item => item.disponivel).length;

  $("#stats").innerHTML = `
    <div class="stat">
      <span class="eyebrow">ALUNOS</span>
      <strong>${state.alunos.length}</strong>
    </div>
    <div class="stat">
      <span class="eyebrow">DISPONÍVEIS</span>
      <strong>${disponiveis}</strong>
    </div>
    <div class="stat">
      <span class="eyebrow">EMPRÉSTIMOS ATIVOS</span>
      <strong>${ativos}</strong>
    </div>
    <div class="stat">
      <span class="eyebrow">ATRASOS</span>
      <strong>${state.atrasados.length}</strong>
    </div>
  `;
}

function renderSelects() {
  $("#loan-student").innerHTML = state.alunos.length
    ? state.alunos
        .map(aluno => `<option value="${aluno.id}">${escapeHtml(aluno.matricula)} — ${escapeHtml(aluno.nome)}</option>`)
        .join("")
    : `<option value="">Nenhum aluno cadastrado</option>`;

  const disponiveis = state.equipamentos.filter(item => item.disponivel);

  $("#loan-equipment").innerHTML = disponiveis.length
    ? disponiveis
        .map(equipamento => `<option value="${equipamento.id}">${escapeHtml(equipamento.patrimonio)} — ${escapeHtml(equipamento.nome)}</option>`)
        .join("")
    : `<option value="">Nenhum equipamento disponível</option>`;
}

function equipmentStatus(equipamento) {
  if (!equipamento.ativo) return { label: "Inativo", css: "late" };
  if (!equipamento.disponivel) return { label: "Emprestado", css: "warn" };
  return { label: "Disponível", css: "ok" };
}

function renderEquipment() {
  $("#equipment-list").innerHTML = state.equipamentos.length
    ? state.equipamentos.map(item => {
        const status = equipmentStatus(item);

        return `
      <tr>
        <td>${escapeHtml(item.patrimonio)}<br><small>${escapeHtml(item.nome)}</small></td>
        <td><span class="badge ${status.css}">${status.label}</span></td>
        <td>
          <button class="small-button" onclick="toggleEquipment('${item.id}', ${!item.ativo})">
            ${item.ativo ? "Inativar" : "Reativar"}
          </button>
        </td>
      </tr>
    `;
      }).join("")
    : `<tr><td colspan="3" class="empty">Nenhum equipamento cadastrado.</td></tr>`;
}

function renderLoans() {
  const active = state.emprestimos.filter(item => !item.dataDevolucao);

  $("#active-loans").innerHTML = active.length
    ? active.map(item => `
      <tr>
        <td>${escapeHtml(item.patrimonio)}<br><small>${escapeHtml(item.equipamentoNome)}</small></td>
        <td>${escapeHtml(item.matricula)}<br><small>${escapeHtml(item.alunoNome)}</small></td>
        <td>${formatDate(item.dataEmprestimo)}</td>
        <td>${formatDate(item.dataPrevista)}</td>
        <td>
          <span class="badge ${item.atrasado ? "late" : "ok"}">
            ${item.atrasado ? "Atrasado" : "No prazo"}
          </span>
        </td>
        <td>
          <button class="small-button" onclick="returnLoan('${item.id}')">
            Devolver
          </button>
        </td>
      </tr>
    `).join("")
    : `<tr><td colspan="6" class="empty">Nenhum empréstimo ativo.</td></tr>`;
}

function renderLateLoans() {
  $("#late-loans").innerHTML = state.atrasados.length
    ? state.atrasados.map(item => `
      <tr>
        <td>${escapeHtml(item.patrimonio)}<br><small>${escapeHtml(item.equipamentoNome)}</small></td>
        <td>${escapeHtml(item.matricula)}<br><small>${escapeHtml(item.alunoNome)}</small></td>
        <td>${formatDate(item.dataPrevista)}</td>
        <td><span class="badge late">${item.diasAtraso} dia(s)</span></td>
      </tr>
    `).join("")
    : `<tr><td colspan="4" class="empty">Nenhum atraso registrado.</td></tr>`;
}

$("#loan-form").addEventListener("submit", async event => {
  event.preventDefault();

  try {
    await request("/api/emprestimos", {
      method: "POST",
      body: JSON.stringify({
        alunoId: $("#loan-student").value,
        equipamentoId: $("#loan-equipment").value,
        dataPrevista: $("#loan-due").value
      })
    });

    setFeedback("#loan-feedback", "Empréstimo registrado.");
    showToast("Empréstimo registrado.");
    await load();
    resetDueDate();
  } catch (error) {
    setFeedback("#loan-feedback", `${error.message} (${error.code || "ERRO"})`, true);
  }
});

$("#student-form").addEventListener("submit", async event => {
  event.preventDefault();

  try {
    await request("/api/alunos", {
      method: "POST",
      body: JSON.stringify({
        nome: $("#student-name").value,
        matricula: $("#student-registration").value
      })
    });

    event.target.reset();
    setFeedback("#student-feedback", "Aluno cadastrado.");
    showToast("Aluno cadastrado.");
    await load();
  } catch (error) {
    setFeedback("#student-feedback", `${error.message} (${error.code || "ERRO"})`, true);
  }
});

$("#equipment-form").addEventListener("submit", async event => {
  event.preventDefault();

  try {
    await request("/api/equipamentos", {
      method: "POST",
      body: JSON.stringify({
        nome: $("#equipment-name").value,
        patrimonio: $("#equipment-registration").value
      })
    });

    event.target.reset();
    setFeedback("#equipment-feedback", "Equipamento cadastrado.");
    showToast("Equipamento cadastrado.");
    await load();
  } catch (error) {
    setFeedback("#equipment-feedback", `${error.message} (${error.code || "ERRO"})`, true);
  }
});

async function returnLoan(id) {
  try {
    await request(`/api/emprestimos/${id}/devolucao`, {
      method: "POST"
    });

    showToast("Devolução registrada.");
    await load();
  } catch (error) {
    showToast(error.message);
    await load();
  }
}

async function toggleEquipment(id, ativo) {
  try {
    await request(`/api/equipamentos/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ ativo })
    });

    showToast(ativo ? "Equipamento reativado." : "Equipamento inativado.");
    await load();
  } catch (error) {
    showToast(error.message);
    await load();
  }
}

function resetDueDate() {
  const hoje = todayLocal();
  const prazo = new Date();
  prazo.setDate(prazo.getDate() + 7);

  const mes = String(prazo.getMonth() + 1).padStart(2, "0");
  const dia = String(prazo.getDate()).padStart(2, "0");

  $("#loan-due").min = hoje;
  $("#loan-due").value = `${prazo.getFullYear()}-${mes}-${dia}`;
}

$("#refresh").addEventListener("click", () => load().catch(error => showToast(error.message)));

resetDueDate();
load().catch(error => showToast(error.message));
