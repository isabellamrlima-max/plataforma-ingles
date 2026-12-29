import { requireRole, logout, toast, friendlyError, registerSW, setTitle, renderAvatar } from "../lib/core.js";
import { carregarAluno, definirNivel, subiuDeNivel, contarHistorico, limparHistorico, excluirAluno } from "../lib/alunos-api.js";
import { niveisPermitidos } from "../lib/homework-api.js";
import { esc, icon, seloListening, renderQuestao, preencherRespostas, mostrarCorrecao } from "../lib/questoes.js";
import { folhasDoAluno, daAula } from "../lib/folhas-api.js";
import { minhaAgenda, STATUS } from "../lib/agenda-api.js";
import { minhasAulas } from "../lib/aulas-api.js";
import { listaComBusca, buscaData } from "../lib/lista-ui.js";
import { abrirCorrecao } from "../lib/correcao-ui.js";
import { abrirEnviarHomework } from "../lib/enviar-hw-ui.js";
import { listarEnvios, entregasPorAlunoHw, situacao, dispensar, excluirEnvio } from "../lib/envios-api.js";
import { listarAlunosBasico } from "../lib/alunos-api.js";

setTitle("Aluno");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("professora");
const uid = new URLSearchParams(location.search).get("id");
const nota = (n) => String(n).replace(".", ",");
const dataHora = (iso) => iso
  ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })
  : "";
const fmtData = (s) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "");
let dados = null;

function nivelHint(n) {
  $("nivel-hint").textContent = n
    ? `Faz homework de: ${niveisPermitidos(n).join(", ")}.`
    : "Sem nível definido: todos os homeworks ficam liberados.";
}

function renderStats() {
  const d = dados;
  const tiles = [
    ["Envios", d.envios],
    ["Média", d.media !== null ? nota(d.media) : "—"],
    ["Último envio", d.ultimo ? new Date(d.ultimo).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }) : "—"],
    ["Não vistos", d.pendentes],
  ];
  $("stats").innerHTML = tiles.map(([l, v]) => `<div class="stat"><span class="eyebrow">${l}</span><b>${v}</b></div>`).join("");
}

const aCorrigir = (t) => t.pendente_correcao && !t.correcao && t.nota_professora == null;
function tagNota(t) {
  if (aCorrigir(t)) return `<span class="tag warn">A corrigir</span>${t.notaFinal !== null ? ` <span class="hint">parcial ${nota(t.notaFinal)}</span>` : ""}`;
  if (t.notaFinal === null) return `<span class="tag done">Enviado</span>`;
  const cls = t.notaFinal >= 7 ? "pub" : t.notaFinal >= 5 ? "done" : "bad";
  return `<span class="tag ${cls}">Nota ${nota(t.notaFinal)}</span>`;
}

function renderTentativas() {
  const l = dados.tentativas;
  $("attempts").innerHTML = l.length ? l.map((t, i) => `
    <details class="attempt" data-i="${i}">
      <summary>
        <div class="attempt-main">
          ${seloListening(t.homework)}
          <h3 class="hw-title">${esc(t.homework?.titulo || "Homework removido")}</h3>
          <div class="hw-meta" style="margin-top:4px">
            ${t.homework ? `<span>${esc(t.homework.nivel)}</span><span>${esc(t.homework.conteudo)}</span>` : ""}
            <span>${dataHora(t.enviado_em)}</span>
          </div>
          <div class="attempt-score">
            ${tagNota(t)}
            ${t.automaticas ? `<span class="hint">${t.acertos} de ${t.automaticas} certas</span>` : ""}
            ${t.pendente_correcao ? `<button class="act ${aCorrigir(t) ? "act-forte" : ""}" type="button" data-corrigir="${esc(t.id)}">${icon("edit")}${aCorrigir(t) ? "Corrigir resposta escrita" : "Ver / mudar correção"}</button>` : ""}
          </div>
        </div>
        <span class="attempt-toggle" aria-hidden="true"></span>
      </summary>
      <div class="attempt-body q-list"></div>
    </details>`).join("")
    : `<div class="empty"><strong>Nenhum homework enviado ainda</strong>Quando o aluno enviar, as respostas aparecem aqui.</div>`;
  listaComBusca($("attempts"), { item: ":scope > .attempt", busca: false }); // os 5 últimos e "Mostrar mais"
}

