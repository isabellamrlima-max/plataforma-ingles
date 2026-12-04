import { requireRole, logout, toast, friendlyError, registerSW, setTitle, renderAvatar, firstName, setUnsaved } from "../lib/core.js";
import { listarAlunosBasico } from "../lib/alunos-api.js";
import { listarAulas, salvarAula, excluirAula } from "../lib/aulas-api.js";
import { esc, icon } from "../lib/questoes.js";
import { criarSeletor } from "../lib/seletor-alunos.js";
import { obterItem, definirStatus } from "../lib/agenda-api.js";

setTitle("Conteúdos");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("professora");
const hoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dataLonga = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  const txt = new Date(y, m - 1, d).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
  return txt.charAt(0).toUpperCase() + txt.slice(1);
};

let alunos = [];
let aulas = [];
let seletor = null;
let daAgenda = new URLSearchParams(location.search).get("agenda"); // veio de "Marcar como dada"
let editando = null;
let filtro = "";
const porId = () => Object.fromEntries(alunos.map((a) => [a.id, a]));

// ---------- Filtro por aluno na lista ----------
function renderFiltro() {
  const usados = new Set(aulas.flatMap((a) => a.alunos));
  const lista = alunos.filter((a) => usados.has(a.id));
  $("filter").hidden = !lista.length;
  $("filter").innerHTML = `<button type="button" class="sf" data-f="" aria-pressed="${!filtro}"><span class="sf-all">Todos</span></button>` +
    lista.map((a) => `<button type="button" class="sf" data-f="${esc(a.id)}" aria-pressed="${filtro === a.id}" title="${esc(a.nome)}">
      <span class="avatar sm" data-av="${esc(a.id)}"></span><span class="sf-name">${esc(firstName(a.nome))}</span></button>`).join("");
  lista.forEach((a) => renderAvatar($("filter").querySelector(`[data-av="${CSS.escape(a.id)}"]`), a));
}

function renderAulas() {
  const mapa = porId();
  const lista = aulas.filter((a) => !filtro || a.alunos.includes(filtro));
  $("list").innerHTML = lista.length ? lista.map((a) => {
    const presentes = a.alunos.map((id) => mapa[id]).filter(Boolean);
    return `<article class="lesson-card ${editando === a.id ? "is-editing" : ""}">
      <span class="eyebrow">${dataLonga(a.data)}</span>
      <h3 class="hw-title">${esc(a.tema)}</h3>
      ${a.observacoes ? `<p class="lesson-obs">${esc(a.observacoes)}</p>` : ""}
      <div class="lesson-people">
        <span class="stack">${presentes.slice(0, 6).map((s) => `<span class="avatar xs" data-av="${esc(s.id)}" title="${esc(s.nome)}"></span>`).join("")}</span>
        <span class="hint">${presentes.length ? esc(presentes.map((s) => firstName(s.nome)).join(", ")) : "Sem alunos"}</span>
      </div>
      <div class="hw-actions">
        <button class="act primary" type="button" data-edit="${a.id}">${icon("edit")}Editar</button>
        <button class="act danger" type="button" data-del="${a.id}">${icon("trash")}Excluir</button>
      </div>
    </article>`;
  }).join("")
    : `<div class="empty"><strong>${aulas.length ? "Nenhuma aula com esse aluno" : "Nenhuma aula registrada"}</strong>${aulas.length ? "Escolha outro aluno ou “Todos”." : "Use o formulário para registrar a primeira."}</div>`;
  $("list").querySelectorAll("[data-av]").forEach((el) => { const s = mapa[el.dataset.av]; if (s) renderAvatar(el, s); });
  $("count").textContent = aulas.length ? `${lista.length} de ${aulas.length}` : "";
}

function say(msg, kind = "err") {
  const a = $("a-alert");
  a.className = `alert ${kind} show`;
  a.textContent = msg;
}

