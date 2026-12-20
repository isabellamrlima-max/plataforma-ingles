import { requireRole, logout, toast, friendlyError, registerSW, setTitle, HOME } from "../lib/core.js";
import { aplicarVoltar } from "../lib/caminho.js";
import { dadosRelatorio } from "../lib/relatorio-api.js";
import { listarAlunosBasico } from "../lib/alunos-api.js";
import { nomeMes, somarMes, mesAtual } from "../lib/mensal-api.js";
import { deTexto } from "../lib/agenda-api.js";
import { esc, icon } from "../lib/questoes.js";

setTitle("Relatório do mês");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole(null);
const params = new URLSearchParams(location.search);
const nota = (n) => String(n).replace(".", ",");
const dia = (d) => deTexto(d).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }).replace(".", "");

if (p) {
  const prof = p.papel === "professora";
  const uid = prof ? params.get("aluno") : p.id;
  let mes = /^\d{4}-\d{2}$/.test(params.get("mes") || "") ? params.get("mes") : mesAtual();
  $("home").href = HOME[p.papel];
  $("voltar").href = prof ? `prof-aluno.html?id=${encodeURIComponent(uid)}` : "aluno-conteudos.html";
  $("voltar-txt").textContent = prof ? "Aluno" : "Minhas Aulas"; aplicarVoltar();
  $("logout").addEventListener("click", logout);
  let nomeAluno = p.nome;
  if (prof) { try { nomeAluno = (await listarAlunosBasico()).find((a) => a.id === uid)?.nome || "Aluno"; } catch {} }
  $("nome").textContent = nomeAluno;

  async function pintar() {
    history.replaceState(null, "", `?${prof ? `aluno=${encodeURIComponent(uid)}&` : ""}mes=${mes}`);
    $("mes-nome").textContent = nomeMes(mes);
    $("mes-prox").disabled = mes >= mesAtual();
    setTitle(`${nomeAluno} · ${nomeMes(mes)}`);
    let r;
    try { r = await dadosRelatorio(uid, mes); } catch (err) { toast(friendlyError(err)); return; }
    $("stats").innerHTML = [["Aulas dadas", r.dadas], ["Faltas", r.faltas], ["Homeworks enviados", r.envios.length], ["Média nos homeworks", r.media == null ? "—" : nota(r.media)]]
      .map(([l, v]) => `<div class="stat"><span class="eyebrow">${l}</span><b>${v}</b></div>`).join("");
    $("aulas").innerHTML = r.aulas.length ? r.aulas.map((a) => `
      <article class="tl-aula">
        <div class="tl-top"><span class="eyebrow">${dia(a.data)}${a.hora ? ` · ${esc(a.hora)}` : ""}</span>
          ${a.status === "falta" ? `<span class="done-pill miss">Falta</span>` : a.status === "cancelada" ? `<span class="done-pill">Cancelada</span>` : `<span class="done-pill">${icon("check")}Dada</span>`}</div>
        <h3 class="hw-title ${a.tema ? "" : "muted"}">${a.tema ? esc(a.tema.tema) : "Tema não registrado"}</h3>
        ${a.tema?.observacoes ? `<p class="lesson-obs">${esc(a.tema.observacoes)}</p>` : ""}
        ${a.boards.length ? `<div class="tl-linha"><span class="tl-rot">Board</span>${a.boards.map((f) => `<a class="hw-pill" href="folha.html?id=${encodeURIComponent(f.id)}">${icon("edit")}${esc(f.titulo)}</a>`).join("")}</div>` : ""}
        ${a.tema?.homeworks?.length ? `<div class="tl-linha"><span class="tl-rot">Homework</span>${a.tema.homeworks.map((h) => `<span class="hw-pill">${icon("homework")}${esc(h.titulo)}</span>`).join("")}</div>` : ""}
      </article>`).join("") : `<div class="empty"><strong>Nenhuma aula neste mês</strong></div>`;
    $("hw").innerHTML = r.envios.length ? r.envios.map((e) => `
      <div class="pend-item"><span><b>${esc(e.titulo)}</b>${e.enviado_em ? new Date(e.enviado_em).toLocaleDateString("pt-BR") : ""}</span>
        ${typeof e.nota === "number" ? `<span class="tag ${e.nota >= 7 ? "pub" : e.nota >= 5 ? "done" : "bad"}">Nota ${nota(e.nota)}</span>` : `<span class="tag done">Enviado</span>`}</div>`).join("")
      : `<p class="hint">Nenhum homework enviado neste mês.</p>`;
  }
  await pintar();
  $("mes-ant").addEventListener("click", () => { mes = somarMes(mes, -1); pintar(); });
  $("mes-prox").addEventListener("click", () => { mes = somarMes(mes, 1); pintar(); });
  $("btn-print").addEventListener("click", () => print());
  $("btn-share").addEventListener("click", async () => {
    const texto = `Relatório de ${nomeMes(mes)} · ${nomeAluno} · ISpeak by Isabella`;
    try {
      if (navigator.share) await navigator.share({ title: texto, text: texto, url: location.href });
      else { await navigator.clipboard.writeText(location.href); toast("Link copiado. O aluno abre com a conta dele."); }
    } catch { /* cancelado */ }
  });
}
