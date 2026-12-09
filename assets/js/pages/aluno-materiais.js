import { requireRole, logout, toast, friendlyError, registerSW, setTitle } from "../lib/core.js";
import { folhasDoAluno } from "../lib/folhas-api.js";
import { esc, icon } from "../lib/questoes.js";

setTitle("Materiais");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("aluno");

if (p) {
  $("logout").addEventListener("click", logout);
  let folhas = [];
  try { folhas = await folhasDoAluno(p.id); } catch (err) { toast(friendlyError(err)); }
  $("list").innerHTML = folhas.length ? folhas.map((f) => `
    <a class="mat-card" href="folha.html?id=${encodeURIComponent(f.id)}">
      ${f.capa ? `<img src="${esc(f.capa)}" alt="" loading="lazy">` : `<span class="mat-nocapa">Sem capa</span>`}
      <span class="mat-body">
        <b>${esc(f.titulo)}</b>
        <small>Aula de ${f.data.split("-").reverse().join("/")}</small>
        ${f.concluida ? `<span class="done-pill">${icon("check")}Concluída</span>` : `<span class="done-pill warn">Em andamento</span>`}
      </span>
    </a>`).join("")
    : `<div class="empty"><strong>Nenhum material ainda</strong>Quando a teacher usar um material na sua aula, ele aparece aqui.</div>`;
}
