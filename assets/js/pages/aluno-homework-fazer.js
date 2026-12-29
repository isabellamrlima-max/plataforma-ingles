import { requireRole, logout, toast, friendlyError, registerSW, setTitle, setUnsaved } from "../lib/core.js";
import { carregarParaFazer, enviarRespostas, lerRascunho, salvarRascunho, apagarRascunho, pontosDaCorrecao } from "../lib/homework-api.js";
import { esc, icon, renderQuestao, wireQuestoes, lerTodas, mostrarCorrecao, preencherRespostas, blocoListening, avisoListening } from "../lib/questoes.js";
import { prepararAudios } from "../lib/audios-api.js";

setTitle("Homework");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("aluno");
const id = new URLSearchParams(location.search).get("id");
const nota = (n) => String(n).replace(".", ",");
let hw = null;
let sent = false;
let ultima = null;          // último envio: { respostas, detalhes }
let travadas = new Set();   // questões já acertadas (ficam prontas e travadas)
let tudoDoZero = false;     // "Refazer tudo do zero"
let timerRascunho = null;

/** O que o aluno já acertou no último envio (nota cheia na questão). */
function calcularTravadas() {
  travadas = new Set((ultima?.detalhes || []).filter((d) => d.pontos !== null && d.pontos >= 1).map((d) => d.id));
  // resposta escrita que a teacher corrigiu com nota cheia também fica pronta
  for (const [qid, c] of Object.entries(ultima?.correcao || {})) if (pontosDaCorrecao(c) >= 1) travadas.add(qid);
}

const ROT = { certo: "✓ Certo", parcial: "≈ Parcialmente certo", errado: "✗ Errado" };
const dataBr = (s) => (s ? new Date(s).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : "");
/** A correção que vale mostrar: a do último envio ou, se ele ainda não foi corrigido, a mais recente. */
function fonteCorrecao() {
  if (ultima?.correcao && Object.keys(ultima.correcao).length) return { c: ultima.correcao, atual: true };
  if (ultima?.anterior) return { c: ultima.anterior.correcao, atual: false, em: ultima.anterior.enviado_em, respostas: ultima.anterior.respostas };
  return null;
}
/** Mostra a correção da teacher dentro de cada questão escrita. */
function pintarCorrecaoNasQuestoes() {
  const f = fonteCorrecao();
  if (!f || tudoDoZero) return;
  $("questions").querySelectorAll(".q").forEach((el) => {
    const c = f.c[el.dataset.q];
    if (!c) return;
    const pts = Math.round(pontosDaCorrecao(c) * 100) / 10;
    const resp = f.atual ? "" : f.respostas?.[el.dataset.q];
    el.insertAdjacentHTML("beforeend", `<div class="q-corr ${esc(c.r || "")}">
      <div class="q-corr-head">Correção da teacher: ${ROT[c.r] || ""}<span class="tag done">Nota ${nota(pts)}/10</span></div>
      ${c.obs ? `<div class="q-corr-obs">${esc(c.obs)}</div>` : ""}
      ${!f.atual ? `<div class="q-corr-old">Correção do envio de ${dataBr(f.em)}${resp ? ` — você tinha respondido: “${esc(String(resp))}”` : ""}</div>` : ""}
    </div>`);
  });
}

function progress() {
  const done = Object.keys(lerTodas($("questions"))).length;
  setUnsaved(false); // as respostas são salvas sozinhas: não precisa avisar ao sair
  $("progress").textContent = `${done} de ${hw.questoes.length} respondida(s)`;
}

// ---------- Salvamento automático ----------
function agendarRascunho() {
  if (sent) return;
  clearTimeout(timerRascunho);
  $("autosave").textContent = "Salvando…";
  timerRascunho = setTimeout(async () => {
    try {
      await salvarRascunho(hw.id, lerTodas($("questions")));
      $("autosave").textContent = "✓ Respostas salvas";
    } catch { $("autosave").textContent = "Sem conexão: salvo neste aparelho"; }
  }, 1200);
}

function mensagem(n) {
  if (n === null) return "Suas respostas foram enviadas para a teacher.";
  if (n >= 9) return "Excellent work! Keep it up.";
  if (n >= 7) return "Great job! You're doing well.";
  if (n >= 5) return "Good effort — review the corrections below.";
  return "Don't give up! Check the answers and try again.";
}

