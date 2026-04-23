const brl = (v) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const API_BASE = (() => {
  const localHost = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
  const servedByAnotherPort = localHost && window.location.port && window.location.port !== "3000";
  return window.location.protocol === "file:" || servedByAnotherPort ? "http://localhost:3000" : "";
})();
const monthNames = ["Janeiro","Fevereiro","Marco","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const monthShort = ["Jan","Fev","Mar","Abr","Mai","Jun","Jul","Ago","Set","Out","Nov","Dez"];
const currentYear = new Date().getFullYear();
let currentMonth = new Date().getMonth();

const token = localStorage.getItem("authToken");
if (!token) window.location.href = "cadastro.html";

const fixedCategories = [
  { name: "Aluguel / Financiamento", bucket: "Moradia" },
  { name: "Condominio", bucket: "Moradia" },
  { name: "IPTU", bucket: "Moradia" },
  { name: "Agua", bucket: "Contas" },
  { name: "Luz", bucket: "Contas" },
  { name: "Gas", bucket: "Contas" },
  { name: "Internet", bucket: "Contas" },
  { name: "Telefone / Plano", bucket: "Contas" },
  { name: "Seguro", bucket: "Contas" },
  { name: "Plano de saude", bucket: "Saude" },
  { name: "Mensalidade / Faculdade", bucket: "Educacao" },
  { name: "Transporte", bucket: "Transporte" }
];

const secondaryCategories = [
  { name: "Mercado", bucket: "Alimentacao" },
  { name: "Restaurante", bucket: "Alimentacao" },
  { name: "Delivery", bucket: "Alimentacao" },
  { name: "Cafe / Padaria", bucket: "Alimentacao" },
  { name: "Netflix", bucket: "Assinaturas" },
  { name: "Spotify", bucket: "Assinaturas" },
  { name: "Uber / 99", bucket: "Transporte" },
  { name: "Combustivel", bucket: "Transporte" },
  { name: "Farmacia", bucket: "Saude" },
  { name: "Cursos / Certificacoes", bucket: "Educacao" },
  { name: "Cinema / Eventos", bucket: "Outros" },
  { name: "Viagem", bucket: "Outros" },
  { name: "Compras Online", bucket: "Outros" },
  { name: "Imprevistos", bucket: "Outros" }
];

const menuBtn = document.getElementById("menuBtn");
const dropdown = document.getElementById("dropdown");
const logoutBtn = document.getElementById("logoutBtn");
const monthSelectorBtn = document.getElementById("monthSelectorBtn");
const monthSelectorLabel = document.getElementById("monthSelectorLabel");
const monthDropdown = document.getElementById("monthDropdown");
const monthOptions = document.getElementById("monthOptions");
const monthYearLabel = document.getElementById("monthYearLabel");

const incomeValue = document.getElementById("incomeValue");
const salaryValue = document.getElementById("salaryValue");
const extrasValue = document.getElementById("extrasValue");
const expenseValue = document.getElementById("expenseValue");
const fixedValue = document.getElementById("fixedValue");
const secondaryValue = document.getElementById("secondaryValue");
const balanceValue = document.getElementById("balanceValue");

const modal = document.getElementById("modal");
const modalTitle = document.getElementById("modalTitle");
const valueInput = document.getElementById("valueInput");
const saveBtn = document.getElementById("saveBtn");
const categorySelect = document.getElementById("categorySelect");
const fieldCategory = document.getElementById("fieldCategory");
const fieldEditTarget = document.getElementById("fieldEditTarget");
const editTargetSelect = document.getElementById("editTargetSelect");
const categoryDetailModal = document.getElementById("categoryDetailModal");
const categoryDetailTitle = document.getElementById("categoryDetailTitle");
const categoryDetailTotal = document.getElementById("categoryDetailTotal");
const categoryDetailList = document.getElementById("categoryDetailList");

let modalMode = null;
let cumulativeBalance = 0;
let evolutionIncome = new Array(12).fill(0);
let evolutionExpense = new Array(12).fill(0);
let currentState = {
  salary: 0,
  extras: 0,
  fixedExpenses: 0,
  secondaryExpenses: 0,
  buckets: { Moradia: 0, Contas: 0, Transporte: 0, Alimentacao: 0, Assinaturas: 0, Saude: 0, Educacao: 0, Outros: 0 },
  paidByBucket: {}
};

const lineChart = new Chart(document.getElementById("lineChart"), {
  type: "line",
  data: {
    labels: monthShort,
    datasets: [
      { label: "Receita", data: new Array(12).fill(0), borderColor: "#7b8cff", backgroundColor: "rgba(123,140,255,0.12)", tension: 0.35, fill: true },
      { label: "Despesas", data: new Array(12).fill(0), borderColor: "#ff6b6b", backgroundColor: "rgba(255,107,107,0.10)", tension: 0.35, fill: true }
    ]
  },
  options: { maintainAspectRatio: false }
});

const donutChart = new Chart(document.getElementById("donutChart"), {
  type: "doughnut",
  data: {
    labels: ["Moradia", "Contas", "Transporte", "Alimentacao", "Assinaturas", "Saude", "Educacao", "Outros"],
    datasets: [{
      data: new Array(8).fill(0),
      backgroundColor: ["#7b8cff", "#ff6b6b", "#5eead4", "#facc15", "#a78bfa", "#fb7185", "#60a5fa", "#94a3b8"],
      borderWidth: 0
    }]
  },
  options: {
    maintainAspectRatio: false,
    cutout: "65%",
    plugins: {
      tooltip: { callbacks: { label: (ctx) => `${ctx.label}: ${brl(ctx.raw || 0)}` } }
    }
  }
});

async function authFetch(url, options = {}) {
  const response = await fetch(`${API_BASE}${url}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(options.headers || {})
    }
  });

  if (response.status === 401) {
    localStorage.removeItem("authToken");
    window.location.href = "login.html";
    throw new Error("Sessao expirada");
  }
  return response;
}

function setCategoryOptions(list) {
  categorySelect.innerHTML = "";
  for (const item of list) {
    const option = document.createElement("option");
    option.value = item.name;
    option.textContent = item.name;
    option.dataset.bucket = item.bucket;
    categorySelect.appendChild(option);
  }
}

function totalIncome(state) {
  return state.salary + state.extras;
}

function totalExpenses(state) {
  return state.fixedExpenses + state.secondaryExpenses;
}

function updateCharts() {
  lineChart.data.datasets[0].data = [...evolutionIncome];
  lineChart.data.datasets[1].data = [...evolutionExpense];
  donutChart.data.datasets[0].data = Object.values(currentState.buckets);
  lineChart.update();
  donutChart.update();
}

function updateUI() {
  incomeValue.textContent = brl(totalIncome(currentState));
  salaryValue.textContent = brl(currentState.salary);
  extrasValue.textContent = brl(currentState.extras);
  expenseValue.textContent = brl(totalExpenses(currentState));
  fixedValue.textContent = brl(currentState.fixedExpenses);
  secondaryValue.textContent = brl(currentState.secondaryExpenses);
  balanceValue.textContent = brl(cumulativeBalance);
  monthSelectorLabel.textContent = `${monthNames[currentMonth]} ${currentYear}`;
  updateCharts();
}

async function loadDashboard() {
  const response = await authFetch(`/api/dashboard?year=${currentYear}&month=${currentMonth + 1}`);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Erro ao carregar dados.");

  currentState = data.monthState;
  cumulativeBalance = data.cumulativeBalance;
  evolutionIncome = data.evolution.income;
  evolutionExpense = data.evolution.expense;
  updateUI();
}

function renderMonthOptions() {
  monthOptions.innerHTML = "";
  monthYearLabel.textContent = String(currentYear);

  monthNames.forEach((month, index) => {
    const button = document.createElement("button");
    button.className = `month-option${index === currentMonth ? " active" : ""}`;
    button.type = "button";
    button.textContent = month;
    button.addEventListener("click", async () => {
      currentMonth = index;
      monthDropdown.classList.remove("show");
      renderMonthOptions();
      await loadDashboard();
    });
    monthOptions.appendChild(button);
  });
}

menuBtn.addEventListener("click", () => dropdown.classList.toggle("show"));
document.addEventListener("click", (event) => {
  if (!event.target.closest(".menu-container")) dropdown.classList.remove("show");
  if (!event.target.closest(".month-menu-wrap")) monthDropdown.classList.remove("show");
});

monthSelectorBtn.addEventListener("click", () => {
  dropdown.classList.remove("show");
  monthDropdown.classList.toggle("show");
});

logoutBtn.addEventListener("click", () => {
  localStorage.removeItem("authToken");
  window.location.href = "login.html";
});

function openModal(mode) {
  modalMode = mode;
  dropdown.classList.remove("show");
  valueInput.value = "";
  fieldEditTarget.style.display = "none";

  if (mode === "salario") {
    modalTitle.textContent = "Receita do mes (salario)";
    fieldCategory.style.display = "none";
  } else if (mode === "extra") {
    modalTitle.textContent = "Ganho extra";
    fieldCategory.style.display = "none";
  } else if (mode === "fixo") {
    modalTitle.textContent = "Gasto fixo";
    fieldCategory.style.display = "flex";
    setCategoryOptions(fixedCategories);
  } else if (mode === "secundario") {
    modalTitle.textContent = "Gasto secundario";
    fieldCategory.style.display = "flex";
    setCategoryOptions(secondaryCategories);
  } else if (mode === "editReceita") {
    modalTitle.textContent = "Editar receita";
    fieldCategory.style.display = "none";
    fieldEditTarget.style.display = "flex";
    editTargetSelect.innerHTML = '<option value="salary">Salario</option><option value="extras">Extras</option>';
  } else if (mode === "editDespesas") {
    modalTitle.textContent = "Editar despesas";
    fieldCategory.style.display = "none";
    fieldEditTarget.style.display = "flex";
    editTargetSelect.innerHTML = '<option value="fixedExpenses">Fixos</option><option value="secondaryExpenses">Secundarios</option>';
  } else {
    modalTitle.textContent = "Em breve";
    fieldCategory.style.display = "none";
  }

  modal.classList.add("active");
  valueInput.focus();
}

function openEditModal(type) {
  if (type === "receita") openModal("editReceita");
  if (type === "despesas") openModal("editDespesas");
}

function closeModal() {
  modal.classList.remove("active");
  modalMode = null;
  valueInput.value = "";
}

function closeCategoryDetailModal() {
  categoryDetailModal.classList.remove("active");
}

window.openModal = openModal;
window.openEditModal = openEditModal;
window.closeModal = closeModal;
window.closeCategoryDetailModal = closeCategoryDetailModal;

saveBtn.addEventListener("click", async () => {
  const value = Number(valueInput.value);
  if (!Number.isFinite(value) || value < 0) {
    valueInput.focus();
    return;
  }

  let endpoint = "/api/transacoes";
  let method = "POST";
  let payload = { year: currentYear, month: currentMonth + 1 };

  if (modalMode === "salario") {
    endpoint = "/api/transacoes/replace";
    method = "PUT";
    payload = { ...payload, tipo: "SALARIO", valor: value };
  } else if (modalMode === "extra") {
    payload = { ...payload, tipo: "EXTRA", valor: value };
  } else if (modalMode === "fixo") {
    const selected = categorySelect.options[categorySelect.selectedIndex];
    payload = {
      ...payload,
      tipo: "GASTO_FIXO",
      valor: value,
      categoriaNome: selected ? selected.value : "Ajuste manual",
      bucket: selected ? selected.dataset.bucket : "Outros"
    };
  } else if (modalMode === "secundario") {
    const selected = categorySelect.options[categorySelect.selectedIndex];
    payload = {
      ...payload,
      tipo: "GASTO_SECUNDARIO",
      valor: value,
      categoriaNome: selected ? selected.value : "Ajuste manual",
      bucket: selected ? selected.dataset.bucket : "Outros"
    };
  } else if (modalMode === "editReceita") {
    endpoint = "/api/transacoes/replace";
    method = "PUT";
    payload = { ...payload, tipo: editTargetSelect.value === "salary" ? "SALARIO" : "EXTRA", valor: value };
  } else if (modalMode === "editDespesas") {
    endpoint = "/api/transacoes/replace";
    method = "PUT";
    payload = {
      ...payload,
      tipo: editTargetSelect.value === "fixedExpenses" ? "GASTO_FIXO" : "GASTO_SECUNDARIO",
      valor: value
    };
  } else {
    closeModal();
    return;
  }

  const response = await authFetch(endpoint, { method, body: JSON.stringify(payload) });
  const data = await response.json();
  if (!response.ok) {
    alert(data.error || "Erro ao salvar.");
    return;
  }

  await loadDashboard();
  closeModal();
});

modal.addEventListener("click", (event) => {
  if (event.target === modal) closeModal();
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeModal();
});

donutChart.canvas.addEventListener("click", (event) => {
  const points = donutChart.getElementsAtEventForMode(event, "nearest", { intersect: true }, true);
  if (!points.length) return;

  const index = points[0].index;
  const bucketName = donutChart.data.labels[index];
  const total = currentState.buckets[bucketName] || 0;
  const details = currentState.paidByBucket[bucketName] || {};

  categoryDetailTitle.textContent = `Contas pagas em ${bucketName}`;
  categoryDetailTotal.textContent = `Total: ${brl(total)}`;
  categoryDetailList.innerHTML = "";

  const entries = Object.entries(details).sort((a, b) => b[1] - a[1]);
  if (!entries.length) {
    categoryDetailList.innerHTML = '<div class="detail-item"><span>Sem lancamentos nesta categoria.</span><span>-</span></div>';
  } else {
    entries.forEach(([name, value]) => {
      const item = document.createElement("div");
      item.className = "detail-item";
      item.innerHTML = `<span>${name}</span><span>${brl(value)}</span>`;
      categoryDetailList.appendChild(item);
    });
  }

  categoryDetailModal.classList.add("active");
});

categoryDetailModal.addEventListener("click", (event) => {
  if (event.target === categoryDetailModal) closeCategoryDetailModal();
});

(async () => {
  try {
    renderMonthOptions();
    await loadDashboard();
  } catch (error) {
    alert("Nao foi possivel carregar o dashboard. Verifique o backend.");
  }
})();
