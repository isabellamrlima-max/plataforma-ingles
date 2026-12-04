import { requireRole, logout, toast, friendlyError, registerSW, setTitle } from "../lib/core.js";
import { minhasAulas } from "../lib/aulas-api.js";
import { esc } from "../lib/questoes.js";

setTitle("Conteúdos");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("aluno");
const dataLonga = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  const txt = new Date(y, m - 1, d).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
  return txt.charAt(0).toUpperCase() + txt.slice(1);
};

if (p) {
  $("logout").addEventListener("click", logout);
  let aulas = [];
  try { aulas = await minhasAulas(p.id); } catch (err) { toast(friendlyError(err)); }
  $("list").innerHTML = aulas.length ? aulas.map((a) => `
    <article class="lesson-card">
      <span class="eyebrow">${dataLonga(a.data)}</span>
      <h3 class="hw-title">${esc(a.tema)}</h3>
      ${a.observacoes ? `<p class="lesson-obs">${esc(a.observacoes)}</p>` : ""}
    </article>`).join("")
    : `<div class="empty"><strong>Nenhuma aula registrada ainda</strong>Os temas das suas aulas aparecem aqui.</div>`;
  $("count").textContent = aulas.length ? `${aulas.length} aula(s)` : "";
}
