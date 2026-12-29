// ============================================================
// DOCUMENTOS DA AULA — liga documentos da biblioteca a uma aula da Agenda.
// O mesmo campo aparece ao agendar, nos detalhes da aula, em "Encerrar aula" e em Minhas Aulas › Editar.
// A aula guarda só o id: o arquivo fica uma vez na biblioteca, e o nome é sempre o atual.
// ============================================================
import { esc, icon } from "./questoes.js";
import { friendlyError, toast } from "./core.js";
import { listarDocumentos, enviarDocumento } from "./materiais-api.js";
import { docInfo } from "./lousa.js";

const norm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const MAX = 10;
let conta = 0;

// a biblioteca é lida uma vez por página (só os documentos, sem os Boards)
let lida = null;
export function biblioteca() {
  lida ||= listarDocumentos().then((l) => l.filter((d) => d.capa)).catch((err) => { lida = null; throw err; });
  return lida;
}
/** Botõezinhos dos documentos de uma aula (telas da teacher). porId = mapa da biblioteca. */
export const pilulasDocs = (ids, porId) => (ids || []).filter((id) => porId[id])
  .map((id) => `<a class="hw-pill" data-doc-abrir="${esc(id)}" href="documento.html?id=${encodeURIComponent(id)}">${icon("doc")}${esc(porId[id].titulo)}</a>`).join("");

/**
 * Campo para escolher documentos dentro de `cont`.
 *  aoMudar(ids) — a cada inclusão ou retirada
 *  fechado      — mostra só os escolhidos e um "Usar um documento nesta aula" (como o Board nos detalhes da aula)
 */
