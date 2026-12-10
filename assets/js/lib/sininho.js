// ============================================================
// SININHO — notificações de Tips, Avisos e Boards novos no topo das páginas do aluno.
// ============================================================
import { postsPublicados, naoLidos, marcarLidas, imgSrc, TIPOS_POST } from "./mural-api.js";
import { ouvirFolhasDoAluno, visiveisAoAluno } from "./folhas-api.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/** Prévia curta do texto: sem **, sem links, uma linha só. */
const previa = (t, n = 110) => {
  const s = String(t || "").replace(/\*\*/g, "").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
  return s.length > n ? s.slice(0, n).replace(/\s+\S*$/, "") + "…" : s;
};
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
      <div class="bell-head">
        <div><strong>Notificações</strong><small class="bell-sub"></small></div>
      </div>
      <div class="bell-list"><p class="hint bell-empty">Carregando…</p></div>
      <a class="bell-foot" href="aluno-tips.html">Ver todas as dicas e avisos<svg aria-hidden="true"><use href="assets/icons/sprite.svg#chev"/></svg></a>
    </div>`;
  const right = bar.querySelector(".topo-av") || bar.querySelector("#logout");
  right ? bar.insertBefore(wrap, right) : bar.append(wrap);
  bar.classList.add("has-bell");

  const btn = wrap.querySelector(".bell"), panel = wrap.querySelector(".bell-panel"), count = wrap.querySelector(".bell-count");
  let posts = [], novos = [], dicas = [], boards = [];
  // junta dicas/avisos e Boards; o número conta o que chegou depois da última leitura
  const juntar = () => {
    const itensBoard = visiveisAoAluno(boards).filter((f) => !f.importado).map((f) => ({
      id: "board-" + f.id, tipo: "board", folha: f.id, titulo: f.titulo, publicado_em: f.iniciado_em || f.criado_em,
      continua: !!f.aulas?.length,
      texto: f.aulas?.length
        ? `A teacher abriu de novo este Board para a aula de ${f.data.split("-").reverse().join("/")}${f.hora ? ` às ${f.hora}` : ""}. Continue de onde parou.`
        : `Board da aula de ${f.data.split("-").reverse().join("/")}${f.hora ? ` às ${f.hora}` : ""}.`,
    }));
    posts = [...dicas, ...itensBoard].sort((a, b) => String(b.publicado_em).localeCompare(String(a.publicado_em)));
    novos = naoLidos(posts, perfil);
  };
  const lerDicas = async () => { try { dicas = await postsPublicados(); } catch { /* sem conexão */ } };
  await lerDicas();
  juntar();

  const pintar = () => {
    count.hidden = !novos.length;
    count.textContent = novos.length > 9 ? "9+" : String(novos.length);
    btn.setAttribute("aria-label", novos.length ? `Notificações: ${novos.length} nova(s)` : "Notificações");
    const ids = new Set(novos.map((p) => p.id));
    wrap.querySelector(".bell-sub").textContent = novos.length
      ? `${novos.length} ${novos.length === 1 ? "novidade" : "novidades"}`
      : posts.length ? "Tudo em dia" : "";
    wrap.querySelector(".bell-list").innerHTML = posts.length ? posts.slice(0, 8).map((p) => {
      const img = p.tipo === "tip" && p.imagem ? imgSrc(p.imagem) : "";
      const txt = previa(p.texto);
      if (p.tipo === "board") {
        return `<a class="bell-item ${ids.has(p.id) ? "is-new" : ""}" href="folha.html?id=${encodeURIComponent(p.folha)}">
          <span class="bell-ico board"><svg aria-hidden="true"><use href="assets/icons/sprite.svg#edit"/></svg></span>
          <span class="bell-txt">
            <span class="bell-meta"><span class="bell-tag board">${p.continua ? "Board aberto de novo" : "Board novo"}</span>${quando(p.publicado_em)}${ids.has(p.id) ? '<span class="bell-dot" aria-label="nova"></span>' : ""}</span>
            <b>${esc(p.titulo)}</b>
            <span class="bell-prev">${esc(p.texto)}</span>
            <span class="bell-btn">${p.continua ? "Continuar meu Board" : "Abrir meu Board"}</span>
          </span>
        </a>`;
      }
      return `<a class="bell-item ${ids.has(p.id) ? "is-new" : ""}" href="aluno-tips.html#post-${esc(p.id)}">
        ${img ? `<img class="bell-thumb" src="${esc(img)}" alt="">`
              : `<span class="bell-ico ${p.tipo}"><svg aria-hidden="true"><use href="assets/icons/sprite.svg#${p.tipo === "aviso" ? "megaphone" : "bulb"}"/></svg></span>`}
        <span class="bell-txt">
          <span class="bell-meta"><span class="bell-tag ${p.tipo}">${TIPOS_POST[p.tipo]}</span>${quando(p.publicado_em)}${ids.has(p.id) ? '<span class="bell-dot" aria-label="nova"></span>' : ""}</span>
          <b>${esc(p.titulo)}</b>
          ${txt ? `<span class="bell-prev">${esc(txt)}</span>` : ""}
        </span>
      </a>`;
    }).join("")
      : `<div class="bell-empty-box"><span class="bell-ico"><svg aria-hidden="true"><use href="assets/icons/sprite.svg#bell"/></svg></span><b>Nenhuma novidade por enquanto</b><small>Quando a teacher publicar uma dica, um aviso ou um Board da sua aula, ele aparece aqui.</small></div>`;
  };
  pintar();

  // Board novo aparece na hora (a teacher iniciou a aula); dicas e avisos são conferidos a cada 2 min
  let primeira = true;
  ouvirFolhasDoAluno(perfil.id, (l) => {
    const antes = new Set(novos.map((x) => x.id));
    boards = l; juntar(); pintar();
    if (!primeira && novos.some((x) => x.tipo === "board" && !antes.has(x.id))) {
      btn.classList.remove("is-ping"); void btn.offsetWidth; btn.classList.add("is-ping");
    }
    primeira = false;
  }).catch(() => {});
  const atualizarDicas = async () => { await lerDicas(); juntar(); pintar(); };
  setInterval(() => { if (!document.hidden) atualizarDicas(); }, 120000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) atualizarDicas(); });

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
