// ============================================================
// LEVEL UP — aviso para o aluno quando a teacher sobe o nível dele.
// Aparece uma vez (na tela inicial); fechou (✕, Continuar ou Esc), não aparece mais.
// ============================================================
import { NIVEIS, subiuDeNivel, vistoAvisoNivel } from "./alunos-api.js";
import { firstName } from "./core.js";

const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ESTRELA = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l1.6 6.9 6.9 1.6-6.9 1.6L12 19.5l-1.6-6.9L3.5 11l6.9-1.6z" fill="#f2c27b"/></svg>`;
const CHECK = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const STAR = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.6 5.6 6.1.7-4.5 4.2 1.2 6.1L12 16.8l-5.4 3 1.2-6.1-4.5-4.2 6.1-.7z" fill="currentColor"/></svg>`;

export function mostrarLevelUp(p) {
  if (!p?.nivel_aviso || !subiuDeNivel(p.nivel_anterior, p.nivel) || document.getElementById("dlg-levelup")) return false;
  const atual = NIVEIS.indexOf(p.nivel);
  const d = document.createElement("dialog");
  d.id = "dlg-levelup"; d.className = "levelup"; d.setAttribute("aria-labelledby", "lu-tit");
  d.innerHTML = `
    <button type="button" class="lu-x" data-lu-fechar aria-label="Fechar">×</button>
    <div class="lu-arte" aria-hidden="true">
      <i class="lu-st s1">${ESTRELA}</i><i class="lu-st s2">${ESTRELA}</i><i class="lu-st s3">${ESTRELA}</i>
      <svg class="lu-voo" viewBox="0 0 400 90"><path d="M20 72 C 90 60, 120 78, 160 66 S 170 18, 150 22 S 150 70, 200 62 S 300 40, 330 30" fill="none" stroke="#e9c3bd" stroke-width="2.2" stroke-dasharray="6 7" stroke-linecap="round"/>
        <g transform="translate(330 30) rotate(-18)"><path d="M0 0 L46 -16 L18 10 Z" fill="#f5f1eb"/><path d="M18 10 L46 -16 L14 2 Z" fill="#d8cfc4"/><path d="M14 2 L18 10 L16 20 Z" fill="#b9ada2"/></g></svg>
    </div>
    <h2 class="lu-tit" id="lu-tit">Level up, ${esc(firstName(p.nome))}!</h2>
    <p class="lu-sub">Você passou do ${esc(p.nivel_anterior)} para o ${esc(p.nivel)}!</p>
    <ol class="lu-trilha" aria-label="Níveis">
      ${NIVEIS.map((n, i) => `<li class="${i < atual ? "feito" : i === atual ? "agora" : ""}"><span class="lu-bola">${i < atual ? CHECK : i === atual ? STAR : ""}</span><b>${esc(n)}</b></li>`).join("")}
    </ol>
    <button type="button" class="lu-ok" data-lu-fechar autofocus>Continuar</button>`;
  document.body.append(d);
  let fechado = false;
  const fechar = () => {
    if (fechado) return; fechado = true;
    vistoAvisoNivel(p.id).catch(() => {});
    d.classList.add("saindo");
    setTimeout(() => { d.close(); d.remove(); }, 220);
  };
  d.addEventListener("click", (e) => { if (e.target.closest("[data-lu-fechar]") || e.target === d) fechar(); });
  d.addEventListener("cancel", (e) => { e.preventDefault(); fechar(); });
  d.showModal();
  return true;
}
