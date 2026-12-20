// ============================================================
// REAÇÕES NA TELA — palminhas e estrelinhas coloridas por cima do Board.
// A teacher toca no botão; aparece para ela e, ao vivo, para o aluno.
// ============================================================
const CORES = ["#f2b84b", "#e9728a", "#9b7be0", "#4aa3e0", "#4fbf8a", "#f28c4b"];
const ESTRELA = (cor) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="${cor}" d="M12 1.8l2.9 6.2 6.8.8-5 4.7 1.3 6.7L12 16.9l-6 3.3 1.3-6.7-5-4.7 6.8-.8z"/></svg>`;
const r = (a, b) => a + Math.random() * (b - a);

// ---------- som (estrelas geradas na hora; palmas do arquivo) ----------
let ctx = null;
function audio() {
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  } catch { return null; }
}
// aplausos de verdade (arquivo de ~3 s, cortado para acompanhar a animação)
const URL_PALMAS = new URL("../../sons/palmas.mp3", import.meta.url).href;
let palmasBuf = null, palmasCarregando = null;
function carregarPalmas() {
  const a = audio(); if (!a) return Promise.resolve(null);
  palmasCarregando ||= fetch(URL_PALMAS).then((r) => r.arrayBuffer())
    .then((b) => new Promise((ok, erro) => a.decodeAudioData(b, ok, erro)))
    .then((buf) => (palmasBuf = buf)).catch(() => { palmasCarregando = null; return null; });
  return palmasCarregando;
}
// o navegador só deixa tocar som depois de um toque na página: libera no primeiro toque (e já carrega as palmas)
addEventListener("pointerdown", () => { audio(); carregarPalmas(); }, { once: true, capture: true });
addEventListener("keydown", () => { audio(); carregarPalmas(); }, { once: true, capture: true });

function nota(a, freq, t, dur, { tipo = "triangle", vol = 0.18, saida } = {}) {
  const o = a.createOscillator(), g = a.createGain();
  o.type = tipo; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(saida); o.start(t); o.stop(t + dur + 0.05);
}
function palma(a, t, ruido, vol, saida) {
  const src = a.createBufferSource(); src.buffer = ruido;
  const bp = a.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 900 + Math.random() * 1600; bp.Q.value = 0.9;
  const g = a.createGain();
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07 + Math.random() * 0.05);
  src.connect(bp).connect(g).connect(saida); src.start(t); src.stop(t + 0.15);
}
/** Musiquinha: palmas = aplausos + "ta-da!"; estrelas = brilhinho mágico subindo. */
export function tocar(tipo) {
  const a = audio(); if (!a) return;
  const t0 = a.currentTime + 0.03;
  const saida = a.createGain(); saida.gain.value = tipo === "palmas" ? (palmasBuf ? 1 : 0.9) : 1.3; saida.connect(a.destination);
  if (tipo === "palmas" && palmasBuf) {
    const src = a.createBufferSource(); src.buffer = palmasBuf;
    src.connect(saida); src.start(t0);
    return;
  }
  if (tipo === "palmas") {
    carregarPalmas(); // ainda não carregou: desta vez vai o som sintetizado
    // "ta-da!" (dó-mi-sol… DÓ)
    [[523.25, 0], [659.25, 0.09], [783.99, 0.18]].forEach(([f, d]) => nota(a, f, t0 + d, 0.18, { vol: 0.16, saida }));
    [1046.5, 783.99, 659.25].forEach((f) => nota(a, f, t0 + 0.3, 0.9, { vol: 0.12, saida }));
    // aplausos
    const ruido = a.createBuffer(1, Math.round(a.sampleRate * 0.15), a.sampleRate);
    const d = ruido.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    for (let i = 0; i < 46; i++) {
      const t = t0 + 0.25 + Math.pow(Math.random(), 1.4) * 1.6;
      palma(a, t, ruido, 0.25 + Math.random() * 0.35, saida);
    }
  } else {
    // brilho mágico: notas agudas subindo (pentatônica) + "plins" aleatórios
    const sobe = [1046.5, 1174.66, 1318.51, 1567.98, 1760, 2093, 2349.32, 2637.02];
    sobe.forEach((f, i) => { nota(a, f, t0 + i * 0.065, 0.7, { tipo: "sine", vol: 0.11, saida }); nota(a, f * 2.01, t0 + i * 0.065, 0.35, { tipo: "sine", vol: 0.03, saida }); });
    for (let i = 0; i < 10; i++) nota(a, 2093 + Math.random() * 2500, t0 + 0.55 + Math.random() * 0.9, 0.45, { tipo: "sine", vol: 0.04, saida });
  }
}

/** tipo: "palmas" | "estrelas" */
export function celebrar(tipo) {
  try { tocar(tipo); } catch {}
  const pai = document.getElementById("apres")?.classList.contains("is-apresentacao") ? document.getElementById("apres") : document.body;
  const box = document.createElement("div");
  box.className = "celebrar"; box.setAttribute("aria-hidden", "true");
  pai.append(box);
  const calmo = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const W = innerWidth, H = innerHeight;
  const pecas = [];
  const add = (html, cls) => { const el = document.createElement("span"); el.className = cls; el.innerHTML = html; box.append(el); return el; };

  // destaque no meio
  const big = add(tipo === "palmas" ? "👏" : ESTRELA("#f2b84b"), `cel-big ${tipo === "palmas" ? "cel-emoji" : "cel-estrela"}`);
  pecas.push(big.animate([
    { transform: "translate(-50%,-50%) scale(.2) rotate(-20deg)", opacity: 0 },
    { transform: "translate(-50%,-50%) scale(1.15) rotate(6deg)", opacity: 1, offset: .25 },
    { transform: "translate(-50%,-50%) scale(1) rotate(0)", opacity: 1, offset: .7 },
    { transform: "translate(-50%,-50%) scale(1.3)", opacity: 0 },
  ], { duration: 1600, easing: "cubic-bezier(.2,.8,.2,1)", fill: "forwards" }));

  if (!calmo) {
    const n = tipo === "palmas" ? 22 : 44;
    for (let i = 0; i < n; i++) {
      const cor = CORES[i % CORES.length];
      if (tipo === "palmas") {
        const el = add("👏", "cel-p cel-emoji");
        const tam = r(28, 64); el.style.fontSize = `${tam}px`;
        const x0 = r(0.05, 0.95) * W, sobe = r(0.45, 0.95) * H, lado = r(-80, 80);
        el.style.left = `${x0}px`; el.style.top = `${H + 20}px`;
        pecas.push(el.animate([
          { transform: "translate(-50%,0) scale(.6) rotate(0)", opacity: 0 },
          { opacity: 1, offset: .15 },
          { transform: `translate(calc(-50% + ${lado}px), -${sobe}px) scale(1) rotate(${r(-25, 25)}deg)`, opacity: 0 },
        ], { duration: r(1500, 2600), delay: r(0, 500), easing: "cubic-bezier(.15,.7,.3,1)", fill: "forwards" }));
      } else {
        const el = add(ESTRELA(cor), "cel-p cel-estrela");
        const tam = r(16, 42); el.style.width = el.style.height = `${tam}px`;
        el.style.left = `${W / 2}px`; el.style.top = `${H / 2}px`;
        const ang = r(0, Math.PI * 2), dist = r(0.25, 0.6) * Math.min(W, H) + r(0, 160);
        const dx = Math.cos(ang) * dist, dy = Math.sin(ang) * dist;
        pecas.push(el.animate([
          { transform: "translate(-50%,-50%) scale(.2) rotate(0)", opacity: 0 },
          { transform: `translate(calc(-50% + ${dx * .7}px), calc(-50% + ${dy * .7}px)) scale(1) rotate(${r(90, 240)}deg)`, opacity: 1, offset: .45 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy + 120}px)) scale(.8) rotate(${r(260, 480)}deg)`, opacity: 0 },
        ], { duration: r(1400, 2300), delay: r(0, 250), easing: "cubic-bezier(.2,.7,.3,1)", fill: "forwards" }));
      }
    }
  }
  Promise.all(pecas.map((a) => a.finished.catch(() => {}))).then(() => box.remove());
  setTimeout(() => box.remove(), 4000);
}
