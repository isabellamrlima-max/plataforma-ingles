import { requireRole, logout, toast, friendlyError, registerSW, setTitle, renderAvatar } from "../lib/core.js";
import { NIVEIS } from "../lib/homework-api.js";
import { listarAlunos } from "../lib/alunos-api.js";
import { esc, icon } from "../lib/questoes.js";
import { abrirEnviarHomework } from "../lib/enviar-hw-ui.js";

setTitle("Meus Alunos");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("professora");
let all = [];
let nivel = "todos";
const nota = (n) => String(n).replace(".", ",");
const quando = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  const dias = Math.floor((Date.now() - d) / 864e5);
  if (dias <= 0) return "hoje";
  if (dias === 1) return "ontem";
  if (dias < 7) return `há ${dias} dias`;
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
};

function renderChips() {
  const opts = [["todos", "Todos"], ...NIVEIS.map((n) => [n, n]), ["", "Sem nível"]];
  $("f-nivel").innerHTML = opts.map(([v, l]) => `<button class="chip" type="button" data-n="${esc(v)}" aria-pressed="${v === nivel}">${l}</button>`).join("");
}

function render() {
  const q = $("f-q").value.trim().toLowerCase();
  const rows = all.filter((a) => (nivel === "todos" || (a.nivel || "") === nivel)
    && (!q || a.nome.toLowerCase().includes(q) || a.email.includes(q)));
  $("list").innerHTML = rows.length ? rows.map((a) => `
    <a class="hw-card student-card" href="prof-aluno.html?id=${encodeURIComponent(a.id)}">
      <div class="student-row">
        <span class="avatar sm" data-avatar="${esc(a.id)}"></span>
        <div style="min-width:0">
          <h3 class="hw-title">${esc(a.nome)}</h3>
          <div class="hw-meta" style="margin-top:4px">
            <span>${a.nivel ? esc(a.nivel) : "Sem nível"}</span>
            <span>${a.envios ? `${a.envios} ${a.envios === 1 ? "envio" : "envios"}` : "Nenhum envio ainda"}</span>
            ${a.media !== null ? `<span>média ${nota(a.media)}</span>` : ""}
            ${a.ultimo ? `<span>último ${quando(a.ultimo)}</span>` : ""}
          </div>
          ${a.pendentes ? `<span class="tag" style="display:inline-block;margin-top:8px">${a.pendentes} homework(s) novo(s)</span>` : ""}
        </div>
      </div>
      ${icon("chev", "chev")}
    </a>`).join("")
    : `<div class="empty"><strong>${all.length ? "Nenhum aluno encontrado" : "Nenhum aluno ainda"}</strong>${all.length ? "Tente outro filtro." : "Os alunos aparecem aqui depois do primeiro acesso."}</div>`;
  rows.forEach((a) => { const el = $("list").querySelector(`[data-avatar="${CSS.escape(a.id)}"]`); if (el) renderAvatar(el, a); });
  $("count").textContent = all.length ? `${all.length} aluno(s)` : "";
}

if (p) {
  $("logout").addEventListener("click", logout);
  renderChips();
  $("f-nivel").addEventListener("click", (e) => {
    const b = e.target.closest("[data-n]");
    if (!b) return;
    nivel = b.dataset.n;
    renderChips();
    render();
  });
  $("f-q").addEventListener("input", render);
  try { all = await listarAlunos(); } catch (err) { toast(friendlyError(err)); }
  render();
  $("btn-enviar-hw").addEventListener("click", () => abrirEnviarHomework({ alunos: all }));
}
