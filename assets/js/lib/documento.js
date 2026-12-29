// ============================================================
// DOCUMENTO SOBRE O BOARD — um PDF guardado no site (ex.: lista de verbos) que abre por cima do Board,
// com um toque no botão. Ninguém sai da página: fechou, o Board está no mesmo lugar.
// • O PDF vira páginas leves, como nos Boards, e fica guardado no aparelho depois da primeira vez.
// • Na aula, abriu para a teacher, abre para o aluno, que acompanha a rolagem dela.
// ============================================================
import { carregarMaterial } from "./materiais-api.js";
import { docInfo } from "./lousa.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ZOOMS = [1, 1.35, 1.75, 2.25, 3];

let atual = null; // só um documento por vez
export const documentoAberto = () => atual;

/**
 * Abre o documento por cima da página.
 *  pai          — onde ele entra (dentro do Board, aparece também na tela cheia)
 *  aoRolar(t)   — avisa o ponto em que está (0 a 1000, da altura toda)
 *  aoFechar(pelaPessoa)
 */
export function abrirDocumento(id, { titulo = "Documento", pai = document.body, aoRolar = null, aoFechar = null, inicio = 0, inteira = false } = {}) {
  atual?.fechar(false);
  const antes = document.activeElement;
  const el = document.createElement("section");
  el.className = `doc-sobre${inteira ? " is-inteira" : ""}`;
  el.setAttribute("role", "dialog"); el.setAttribute("aria-label", titulo);
  el.innerHTML = `<div class="ds-folha">
    <header class="ds-topo"><b class="ds-titulo">${esc(titulo)}</b><span class="ds-num" aria-live="off"></span>
      <span class="ds-zoom" role="group" aria-label="Tamanho"><button type="button" data-z="-1" aria-label="Diminuir">−</button><button type="button" data-z="1" aria-label="Aumentar">+</button></span>
      ${inteira ? "" : `<button type="button" class="ds-x">Fechar<span aria-hidden="true">×</span></button>`}</header>
    <div class="ds-rolo" tabindex="0"><p class="ds-aviso">Abrindo o documento…</p></div></div>`;
  const rolo = el.querySelector(".ds-rolo"), num = el.querySelector(".ds-num");
  let zoom = 0, paginas = 0, pronto = false, alvo = inicio, t = 0;

  const altura = () => Math.max(rolo.scrollHeight, 1);
  const onde = () => Math.round((rolo.scrollTop / altura()) * 10000) / 10;
  function rolar(v, suave = true) {
    alvo = v;
    if (!pronto) return;
    rolo.scrollTo({ top: (v / 1000) * altura(), behavior: suave && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto" });
  }
  function numero() {
    const meio = rolo.getBoundingClientRect().top + rolo.clientHeight / 2;
    const l = [...rolo.querySelectorAll("img")];
    const i = l.findIndex((x) => x.getBoundingClientRect().bottom >= meio);
    num.textContent = paginas > 1 ? `${(i < 0 ? l.length - 1 : i) + 1} / ${paginas}` : "";
  }
  rolo.addEventListener("scroll", () => {
    numero();
    clearTimeout(t);
    t = setTimeout(() => { if (pronto) aoRolar?.(onde()); }, 350);
  }, { passive: true });

  function mudarZoom(d) {
    const z = Math.min(Math.max(zoom + d, 0), ZOOMS.length - 1);
    if (z === zoom) return;
    const p = onde();
    zoom = z;
    rolo.style.setProperty("--z", ZOOMS[z]);
    rolo.classList.toggle("is-zoom", z > 0);
    el.querySelector('[data-z="-1"]').disabled = z === 0;
    el.querySelector('[data-z="1"]').disabled = z === ZOOMS.length - 1;
    rolar(p, false);
    rolo.scrollLeft = (rolo.scrollWidth - rolo.clientWidth) / 2;
  }
  el.querySelector('[data-z="-1"]').disabled = true;

  async function carregar() {
    rolo.innerHTML = `<p class="ds-aviso">Abrindo o documento…</p>`;
    try {
      const m = await carregarMaterial(id);
      if (!el.isConnected) return;
      if (titulo === "Documento" || inteira) { el.querySelector(".ds-titulo").textContent = m.titulo; el.setAttribute("aria-label", m.titulo); }
      paginas = m.paginasDados.length;
      rolo.innerHTML = m.paginasDados.map((p, i) => `<img src="${esc(p.img)}" width="${p.w}" height="${p.h}" alt="${esc(m.titulo)}, página ${i + 1}" draggable="false">`).join("");
      pronto = true;
      rolar(alvo, false); numero();
    } catch (err) {
      if (!el.isConnected) return;
      const sumiu = /não encontrado/i.test(err?.message || "");
      rolo.innerHTML = `<div class="ds-aviso"><b>${sumiu ? "Este documento foi excluído." : "O documento não abriu."}</b>${sumiu ? "" : `<button type="button" class="btn btn-soft" data-de-novo>Tentar de novo</button>`}</div>`;
    }
  }

  // teclado: as setas rolam o documento (e não as páginas do Board que está embaixo)
  const teclas = (e) => {
    if (e.key === "Escape") { if (!inteira) { e.stopImmediatePropagation(); fechar(true); } return; }
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End", " "].includes(e.key) && !e.target.closest?.("button")) {
      e.stopImmediatePropagation();
      if (!rolo.contains(e.target)) rolo.focus({ preventScroll: true });
    }
  };
  function fechar(pelaPessoa = true) {
    if (!el.isConnected) return;
    removeEventListener("keydown", teclas, true); clearTimeout(t);
    el.remove(); if (atual === ctl) atual = null;
    if (!matchMedia("(pointer: coarse)").matches) try { antes?.focus?.({ preventScroll: true }); } catch {} // (no celular abriria o teclado)
    aoFechar?.(pelaPessoa);
  }
  el.addEventListener("click", (e) => {
    if (e.target.closest(".ds-x") || (e.target === el && !inteira)) return fechar(true);
    const z = e.target.closest("[data-z]"); if (z) return mudarZoom(Number(z.dataset.z));
    if (e.target.closest("[data-de-novo]")) carregar();
  });
  addEventListener("keydown", teclas, true);
  pai.append(el);
  rolo.focus({ preventScroll: true });
  const ctl = { id, el, rolar, fechar, onde };
  atual = ctl;
  carregar();
  return ctl;
}

/**
 * Botões de documento no Board.
 *  prof, emAula(), marcar(estado), ouvir(cb) — os mesmos do vídeo (video-board.js). O documento aberto usa o mesmo lugar
 *  do vídeo no banco (só uma coisa por vez aparece por cima do Board): k = "d<página>:<link>", estado = pause (aberto) | fechado, t = ponto da rolagem.
 */
export function ligarDocumentosBoard(raiz, { prof = false, emAula = () => false, marcar = null, ouvir = null } = {}) {
  const pai = () => raiz.closest(".apresentacao") || document.body;
  const tituloDe = (a) => a.textContent.trim().replace(/^📄\s*/, "") || "Documento";
  const botao = (k) => raiz.querySelector(`a[data-doc="${CSS.escape(k.slice(1))}"]`);

  // ---------- teacher ----------
  let dela = null; // { k, t } do documento que está aberto para o aluno
  const mandar = (estado) => { if (dela && marcar && emAula()) marcar({ k: dela.k, estado, t: dela.t })?.catch?.(() => {}); };
  let repetir = 0;

  // ---------- aluno ----------
  let ultimo = null, veioDaTeacher = "", dispensado = "";
  function seguir() {
    const s = ultimo;
    if (prof || !s) return;
    const eDoc = String(s.k).startsWith("d");
    if (!eDoc || s.estado === "fechado") {
      if (eDoc || s.estado === "play") { // a teacher fechou, ou passou para um vídeo
        dispensado = "";
        if (veioDaTeacher) { veioDaTeacher = ""; documentoAberto()?.fechar(false); }
      }
      return;
    }
    if (!emAula()) return;
    if (dispensado === s.k) return; // o aluno fechou por conta própria
    if (veioDaTeacher === s.k && documentoAberto()) return documentoAberto().rolar(s.t);
    const a = botao(s.k), d = a && docInfo(a.href);
    if (!d) return;
    abrirDocumento(d.id, { titulo: tituloDe(a), pai: pai(), inicio: s.t, aoFechar: (pelaPessoa) => { if (pelaPessoa) dispensado = s.k; veioDaTeacher = ""; } });
    veioDaTeacher = s.k;
  }

  raiz.addEventListener("click", (e) => {
    const a = e.target.closest("a.lousa-link[data-doc]"), d = a && docInfo(a.href);
    if (!d || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const k = `d${a.dataset.doc}`;
    raiz.dispatchEvent(new CustomEvent("documento-abriu")); // vídeo tocando: pausa
    if (!prof) {
      const junto = emAula() && ultimo?.k === k && ultimo.estado !== "fechado"; // fechou e quis ver de novo: volta a acompanhar
      dispensado = "";
      if (junto) { veioDaTeacher = ""; return seguir(); }
      abrirDocumento(d.id, { titulo: tituloDe(a), pai: pai() });
      return;
    }
    dela = { k, t: 0 };
    mandar("pause");
    clearInterval(repetir);
    setTimeout(() => dela?.k === k && mandar("pause"), 1500); // (a pausa do vídeo que estava tocando pode chegar depois)
    repetir = setInterval(() => mandar("pause"), 20000);
    abrirDocumento(d.id, { titulo: tituloDe(a), pai: pai(),
      aoRolar: (t) => { if (dela) { dela.t = t; mandar("pause"); } },
      aoFechar: () => { clearInterval(repetir); mandar("fechado"); dela = null; } });
  });
  if (prof && marcar) addEventListener("pagehide", () => mandar("fechado"));
  if (!prof && ouvir) {
    ouvir((s) => { ultimo = s && Date.now() - new Date(s.em).getTime() < 3 * 3600e3 ? s : null; seguir(); });
    // a teacher já estava com o documento aberto quando o aluno entrou
    setInterval(() => { if (!veioDaTeacher && ultimo && String(ultimo.k).startsWith("d")) seguir(); }, 2000);
  }
}