function avisoTopo() {
  const box = $("last-try");
  const e = hw.entrega;
  if (!e) { box.hidden = true; return; }
  const n = e.nota_professora ?? e.nota;
  const total = hw.questoes.length;
  const certas = travadas.size;
  let txt = `Você já fez este homework${n != null ? ` · última nota <b>${nota(n)}</b>` : ""}.`;
  if (!tudoDoZero && ultima) {
    txt += certas === total
      ? " Você acertou todas! 🎉"
      : certas
        ? ` As <b>${certas}</b> que você acertou já estão prontas: refaça só ${total - certas === 1 ? "a que errou" : `as <b>${total - certas}</b> que errou`}.`
        : " Refaça as questões com calma.";
    if (certas) txt += ` <button class="text-link" type="button" id="do-zero">Refazer tudo do zero</button>`;
  }
  // correção da teacher nas respostas escritas
  const f = fonteCorrecao();
  if (f) {
    const ls = hw.questoes.map((q, i) => [q, i]).filter(([q]) => f.c[q.id]).map(([q, i]) =>
      `<li><b>Questão ${i + 1}</b> — ${ROT[f.c[q.id].r] || ""} · nota ${nota(Math.round(pontosDaCorrecao(f.c[q.id]) * 100) / 10)}${f.c[q.id].obs ? `<br><span class="corr-obs">${esc(f.c[q.id].obs)}</span>` : ""}</li>`);
    const notaT = f.atual ? e.nota_professora : ultima.anterior?.nota_professora;
    const com = f.atual ? e.comentario : ultima.anterior?.comentario;
    txt += `<div class="corr-box"><b class="corr-titulo">✓ Corrigido pela teacher${notaT != null ? ` · nota final ${nota(notaT)}` : ""}</b>
      ${!f.atual ? `<small>Correção do seu envio de ${dataBr(f.em)}. O envio mais novo ainda aguarda correção.</small>` : ""}
      ${ls.length ? `<ul class="corr-lista">${ls.join("")}</ul>` : ""}
      ${com ? `<div><i>Teacher:</i> ${esc(com)}</div>` : ""}</div>`;
  } else {
    if (e.pendente_correcao && e.nota_professora == null) txt += `<br><small>Sua resposta escrita está aguardando a correção da teacher.</small>`;
    if (e.comentario) txt += `<br><i>Teacher:</i> ${esc(e.comentario)}`;
  }
  box.hidden = false;
  box.innerHTML = txt;
  $("do-zero")?.addEventListener("click", () => {
    if (!confirm("Apagar as respostas certas e refazer todas as questões?")) return;
    tudoDoZero = true;
    apagarRascunho(hw.id);
    draw({ semRascunho: true });
  });
}

