// ============================================================
// VÍDEO LEVE — deixa a chamada mais leve para o computador e a internet
// • câmera em "qualidade de aula" (640×360, 24 quadros); cai para a versão leve quando pesa e volta quando alivia
// • alguém compartilhando a tela: a câmera fica na versão leve; a tela vai a poucos quadros (slides, sites)
// • vídeo do Board tocando: câmera na versão leve e sem a redução forte de ruído; pausou, volta ao normal
// • ruído: aluno usa o filtro leve do navegador; a teacher começa com a redução forte (pode desligar)
// • fundo: só desfocar (botão na barra do vídeo); sem imagens de fundo
// • celular: começa sem a própria imagem (botão "Minha imagem" mostra de novo)
// • teacher: um pontinho discreto avisa quando a conexão ou o computador estão pesando
// ============================================================

/** Câmera: o que sai do aparelho (não precisa de alta definição para uma aula). */
export const CAMERA_AULA = { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 24, max: 24 } };
/** Camadas que a câmera envia: leve (320×180) e aula (640×360). */
const ENVIO = {
  video: {
    encodings: {
      low: { maxBitrate: 150000, scaleResolutionDownBy: 2, maxFramerate: 15 },
      medium: { maxBitrate: 500000, scaleResolutionDownBy: 1, maxFramerate: 24 },
    },
    maxQuality: "medium",
    allowAdaptiveLayers: true, // internet ruim: o próprio Daily baixa; melhorou: sobe de novo
  },
  // tela compartilhada: slide, site, documento → nítido e com poucos quadros
  screenVideo: { maxQuality: "low", encodings: { low: { maxBitrate: 900000, scaleResolutionDownBy: 1, maxFramerate: 8 } } },
};

export const celular = () => matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 820;

/** Chama o Daily sem deixar um erro (método que não existe, chamada antes da hora) derrubar a aula. */
const seguro = (fn) => { try { const r = fn(); r?.catch?.(() => {}); } catch {} };

const ICONE = (n) => new URL(`../../icons/vd-${n}.svg`, import.meta.url).href;

/** Botões nossos na barra do vídeo. */
export function botoes({ prof, desfocar = false, ruido = false, eu = true, podeDesfocar = true }) {
  const b = {};
  if (podeDesfocar) b["ispeak-desfocar"] = { iconPath: ICONE("desfocar"), label: desfocar ? "Fundo nítido" : "Desfocar fundo", tooltip: "Desfocar o fundo da câmera", visualState: desfocar ? "active" : "default" };
  if (prof) b["ispeak-ruido"] = { iconPath: ICONE("ruido"), label: ruido ? "Ruído: forte" : "Ruído: leve", tooltip: ruido ? "Redução de ruído forte ligada (pesa mais). Toque para usar a leve." : "Redução de ruído leve. Toque para a forte.", visualState: ruido ? "active" : "default" };
  if (celular()) b["ispeak-eu"] = { iconPath: ICONE("eu"), label: "Minha imagem", tooltip: eu ? "Esconder a minha imagem" : "Mostrar a minha imagem", visualState: eu ? "active" : "default" };
  return b;
}

/**
 * Liga tudo numa chamada que já entrou. aoAviso(nivel, texto) — teacher: "ok" | "atencao" | "pesado".
 * Devolve uma função que desliga os ouvintes.
 */
