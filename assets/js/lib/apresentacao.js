// ============================================================
// APRESENTAÇÃO — o Board em tela cheia, uma página por vez na tela,
// com as mesmas ferramentas (caneta, texto, ✓/✗…) e setas para trocar de página.
// Marcação esperada: #apres (envolve a barra e as páginas), #btn-tela, #btn-sair-tela,
// #pg-ant, #pg-prox, #pg-num.
// ============================================================
export function ligarApresentacao(lousa) {
  const $ = (id) => document.getElementById(id);
  const box = $("apres");
  if (!box || !$("btn-tela")) return;
  let t = null;
  // só as páginas que aparecem (na aula, o aluno que segue a professora vê uma só)
  const paginas = () => [...box.querySelectorAll(".lousa-pg")].filter((x) => x.getClientRects().length);
  const ativa = () => box.classList.contains("is-apresentacao");
  const irPara = (n, suave = true) => {
    const el = box.querySelector(`.lousa-pg[data-n="${n}"]`);
    if (!el) return;
    if (ativa()) { el.scrollIntoView({ behavior: suave ? "smooth" : "auto", block: "start" }); return; }
    // fora da tela cheia a barra de ferramentas fica grudada no topo: a página começa logo abaixo dela
    const bar = box.querySelector(".lousa-bar");
    const alt = (bar && getComputedStyle(bar).position === "sticky" ? bar.getBoundingClientRect().height : 0) + faixaVideo();
    scrollTo({ top: el.getBoundingClientRect().top + scrollY - alt - 10, behavior: suave ? "smooth" : "auto" });
  };
  // celular: o mini player do vídeo fica preso no alto (video-board.js) e ocupa essa altura
  const faixaVideo = () => { const v = box.querySelector(":scope > .video-sobre:not([hidden])"); return v && getComputedStyle(v).position === "sticky" ? v.offsetHeight : 0; };
  // no fim da rolagem, a última página conta como a da tela (ela pode não chegar ao meio)
  const atual = () => {
    const l = paginas();
    if (ativa() && box.scrollTop + box.clientHeight >= box.scrollHeight - 4) return Number(l[l.length - 1]?.dataset.n);
    // a página "da vez" é a primeira que aparece logo abaixo da barra de ferramentas
    const barra = box.querySelector(".lousa-bar")?.getBoundingClientRect().bottom || 0;
    const p = l.find((x) => x.getBoundingClientRect().bottom > Math.max(barra, faixaVideo()) + 60);
    return p ? Number(p.dataset.n) : lousa.paginaVisivel();
  };
  const numero = () => {
    const l = paginas(), n = atual();
    const i = Math.max(0, l.findIndex((x) => Number(x.dataset.n) === n));
    if (document.activeElement !== $("pg-ir")) $("pg-ir").value = String(l[i]?.dataset.pos ?? i + 1);
    const todas = box.querySelectorAll(".lousa-pg"); // total real, mesmo com páginas escondidas
    $("pg-tot").textContent = `/ ${Number(todas[todas.length - 1]?.dataset.pos) || todas.length}`;
    $("pg-ant").disabled = i <= 0;
    $("pg-prox").disabled = i >= l.length - 1;
  };
  const passo = (d) => {
    if (document.body.classList.contains("seguindo")) return; // aula: o aluno segue a professora
    const l = paginas(), n = atual();
    const i = l.findIndex((x) => Number(x.dataset.n) === n);
    const alvo = l[Math.min(Math.max(i + d, 0), l.length - 1)];
    if (alvo) irPara(alvo.dataset.n);
  };

  function entrar() {
    const n = lousa.paginaVisivel();
    box.classList.add("is-apresentacao");
    document.body.classList.add("em-apresentacao");
    if (document.body.classList.contains("aovivo")) window.parent.postMessage({ ispeak: "tela", on: true }, location.origin); // aula ao vivo: a moldura (vídeo + Board) vai para a tela cheia
    else box.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {}); // iPhone não deixa: fica em tela cheia "por dentro" da página
    requestAnimationFrame(() => { irPara(n, false); numero(); });
  }
  function sair() {
    if (!ativa()) return;
    const n = lousa.paginaVisivel();
    box.classList.remove("is-apresentacao");
    document.body.classList.remove("em-apresentacao");
    if (document.body.classList.contains("aovivo")) window.parent.postMessage({ ispeak: "tela", on: false }, location.origin);
    else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    requestAnimationFrame(() => irPara(n, false));
  }

  $("btn-tela").addEventListener("click", entrar);
  addEventListener("message", (e) => { if (e.origin === location.origin && e.data?.ispeak === "tela-saiu") sair(); });
  $("btn-sair-tela").addEventListener("click", sair);
  // digitar a página e apertar Enter (funciona na tela cheia e fora dela)
  const ir = $("pg-ir");
  ir.addEventListener("focus", () => ir.select());
  ir.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { ir.blur(); numero(); return; }
    if (e.key !== "Enter") return;
    e.preventDefault();
    const l = paginas(), n = parseInt(ir.value, 10);
    const alvo = l.find((x) => Number(x.dataset.pos) === n) || (n > 0 ? l[l.length - 1] : null);
    if (alvo) irPara(alvo.dataset.n);
    else toastPagina();
    ir.blur();
    setTimeout(numero, 400);
  });
  ir.addEventListener("blur", () => setTimeout(numero, 50));
  const toastPagina = () => { ir.classList.add("is-erro"); setTimeout(() => ir.classList.remove("is-erro"), 900); };
  addEventListener("scroll", () => { if (!ativa()) { clearTimeout(t); t = setTimeout(numero, 80); } }, { passive: true });
  requestAnimationFrame(numero);
  document.addEventListener("pagina-guia", () => requestAnimationFrame(numero)); // a professora mudou de página
  $("pg-ant").addEventListener("click", () => passo(-1));
  $("pg-prox").addEventListener("click", () => passo(1));
  // Esc do navegador sai da tela cheia: sai do modo apresentação junto
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) sair(); });
  box.addEventListener("scroll", () => { clearTimeout(t); t = setTimeout(numero, 80); }, { passive: true });
  addEventListener("keydown", (e) => {
    if (!ativa() || e.target.closest?.("input, textarea, [contenteditable]")) return;
    if (["ArrowRight", "PageDown", "ArrowDown"].includes(e.key)) { e.preventDefault(); passo(1); }
    else if (["ArrowLeft", "PageUp", "ArrowUp"].includes(e.key)) { e.preventDefault(); passo(-1); }
    else if (e.key === "Escape") sair();
  });
}
