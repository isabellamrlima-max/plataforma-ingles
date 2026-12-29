// ============================================================
// VÍDEO NO BOARD — vídeos do YouTube tocam dentro do Board.
// Na aula, quem controla é a teacher: play, pause e o ponto do vídeo vão para a tela do aluno,
// que só assiste (os controles ficam bloqueados para ele). Fora da aula, o aluno usa à vontade.
// • Link grande na página → o vídeo toca ali mesmo (.lousa-video, desenhado pela lousa)
// • Link pequeno (botão "▶ Vídeo") → o vídeo abre num mini player flutuante, com o Board livre embaixo
// ============================================================
import { ytInfo } from "./lousa.js";

const ESPERA = 12000; // quanto esperar o YouTube antes de oferecer "Tentar de novo"
let apiPronta = null;
function carregarApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiPronta ||= new Promise((ok, erro) => {
    const s = document.createElement("script");
    let fim = null;
    // não carregou (sem rede, bloqueado): limpa tudo, para a próxima tentativa começar do zero sem reabrir o app
    const falhou = () => {
      clearTimeout(fim); s.remove(); apiPronta = null;
      if (!window.YT?.Player) window.YT = undefined; // meio carregado: o YouTube não tentaria de novo
      erro(new Error("Não deu para carregar o YouTube."));
    };
    window.onYouTubeIframeAPIReady = () => { clearTimeout(fim); ok(window.YT); };
    s.src = "https://www.youtube.com/iframe_api";
    s.onerror = falhou;
    fim = setTimeout(falhou, ESPERA);
    document.head.append(s);
  });
  return apiPronta;
}

