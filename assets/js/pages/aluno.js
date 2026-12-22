import { convidarInstalacao } from "../lib/instalar.js";
import { requireRole, logout, firstName, bindSoon, registerSW, setTitle } from "../lib/core.js";
import { pedirFoto } from "../lib/foto-ui.js";
import { oferecerAvisos } from "../lib/push-ui.js";

import { meuResumo } from "../lib/financeiro-api.js";
import { cartaoAtual } from "../lib/financeiro-ui.js";
import { minhaAgenda, hojeTexto, somarDias, deTexto, horaFim, ehLink } from "../lib/agenda-api.js";

setTitle("Área do aluno");
registerSW();

const p = await requireRole("aluno");
if (p) {
  document.getElementById("nome").textContent = firstName(p.nome) || "aluno";
  // subiu de nível: o aviso "Level up" vem primeiro (foto e avisos ficam para a próxima vez)
  const levelUp = p.nivel_aviso ? await import("../lib/level-up.js").then((m) => m.mostrarLevelUp(p)).catch(() => false) : false;
  if (!levelUp) { pedirFoto(p); oferecerAvisos(p).catch(() => {}); }

  document.getElementById("logout").addEventListener("click", logout);

  // Avisos da professora (em destaque) e contagem de Tips
  import("../lib/mural-api.js").then(async (m) => {
    const posts = await m.postsPublicados();
    const avisos = posts.filter((x) => x.tipo === "aviso").slice(0, 3);
    const box = document.getElementById("home-avisos");
    box.hidden = !avisos.length;
    box.innerHTML = avisos.map((x) => `
      <a class="aviso-card" href="aluno-tips.html#post-${x.id}">
        <span class="aviso-ico"><svg aria-hidden="true"><use href="assets/icons/sprite.svg#megaphone"/></svg></span>
        <div><small>Aviso da teacher</small><h3>${x.titulo.replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";")}</h3><p class="aviso-resumo">${x.texto.replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";")}</p></div>
      </a>`).join("");
    const novos = m.naoLidos(posts, p).filter((x) => x.tipo === "tip").length;
    if (novos) document.getElementById("tips-sub").textContent = novos === 1 ? "1 dica nova" : `${novos} dicas novas`;
  }).catch(() => {});

  // Meu pacote (financeiro)
  meuResumo(p.id)
    .then((r) => {
      document.getElementById("pack").innerHTML = cartaoAtual(r, { aluno: true });
      if (r?.mensal) document.getElementById("t-pack").textContent = "Minha mensalidade";
    })
    .catch(() => { document.getElementById("pack").innerHTML = cartaoAtual(null, { aluno: true }); });

  // Próximas aulas: a primeira em destaque, as outras em lista
  const box = document.getElementById("next-lesson");
  const vazio = `<div class="empty"><strong>Nenhuma aula agendada</strong>Quando a professora marcar sua próxima aula, ela aparece aqui.</div>`;
  try {
    const agora = new Date();
    const hhmm = `${String(agora.getHours()).padStart(2, "0")}:${String(agora.getMinutes()).padStart(2, "0")}`;
    const futuras = (await minhaAgenda(p.id)).filter((a) => !["realizada", "falta"].includes(a.status) && (a.data > hojeTexto() || horaFim(a.hora, a.duracao) > hhmm));
    const prox = futuras.find((a) => a.status === "agendada");
    const resto = futuras.filter((a) => a !== prox);
    const dia = (s, longo) => s === hojeTexto() ? "Hoje" : s === somarDias(hojeTexto(), 1) ? "Amanhã"
      : deTexto(s).toLocaleDateString("pt-BR", longo ? { weekday: "long", day: "2-digit", month: "2-digit" } : { weekday: "short", day: "2-digit", month: "2-digit" }).replace(".", "");
    const tipo = (a) => (a.local ? (ehLink(a.local) ? " · online" : " · presencial") : "");
    let html = "";
    if (prox) {
      const [h, m] = prox.hora.split(":").map(Number);
      const ini = deTexto(prox.data); ini.setHours(h, m);
      const min = Math.round((ini - agora) / 60000);
      const falta = min <= 0 ? "Acontecendo agora" : min < 60 ? `Começa em ${min} min` : min < 24 * 60 ? `Em ${Math.round(min / 60)} h` : `Em ${Math.round(min / 1440)} dia(s)`;
      html += `<a class="lesson" href="aluno-agenda.html">
        <div class="lesson-when"><small>${dia(prox.data)}</small><strong>${prox.hora}</strong></div>
        <div class="lesson-info">
          <h3>Aula de inglês</h3>
          <span class="lesson-unit"><svg><use href="assets/icons/sprite.svg#calendar"/></svg>${prox.duracao} min${tipo(prox)}</span>
          <span class="pill">${falta}</span>
        </div>
        <svg class="chev"><use href="assets/icons/sprite.svg#chev"/></svg>
      </a>`;
    }
    if (resto.length) {
      html += `<div class="agenda next-list">${resto.map((a) => `
        <a class="row-card ${a.status === "cancelada" ? "is-cancel" : ""}" href="aluno-agenda.html">
          <strong>${a.hora}</strong>
          <span><b>${dia(a.data, true)}</b>${a.status === "cancelada" ? "Cancelada" : `${a.duracao} min${tipo(a)}`}</span>
          <svg class="chev"><use href="assets/icons/sprite.svg#chev"/></svg>
        </a>`).join("")}</div>`;
    }
    box.innerHTML = html || vazio;
  } catch {
    box.innerHTML = vazio;
  }
  bindSoon();
}

// Convite para instalar como app (iPhone: passo a passo; Android: botão)
if (p) convidarInstalacao({ perfil: p });