// ---------- Boards e aulas do aluno ----------
const dataCurta = (d) => {
  const [y, m, dd] = d.split("-").map(Number);
  const t = new Date(y, m - 1, dd).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short", year: "numeric" }).replace(/\./g, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
};
async function renderAulas() {
  let boards = [], agenda = [], aulas = [];
  try { [boards, agenda, aulas] = await Promise.all([folhasDoAluno(uid), minhaAgenda(uid, { todas: true }), minhasAulas(uid)]); }
  catch (err) { toast(friendlyError(err)); }

  // destaque: o último Board, para dar sequência na próxima aula
  const ultimo = boards.find((f) => !f.importado) || boards[0];
  $("sec-continuar").hidden = !ultimo;
  if (ultimo) {
    const proxima = ultimo.concluida && ultimo.liberado_ate ? ultimo.liberado_ate + 1 : null;
    $("board-ultimo").innerHTML = `
      <article class="board-destaque">
        ${ultimo.capa ? `<img src="${esc(ultimo.capa)}" alt="">` : `<span class="mat-nocapa">Board</span>`}
        <div class="bd-info">
          <span class="eyebrow">Último Board</span>
          <h3>${esc(ultimo.titulo)}</h3>
          <p>Aula de ${fmtData(ultimo.data)}${ultimo.hora ? ` · ${esc(ultimo.hora)}` : ""} ·
            ${ultimo.concluida ? `<b>concluído</b>${ultimo.liberado_ate ? `, parou na página ${ultimo.liberado_ate}` : ""}` : "<b>em andamento</b>"}</p>
          <div class="bd-acoes">
            <a class="btn btn-primary" href="folha.html?id=${encodeURIComponent(ultimo.id)}${proxima ? `&pagina=${proxima}` : ""}">${proxima ? `Continuar da página ${proxima}` : "Abrir Board"}</a>
            <a class="btn btn-soft" href="prof-material.html?id=${encodeURIComponent(ultimo.material)}">Usar em outra aula</a>
          </div>
        </div>
      </article>`;
  }

  // linha do tempo: cada aula da agenda com tema, Boards e homework
  const porConteudo = Object.fromEntries(aulas.map((a) => [a.id, a]));
  const usadas = new Set();
  const itens = agenda.filter((g) => g.status !== "cancelada").map((g) => {
    const tema = g.conteudo_id ? porConteudo[g.conteudo_id] : null;
    if (tema) usadas.add(tema.id);
    return { data: g.data, hora: g.hora, status: g.status, tema, boards: boards.filter((f) => daAula(f, g.id)) };
  });
  // aulas registradas sem estar na agenda (antigas) e Boards sem aula (importados)
  aulas.filter((a) => !usadas.has(a.id)).forEach((a) => itens.push({ data: a.data, hora: "", status: null, tema: a, boards: [] }));
  boards.filter((f) => !f.aula).forEach((f) => {
    const mesmo = itens.find((x) => x.data === f.data && !x.hora);
    mesmo ? mesmo.boards.push(f) : itens.push({ data: f.data, hora: "", status: null, tema: null, boards: [f] });
  });
  itens.sort((a, b) => b.data.localeCompare(a.data) || (b.hora || "").localeCompare(a.hora || ""));

  const notaDe = (hw) => {
    const ts = dados.tentativas.filter((t) => t.hw === hw);
    if (!ts.length) return `<span class="tag">Não fez</span>`;
    const m = Math.max(...ts.map((t) => t.notaFinal ?? -1));
    return m < 0 ? `<span class="tag done">Enviado</span>` : `<span class="tag ${m >= 7 ? "pub" : m >= 5 ? "done" : "bad"}">Nota ${nota(m)}</span>`;
  };
  const selo = (st) => (!st ? "" : st === "falta" ? `<span class="done-pill miss">Falta</span>` : st === "realizada" ? `<span class="done-pill">${icon("check")}Dada</span>` : `<span class="done-pill warn">${STATUS[st]}</span>`);
  const pintar = () => {

    $("aulas-tl").innerHTML = itens.length ? itens.map((x) => `
      <article class="tl-aula" data-busca="${buscaData(x.data)}">
        <div class="tl-top"><span class="eyebrow">${dataCurta(x.data)}${x.hora ? ` · ${esc(x.hora)}` : ""}</span>${selo(x.status)}</div>
        <h3 class="hw-title ${x.tema ? "" : "muted"}">${x.tema ? esc(x.tema.tema) : x.status === "agendada" ? "Próxima aula" : "Tema não registrado"}</h3>
        ${x.boards.length ? `<div class="tl-linha"><span class="tl-rot">Board</span>${x.boards.map((f) => `<a class="hw-pill" href="folha.html?id=${encodeURIComponent(f.id)}">${icon("edit")}${esc(f.titulo)}${f.concluida ? ` · concluído${f.liberado_ate ? ` até a pág. ${f.liberado_ate}` : ""}` : " · em andamento"}</a>`).join("")}</div>` : ""}
        ${x.tema?.homeworks?.length ? `<div class="tl-linha"><span class="tl-rot">Homework</span>${x.tema.homeworks.map((h) => `<span class="tl-hw"><a class="hw-pill" href="prof-homework-editor.html?id=${encodeURIComponent(h.id)}">${icon("homework")}${esc(h.titulo)}</a>${notaDe(h.id)}</span>`).join("")}</div>` : ""}
      </article>`).join("")
      : `<div class="empty"><strong>Nenhuma aula ainda</strong>As aulas da agenda aparecem aqui com o Board e o homework de cada uma.</div>`;
    $("aulas-mais").hidden = true;
    listaComBusca($("aulas-tl"), { item: ":scope > .tl-aula" });
  };
  pintar();
}

