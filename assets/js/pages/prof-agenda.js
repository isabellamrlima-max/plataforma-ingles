import { requireRole, logout, toast, friendlyError, registerSW, setTitle, renderAvatar, firstName } from "../lib/core.js";
import { listarAlunosBasico } from "../lib/alunos-api.js";
import {
  STATUS, listarPeriodo, salvarItem, definirStatus, excluirItem, copiarSemanaAnterior,
  hojeTexto, segundaDe, somarDias, deTexto, horaFim, ehLink,
} from "../lib/agenda-api.js";
import { criarSeletor } from "../lib/seletor-alunos.js";
import { esc, icon } from "../lib/questoes.js";
import { alunosSemPacote } from "../lib/financeiro-api.js";
import { todasAsFolhas } from "../lib/folhas-api.js";

setTitle("Agenda");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("professora");

const DIAS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const curta = (s) => deTexto(s).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
const longa = (s) => {
  const t = deTexto(s).toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const mesCurto = (s) => deTexto(s).toLocaleDateString("pt-BR", { day: "numeric", month: "short" }).replace(".", "");

let segunda = segundaDe(new URLSearchParams(location.search).get("semana") || hojeTexto());
const pedidoDada = new URLSearchParams(location.search).get("nova") === "dada"; // guardado antes de carregar() limpar o endereço
let itens = [];
let alunos = [];
let mapa = {};
let editando = null;
let seletor = null;

// ---------- Semana ----------
async function carregar() {
  $("week").classList.add("is-busy");
  try { itens = await listarPeriodo(segunda, somarDias(segunda, 6)); }
  catch (err) { itens = []; toast(friendlyError(err)); }
  $("week").classList.remove("is-busy");
  render();
}

function nomes(ids) {
  const l = ids.map((id) => mapa[id]).filter(Boolean);
  return l.length ? l.map((a) => firstName(a.nome)).join(", ") : "Sem aluno";
}

function render() {
  const fim = somarDias(segunda, 6);
  const ano = deTexto(fim).getFullYear();
  $("wk-label").textContent = `${mesCurto(segunda)} – ${mesCurto(fim)} ${ano}`;
  const ativas = itens.filter((i) => i.status !== "cancelada").length;
  const canc = itens.length - ativas;
  $("wk-sum").textContent = itens.length ? `${ativas} aula(s)${canc ? ` · ${canc} cancelada(s)` : ""}` : "Semana vazia";
  $("wk-today").hidden = segunda === segundaDe(hojeTexto());
  history.replaceState(null, "", segunda === segundaDe(hojeTexto()) ? location.pathname : `?semana=${segunda}`);

  const hoje = hojeTexto();
  $("week").innerHTML = DIAS.map((nome, i) => {
    const dia = somarDias(segunda, i);
    const doDia = itens.filter((x) => x.data === dia);
    return `<section class="day ${dia === hoje ? "is-today" : ""} ${dia < hoje ? "is-past" : ""} ${doDia.length ? "" : "is-empty"}" aria-label="${longa(dia)}">
      <header class="day-head">
        <span><strong>${nome}</strong> ${curta(dia)}${dia === hoje ? ' <em class="today-tag">hoje</em>' : ""}</span>
        <button class="day-add" type="button" data-add="${dia}" aria-label="Agendar em ${longa(dia)}">${icon("plus")}</button>
      </header>
      ${doDia.length ? doDia.map((a) => `
        <div class="slot-wrap st-${a.status}">
        <button type="button" class="slot st-${a.status}" data-item="${a.id}">
          <span class="slot-time">${a.hora}<small>–${horaFim(a.hora, a.duracao)}</small></span>
          <span class="slot-who">
            <span class="stack">${a.alunos.slice(0, 3).map((id) => `<span class="avatar xs" data-av="${esc(id)}"></span>`).join("")}</span>
            <span class="slot-names">${esc(nomes(a.alunos))}</span>
          </span>
          ${a.status !== "agendada" ? `<span class="slot-tag">${STATUS[a.status]}</span>` : a.local ? `<span class="slot-tag soft">${ehLink(a.local) ? "Online" : "Presencial"}</span>` : ""}
        </button>
        ${a.status === "agendada" ? `<button type="button" class="slot-ok" data-ok="${a.id}" aria-label="Marcar aula das ${a.hora} como dada">${icon("check")}<span>Pronto</span></button>` : ""}
        </div>`).join("") : `<p class="day-free">Livre</p>`}
    </section>`;
  }).join("");
  $("week").querySelectorAll("[data-av]").forEach((el) => { const s = mapa[el.dataset.av]; if (s) renderAvatar(el, s); });
}

// ---------- Pacote: aula só é descontada se o aluno tiver pacote ativo ----------
async function exigirPacote(uids) {
  const falta = await alunosSemPacote(uids);
  if (!falta.length) return true;
  const n = falta.map((id) => firstName(mapa[id]?.nome || "Aluno")).join(", ");
  const verbo = falta.length > 1 ? "não têm" : "não tem";
  if (confirm(`${n} ${verbo} pacote ativo (ou o pacote acabou). É preciso criar um pacote para a aula ser descontada.\n\nIr para o Financeiro criar o pacote agora?`)) {
    location.href = `prof-financeiro.html?novo=${encodeURIComponent(falta[0])}`;
  }
  return false;
}

// ---------- Formulário (agendar / editar) ----------
const dlgForm = $("dlg-form");
function abrirForm(item = null, dia = null) {
  editando = item?.id || null;
  $("f-title").textContent = item ? "Editar aula" : "Agendar aula";
  $("f-eyebrow").textContent = item ? longa(item.data) : "Agenda";
  $("g-save").textContent = item ? "Salvar" : "Agendar";
  $("g-data").value = item?.data || dia || (segunda <= hojeTexto() && hojeTexto() <= somarDias(segunda, 6) ? hojeTexto() : segunda);
  $("g-hora").value = item?.hora || "";
  $("g-dur").value = String(item?.duracao || 60);
  $("g-local").value = item?.local || "";
  $("g-obs").value = item?.obs || "";
  $("g-alert").className = "alert";
  seletor.set(item?.alunos || []);
  $("g-dada").checked = false;
  $("g-dada-box").hidden = !!item;
  dlgForm.showModal();
  if (!item) $("g-hora").focus();
}

function conflito(dados) {
  const ini = (h) => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };
  const s = ini(dados.hora), e = s + Number(dados.duracao);
  return itens.find((x) => x.id !== editando && x.data === dados.data && x.status !== "cancelada" && ini(x.hora) < e && s < ini(x.hora) + x.duracao);
}

