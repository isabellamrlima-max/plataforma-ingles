import { requireRole, logout, firstName, renderAvatar, bindSoon, registerSW, setTitle } from "../lib/core.js";

import { minhaAgenda, hojeTexto, somarDias, deTexto, horaFim, ehLink } from "../lib/agenda-api.js";

setTitle("Área do aluno");
registerSW();

const p = await requireRole("aluno");
if (p) {
  document.getElementById("nome").textContent = firstName(p.nome) || "aluno";
  renderAvatar(document.getElementById("avatar"), p);

  document.getElementById("logout").addEventListener("click", logout);

  // Próxima aula marcada pela professora
  const box = document.getElementById("next-lesson");
  try {
    const agora = new Date();
    const hhmm = `${String(agora.getHours()).padStart(2, "0")}:${String(agora.getMinutes()).padStart(2, "0")}`;
    const prox = (await minhaAgenda(p.id)).find((a) => a.status !== "cancelada" && (a.data > hojeTexto() || horaFim(a.hora, a.duracao) > hhmm));
    if (prox) {
      const dia = prox.data === hojeTexto() ? "Hoje" : prox.data === somarDias(hojeTexto(), 1) ? "Amanhã"
        : deTexto(prox.data).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }).replace(".", "");
      const [h, m] = prox.hora.split(":").map(Number);
      const ini = deTexto(prox.data); ini.setHours(h, m);
      const min = Math.round((ini - agora) / 60000);
      const falta = min <= 0 ? "Acontecendo agora" : min < 60 ? `Começa em ${min} min` : min < 24 * 60 ? `Em ${Math.round(min / 60)} h` : "Agendada";
      box.innerHTML = `<a class="lesson" href="aluno-agenda.html">
        <div class="lesson-when"><small>${dia}</small><strong>${prox.hora}</strong></div>
        <div class="lesson-info">
          <h3>Aula de inglês</h3>
          <span class="lesson-unit"><svg><use href="assets/icons/sprite.svg#calendar"/></svg>${prox.duracao} min${prox.local ? (ehLink(prox.local) ? " · online" : " · presencial") : ""}</span>
          <span class="pill">${falta}</span>
        </div>
        <svg class="chev"><use href="assets/icons/sprite.svg#chev"/></svg>
      </a>`;
    } else box.innerHTML = `<div class="empty"><strong>Nenhuma aula agendada</strong>Quando a professora marcar sua próxima aula, ela aparece aqui.</div>`;
  } catch {
    box.innerHTML = `<div class="empty"><strong>Nenhuma aula agendada</strong>Quando a professora marcar sua próxima aula, ela aparece aqui.</div>`;
  }
  bindSoon();
}
