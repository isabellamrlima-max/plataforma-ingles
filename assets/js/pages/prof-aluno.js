import { requireRole, logout, toast, friendlyError, registerSW, setTitle, renderAvatar } from "../lib/core.js";
import { carregarAluno, definirNivel, contarHistorico, limparHistorico, excluirAluno } from "../lib/alunos-api.js";
import { niveisPermitidos } from "../lib/homework-api.js";
import { esc, renderQuestao, preencherRespostas, mostrarCorrecao } from "../lib/questoes.js";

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
    ["A corrigir", d.pendentes],
  ];
  $("stats").innerHTML = tiles.map(([l, v]) => `<div class="stat"><span class="eyebrow">${l}</span><b>${v}</b></div>`).join("");
}

function tagNota(t) {
  if (t.notaFinal === null) return `<span class="tag">Aguardando correção</span>`;
  const cls = t.notaFinal >= 7 ? "pub" : t.notaFinal >= 5 ? "done" : "bad";
  return `<span class="tag ${cls}">Nota ${nota(t.notaFinal)}</span>`;
}

function renderTentativas() {
  const l = dados.tentativas;
  $("attempts").innerHTML = l.length ? l.map((t, i) => `
    <details class="attempt" data-i="${i}">
      <summary>
        <div class="attempt-main">
          <h3 class="hw-title">${esc(t.homework?.titulo || "Homework removido")}</h3>
          <div class="hw-meta" style="margin-top:4px">
            ${t.homework ? `<span>${esc(t.homework.nivel)}</span><span>${esc(t.homework.conteudo)}</span>` : ""}
            <span>${dataHora(t.enviado_em)}</span>
          </div>
          <div class="attempt-score">
            ${tagNota(t)}
            ${t.automaticas ? `<span class="hint">${t.acertos} de ${t.automaticas} certas</span>` : ""}
            ${t.pendente_correcao ? `<span class="hint">· tem resposta escrita</span>` : ""}
          </div>
        </div>
        <span class="attempt-toggle" aria-hidden="true"></span>
      </summary>
      <div class="attempt-body q-list"></div>
    </details>`).join("")
    : `<div class="empty"><strong>Nenhum homework enviado ainda</strong>Quando o aluno enviar, as respostas aparecem aqui.</div>`;
}

// monta a correção só quando a professora abre a tentativa
function abrir(det) {
  const body = det.querySelector(".attempt-body");
  if (body.dataset.ok) return;
  body.dataset.ok = "1";
  const t = dados.tentativas[Number(det.dataset.i)];
  const qs = t.questoes.filter((q) => (t.detalhes || []).some((d) => d.id === q.id) || q.id in (t.respostas || {}));
  if (!qs.length) { body.innerHTML = `<p class="hint">As questões deste homework foram alteradas ou removidas.</p>`; return; }
  body.innerHTML = qs.map((q, n) => renderQuestao(q, n + 1)).join("");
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
    $("nivel").value = a.nivel || "";
    nivelHint(a.nivel);
    renderStats();
    renderTentativas();
  } catch (err) {
    $("nome").textContent = "Aluno não encontrado";
    toast(friendlyError(err));
  }

  $("nivel").addEventListener("change", async (e) => {
    const novo = e.target.value || null;
    e.target.disabled = true;
    try {
      await definirNivel(uid, novo);
      dados.aluno.nivel = novo;
      nivelHint(novo);
      toast(novo ? `Nível alterado para ${novo}.` : "Nível removido: todos os homeworks liberados.");
    } catch (err) {
      e.target.value = dados.aluno.nivel || "";
      toast(friendlyError(err));
    }
    e.target.disabled = false;
  });

  $("attempts").addEventListener("toggle", (e) => { if (e.target.open) abrir(e.target); }, true);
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
      $("l-aulas-n").textContent = `${n.aulas} registro(s) de agenda e conteúdos. Aulas em grupo continuam para os outros alunos.`;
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
