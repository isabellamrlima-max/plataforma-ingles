// ============================================================
// VÍDEO NO BOARD — vídeos do YouTube tocam dentro do Board.
// Na aula, quem controla é a teacher: play, pause e o ponto do vídeo vão para a tela do aluno,
// que só assiste (os controles ficam bloqueados para ele). Fora da aula, o aluno usa à vontade.
// • Link grande na página → o vídeo toca ali mesmo (.lousa-video, desenhado pela lousa)
// • Link pequeno (botão "▶ Vídeo") → o vídeo abre por cima do Board
// ============================================================
import { ytInfo } from "./lousa.js";

let apiPronta = null;
function carregarApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiPronta ||= new Promise((ok, erro) => {
    const antes = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { antes?.(); ok(window.YT); };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.onerror = () => { apiPronta = null; erro(new Error("Não deu para carregar o YouTube.")); };
    document.head.append(s);
  });
  return apiPronta;
}

const TOCANDO = 1, PAUSADO = 2, FIM = 0, CARREGANDO = 3;

// O YouTube não deixa o site escolher a qualidade: ele decide pelo tamanho do player na tela.
// Então o player é montado no tamanho de um vídeo 480p e ampliado até encher a caixa → bem menos peso para o computador.
const LARGURA_480 = 848, LARGURA_MIN = 400, ALTURA_MIN = 200; // (abaixo disso os botões do YouTube não cabem)
export function escala480(w, h, dpr = 1) {
  const s = Math.min(w / Math.max(LARGURA_480 / (dpr || 1), LARGURA_MIN), h / ALTURA_MIN);
  return s > 1.05 ? s : 1; // caixa pequena (celular): fica como está
}
function player480(caixa) {
  const w = caixa.clientWidth, h = caixa.clientHeight;
  if (!w || !h) return;
  const s = escala480(w, h, window.devicePixelRatio);
  caixa.classList.toggle("lv-menor", s > 1);
  caixa.style.setProperty("--lv-w", `${(w / s).toFixed(2)}px`);
  caixa.style.setProperty("--lv-h", `${(h / s).toFixed(2)}px`);
  caixa.style.setProperty("--lv-s", s.toFixed(4));
}
const medidor = typeof ResizeObserver === "undefined" ? null : new ResizeObserver((l) => l.forEach((x) => player480(x.target)));

/**
 * opcoes:
 *  prof            — quem está usando é a teacher
 *  emAula()        — a aula está acontecendo (para o aluno: a teacher está com o Board aberto agora)
 *  marcar(estado)  — teacher: grava { k, estado, t } (o aluno acompanha)
 *  ouvir(cb)       — aluno: avisa a cada mudança da teacher
 *  aoTocar(sim)    — aula ao vivo: o vídeo está tocando (ou parou) neste aparelho → a chamada fica leve
 */
