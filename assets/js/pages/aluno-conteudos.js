import { requireRole, logout, toast, friendlyError, registerSW, setTitle } from "../lib/core.js";
import { minhasAulas } from "../lib/aulas-api.js";
import { esc, icon } from "../lib/questoes.js";
import { minhaAgenda, CONSOME } from "../lib/agenda-api.js";
import { folhasDoAluno, visiveisAoAluno, daAula } from "../lib/folhas-api.js";
import { listaComBusca, buscaData } from "../lib/lista-ui.js";

setTitle("Minhas Aulas");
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
  let aulas = [], agenda = [];
  try { [aulas, agenda] = await Promise.all([minhasAulas(p.id), minhaAgenda(p.id, { todas: true })]); } catch (err) { toast(friendlyError(err)); }
  let folhas = [];
  try { folhas = await folhasDoAluno(p.id).then(visiveisAoAluno); } catch {}
  const folhasDe = (data, aulaAgenda) => {
    const l = folhas.filter((f) => (f.aula ? daAula(f, aulaAgenda) : f.data === data));
    return l.length ? `<div class="lesson-hws">
        <span class="lesson-hws-label">Board desta aula</span>
        ${l.map((f) => `<a class="btn btn-soft hw-go" href="folha.html?id=${encodeURIComponent(f.id)}">${icon("edit")}<span>${esc(f.titulo)}</span>${icon("chev")}</a>`).join("")}
      </div>` : "";
  };
  // aula de hoje que ainda não foi marcada como dada, mas já tem Board: aparece também
  const hojeTxt = new Date().toLocaleDateString("sv-SE");
  const dadas = agenda.filter((g) => CONSOME.includes(g.status) || (g.status === "agendada" && g.data === hojeTxt && folhas.some((f) => daAula(f, g.id))));
  const agendaDoConteudo = Object.fromEntries(dadas.filter((g) => g.conteudo_id).map((g) => [g.conteudo_id, g.id]));
  const statusDe = Object.fromEntries(dadas.filter((g) => g.conteudo_id).map((g) => [g.conteudo_id, g.status]));
  const semTema = dadas.filter((g) => !g.conteudo_id || !aulas.some((a) => a.id === g.conteudo_id));
  const selo = (st) => (st === "falta" ? `<span class="done-pill miss">Falta</span>` : st === "agendada" ? `<span class="done-pill warn">Hoje</span>` : `<span class="done-pill">${icon("check")}Dada</span>`);
  const itens = [...aulas.map((a) => ({ ...a, tipo: "aula" })), ...semTema.map((g) => ({ ...g, tipo: "pend" }))]
    .sort((a, b) => b.data.localeCompare(a.data));
  $("list").innerHTML = itens.length ? itens.map((a) => a.tipo === "pend" ? `
    <article class="lesson-card is-pending" data-busca="${buscaData(a.data)}">
      <div class="lesson-top"><span class="eyebrow">${dataLonga(a.data)} · ${a.hora}</span>${selo(a.status)}</div>
      <h3 class="hw-title muted">${a.status === "falta" ? "Aula não assistida" : a.status === "agendada" ? "Aula de hoje" : "Tema em breve"}</h3>
      ${folhasDe(a.data, a.id)}
    </article>` : `
    <article class="lesson-card" id="aula-${esc(a.id)}" data-busca="${buscaData(a.data)}">
      <div class="lesson-top"><span class="eyebrow">${dataLonga(a.data)}</span>${selo(statusDe[a.id])}</div>
      <h3 class="hw-title">${esc(a.tema)}</h3>
      ${a.observacoes ? `<p class="lesson-obs">${esc(a.observacoes)}</p>` : ""}
      ${folhasDe(a.data, agendaDoConteudo[a.id])}
      ${a.homeworks?.length ? `<div class="lesson-hws">
        <span class="lesson-hws-label">Homework desta aula</span>
        ${a.homeworks.map((h) => `<a class="btn btn-soft hw-go" href="aluno-homework-fazer.html?id=${encodeURIComponent(h.id)}">${icon("homework")}<span>${esc(h.titulo)}</span>${icon("chev")}</a>`).join("")}
      </div>` : ""}
    </article>`).join("")
    : `<div class="empty"><strong>Nenhuma aula registrada ainda</strong>Os temas das suas aulas aparecem aqui.</div>`;
  $("count").textContent = itens.length ? `${itens.length} aula(s)` : "";
  // veio do sininho (homeworks novos): leva até a aula
  if (/^#aula-/.test(location.hash)) document.querySelector(location.hash)?.scrollIntoView({ behavior: "smooth", block: "center" });
  // Boards guardados sem aula ligada (gabaritos antigos importados) ou de aulas que não aparecem acima
  const mostrados = new Set([...$("list").querySelectorAll("a[href^='folha.html']")].map((a) => a.getAttribute("href")));
  const avulsos = folhas.filter((f) => !mostrados.has(`folha.html?id=${encodeURIComponent(f.id)}`));
  if (avulsos.length) {
    $("list").insertAdjacentHTML("beforeend", `<article class="lesson-card">
      <div class="lesson-top"><span class="eyebrow">Outros Boards</span></div>
      <div class="lesson-hws">${avulsos.map((f) => `<a class="btn btn-soft hw-go" href="folha.html?id=${encodeURIComponent(f.id)}">${icon("edit")}<span>${esc(f.titulo)} · ${f.data.split("-").reverse().join("/")}</span>${icon("chev")}</a>`).join("")}</div>
    </article>`);
  }  listaComBusca($("list"), { item: ":scope > .lesson-card" });

}