const REENVIAR = 20000; // teacher: enquanto o vídeo toca, repete o ponto em que está (quem chegou depois ou ficou para trás se acerta)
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
    caixa.querySelector(".lv-falha")?.remove();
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
    let demora = 0;
    const vigiar = () => { demora = setTimeout(() => {
      if (reg.pronto || players.get(k) !== reg) return;
      if (document.hidden) vigiar(); else avisarFalha(reg); // aba escondida: o navegador segura o vídeo até ela aparecer
    }, ESPERA + 500); };
    vigiar();
    return carregarApi().catch((err) => { clearTimeout(demora); if (players.get(k) === reg) avisarFalha(reg); throw err; }).then((YT) => new Promise((ok) => {
      if (players.get(k) !== reg) return; // já recomeçou por outro lado
      reg.p = new YT.Player(alvo, {
        videoId: info.id,
        width: "100%", height: "100%",
        playerVars: { rel: 0, modestbranding: 1, playsinline: 1, cc_load_policy: 0, start: info.inicio || 0, autoplay: tocar ? 1 : 0, origin: location.origin },
        events: {
          onReady: () => { clearTimeout(demora); caixa.querySelector(".lv-falha")?.remove(); reg.pronto = true; reg.el = caixa.querySelector("iframe") || reg.el; ok(reg); if (!prof && ultimo?.k === k) aplicar(ultimo); },
          onStateChange: (e) => mudouEstado(reg, e.data),
          onError: () => {
            clearTimeout(demora);
            // o dono do vídeo não deixa tocar fora do YouTube: abre o link normal
            caixa.innerHTML = `<a class="lv-fora" href="${urlDe(k) || "#"}" target="_blank" rel="noopener">▶ Abrir o vídeo no YouTube</a>`;
            players.delete(k);
            verTocando();
          },
        },
      });
    }));
  }

  // o YouTube não respondeu: em vez de uma caixa preta, um botão para tentar outra vez (se ele chegar atrasado, o aviso some)
  function avisarFalha(reg) {
    const { caixa } = reg;
    if (!document.contains(caixa) || caixa.querySelector(".lv-falha")) return;
    const d = document.createElement("div");
    d.className = "lv-falha";
    d.innerHTML = `<b>O vídeo não carregou</b><button type="button" data-lv-de-novo>Tentar de novo</button><a target="_blank" rel="noopener">Abrir no YouTube</a>`;
    d.querySelector("a").href = urlDe(reg.k) || caixa.dataset.url || "#";
    caixa.append(d);
  }
  function deNovo(caixa) {
    const k = caixa.dataset.vk, reg = players.get(k);
    try { reg?.p?.destroy?.(); } catch {}
    players.delete(k);
    caixa.innerHTML = `<button type="button" class="lv-capa" style="background-image:url('https://i.ytimg.com/vi/${ytInfo(urlDe(k) || caixa.dataset.url || "")?.id || ""}/hqdefault.jpg')" aria-label="Assistir ao vídeo"><span class="lv-play" aria-hidden="true"></span></button>`;
    if (travado()) { aplicar(ultimo); return; }
    criar(k, caixa, { tocar: true }).catch(() => {});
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
        const velho = s === TOCANDO && Date.now() - (reg.env?.quando || 0) > REENVIAR;
        if (velho || Math.abs(t - esperado) > 2.5 || legendaDe(reg) !== (reg.env?.cc ?? "")) enviar(reg, s === TOCANDO ? "play" : "pause");
      }, 1000);
    } else if (travado() && ultimo?.k === reg.k && Date.now() > (reg.ignorarAte || 0)) {
      // o aluno não deve conseguir mexer; se o vídeo parou/andou por conta própria, volta ao da teacher
      if ((st === PAUSADO && ultimo.estado === "play") || (st === TOCANDO && ultimo.estado === "pause")) setTimeout(() => aplicar(ultimo), 300);
    }
    if (!prof && st === TOCANDO) {
      reg.caixa.classList.remove("precisa-toque");
      if (travado() && ultimo?.k === reg.k) setTimeout(() => acertar(reg, 2.5), 400); // começou depois da teacher (aba escondida, internet lenta): vai para o ponto dela
    }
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
  // em que ponto a teacher está agora
  function pontoDaTeacher(s) {
    if (s.estado !== "play") return s.t;
    // chegou com a página aberta: conta desde que chegou (não depende do relógio deste aparelho); senão, desde que ela enviou
    const passou = Math.max((Date.now() - (s.chegou || new Date(s.em).getTime())) / 1000, 0);
    const dur = players.get(s.k)?.p?.getDuration?.() || 0;
    return dur > 1 ? Math.min(s.t + passou, dur - 0.5) : s.t + passou;
  }
  function acertar(reg, folga) {
    if (!travado() || document.hidden || ultimo?.k !== reg.k || ultimo.estado !== "play" || !reg.pronto) return;
    if (reg.p.getPlayerState?.() !== TOCANDO || Date.now() < (reg.acertou || 0) + 8000) return; // um acerto de cada vez: internet lenta não fica pulando
    const alvo = pontoDaTeacher(ultimo);
    if (Math.abs((reg.p.getCurrentTime?.() || 0) - alvo) <= folga) return;
    reg.acertou = Date.now(); reg.ignorarAte = Date.now() + 1500;
    reg.p.seekTo(alvo, true);
  }
  function aplicar(s) {
    if (!s || !travado()) return;
    players.forEach((r) => { if (r.k !== s.k && r.tocando) r.p.pauseVideo?.(); }); // a teacher passou para outro vídeo
    if (s.estado === "fechado") { fecharSobre(); players.forEach((r) => r.pronto && r.p.pauseVideo?.()); return; }
    let reg = players.get(s.k);
    if (!reg || !document.contains(reg.caixa)) {
      // só abre sozinho quando está tocando: um vídeo parado (de antes, ou que a teacher já deixou) não aparece na tela do aluno
      if (s.estado !== "play" || Date.now() - new Date(s.em).getTime() > 30 * 60e3) return;
      const inline = raiz.querySelector(`.lousa-video[data-vk="${CSS.escape(s.k)}"]`);
      const caixa = inline || abrirSobre(s.k);
      if (!caixa) return;
      criar(s.k, caixa).then(() => aplicar(s)).catch(() => {});
      return;
    }
    if (!reg.pronto) return; // onReady chama de novo
    if (!raiz.querySelector(`.lousa-video[data-vk="${CSS.escape(s.k)}"]`) && !aberto()) { if (s.estado !== "play") return; abrirSobre(s.k); }
    const alvo = pontoDaTeacher(s);
    const agora = reg.p.getCurrentTime?.() || 0;
    reg.ignorarAte = Date.now() + 1500;
    if (Math.abs(agora - alvo) > 1.5) { reg.acertou = Date.now(); reg.p.seekTo(alvo, true); }
    if (s.estado === "play") {
      reg.p.playVideo();
      // celular pode bloquear o som sem um toque: aparece "Toque para assistir"
      setTimeout(() => { if (ultimo === s && !document.hidden && reg.p.getPlayerState?.() !== TOCANDO && reg.p.getPlayerState?.() !== CARREGANDO) reg.caixa.classList.add("precisa-toque"); }, 2500);
    } else reg.p.pauseVideo();
    aplicarLegenda(reg, s.cc);
  }

  // ---------- mini player (link pequeno) ----------
  // Flutua num canto e não trava a página: dá para ouvir e responder ao mesmo tempo. Arrasta pelo topo; "Ampliar" quando a imagem importa.
  // Em tela estreita (celular) fica preso no alto do Board e as questões rolam embaixo (app.css).
  let sobre = null;
  const aberto = () => !!sobre && !sobre.hidden;
  const KPOS = "ispeak-mini-video", SETAS = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">`;
  const ICO = { ampliar: `${SETAS}<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/></svg>`, reduzir: `${SETAS}<path d="M20 10h-6V4M14 10l7-7M4 14h6v6M10 14l-7 7"/></svg>` };
  function ampliar(sim) {
    sobre.classList.toggle("is-amplo", sim);
    const b = sobre.querySelector(".vs-tam");
    b.innerHTML = `${sim ? ICO.reduzir : ICO.ampliar}<span>${sim ? "Reduzir" : "Ampliar"}</span>`;
    b.setAttribute("aria-label", sim ? "Voltar o vídeo ao tamanho pequeno" : "Ampliar o vídeo");
  }
  /** Onde o mini player fica (distância da direita e de baixo), sempre inteiro dentro da tela. */
  function posicionar(dir, baixo) {
    const max = (v, m) => Math.min(Math.max(v, 8), Math.max(m, 8));
    sobre.style.setProperty("--mv-r", `${Math.round(max(dir, innerWidth - sobre.offsetWidth - 8))}px`);
    sobre.style.setProperty("--mv-b", `${Math.round(max(baixo, innerHeight - sobre.offsetHeight - 8))}px`);
  }
  const lerPos = () => { try { const p = JSON.parse(localStorage.getItem(KPOS)); if (Number.isFinite(p?.r) && Number.isFinite(p?.b)) return p; } catch {} return { r: 16, b: 16 }; };
  function ligarArrasto() {
    const topo = sobre.querySelector(".vs-topo");
    let a = null;
    topo.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button") || sobre.classList.contains("is-amplo") || getComputedStyle(sobre).position !== "fixed") return;
      e.preventDefault(); // não tira o cursor do campo em que a pessoa está escrevendo
      const r = sobre.getBoundingClientRect();
      a = { x: e.clientX, y: e.clientY, r: innerWidth - r.right, b: innerHeight - r.bottom };
      topo.setPointerCapture(e.pointerId); sobre.classList.add("is-arrastando");
    });
    topo.addEventListener("pointermove", (e) => { if (a) posicionar(a.r - (e.clientX - a.x), a.b - (e.clientY - a.y)); });
    const fim = () => {
      if (!a) return;
      a = null; sobre.classList.remove("is-arrastando");
      const r = sobre.getBoundingClientRect();
      try { localStorage.setItem(KPOS, JSON.stringify({ r: Math.round(innerWidth - r.right), b: Math.round(innerHeight - r.bottom) })); } catch {}
    };
    topo.addEventListener("pointerup", fim); topo.addEventListener("pointercancel", fim);
    const caber = () => { if (aberto() && !a) { const p = lerPos(); posicionar(p.r, p.b); } };
    addEventListener("resize", caber);
    return caber;
  }
  let caber = null;
  function abrirSobre(k) {
    if (!sobre) {
      sobre = document.createElement("section");
      sobre.className = "video-sobre"; sobre.hidden = true;
      sobre.setAttribute("aria-label", "Vídeo do Board");
      sobre.innerHTML = `<div class="vs-topo" title="Arraste para mudar de lugar"><b>▶ Vídeo</b><button type="button" class="vs-tam"></button><button type="button" class="vs-x" aria-label="Fechar vídeo">×</button></div><div class="vs-caixa lousa-video"></div>`;
      (raiz.closest(".apresentacao") || document.body).prepend(sobre); // dentro do Board: aparece também na tela cheia
      sobre.querySelector(".vs-x").addEventListener("click", () => fecharSobre(true));
      sobre.querySelectorAll("button").forEach((b) => b.addEventListener("pointerdown", (e) => e.preventDefault())); // o cursor continua no campo
      sobre.querySelector(".vs-tam").addEventListener("click", () => { ampliar(!sobre.classList.contains("is-amplo")); caber(); });
      document.addEventListener("keydown", (e) => { if (e.key === "Escape" && aberto() && sobre.classList.contains("is-amplo")) { ampliar(false); caber(); } });
      caber = ligarArrasto();
    }
    const caixa = sobre.querySelector(".vs-caixa");
    if (caixa.dataset.vk !== k) {
      const velho = players.get(caixa.dataset.vk);
      if (velho) { try { velho.p?.destroy?.(); } catch {} players.delete(caixa.dataset.vk); }
      caixa.innerHTML = ""; caixa.dataset.vk = k; caixa.dataset.url = urlDe(k);
    }
    if (!aberto()) { ampliar(false); sobre.hidden = false; caber(); }
    pintarTrava();
    return caixa;
  }
  function fecharSobre(pelaPessoa = false) {
    if (!aberto()) return;
    const k = sobre.querySelector(".vs-caixa").dataset.vk;
    const reg = players.get(k);
    try { reg?.p?.pauseVideo?.(); } catch {}
    sobre.hidden = true;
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
      criar(k, caixa, { tocar: true }).then((reg) => { if (prof && marcar && emAula()) enviar(reg, reg.p.getPlayerState?.() === TOCANDO ? "play" : "pause"); }).catch(() => {}); // falhou: a própria caixa oferece "Tentar de novo" e "Abrir no YouTube"
    }
  });
  document.addEventListener("click", (e) => { const b = e.target.closest("[data-lv-de-novo]"); if (b) deNovo(b.closest(".lousa-video")); }); // (o mini player fica fora das páginas)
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
  setInterval(() => { pintarTrava(); verTocando(true); if (!prof) players.forEach((x) => acertar(x, 4)); }, 3000);
  // o aluno voltou para o Board (estava em outra aba, ou a tela apagou): continua de onde a teacher está
  if (!prof) document.addEventListener("visibilitychange", () => { if (!document.hidden && ultimo) setTimeout(() => aplicar(ultimo), 150); });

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
    const abriu = Date.now();
    ouvir((s) => {
      if (s && Date.now() - abriu > 5000) s.chegou = Date.now(); // (o que vem ao abrir a página pode ser de antes)
      ultimo = s;
      if (s && Date.now() - new Date(s.em).getTime() > 3 * 3600e3) return; // de outra aula
      aplicar(s);
    });
  }
  // teacher saiu do Board com um vídeo aberto: fecha para o aluno também
  if (prof && marcar) addEventListener("pagehide", () => {
    const r = [...players.values()].find((x) => x.env && x.env.estado !== "fechado" && document.contains(x.caixa) && x.caixa.clientWidth);
    if (r && emAula()) marcar({ k: r.k, estado: "fechado", t: r.env.t })?.catch?.(() => {});
  });
  // abriu um documento por cima do Board (documento.js): o vídeo que estava tocando para
  raiz.addEventListener("documento-abriu", () => players.forEach((r) => { if (r.tocando) r.p.pauseVideo?.(); }));
  // páginas redesenhadas (vídeo trocado/novo): reaplica o estado da teacher
  raiz.addEventListener("videos-pintados", () => { pintarTrava(); if (ultimo) setTimeout(() => aplicar(ultimo), 50); });

  return { fecharSobre, aplicar: () => aplicar(ultimo) };
}
