import { convidarInstalacao } from "../lib/instalar.js";
import { requireRole, logout, renderAvatar, firstName, bindSoon, registerSW, setTitle } from "../lib/core.js";
import { contarPendentes } from "../lib/convites-api.js";
import { listarPeriodo, hojeTexto } from "../lib/agenda-api.js";
import { listarAlunosBasico } from "../lib/alunos-api.js";

setTitle("Área da professora");
registerSW();

const p = await requireRole("professora");
if (p) {
  renderAvatar(document.getElementById("avatar"), p);

  document.getElementById("logout").addEventListener("click", logout);

  // Financeiro: quantos alunos com pagamento pendente
  import("../lib/financeiro-api.js").then(async (m) => {
    const { porAluno } = await m.resumoGeral();
    const rs = Object.values(porAluno);
    const conferir = rs.filter((r) => r.emAnalise?.length).length;
    const n = rs.filter((r) => r.pendente).length;
    if (conferir) document.getElementById("fin-sub").textContent = `${conferir} pagamento(s) Pix para conferir`;
    else if (n) document.getElementById("fin-sub").textContent = `${n} aluno(s) com pagamento pendente`;
  }).catch(() => {});

  // Aulas de hoje (da Agenda)
  const box = document.getElementById("agenda");
  try {
    const hoje = hojeTexto();
    const [aulas, alunos] = await Promise.all([listarPeriodo(hoje, hoje), listarAlunosBasico()]);
    const nome = Object.fromEntries(alunos.map((a) => [a.id, firstName(a.nome)]));
    const ativas = aulas.filter((a) => a.status !== "cancelada");
    box.innerHTML = ativas.length
      ? `<div class="agenda">${ativas.map((a) => `<a class="row-card" href="prof-agenda.html"><strong>${a.hora}</strong><span>${a.alunos.map((id) => nome[id]).filter(Boolean).join(", ") || "Aula"}${a.status === "realizada" ? " · dada ✓" : a.status === "falta" ? " · falta" : ""}</span><svg class="chev"><use href="assets/icons/sprite.svg#chev"/></svg></a>`).join("")}</div>`
      : `<div class="empty"><strong>Agenda livre hoje</strong>As aulas do dia aparecem aqui.</div>`;
  } catch {
    box.innerHTML = `<div class="empty"><strong>Agenda livre hoje</strong>As aulas do dia aparecem aqui.</div>`;
  }
  bindSoon();

  // Quantos alunos ainda não fizeram o primeiro acesso
  try {
    const pend = await contarPendentes();
    if (pend) document.getElementById("pend-count").textContent = `${pend} aguardando primeiro acesso`;
  } catch {}
}

// Convite para instalar como app (iPhone: passo a passo; Android: botão)
if (p) convidarInstalacao({ perfil: p });
