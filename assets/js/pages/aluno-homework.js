import { requireRole, logout, store, toast, friendlyError, registerSW, setTitle } from "../lib/core.js";
import { NIVEIS, listarPublicados, niveisPermitidos } from "../lib/homework-api.js";
import { esc, icon } from "../lib/questoes.js";
import { listaComBusca } from "../lib/lista-ui.js";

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
        <h3 class="hw-title">${esc(h.titulo)}</h3>
        <div class="hw-meta" style="margin-top:6px"><span>${esc(h.conteudo)}</span><span>${h.total} ${h.total === 1 ? "questão" : "questões"}</span></div>
        <div style="margin-top:10px">${status(h.entrega)}</div>
      </div>
      ${icon("chev", "chev")}
    </a>`).join("")
    : `<div class="empty"><strong>Nenhum homework aqui</strong>${sit ? "Nenhum homework com essa situação neste nível. Experimente “Todos”." : "Experimente outro nível ou conteúdo."}</div>`;
  listaComBusca($("list"), { item: ":scope > .hw-card", placeholder: "Buscar homework pelo nome" });
}

if (p) {
  $("logout").addEventListener("click", logout);
  try { all = await listarPublicados(p.nivel); } catch (err) { toast(friendlyError(err)); }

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