$("f-ag").addEventListener("submit", async (e) => {
  e.preventDefault();
  const dados = { id: editando, data: $("g-data").value, hora: $("g-hora").value, duracao: Number($("g-dur").value), alunos: seletor.get(), local: $("g-local").value, obs: $("g-obs").value };
  const say = (m) => { $("g-alert").className = "alert err show"; $("g-alert").textContent = m; };
  if (!dados.data) return say("Escolha a data.");
  if (!dados.hora) return say("Escolha o horário.");
  if (!dados.alunos.length) return say("Selecione pelo menos um aluno.");
  const old = editando ? itens.find((x) => x.id === editando) : null;
  const jaDada = !editando && $("g-dada").checked;
  // Aula já dada: precisa de pacote (desconta agora)
  if (jaDada && !(await exigirPacote(dados.alunos))) return;
  // Agendar sem pacote é permitido (pode comprar até o dia), mas avisa
  const novos = dados.alunos.filter((uid) => !(old?.alunos || []).includes(uid));
  if (!jaDada && (!editando || novos.length)) {
    try {
      const falta = await alunosSemPacote(editando ? novos : dados.alunos);
      if (falta.length && !confirm(`${falta.map((id) => firstName(mapa[id]?.nome || "Aluno")).join(", ")} ainda não ${falta.length > 1 ? "têm" : "tem"} pacote ativo. A aula fica agendada, mas para marcá-la como dada será preciso criar o pacote em Financeiro.\n\nAgendar mesmo assim?`)) return;
    } catch { /* sem conexão com o financeiro: segue */ }
  }
  const c = conflito(dados);
  if (c && !confirm(`Já existe aula às ${c.hora} nesse dia (${nomes(c.alunos)}). Agendar mesmo assim?`)) return;
  if (old) dados.status = old.status;
  $("g-save").disabled = true;
  try {
    const novoId = await salvarItem(dados);
    if (jaDada) {
      await definirStatus(novoId, "realizada");
      dlgForm.close();
      toast("Aula registrada como dada. Agora registre o tema.");
      setTimeout(() => location.assign(`prof-conteudos.html?agenda=${encodeURIComponent(novoId)}`), 700);
      return;
    }
    dlgForm.close();
    toast(editando ? "Aula atualizada." : "Aula agendada.");
    // Se mudou a aula para outra semana, vai junto
    if (segundaDe(dados.data) !== segunda) segunda = segundaDe(dados.data);
    await carregar();
  } catch (err) { say(friendlyError(err)); }
  $("g-save").disabled = false;
});

