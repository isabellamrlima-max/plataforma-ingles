// ============================================================
// VÍDEO DA AULA (Daily) — em teste: só a teacher e os alunos liberados no servidor.
// Botão "Vídeo da aula" no Board; abre uma janelinha flutuante (arrastável,
// minimizável) que continua visível na tela cheia do Board.
// ============================================================
import { chamarFuncao } from "./firebase.js";
import { toast } from "./core.js";

const KOK = "ispeak-video-ok";
const ERROS = {
  "functions/permission-denied": "O vídeo ainda está em teste e não está liberado para esta conta.",
  "functions/failed-precondition": "O vídeo abre no dia da aula.",
  "functions/unavailable": "Não foi possível abrir a sala de vídeo agora. Tente de novo.",
  "functions/unauthenticated": "Entre no app de novo e tente outra vez.",
};

async function liberado() {
  // guarda só o "sim" (um "não" antigo não pode esconder o botão depois de liberar)
  try { if (sessionStorage.getItem(KOK) === "1") return true; } catch {}
  let ok = false;
  for (let i = 0; i < 2 && !ok; i++) {
    try { ok = !!(await chamarFuncao("videoLiberado")).ok; break; } catch { await new Promise((r) => setTimeout(r, 1500)); }
  }
  try { if (ok) sessionStorage.setItem(KOK, "1"); } catch {}
  return ok;
}

/** Mostra o botão no Board, se a pessoa está no teste. */
export async function instalarVideo(folha, { prof = false, hoje = "" } = {}) {
  if (!folha || folha.concluida || folha.importado) return;
  // aluno: no dia da aula, ou quando a teacher está com este Board aberto agora (aula que passou da meia-noite, remarcada…)
  if (!prof && folha.data !== hoje) {
    const { ouvirPresenca } = await import("./folhas-api.js");
    let parar = null, feito = false;
    parar = await ouvirPresenca(folha.id, (pr) => {
      const recente = pr?.ativo && Date.now() - new Date(pr.em).getTime() < 15 * 60e3;
      if (recente && !feito) { feito = true; parar?.(); mostrarBotao(folha, { prof }); }
    }, "professora");
    return;
  }
  return mostrarBotao(folha, { prof });
}

