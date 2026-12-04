import { requireRole, logout, toast, friendlyError, registerSW, setTitle } from "../lib/core.js";
import { minhaAgenda, deTexto, hojeTexto, somarDias, horaFim, ehLink, linkGoogleAgenda, arquivoIcs } from "../lib/agenda-api.js";
import { esc, icon } from "../lib/questoes.js";

setTitle("Minhas aulas");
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
  let aulas = [];
  try { aulas = await minhaAgenda(p.id); } catch (err) { toast(friendlyError(err)); }
  $("list").innerHTML = aulas.length ? aulas.map((a) => `
    <article class="ag-card st-${a.status}">
      <div class="ag-when"><small>${quando(a.data)}</small><strong>${a.hora}</strong><span>até ${horaFim(a.hora, a.duracao)}</span></div>
      <div class="ag-info">
        ${a.status === "cancelada" ? `<span class="slot-tag">Cancelada</span>` : a.status === "realizada" ? `<span class="slot-tag ok">Aula dada</span>` : ""}
        ${a.local ? `<p class="ag-local">${ehLink(a.local) ? "Aula online" : esc(a.local)}</p>` : `<p class="ag-local">${a.duracao} min</p>`}
        ${a.obs ? `<p class="hint">${esc(a.obs)}</p>` : ""}
        ${a.status !== "agendada" ? "" : `<div class="ag-actions">
          ${ehLink(a.local) ? `<a class="btn btn-primary" href="${esc(a.local)}" target="_blank" rel="noopener">Entrar na aula</a>` : ""}
          <a class="act" href="${linkGoogleAgenda(a)}" target="_blank" rel="noopener">${icon("calendar")}Google Agenda</a>
          <button class="act" type="button" data-ics="${esc(a.id)}">${icon("calendar")}Salvar no celular</button>
        </div>`}
      </div>
    </article>`).join("")
    : `<div class="empty"><strong>Nenhuma aula marcada</strong>Quando a professora agendar sua próxima aula, ela aparece aqui.</div>`;
  const ativas = aulas.filter((a) => a.status !== "cancelada").length;
  $("count").textContent = ativas ? `${ativas} aula(s) marcada(s)` : "";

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