// ---------- Detalhes de uma aula ----------
const dlgItem = $("dlg-item");
function abrirItem(id) {
  const a = itens.find((x) => x.id === id);
  if (!a) return;
  $("i-when").textContent = longa(a.data);
  $("i-title").textContent = `${a.hora} – ${horaFim(a.hora, a.duracao)}`;
  const quem = a.alunos.map((uid) => mapa[uid] || { id: uid, nome: "Aluno removido" });
  $("i-body").innerHTML = `
    <div class="item-status st-${a.status}">${STATUS[a.status]}</div>
    <ul class="item-people">${quem.map((s) => `<li><span class="avatar sm" data-av="${esc(s.id)}"></span>${esc(s.nome)}</li>`).join("")}</ul>
    <dl class="item-info">
      <dt>Duração</dt><dd>${a.duracao} min</dd>
      ${a.local ? `<dt>Local</dt><dd>${ehLink(a.local) ? `<a href="${esc(a.local)}" target="_blank" rel="noopener">${esc(a.local)}</a>` : esc(a.local)}</dd>` : ""}
      ${a.obs ? `<dt>Observação</dt><dd>${esc(a.obs)}</dd>` : ""}
    </dl>
    <div class="item-boards" id="i-boards"></div>`;
  // Boards ligados a esta aula
  todasAsFolhas().then((fs) => {
    const l = fs.filter((f) => f.aula === a.id);
    const el = $("i-boards"); if (!el) return;
    el.innerHTML = `<span class="lesson-hws-label">Boards desta aula</span>
      ${l.map((f) => `<a class="hw-pill" href="folha.html?id=${encodeURIComponent(f.id)}">${icon("edit")}${esc(f.titulo)} · ${esc(firstName(f.aluno_nome))}</a>`).join("")}
      ${a.status === "cancelada" ? "" : `<a class="text-link" href="prof-materiais.html?aula=${encodeURIComponent(a.id)}">${icon("plus")}Usar um Board nesta aula</a>`}`;
  }).catch(() => {});
  $("i-body").querySelectorAll("[data-av]").forEach((el) => { const s = mapa[el.dataset.av]; if (s) renderAvatar(el, s); });
  const acts = {
    agendada: `
      <button class="btn btn-primary" type="button" data-do="dada">${icon("check")}Aula dada</button>
      <a class="btn btn-soft" href="prof-conteudos.html?agenda=${encodeURIComponent(a.id)}">${icon("book")}Dada + tema</a>
      <button class="act" type="button" data-do="falta" title="Faltou ou avisou em cima da hora: consome aula do pacote">Faltou / avisou tarde</button>
      <button class="act" type="button" data-do="cancelar" title="Avisou com antecedência: não consome aula do pacote">Cancelar (avisou antes)</button>
      <button class="act" type="button" data-do="editar">${icon("edit")}Editar / remarcar</button>
      <button class="act danger" type="button" data-do="excluir">${icon("trash")}Excluir</button>
      <p class="hint item-rule">Faltou ou avisou em cima da hora: conta como aula dada. Avisou antes: cancele e reagende.</p>`,
    cancelada: `
      <button class="act danger" type="button" data-do="excluir">${icon("trash")}Excluir</button>
      <button class="btn btn-primary" type="button" data-do="reativar">Reativar aula</button>`,
    realizada: `
      <button class="act" type="button" data-do="reativar">Desfazer “dada”</button>
      ${a.conteudo_id
        ? `<a class="btn btn-primary" href="prof-conteudos.html">${icon("book")}Ver em Minhas Aulas</a>`
        : `<a class="btn btn-primary" href="prof-conteudos.html?agenda=${encodeURIComponent(a.id)}">${icon("book")}Registrar tema</a>`}`,
    falta: `
      <button class="act" type="button" data-do="reativar">Desfazer “falta”</button>
      ${a.conteudo_id
        ? `<a class="btn btn-primary" href="prof-conteudos.html">${icon("book")}Ver em Minhas Aulas</a>`
        : `<a class="btn btn-primary" href="prof-conteudos.html?agenda=${encodeURIComponent(a.id)}">${icon("book")}Registrar tema</a>`}`,
  };
  $("i-actions").innerHTML = acts[a.status];
  $("i-actions").dataset.id = a.id;
  dlgItem.showModal();
}

