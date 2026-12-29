// ============================================================
// LOUSA — mostra as páginas de um material e deixa preencher por cima:
// campos de resposta, texto livre, caneta, marca-texto, borracha e desfazer.
// No modo "ajustar" (professora), os campos podem ser movidos, redimensionados,
// criados e apagados.
//
// Estado (o que foi feito numa folha):
//   { campos: { <campoId>: "texto" }, cores: { <campoId>: "#cor" }, tams: { <campoId>: 0.8 }, textos: [{ id, n, x, y, t, s, c }], tracos: [{ id, n, tipo, cor, d, s }],
//     selos: [{ id, n, x, y, tipo: "certo"|"errado", s }] }
// Coordenadas de textos e selos: frações da página (s = tamanho, 1 = normal).
// Traços: caminho SVG no viewBox 1000 × (1000·h/w).
// Imagens coladas (só no Board do aluno, pela professora) ficam fora do estado:
//   [{ id, n, x, y, w, ar, src }] — x, y, w em frações da página; ar = altura/largura da imagem.
// ============================================================
const NS = "http://www.w3.org/2000/svg";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rid = () => Math.random().toString(36).slice(2, 9);
/** Espessura do traço no viewBox (1000 de largura): caneta 3.2, marca-texto 22, vezes o tamanho escolhido. */
const espessura = (tipo, s) => +((tipo === "marca" ? 22 : 3.2) * (Number(s) || 1)).toFixed(2);
export const CORES = { vermelho: "#c0392b", azul: "#1f5fbf", preto: "#1e1b1b", verde: "#2e7d4f", rosa: "#e0569b", branco: "#ffffff" };
/** Cores da parte escrita (campos de resposta e texto livre). Vermelho é o padrão gravado (a teacher começa no rosa). */
export const CORES_TEXTO = { vermelho: "#c0392b", azul: "#1f5fbf", preto: "#1e1b1b", rosa: "#e0569b", branco: "#ffffff" };
const COR_TEXTO_PADRAO = CORES_TEXTO.vermelho;
const estiloCor = (c) => (c && c !== COR_TEXTO_PADRAO ? `color:${esc(c)};` : "");
const rgbHex = (v) => { const m = String(v).match(/\d+/g); return m && m.length >= 3 ? "#" + m.slice(0, 3).map((x) => Number(x).toString(16).padStart(2, "0")).join("") : v; };
/** Vídeo do YouTube: { id, inicio } (ou null se o link não é do YouTube). */
export function ytInfo(url) {
  try {
    const u = new URL(url);
    const h = u.hostname.replace(/^www\.|^m\./, "");
    let id = null;
    if (h === "youtu.be") id = u.pathname.slice(1).split("/")[0];
    else if (/(^|\.)youtube(-nocookie)?\.com$/.test(h)) id = u.searchParams.get("v") || (u.pathname.match(/^\/(embed|shorts|live|v)\/([^/?#]+)/) || [])[2];
    if (!id || !/^[\w-]{6,20}$/.test(id)) return null;
    const t = u.searchParams.get("t") || u.searchParams.get("start") || "";
    const m = String(t).match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
    const inicio = m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
    return { id, inicio };
  } catch { return null; }
}
/** Link de vídeo grande o bastante para tocar dentro da página (senão vira botão que abre o vídeo por cima). */
export const videoNaPagina = (l) => !!ytInfo(l.url) && l.w >= 0.3 && l.h >= 0.2;
/** Link de áudio (.mp3 e afins): toca na própria página, sem abrir outra aba no meio da aula. */
/** Link para um documento (ou Board) guardado no site: abre por cima do Board (documento.js). */
export function docInfo(url) {
  try {
    const u = new URL(url, location.href);
    if (u.host !== location.host && !/(^|\.)ispeakbyisabella\.com\.br$/i.test(u.hostname)) return null;
    // docs.ispeakbyisabella.com.br/<nome>-<id> (link copiado da biblioteca) ou o endereço direto da página
    const id = /^docs\./i.test(u.hostname) ? (/^\/(?:[a-z0-9-]*-)?([A-Za-z0-9]{8,40})\/?$/.exec(u.pathname) || [])[1]
      : /\/(documento|prof-material)(\.html)?$/i.test(u.pathname) && u.searchParams.get("id");
    return id && /^[\w-]{1,60}$/.test(id) ? { id } : null;
  } catch { return null; }
}
export const ehAudio = (url) => { try { return /\.(mp3|m4a|wav|ogg)$/i.test(new URL(url, location.href).pathname); } catch { return false; } };
let som = null, somDe = ""; // um áudio por vez
const somTocando = (url) => somDe === url && som && !som.paused;
/** Texto do botão de um link: o que a professora escreveu, ou ▶ Vídeo / 🔗 Link. */
export const rotuloLink = (l) => (somTocando(l.url) ? "⏸ Pausar" : "") || l.t || (ehAudio(l.url) ? "🎧 Áudio" : docInfo(l.url) ? "📄 Documento" : /youtu\.?be|vimeo|\.mp4/i.test(l.url || "") ? "▶ Vídeo" : "🔗 Link");
/** Altura (fração da página) a partir da qual o campo vira caixa de várias linhas. */
const CAIXA_MIN = 0.1;
/** Campo de uma linha: resposta maior que o espaço quebra a linha e o campo cresce para baixo. */
export function caber(el) {
  if (!el || !el.classList?.contains("is-linha")) return;
  el.style.height = "";                                   // volta ao tamanho do espaço
  el.classList.remove("is-alta");
  const base = el.clientHeight;
  if (el.value && el.scrollHeight > base + 1) {
    // quebrou: linhas mais juntas, fundo que cobre o que está embaixo
    el.classList.add("is-alta");
    el.style.height = "";
    el.style.height = Math.max(base, el.scrollHeight) + "px";
  }
}
const classeCor = (c) => (c === CORES_TEXTO.branco ? " is-branco" : "");
export const CORES_MARCA = { amarelo: "#ffe14d", verde: "#9be7a1", rosa: "#ffb3c7" };
// passos pequenos perto do normal (90%, 85%…), maiores nos extremos
export const TAMANHOS = [0.4, 0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1, 1.1, 1.2, 1.3, 1.45, 1.6, 1.8, 2, 2.4, 3];
/** Liga A− / A+ e a lista de tamanhos (select) a uma lousa. */
export function ligarTamanho(lousa, { menor, maior, sel }) {
  sel.innerHTML = TAMANHOS.map((v) => `<option value="${v}">${Math.round(v * 100)}%</option>`).join("");
  const perto = (v) => TAMANHOS.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a), 1);
  const pintar = () => { sel.value = String(perto(lousa.tamanhoAtual())); };
  const mudar = (d) => {
    const i = TAMANHOS.indexOf(perto(lousa.tamanhoAtual()));
    lousa.setTamanho(TAMANHOS[Math.min(Math.max(i + d, 0), TAMANHOS.length - 1)]);
    pintar();
  };
  // o clique no botão não tira o cursor do texto que está sendo mudado
  [menor, maior].forEach((b) => b.addEventListener("mousedown", (e) => e.preventDefault()));
  menor.addEventListener("click", () => mudar(-1));
  maior.addEventListener("click", () => mudar(1));
  sel.addEventListener("change", () => { lousa.setTamanho(Number(sel.value)); pintar(); });
  lousa.raiz.addEventListener("focusin", () => setTimeout(pintar, 0));
  pintar();
}
const SVG_SELO = {
  certo: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 12.5l5.5 5.5L20.5 6" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  errado: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" fill="none" stroke="currentColor" stroke-width="3.8" stroke-linecap="round"/></svg>`,
};

/** Cores num botão só: mostra a cor atual; tocar abre as opções, escolher fecha. */
export function ligarCores(wrap) {
  if (!wrap) return;
  const btn = wrap.querySelector(".tool-cor"), menu = wrap.querySelector(".cores"), bola = wrap.querySelector(".cor-atual");
  const abrir = (sim) => { wrap.classList.toggle("aberto", sim); btn.setAttribute("aria-expanded", String(sim)); };
  const sync = () => {
    const sel = menu.querySelector('[data-cor][aria-pressed="true"]') || menu.querySelector("[data-cor]");
    if (!sel) return;
    bola.style.setProperty("--c", sel.dataset.cor);
    bola.classList.toggle("is-branco", /^#f{3,6}$/i.test(sel.dataset.cor));
    btn.title = `Cor: ${sel.title || ""}`.trim();
  };
  new MutationObserver(sync).observe(menu, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-pressed"] });
  sync();
  btn.addEventListener("pointerdown", (e) => e.preventDefault()); // não tira o cursor do texto
  btn.addEventListener("click", () => abrir(!wrap.classList.contains("aberto")));
  menu.addEventListener("click", (e) => { if (e.target.closest("[data-cor]")) setTimeout(() => abrir(false), 0); });
  document.addEventListener("pointerdown", (e) => { if (wrap.classList.contains("aberto") && !wrap.contains(e.target)) abrir(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") abrir(false); });
}

/** Botão "Formas" da barra: escolhe círculo / retângulo / triângulo num menuzinho (a escolha fica lembrada). */
export function ligarFormas(lousa, wrap) {
  if (!wrap) return;
  const btn = wrap.querySelector('[data-tool="forma"]'), menu = wrap.querySelector(".formas-menu");
  const KF = "ispeak-forma";
  const escolher = (f) => {
    lousa.setForma(f);
    try { localStorage.setItem(KF, f); } catch {}
    const it = menu.querySelector(`[data-forma="${f}"]`);
    if (it) wrap.querySelector(".forma-ico").innerHTML = it.querySelector("svg").outerHTML;
    menu.querySelectorAll("[data-forma]").forEach((x) => x.setAttribute("aria-checked", String(x.dataset.forma === f)));
  };
  let f0 = "retangulo"; try { f0 = localStorage.getItem(KF) || f0; } catch {}
  escolher(f0);
  const abrir = (sim) => { menu.hidden = !sim; btn.setAttribute("aria-expanded", String(sim)); };
  btn.addEventListener("click", () => abrir(menu.hidden)); // a barra já seleciona a ferramenta; aqui abre/fecha o menu
  menu.addEventListener("click", (e) => {
    const it = e.target.closest("[data-forma]");
    if (!it) return;
    e.stopPropagation();
    escolher(it.dataset.forma); abrir(false);
    if (btn.getAttribute("aria-pressed") !== "true") { btn.click(); abrir(false); }
  });
  document.addEventListener("pointerdown", (e) => { if (!menu.hidden && !wrap.contains(e.target)) abrir(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) abrir(false); });
}

export function montarLousa(raiz, paginas, opcoes = {}) {
  const { aoMudar, aoMudarCampos, aoMudarImagem, pedirLink, somenteLeitura = false, podeImagens = false } = opcoes;
  let ajusteTipo = "campo";                    // no modo ajustar: desenhar "campo" ou "link"
  let modo = opcoes.modo || "testar";          // "testar" | "ajustar"
  let ferramenta = "digitar";                  // mover | digitar | texto | caneta | marca | forma | borracha | certo | errado
  let forma = "retangulo";                     // com a ferramenta "forma": retangulo | circulo | triangulo
  let selecionado = null;                      // { tipo: "texto"|"selo"|"traco", id } com a setinha
  let imgSel = null;                           // imagem clicada: só ela mostra mover / tamanho / apagar
  let cor = CORES.vermelho;
  let corMarca = CORES_MARCA.amarelo;
  let corTexto = COR_TEXTO_PADRAO;
  let ultimoFoco = null;                       // último campo/texto com o cursor (para a lista de tamanhos)
  let travada = somenteLeitura;
  let estado = { campos: {}, cores: {}, tams: {}, textos: [], tracos: [], selos: [] };
  let imagens = [];
  let tamanho = 1;
  const historico = [];                        // passos para desfazer: { s: estado antes, r: quantas mudanças do outro lado já tinham chegado }
  const chegaram = [];                         // o que mudou por causa do outro lado: { lista|mapa, chave, valor } — não se desfaz
  let antesDeDigitar = null;                   // passo guardado quando o cursor entra num campo
  let pintando = false;                        // redesenhando a página: sair/entrar do campo agora não é a pessoa
  const porN = Object.fromEntries(paginas.map((p) => [p.n, p]));

  const snap = () => JSON.stringify(estado);
  const passo = () => ({ s: snap(), r: chegaram.length });
  const guardar = () => { historico.push(passo()); if (historico.length > 80) historico.shift(); };
  const MAPAS = ["campos", "cores", "tams"], LISTAS = ["textos", "tracos", "selos"];
  /** O pedaço do estado que é da página n (listas novas, mesmos objetos). */
  const recorte = (n, ids) => ({
    ...Object.fromEntries(MAPAS.map((k) => [k, Object.fromEntries(Object.entries(estado[k] || {}).filter(([id]) => ids.has(id)))])),
    ...Object.fromEntries(LISTAS.map((k) => [k, new Map((estado[k] || []).filter((t) => t.n === n).map((t) => [t.id, t]))])),
  });
  /** Anota o que mudou de `a` para `b` (veio do outro lado). */
  function anotarChegada(a, b) {
    if (!historico.length && !antesDeDigitar) { chegaram.length = 0; return; } // nada para desfazer: não precisa lembrar
    const dif = (x, y) => JSON.stringify(x) !== JSON.stringify(y);
    for (const k of MAPAS) for (const id of new Set([...Object.keys(a[k]), ...Object.keys(b[k])]))
      if (dif(a[k][id], b[k][id])) chegaram.push({ k, id, v: b[k][id] });
    for (const k of LISTAS) for (const id of new Set([...a[k].keys(), ...b[k].keys()])) {
      const v = b[k].get(id);
      if (dif(a[k].get(id), v)) chegaram.push({ k, id, lista: true, v: v && { ...v } });
    }
  }
  /** Um passo antigo + tudo o que o outro lado fez depois dele. */
  function refazerPasso({ s, r }) {
    const e = { campos: {}, cores: {}, tams: {}, textos: [], tracos: [], selos: [], ...JSON.parse(s) };
    for (const m of chegaram.slice(r)) {
      if (!m.lista) { if (m.v === undefined) delete e[m.k][m.id]; else e[m.k][m.id] = m.v; continue; }
      const i = e[m.k].findIndex((t) => t.id === m.id);
      if (m.v === undefined) { if (i >= 0) e[m.k].splice(i, 1); } else if (i >= 0) e[m.k][i] = { ...m.v }; else e[m.k].push({ ...m.v });
    }
    return e;
  }
  const avisar = () => aoMudar?.(estado);
  /** Grava e mostra a cor de um campo (vermelho = padrão, não guarda nada). */
  const pintarCorCampo = (el, c) => {
    estado.cores ||= {};
    if (c === COR_TEXTO_PADRAO) delete estado.cores[el.dataset.c]; else estado.cores[el.dataset.c] = c;
    el.style.color = c === COR_TEXTO_PADRAO ? "" : c;
    el.classList.toggle("is-branco", c === CORES_TEXTO.branco);
  };

  // ---------- montagem das páginas ----------
  raiz.classList.add("lousa");
  raiz.addEventListener("focusin", (e) => { if (e.target.matches?.(".campo, .texto-livre")) ultimoFoco = e.target; });
  // clicar fora (na página vazia ou em outra ferramenta) esquece o último texto
  raiz.addEventListener("pointerdown", (e) => { if (!e.target.closest?.(".campo, .texto-livre")) ultimoFoco = null; }, true);
  // n = identidade da página (não muda); pos = a ordem em que ela aparece (o número que a pessoa vê)
  paginas.forEach((p, i) => { p.pos = i + 1; });
  raiz.innerHTML = paginas.map((p) => `
    <section class="lousa-pg${p.branca ? " is-branca" : ""}" data-n="${p.n}" data-pos="${p.pos}" aria-label="Página ${p.pos}">
      <span class="lousa-num">${p.pos}</span>
      <div class="lousa-stage" style="aspect-ratio:${p.w} / ${p.h};--ar:${(p.w / p.h).toFixed(4)}">
        <img src="${esc(p.img)}" alt="Página ${p.pos}" draggable="false" loading="${p.pos > 2 ? "lazy" : "eager"}">
        <div class="lousa-imgs"></div>
        <svg class="lousa-ink" viewBox="0 0 1000 ${Math.round(1000 * p.h / p.w)}" preserveAspectRatio="none"></svg>
        <div class="lousa-layer"></div>
        <div class="lousa-vids"></div>
        <div class="lousa-imgctl"></div>
      </div>
    </section>`).join("");

  const stage = (n) => raiz.querySelector(`.lousa-pg[data-n="${n}"] .lousa-stage`);
  // altura real de cada página (largura ÷ proporção): com o Board "leve" na chamada, as páginas fora da tela
  // ficam em espera e o navegador usa essa altura — o pulo direto para uma página cai no lugar certo
  const medir = () => {
    // (a largura vem da própria seção, que sempre tem layout — o conteúdo de uma página em espera não tem)
    for (const p of paginas) {
      const sec = raiz.querySelector(`.lousa-pg[data-n="${p.n}"]`);
      const w = sec?.clientWidth;
      if (w) sec.style.setProperty("--pg-h", `${Math.round(w * p.h / p.w)}px`);
    }
  };
  medir(); requestAnimationFrame(medir);
  addEventListener("resize", () => requestAnimationFrame(medir));
  new ResizeObserver(() => requestAnimationFrame(medir)).observe(raiz);
  // página que estava escondida (aluno seguindo a teacher) ou mudou de largura: as respostas compridas são medidas de novo,
  // senão ficariam cortadas numa linha só
  const medirCampos = new ResizeObserver((l) => l.forEach(({ target, contentRect }) => {
    if (contentRect.width) requestAnimationFrame(() => target.querySelectorAll(".campo.is-linha").forEach((el) => { if (el.value) caber(el); }));
  }));
  raiz.querySelectorAll(".lousa-stage").forEach((el) => medirCampos.observe(el));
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
        </div>`).join("") + (p.links || []).map((l, i) => `
        <div class="link-edit" data-l="${i}" style="left:${l.x * 100}%;top:${l.y * 100}%;width:${l.w * 100}%;height:${l.h * 100}%" title="${esc(l.url)}">
          <span class="link-edit-txt">${esc(rotuloLink(l))}</span>
          <button type="button" class="campo-x" data-lrm="${i}" aria-label="Apagar link">×</button>
          <span class="campo-h" data-lh="${i}"></span>
        </div>`).join("");
      svg.innerHTML = "";
      pintarVideos(n, true);
      return;
    }
    const pw = p.w / p.h; // altura da imagem em % da página = w · ar · (largura/altura da página)
    const editaImg = podeImagens && !travada;
    layer.innerHTML =
      p.campos.map((c) => {
        // campo alto (caixa de redação) vira área de várias linhas com letra de tamanho normal
        const caixa = c.h >= CAIXA_MIN;
        const est = `left:${c.x * 100}%;top:${c.y * 100}%;width:${c.w * 100}%;height:${c.h * 100}%;--fh:${c.h * 100};--s:${Number(estado.tams?.[c.id]) || 1};${estiloCor(estado.cores?.[c.id])}`;
        const cls = `campo${caixa ? " is-caixa" : ""}${classeCor(estado.cores?.[c.id])}`;
        return caixa
          ? `<textarea class="${cls}" data-c="${esc(c.id)}" autocomplete="off" spellcheck="false" ${travada ? "readonly" : ""} style="${est}" aria-label="Resposta">${esc(estado.campos[c.id] || "")}</textarea>`
          : `<textarea class="${cls} is-linha" rows="1" data-c="${esc(c.id)}" autocomplete="off" spellcheck="false" ${travada ? "readonly" : ""} style="${est}" aria-label="Resposta">${esc(estado.campos[c.id] || "")}</textarea>`;
      }).join("")
      + (estado.selos || []).filter((t) => t.n === n).map((t) => `<span class="selo selo-${t.tipo === "errado" ? "errado" : "certo"}" data-sl="${esc(t.id)}"
          style="left:${t.x * 100}%;top:${t.y * 100}%;--s:${Number(t.s) || 1}">${SVG_SELO[t.tipo === "errado" ? "errado" : "certo"]}</span>`).join("")
      + estado.textos.filter((t) => t.n === n).map((t) => `<div class="texto-livre${classeCor(t.c)}" data-t="${esc(t.id)}" style="left:${t.x * 100}%;top:${t.y * 100}%;--s:${Number(t.s) || 1};${estiloCor(t.c)}"
          ${travada ? "" : 'contenteditable="plaintext-only"'} spellcheck="false">${esc(t.t)}</div>`).join("")
      + (p.links || []).map((l, i) => videoNaPagina(l) ? "" : `<a class="lousa-link" href="${esc(l.url)}" target="_blank" rel="noopener"${ytInfo(l.url) ? ` data-vk="${n}:${i}"` : ""}${ehAudio(l.url) ? ` data-som="${n}:${i}"` : ""}${docInfo(l.url) ? ` data-doc="${n}:${i}"` : ""}
          style="left:${l.x * 100}%;top:${l.y * 100}%;width:${Math.max(l.w * 100, 6)}%;height:${Math.max(l.h * 100, 6)}%" title="${docInfo(l.url) ? "Abre por cima do Board" : esc(l.url)}">${esc(rotuloLink(l))}</a>`).join("");
    pintarVideos(n);
    // imagens coladas ficam embaixo da tinta: dá para riscar e escrever por cima delas
    st.querySelector(".lousa-imgs").innerHTML = imagens.filter((im) => im.n === n).map((im) => `<div class="lousa-img${im.id === imgSel ? " is-sel" : ""}" data-i="${esc(im.id)}"
          style="left:${im.x * 100}%;top:${im.y * 100}%;width:${im.w * 100}%;height:${im.w * im.ar * pw * 100}%">
          <img src="${esc(im.src)}" alt="" draggable="false">
        </div>`).join("");
    // controles da imagem (mover, tamanho, apagar) ficam por cima de tudo, para nunca ficarem escondidos
    st.querySelector(".lousa-imgctl").innerHTML = editaImg ? imagens.filter((im) => im.n === n && im.id === imgSel).map((im) => `<div class="img-ctl" data-i="${esc(im.id)}"
          style="left:${im.x * 100}%;top:${im.y * 100}%;width:${im.w * 100}%;height:${im.w * im.ar * pw * 100}%">
          <span class="img-mv" title="Arraste para mover"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
          <button type="button" class="img-x" data-irm="${esc(im.id)}" aria-label="Apagar imagem">×</button>
          <span class="img-h" data-ih="${esc(im.id)}" title="Puxe para mudar o tamanho"></span>
        </div>`).join("") : "";
    svg.innerHTML = estado.tracos.filter((t) => t.n === n).map((t) => `<path data-k="${esc(t.id)}" d="${esc(t.d)}"
        class="${t.tipo === "marca" ? "tr-marca" : "tr-caneta"}" stroke="${esc(t.cor)}" style="stroke-width:${espessura(t.tipo, t.s)}"/>
      <path class="tr-hit" data-k="${esc(t.id)}" d="${esc(t.d)}" style="stroke-width:${Math.max(16, espessura(t.tipo, t.s) + 10)}"/>`).join("");
    marcarSelecao(n);
    // respostas compridas: a letra diminui até caber no campo
    requestAnimationFrame(() => layer.querySelectorAll(".campo.is-linha").forEach((el) => { if (el.value) caber(el); }));
  }
  // áudio: toca, pausa e continua de onde parou; cada um ouve no próprio aparelho
  const linkDoSom = (a) => { const [n, i] = a.dataset.som.split(":"); return porN[n]?.links?.[i]; };
  raiz.addEventListener("click", (ev) => {
    const a = ev.target.closest("a[data-som]"), l = a && linkDoSom(a);
    if (!l) return;
    ev.preventDefault();
    if (somDe !== l.url) {
      som?.pause();
      som = new Audio(l.url); somDe = l.url;
      const rotulos = () => raiz.querySelectorAll("a[data-som]").forEach((x) => { const y = linkDoSom(x); if (y) x.textContent = rotuloLink(y); });
      for (const t of ["play", "pause", "ended"]) som.addEventListener(t, rotulos);
      som.addEventListener("error", () => { somDe = ""; rotulos(); a.textContent = "Sem áudio. Tente de novo"; });
    }
    if (som.paused) som.play().catch(() => {}); else som.pause();
  });
  // vídeos que tocam dentro da página: camada própria, refeita só quando os links mudam
  // (assim o vídeo não recomeça a cada letra digitada)
  function pintarVideos(n, limpar = false) {
    const box = stage(n)?.querySelector(".lousa-vids");
    if (!box) return;
    const lista = limpar ? [] : (porN[n].links || []).map((l, i) => ({ l, i })).filter(({ l }) => videoNaPagina(l));
    const chave = JSON.stringify(lista.map(({ l, i }) => [i, l.url, l.x, l.y, l.w, l.h]));
    if (box.dataset.chave === chave) return;
    box.dataset.chave = chave;
    box.innerHTML = lista.map(({ l, i }) => {
      const yt = ytInfo(l.url);
      return `<div class="lousa-video" data-vk="${n}:${i}" data-url="${esc(l.url)}" style="left:${l.x * 100}%;top:${l.y * 100}%;width:${l.w * 100}%;height:${l.h * 100}%">
        <button type="button" class="lv-capa" style="background-image:url('https://i.ytimg.com/vi/${esc(yt.id)}/hqdefault.jpg')" aria-label="Assistir ao vídeo"><span class="lv-play" aria-hidden="true"></span></button>
      </div>`;
    }).join("");
    raiz.dispatchEvent(new CustomEvent("videos-pintados", { detail: { n } }));
  }
  /** Redesenha a página sem tirar o cursor de quem está digitando (nem mudar o cursor de lugar no texto). */
  function repintar(n) {
    const st = stage(n), ativo = document.activeElement;
    const foco = st?.contains(ativo) && ativo.matches(".campo, .texto-livre") ? ativo : null;
    let sel = null;
    if (foco?.dataset.c) sel = [foco.selectionStart, foco.selectionEnd];
    else if (foco) {
      const s0 = getSelection(), r = s0.rangeCount ? s0.getRangeAt(0).cloneRange() : null;
      if (r && foco.contains(r.endContainer)) { r.setStart(foco, 0); sel = r.toString().length; }
    }
    pintando = true;
    try {
      pintarPagina(n);
      if (riscando && riscando.n === n) st.querySelector(".lousa-ink").appendChild(riscando.path);
      const novo = foco && st.querySelector(foco.dataset.c ? `.campo[data-c="${CSS.escape(foco.dataset.c)}"]` : `.texto-livre[data-t="${CSS.escape(foco.dataset.t)}"]`);
      if (!novo) return;
      novo.focus({ preventScroll: true });
      if (foco.dataset.c) { try { novo.setSelectionRange(sel[0], sel[1]); } catch {} return; }
      const r = document.createRange(), tx = novo.firstChild;
      if (tx?.nodeType === 3 && sel != null) { r.setStart(tx, Math.min(sel, tx.length)); r.collapse(true); }
      else { r.selectNodeContents(novo); r.collapse(false); }
      const s2 = getSelection(); s2.removeAllRanges(); s2.addRange(r);
    } finally { pintando = false; }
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
    (raiz.closest(".is-apresentacao") || window).scrollBy(0, rolando.y - y);
    rolando.y = y;
    ev.stopImmediatePropagation();
  }, true);
  const soltarToque = (ev) => {
    if (!toques.delete(ev.pointerId)) return;
    if (rolando) { ev.stopImmediatePropagation(); if (toques.size < 2) rolando = null; }
  };
  raiz.addEventListener("pointerup", soltarToque, true);
  raiz.addEventListener("pointercancel", soltarToque, true);

  // clicar fora da imagem esconde os botões dela
  raiz.addEventListener("pointerdown", (ev) => {
    if (!imgSel || ev.target.closest(".lousa-img, .img-ctl")) return;
    soltarImagem();
  }, true);
  document.addEventListener("pointerdown", (ev) => { if (imgSel && !raiz.contains(ev.target) && !ev.target.closest?.(".lousa-bar")) soltarImagem(); });
  function soltarImagem() {
    const im = imagens.find((x) => x.id === imgSel);
    imgSel = null;
    if (im) pintarPagina(im.n);
  }

  // ---------- caneta / marca-texto ----------
  let riscando = null;
  raiz.addEventListener("pointerdown", (ev) => {
    const st = ev.target.closest(".lousa-stage");
    if (!st || travada) return;
    const n = Number(st.parentElement.dataset.n);

    if (modo === "ajustar") return iniciarAjuste(ev, st, n);
    if (ev.target.closest(".lousa-video, .lousa-link[data-doc]")) return; // o clique é do vídeo (play) ou do documento (abrir), com qualquer ferramenta

    if (ferramenta === "mover") {
      const alvo = ev.target.closest(".texto-livre, .selo, path[data-k], .lousa-img, .img-ctl");
      if (!alvo) { selecionar(null); return; }
      if (alvo.matches(".lousa-img, .img-ctl")) { if (podeImagens) iniciarImagem(ev, st, n, alvo); return; }
      ev.preventDefault();
      try { st.setPointerCapture?.(ev.pointerId); } catch {}
      const tipo = alvo.dataset.t ? "texto" : alvo.dataset.sl ? "selo" : "traco";
      const id = alvo.dataset.t || alvo.dataset.sl || alvo.dataset.k;
      selecionar({ tipo, id, n });
      const els = tipo === "traco" ? [...st.querySelectorAll(`.lousa-ink path[data-k="${CSS.escape(id)}"]`)] : [alvo];
      arrastoObj = { tipo, id, n, st, els, f0: fracao(ev, st), dx: 0, dy: 0 };
      return;
    }

    if (ferramenta === "borracha") {
      const alvo = ev.target.closest("path[data-k], .texto-livre, .selo, .lousa-img");
      if (!alvo) return;
      ev.preventDefault();
      if (alvo.dataset.i) { if (podeImagens) apagarImagem(alvo.dataset.i); return; }
      guardar();
      if (alvo.dataset.k) estado.tracos = estado.tracos.filter((t) => t.id !== alvo.dataset.k);
      else if (alvo.dataset.sl) estado.selos = estado.selos.filter((t) => t.id !== alvo.dataset.sl);
      else estado.textos = estado.textos.filter((t) => t.id !== alvo.dataset.t);
      pintarPagina(n); avisar();
      return;
    }
    // imagem colada: mover, mudar o tamanho ou apagar (professora, com "Aa" ou "T")
    const im = ev.target.closest(".lousa-img, .img-ctl");
    if (im && podeImagens && (ferramenta === "digitar" || ferramenta === "texto")) return iniciarImagem(ev, st, n, im);

    if (ferramenta === "certo" || ferramenta === "errado") {
      ev.preventDefault();
      const f = fracao(ev, st);
      guardar();
      estado.selos.push({ id: rid(), n, x: f.x, y: f.y, tipo: ferramenta, s: tamanho });
      pintarPagina(n); avisar();
      return;
    }
    if (ferramenta === "texto") return; // o texto nasce no "click" (depois de soltar o botão)
    if (ferramenta !== "caneta" && ferramenta !== "marca" && ferramenta !== "forma") return;
    ev.preventDefault();
    try { st.setPointerCapture?.(ev.pointerId); } catch {}
    const f = fracao(ev, st);
    const H = altVB(n);
    const svg = st.querySelector(".lousa-ink");
    const path = document.createElementNS(NS, "path");
    const tipo = ferramenta === "marca" ? "marca" : "caneta"; // forma = traço de caneta (mesma cor, tamanho, borracha, setinha)
    path.setAttribute("class", tipo === "marca" ? "tr-marca" : "tr-caneta");
    path.setAttribute("stroke", tipo === "marca" ? corMarca : cor);
    path.style.strokeWidth = espessura(tipo, tamanho);
    svg.appendChild(path);
    riscando = { st, n, H, path, pts: [[f.x * 1000, f.y * H]], tipo, forma: ferramenta === "forma" ? forma : null };
    path.setAttribute("d", `M${riscando.pts[0][0].toFixed(1)} ${riscando.pts[0][1].toFixed(1)}`);
  });
  // texto livre: cria no clique já terminado, para o navegador não roubar o foco ao soltar o botão
  raiz.addEventListener("click", (ev) => {
    if (ferramenta !== "texto" || modo === "ajustar" || travada) return;
    const st = ev.target.closest(".lousa-stage");
    if (!st || ev.target.closest(".texto-livre, .campo, .lousa-link, .lousa-img, .lousa-video")) return;
    const n = Number(st.parentElement.dataset.n);
    const f = fracao(ev, st);
    guardar();
    const t = { id: rid(), n, x: f.x, y: Math.max(f.y - 0.02 * tamanho, 0), t: "", s: tamanho };
    if (corTexto !== COR_TEXTO_PADRAO) t.c = corTexto;
    estado.textos.push(t);
    pintarPagina(n);
    st.querySelector(`[data-t="${t.id}"]`)?.focus();
  });
  raiz.addEventListener("pointermove", (ev) => {
    if (!riscando) return;
    const f = fracao(ev, riscando.st);
    const p = [f.x * 1000, f.y * riscando.H];
    if (riscando.forma) { riscando.d = desenharForma(riscando.forma, riscando.pts[0], p, ev.shiftKey); riscando.path.setAttribute("d", riscando.d); return; }
    const u = riscando.pts[riscando.pts.length - 1];
    if (Math.hypot(p[0] - u[0], p[1] - u[1]) < 1.5) return;
    riscando.pts.push(p);
    riscando.path.setAttribute("d", caminho(riscando.pts, riscando.tipo));
  });
  const terminar = () => {
    if (!riscando) return;
    const r = riscando; riscando = null;
    if (r.forma && !r.d) { r.path.remove(); return; } // forma: só um toque, sem arrastar → não desenha nada
    if (r.pts.length === 1) r.pts.push([r.pts[0][0] + 0.5, r.pts[0][1] + 0.5]); // um toque vira um ponto
    guardar();
    const tr = { id: rid(), n: r.n, tipo: r.tipo, cor: r.path.getAttribute("stroke"), d: r.forma ? r.d : caminho(r.pts, r.tipo) };
    if (tamanho !== 1) tr.s = tamanho;
    estado.tracos.push(tr);
    pintarPagina(r.n); avisar();
  };
  raiz.addEventListener("pointerup", terminar);
  raiz.addEventListener("pointercancel", terminar);

  /**
   * Formas arrastando de um canto ao outro. Só M, L, C e Z (pares x y): a setinha consegue mover.
   * Shift (computador) = quadrado / círculo / triângulo equilátero.
   */
  function desenharForma(tipo, a, b, igual) {
    let [x0, y0] = a, [x1, y1] = b;
    if (Math.abs(x1 - x0) < 4 && Math.abs(y1 - y0) < 4) return null; // pequeno demais
    if (igual) {
      const lado = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      x1 = x0 + Math.sign(x1 - x0 || 1) * lado;
      y1 = y0 + Math.sign(y1 - y0 || 1) * (tipo === "triangulo" ? lado * 0.866 : lado);
    }
    const f = (v) => v.toFixed(1);
    if (tipo === "circulo") {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = Math.abs(x1 - x0) / 2, ry = Math.abs(y1 - y0) / 2, k = 0.5523;
      return `M${f(cx + rx)} ${f(cy)} C${f(cx + rx)} ${f(cy + k * ry)} ${f(cx + k * rx)} ${f(cy + ry)} ${f(cx)} ${f(cy + ry)}`
        + ` C${f(cx - k * rx)} ${f(cy + ry)} ${f(cx - rx)} ${f(cy + k * ry)} ${f(cx - rx)} ${f(cy)}`
        + ` C${f(cx - rx)} ${f(cy - k * ry)} ${f(cx - k * rx)} ${f(cy - ry)} ${f(cx)} ${f(cy - ry)}`
        + ` C${f(cx + k * rx)} ${f(cy - ry)} ${f(cx + rx)} ${f(cy - k * ry)} ${f(cx + rx)} ${f(cy)} Z`;
    }
    if (tipo === "triangulo") {
      const topo = Math.min(y0, y1), base = Math.max(y0, y1);
      return `M${f((x0 + x1) / 2)} ${f(topo)} L${f(Math.max(x0, x1))} ${f(base)} L${f(Math.min(x0, x1))} ${f(base)} Z`;
    }
    return `M${f(x0)} ${f(y0)} L${f(x1)} ${f(y0)} L${f(x1)} ${f(y1)} L${f(x0)} ${f(y1)} Z`;
  }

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
  raiz.addEventListener("focusin", (ev) => {
    if (pintando) return;
    if (ev.target.matches(".campo, .texto-livre")) antesDeDigitar = passo();
  });
  raiz.addEventListener("input", (ev) => {
    const c = ev.target.closest(".campo");
    if (c) {
      estado.campos[c.dataset.c] = c.value;
      // a resposta fica com a cor escolhida no momento em que é escrita
      estado.cores ||= {};
      if ((estado.cores[c.dataset.c] || COR_TEXTO_PADRAO) !== corTexto) pintarCorCampo(c, corTexto);
      caber(c);
      avisar(); return;
    }
    const t = ev.target.closest(".texto-livre");
    if (t) { const it = estado.textos.find((x) => x.id === t.dataset.t); if (it) it.t = t.textContent; avisar(); }
  });
  raiz.addEventListener("focusout", (ev) => {
    if (pintando) return; // a página foi redesenhada com o cursor dentro: a pessoa continua no texto
    const t = ev.target.closest(".texto-livre");
    if (t && !t.textContent.trim()) {
      estado.textos = estado.textos.filter((x) => x.id !== t.dataset.t);
      t.remove(); avisar();
    }
    if (antesDeDigitar && antesDeDigitar.s !== snap()) historico.push(antesDeDigitar);
    antesDeDigitar = null;
  });

  // ---------- modo ajustar (professora) ----------
  let ajuste = null;
  let timerCampos = null;
  function mudouCampos(n) {
    clearTimeout(timerCampos);
    timerCampos = setTimeout(() => aoMudarCampos?.(n, porN[n].campos, porN[n].links || []), 500);
  }
  function iniciarAjuste(ev, st, n) {
    const p = porN[n];
    p.links ||= [];
    const rm = ev.target.closest("[data-rm]");
    if (rm) { ev.preventDefault(); p.campos = p.campos.filter((c) => c.id !== rm.dataset.rm); pintarPagina(n); mudouCampos(n); return; }
    const lrm = ev.target.closest("[data-lrm]");
    if (lrm) { ev.preventDefault(); p.links.splice(Number(lrm.dataset.lrm), 1); pintarPagina(n); mudouCampos(n); return; }
    ev.preventDefault();
    try { st.setPointerCapture?.(ev.pointerId); } catch {}
    const f = fracao(ev, st);
    const h = ev.target.closest("[data-h]"), lh = ev.target.closest("[data-lh]");
    const box = ev.target.closest(".campo-edit"), lbox = ev.target.closest(".link-edit");
    if (h) ajuste = { tipo: "tamanho", n, st, c: p.campos.find((c) => c.id === h.dataset.h), f0: f };
    else if (lh) ajuste = { tipo: "tamanho", link: true, n, st, c: p.links[Number(lh.dataset.lh)], f0: f };
    else if (box) { const c = p.campos.find((x) => x.id === box.dataset.c); ajuste = { tipo: "mover", n, st, c, f0: f, x0: c.x, y0: c.y }; }
    else if (lbox) { const c = p.links[Number(lbox.dataset.l)]; ajuste = { tipo: "mover", link: true, n, st, c, f0: f, x0: c.x, y0: c.y }; }
    else if (ajusteTipo === "link") {
      const c = { x: f.x, y: f.y, w: 0.01, h: 0.01, url: "" };
      p.links.push(c);
      ajuste = { tipo: "novo", link: true, n, st, c, f0: f };
    } else {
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
    const el = ajuste.link ? ajuste.st.querySelector(`.link-edit[data-l="${porN[ajuste.n].links.indexOf(c)}"]`) : ajuste.st.querySelector(`.campo-edit[data-c="${c.id}"]`);
    if (el) Object.assign(el.style, { left: c.x * 100 + "%", top: c.y * 100 + "%", width: c.w * 100 + "%", height: c.h * 100 + "%" });
    else pintarPagina(ajuste.n);
  });
  const fimAjuste = async () => {
    if (!ajuste) return;
    const a = ajuste; ajuste = null;
    const p = porN[a.n];
    const mexeu = JSON.stringify(a.c) !== JSON.stringify(a.c0);
    if (a.link) {
      if (a.tipo === "novo" && (a.c.w < 0.015 || a.c.h < 0.012)) { p.links = p.links.filter((x) => x !== a.c); pintarPagina(a.n); return; }
      // link novo (ou clique num link sem arrastar): pergunta o endereço e o texto do botão
      if (a.tipo === "novo" || (a.tipo === "mover" && !mexeu)) {
        pintarPagina(a.n);
        const r = await pedirLink?.({ url: a.c.url, t: a.c.t || "" });
        if (r && r.url) { a.c.url = r.url; if (r.t) a.c.t = r.t; else delete a.c.t; }
        else if (a.tipo === "novo") p.links = p.links.filter((x) => x !== a.c);
        else { pintarPagina(a.n); return; }
        pintarPagina(a.n); mudouCampos(a.n); return;
      }
      pintarPagina(a.n);
      if (mexeu) mudouCampos(a.n);
      return;
    }
    // clique solto no vazio (sem arrastar) não cria campo
    if (a.tipo === "novo" && (a.c.w < 0.015 || a.c.h < 0.012)) p.campos = p.campos.filter((x) => x !== a.c);
    pintarPagina(a.n);
    if (mexeu || a.tipo === "novo") mudouCampos(a.n);
  };
  raiz.addEventListener("pointerup", fimAjuste);
  raiz.addEventListener("pointercancel", fimAjuste);

  // ---------- setinha: selecionar e mover textos, ✓/✗ e traços ----------
  let arrastoObj = null;
  function marcarSelecao(n) {
    const st = stage(n);
    st?.querySelectorAll(".sel").forEach((el) => el.classList.remove("sel"));
    if (!selecionado || selecionado.n !== n || !st) return;
    const sel = selecionado.tipo === "texto" ? `.texto-livre[data-t="${CSS.escape(selecionado.id)}"]`
      : selecionado.tipo === "selo" ? `.selo[data-sl="${CSS.escape(selecionado.id)}"]` : `.tr-hit[data-k="${CSS.escape(selecionado.id)}"]`;
    st.querySelector(sel)?.classList.add("sel");
  }
  function selecionar(s) {
    const antes = selecionado;
    selecionado = s;
    if (antes) marcarSelecao(antes.n);
    if (s) marcarSelecao(s.n);
  }
  /** Desloca todos os pontos de um caminho SVG (só M, L e Q, sempre em pares x y). */
  const deslocar = (d, dx, dy) => { let i = 0; return d.replace(/-?\d+(?:\.\d+)?/g, (m) => (+m + (i++ % 2 ? dy : dx)).toFixed(1)); };
  raiz.addEventListener("pointermove", (ev) => {
    if (!arrastoObj) return;
    const a = arrastoObj, f = fracao(ev, a.st);
    a.dx = f.x - a.f0.x; a.dy = f.y - a.f0.y;
    if (a.tipo === "traco") a.els.forEach((el) => el.setAttribute("transform", `translate(${a.dx * 1000} ${a.dy * altVB(a.n)})`));
    else a.els.forEach((el) => { el.style.translate = `${a.dx * a.st.clientWidth}px ${a.dy * a.st.clientHeight}px`; });
  });
  const fimObj = () => {
    if (!arrastoObj) return;
    const a = arrastoObj; arrastoObj = null;
    if (Math.abs(a.dx) < 0.002 && Math.abs(a.dy) < 0.002) { a.els.forEach((el) => { el.removeAttribute("transform"); el.style.translate = ""; }); return; }
    guardar();
    const lim = (v) => Math.min(Math.max(v, 0), 0.99);
    if (a.tipo === "texto") { const t = estado.textos.find((x) => x.id === a.id); if (t) { t.x = lim(t.x + a.dx); t.y = lim(t.y + a.dy); } }
    else if (a.tipo === "selo") { const t = estado.selos.find((x) => x.id === a.id); if (t) { t.x = lim(t.x + a.dx); t.y = lim(t.y + a.dy); } }
    else { const t = estado.tracos.find((x) => x.id === a.id); if (t) t.d = deslocar(t.d, a.dx * 1000, a.dy * altVB(a.n)); }
    pintarPagina(a.n); avisar();
  };
  raiz.addEventListener("pointerup", fimObj);
  raiz.addEventListener("pointercancel", fimObj);
  // campo de uma linha: Enter não pula linha (a quebra é automática), vai para o próximo campo
  raiz.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter" || !ev.target.classList?.contains("is-linha")) return;
    ev.preventDefault();
    const todos = [...raiz.querySelectorAll(".campo:not([readonly])")];
    todos[todos.indexOf(ev.target) + 1]?.focus();
  });
  // Delete / Backspace apaga o que está selecionado com a setinha
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Delete" && ev.key !== "Backspace") return;
    if (ev.target.closest?.("input, textarea, [contenteditable]") || travada) return;
    if (imgSel && podeImagens) { ev.preventDefault(); apagarImagem(imgSel); return; }
    if (ferramenta !== "mover" || !selecionado) return;
    ev.preventDefault();
    const s = selecionado; selecionado = null;
    guardar();
    if (s.tipo === "texto") estado.textos = estado.textos.filter((t) => t.id !== s.id);
    else if (s.tipo === "selo") estado.selos = estado.selos.filter((t) => t.id !== s.id);
    else estado.tracos = estado.tracos.filter((t) => t.id !== s.id);
    pintarPagina(s.n); avisar();
  });

  // ---------- imagens coladas ----------
  let arrastoImg = null;
  function apagarImagem(id) {
    const im = imagens.find((x) => x.id === id);
    if (!im) return;
    if (imgSel === id) imgSel = null;
    imagens = imagens.filter((x) => x !== im);
    pintarPagina(im.n);
    aoMudarImagem?.("apagar", im);
  }
  function iniciarImagem(ev, st, n, el) {
    const img = imagens.find((x) => x.id === el.dataset.i);
    if (!img || travada) return;
    selecionar(null);
    if (imgSel !== img.id) { imgSel = img.id; pintarPagina(n); }
    ev.preventDefault(); ev.stopPropagation();
    if (ev.target.closest("[data-irm]")) return apagarImagem(img.id);
    try { st.setPointerCapture?.(ev.pointerId); } catch {}
    const f = fracao(ev, st);
    arrastoImg = { img, st, n, el, f0: f, x0: img.x, y0: img.y, w0: img.w, tipo: ev.target.closest("[data-ih]") ? "tamanho" : "mover" };
  }
  raiz.addEventListener("pointermove", (ev) => {
    if (!arrastoImg) return;
    const a = arrastoImg, f = fracao(ev, a.st), im = a.img;
    if (a.tipo === "mover") { im.x = Math.min(Math.max(a.x0 + f.x - a.f0.x, -im.w / 2), 1 - im.w / 2); im.y = Math.min(Math.max(a.y0 + f.y - a.f0.y, 0), 0.98); }
    else im.w = Math.min(Math.max(a.w0 + f.x - a.f0.x, 0.05), 1);
    const p = porN[a.n];
    const caixa = { left: im.x * 100 + "%", top: im.y * 100 + "%", width: im.w * 100 + "%", height: im.w * im.ar * (p.w / p.h) * 100 + "%" };
    a.st.querySelectorAll(`[data-i="${im.id}"]`).forEach((el) => Object.assign(el.style, caixa));
  });
  const fimImagem = () => {
    if (!arrastoImg) return;
    const a = arrastoImg; arrastoImg = null;
    if (a.img.x !== a.x0 || a.img.y !== a.y0 || a.img.w !== a.w0) aoMudarImagem?.("mover", a.img);
  };
  raiz.addEventListener("pointerup", fimImagem);
  raiz.addEventListener("pointercancel", fimImagem);

  // ---------- API ----------
  aplicarClasses();
  pintarTudo();
  return {
    getEstado: () => JSON.parse(snap()),
    setEstado(novo) { estado = { campos: {}, cores: {}, tams: {}, textos: [], tracos: [], selos: [], ...(novo || {}) }; pintarTudo(); },
    /** Imagens vindas do banco (a que está sendo arrastada fica como está). */
    setImagens(lista) {
      const arrastando = arrastoImg?.img;
      imagens = lista.map((im) => (arrastando && im.id === arrastando.id ? arrastando : im));
      const ns = new Set([...lista.map((x) => x.n)]);
      paginas.forEach((p) => { if (ns.has(p.n) || raiz.querySelector(`.lousa-pg[data-n="${p.n}"] .lousa-img`)) { if (!(arrastando && arrastando.n === p.n)) repintar(p.n); } });
    },
    /** Cola uma imagem na página n (centralizada). src = data URL; ar = altura/largura. */
    addImagem(n, src, ar) {
      const p = porN[n];
      let w = 0.5; const hFr = w * ar * (p.w / p.h);
      if (hFr > 0.6) w = 0.6 / (ar * (p.w / p.h));
      const im = { id: rid(), n, x: (1 - w) / 2, y: 0.2, w, ar, src };
      imagens.push(im);
      pintarPagina(n);
      aoMudarImagem?.("novo", im);
      return im;
    },
    /** Tamanho da letra (texto livre) e dos ✓/✗: vale para os próximos e para o texto em que o cursor está. */
    setTamanho(v) {
      tamanho = v;
      const ativo = document.activeElement;
      const el = ativo && raiz.contains(ativo) ? ativo : (ultimoFoco?.isConnected ? ultimoFoco : null);
      if (el?.matches?.(".texto-livre") && raiz.contains(el)) {
        const t = estado.textos.find((x) => x.id === el.dataset.t);
        if (t) { guardar(); t.s = v; el.style.setProperty("--s", v); avisar(); }
      } else if (el?.matches?.(".campo") && raiz.contains(el) && !travada) {
        // A−/A+ com o cursor num campo de resposta muda a letra só daquele campo
        guardar();
        estado.tams ||= {};
        if (v === 1) delete estado.tams[el.dataset.c]; else estado.tams[el.dataset.c] = v;
        el.style.setProperty("--s", v); caber(el); avisar();
      }
    },
    getTamanho: () => tamanho,
    /** Tamanho do texto/campo em que o cursor está (ou o tamanho escolhido para os próximos). */
    tamanhoAtual() {
      const ativo = document.activeElement;
      const el = ativo && raiz.contains(ativo) ? ativo : (ultimoFoco?.isConnected ? ultimoFoco : null);
      if (el?.matches?.(".texto-livre")) return Number(estado.textos.find((x) => x.id === el.dataset.t)?.s) || 1;
      if (el?.matches?.(".campo")) return Number(estado.tams?.[el.dataset.c]) || 1;
      return tamanho;
    },
    raiz,
    /** Troca o que está numa página (mudança vinda do outro lado), sem tirar o cursor de quem está digitando. */
    setPagina(n, parte) {
      const ativo = document.activeElement;
      const st = stage(n);
      const foco = st?.contains(ativo) && ativo.matches(".campo, .texto-livre") ? ativo : null;
      const ids = new Set((porN[n]?.campos || []).map((c) => c.id));
      const antes = recorte(n, ids);
      // texto que a pessoa acabou de abrir e ainda está vazio: só existe aqui, não pode sumir com o que chegou
      const novoVazio = foco?.dataset.t ? estado.textos.find((t) => t.id === foco.dataset.t && !t.t) : null;
      for (const k of Object.keys(estado.campos)) if (ids.has(k)) delete estado.campos[k];
      Object.assign(estado.campos, parte.campos || {});
      estado.cores ||= {};
      for (const k of Object.keys(estado.cores)) if (ids.has(k)) delete estado.cores[k];
      Object.assign(estado.cores, parte.cores || {});
      estado.tams ||= {};
      for (const k of Object.keys(estado.tams)) if (ids.has(k)) delete estado.tams[k];
      Object.assign(estado.tams, parte.tams || {});
      estado.textos = estado.textos.filter((t) => t.n !== n).concat(parte.textos || []);
      estado.tracos = estado.tracos.filter((t) => t.n !== n).concat(parte.tracos || []);
      estado.selos = (estado.selos || []).filter((t) => t.n !== n).concat(parte.selos || []);
      if (novoVazio && !estado.textos.some((t) => t.id === novoVazio.id)) estado.textos.push(novoVazio);
      anotarChegada(antes, recorte(n, ids));
      repintar(n); // (`parte` já junta os dois lados — folhas-api.mesclar —: o que está sendo digitado aqui vem nela)
    },
    setModo(m) { modo = m; aplicarClasses(); pintarTudo(); },
    /** No modo ajustar: o que arrastar desenha — "campo" de resposta ou "link". */
    setAjusteTipo(t) { ajusteTipo = t; raiz.dataset.ajuste = t; },
    setFerramenta(t) {
      ferramenta = t;
      if (t !== "mover") selecionar(null);
      if (imgSel && !["mover", "digitar", "texto"].includes(t)) soltarImagem();
      aplicarClasses();
    },
    setForma(f) { forma = f; },
    setCor(c) { cor = c; },
    /** Cor da parte escrita: vale para o que for escrito agora e para o texto/campo em que o cursor está. */
    setCorTexto(c, aplicar = true) {
      corTexto = c;
      const el = document.activeElement;
      if (!aplicar || !el || !raiz.contains(el) || travada) return;
      if (el.matches(".texto-livre")) {
        const t = estado.textos.find((x) => x.id === el.dataset.t);
        if (t) {
          guardar();
          if (c === COR_TEXTO_PADRAO) delete t.c; else t.c = c;
          el.style.color = c === COR_TEXTO_PADRAO ? "" : c;
          el.classList.toggle("is-branco", c === CORES_TEXTO.branco);
          avisar();
        }
      } else if (el.matches(".campo") && el.value) { guardar(); pintarCorCampo(el, c); avisar(); }
    },
    getCorTexto: () => corTexto,
    setCorMarca(c) { corMarca = c; },
    setTravada(v) { travada = !!v; aplicarClasses(); pintarTudo(); },
    desfazer() {
      // desfaz só o que foi feito aqui: o que o outro lado escreveu depois continua
      const agora = snap();
      let ant;
      while ((ant = historico.pop())) {
        const e = refazerPasso(ant);
        if (JSON.stringify(e) === agora) continue; // esse passo já não muda nada
        estado = e; pintarTudo(); avisar();
        return true;
      }
      return false;
    },
    limparPagina(n) {
      guardar();
      estado.tracos = estado.tracos.filter((t) => t.n !== n);
      estado.textos = estado.textos.filter((t) => t.n !== n);
      estado.selos = estado.selos.filter((t) => t.n !== n);
      porN[n].campos.forEach((c) => { delete estado.campos[c.id]; delete estado.cores?.[c.id]; delete estado.tams?.[c.id]; });
      pintarPagina(n); avisar();
    },
    /** Posição (número que aparece) de uma página e a página de uma posição. */
    posDe: (n) => porN[n]?.pos ?? n,
    nDaPos: (pos) => paginas[pos - 1]?.n ?? null,
    paginaVisivel() {
      // a página que está no meio da tela (ou a mais perto dele, se o meio cair no espaço entre duas)
      const meio = innerHeight / 2;
      let melhor = null, dist = Infinity;
      for (const el of raiz.querySelectorAll(".lousa-pg")) {
        if (!el.getClientRects().length) continue; // página escondida (aluno seguindo a professora)
        const r = el.getBoundingClientRect();
        const d = r.top <= meio && r.bottom >= meio ? 0 : Math.min(Math.abs(r.top - meio), Math.abs(r.bottom - meio));
        if (d < dist) { dist = d; melhor = el; }
      }
      return Number(melhor?.dataset.n || paginas[0]?.n || 1);
    },
  };
}