// monta a correção só quando a professora abre a tentativa
function abrir(det) {
  const body = det.querySelector(".attempt-body");
  if (body.dataset.ok) return;
  body.dataset.ok = "1";
  const t = dados.tentativas[Number(det.dataset.i)];
  const qs = t.questoes.filter((q) => (t.detalhes || []).some((d) => d.id === q.id) || q.id in (t.respostas || {}));
  if (!qs.length) { body.innerHTML = `<p class="hint">As questões deste homework foram alteradas ou removidas.</p>`; return; }
  body.innerHTML = qs.map((q, n, l) => renderQuestao(q, n + 1, l[n - 1])).join("");
  import("../lib/audios-api.js").then((m) => m.prepararAudios(body)).catch(() => {});
  preencherRespostas(body, t.respostas || {});
  const pontos = Object.fromEntries((t.detalhes || []).map((d) => [d.id, d.pontos]));
  mostrarCorrecao(body, qs, {
    detalhes: qs.map((q) => {
      const { fonte: _f, ...gab } = q.gabarito || {};
      return { id: q.id, pontos: q.tipo === "escrita" ? null : (pontos[q.id] ?? 0), gabarito: gab };
    }),
  });
  // questões que o aluno deixou em branco
  qs.forEach((q) => {
    if (!(q.id in (t.respostas || {}))) {
      const fb = body.querySelector(`.q[data-q="${CSS.escape(q.id)}"] .q-feedback b`);
      if (fb) fb.textContent += " · em branco";
    }
  });
}