async function draw({ semRascunho = false } = {}) {
  sent = false;
  $("result").hidden = true;
  $("questions").innerHTML = avisoListening(hw) + blocoListening(hw) + hw.questoes.map((q, n, l) => renderQuestao(q, n + 1, l[n - 1])).join("");
  prepararAudios($("questions"));
  $("btn-send").disabled = false;
  $("btn-send").textContent = "Enviar respostas";

  // 1) o que já está certo vem pronto e travado
  const usarTravadas = !tudoDoZero && ultima;
  if (usarTravadas) {
    const manter = {};
    for (const qid of travadas) manter[qid] = ultima.respostas[qid];
    // respostas escritas ainda sem nota da professora também continuam
    (ultima.detalhes || []).filter((d) => d.pontos === null).forEach((d) => { manter[d.id] = ultima.respostas[d.id]; });
    preencherRespostas($("questions"), manter);
    $("questions").querySelectorAll(".q").forEach((el) => {
      if (!travadas.has(el.dataset.q)) return;
      el.classList.add("is-locked");
      el.querySelectorAll("input, select, textarea, button").forEach((i) => (i.disabled = true));
      el.insertAdjacentHTML("beforeend", `<p class="locked-note">${icon("check")}Você já acertou esta questão</p>`);
    });
  }

  // 2) o que o aluno estava fazendo e não enviou (rascunho)
  if (!semRascunho) {
    const r = await lerRascunho(hw.id).catch(() => null);
    if (r?.respostas) {
      const livres = Object.fromEntries(Object.entries(r.respostas).filter(([qid]) => !travadas.has(qid) || !usarTravadas));
      preencherRespostas($("questions"), livres);
      if (Object.keys(livres).length) $("autosave").textContent = "✓ Continuando de onde você parou";
    }
  }

  avisoTopo();
  pintarCorrecaoNasQuestoes();
  progress();
  // começa pela primeira questão a refazer
  if (usarTravadas && travadas.size) {
    $("questions").querySelector(".q:not(.is-locked)")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

async function send() {
  if (sent) { await draw(); scrollTo({ top: 0, behavior: "smooth" }); return; }
  const respostas = lerTodas($("questions"));
  const falta = hw.questoes.length - Object.keys(respostas).length;
  if (falta && !confirm(`Faltam ${falta} questão(ões) sem resposta. Enviar mesmo assim?`)) return;

  clearTimeout(timerRascunho);
  $("btn-send").disabled = true;
  $("btn-send").innerHTML = `<span class="spin"></span>Corrigindo…`;
  try {
    const res = await enviarRespostas(hw.id, respostas);
    apagarRascunho(hw.id);
    // guarda este envio: no "Fazer de novo" o que acertou fica pronto
    ultima = { respostas, detalhes: res.detalhes.map(({ id: q, pontos }) => ({ id: q, pontos })) };
    tudoDoZero = false;
    calcularTravadas();
    hw.entrega = { ...(hw.entrega || {}), nota: res.nota, nota_professora: null, comentario: hw.entrega?.comentario || "" };
    $("questions").querySelectorAll(".locked-note").forEach((n) => n.remove());
    $("questions").querySelectorAll(".is-locked").forEach((n) => n.classList.remove("is-locked"));
    // gabarito só quando todas as questões corrigidas automaticamente estiverem 100% certas
    const tudoCerto = res.detalhes.every((d) => d.pontos === null || d.pontos >= 1);
    mostrarCorrecao($("questions"), hw.questoes, res, { revelar: tudoCerto });
    sent = true;
    setUnsaved(false);
    $("autosave").textContent = "";
    $("last-try").hidden = true;
    const erradas = hw.questoes.length - travadas.size;
    $("result").hidden = false;
    $("result").innerHTML = `
      <span class="eyebrow">${res.nota === null ? "Enviado" : "Sua nota"}</span>
      ${res.nota === null ? "" : `<div class="result-score">${nota(res.nota)}<small>/10</small></div>`}
      <p>${mensagem(res.nota)}${res.pendente && res.nota !== null ? " As respostas escritas serão corrigidas pela teacher." : ""}</p>
      ${erradas ? `<button class="btn" type="button" id="again">Refazer só ${erradas === 1 ? "a que errei" : `as ${erradas} que errei`}</button>` : ""}`;
    $("again")?.addEventListener("click", async () => { await draw(); });
    $("progress").textContent = res.nota === null ? "Enviado" : `Nota ${nota(res.nota)}`;
    $("btn-send").textContent = erradas ? "Fazer de novo" : "Refazer";
    $("btn-send").disabled = false;
    scrollTo({ top: 0, behavior: "smooth" });
  } catch (err) {
    toast(friendlyError(err));
    $("btn-send").disabled = false;
    $("btn-send").textContent = "Enviar respostas";
  }
}

if (p) {
  $("logout").addEventListener("click", logout);
  try {
    hw = await carregarParaFazer(id);
    setTitle(hw.titulo);
    $("hw-meta").textContent = `${hw.nivel} · ${hw.conteudo}`;
    $("hw-title").textContent = hw.titulo;
    $("hw-inst").textContent = hw.instrucoes || "";
    ultima = hw.ultima || null;
    calcularTravadas();
    wireQuestoes($("questions"), () => { progress(); agendarRascunho(); });
    await draw();
    $("btn-send").addEventListener("click", send);
  } catch (err) {
    $("hw-title").textContent = "Homework indisponível";
    $("hw-inst").textContent = err?.code === "permission-denied"
      ? "Este homework não está liberado para o seu nível."
      : "Ele pode ter sido removido pela teacher.";
    document.querySelector(".savebar").hidden = true;
  }
}
