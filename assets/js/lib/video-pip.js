// ============================================================
// JANELA FLUTUANTE — a chamada com os mesmos recursos do painel (desfocar, ruído, vídeo leve).
// Roda DENTRO da janela flutuante (video-ui.js põe este arquivo lá): o Daily só conversa com a janela em que está.
// Recebe tudo em window.ispeakPip = { url, prof, tema, inicial, aoAviso, aoEstado, pronto }.
// Se a biblioteca do Daily não responder, fica o quadro simples de antes (chamada sem os botões).
// ============================================================
import { otimizar, opcoesDaChamada, montarControles } from "./video-leve.js";

const P = window.ispeakPip;
const caixa = document.getElementById("pip-caixa"), barra = document.getElementById("pip-barra");
let respondeu = false, call = null;

function quadroSimples() {
  if (respondeu) return;
  respondeu = true;
  try { call?.destroy()?.catch?.(() => {}); } catch {}
  barra.hidden = true;
  const f = document.createElement("iframe");
  f.src = P.url; f.title = "Aula ao vivo";
  f.allow = "camera; microphone; fullscreen; speaker; display-capture; autoplay; clipboard-write";
  f.style.cssText = "width:100%;height:100%;border:0;display:block";
  caixa.replaceChildren(f);
}

try {
  const D = (await import("../vendor/daily-iframe.js")).default;
  const u = new URL(P.url), token = u.searchParams.get("t") || undefined;
  u.searchParams.delete("t");
  call = D.createFrame(caixa, {
    showLeaveButton: true, showFullscreenButton: false, lang: "pt-BR", theme: P.tema, activeSpeakerMode: false, allowMultipleCallInstances: true,
    ...opcoesDaChamada({ prof: P.prof, inicial: P.inicial }),
    iframeStyle: { width: "100%", height: "100%", border: "0", display: "block", background: "#2b2626" },
  });
  // sem sinal de vida da sala em 15 s → quadro simples (a aula não pode ficar sem vídeo)
  const limite = setTimeout(quadroSimples, 15000);
  const vivo = () => { if (!respondeu) { respondeu = true; clearTimeout(limite); } };
  ["loaded", "started-camera", "participant-updated"].forEach((n) => call.on(n, vivo));
  const grade = () => { try { call.setActiveSpeakerMode(false); } catch {} };
  let leve = null;
  call.on("joined-meeting", () => {
    vivo(); grade(); setTimeout(grade, 1500);
    if (leve) return;
    const ctl = montarControles(barra, { prof: P.prof, aoTocar: (q) => leve?.alternar(q) });
    leve = otimizar(call, D, { prof: P.prof, inicial: P.inicial, aoAviso: P.aoAviso, aoEstado: (e) => { ctl.pintar(e); P.aoEstado?.(e); } });
    barra.hidden = false;
  });
  call.on("participant-joined", () => setTimeout(grade, 600));
  await call.join({ url: u.toString(), token });
  vivo();
} catch { quadroSimples(); }