export function criarEscolhaDocs(cont, { aoMudar = null, fechado = false } = {}) {
  const n = ++conta;
  cont.classList.add("docs-aula");
  cont.innerHTML = `
    <div class="hw-linked" data-lig></div>
    ${fechado ? `<button type="button" class="text-link" data-usar>${icon("plus")}<span>Usar um documento nesta aula</span></button>` : ""}
    <div data-campo ${fechado ? "hidden" : ""}>
      <div class="hw-search">
        <input class="input" id="docs-q-${n}" type="search" placeholder="Buscar pelo nome ou colar o link" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="docs-r-${n}" aria-label="Buscar documento da biblioteca">
        <div class="hw-results" id="docs-r-${n}" role="listbox" hidden></div>
      </div>
      <label class="text-link docs-novo" for="docs-pdf-${n}">${icon("upload")}<span data-novo>Enviar um PDF novo</span></label>
      <input type="file" id="docs-pdf-${n}" accept="application/pdf,.pdf" class="sr-only">
    </div>
    <p class="hint docs-erro" role="alert" hidden></p>`;
  const $ = (s) => cont.querySelector(s);
  const q = $("input[type=search]"), res = $(".hw-results"), lig = $("[data-lig]"), arq = $("input[type=file]");
  let ids = [], inicial = "", porId = {}, achados = [], ativo = 0, enviando = null, carregou = false;

  const erro = (t) => { const e = $(".docs-erro"); e.textContent = t || ""; e.hidden = !t; };
  const carregar = () => biblioteca().then((l) => { porId = Object.fromEntries(l.map((d) => [d.id, d])); carregou = true; pintar(); return l; });

  function pintar() {
    lig.innerHTML = ids.map((id) => {
      const d = porId[id];
      return `<span class="hw-chip ${carregou && !d ? "warn" : ""}">${icon("doc")}<span>${d ? esc(d.titulo) : carregou ? "Documento excluído" : "Carregando…"}${carregou && !d ? "<small>não está mais na biblioteca</small>" : ""}</span>
        <button type="button" data-rm="${esc(id)}" aria-label="Tirar ${esc(d?.titulo || "documento")}">${icon("x")}</button></span>`;
    }).join("");
    if (fechado) $("[data-usar] span").textContent = ids.length ? "Outro documento" : "Usar um documento nesta aula";
  }
  const fechar = () => { res.hidden = true; q.setAttribute("aria-expanded", "false"); };
  function adicionar(id) {
    if (!porId[id] || ids.includes(id)) return fechar();
    if (ids.length >= MAX) return erro(`Cada aula pode ter até ${MAX} documentos.`);
    ids = [...ids, id];
    q.value = ""; erro(""); pintar(); fechar();
    if (fechado) { $("[data-campo]").hidden = true; $("[data-usar]").hidden = false; }
    aoMudar?.([...ids]);
  }
  async function buscar() {
    erro("");
    let l;
    try { l = await carregar(); } catch (err) { return erro(friendlyError(err)); }
    // colou o link copiado da biblioteca
    if (/^https?:\/\//i.test(q.value.trim())) {
      const d = docInfo(q.value.trim());
      if (d && porId[d.id]) return ids.includes(d.id) ? (q.value = "", fechar(), erro("Esse documento já está nesta aula.")) : adicionar(d.id);
      fechar();
      return erro("Esse link não é de um documento da biblioteca. Copie o link em Documentos ou envie o PDF aqui.");
    }
    const termo = norm(q.value.trim());
    achados = l.filter((d) => !ids.includes(d.id) && (!termo || termo.split(/\s+/).every((t) => norm(d.titulo).includes(t)))).slice(0, 8);
    ativo = 0;
    res.hidden = false; q.setAttribute("aria-expanded", "true");
    res.innerHTML = achados.length ? achados.map((d, i) => `<button type="button" class="hw-opt ${i ? "" : "is-active"}" role="option" data-add="${esc(d.id)}"><b>${esc(d.titulo)}</b><small>${d.paginas} ${d.paginas === 1 ? "página" : "páginas"}</small></button>`).join("")
      : `<p class="hint hw-none">${l.length ? "Nenhum documento com esse nome." : "A biblioteca ainda está vazia: envie um PDF."}</p>`;
    res.scrollIntoView({ block: "nearest" }); // campo no fim da janela: a lista não fica atrás dos botões
  }
  q.addEventListener("focus", buscar);
  q.addEventListener("input", buscar);
  q.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); if (!res.hidden && achados[ativo]) adicionar(achados[ativo].id); return; }
    if (res.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      ativo = (ativo + (e.key === "ArrowDown" ? 1 : -1) + achados.length) % Math.max(achados.length, 1);
      res.querySelectorAll(".hw-opt").forEach((b, i) => b.classList.toggle("is-active", i === ativo));
    } else if (e.key === "Escape") { e.preventDefault(); fechar(); }
  });
  res.addEventListener("mousedown", (e) => { const b = e.target.closest("[data-add]"); if (b) { e.preventDefault(); adicionar(b.dataset.add); } }); // antes de o campo perder o foco
  q.addEventListener("blur", () => setTimeout(fechar, 150));
  lig.addEventListener("click", (e) => {
    const b = e.target.closest("[data-rm]"); if (!b) return;
    ids = ids.filter((x) => x !== b.dataset.rm); erro(""); pintar(); aoMudar?.([...ids]);
  });
  if (fechado) $("[data-usar]").addEventListener("click", () => { $("[data-usar]").hidden = true; $("[data-campo]").hidden = false; q.focus(); });
  arq.addEventListener("change", () => {
    const f = arq.files[0]; arq.value = "";
    if (!f || enviando) return;
    erro("");
    const txt = $("[data-novo]"), rot = $(".docs-novo"); rot.classList.add("is-busy");
    enviando = enviarDocumento(f, { aoProgresso: (t) => { txt.textContent = t; } })
      .then(async (novo) => {
        lida = null; // entra na biblioteca: lê de novo
        await carregar(); adicionar(novo.id); toast("Documento salvo na biblioteca.");
      })
      .catch((err) => erro(err?.name === "InvalidPDFException" ? "Esse arquivo não parece ser um PDF válido." : friendlyError(err)))
      .finally(() => { enviando = null; rot.classList.remove("is-busy"); txt.textContent = "Enviar um PDF novo"; });
  });

  return {
    get: () => [...ids],
    set(l) { ids = [...(l || [])]; inicial = ids.join(); q.value = ""; erro(""); fechar(); pintar(); if (ids.length) carregar().catch(() => {}); },
    mudou: () => ids.join() !== inicial,
    /** Salvar com um PDF ainda subindo: espera ele entrar na lista. */
    esperar: () => enviando || Promise.resolve(),
  };
}
