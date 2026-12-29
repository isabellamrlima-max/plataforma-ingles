import { requireRole, logout, store, toast, friendlyError, registerSW, setTitle } from "../lib/core.js";
import { NIVEIS, listarPublicados, niveisPermitidos } from "../lib/homework-api.js";
import { esc, icon, seloListening } from "../lib/questoes.js";
import { vagaDoSelo, pintarSelos } from "../lib/selo-listening.js";
import { listaComBusca } from "../lib/lista-ui.js";
import { meusEnvios, entregasPorAlunoHw, situacao } from "../lib/envios-api.js";
import { minhasAulas } from "../lib/aulas-api.js";

setTitle("Homework");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("aluno");
let all = [];
const nota = (n) => String(n).replace(".", ",");

function renderConteudos() {
  const nivel = $("a-nivel").value;
  const cur = store.get("hw_conteudo") || "";
  const list = [...new Set(all.filter((h) => h.nivel === nivel).map((h) => h.conteudo))].sort();
  $("a-conteudo").innerHTML = `<option value="">Todos os conteúdos</option>` +
    list.map((c) => `<option ${c === cur ? "selected" : ""}>${esc(c)}</option>`).join("");
}

function status(e) {
  if (!e) return `<span class="tag new">Novo</span>`;
  if (e.nota_professora != null) return `<span class="tag done">✓ Corrigido · Nota ${nota(e.nota_professora)}</span>`;
  if (e.pendente_correcao && e.nota_professora == null) return `${e.nota != null ? `<span class="tag done">Nota ${nota(e.nota)}</span> ` : ""}<span class="tag">Aguardando correção</span>`;
  if (e.nota == null) return `<span class="tag done">Enviado ✓</span>`;
  return `<span class="tag done">Nota ${nota(e.nota)}</span>`;
}

function render() {
  const nivel = $("a-nivel").value;
  const cont = $("a-conteudo").value;
  const sit = $("a-sit").value;
  const passa = (e) => !sit
    || (sit === "feitos" && e) || (sit === "nao" && !e)
    || (sit === "aguardando" && e?.pendente_correcao && e.nota_professora == null)
    || (sit === "corrigidos" && e?.nota_professora != null);
  const rows = all.filter((h) => h.nivel === nivel && (!cont || h.conteudo === cont) && passa(h.entrega));
  $("list").innerHTML = rows.length ? rows.map((h) => `
    <a class="hw-card" href="aluno-homework-fazer.html?id=${h.id}">
      <div>
        ${seloListening(h)}
        <h3 class="hw-title">${esc(h.titulo)}</h3>
        <div class="hw-meta" style="margin-top:6px"><span>${esc(h.conteudo)}</span><span>${h.total} ${h.total === 1 ? "questão" : "questões"}</span></div>
        <div style="margin-top:10px">${status(h.entrega)}</div>
      </div>
      ${icon("chev", "chev")}
    </a>`).join("")
    : `<div class="empty"><strong>Nenhum homework aqui</strong>${sit ? "Nenhum homework com essa situação neste nível. Experimente “Todos”." : "Experimente outro nível ou conteúdo."}</div>`;
  listaComBusca($("list"), { item: ":scope > .hw-card", placeholder: "Buscar homework pelo nome" });
}

// ---------- Passados na aula (Minhas Aulas) e ainda não feitos: em destaque no topo ----------
async function renderDaAula() {
  let aulas = [], ent = {};
  try { [aulas, ent] = await Promise.all([minhasAulas(p.id), entregasPorAlunoHw([p.id])]); } catch { return; }
  const limite = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10); // aulas dos últimos 3 meses
  const vistos = new Set(), itens = [];
  for (const a of aulas.filter((x) => (x.data || "") >= limite).sort((x, y) => y.data.localeCompare(x.data))) {
    for (const h of a.homeworks || []) {
      if (!h?.id || vistos.has(h.id)) continue;
      vistos.add(h.id);
      // feito = entregou depois da aula em que foi passado
      const feito = (ent[`${p.id}:${h.id}`] || []).some((x) => x.em && x.em.slice(0, 10) >= a.data);
      if (!feito) itens.push({ h, a });
    }
  }
  const ddmm = (s) => s.split("-").reverse().slice(0, 2).join("/");
  $("da-aula").hidden = !itens.length;
  $("da-aula-lista").innerHTML = itens.map(({ h, a }) => `<a class="hw-destaque" href="aluno-homework-fazer.html?id=${encodeURIComponent(h.id)}">
      <span class="hwd-ic">${icon("homework")}</span>
      <span class="hwd-txt">${vagaDoSelo(h.id)}<b>${esc(h.titulo || "Homework")}</b><small>Aula de ${ddmm(a.data)}${a.tema ? ` · ${esc(a.tema)}` : ""}</small></span>
      <span class="tag warn">A fazer</span>${icon("chev", "chev")}
    </a>`).join("");
}