export function ligarVideosBoard(raiz, { prof = false, emAula = () => false, marcar = null, ouvir = null, aoTocar = null } = {}) {
  const players = new Map(); // k → { p: YT.Player, el, pronto }
  let ultimo = null;         // último estado vindo da teacher (aluno)
  const urlDe = (k) => {
    const el = raiz.querySelector(`[data-vk="${CSS.escape(k)}"]`);
    return el?.dataset.url || el?.getAttribute("href") || "";
  };
  const travado = () => !prof && emAula();

  // ---------- criar o player ----------
  function criar(k, caixa, { tocar = false } = {}) {
    const ja = players.get(k);
    if (ja && caixa.contains(ja.el)) return Promise.resolve(ja);
    const info = ytInfo(urlDe(k) || caixa.dataset.url || "");
    if (!info) return Promise.reject(new Error("Link de vídeo inválido."));
    caixa.querySelector(".lv-capa")?.remove();
    const alvo = document.createElement("div");
    alvo.className = "lv-player";
    caixa.prepend(alvo);
    const trava = document.createElement("div");
    trava.className = "lv-trava";
    trava.innerHTML = `<span>A teacher controla o vídeo</span>`;
    caixa.append(trava);
    const reg = { p: null, el: caixa.querySelector(".lv-player"), caixa, pronto: false, k };
    players.set(k, reg);
    pintarTrava();
    player480(caixa); medidor?.observe(caixa); // antes de carregar: o YouTube já começa na qualidade certa
    return carregarApi().then((YT) => new Promise((ok) => {
      reg.p = new YT.Player(alvo, {
        videoId: info.id,
        width: "100%", height: "100%",
        playerVars: { rel: 0, modestbranding: 1, playsinline: 1, cc_load_policy: 0, start: info.inicio || 0, autoplay: tocar ? 1 : 0, origin: location.origin },
        events: {
          onReady: () => { reg.pronto = true; reg.el = caixa.querySelector("iframe") || reg.el; ok(reg); if (!prof && ultimo?.k === k) aplicar(ultimo); },
          onStateChange: (e) => mudouEstado(reg, e.data),
          onError: () => {
            // o dono do vídeo não deixa tocar fora do YouTube: abre o link normal
            caixa.innerHTML = `<a class="lv-fora" href="${urlDe(k) || "#"}" target="_blank" rel="noopener">▶ Abrir o vídeo no YouTube</a>`;
            players.delete(k);
            verTocando();
          },
        },
      });
    }));
  }

  // ---------- teacher: o que ela faz vai para o aluno ----------
  let relogio = null;
  function mudouEstado(reg, st) {
    reg.tocando = st === TOCANDO || (st === CARREGANDO && !!reg.tocando);
    verTocando();
    if (prof) {
      if (!marcar || !emAula()) return;
      if (st === TOCANDO) enviar(reg, "play");
      else if (st === PAUSADO || st === FIM) enviar(reg, "pause");
      clearInterval(relogio);
      // pular para outro ponto do vídeo (com ele tocando ou parado) também vai para o aluno
      relogio = setInterval(() => {
        if (!reg.pronto || !emAula()) return;
        const t = reg.p.getCurrentTime?.() || 0, s = reg.p.getPlayerState?.();
        const esperado = reg.env ? reg.env.t + (reg.env.estado === "play" ? (Date.now() - reg.env.quando) / 1000 : 0) : t;
        if (Math.abs(t - esperado) > 2.5 || legendaDe(reg) !== (reg.env?.cc ?? "")) enviar(reg, s === TOCANDO ? "play" : "pause");
      }, 1000);
    } else if (travado() && ultimo?.k === reg.k && Date.now() > (reg.ignorarAte || 0)) {
      // o aluno não deve conseguir mexer; se o vídeo parou/andou por conta própria, volta ao da teacher
      if ((st === PAUSADO && ultimo.estado === "play") || (st === TOCANDO && ultimo.estado === "pause")) setTimeout(() => aplicar(ultimo), 300);
    }
    if (!prof && st === TOCANDO) reg.caixa.classList.remove("precisa-toque");
  }
  function enviar(reg, estado) {
    const t = reg.p.getCurrentTime?.() || 0, cc = legendaDe(reg);
    reg.env = { t, estado, quando: Date.now(), cc };
    marcar?.({ k: reg.k, estado, t, cc }).catch?.(() => {});
  }
  // legenda: a teacher liga/desliga (e escolhe o idioma) no próprio vídeo — o aluno vê igual
  function legendaDe(reg) {
    try { const tr = reg.p.getOption?.("captions", "track"); return tr && tr.languageCode ? String(tr.languageCode).slice(0, 10) : ""; } catch { return ""; }
  }
  function aplicarLegenda(reg, cc) {
    if (cc === undefined || legendaDe(reg) === cc) return;
    try {
      if (cc) { reg.p.loadModule?.("captions"); reg.p.setOption?.("captions", "track", { languageCode: cc }); }
      else { reg.p.setOption?.("captions", "track", {}); reg.p.unloadModule?.("captions"); }
    } catch {}
  }

  // ---------- aluno: segue a teacher ----------
  function aplicar(s) {
    if (!s || !travado()) return;
    if (s.estado === "fechado") { fecharSobre(); players.forEach((r) => r.pronto && r.p.pauseVideo?.()); return; }
    let reg = players.get(s.k);
    if (!reg || !document.contains(reg.caixa)) {
      const inline = raiz.querySelector(`.lousa-video[data-vk="${CSS.escape(s.k)}"]`);
      const caixa = inline || abrirSobre(s.k);
      if (!caixa) return;
      criar(s.k, caixa).then(() => aplicar(s)).catch(() => {});
      return;
    }
    if (!reg.pronto) return; // onReady chama de novo
    if (!raiz.querySelector(`.lousa-video[data-vk="${CSS.escape(s.k)}"]`) && !sobre?.open) abrirSobre(s.k);
    const passou = s.estado === "play" ? Math.min(Math.max((Date.now() - new Date(s.em).getTime()) / 1000, 0), 15) : 0;
    const alvo = s.t + passou;
    const agora = reg.p.getCurrentTime?.() || 0;
    reg.ignorarAte = Date.now() + 1500;
    if (Math.abs(agora - alvo) > 1.5) reg.p.seekTo(alvo, true);
    if (s.estado === "play") {
      reg.p.playVideo();
      // celular pode bloquear o som sem um toque: aparece "Toque para assistir"
      setTimeout(() => { if (ultimo === s && reg.p.getPlayerState?.() !== TOCANDO && reg.p.getPlayerState?.() !== CARREGANDO) reg.caixa.classList.add("precisa-toque"); }, 2500);
    } else reg.p.pauseVideo();
    aplicarLegenda(reg, s.cc);
  }

  // ---------- vídeo por cima do Board (link pequeno) ----------
  let sobre = null;
  function abrirSobre(k) {
    if (!sobre) {
      sobre = document.createElement("dialog");
      sobre.className = "video-sobre";
      sobre.innerHTML = `<div class="vs-topo"><b>▶ Vídeo</b><button type="button" class="vs-x" aria-label="Fechar vídeo">×</button></div><div class="vs-caixa lousa-video"></div>`;
      document.body.append(sobre);
      sobre.querySelector(".vs-x").addEventListener("click", () => fecharSobre(true));
      sobre.addEventListener("cancel", (e) => { if (travado()) e.preventDefault(); else fecharSobre(true); });
    }
    const caixa = sobre.querySelector(".vs-caixa");
    if (caixa.dataset.vk !== k) {
      const velho = players.get(caixa.dataset.vk);
      if (velho) { try { velho.p?.destroy?.(); } catch {} players.delete(caixa.dataset.vk); }
      caixa.innerHTML = ""; caixa.dataset.vk = k; caixa.dataset.url = urlDe(k);
    }
    if (!sobre.open) sobre.showModal();
    pintarTrava();
    return caixa;
  }
  function fecharSobre(pelaPessoa = false) {
    if (!sobre?.open) return;
    const k = sobre.querySelector(".vs-caixa").dataset.vk;
    const reg = players.get(k);
    try { reg?.p?.pauseVideo?.(); } catch {}
    sobre.close();
    if (pelaPessoa && prof && marcar && emAula() && reg?.pronto) { reg.env = null; marcar({ k, estado: "fechado", t: reg.p.getCurrentTime?.() || 0 }).catch?.(() => {}); }
  }

  // ---------- toques ----------
  raiz.addEventListener("click", (e) => {
    const capa = e.target.closest(".lv-capa");
    if (capa) {
      const caixa = capa.closest(".lousa-video");
      if (travado()) return; // na aula, quem começa é a teacher
      e.preventDefault();
      criar(caixa.dataset.vk, caixa, { tocar: true }).catch(() => {});
      return;
    }
    const link = e.target.closest("a.lousa-link[data-vk]");
    if (link) {
      e.preventDefault();
      if (travado()) return;
      const k = link.dataset.vk;
      const caixa = abrirSobre(k);
      criar(k, caixa, { tocar: true }).then((reg) => { if (prof && marcar && emAula()) enviar(reg, "pause"); }).catch(() => window.open(link.href, "_blank", "noopener"));
    }
  });
  // celular sem som automático: o toque do aluno dá o play (e volta a seguir a teacher)
  document.addEventListener("click", (e) => {
    const caixa = e.target.closest(".lousa-video.precisa-toque, .vs-caixa.precisa-toque");
    if (!caixa) return;
    const reg = players.get(caixa.dataset.vk);
    caixa.classList.remove("precisa-toque");
    if (reg?.pronto) { reg.p.playVideo(); setTimeout(() => aplicar(ultimo), 600); }
  }, true);

  // ---------- trava do aluno ----------
  function pintarTrava() {
    const t = travado();
    document.querySelectorAll(".lousa-video, .vs-caixa").forEach((c) => c.classList.toggle("is-travado", t));
    sobre?.classList.toggle("is-travado", t);
  }
  setInterval(() => { pintarTrava(); verTocando(true); }, 3000);

  // ---------- chamada mais leve enquanto o vídeo toca ----------
  // avisa na hora que começa e que para; enquanto toca, repete a cada 3 s (a chamada volta ao normal se o Board sumir)
  let tocava = false;
  function verTocando(repetir = false) {
    if (!aoTocar) return;
    const toca = [...players.values()].some((r) => r.tocando && document.contains(r.caixa));
    if (toca !== tocava || (toca && repetir)) aoTocar(toca);
    tocava = toca;
  }

  if (!prof && ouvir) {
    ouvir((s) => {
      ultimo = s;
      if (s && Date.now() - new Date(s.em).getTime() > 3 * 3600e3) return; // de outra aula
      aplicar(s);
    });
  }
  // páginas redesenhadas (vídeo trocado/novo): reaplica o estado da teacher
  raiz.addEventListener("videos-pintados", () => { pintarTrava(); if (ultimo) setTimeout(() => aplicar(ultimo), 50); });

  return { fecharSobre, aplicar: () => aplicar(ultimo) };
}