export function otimizar(call, D, { prof = false, aoAviso = () => {}, aoTela = () => {} } = {}) {
  const est = { desfocar: false, ruido: !!prof, eu: !celular(), pesado: false, tela: false, rede: "good", video: false, forcado: false, quieto: 0 };
  // redução forte: o que a teacher escolheu, menos enquanto o vídeo do Board toca (a não ser que ela ligue nessa hora)
  const ruidoForte = () => est.ruido && (!est.video || est.forcado);
  const podeDesfocar = !!(D?.supportedBrowser?.().supportsVideoProcessing);
  const pintarBotoes = () => { try { call.updateCustomTrayButtons(botoes({ prof, ...est, ruido: ruidoForte(), podeDesfocar })); } catch {} };

  // ---------- envio ----------
  const aplicarEnvio = () => {
    const leve = est.pesado || est.tela || est.video || est.rede === "very-low";
    const v = { ...ENVIO.video, maxQuality: leve ? "low" : "medium" };
    seguro(() => call.updateSendSettings({ video: v, screenVideo: ENVIO.screenVideo }));
  };
  const aplicarRuido = () => seguro(() => call.updateInputSettings({ audio: { processor: { type: ruidoForte() ? "noise-cancellation" : "none" } } }));
  // ---------- entrada: câmera de aula, filtro do navegador, ruído forte só para a teacher ----------
  seguro(() => call.updateInputSettings({
    video: { settings: CAMERA_AULA },
    audio: { settings: { noiseSuppression: true, echoCancellation: true, autoGainControl: true }, processor: { type: est.ruido ? "noise-cancellation" : "none" } },
  }));
  aplicarEnvio();
  try { if (!est.eu) call.setShowLocalVideo(false); } catch {}
  pintarBotoes();

  // ---------- botões ----------
  const aoBotao = (e) => {
    if (e?.button_id === "ispeak-desfocar") {
      est.desfocar = !est.desfocar;
      seguro(() => call.updateInputSettings({ video: { processor: est.desfocar ? { type: "background-blur", config: { strength: 0.6 } } : { type: "none" } } }));
    } else if (e?.button_id === "ispeak-ruido") {
      est.ruido = !ruidoForte(); est.forcado = est.video && est.ruido;
      aplicarRuido();
    } else if (e?.button_id === "ispeak-eu") {
      est.eu = !est.eu;
      try { call.setShowLocalVideo(est.eu); } catch {}
    } else return;
    pintarBotoes();
  };
  // o próprio Daily desligou algo por sobrecarga: os botões acompanham
  const aoEntrada = (e) => {
    const s = e?.inputSettings || {};
    if (s.audio?.processor && !est.video && Date.now() > est.quieto) est.ruido = s.audio.processor.type === "noise-cancellation";
    if (s.video?.processor) est.desfocar = s.video.processor.type === "background-blur";
    pintarBotoes();
  };

  // ---------- vídeo do Board tocando neste aparelho ----------
  // (o vídeo e a chamada dividem o mesmo processador: enquanto ele toca, a chamada cede)
  let volta = null, prazo = null;
  const mudarVideo = (on) => {
    if (on === est.video) return;
    const antes = ruidoForte();
    est.video = on; est.forcado = false;
    if (!on) est.quieto = Date.now() + 4000; // avisos atrasados do Daily não contam como escolha da teacher
    aplicarEnvio();
    if (ruidoForte() !== antes) aplicarRuido();
    pintarBotoes();
  };
  const aoVideoBoard = (e) => {
    clearTimeout(prazo);
    if (e.detail?.on) {
      clearTimeout(volta); volta = null;
      mudarVideo(true);
      prazo = setTimeout(() => mudarVideo(false), 12000); // o Board repete o aviso a cada 3 s; se sumir (trocou de Board), volta
    } else if (est.video && !volta) volta = setTimeout(() => { volta = null; mudarVideo(false); }, 2000); // pausa rápida não fica trocando
  };
  addEventListener("ispeak-video-board", aoVideoBoard);

  // ---------- alguém compartilhando a tela ----------
  const verTela = () => {
    let algum = false, deOutro = false;
    try {
      for (const p of Object.values(call.participants() || {})) {
        const comp = p?.screen || ["playable", "sendable", "loading"].includes(p?.tracks?.screenVideo?.state);
        if (comp) { algum = true; if (!p.local) deOutro = true; }
      }
    } catch {}
    if (algum !== est.tela) { est.tela = algum; aplicarEnvio(); }
    // tela de outra pessoa: os rostos saem da lateral, a tela ocupa o painel todo e o painel cresce
    // (quem compartilha não precisa ver a própria tela grande)
    if (deOutro !== est.telaOutro) {
      est.telaOutro = deOutro;
      try { call.setShowParticipantsBar(!deOutro); } catch {}
      aoTela(deOutro);
    }
  };

  // ---------- peso: computador e internet ----------
  const aviso = () => {
    if (!prof) return;
    const pesadoRede = est.rede === "very-low", atencaoRede = est.rede === "low";
    if (est.pesado || pesadoRede) aoAviso("pesado", est.pesado ? "O computador está sobrecarregado. Feche outras abas e programas; se estiver com o fundo desfocado, desligue." : "A internet está fraca. O vídeo ficou mais leve para não travar.");
    else if (atencaoRede) aoAviso("atencao", "A internet oscilou. O vídeo se ajusta sozinho.");
    else aoAviso("ok", "Conexão e computador ok.");
  };
  const aoCpu = (e) => { const p = e?.cpuLoadState === "high"; if (p !== est.pesado) { est.pesado = p; aplicarEnvio(); aviso(); } };
  const aoRede = (e) => { const r = e?.threshold || "good"; if (r !== est.rede) { est.rede = r; aplicarEnvio(); aviso(); } };

  const evs = [
    ["custom-button-click", aoBotao], ["input-settings-updated", aoEntrada],
    ["participant-updated", verTela], ["participant-left", verTela], ["participant-joined", verTela],
    ["local-screen-share-started", verTela], ["local-screen-share-stopped", verTela],
    ["cpu-load-change", aoCpu], ["network-quality-change", aoRede],
  ];
  evs.forEach(([n, f]) => { try { call.on(n, f); } catch {} });
  aviso();
  return () => {
    evs.forEach(([n, f]) => { try { call.off(n, f); } catch {} });
    removeEventListener("ispeak-video-board", aoVideoBoard); clearTimeout(volta); clearTimeout(prazo);
  };
}