// ---------- Enviados pela teacher (fora da aula): só o que falta fazer; feito, sai daqui ----------
// (o que já foi feito fica na lista de baixo, em Situação → Feitos)
async function renderEnviados() {
  let l = [], ent = {};
  try { [l, ent] = await Promise.all([meusEnvios(p.id), entregasPorAlunoHw([p.id])]); } catch { return []; }
  const d = new Date(), hoje = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const ddmm = (s) => (s ? new Date(s.length === 10 ? s + "T12:00" : s).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : "");
  const todos = l.map((e) => ({ e, hws: e.homeworks.map((h) => ({ ...h, s: situacao(e, p.id, h.id, ent, hoje) })) }));
  const itens = todos.map(({ e, hws }) => ({ e, hws: hws.filter((h) => h.s.st === "pendente" || h.s.st === "atrasado") }))
    .filter((x) => x.hws.length).sort((a, b) => b.e.criado_em.localeCompare(a.e.criado_em));
  $("enviados").hidden = !itens.length;
  $("enviados-lista").innerHTML = itens.map(({ e, hws }) => `<article class="envio-card">
    <div class="envio-top"><span class="eyebrow">Enviado em ${ddmm(e.criado_em)}</span>
      ${e.prazo ? `<span class="tag ${e.prazo < hoje ? "bad" : "warn"}">${e.prazo < hoje ? "Prazo vencido" : "Prazo"} ${ddmm(e.prazo)}</span>` : ""}</div>
    ${e.mensagem ? `<p class="envio-msg">“${esc(e.mensagem)}” — Teacher</p>` : ""}
    <div class="envio-go">${hws.map((h) => `<a class="btn btn-soft hw-go" href="aluno-homework-fazer.html?id=${encodeURIComponent(h.id)}">${icon("homework")}<span>${vagaDoSelo(h.id)}${esc(h.titulo)}</span><span class="tag warn">A fazer</span>${icon("chev")}</a>`).join("")}</div>
  </article>`).join("");
  if (location.hash === "#enviados" && itens.length) $("enviados").scrollIntoView({ behavior: "smooth", block: "start" });
  return todos.flatMap(({ hws }) => hws.filter((h) => h.s.st === "feito"));
}
/** Feito, mas de um nível que o aluno não vê na lista (a teacher mandou direto para ele): fica recolhido no fim da página. */
function renderFeitosFora(feitos) {
  const l = [...new Map(feitos.filter((h) => !all.some((x) => x.id === h.id)).map((h) => [h.id, h])).values()];
  $("feitos-fora").hidden = !l.length;
  $("feitos-fora-lista").innerHTML = l.map((h) => `<a class="btn btn-soft hw-go is-feito" href="aluno-homework-fazer.html?id=${encodeURIComponent(h.id)}">${icon("homework")}<span>${vagaDoSelo(h.id)}${esc(h.titulo)}</span><span class="tag done">Feito ✓</span>${icon("chev")}</a>`).join("");
}

if (p) {
  $("logout").addEventListener("click", logout);
  const daAula = renderDaAula();
  const enviados = renderEnviados();
  try { all = await listarPublicados(p.nivel); } catch (err) { toast(friendlyError(err)); }

  Promise.all([daAula, enviados.then(renderFeitosFora)]).then(() => pintarSelos(document, all)).catch(() => {});
  // só aparecem os níveis liberados: o do aluno e os anteriores (sem nível: todos)
  const permitidos = niveisPermitidos(p.nivel);
  $("a-nivel").innerHTML = permitidos.map((n) => `<option>${n}</option>`).join("");
  $("a-nivel-hint").textContent = NIVEIS.includes(p.nivel) ? `Seu nível: ${p.nivel}` : "";

  // começa no nível escolhido da última vez, ou no nível do aluno
  const saved = store.get("hw_nivel");
  const firstWithHw = permitidos.find((n) => all.some((h) => h.nivel === n));
  $("a-nivel").value = permitidos.includes(saved) ? saved : permitidos.includes(p.nivel) ? p.nivel : firstWithHw || permitidos[0];

  renderConteudos();
  render();
  $("a-nivel").addEventListener("change", () => {
    store.set("hw_nivel", $("a-nivel").value);
    store.del("hw_conteudo");
    renderConteudos();
    render();
  });
  $("a-conteudo").addEventListener("change", () => { store.set("hw_conteudo", $("a-conteudo").value); render(); });
  $("a-sit").value = new URLSearchParams(location.search).get("sit") || "";
  if ($("a-sit").value) render();
  $("a-sit").addEventListener("change", render);
}
