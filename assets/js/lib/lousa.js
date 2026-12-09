// ============================================================
// LOUSA — mostra as páginas de um material e deixa preencher por cima:
// campos de resposta, texto livre, caneta, marca-texto, borracha e desfazer.
// No modo "ajustar" (professora), os campos podem ser movidos, redimensionados,
// criados e apagados.
//
// Estado (o que foi feito numa folha):
//   { campos: { <campoId>: "texto" }, textos: [{ id, n, x, y, t }], tracos: [{ id, n, tipo, cor, d }] }
// Coordenadas de textos: frações da página. Traços: caminho SVG no viewBox 1000 × (1000·h/w).
// ============================================================
const NS = "http://www.w3.org/2000/svg";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rid = () => Math.random().toString(36).slice(2, 9);
export const CORES = { vermelho: "#c0392b", azul: "#1f5fbf", preto: "#1e1b1b", verde: "#2e7d4f" };
export const CORES_MARCA = { amarelo: "#ffe14d", verde: "#9be7a1", rosa: "#ffb3c7" };

export function montarLousa(raiz, paginas, opcoes = {}) {
  const { aoMudar, aoMudarCampos, somenteLeitura = false } = opcoes;
  let modo = opcoes.modo || "testar";          // "testar" | "ajustar"
  let ferramenta = "digitar";                  // digitar | texto | caneta | marca | borracha
  let cor = CORES.vermelho;
  let corMarca = CORES_MARCA.amarelo;
  let travada = somenteLeitura;
  let estado = { campos: {}, textos: [], tracos: [] };
  const historico = [];
  const porN = Object.fromEntries(paginas.map((p) => [p.n, p]));

  const snap = () => JSON.stringify(estado);
  const guardar = () => { historico.push(snap()); if (historico.length > 80) historico.shift(); };
  const avisar = () => aoMudar?.(estado);

  // ---------- montagem das páginas ----------
  raiz.classList.add("lousa");
  raiz.innerHTML = paginas.map((p) => `
    <section class="lousa-pg" data-n="${p.n}" aria-label="Página ${p.n}">
      <span class="lousa-num">${p.n}</span>
      <div class="lousa-stage" style="aspect-ratio:${p.w} / ${p.h}">
        <img src="${esc(p.img)}" alt="Página ${p.n}" draggable="false" loading="${p.n > 2 ? "lazy" : "eager"}">
        <svg class="lousa-ink" viewBox="0 0 1000 ${Math.round(1000 * p.h / p.w)}" preserveAspectRatio="none"></svg>
        <div class="lousa-layer"></div>
      </div>
    </section>`).join("");

  const stage = (n) => raiz.querySelector(`.lousa-pg[data-n="${n}"] .lousa-stage`);
  const altVB = (n) => Math.round(1000 * porN[n].h / porN[n].w);

  // ---------- desenho do estado ----------
  function pintarPagina(n) {
    const st = stage(n);
    const layer = st.querySelector(".lousa-layer");
    const svg = st.querySelector(".lousa-ink");
    const p = porN[n];
    if (modo === "ajustar") {
      layer.innerHTML = p.campos.map((c) => `
        <div class="campo-edit" data-c="${esc(c.id)}" style="left:${c.x * 100}%;top:${c.y * 100}%;width:${c.w * 100}%;height:${c.h * 100}%">
          <button type="button" class="campo-x" data-rm="${esc(c.id)}" aria-label="Apagar campo">×</button>
          <span class="campo-h" data-h="${esc(c.id)}"></span>
        </div>`).join("");
      svg.innerHTML = "";
      return;
    }
    layer.innerHTML =
      p.campos.map((c) => `<input class="campo" data-c="${esc(c.id)}" autocomplete="off" spellcheck="false" ${travada ? "readonly" : ""}
          style="left:${c.x * 100}%;top:${c.y * 100}%;width:${c.w * 100}%;height:${c.h * 100}%;--fh:${c.h * 100}" value="${esc(estado.campos[c.id] || "")}" aria-label="Resposta">`).join("")
      + estado.textos.filter((t) => t.n === n).map((t) => `<div class="texto-livre" data-t="${esc(t.id)}" style="left:${t.x * 100}%;top:${t.y * 100}%"
          ${travada ? "" : 'contenteditable="plaintext-only"'} spellcheck="false">${esc(t.t)}</div>`).join("")
      + (p.links || []).map((l) => `<a class="lousa-link" href="${esc(l.url)}" target="_blank" rel="noopener"
          style="left:${l.x * 100}%;top:${l.y * 100}%;width:${Math.max(l.w * 100, 6)}%;height:${Math.max(l.h * 100, 6)}%" title="Abrir vídeo">▶ Vídeo</a>`).join("");
    svg.innerHTML = estado.tracos.filter((t) => t.n === n).map((t) => `<path data-k="${esc(t.id)}" d="${esc(t.d)}"
        class="${t.tipo === "marca" ? "tr-marca" : "tr-caneta"}" stroke="${esc(t.cor)}"/>`).join("");
  }
  const pintarTudo = () => paginas.forEach((p) => pintarPagina(p.n));

  function aplicarClasses() {
    raiz.dataset.modo = modo;
    raiz.dataset.ferramenta = travada ? "travada" : ferramenta;
  }

  // ---------- coordenadas ----------
  function fracao(ev, st) {
    const r = st.getBoundingClientRect();
    return { x: Math.min(Math.max((ev.clientX - r.left) / r.width, 0), 1), y: Math.min(Math.max((ev.clientY - r.top) / r.height, 0), 1) };
  }

  // ---------- dois dedos rolam a página (com caneta, marca-texto ou ajustando campos) ----------
  const toques = new Map();     // pointerId → {x, y} dos dedos na tela
  let rolando = null;           // { y } altura média dos dedos no último movimento
  const media = () => { let y = 0; toques.forEach((t) => { y += t.y; }); return y / toques.size; };
  raiz.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType !== "touch") return;
    toques.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (toques.size < 2) return;
    // segundo dedo: desfaz o risco que o primeiro dedo começou e passa a rolar
    if (riscando) { riscando.path.remove(); riscando = null; }
    if (ajuste) { ajuste = null; pintarTudo(); }
    rolando = { y: media() };
    ev.stopImmediatePropagation(); ev.preventDefault();
  }, true);
  raiz.addEventListener("pointermove", (ev) => {
    if (!toques.has(ev.pointerId)) return;
    toques.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (!rolando || toques.size < 2) return;
    const y = media();
    window.scrollBy(0, rolando.y - y);
    rolando.y = y;
    ev.stopImmediatePropagation();
  }, true);
  const soltarToque = (ev) => {
    if (!toques.delete(ev.pointerId)) return;
    if (rolando) { ev.stopImmediatePropagation(); if (toques.size < 2) rolando = null; }
  };
  raiz.addEventListener("pointerup", soltarToque, true);
  raiz.addEventListener("pointercancel", soltarToque, true);

  // ---------- caneta / marca-texto ----------
  let riscando = null;
  raiz.addEventListener("pointerdown", (ev) => {
    const st = ev.target.closest(".lousa-stage");
    if (!st || travada) return;
    const n = Number(st.parentElement.dataset.n);

    if (modo === "ajustar") return iniciarAjuste(ev, st, n);

    if (ferramenta === "borracha") {
      const alvo = ev.target.closest("path[data-k], .texto-livre");
      if (!alvo) return;
      ev.preventDefault();
      guardar();
      if (alvo.dataset.k) estado.tracos = estado.tracos.filter((t) => t.id !== alvo.dataset.k);
      else estado.textos = estado.textos.filter((t) => t.id !== alvo.dataset.t);
      pintarPagina(n); avisar();
      return;
    }
    if (ferramenta === "texto") return; // o texto nasce no "click" (depois de soltar o botão)
    if (ferramenta !== "caneta" && ferramenta !== "marca") return;
    ev.preventDefault();
    try { st.setPointerCapture?.(ev.pointerId); } catch {}
    const f = fracao(ev, st);
    const H = altVB(n);
    const svg = st.querySelector(".lousa-ink");
    const path = document.createElementNS(NS, "path");
    path.setAttribute("class", ferramenta === "marca" ? "tr-marca" : "tr-caneta");
    path.setAttribute("stroke", ferramenta === "marca" ? corMarca : cor);
    svg.appendChild(path);
    riscando = { st, n, H, path, pts: [[f.x * 1000, f.y * H]], tipo: ferramenta };
    path.setAttribute("d", `M${riscando.pts[0][0].toFixed(1)} ${riscando.pts[0][1].toFixed(1)}`);
  });
  // texto livre: cria no clique já terminado, para o navegador não roubar o foco ao soltar o botão
  raiz.addEventListener("click", (ev) => {
    if (ferramenta !== "texto" || modo === "ajustar" || travada) return;
    const st = ev.target.closest(".lousa-stage");
    if (!st || ev.target.closest(".texto-livre, .campo, .lousa-link")) return;
    const n = Number(st.parentElement.dataset.n);
    const f = fracao(ev, st);
    guardar();
    const t = { id: rid(), n, x: f.x, y: Math.max(f.y - 0.02, 0), t: "" };
    estado.textos.push(t);
    pintarPagina(n);
    st.querySelector(`[data-t="${t.id}"]`)?.focus();
  });
  raiz.addEventListener("pointermove", (ev) => {
    if (!riscando) return;
    const f = fracao(ev, riscando.st);
    const p = [f.x * 1000, f.y * riscando.H];
    const u = riscando.pts[riscando.pts.length - 1];
    if (Math.hypot(p[0] - u[0], p[1] - u[1]) < 1.5) return;
    riscando.pts.push(p);
    riscando.path.setAttribute("d", caminho(riscando.pts, riscando.tipo));
  });
  const terminar = () => {
    if (!riscando) return;
    const r = riscando; riscando = null;
    if (r.pts.length === 1) r.pts.push([r.pts[0][0] + 0.5, r.pts[0][1] + 0.5]); // um toque vira um ponto
    guardar();
    estado.tracos.push({ id: rid(), n: r.n, tipo: r.tipo, cor: r.path.getAttribute("stroke"), d: caminho(r.pts, r.tipo) });
    pintarPagina(r.n); avisar();
  };
  raiz.addEventListener("pointerup", terminar);
  raiz.addEventListener("pointercancel", terminar);

  /** Pontos → caminho suave (marca-texto: reta horizontal-ish, como um marcador). */
  function caminho(pts, tipo) {
    if (tipo === "marca" && pts.length > 1) {
      const a = pts[0], b = pts[pts.length - 1];
      return `M${a[0].toFixed(1)} ${a[1].toFixed(1)} L${b[0].toFixed(1)} ${b[1].toFixed(1)}`;
    }
    let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      d += ` Q${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
    }
    const u = pts[pts.length - 1];
    return d + ` L${u[0].toFixed(1)} ${u[1].toFixed(1)}`;
  }

  // ---------- campos e textos ----------
  let antesDeDigitar = null;
  raiz.addEventListener("focusin", (ev) => {
    if (ev.target.matches(".campo, .texto-livre")) antesDeDigitar = snap();
  });
  raiz.addEventListener("input", (ev) => {
    const c = ev.target.closest(".campo");
    if (c) { estado.campos[c.dataset.c] = c.value; avisar(); return; }
    const t = ev.target.closest(".texto-livre");
    if (t) { const it = estado.textos.find((x) => x.id === t.dataset.t); if (it) it.t = t.textContent; avisar(); }
  });
  raiz.addEventListener("focusout", (ev) => {
    const t = ev.target.closest(".texto-livre");
    if (t && !t.textContent.trim()) {
      estado.textos = estado.textos.filter((x) => x.id !== t.dataset.t);
      t.remove(); avisar();
    }
    if (antesDeDigitar && antesDeDigitar !== snap()) historico.push(antesDeDigitar);
    antesDeDigitar = null;
  });

  // ---------- modo ajustar (professora) ----------
  let ajuste = null;
  let timerCampos = null;
  function mudouCampos(n) {
    clearTimeout(timerCampos);
    timerCampos = setTimeout(() => aoMudarCampos?.(n, porN[n].campos), 500);
  }
  function iniciarAjuste(ev, st, n) {
    const p = porN[n];
    const rm = ev.target.closest("[data-rm]");
    if (rm) { ev.preventDefault(); p.campos = p.campos.filter((c) => c.id !== rm.dataset.rm); pintarPagina(n); mudouCampos(n); return; }
    ev.preventDefault();
    try { st.setPointerCapture?.(ev.pointerId); } catch {}
    const f = fracao(ev, st);
    const h = ev.target.closest("[data-h]");
    const box = ev.target.closest(".campo-edit");
    if (h) ajuste = { tipo: "tamanho", n, st, c: p.campos.find((c) => c.id === h.dataset.h), f0: f };
    else if (box) { const c = p.campos.find((x) => x.id === box.dataset.c); ajuste = { tipo: "mover", n, st, c, f0: f, x0: c.x, y0: c.y }; }
    else {
      const c = { id: rid(), x: f.x, y: f.y, w: 0.01, h: 0.01 };
      p.campos.push(c);
      ajuste = { tipo: "novo", n, st, c, f0: f };
    }
    ajuste.c0 = { ...ajuste.c };
  }
  raiz.addEventListener("pointermove", (ev) => {
    if (!ajuste) return;
    const f = fracao(ev, ajuste.st);
    const { c, f0 } = ajuste;
    if (ajuste.tipo === "mover") { c.x = Math.min(Math.max(ajuste.x0 + f.x - f0.x, 0), 1 - c.w); c.y = Math.min(Math.max(ajuste.y0 + f.y - f0.y, 0), 1 - c.h); }
    else if (ajuste.tipo === "tamanho") { c.w = Math.max(f.x - c.x, 0.02); c.h = Math.max(f.y - c.y, 0.02); }
    else { c.x = Math.min(f0.x, f.x); c.y = Math.min(f0.y, f.y); c.w = Math.abs(f.x - f0.x); c.h = Math.abs(f.y - f0.y); }
    const el = ajuste.st.querySelector(`.campo-edit[data-c="${c.id}"]`);
    if (el) Object.assign(el.style, { left: c.x * 100 + "%", top: c.y * 100 + "%", width: c.w * 100 + "%", height: c.h * 100 + "%" });
    else pintarPagina(ajuste.n);
  });
  const fimAjuste = () => {
    if (!ajuste) return;
    const a = ajuste; ajuste = null;
    const p = porN[a.n];
    // clique solto no vazio (sem arrastar) não cria campo
    if (a.tipo === "novo" && (a.c.w < 0.015 || a.c.h < 0.012)) p.campos = p.campos.filter((x) => x !== a.c);
    pintarPagina(a.n);
    if (JSON.stringify(a.c) !== JSON.stringify(a.c0) || a.tipo === "novo") mudouCampos(a.n);
  };
  raiz.addEventListener("pointerup", fimAjuste);
  raiz.addEventListener("pointercancel", fimAjuste);

  // ---------- API ----------
  aplicarClasses();
  pintarTudo();
  return {
    getEstado: () => JSON.parse(snap()),
    setEstado(novo) { estado = { campos: {}, textos: [], tracos: [], ...(novo || {}) }; pintarTudo(); },
    /** Troca o que está numa página (mudança vinda do outro lado), sem tirar o cursor de quem está digitando. */
    setPagina(n, parte) {
      const ativo = document.activeElement;
      const st = stage(n);
      const foco = st?.contains(ativo) && ativo.matches(".campo, .texto-livre") ? ativo : null;
      const ids = new Set((porN[n]?.campos || []).map((c) => c.id));
      for (const k of Object.keys(estado.campos)) if (ids.has(k)) delete estado.campos[k];
      Object.assign(estado.campos, parte.campos || {});
      estado.textos = estado.textos.filter((t) => t.n !== n).concat(parte.textos || []);
      estado.tracos = estado.tracos.filter((t) => t.n !== n).concat(parte.tracos || []);
      let sel = null;
      if (foco) {
        // o que está sendo digitado agora vale mais do que o que chegou
        if (foco.dataset.c) estado.campos[foco.dataset.c] = foco.value;
        else {
          const t = estado.textos.find((x) => x.id === foco.dataset.t);
          if (t) t.t = foco.textContent; else estado.textos.push({ id: foco.dataset.t, n, x: parseFloat(foco.style.left) / 100, y: parseFloat(foco.style.top) / 100, t: foco.textContent });
        }
        sel = foco.dataset.c ? [foco.selectionStart, foco.selectionEnd] : null;
      }
      pintarPagina(n);
      if (riscando && riscando.n === n) st.querySelector(".lousa-ink").appendChild(riscando.path);
      if (foco) {
        const novo = st.querySelector(foco.dataset.c ? `.campo[data-c="${foco.dataset.c}"]` : `.texto-livre[data-t="${foco.dataset.t}"]`);
        if (novo) {
          novo.focus({ preventScroll: true });
          if (sel) try { novo.setSelectionRange(sel[0], sel[1]); } catch {}
          else { const r = document.createRange(); r.selectNodeContents(novo); r.collapse(false); const s2 = getSelection(); s2.removeAllRanges(); s2.addRange(r); }
        }
      }
    },
    setModo(m) { modo = m; aplicarClasses(); pintarTudo(); },
    setFerramenta(t) { ferramenta = t; aplicarClasses(); },
    setCor(c) { cor = c; },
    setCorMarca(c) { corMarca = c; },
    setTravada(v) { travada = !!v; aplicarClasses(); pintarTudo(); },
    desfazer() {
      const ant = historico.pop();
      if (!ant) return false;
      estado = JSON.parse(ant); pintarTudo(); avisar();
      return true;
    },
    limparPagina(n) {
      guardar();
      estado.tracos = estado.tracos.filter((t) => t.n !== n);
      estado.textos = estado.textos.filter((t) => t.n !== n);
      porN[n].campos.forEach((c) => delete estado.campos[c.id]);
      pintarPagina(n); avisar();
    },
    paginaVisivel() {
      const meio = innerHeight / 2;
      const s = [...raiz.querySelectorAll(".lousa-pg")].find((el) => { const r = el.getBoundingClientRect(); return r.top <= meio && r.bottom >= meio; });
      return Number(s?.dataset.n || paginas[0]?.n || 1);
    },
  };
}
