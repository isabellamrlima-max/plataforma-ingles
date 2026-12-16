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
  if (!prof && folha.data !== hoje) return; // aluno: só no dia da aula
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
      ${prof ? `<button type="button" class="vd-b vd-fim" data-vd="fim" title="Encerrar o vídeo para todos" aria-label="Encerrar para todos">⏹</button>` : ""}
      <button type="button" class="vd-b vd-sair" data-vd="sair" title="Sair do vídeo" aria-label="Sair do vídeo">✕</button>
    </header>
    <iframe class="vd-frame" src="${url.replace(/"/g, "&quot;")}" title="Vídeo da aula"
      allow="camera; microphone; fullscreen; speaker; display-capture; autoplay; clipboard-write"></iframe>`;
  pai.append(d);
  // volta ao tamanho e ao lugar que a pessoa deixou da última vez
  const pos = lerPos();
  if (pos.grande) d.classList.add("is-grande");
  if (pos.left && pos.top) Object.assign(d.style, { left: pos.left, top: pos.top, right: "auto", bottom: "auto" });
  requestAnimationFrame(() => caber(d));
  d.querySelector(".vd-bar").addEventListener("click", async (e) => {
    const a = e.target.closest("[data-vd]")?.dataset.vd;
    if (a === "min") { d.classList.toggle("is-min"); caber(d); }
    else if (a === "tam") { d.classList.toggle("is-grande"); caber(d); salvarPos(d); }
    else if (a === "sair") { if (confirm("Sair do vídeo da aula?")) d.remove(); }
    else if (a === "fora") {
      // janela própria do vídeo: continua aberta enquanto a pessoa navega pelo app
      const w = Math.min(560, screen.availWidth - 40), h = Math.min(460, screen.availHeight - 80);
      const jan = window.open(url, "ispeak-video", `popup=yes,width=${w},height=${h},left=${screen.availWidth - w - 20},top=${screen.availHeight - h - 60}`);
      if (!jan) { toast("O navegador bloqueou a janela. Permita pop-ups para ispeakbyisabella.com.br e tente de novo."); return; }
      d.remove(); // sai daqui para não ficar duas vezes na chamada
      toast("Vídeo aberto em outra janela. Pode navegar pelo app à vontade.");
    }
    else if (a === "fim") {
      if (!confirm("Encerrar o vídeo para todos? O aluno sai da chamada na hora.")) return;
      try { await chamarFuncao("encerrarVideo", { folha }); d.remove(); toast("Vídeo encerrado para todos."); }
      catch (err) { toast(ERROS[err?.code] || "Não foi possível encerrar agora."); }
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