// ---------- Homeworks enviados (fora da aula) ----------
let envios = [];
const hojeTxt = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const ddmm = (s) => (s ? new Date(s.length === 10 ? s + "T12:00" : s).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : "");
const SIT = { feito: ["done", "Feito"], pendente: ["warn", "Ainda não fez"], atrasado: ["bad", "Prazo vencido"], dispensado: ["", "Dispensado"] };
async function renderEnvios() {
  const box = $("envios");
  try {
    const [l, ent] = await Promise.all([listarEnvios(uid), entregasPorAlunoHw([uid])]);
    envios = l;
    const hoje = hojeTxt();
    box.innerHTML = l.length ? l.map((e) => `<article class="envio-card">
      <div class="envio-top"><span class="eyebrow">Enviado em ${ddmm(e.criado_em)}${e.prazo ? ` · prazo ${ddmm(e.prazo)}` : ""}</span>
        <button class="act danger" type="button" data-envio-del="${esc(e.id)}" title="Excluir este envio">${icon("trash")}</button></div>
      ${e.mensagem ? `<p class="envio-msg">“${esc(e.mensagem)}”</p>` : ""}
      <ul class="envio-hws">${e.homeworks.map((h) => {
        const s = situacao(e, uid, h.id, ent, hoje);
        const [cls, txt] = SIT[s.st];
        return `<li><span>${icon("homework")}${esc(h.titulo)}</span><span class="tag ${cls}">${txt}${s.st === "feito" ? ` · ${ddmm(s.em)}${s.nota != null ? ` · nota ${String(s.nota).replace(".", ",")}` : ""}` : ""}</span>
          ${["pendente", "atrasado"].includes(s.st) ? `<button class="text-link" type="button" data-dispensar="${esc(e.id)}" data-hw="${esc(h.id)}">Dispensar</button>` : ""}</li>`;
      }).join("")}</ul>
    </article>`).join("") : `<p class="hint">Nada enviado fora das aulas. Use “Enviar homework” quando o aluno faltar ou a aula for remarcada.</p>`;
  } catch (err) { box.innerHTML = `<p class="hint">Não foi possível carregar os envios.</p>`; }
}

if (p) {
  $("logout").addEventListener("click", logout);
  try {
    dados = await carregarAluno(uid);
    const a = dados.aluno;
    setTitle(a.nome);
    $("nome").textContent = a.nome;
    $("contato").innerHTML = [esc(a.email), a.telefone ? esc(a.telefone) : "", a.data_nascimento ? `Nasc. ${fmtData(a.data_nascimento)}` : "",
      a.criado_em ? `Aluno desde ${new Date(a.criado_em).toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}` : ""]
      .filter(Boolean).map((x) => `<span>${x}</span>`).join("");
    renderAvatar($("avatar"), a);
    $("btn-senha").hidden = String(uid).startsWith("ext_");
    $("link-rel").href = `relatorio.html?aluno=${encodeURIComponent(uid)}`;
    $("nivel").value = a.nivel || "";
    nivelHint(a.nivel);
    renderStats();
    renderTentativas();
    renderAulas();
    renderEnvios();
  } catch (err) {
    $("nome").textContent = "Aluno não encontrado";
    toast(friendlyError(err));
  }

  $("btn-senha").addEventListener("click", async () => {
    const { abrirLinkSenha } = await import("../lib/senha-ui.js");
    abrirLinkSenha({ id: uid, ...dados?.aluno });
  });

  let todosAlunos = null;
  $("btn-enviar-hw").addEventListener("click", async () => {
    if (!todosAlunos) { try { todosAlunos = await listarAlunosBasico(); } catch { todosAlunos = [dados.aluno]; } }
    if (await abrirEnviarHomework({ alunos: todosAlunos, para: [uid], titulo: dados?.aluno?.nome || "" })) renderEnvios();
  });
  $("envios").addEventListener("click", async (e) => {
    const d = e.target.closest("[data-dispensar]");
    if (d) { try { await dispensar(d.dataset.dispensar, uid, d.dataset.hw); toast("Dispensado."); renderEnvios(); } catch (err) { toast(friendlyError(err)); } return; }
    const x = e.target.closest("[data-envio-del]");
    if (x && confirm("Excluir este envio? O aluno deixa de ver na lista “Enviados pela teacher”.")) {
      try { await excluirEnvio(x.dataset.envioDel); toast("Envio excluído."); renderEnvios(); } catch (err) { toast(friendlyError(err)); }
    }
  });

  $("nivel").addEventListener("change", async (e) => {
    const novo = e.target.value || null;
    e.target.disabled = true;
    try {
      const subiu = subiuDeNivel(dados.aluno.nivel || null, novo);
      await definirNivel(uid, novo, dados.aluno.nivel || null);
      dados.aluno.nivel = novo;
      nivelHint(novo);
      toast(novo ? `Nível alterado para ${novo}.${subiu ? " O aluno vai ver o aviso de “Level up” ao entrar no app." : ""}` : "Nível removido: todos os homeworks liberados.");
    } catch (err) {
      e.target.value = dados.aluno.nivel || "";
      toast(friendlyError(err));
    }
    e.target.disabled = false;
  });

  $("attempts").addEventListener("toggle", (e) => { if (e.target.open) abrir(e.target); }, true);
  $("attempts").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-corrigir]"); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (await abrirCorrecao(b.dataset.corrigir, (dados.aluno?.nome || "").split(" ")[0])) location.reload();
  });
}

