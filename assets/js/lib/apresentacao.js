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
  const paginas = () => [...box.querySelectorAll(".lousa-pg")];
  const ativa = () => box.classList.contains("is-apresentacao");
  const irPara = (n, suave = true) => {
    const el = box.querySelector(`.lousa-pg[data-n="${n}"]`);
    el?.scrollIntoView({ behavior: suave ? "smooth" : "auto", block: "start" });
  };
  // no fim da rolagem, a última página conta como a da tela (ela pode não chegar ao meio)
  const atual = () => {
    const l = paginas();
    if (ativa() && box.scrollTop + box.clientHeight >= box.scrollHeight - 4) return Number(l[l.length - 1]?.dataset.n);
    return lousa.paginaVisivel();
  };
  const numero = () => {
    const l = paginas(), n = atual();
    const i = Math.max(0, l.findIndex((x) => Number(x.dataset.n) === n));
    $("pg-num").textContent = `${i + 1} / ${l.length}`;
    $("pg-ant").disabled = i <= 0;
    $("pg-prox").disabled = i >= l.length - 1;
  };
  const passo = (d) => {
    const l = paginas(), n = atual();
    const i = l.findIndex((x) => Number(x.dataset.n) === n);
    const alvo = l[Math.min(Math.max(i + d, 0), l.length - 1)];
    if (alvo) irPara(alvo.dataset.n);
  };

  function entrar() {
    const n = lousa.paginaVisivel();
    box.classList.add("is-apresentacao");
    document.body.classList.add("em-apresentacao");
    box.requestFullscreen?.({ navigationUI: "hide" }).catch(() => {}); // iPhone não deixa: fica em tela cheia "por dentro" da página
    requestAnimationFrame(() => { irPara(n, false); numero(); });
  }
  function sair() {
    if (!ativa()) return;
    const n = lousa.paginaVisivel();
    box.classList.remove("is-apresentacao");
    document.body.classList.remove("em-apresentacao");
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    requestAnimationFrame(() => irPara(n, false));
  }

  $("btn-tela").addEventListener("click", entrar);
  $("btn-sair-tela").addEventListener("click", sair);
  $("pg-ant").addEventListener("click", () => passo(-1));
  $("pg-prox").addEventListener("click", () => passo(1));
  // Esc do navegador sai da tela cheia: sai do modo apresentação junto
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) sair(); });
  let t = null;
  box.addEventListener("scroll", () => { clearTimeout(t); t = setTimeout(numero, 80); }, { passive: true });
  addEventListener("keydown", (e) => {
    if (!ativa() || e.target.closest?.("input, textarea, [contenteditable]")) return;
    if (["ArrowRight", "PageDown", "ArrowDown"].includes(e.key)) { e.preventDefault(); passo(1); }
    else if (["ArrowLeft", "PageUp", "ArrowUp"].includes(e.key)) { e.preventDefault(); passo(-1); }
    else if (e.key === "Escape") sair();
  });
}
