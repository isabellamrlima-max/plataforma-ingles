// ============================================================
// REAÇÕES NA TELA — palminhas e estrelinhas coloridas por cima do Board.
// A teacher toca no botão; aparece para ela e, ao vivo, para o aluno.
// ============================================================
const CORES = ["#f2b84b", "#e9728a", "#9b7be0", "#4aa3e0", "#4fbf8a", "#f28c4b"];
const ESTRELA = (cor) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="${cor}" d="M12 1.8l2.9 6.2 6.8.8-5 4.7 1.3 6.7L12 16.9l-6 3.3 1.3-6.7-5-4.7 6.8-.8z"/></svg>`;
const r = (a, b) => a + Math.random() * (b - a);

/** tipo: "palmas" | "estrelas" */
export function celebrar(tipo) {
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