// ---------- Limpar histórico / excluir aluno ----------
if (p && dados) {
  const nome = dados.aluno.nome || "Aluno";
  const primeiro = nome.split(/\s+/)[0];
  const fecharTudo = () => document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  document.querySelectorAll("dialog").forEach((d) => {
    d.querySelectorAll("[data-close]").forEach((x) => x.addEventListener("click", () => d.close()));
    d.addEventListener("click", (ev) => { if (ev.target === d) d.close(); });
  });

  $("btn-limpar").addEventListener("click", async () => {
    $("l-nome").textContent = nome;
    ["l-hw", "l-aulas", "l-fin"].forEach((id) => { $(id).checked = false; });
    $("l-alert").className = "alert";
    $("dlg-limpar").showModal();
    try {
      const n = await contarHistorico(uid);
      $("l-hw-n").textContent = `${n.homework} envio(s) de homework, com notas e acertos/erros.`;
      $("l-aulas-n").textContent = `${n.aulas} registro(s) de agenda e aulas. Aulas em grupo continuam para os outros alunos.`;
      $("l-fin-n").textContent = `${n.financeiro} pacote(s) e pagamentos.`;
    } catch { /* os textos padrão continuam */ }
  });
  $("f-limpar").addEventListener("submit", async (e) => {
    e.preventDefault();
    const partes = { homework: $("l-hw").checked, aulas: $("l-aulas").checked, financeiro: $("l-fin").checked };
    if (!partes.homework && !partes.aulas && !partes.financeiro) {
      $("l-alert").className = "alert err show"; $("l-alert").textContent = "Marque pelo menos uma opção."; return;
    }
    const nomes = [partes.homework && "homeworks", partes.aulas && "aulas", partes.financeiro && "financeiro"].filter(Boolean).join(", ");
    if (!confirm(`Apagar ${nomes} de ${nome}? Isso não pode ser desfeito.`)) return;
    $("l-ok").disabled = true;
    try {
      await limparHistorico(uid, partes);
      fecharTudo();
      toast("Histórico apagado.");
      setTimeout(() => location.reload(), 700);
    } catch (err) { $("l-alert").className = "alert err show"; $("l-alert").textContent = friendlyError(err); }
    $("l-ok").disabled = false;
  });

  $("btn-excluir").addEventListener("click", () => {
    $("x-nome").textContent = nome;
    $("x-palavra").textContent = primeiro;
    $("x-confirma").value = "";
    $("x-ok").disabled = true;
    $("x-alert").className = "alert";
    $("dlg-excluir").showModal();
    $("x-confirma").focus();
  });
  $("x-confirma").addEventListener("input", () => {
    $("x-ok").disabled = $("x-confirma").value.trim().toLowerCase() !== primeiro.toLowerCase();
  });
  $("f-excluir").addEventListener("submit", async (e) => {
    e.preventDefault();
    if ($("x-ok").disabled) return;
    $("x-ok").disabled = true;
    try {
      await excluirAluno(uid);
      fecharTudo();
      toast(`${primeiro} foi excluído(a).`);
      setTimeout(() => location.replace("prof-alunos.html"), 900);
    } catch (err) {
      $("x-alert").className = "alert err show"; $("x-alert").textContent = friendlyError(err);
      $("x-ok").disabled = false;
    }
  });
}
