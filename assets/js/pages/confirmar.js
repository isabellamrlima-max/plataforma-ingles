import { requireRole, logout, toast, friendlyError, registerSW, setTitle } from "../lib/core.js";
import { obterItem, responderConfirmacao, deTexto, horaFim, hojeTexto } from "../lib/agenda-api.js";
import { lerSala, linkDaAula } from "../lib/rotina-api.js";
import { minhaSala } from "../lib/externos-api.js";
import { folhasDoAluno, daAula, boardAtivo } from "../lib/folhas-api.js";
import { esc, icon } from "../lib/questoes.js";

setTitle("Confirmar aula");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("aluno");
const id = new URLSearchParams(location.search).get("id");

async function pintar() {
  let a = null, sala = "";
  try {
    let propria = "";
    [a, sala, propria] = await Promise.all([obterItem(id), lerSala().catch(() => ""), p?.id ? minhaSala(p.id) : ""]);
    sala = propria || sala;
  } catch (err) { toast(friendlyError(err)); }
  if (!a || !a.alunos.includes(p.id)) { $("box").innerHTML = `<div class="empty"><strong>Aula não encontrada</strong>Ela pode ter sido remarcada. Veja suas próximas aulas.</div>`; return; }
  const quando = `${a.data === hojeTexto() ? "Hoje, " : ""}${deTexto(a.data).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" })}`;
  const resp = a.confirmacoes?.[p.id];
  // a aula acontece no Board (com o vídeo ao vivo): sem Board, o link antigo da sala
  const fb = (await folhasDoAluno(p.id).catch(() => [])).filter((x) => daAula(x, a.id) && boardAtivo(x) && !x.importado).sort((x, y) => (y.aula === a.id) - (x.aula === a.id))[0];
  const link = fb ? `folha.html?id=${encodeURIComponent(fb.id)}` : linkDaAula(a, sala);
  $("box").innerHTML = `
    <article class="conf-card">
      <span class="eyebrow">Aula de inglês</span>
      <h2>${esc(quando)}</h2>
      <p class="conf-hora">${a.hora} – ${horaFim(a.hora, a.duracao)}</p>
      ${a.status !== "agendada" ? `<p class="hint">Esta aula já foi ${a.status === "cancelada" ? "cancelada" : "registrada"}.</p>`
        : resp === "confirmada" ? `<p class="conf-ok">${icon("check")}Presença confirmada. Até lá!</p>
            ${link ? `<a class="btn btn-primary" href="${esc(link)}"${fb ? "" : ` target="_blank" rel="noopener"`}>Entrar na aula</a>` : ""}
            <button class="text-link" type="button" data-r="remarcar">Preciso remarcar</button>`
        : resp === "remarcar" ? `<p class="conf-warn">Você pediu para remarcar. A teacher Isabella vai combinar outro horário com você.</p>
            <button class="btn btn-soft" type="button" data-r="confirmada">Consigo ir, confirmar presença</button>`
        : `<div class="conf-acoes">
            <button class="btn btn-primary" type="button" data-r="confirmada">${icon("check")}Confirmo minha presença</button>
            <button class="btn btn-soft" type="button" data-r="remarcar">Preciso remarcar</button>
          </div>
          <p class="hint">Desmarcar com antecedência permite remarcar. Falta ou aviso em cima da hora conta como aula dada.</p>`}
    </article>`;
}

if (p) {
  $("logout").addEventListener("click", logout);
  await pintar();
  $("box").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-r]");
    if (!b) return;
    b.disabled = true;
    try {
      await responderConfirmacao(id, p.id, b.dataset.r);
      toast(b.dataset.r === "confirmada" ? "Presença confirmada. Obrigado!" : "Pedido enviado. A teacher vai falar com você.");
      await pintar();
    } catch (err) { b.disabled = false; toast(friendlyError(err)); }
  });
}
