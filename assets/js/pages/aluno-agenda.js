import { requireRole, logout, toast, friendlyError, registerSW, setTitle } from "../lib/core.js";
import { minhaAgenda, CONSOME, deTexto, hojeTexto, somarDias, horaFim, ehLink, linkGoogleAgenda, arquivoIcs } from "../lib/agenda-api.js";
import { esc, icon } from "../lib/questoes.js";
import { folhasDoAluno, visiveisAoAluno, daAula, boardAtivo } from "../lib/folhas-api.js";
import { lerSala, linkDaAula } from "../lib/rotina-api.js";
import { minhaSala } from "../lib/externos-api.js";
import { listaComBusca, buscaData } from "../lib/lista-ui.js";

setTitle("Agenda");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("aluno");

const quando = (s) => {
  if (s === hojeTexto()) return "Hoje";
  if (s === somarDias(hojeTexto(), 1)) return "Amanhã";
  const t = deTexto(s).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

if (p) {
  $("logout").addEventListener("click", logout);
  let todas = [];
  try { todas = await minhaAgenda(p.id, { todas: true }); } catch (err) { toast(friendlyError(err)); }
  let todosBoards = [], sala = "";
  try {
    let propria = "";
    [todosBoards, sala, propria] = await Promise.all([folhasDoAluno(p.id), lerSala().catch(() => ""), minhaSala(p.id)]);
    sala = propria || sala; // o link próprio do aluno vale mais que o geral
  } catch {}
  const boards = visiveisAoAluno(todosBoards);
  // a aula acontece no Board (vídeo ao vivo lá dentro): "Entrar na aula" leva ao Board dela —
  // mesmo antes de a teacher iniciar (o aluno espera lá e entra sozinho); sem Board, o link antigo da sala
  const entrarEm = (a) => {
    const f = todosBoards.filter((x) => daAula(x, a.id) && boardAtivo(x) && !x.importado).sort((x, y) => (y.aula === a.id) - (x.aula === a.id))[0];
    return f ? `folha.html?id=${encodeURIComponent(f.id)}` : linkDaAula(a, sala);
  };
  const boardsDe = (a) => (entrarEm(a).startsWith("folha.html") ? [] : boards.filter((f) => daAula(f, a.id)))
    .map((f) => `<a class="btn btn-soft" href="folha.html?id=${encodeURIComponent(f.id)}">${icon("edit")}Abrir meu Board</a>`).join("");
  const aulas = todas.filter((a) => !CONSOME.includes(a.status) && a.data >= hojeTexto());
  const dadas = todas.filter((a) => CONSOME.includes(a.status)).reverse();
  const dataCurta = (s) => { const t = deTexto(s).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }).replace(".", ""); return t.charAt(0).toUpperCase() + t.slice(1); };
  $("hist").innerHTML = dadas.length ? dadas.map((a) => `
    <div class="row-card ${a.status === "falta" ? "is-miss" : ""}" data-busca="${buscaData(a.data)}">
      <strong>${a.hora}</strong>
      <span><b>${dataCurta(a.data)}</b>${a.status === "falta" ? "Conta como aula dada" : `${a.duracao} min`}</span>
      ${a.status === "falta" ? `<span class="done-pill miss">Falta</span>` : `<span class="done-pill">${icon("check")}Dada</span>`}
    </div>`).join("")
    : `<div class="empty"><strong>Nenhuma aula dada ainda</strong>As aulas que você já teve aparecem aqui.</div>`;
  const faltas = dadas.filter((a) => a.status === "falta").length, presencas = dadas.length - faltas;
  $("hist-resumo").hidden = !dadas.length;
  $("hist-resumo").innerHTML = `<b>${presencas} ${presencas === 1 ? "presença" : "presenças"} · ${faltas} ${faltas === 1 ? "falta" : "faltas"}.</b> O tema, o Board e o homework de cada aula ficam em <a class="text-link" href="aluno-conteudos.html">Minhas Aulas</a>.`;
  listaComBusca($("hist"), { item: ":scope > .row-card", placeholder: "Buscar pela data (ex.: 09/12)" });
  $("list").innerHTML = aulas.length ? aulas.map((a) => `
    <article class="ag-card st-${a.status}">
      <div class="ag-when"><small>${quando(a.data)}</small><strong>${a.hora}</strong><span>até ${horaFim(a.hora, a.duracao)}</span></div>
      <div class="ag-info">
        ${a.status === "cancelada" ? `<span class="slot-tag">Cancelada</span>` : ""}
        ${a.local ? `<p class="ag-local">${ehLink(a.local) ? "Aula online" : esc(a.local)}</p>` : `<p class="ag-local">${a.duracao} min</p>`}
        ${a.obs ? `<p class="hint">${esc(a.obs)}</p>` : ""}
        ${a.status !== "agendada" ? "" : `<div class="ag-actions">
          ${a.confirmacoes?.[p.id] === "confirmada" ? `<span class="tag pub">Presença confirmada</span>`
            : a.confirmacoes?.[p.id] === "remarcar" ? `<a class="tag warn" href="confirmar.html?id=${encodeURIComponent(a.id)}">Pediu para remarcar</a>`
            : `<a class="btn btn-soft" href="confirmar.html?id=${encodeURIComponent(a.id)}">${icon("check")}Confirmar presença</a>`}
          ${boardsDe(a)}
          ${entrarEm(a) ? `<a class="btn btn-primary" href="${esc(entrarEm(a))}"${entrarEm(a).startsWith("folha.html") ? "" : ` target="_blank" rel="noopener"`}>Entrar na aula</a>` : ""}
          <a class="act" href="${linkGoogleAgenda(a)}" target="_blank" rel="noopener">${icon("calendar")}Google Agenda</a>
          <button class="act" type="button" data-ics="${esc(a.id)}">${icon("calendar")}Salvar no celular</button>
        </div>`}
      </div>
    </article>`).join("")
    : `<div class="empty"><strong>Nenhuma aula marcada</strong>Quando a teacher agendar sua próxima aula, ela aparece aqui.</div>`;
  const ativas = aulas.filter((a) => a.status !== "cancelada").length;
  $("count").textContent = ativas ? `${ativas} aula(s) marcada(s)` : "";

  // "Faltas/Presença" da tela inicial: a lista carrega depois da página, então leva até lá agora
  if (location.hash === "#historico") $("historico").scrollIntoView({ block: "start" });

  $("list").addEventListener("click", (e) => {
    const b = e.target.closest("[data-ics]");
    if (!b) return;
    const a = aulas.find((x) => x.id === b.dataset.ics);
    const url = URL.createObjectURL(arquivoIcs(a));
    const link = Object.assign(document.createElement("a"), { href: url, download: `aula-${a.data}.ics` });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });
}