$("i-actions").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-do]");
  if (!b) return;
  const a = itens.find((x) => x.id === $("i-actions").dataset.id);
  const acao = b.dataset.do;
  if (acao === "editar") { dlgItem.close(); return abrirForm(a); }
  try {
    if ((acao === "dada" || acao === "falta") && !(await exigirPacote(a.alunos))) return;
    if (acao === "dada") {
      await definirStatus(a.id, "realizada"); toast("Aula marcada como dada.");
    } else if (acao === "falta") {
      if (!confirm("Marcar como falta? Pelo contrato, a aula conta como dada e é descontada do pacote.")) return;
      await definirStatus(a.id, "falta"); toast("Falta registrada: aula descontada do pacote.");
    } else if (acao === "cancelar") {
      if (!confirm(`Cancelar a aula de ${longa(a.data)} às ${a.hora}? Ela NÃO será descontada do pacote, e os alunos verão como cancelada.`)) return;
      await definirStatus(a.id, "cancelada"); toast("Aula cancelada.");
    } else if (acao === "reativar") {
      await definirStatus(a.id, "agendada"); toast("Aula reativada.");
    } else if (acao === "excluir") {
      if (!confirm("Excluir esta aula da agenda? Ela some também para os alunos.")) return;
      await excluirItem(a.id); toast("Aula excluída.");
    }
    dlgItem.close();
    await carregar();
  } catch (err) { toast(friendlyError(err)); }
});

// ---------- Início ----------
if (p) {
  $("logout").addEventListener("click", logout);
  try { alunos = await listarAlunosBasico(); } catch (err) { toast(friendlyError(err)); }
  mapa = Object.fromEntries(alunos.map((a) => [a.id, a]));
  seletor = criarSeletor("gpick", alunos);
  await carregar();

  $("wk-prev").addEventListener("click", () => { segunda = somarDias(segunda, -7); carregar(); });
  $("wk-next").addEventListener("click", () => { segunda = somarDias(segunda, 7); carregar(); });
  $("wk-today").addEventListener("click", () => { segunda = segundaDe(hojeTexto()); carregar(); });
  $("btn-new").addEventListener("click", () => abrirForm());
  // Minhas Aulas → "Aula dada agora": já abre com hoje, a hora atual e "já dada" marcado
  if (pedidoDada) {
    abrirForm(null, hojeTexto());
    const d = new Date(); $("g-hora").value = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes() - (d.getMinutes() % 5)).padStart(2, "0")}`;
    $("g-dada").checked = true;
  }
  $("week").addEventListener("click", (e) => {
    const add = e.target.closest("[data-add]");
    if (add) return abrirForm(null, add.dataset.add);
    const ok = e.target.closest("[data-ok]");
    if (ok) {
      ok.disabled = true;
      const item = itens.find((x) => x.id === ok.dataset.ok);
      return exigirPacote(item?.alunos || [])
        .then((pode) => { if (!pode) { ok.disabled = false; throw null; } })
        .then(() => definirStatus(ok.dataset.ok, "realizada"))
        .then(() => { toast("Aula marcada como dada."); return carregar(); })
        .catch((err) => { ok.disabled = false; if (err) toast(friendlyError(err)); });
    }
    const it = e.target.closest("[data-item]");
    if (it) abrirItem(it.dataset.item);
  });
  $("btn-copy").addEventListener("click", async () => {
    if (!confirm(`Copiar as aulas da semana anterior (${mesCurto(somarDias(segunda, -7))} – ${mesCurto(somarDias(segunda, -1))}) para esta semana? Depois você ajusta o que mudar.`)) return;
    try {
      const n = await copiarSemanaAnterior(segunda);
      toast(n ? `${n} aula(s) copiada(s). Ajuste o que mudar.` : "Nada para copiar: a semana anterior está vazia ou já foi copiada.");
      await carregar();
    } catch (err) { toast(friendlyError(err)); }
  });
  document.querySelectorAll("dialog").forEach((d) => {
    d.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => d.close()));
    d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  });
}
