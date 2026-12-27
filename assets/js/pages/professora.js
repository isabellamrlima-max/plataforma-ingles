import { convidarInstalacao } from "../lib/instalar.js";
import { requireRole, logout, renderAvatar, firstName, bindSoon, registerSW, setTitle } from "../lib/core.js";
import { contarPendentes } from "../lib/convites-api.js";
import { listarPeriodo, hojeTexto, horaFim, jaComecou } from "../lib/agenda-api.js";
import { todasAsFolhas, daAula } from "../lib/folhas-api.js";
import { lerSala, linkDaAula } from "../lib/rotina-api.js";
import { resumoGeral } from "../lib/financeiro-api.js";
import { abrirWhats, ICONE_WHATS } from "../lib/whats-ui.js";
import { abrirEncerrar } from "../lib/encerrar-aula.js";
import { calcularPendencias } from "../lib/pendencias-api.js";
import { esc, icon } from "../lib/questoes.js";
import { listarParaAgenda } from "../lib/externos-api.js";
import("../lib/gcal.js").then(async (g) => { await g.statusAutomatico(); g.instalarAviso(); return g.sincronizarJanela(); }).catch(() => {}); // Google Agenda em dia (sem abrir janela)

setTitle("Área da professora");
registerSW();

const p = await requireRole("professora");
if (p) import("../lib/push-ui.js").then((m) => m.oferecerAvisos(p)).catch(() => {}); // avisos no celular (comentários e reações nas Tips)
if (p) {

  document.getElementById("logout").addEventListener("click", logout);

  // Financeiro: quantos alunos com pagamento pendente
  import("../lib/financeiro-api.js").then(async (m) => {
    const { porAluno } = await m.resumoGeral();
    const rs = Object.values(porAluno);
    const conferir = rs.filter((r) => r.emAnalise?.length).length;
    const n = rs.filter((r) => r.pendente).length;
    if (conferir) document.getElementById("fin-sub").textContent = `${conferir} pagamento(s) Pix para conferir`;
    else if (n) document.getElementById("fin-sub").textContent = `${n} aluno(s) com pagamento pendente`;
  }).catch(() => {});

  // ---------- Hoje: as aulas do dia, com alertas e botões rápidos ----------
  const box = document.getElementById("agenda");
  const hoje = hojeTexto();
  const hojeTxt = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
  document.getElementById("hoje-data").textContent = hojeTxt.charAt(0).toUpperCase() + hojeTxt.slice(1);
  let alunos = [];
  async function pintarHoje() {
    try {
      const [aulas, al, folhas, sala, fin] = await Promise.all([
        listarPeriodo(hoje, hoje), listarParaAgenda(), todasAsFolhas().catch(() => []), lerSala().catch(() => ""),
        resumoGeral().catch(() => ({ porAluno: {} })),
      ]);
      alunos = al;
      const mapa = Object.fromEntries(alunos.map((a) => [a.id, a]));
      // próximas aulas em cima (a próxima primeiro); as já dadas / faltas vão para o fim
      const ativas = aulas.filter((a) => a.status !== "cancelada")
        .sort((a, b) => (a.status === "agendada" ? 0 : 1) - (b.status === "agendada" ? 0 : 1) || a.hora.localeCompare(b.hora));
      const alerta = (uid, aula) => {
        if (String(uid).startsWith("ext_")) return `<span class="tag ext">Aluno externo</span>`; // não tem pacote no app
        const r = fin.porAluno[uid];
        if (r?.mensal) return r.pendente ? `<span class="tag bad">Mensalidade em atraso</span>` : "";
        if (!r || r.situacao === "sem") return `<span class="tag bad">Sem pacote</span>`;
        const t = [];
        if (r.semPacote.length || r.situacao === "acabou") t.push(`<span class="tag bad">Pacote acabou</span>`);
        else if (aula.status === "agendada" && r.atual?.restantes === 1) t.push(`<span class="tag warn">Última aula do pacote</span>`);
        if (r.naoPagos.length) t.push(`<span class="tag bad">Pagamento pendente</span>`);
        return t.join("");
      };
      const conf = (aula, uid) => {
        const c = aula.confirmacoes?.[uid];
        return c === "confirmada" ? `<span class="tag pub">Confirmou</span>` : c === "remarcar" ? `<span class="tag warn">Pediu para remarcar</span>` : "";
      };
      // "Em aula": no horário da aula, ou com o Board dela já iniciado hoje
      const agoraMin = new Date().getHours() * 60 + new Date().getMinutes();
      const minDe = (h) => { const [x, y] = h.split(":").map(Number); return x * 60 + y; };
      const hojeD = new Date().toDateString();
      const emAula = (a) => a.status === "agendada" && (
        (agoraMin >= minDe(a.hora) && agoraMin < minDe(a.hora) + Number(a.duracao || 60))
        || folhas.some((f) => daAula(f, a.id) && f.aula === a.id && !f.preparada && !f.reabrir && !f.concluida && f.iniciado_em && new Date(f.iniciado_em).toDateString() === hojeD));
      const selo = (a) => emAula(a) ? `<span class="done-pill em-aula"><i class="pulso"></i>Em aula</span>` : a.status === "realizada" ? `<span class="done-pill">${icon("check")}Dada</span>` : a.status === "falta" ? `<span class="done-pill miss">Falta</span>` : `<span class="done-pill warn">Agendada</span>`;
      box.innerHTML = ativas.length ? ativas.map((a) => {
        const bs = folhas.filter((f) => daAula(f, a.id));
        const unico = a.alunos.length === 1 ? alunos.find((x) => x.id === a.alunos[0]) : null;
        const link = linkDaAula(a, unico?.sala || sala);
        const aberta = a.status === "agendada";
        const soExt = a.alunos.length > 0 && a.alunos.every((u) => String(u).startsWith("ext_")); // fora do app: sem confirmar/encerrar
        return `<article class="hoje-aula ${aberta ? "" : "is-feita"}" data-item="${esc(a.id)}" data-dia="${esc(a.data)}" tabindex="0" role="link" aria-label="Ver detalhes da aula das ${esc(a.hora)}">
          <div class="hoje-top"><strong>${a.hora}<small>–${horaFim(a.hora, a.duracao)}</small></strong>${selo(a)}</div>
          ${a.tema ? `<div class="hoje-tema">${esc(a.tema)}</div>` : ""}
          <ul class="hoje-alunos">${a.alunos.map((uid) => `<li>
            <span class="avatar xs" data-av="${esc(uid)}"></span><b>${esc(mapa[uid]?.nome || "Aluno")}</b>${conf(a, uid)}${alerta(uid, a)}</li>`).join("")}</ul>
          <div class="hoje-acoes">
            ${bs.length ? bs.map((f) => `<a class="act primary" href="folha.html?id=${encodeURIComponent(f.id)}">${icon("edit")}${bs.length < 2 ? "Abrir Board" : new Set(bs.map((x) => x.aluno)).size === bs.length ? `Board · ${esc(firstName(f.aluno_nome))}` : esc(f.titulo.length > 28 ? f.titulo.slice(0, 26) + "…" : f.titulo)}</a>`).join("")
              : aberta && a.alunos.some((u) => !String(u).startsWith("ext_")) ? `<a class="act primary" href="prof-materiais.html?aula=${encodeURIComponent(a.id)}">${icon("plus")}Usar Board</a>` : ""}
            ${link && aberta && a.alunos.some((u) => String(u).startsWith("ext_")) ? `<a class="act" href="${esc(link)}" target="_blank" rel="noopener">${icon("link")}Entrar na sala</a>` : ""}
            ${aberta ? `<button class="act" type="button" data-whats="confirmar" data-id="${esc(a.id)}">${ICONE_WHATS}Confirmar</button>
              <button class="act" type="button" data-whats="link" data-id="${esc(a.id)}">${ICONE_WHATS}Enviar link</button>` : ""}
            ${soExt ? `<span class="hint">Aluno sem app · aula fora do app</span>` : `<button class="act ${aberta && jaComecou(a) ? "act-forte" : ""}" type="button" data-encerrar="${esc(a.id)}">${icon("check")}${aberta ? "Encerrar aula" : "Registro da aula"}</button>`}
          </div>
        </article>`;
      }).join("") : `<div class="empty"><strong>Agenda livre hoje</strong>As aulas do dia aparecem aqui, com o Board, o WhatsApp e “Encerrar aula”.</div>`;
      box.querySelectorAll("[data-av]").forEach((el) => { const s2 = mapa[el.dataset.av]; if (s2) renderAvatar(el, s2); });
      box.onclick = async (e) => {
        const w = e.target.closest("[data-whats]");
        if (w) return abrirWhats(ativas.find((x) => x.id === w.dataset.id), alunos, w.dataset.whats);
        const enc = e.target.closest("[data-encerrar]");
        if (enc) { await abrirEncerrar(ativas.find((x) => x.id === enc.dataset.encerrar), { alunos, aoSalvar: async () => { await pintarHoje(); pintarPendencias(); } }); return; }
        // clique no resto do cartão: detalhes da aula na Agenda (com editar)
        if (e.target.closest("a, button")) return;
        const card = e.target.closest("[data-item]");
        if (card) location.href = `prof-agenda.html?item=${encodeURIComponent(card.dataset.item)}&dia=${encodeURIComponent(card.dataset.dia)}`;
      };
      box.onkeydown = (e) => {
        const card = e.target.matches?.("[data-item]") && e.target;
        if (card && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); card.click(); }
      };
    } catch (err) {
      box.innerHTML = `<div class="empty"><strong>Agenda livre hoje</strong>As aulas do dia aparecem aqui.</div>`;
    }
  }
  await pintarHoje();

  // ---------- Pendências ----------
  async function pintarPendencias() {
    try {
      const { total, grupos } = await calcularPendencias();
      const num = document.getElementById("pend-num");
      num.hidden = !total; num.textContent = total > 99 ? "99+" : String(total);
      document.getElementById("pend-sub").textContent = total ? `${total} coisa(s) para resolver` : "Tudo em dia";
      const ban = document.getElementById("pend-banner");
      const enc = grupos.encerrar.length;
      ban.hidden = !enc;
      ban.innerHTML = enc ? `${icon("bell")}<span><b>${enc} aula(s) que já passaram ainda sem presença.</b> Toque para encerrar.</span>` : "";
    } catch { document.getElementById("pend-sub").textContent = "Aulas, pagamentos e homeworks"; }
  }
  pintarPendencias();
  bindSoon();

  // Quantos alunos ainda não fizeram o primeiro acesso
  try {
    const pend = await contarPendentes();
    if (pend) document.getElementById("pend-count").textContent = `${pend} aguardando primeiro acesso`;
  } catch {}
}

// Convite para instalar como app (iPhone: passo a passo; Android: botão)
if (p) convidarInstalacao({ perfil: p });
