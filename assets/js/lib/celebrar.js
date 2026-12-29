// ============================================================
// REAÇÕES NA TELA — palminhas, estrelinhas coloridas e "Woohoo!" com confetes, por cima do Board.
// A teacher toca no botão; aparece para ela e, ao vivo, para o aluno.
// ============================================================
const CORES = ["#f2b84b", "#e9728a", "#9b7be0", "#4aa3e0", "#4fbf8a", "#f28c4b"];
const ESTRELA = (cor) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="${cor}" d="M12 1.8l2.9 6.2 6.8.8-5 4.7 1.3 6.7L12 16.9l-6 3.3 1.3-6.7-5-4.7 6.8-.8z"/></svg>`;
const r = (a, b) => a + Math.random() * (b - a);

// ---------- som (estrelas geradas na hora; palmas e woohoo de arquivo) ----------
let ctx = null;
function audio() {
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  } catch { return null; }
}
// arquivos de ~2 s, que acompanham a animação: palminhas de um grupo pequeno e a turma gritando "woohoo"
const ARQUIVOS = { palmas: "palminhas.mp3", woohoo: "woohoo.mp3" };
const prontos = {}, carregando = {};
function carregarSom(tipo) {
  const a = audio(); if (!a) return Promise.resolve(null);
  carregando[tipo] ||= fetch(new URL(`../../sons/${ARQUIVOS[tipo]}`, import.meta.url).href).then((r) => r.arrayBuffer())
    .then((b) => new Promise((ok, erro) => a.decodeAudioData(b, ok, erro)))
    .then((buf) => (prontos[tipo] = buf)).catch(() => { delete carregando[tipo]; return null; });
  return carregando[tipo];
}
// o navegador só deixa tocar som depois de um toque na página: libera no primeiro toque (e já carrega os arquivos)
const liberar = () => { audio(); Object.keys(ARQUIVOS).forEach(carregarSom); };
addEventListener("pointerdown", liberar, { once: true, capture: true });
addEventListener("keydown", liberar, { once: true, capture: true });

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
/** Som: palmas = aplausos (ou "ta-da!"); estrelas = brilhinho mágico subindo; woohoo = a turma gritando. */
export function tocar(tipo) {
  const a = audio(); if (!a) return;
  const t0 = a.currentTime + 0.03;
  const saida = a.createGain(); saida.gain.value = prontos[tipo] ? 1 : tipo === "palmas" ? 0.9 : 1.3; saida.connect(a.destination);
  const arquivo = (buf, t) => { const src = a.createBufferSource(); src.buffer = buf; src.connect(saida); src.start(t); };
  if (prontos[tipo]) { arquivo(prontos[tipo], t0); return; }
  if (tipo === "woohoo") { // ainda não carregou: toca assim que chegar, se ainda der tempo de acompanhar a animação
    saida.gain.value = 1;
    carregarSom(tipo).then((buf) => { if (buf && a.currentTime - t0 < 0.8) arquivo(buf, a.currentTime); });
    return;
  }
  if (tipo === "palmas") {
    carregarSom(tipo); // ainda não carregou: desta vez vai o som sintetizado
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

/** Confetes estourando dos dois cantos de baixo, em dois tempos (woo… hoo!). Um desenho só: leve durante a chamada. */
function confetes(box, W, H) {
  const c = document.createElement("canvas"), g = c.getContext("2d");
  const dpr = Math.min(devicePixelRatio || 1, 2);
  c.width = W * dpr; c.height = H * dpr; c.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
  box.append(c); g.scale(dpr, dpr);
  const G = H * 1.15, n = W < 600 ? 120 : 220; // gravidade e força proporcionais à tela: sobe bem em qualquer tamanho
  const pecas = Array.from({ length: n }, (_, i) => {
    const esq = i % 2 === 0, alto = r(0.5, 1.02) * H; // até onde sobe
    const vy = -Math.sqrt(2 * G * alto), vx = r(0.06, 0.62) * W * (esq ? 1 : -1);
    return { t0: i < n * 0.55 ? r(0, 0.12) : r(0.5, 0.66), x: esq ? -8 : W + 8, y: H + 8, vx, vy,
      cor: CORES[i % CORES.length], forma: i % 5 === 0 ? "bola" : i % 7 === 0 ? "fita" : "papel", tam: r(10, 20) * (W < 600 ? 0.75 : 1), giro: r(0, 6), vg: r(-7, 7), vira: r(5, 12), fase: r(0, 6) };
  });
  return new Promise((fim) => {
    const ini = performance.now();
    (function quadro(agora) {
      const t = Math.max((agora - ini) / 1000, 0);
      if (t > 3.3 || !c.isConnected) return fim();
      g.clearRect(0, 0, W, H);
      g.globalAlpha = Math.min(1, (3.3 - t) / 0.6);
      for (const p of pecas) {
        const s = t - p.t0; if (s <= 0) continue;
        const x = p.x + p.vx * s * (1 - 0.13 * s), y = p.y + p.vy * s + 0.5 * G * s * s; // o ar segura um pouco para os lados
        if (y > H + 40 && s > 0.5) continue;
        g.save(); g.translate(x, y); g.rotate(p.giro + p.vg * s); g.scale(1, Math.cos(p.fase + p.vira * s)); g.fillStyle = p.cor;
        if (p.forma === "bola") { g.beginPath(); g.arc(0, 0, p.tam * 0.45, 0, 7); g.fill(); }
        else if (p.forma === "fita") g.fillRect(-p.tam, -p.tam * 0.16, p.tam * 2, p.tam * 0.32);
        else g.fillRect(-p.tam * 0.5, -p.tam * 0.34, p.tam, p.tam * 0.68);
        g.restore();
      }
      requestAnimationFrame(quadro);
    })(ini);
  });
}

/** tipo: "palmas" | "estrelas" | "woohoo" */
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

  if (tipo === "woohoo") {
    const fim = calmo ? Promise.resolve() : confetes(box, W, H);
    const palavra = add([..."Woohoo!"].map((l) => `<i>${l}</i>`).join(""), "cel-big cel-woohoo");
    const letras = [...palavra.children].map((el, i) => el.animate(calmo ? [{ opacity: 0 }, { opacity: 1 }] : [
      { transform: "translateY(.55em) scale(.3) rotate(-14deg)", opacity: 0 },
      { transform: "translateY(-.14em) scale(1.12) rotate(4deg)", opacity: 1, offset: .6 },
      { transform: "none", opacity: 1 },
    ], { duration: 460, delay: i * 55, easing: "cubic-bezier(.2,.8,.3,1)", fill: "both" }));
    const some = palavra.animate([{ opacity: 1, transform: "translate(-50%,-50%)" }, { opacity: 0, transform: `translate(-50%,-50%) scale(${calmo ? 1 : 1.12})` }], { duration: 420, delay: 1950, easing: "ease-in", fill: "forwards" });
    Promise.all([fim, some.finished, ...letras.map((a) => a.finished)]).catch(() => {}).then(() => box.remove());
    setTimeout(() => box.remove(), 4000);
    return;
  }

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
