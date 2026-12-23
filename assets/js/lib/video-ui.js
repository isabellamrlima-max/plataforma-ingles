// ============================================================
// VÍDEO DA AULA (Daily) — em teste: só a teacher e os alunos liberados no servidor.
// Botão "Vídeo da aula" no Board; abre um painel embutido no Board (coluna à direita no
// computador, faixa no topo no celular), redimensionável, recolhível e com janela flutuante.
// ============================================================
import { chamarFuncao } from "./firebase.js";
import { toast } from "./core.js";

const KOK = "ispeak-video-ok";
export const ERROS = {
  "functions/permission-denied": "O vídeo ainda está em teste e não está liberado para esta conta.",
  "functions/failed-precondition": "O vídeo abre no dia da aula.",
  "functions/unavailable": "Não foi possível abrir a sala de vídeo agora. Tente de novo.",
  "functions/unauthenticated": "Entre no app de novo e tente outra vez.",
};

async function liberado() {
  // guarda só o "sim" (um "não" antigo não pode esconder o botão depois de liberar)
  try { if (sessionStorage.getItem(KOK) === "1") return true; } catch {}
  let ok = false;
  // a função pode estar "dormindo" (primeira chamada lenta ou com erro): tenta mais vezes antes de desistir
  for (let i = 0; i < 4 && !ok; i++) {
    try { ok = !!(await chamarFuncao("videoLiberado")).ok; break; } catch { await new Promise((r) => setTimeout(r, 1500 * (i + 1))); }
  }
  try { if (ok) sessionStorage.setItem(KOK, "1"); } catch {}
  return ok;
}

