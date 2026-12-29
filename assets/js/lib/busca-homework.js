// ============================================================
// Busca de homeworks do banco para ligar a uma aula (Conteúdos).
// Marcação: #<prefixo>-q (busca), #<prefixo>-results (lista), #<prefixo>-linked (escolhidos)
// ============================================================
import { esc, icon, seloListening } from "./questoes.js";

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function criarBuscaHomework(prefixo, banco, { aoMudar } = {}) {
  const $ = (s) => document.getElementById(`${prefixo}-${s}`);
  const q = $("q"), res = $("results"), lig = $("linked");
  let escolhidos = [];   // [{ id, titulo }]
  let ativo = 0;
  let achados = [];

  let porId = {};
  const usarBanco = (l) => { banco = l; porId = Object.fromEntries(l.map((h) => [h.id, h])); };
  usarBanco(banco);

  function pintarEscolhidos() {
    lig.innerHTML = escolhidos.map((h) => {
      const b = porId[h.id];
      const aviso = !b ? " · removido do banco" : !b.publicado ? " · rascunho (aluno não vê)" : "";
      return `<span class="hw-chip ${!b || !b.publicado ? "warn" : ""}">
        ${icon("homework")}<span>${esc(h.titulo)}<small>${b ? esc(b.nivel || "") : ""}${aviso}</small></span>${seloListening(b)}
        <button type="button" data-rm="${esc(h.id)}" aria-label="Tirar ${esc(h.titulo)}">${icon("x")}</button>
      </span>`;
    }).join("");
  }

  function buscar() {
    const termo = norm(q.value.trim());
    const ja = new Set(escolhidos.map((h) => h.id));
    achados = banco.filter((h) => !ja.has(h.id))
      .filter((h) => !termo || termo.split(/\s+/).every((t) => norm(`${h.titulo} ${h.conteudo} ${h.nivel} ${h.listening ? "listening" : ""}`).includes(t)))
      .sort((a, b) => Number(b.publicado) - Number(a.publicado) || a.titulo.localeCompare(b.titulo, "pt-BR"))
      .slice(0, 8);
    ativo = 0;
    res.hidden = false;
    q.setAttribute("aria-expanded", "true");
    res.innerHTML = achados.length ? achados.map((h, i) => `
      <button type="button" class="hw-opt ${i === ativo ? "is-active" : ""}" role="option" data-add="${esc(h.id)}">
        <b>${esc(h.titulo)} ${seloListening(h)}</b>
        <small>${esc(h.nivel || "Sem nível")}${h.conteudo ? ` · ${esc(h.conteudo)}` : ""} · ${h.total} questões${h.publicado ? "" : " · <em>rascunho</em>"}</small>
      </button>`).join("")
      : `<p class="hint hw-none">${banco.length ? "Nenhum homework com esse nome." : "O banco de homework ainda está vazio."}</p>`;
  }
  function fechar() { res.hidden = true; q.setAttribute("aria-expanded", "false"); }
  function adicionar(id) {
    const h = porId[id];
    if (!h || escolhidos.some((x) => x.id === id)) return;
    if (escolhidos.length >= 10) return;
    escolhidos.push({ id: h.id, titulo: h.titulo });
    q.value = "";
    pintarEscolhidos();
    fechar();
    aoMudar?.();
  }

  q.addEventListener("focus", buscar);
  q.addEventListener("input", buscar);
  q.addEventListener("keydown", (e) => {
    if (res.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      ativo = (ativo + (e.key === "ArrowDown" ? 1 : -1) + achados.length) % Math.max(achados.length, 1);
      res.querySelectorAll(".hw-opt").forEach((b, i) => b.classList.toggle("is-active", i === ativo));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (achados[ativo]) adicionar(achados[ativo].id);
    } else if (e.key === "Escape") fechar();
  });
  // mousedown: escolhe antes de o campo perder o foco
  res.addEventListener("mousedown", (e) => {
    const b = e.target.closest("[data-add]");
    if (b) { e.preventDefault(); adicionar(b.dataset.add); }
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".hw-search")) fechar(); });
  lig.addEventListener("click", (e) => {
    const b = e.target.closest("[data-rm]");
    if (!b) return;
    escolhidos = escolhidos.filter((h) => h.id !== b.dataset.rm);
    pintarEscolhidos();
    aoMudar?.();
  });

  return {
    get: () => escolhidos.map((h) => ({ ...h })),
    /** Janela reaberta: troca pelo banco de agora (algo pode ter sido publicado ou criado). Chame antes de set(). */
    usarBanco,
    set: (lista) => { escolhidos = (lista || []).map((h) => ({ id: h.id, titulo: porId[h.id]?.titulo || h.titulo })); pintarEscolhidos(); },
  };
}
