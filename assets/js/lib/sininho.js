// ============================================================
// SININHO — notificações de Tips, Avisos e Boards novos no topo das páginas do aluno.
// ============================================================
import { postsPublicados, naoLidos, marcarLidas, imgSrc, TIPOS_POST } from "./mural-api.js";
import { ouvirFolhasDoAluno, visiveisAoAluno } from "./folhas-api.js";
import { minhasCorrecoes } from "./homework-api.js";
import { minhasAulas } from "./aulas-api.js";
import { meusEnvios } from "./envios-api.js";
import { meuResumo } from "./financeiro-api.js";
import { ouvirAvisosComunidade } from "./comunidade-api.js";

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

// "Vista" = o aluno clicou na notificação (ou abriu o Board). Guardado neste aparelho.
const chaveVistos = (uid) => `ispeak-vistos-${uid}`;
function lerVistos(uid) {
  try { const v = JSON.parse(localStorage.getItem(chaveVistos(uid))); return v && typeof v === "object" ? v : null; } catch { return null; }
}
export function marcarVisto(uid, id) {
  if (!uid || !id) return;
  try {
    const v = lerVistos(uid) || { desde: new Date().toISOString(), ids: [] };
    if (!v.ids.includes(id)) v.ids = [id, ...v.ids].slice(0, 300);
    localStorage.setItem(chaveVistos(uid), JSON.stringify(v));
  } catch { /* sem armazenamento */ }
}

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
      <a class="bell-foot" href="${perfil.papel === "professora" ? "prof-tips.html" : "aluno-tips.html"}">${perfil.papel === "professora" ? "Ver Tips e comentários" : "Ver todas as dicas e avisos"}<svg aria-hidden="true"><use href="assets/icons/sprite.svg#chev"/></svg></a>
    </div>`;
  const right = bar.querySelector(".topo-av") || bar.querySelector("#logout");
  right ? bar.insertBefore(wrap, right) : bar.append(wrap);
  bar.classList.add("has-bell");

  const btn = wrap.querySelector(".bell"), panel = wrap.querySelector(".bell-panel"), count = wrap.querySelector(".bell-count");
  let posts = [], novos = [], dicas = [], boards = [], correcoes = [], pagamento = null, falas = [], aulasHw = [], envios = [], aniversarios = [];
  // junta dicas/avisos e Boards; o número conta o que chegou depois da última leitura
  const juntar = () => {
    const itensBoard = visiveisAoAluno(boards).filter((f) => !f.importado).map((f) => ({
      id: "board-" + f.id, tipo: "board", folha: f.id, titulo: f.titulo, publicado_em: f.iniciado_em || f.criado_em,
      continua: !!f.aulas?.length,
      texto: f.aulas?.length
        ? `A teacher abriu de novo este Board para a aula de ${f.data.split("-").reverse().join("/")}${f.hora ? ` às ${f.hora}` : ""}. Continue de onde parou.`
        : `Board da aula de ${f.data.split("-").reverse().join("/")}${f.hora ? ` às ${f.hora}` : ""}.`,
    }));
    const itensCorr = correcoes.map((c) => ({
      id: "corr-" + c.id, tipo: "correcao", hw: c.hw, titulo: c.titulo, publicado_em: c.publicado_em,
      texto: `A teacher corrigiu seu homework${c.nota != null ? ` · nota ${String(c.nota).replace(".", ",")}` : ""}. Veja o que acertou e o que ajustar.`,
    }));
    const itensFala = falas.map((c) => ({ ...c, tipo: "comentario" }));
    // homework incluído na aula: um aviso por vez que a teacher incluiu (um ou vários juntos)
    const itensHw = envios.map((e) => ({
      id: `env-${e.id}`, tipo: "homework", publicado_em: e.criado_em, hws: e.homeworks,
      href: e.homeworks.length === 1 ? `aluno-homework-fazer.html?id=${encodeURIComponent(e.homeworks[0].id)}` : "aluno-homework.html#enviados",
      titulo: e.homeworks.length === 1 ? e.homeworks[0].titulo : `${e.homeworks.length} homeworks novos`,
      texto: `A teacher te enviou${e.homeworks.length === 1 ? " este homework" : `: ${e.homeworks.map((h) => h.titulo).join(" · ")}`}${e.prazo ? ` · prazo ${e.prazo.split("-").reverse().slice(0, 2).join("/")}` : ""}.${e.mensagem ? ` “${e.mensagem}”` : ""}`,
    }));
    for (const a of aulasHw) {
      const grupos = {};
      for (const h of a.homeworks) { const em = a.homeworks_em?.[h.id]; if (em) (grupos[em] ||= []).push(h); }
      for (const [em, hs] of Object.entries(grupos)) {
        itensHw.push({
          id: `hwa-${a.id}-${em}`, tipo: "homework", publicado_em: em, aula: a.id, hws: hs,
          titulo: hs.length === 1 ? hs[0].titulo : `${hs.length} homeworks novos`,
          texto: `${hs.length === 1 ? "Homework novo" : hs.map((h) => h.titulo).join(" · ")} — aula de ${a.data.split("-").reverse().join("/")}${a.tema ? ` (${a.tema})` : ""}.`,
        });
      }
    }
    // teacher: aniversário de aluno hoje — fica em destaque até ela tirar o aviso (nas Pendências)
    const itensAniv = aniversarios.map((a) => ({
      id: `aniv-${a.uid}`, tipo: "aniversario", publicado_em: new Date().toISOString(), uid: a.uid,
      titulo: `Aniversário de ${a.nome}`, texto: `Faz ${a.idade} anos hoje. Quer parabenizar?`,
    }));
    posts = [...itensAniv, ...(pagamento ? [pagamento] : []), ...dicas, ...itensBoard, ...itensCorr, ...itensFala, ...itensHw].sort((a, b) => (b.tipo === "aniversario") - (a.tipo === "aniversario") || (b.tipo === "pagamento") - (a.tipo === "pagamento") || String(b.publicado_em).localeCompare(String(a.publicado_em)));
    novos = naoLidos(posts.filter((x) => x.tipo !== "pagamento" && x.tipo !== "aniversario"), perfil);
  };
  const lerDicas = async () => {
    await Promise.all([
      perfil.papel === "professora" ? import("./aniversarios-api.js").then((m) => m.aniversariosHoje()).then((l) => { aniversarios = l; }).catch(() => {}) : null,
      perfil.papel === "aluno" ? postsPublicados().then((l) => { dicas = l; }).catch(() => {}) : null,
      perfil.papel === "aluno" ? minhasCorrecoes().then((l) => { correcoes = l; }).catch(() => {}) : null,
      perfil.papel === "aluno" ? minhasAulas(perfil.id).then((l) => { aulasHw = l; }).catch(() => {}) : null,
      perfil.papel === "aluno" ? meusEnvios(perfil.id).then((l) => { envios = l; }).catch(() => {}) : null,
      // pagamento pendente: fica no sininho (em destaque) só enquanto não estiver pago
      perfil.papel === "aluno" ? meuResumo(perfil.id).then((r) => {
        const analise = r?.pendente && (r.mensal ? r.atrasadas.every((x) => x.aviso_pagamento) : !r.semPacote.length && r.naoPagos.every((x) => x.aviso_pagamento));
        pagamento = r?.pendente && !analise ? {
          id: "pagamento", tipo: "pagamento", publicado_em: new Date().toISOString(),
          titulo: r.mensal ? "Mensalidade em atraso" : "Pagamento do pacote pendente",
          texto: "Faça o pagamento com Pix ou fale com a profa Isabella.",
        } : null;
      }).catch(() => {}) : null,
    ]);
  };
  await lerDicas();
  juntar();

  // Primeira vez neste aparelho: o que tem mais de 7 dias já conta como visto
  let vistos = lerVistos(perfil.id);
  if (!vistos) {
    vistos = { desde: new Date(Date.now() - 7 * 864e5).toISOString(), ids: [] };
    try { localStorage.setItem(chaveVistos(perfil.id), JSON.stringify(vistos)); } catch {}
  }
  const foiVista = (p) => vistos.ids.includes(p.id) || String(p.publicado_em || "") < vistos.desde;
  // Destaque: o que acabou de chegar; avisos e correções até o aluno abrir; pagamento enquanto não for pago.
  // Boards e dicas antigos não ficam destacados.
  const classe = (p, ids) =>
    p.tipo === "pagamento" || ids.has(p.id) || (["aviso", "correcao", "comentario", "homework"].includes(p.tipo) && !foiVista(p)) ? "is-new" : "is-vista";

  const pintar = () => {
    vistos = lerVistos(perfil.id) || vistos;
    const nBadge = novos.length + (pagamento ? 1 : 0) + aniversarios.length;
    count.hidden = !nBadge;
    count.textContent = nBadge > 9 ? "9+" : String(nBadge);
    btn.setAttribute("aria-label", novos.length ? `Notificações: ${novos.length} nova(s)` : "Notificações");
    const ids = new Set(novos.map((p) => p.id));
    wrap.querySelector(".bell-sub").textContent = novos.length
      ? `${novos.length} ${novos.length === 1 ? "novidade" : "novidades"}`
      : (() => { const n = posts.slice(0, 30).filter((x) => classe(x, ids) === "is-new").length;
          return n ? `${n} não ${n === 1 ? "vista" : "vistas"}` : posts.length ? "Tudo em dia" : ""; })();
    wrap.querySelector(".bell-list").innerHTML = posts.length ? posts.slice(0, 30).map((p) => {
      const img = p.tipo === "tip" && p.imagem ? imgSrc(p.imagem) : "";
      const txt = previa(p.texto);
      if (p.tipo === "aniversario") {
        return `<a class="bell-item is-new" data-id="${esc(p.id)}" href="prof-pendencias.html">
          <span class="bell-ico aniv" aria-hidden="true">🎂</span>
          <span class="bell-txt">
            <span class="bell-meta"><span class="bell-tag aniv">Aniversário</span>hoje<span class="bell-dot" aria-label="pendente"></span></span>
            <b>${esc(p.titulo)}</b>
            <span class="bell-prev">${esc(p.texto)}</span>
            <span class="bell-btn">Parabenizar</span>
          </span>
        </a>`;
      }
      if (p.tipo === "pagamento") {
        return `<a class="bell-item is-new" data-id="pagamento" href="aluno-financeiro.html">
          <span class="bell-ico pag"><svg aria-hidden="true"><use href="assets/icons/sprite.svg#megaphone"/></svg></span>
          <span class="bell-txt">
            <span class="bell-meta"><span class="bell-tag pag">Pagamento</span>pendente<span class="bell-dot" aria-label="pendente"></span></span>
            <b>${esc(p.titulo)}</b>
            <span class="bell-prev">${esc(p.texto)}</span>
            <span class="bell-btn">Pagar com Pix</span>
          </span>
        </a>`;
      }
      if (p.tipo === "homework") {
        const href = p.href || (p.hws.length === 1 ? `aluno-homework-fazer.html?id=${encodeURIComponent(p.hws[0].id)}` : `aluno-conteudos.html#aula-${encodeURIComponent(p.aula)}`);
        return `<a class="bell-item ${classe(p, ids)}" data-id="${esc(p.id)}" href="${href}">
          <span class="bell-ico hwk"><svg aria-hidden="true"><use href="assets/icons/sprite.svg#homework"/></svg></span>
          <span class="bell-txt">
            <span class="bell-meta"><span class="bell-tag hwk">${p.hws.length === 1 ? "Homework novo" : "Homeworks novos"}</span>${quando(p.publicado_em)}${classe(p, ids) === "is-new" ? '<span class="bell-dot" aria-label="não vista"></span>' : ""}</span>
            <b>${esc(p.titulo)}</b>
            <span class="bell-prev">${esc(p.texto)}</span>
            <span class="bell-btn">${p.hws.length === 1 ? "Fazer agora" : "Ver homeworks"}</span>
          </span>
        </a>`;
      }
      if (p.tipo === "comentario") {
        return `<a class="bell-item ${classe(p, ids)}" data-id="${esc(p.id)}" href="${perfil.papel === "professora" ? "prof-tips" : "aluno-tips"}.html${esc(p.link)}">
          <span class="bell-ico coment"><svg aria-hidden="true"><use href="assets/icons/sprite.svg#bulb"/></svg></span>
          <span class="bell-txt">
            <span class="bell-meta"><span class="bell-tag coment">${p.id.startsWith("rx") ? "Reação" : "Comentário"}</span>${quando(p.publicado_em)}${classe(p, ids) === "is-new" ? '<span class="bell-dot" aria-label="não vista"></span>' : ""}</span>
            <b>${esc(p.titulo)}</b>
            <span class="bell-prev">${esc(p.texto)}</span>
            <span class="bell-btn">${p.cid ? "Ver e responder" : "Ver a Tip"}</span>
          </span>
        </a>`;
      }
      if (p.tipo === "correcao") {
        return `<a class="bell-item ${classe(p, ids)}" data-id="${esc(p.id)}" href="aluno-homework-fazer.html?id=${encodeURIComponent(p.hw)}">
          <span class="bell-ico corr"><svg aria-hidden="true"><use href="assets/icons/sprite.svg#check"/></svg></span>
          <span class="bell-txt">
            <span class="bell-meta"><span class="bell-tag corr">Homework corrigido</span>${quando(p.publicado_em)}${classe(p, ids) === "is-new" ? '<span class="bell-dot" aria-label="não vista"></span>' : ""}</span>
            <b>${esc(p.titulo)}</b>
            <span class="bell-prev">${esc(p.texto)}</span>
            <span class="bell-btn">Ver correção</span>
          </span>
        </a>`;
      }
      if (p.tipo === "board") {
        return `<a class="bell-item ${classe(p, ids)}" data-id="${esc(p.id)}" href="folha.html?id=${encodeURIComponent(p.folha)}">
          <span class="bell-ico board"><svg aria-hidden="true"><use href="assets/icons/sprite.svg#edit"/></svg></span>
          <span class="bell-txt">
            <span class="bell-meta"><span class="bell-tag board">${p.continua ? "Board aberto de novo" : "Board novo"}</span>${quando(p.publicado_em)}${classe(p, ids) === "is-new" ? '<span class="bell-dot" aria-label="não vista"></span>' : ""}</span>
            <b>${esc(p.titulo)}</b>
            <span class="bell-prev">${esc(p.texto)}</span>
            <span class="bell-btn">${p.continua ? "Continuar meu Board" : "Abrir meu Board"}</span>
          </span>
        </a>`;
      }
      return `<a class="bell-item ${classe(p, ids)}" data-id="${esc(p.id)}" href="aluno-tips.html#post-${esc(p.id)}">
        ${img ? `<img class="bell-thumb" src="${esc(img)}" alt="">`
              : `<span class="bell-ico ${p.tipo}"><svg aria-hidden="true"><use href="assets/icons/sprite.svg#${p.tipo === "aviso" ? "megaphone" : "bulb"}"/></svg></span>`}
        <span class="bell-txt">
          <span class="bell-meta"><span class="bell-tag ${p.tipo}">${TIPOS_POST[p.tipo]}</span>${quando(p.publicado_em)}${classe(p, ids) === "is-new" ? '<span class="bell-dot" aria-label="não vista"></span>' : ""}</span>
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
  // interações nas Tips (comentários, respostas, @, reações) chegam na hora
  let primeiraFala = true;
  ouvirAvisosComunidade(perfil, (l) => {
    const antes = new Set(novos.map((x) => x.id));
    falas = l; juntar(); pintar();
    if (!primeiraFala && novos.some((x) => x.tipo === "comentario" && !antes.has(x.id))) { btn.classList.remove("is-ping"); void btn.offsetWidth; btn.classList.add("is-ping"); }
    primeiraFala = false;
  }).catch(() => {});
  if (perfil.papel === "aluno") ouvirFolhasDoAluno(perfil.id, (l) => {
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
      // marca como lido, mas mantém o destaque nesta abertura (pagamento pendente continua contando)
      count.hidden = !pagamento;
      count.textContent = "1";
      try { await marcarLidas(perfil); } catch {}
      novos = [];
    }
  });
  wrap.querySelector(".bell-list").addEventListener("click", (e) => {
    const item = e.target.closest(".bell-item");
    if (item) marcarVisto(perfil.id, item.dataset.id);
  });
  document.addEventListener("click", (e) => { if (!wrap.contains(e.target)) fechar(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") fechar(); });
}