function limparForm() {
  editando = null;
  daAgenda = null;
  seletor.set([]);
  $("f-aula").reset();
  $("a-data").value = hoje();
  $("t-form").textContent = "Nova aula";
  $("form-lead").textContent = "Tema, data e os alunos da aula.";
  $("btn-save").textContent = "Registrar aula";
  $("btn-cancel").hidden = true;
  $("a-alert").className = "alert";
  setUnsaved(false);
  renderAulas();
}

function editar(id) {
  const a = aulas.find((x) => x.id === id);
  if (!a) return;
  editando = id;
  $("a-tema").value = a.tema;
  $("a-data").value = a.data;
  $("a-obs").value = a.observacoes;
  seletor.set(a.alunos);
  $("t-form").textContent = "Editar aula";
  $("form-lead").textContent = "Altere e salve.";
  $("btn-save").textContent = "Salvar alterações";
  $("btn-cancel").hidden = false;
  renderAulas();
  $("f-aula").closest(".panel").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function carregar() {
  try { aulas = await listarAulas(); } catch (err) { aulas = []; toast(friendlyError(err)); }
  renderFiltro();
  renderAulas();
}

if (p) {
  $("logout").addEventListener("click", logout);
  $("a-data").value = hoje();
  try { alunos = await listarAlunosBasico(); } catch (err) { toast(friendlyError(err)); }
  seletor = criarSeletor("pick", alunos, { aoMudar: () => setUnsaved(true) });
  await carregar();

  // Vindo da Agenda: já preenche data e alunos da aula marcada
  if (daAgenda) {
    try {
      const g = await obterItem(daAgenda);
      if (g) {
        $("a-data").value = g.data;
        seletor.set(g.alunos);
        $("form-lead").textContent = `Aula das ${g.hora} na agenda. Escreva o tema para marcá-la como dada.`;
        $("btn-cancel").hidden = false;
        $("a-tema").focus();
      } else daAgenda = null;
    } catch { daAgenda = null; }
  }

  $("f-aula").addEventListener("input", () => setUnsaved(true));
  $("btn-cancel").addEventListener("click", () => { if (daAgenda) history.replaceState(null, "", location.pathname); limparForm(); });

  $("f-aula").addEventListener("submit", async (e) => {
    e.preventDefault();
    const tema = $("a-tema").value.trim();
    const data = $("a-data").value;
    if (!tema) return say("Escreva o tema da aula.");
    if (!data) return say("Informe a data da aula.");
    if (!seletor.get().length) return say("Selecione pelo menos um aluno.");
    const btn = $("btn-save");
    btn.disabled = true;
    try {
      const novoId = await salvarAula({ id: editando, tema, data, alunos: seletor.get(), observacoes: $("a-obs").value });
      if (daAgenda && !editando) {
        await definirStatus(daAgenda, "realizada", novoId);
        history.replaceState(null, "", location.pathname);
      }
      toast(editando ? "Aula atualizada." : daAgenda ? "Aula registrada e marcada como dada na agenda." : "Aula registrada.");
      limparForm();
      await carregar();
    } catch (err) {
      say(friendlyError(err));
    }
    btn.disabled = false;
  });

  $("filter").addEventListener("click", (e) => {
    const b = e.target.closest(".sf");
    if (!b) return;
    filtro = b.dataset.f;
    renderFiltro();
    renderAulas();
  });

  $("list").addEventListener("click", async (e) => {
    const ed = e.target.closest("[data-edit]");
    if (ed) return editar(ed.dataset.edit);
    const del = e.target.closest("[data-del]");
    if (!del) return;
    const a = aulas.find((x) => x.id === del.dataset.del);
    if (!confirm(`Excluir a aula “${a.tema}” de ${a.data.split("-").reverse().join("/")}?`)) return;
    try {
      await excluirAula(a.id);
      if (editando === a.id) limparForm();
      toast("Aula excluída.");
      await carregar();
    } catch (err) { toast(friendlyError(err)); }
  });
}