async function mostrarBotao(folha, { prof = false } = {}) {
  if (!(await liberado())) return;
  const box = document.getElementById("status-box");
  if (!box || document.getElementById("btn-video")) return;
  const b = document.createElement("button");
  b.type = "button"; b.id = "btn-video"; b.className = "btn-video";
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h8A2.5 2.5 0 0 1 16 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-8A2.5 2.5 0 0 1 3 16.5zM16 10l5-3v10l-5-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>Vídeo da aula <small>teste</small>`;
  box.prepend(b);
  b.addEventListener("click", async () => {
    if (document.getElementById("video-dock")) { abrir(); return; }
    b.disabled = true; const txt = b.innerHTML; b.innerHTML = `<span class="spin"></span>Abrindo a sala…`;
    try {
      const r = await chamarFuncao("entrarNaAula", { folha: folha.id });
      montar(r.url, { prof, folha: folha.id });
    } catch (err) { toast(ERROS[err?.code] || err?.message || "Não foi possível abrir o vídeo."); }
    b.disabled = false; b.innerHTML = txt;
  });
}

function abrir() {
  const d = document.getElementById("video-dock");
  if (d) { d.classList.remove("is-min"); caber(d); }
}

const KPOS = "ispeak-video-dock"; // tamanho e lugar escolhidos (por aparelho)
const lerPos = () => { try { return JSON.parse(localStorage.getItem(KPOS)) || {}; } catch { return {}; } };
const salvarPos = (d) => {
  try {
    localStorage.setItem(KPOS, JSON.stringify({ grande: d.classList.contains("is-grande"),
      left: d.style.left || "", top: d.style.top || "" }));
  } catch {}
};

// cores do app na tela do Daily
export const TEMA = { colors: {
  accent: "#1e1b1b", accentText: "#f5f1eb", background: "#fbf9f5", backgroundAccent: "#f6e5e1",
  baseText: "#1e1b1b", border: "#e5ded5", mainAreaBg: "#2b2626", mainAreaBgAccent: "#3a3433",
  mainAreaText: "#f5f1eb", supportiveText: "#7d746d",
} };
const DAILY_JS = "../vendor/daily-iframe.js"; // biblioteca oficial do Daily, guardada no próprio site

/**
 * Liga a chamada dentro de `caixa`. Com a biblioteca do Daily: cores do app e o aviso de saída
 * (teacher saiu → encerra para todos; aluno: sai junto). Sem ela (bloqueada): um quadro simples.
 * aoFim() é chamado quando a chamada termina para quem está aqui.
 */
export async function ligarChamada(caixa, url, { prof = false, folha = "", aoFim = () => {} } = {}) {
  const u = new URL(url);
  const token = u.searchParams.get("t") || undefined;
  u.searchParams.delete("t");
  let D = null;
  try { D = (await import(DAILY_JS)).default; } catch {}
  if (!D) {
    caixa.innerHTML = `<iframe class="vd-frame" src="${url.replace(/"/g, "&quot;")}" title="Vídeo da aula"
      allow="camera; microphone; fullscreen; speaker; display-capture; autoplay; clipboard-write"></iframe>`;
    return { sair: async () => { if (prof) await encerrar(folha); caixa.innerHTML = ""; aoFim(); }, soltar: async () => { caixa.innerHTML = ""; } };
  }
  const call = D.createFrame(caixa, {
    showLeaveButton: true, showFullscreenButton: true, lang: "pt-BR", theme: TEMA,
    iframeStyle: { width: "100%", height: "100%", border: "0", display: "block", background: "#2b2626" },
  });
  call.iframe().classList.add("vd-frame");
  let acabou = false, soltando = false;
  const fim = async (porTeacher = false) => {
    if (acabou) return; acabou = true;
    if (prof && !soltando) await encerrar(folha);
    else if (porTeacher) toast("A teacher encerrou a aula.");
    try { await call.destroy(); } catch {}
    aoFim();
  };
  call.on("left-meeting", () => fim());
  // aluno: a teacher (dona da sala) saiu e não voltou em 20 s (ex.: não foi só a internet) → sai junto.
  // Quando ela encerra de propósito, a sala é apagada e o Daily já tira todo mundo na hora.
  if (!prof) call.on("participant-left", (e) => {
    if (!e?.participant?.owner) return;
    setTimeout(() => {
      const temTeacher = Object.values(call.participants?.() || {}).some((x) => x.owner && !x.local);
      if (!temTeacher && !acabou) { call.leave().catch(() => {}); fim(true); }
    }, 20000);
  });
  call.on("error", () => { if (!prof) fim(true); });
  await call.join({ url: u.toString(), token });
  return {
    sair: async () => { try { await call.leave(); } catch {} await fim(); },
    soltar: async () => { soltando = true; try { await call.leave(); } catch {} try { await call.destroy(); } catch {} }, // sai sem encerrar (janela separada)
  };
}
async function encerrar(folha) {
  try { await chamarFuncao("encerrarVideo", { folha }); } catch {}
}

function montar(url, { prof = false, folha = "" } = {}) {
  const pai = document.getElementById("apres") || document.body; // dentro do Board: aparece também na tela cheia
  const d = document.createElement("section");
  d.id = "video-dock"; d.className = "video-dock"; d.setAttribute("aria-label", "Vídeo da aula");
  d.innerHTML = `
    <header class="vd-bar">
      <span class="vd-tit"><i class="pulso"></i>Vídeo da aula</span>
      <button type="button" class="vd-b" data-vd="tam" title="Aumentar / diminuir" aria-label="Aumentar ou diminuir">⤢</button>
      <button type="button" class="vd-b vd-fora" data-vd="fora" title="Abrir em janela separada: use o app à vontade sem sair do vídeo" aria-label="Janela separada">⧉</button>
      <button type="button" class="vd-b" data-vd="min" title="Minimizar (continua a chamada)" aria-label="Minimizar">–</button>
      <button type="button" class="vd-b vd-sair" data-vd="sair" title="${prof ? "Sair e encerrar para todos" : "Sair do vídeo"}" aria-label="Sair do vídeo">✕</button>
    </header>
    <div class="vd-caixa"></div>`;
  pai.append(d);
  // volta ao tamanho e ao lugar que a pessoa deixou da última vez
  const pos = lerPos();
  if (pos.grande) d.classList.add("is-grande");
  if (pos.left && pos.top) Object.assign(d.style, { left: pos.left, top: pos.top, right: "auto", bottom: "auto" });
  requestAnimationFrame(() => caber(d));
  let chamada = null;
  ligarChamada(d.querySelector(".vd-caixa"), url, { prof, folha, aoFim: () => d.remove() })
    .then((c) => { chamada = c; })
    .catch(() => { toast("Não foi possível abrir o vídeo."); d.remove(); });
  d.querySelector(".vd-bar").addEventListener("click", async (e) => {
    const a = e.target.closest("[data-vd]")?.dataset.vd;
    if (a === "min") { d.classList.toggle("is-min"); caber(d); }
    else if (a === "tam") { d.classList.toggle("is-grande"); caber(d); salvarPos(d); }
    else if (a === "sair") {
      if (!confirm(prof ? "Sair do vídeo? A aula por vídeo termina para todos." : "Sair do vídeo da aula?")) return;
      if (chamada) await chamada.sair(); else { if (prof) await encerrar(folha); d.remove(); }
      if (prof) toast("Vídeo encerrado para todos.");
    }
    else if (a === "fora") {
      // janela própria do vídeo: continua aberta enquanto a pessoa navega pelo app
      const w = Math.min(600, screen.availWidth - 40), h = Math.min(480, screen.availHeight - 80);
      const jan = window.open(`video.html?folha=${encodeURIComponent(folha)}`, "ispeak-video", `popup=yes,width=${w},height=${h},left=${screen.availWidth - w - 20},top=${screen.availHeight - h - 60}`);
      if (!jan) { toast("O navegador bloqueou a janela. Permita pop-ups para ispeakbyisabella.com.br e tente de novo."); return; }
      // sai daqui (sem encerrar a sala) para não ficar duas vezes na chamada
      try { await chamada?.soltar(); } catch {}
      d.remove();
      toast("Vídeo aberto em outra janela. Pode navegar pelo app à vontade.");
    }
    else if (d.classList.contains("is-min")) { d.classList.remove("is-min"); caber(d); }
  });
  arrastar(d);
  addEventListener("resize", () => caber(d));
}

/** Depois de mudar de tamanho (ou girar o celular), a janelinha continua inteira na tela. */
function caber(d) {
  if (!d.isConnected || !d.style.left) return; // ainda no canto padrão: o CSS cuida
  const r = d.getBoundingClientRect();
  const l = Math.max(8, Math.min(r.left, innerWidth - r.width - 8));
  const t = Math.max(8, Math.min(r.top, innerHeight - r.height - 8));
  Object.assign(d.style, { left: `${l}px`, top: `${t}px` });
}

/** Arrasta a janelinha pela barra (mouse, dedo ou caneta). */
function arrastar(d) {
  const bar = d.querySelector(".vd-bar");
  let ini = null;
  bar.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    const r = d.getBoundingClientRect();
    ini = { x: e.clientX, y: e.clientY, l: r.left, t: r.top };
    bar.setPointerCapture(e.pointerId);
  });
  bar.addEventListener("pointermove", (e) => {
    if (!ini) return;
    const r = d.getBoundingClientRect();
    const l = Math.min(Math.max(8, ini.l + e.clientX - ini.x), innerWidth - r.width - 8);
    const t = Math.min(Math.max(8, ini.t + e.clientY - ini.y), innerHeight - r.height - 8);
    Object.assign(d.style, { left: `${l}px`, top: `${t}px`, right: "auto", bottom: "auto" });
  });
  const fim = () => { if (ini) salvarPos(d); ini = null; };
  bar.addEventListener("pointerup", fim); bar.addEventListener("pointercancel", fim);
}
