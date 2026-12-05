// ============================================================
// SININHO — notificações de Tips e Avisos no topo das páginas do aluno.
// ============================================================
import { postsPublicados, naoLidos, marcarLidas, TIPOS_POST } from "./mural-api.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const quando = (s) => {
  const d = new Date(s), min = Math.round((Date.now() - d) / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  if (min < 24 * 60) return `há ${Math.round(min / 60)} h`;
  if (min < 7 * 24 * 60) return `há ${Math.round(min / 1440)} dia(s)`;
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
};

export async function instalarSininho(perfil) {
  const bar = document.querySelector(".topbar");
  if (!bar || bar.querySelector(".bell")) return;
  const wrap = document.createElement("div");
  wrap.className = "bell-wrap";
  wrap.innerHTML = `
    <button class="icon-btn round bell" type="button" aria-haspopup="true" aria-expanded="false" aria-label="Notificações">
      <svg aria-hidden="true"><use href="assets/icons/sprite.svg#bell"/></svg><span class="bell-count" hidden></span>
    </button>
    <div class="bell-panel" role="dialog" aria-label="Notificações" hidden>
      <div class="bell-head"><strong>Notificações</strong><a href="aluno-tips.html">Ver tudo</a></div>
      <div class="bell-list"><p class="hint">Carregando…</p></div>
    </div>`;
  const right = bar.querySelector("#logout");
  right ? bar.insertBefore(wrap, right) : bar.append(wrap);
  bar.classList.add("has-bell");

  const btn = wrap.querySelector(".bell"), panel = wrap.querySelector(".bell-panel"), count = wrap.querySelector(".bell-count");
  let posts = [], novos = [];
  try {
    posts = await postsPublicados();
    novos = naoLidos(posts, perfil);
  } catch { /* sem conexão: o sininho fica sem número */ }

  const pintar = () => {
    count.hidden = !novos.length;
    count.textContent = novos.length > 9 ? "9+" : String(novos.length);
    btn.setAttribute("aria-label", novos.length ? `Notificações: ${novos.length} nova(s)` : "Notificações");
    const ids = new Set(novos.map((p) => p.id));
    wrap.querySelector(".bell-list").innerHTML = posts.length ? posts.slice(0, 10).map((p) => `
      <a class="bell-item ${ids.has(p.id) ? "is-new" : ""}" href="aluno-tips.html#post-${esc(p.id)}">
        <span class="bell-ico ${p.tipo}"><svg aria-hidden="true"><use href="assets/icons/sprite.svg#${p.tipo === "aviso" ? "megaphone" : "bulb"}"/></svg></span>
        <span class="bell-txt"><small>${TIPOS_POST[p.tipo]} · ${quando(p.publicado_em)}</small><b>${esc(p.titulo)}</b></span>
      </a>`).join("")
      : `<p class="hint bell-empty">Nenhuma novidade por enquanto.</p>`;
  };
  pintar();

  const fechar = () => { panel.hidden = true; btn.setAttribute("aria-expanded", "false"); };
  btn.addEventListener("click", async (e) => {
    e.stopPropagation();
    const abrir = panel.hidden;
    panel.hidden = !abrir;
    btn.setAttribute("aria-expanded", String(abrir));
    if (abrir && novos.length) {
      // marca como lido, mas mantém o destaque nesta abertura
      count.hidden = true;
      try { await marcarLidas(perfil); } catch {}
      novos = [];
    }
  });
  document.addEventListener("click", (e) => { if (!wrap.contains(e.target)) fechar(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") fechar(); });
}