/** Mostra o botão no Board, se a pessoa está no teste. */
export async function instalarVideo(folha, { prof = false, hoje = "" } = {}) {
  if (!folha || folha.concluida || folha.importado) return;
  // aluno: no dia da aula, ou quando a teacher está com este Board aberto agora (aula que passou da meia-noite, remarcada…)
  if (!prof && folha.data !== hoje) {
    liberado(); // já pergunta ao servidor enquanto espera a teacher (o botão aparece na hora em que ela entra)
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
  if (window.top !== window) return; // já dentro da aula ao vivo
  // a teacher sempre pode (o servidor confere de novo ao entrar) — não espera a função "acordar"
  if (!prof && !(await liberado())) return;
  const box = document.getElementById("status-box");
  if (!box || document.getElementById("btn-video")) return;
  const b = document.createElement("button");
  b.type = "button"; b.id = "btn-video"; b.className = "btn-video";
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h8A2.5 2.5 0 0 1 16 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-8A2.5 2.5 0 0 1 3 16.5zM16 10l5-3v10l-5-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>Aula ao vivo`;
  box.prepend(b);
  // a aula ao vivo abre numa "moldura" (aula.html): o vídeo fica fixo e os Boards trocam por dentro, sem a chamada cair
  b.addEventListener("click", async () => {
    b.disabled = true; b.innerHTML = `<span class="spin"></span>Abrindo a aula…`;
    try { await window.ispeakAntesDeSair?.(); } catch {}
    location.href = `aula.html?folha=${encodeURIComponent(folha.id)}`;
  });
}

function abrir() {
  const d = document.getElementById("video-dock");
  if (d) { d.classList.remove("is-recolhido"); aplicarEspaco(d); salvarPref(d); }
}

// Painel do vídeo embutido no Board: coluna à direita (computador) ou faixa no topo (celular).
// O Board encolhe para dar lugar a ele — nada fica tapado. Tamanho e "recolhido" ficam salvos.
const KPREF = "ispeak-video-painel";
const lerPref = () => { try { return JSON.parse(localStorage.getItem(KPREF)) || {}; } catch { return {}; } };
const salvarPref = (d) => {
  try {
    const p = lerPref();
    p[modo()] = { tam: Number(d.dataset.tam) || undefined, recolhido: d.classList.contains("is-recolhido") };
    localStorage.setItem(KPREF, JSON.stringify(p));
  } catch {}
};
const modo = () => (matchMedia("(max-width: 899px), (pointer: coarse)").matches ? "topo" : "lado");
const LIM = { lado: [240, 0, 340], topo: [120, 0.8, 0.34] }; // mín, (máx), padrão — topo: máx/padrão em fração da altura
const SOBRA_BOARD = 300; // no computador o painel pode crescer até deixar só isto para o Board (ex.: tela compartilhada)
const RECOLHIDO = { lado: 52, topo: 48 };
const ENTRADA_TOPO = 0.86; // celular: altura do painel enquanto a pessoa ainda está entrando na chamada

function limitar(m, v) {
  const [mn, mx] = LIM[m];
  const max = m === "topo" ? Math.round(innerHeight * mx) : Math.max(mn, innerWidth - SOBRA_BOARD);
  return Math.max(mn, Math.min(max, Math.round(v)));
}
/** Reserva o espaço do painel no Board (o conteúdo anda para o lado / para baixo). */
function aplicarEspaco(d) {
  const m = modo(), b = document.body;
  b.classList.toggle("vd-lado", m === "lado"); b.classList.toggle("vd-topo", m === "topo");
  d.classList.toggle("is-lado", m === "lado"); d.classList.toggle("is-topo", m === "topo");
  const padrao = m === "topo" ? innerHeight * LIM.topo[2] : LIM.lado[2];
  const tam = limitar(m, Number(d.dataset.tam) || padrao);
  d.dataset.tam = tam;
  // celular, tela de entrar na chamada: o painel abre alto para nada ficar cortado; depois de entrar, volta ao tamanho de sempre
  const entrando = m === "topo" && d.classList.contains("is-entrando");
  const ocupado = d.classList.contains("is-recolhido") ? RECOLHIDO[m] : entrando ? Math.round(innerHeight * ENTRADA_TOPO) : tam;
  b.style.setProperty("--vd-w", m === "lado" ? `${ocupado}px` : "0px");
  b.style.setProperty("--vd-h", m === "topo" ? `${ocupado}px` : "0px");
}
function tirarEspaco() {
  const b = document.body;
  b.classList.remove("vd-lado", "vd-topo"); b.style.removeProperty("--vd-w"); b.style.removeProperty("--vd-h");
}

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
export async function ligarChamada(caixa, url, { prof = false, folha = "", aoFim = () => {}, aoEntrar = () => {}, aoAviso = () => {}, aoTela = () => {}, inicial = {}, aoEstado = () => {} } = {}) {
  const u = new URL(url);
  const token = u.searchParams.get("t") || undefined;
  u.searchParams.delete("t");
  let D = null;
  try { D = (await import(DAILY_JS)).default; } catch {}
  if (!D) {
    caixa.innerHTML = `<iframe class="vd-frame" src="${url.replace(/"/g, "&quot;")}" title="Vídeo da aula"
      allow="camera; microphone; fullscreen; speaker; display-capture; autoplay; clipboard-write"></iframe>`;
    setTimeout(aoEntrar, 20000); // sem a biblioteca não dá para saber quando entrou
    return { sair: async () => { if (prof) await encerrar(folha); caixa.innerHTML = ""; aoFim(); }, soltar: async () => { caixa.innerHTML = ""; } };
  }
  const leve = await import("./video-leve.js").catch(() => null);
  const call = D.createFrame(caixa, {
    showLeaveButton: true, showFullscreenButton: true, lang: "pt-BR", theme: TEMA,
    ...(leve ? leve.opcoesDaChamada({ inicial }) : {}), // câmera em qualidade de aula, desfoque que já estava ligado, "Minha imagem" no celular
    activeSpeakerMode: false, // grade: só os rostos, sem o palco vazio em cima
    allowMultipleCallInstances: true, // troca rápida painel ⇄ janela flutuante sem erro de "instância duplicada"
    iframeStyle: { width: "100%", height: "100%", border: "0", display: "block", background: "#2b2626" },
  });
  call.iframe().classList.add("vd-frame");
  let acabou = null, soltando = false;
  // (quem chegar depois espera o mesmo fim: o "Sair" da teacher só fecha depois de encerrar a sala)
  const fim = (porTeacher = false) => (acabou ||= (async () => {
    if (prof && !soltando) await encerrar(folha);
    else if (porTeacher) toast("A teacher encerrou a aula.");
    try { controle?.desligar(); } catch {}
    try { await call.destroy(); } catch {}
    aoFim();
  })());
  let controle = null;
  // grade (rostos grandes) e não "palco": com a sala de espera, o join() volta antes de a pessoa entrar,
  // então a grade é pedida de novo quando ela entra de fato (e mais duas vezes, até o layout assentar)
  const grade = () => { try { call.setActiveSpeakerMode(false); } catch {} };
  // "entrou" de verdade: para o aluno, o Daily avisa "joined-meeting" ainda na sala de espera. Só conta quando a teacher
  // aprova (acesso "full") ou quando já chega som/imagem de alguém — até lá o painel fica alto, senão a tela de espera sai cortada
  let conectou = false, dentro = false, nivel = null;
  const chegaMidia = () => Object.values(call.participants?.() || {}).some((x) => !x.local && ["video", "audio"].some((t) => ["playable", "loading"].includes(x.tracks?.[t]?.state)));
  const verEntrada = () => {
    if (dentro || !conectou || !(prof || nivel === "full" || chegaMidia())) return;
    dentro = true; aoEntrar(); grade(); setTimeout(grade, 1200); setTimeout(grade, 4000);
  };
  call.on("access-state-updated", (e) => { nivel = e?.access?.level || nivel; verEntrada(); });
  call.on("participant-updated", verEntrada);
  call.on("joined-meeting", () => {
    conectou = true; verEntrada(); grade(); setTimeout(grade, 1200); setTimeout(grade, 4000);
    if (leve && !controle) controle = leve.otimizar(call, D, { prof, inicial, aoAviso, aoTela, aoEstado });
  });
  call.on("participant-joined", () => { verEntrada(); setTimeout(grade, 600); });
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
  try { call.setActiveSpeakerMode(false); } catch {}
  return {
    alternar: (qual) => controle?.alternar(qual),
    sair: async () => { try { await call.leave(); } catch {} await fim(); },
    soltar: async () => { soltando = true; try { controle?.desligar(); } catch {} try { await call.leave(); } catch {} try { await call.destroy(); } catch {} }, // sai sem encerrar (janela separada)
  };
}
async function encerrar(folha) {
  try { await chamarFuncao("encerrarVideo", { folha }); } catch {}
}

const CSS_PIP = `#pip-caixa{flex:1;min-height:0;position:relative}
#pip-barra{flex:none;display:flex;gap:6px;padding:6px 8px;background:#fbf9f5}#pip-barra[hidden]{display:none}
.vd-ctl{flex:1;min-width:0;display:inline-flex;align-items:center;justify-content:center;gap:6px;height:32px;padding:0 10px;border:0;border-radius:999px;background:#f6e5e1;color:#1e1b1b;font:600 12.5px system-ui,sans-serif;cursor:pointer;white-space:nowrap}
.vd-ctl[aria-pressed="true"]{background:#1e1b1b;color:#f5f1eb}.vd-ctl[hidden]{display:none}.vd-ctl svg{width:17px;height:17px;flex:none}.vd-ctl span{overflow:hidden;text-overflow:ellipsis}`;
const PIP_OK = () => typeof window !== "undefined" && "documentPictureInPicture" in window;

/** Abre o painel do vídeo. Na moldura da aula: pai = body, topo = seletor de Boards, aoFechar = sair da moldura. */
export function abrirPainel(url, opts) { return montar(url, opts); }

function montar(url, { prof = false, folha = "", pai = null, topo = null, aoFechar = null } = {}) {
  pai ||= document.getElementById("apres") || document.body; // dentro do Board: aparece também na tela cheia
  const d = document.createElement("section");
  d.id = "video-dock"; d.className = "video-dock video-painel"; d.setAttribute("aria-label", "Aula ao vivo");
  d.innerHTML = `
    <div class="vd-alca" title="Arraste para aumentar ou diminuir" aria-hidden="true"><i></i></div>
    <header class="vd-bar">
      <button type="button" class="vd-tit" data-vd="abrir" title="Abrir o vídeo"><i class="pulso"></i><span>Aula ao vivo</span></button>
      ${PIP_OK() ? `<button type="button" class="vd-b" data-vd="pip" title="Janela flutuante: fica por cima de tudo, até da tela cheia" aria-label="Janela flutuante"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="12" y="11" width="7" height="6" rx="1" fill="currentColor"/></svg></button>` : ""}
      <button type="button" class="vd-b" data-vd="rec" title="Recolher (a chamada continua)" aria-label="Recolher"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="vd-seta" d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <button type="button" class="vd-b vd-sair" data-vd="sair" title="${prof ? "Sair e encerrar para todos" : "Sair do vídeo"}" aria-label="Sair do vídeo">✕</button>
      <span class="vd-ctls" hidden></span>
    </header>
    <div class="vd-caixa"></div>
    <div class="vd-fora-aviso" hidden><p>O vídeo está na janela flutuante.</p><button type="button" class="btn btn-soft" data-vd="voltar">Trazer de volta para cá</button></div>`;
  pai.append(d);
  const pref = lerPref()[modo()] || {};
  if (pref.tam) d.dataset.tam = pref.tam;
  if (pref.recolhido) d.classList.add("is-recolhido");
  // entrando: no celular o painel abre alto (e aberto, mesmo se ficou recolhido da última vez) até a pessoa entrar
  const recolherDepois = modo() === "topo" && d.classList.contains("is-recolhido");
  if (recolherDepois) d.classList.remove("is-recolhido");
  d.classList.add("is-entrando");
  aplicarEspaco(d);
  const entrou = () => {
    if (!d.classList.contains("is-entrando")) return;
    d.classList.remove("is-entrando");
    if (modo() === "topo") d.classList.toggle("is-recolhido", recolherDepois); // recolheu só para esperar: ao entrar, o vídeo aparece
    aplicarEspaco(d);
  };
  const caixa = d.querySelector(".vd-caixa");
  let chamada = null, pip = null, fechado = false;
  // desfocar e ruído: na nossa barra (sempre à vista); a escolha acompanha a troca painel ⇄ janela flutuante
  const inicial = {};
  const ctls = d.querySelector(".vd-ctls");
  let ctl = null;
  import("./video-leve.js").then((m) => { ctl = m.montarControles(ctls, { prof, aoTocar: (q) => chamada?.alternar?.(q) }); if (inicial.pinta) ctl.pintar(inicial.pinta); }).catch(() => {});
  const aoEstado = (e) => { inicial.desfocar = e.desfocar; inicial.querRuido = e.querRuido; inicial.pinta = e; ctls.hidden = false; ctl?.pintar(e); };
  // o vídeo do Board tocando também alivia a chamada que está na janela flutuante
  const repassar = (e) => { try { if (pip) pip.dispatchEvent(new pip.CustomEvent("ispeak-video-board", { detail: { on: !!e.detail?.on } })); } catch {} };
  addEventListener("ispeak-video-board", repassar);
  const fechar = () => { fechado = true; try { pip?.close(); } catch {} d.remove(); tirarEspaco(); removeEventListener("resize", aoRedimensionar); removeEventListener("ispeak-video-board", repassar); aoFechar?.(); };
  if (topo) d.querySelector(".vd-bar").after(topo);
  // pede um endereço de reentrada (sem tela de entrar e sem esperar aprovação) — só funciona enquanto a pessoa está na chamada
  const reentrar = async () => { try { return (await chamarFuncao("entrarNaAula", { folha, reentrar: true })).url; } catch { return null; } };
  let urlVolta = null;
  // teacher: o pontinho do "Aula ao vivo" fica amarelo/vermelho quando a conexão ou o computador pesam
  let avisoT = null;
  const aoAviso = (nivel, texto) => {
    if (!prof) return;
    const ant = d.dataset.nivel;
    d.dataset.nivel = nivel;
    d.querySelector(".vd-tit").title = texto;
    let dica = d.querySelector(".vd-dica");
    if (nivel === "pesado" && ant !== "pesado") {
      if (!dica) { dica = document.createElement("p"); dica.className = "vd-dica"; d.querySelector(".vd-bar").after(dica); }
      dica.textContent = texto; dica.hidden = false;
      clearTimeout(avisoT); avisoT = setTimeout(() => { dica.hidden = true; }, 9000);
    } else if (nivel === "ok" && dica) dica.hidden = true;
  };
  // alguém compartilhou a tela: o painel cresce sozinho (computador: mais largo; celular: mais alto) para a tela
  // aparecer grande; quando para de compartilhar, volta ao tamanho de antes
  let tamAntes = null;
  const aoTela = (on) => {
    const m = modo();
    if (on) {
      if (tamAntes == null) tamAntes = Number(d.dataset.tam) || null;
      const alvo = m === "lado" ? Math.round(innerWidth * 0.58) : Math.round(innerHeight * 0.6);
      if ((Number(d.dataset.tam) || 0) < alvo) d.dataset.tam = limitar(m, alvo);
      d.classList.remove("is-recolhido");
    } else if (tamAntes != null) { d.dataset.tam = tamAntes; tamAntes = null; }
    else return;
    aplicarEspaco(d);
  };
  const ligar = (u = url, tentativa = 0) => ligarChamada(caixa, u, { prof, folha, aoFim: () => { if (!pip) fechar(); }, aoEntrar: entrou, aoAviso, aoTela, inicial, aoEstado })
    .then((c) => { chamada = c; })
    .catch((err) => {
      if (tentativa < 1 && !fechado) { caixa.innerHTML = ""; setTimeout(() => ligar(u, 1), 1200); return; }
      toast(`Não foi possível abrir o vídeo.${err?.message ? ` (${err.message})` : ""}`); fechar();
    });
  ligar();

  // janela flutuante do sistema (Chrome/Edge no computador): fica por cima de tudo
  const abrirPip = async () => {
    if (pip || !PIP_OK()) return;
    try {
      pip = await window.documentPictureInPicture.requestWindow({ width: 360, height: 520 });
    } catch { toast("Não foi possível abrir a janela flutuante."); pip = null; return; }
    const esta = pip; esta.addEventListener("pagehide", () => { if (pip === esta && !d.classList.contains("is-fora")) pip = null; }, { once: true });
    const doc = pip.document;
    doc.title = "Aula ao vivo · ISpeak";
    doc.body.style.cssText = "margin:0;background:#2b2626;height:100vh;overflow:hidden;color:#f5f1eb;font:15px system-ui,sans-serif;display:grid;place-items:center";
    doc.body.textContent = "Conectando…";
    const urlPip = (await reentrar()) || url; // ainda na chamada daqui: o servidor libera a volta direta
    try { await chamada?.soltar(); } catch {} // sai daqui sem encerrar, para não ficar duas vezes na chamada
    chamada = null; caixa.innerHTML = ""; ctls.hidden = true; // (os botões vão junto para a janela)
    if (!pip) { ligar(urlPip); return; } // fecharam a janela antes de conectar
    // a janela carrega a própria chamada (video-pip.js), com os mesmos botões do painel
    doc.body.style.cssText += ";display:flex;flex-direction:column;place-items:stretch";
    doc.body.innerHTML = `<style>${CSS_PIP}</style><div id="pip-barra" hidden></div><div id="pip-caixa"></div>`;
    pip.ispeakPip = { url: urlPip, prof, tema: TEMA, inicial: { desfocar: inicial.desfocar, querRuido: inicial.querRuido }, aoAviso, aoEstado: (e) => { inicial.desfocar = e.desfocar; inicial.querRuido = e.querRuido; } };
    const sc = doc.createElement("script");
    sc.type = "module"; sc.src = new URL("./video-pip.js", import.meta.url).href;
    doc.head.append(sc);
    d.classList.add("is-fora");
    d.querySelector(".vd-fora-aviso").hidden = false;
    urlVolta = null;
    setTimeout(async () => { if (pip) urlVolta = await reentrar(); }, 6000); // já dentro pela janela: garante a volta direta
    pip.addEventListener("pagehide", () => {
      pip = null;
      if (fechado) return;
      d.classList.remove("is-fora"); d.querySelector(".vd-fora-aviso").hidden = true;
      ligar(urlVolta || url); // volta para o painel
    }, { once: true });
  };

  d.addEventListener("click", async (e) => {
    const a = e.target.closest("[data-vd]")?.dataset.vd;
    if (!a) return;
    if (a === "rec") { d.classList.toggle("is-recolhido"); aplicarEspaco(d); if (!d.classList.contains("is-entrando")) salvarPref(d); } // (esperando entrar: recolhe para ver o Board; ao abrir de novo, volta alto)
    else if (a === "abrir") { if (d.classList.contains("is-recolhido")) abrir(); }
    else if (a === "pip") abrirPip();
    else if (a === "voltar") { try { pip?.close(); } catch {} }
    else if (a === "sair") {
      if (!confirm(prof ? "Sair do vídeo? A aula por vídeo termina para todos." : "Sair do vídeo da aula?")) return;
      if (chamada) await chamada.sair(); else if (prof) await encerrar(folha);
      fechar();
      if (prof) toast("Vídeo encerrado para todos.");
    }
  });
  redimensionar(d);
  const aoRedimensionar = () => { if (d.isConnected) aplicarEspaco(d); };
  addEventListener("resize", aoRedimensionar);
}

/** Arrastar a borda do painel (esquerda no computador, de baixo no celular) muda o tamanho. */
function redimensionar(d) {
  const alca = d.querySelector(".vd-alca");
  let ini = null;
  alca.addEventListener("pointerdown", (e) => {
    if (d.classList.contains("is-recolhido")) return;
    e.preventDefault();
    if (modo() === "topo" && d.classList.contains("is-entrando")) return; // esperando entrar: o tamanho é fixo (menor, a tela do Daily sai cortada); para ver o Board, recolher
    ini = { x: e.clientX, y: e.clientY, tam: Number(d.dataset.tam) };
    alca.setPointerCapture(e.pointerId); d.classList.add("is-arrastando");
  });
  alca.addEventListener("pointermove", (e) => {
    if (!ini) return;
    const m = modo();
    d.dataset.tam = limitar(m, m === "lado" ? ini.tam + (ini.x - e.clientX) : ini.tam + (e.clientY - ini.y));
    aplicarEspaco(d);
  });
  const fim = () => { if (!ini) return; ini = null; d.classList.remove("is-arrastando"); salvarPref(d); };
  alca.addEventListener("pointerup", fim); alca.addEventListener("pointercancel", fim);
  alca.addEventListener("dblclick", () => { delete d.dataset.tam; aplicarEspaco(d); salvarPref(d); }); // volta ao tamanho padrão
}
