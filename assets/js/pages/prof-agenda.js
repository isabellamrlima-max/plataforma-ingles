import { requireRole, logout, toast, friendlyError, registerSW, setTitle, renderAvatar, firstName } from "../lib/core.js";
import * as gcal from "../lib/gcal.js";
import { listarParaAgenda, listarExternos, salvarExterno, excluirExterno, listarSalas, salvarSalaDoAluno, ehExterno } from "../lib/externos-api.js";
import {
  STATUS, listarPeriodo, salvarItem, definirStatus, definirDocumentos, excluirItem, copiarSemanaAnterior,
  hojeTexto, segundaDe, somarDias, deTexto, horaFim, ehLink, jaComecou } from "../lib/agenda-api.js";
import { criarSeletor } from "../lib/seletor-alunos.js";
import { esc, icon } from "../lib/questoes.js";
import { alunosSemPacote } from "../lib/financeiro-api.js";
import { abrirWhats, ICONE_WHATS } from "../lib/whats-ui.js";
import { abrirEncerrar } from "../lib/encerrar-aula.js";
import { lerSala, salvarSala, listarRotinas, salvarRotina, agendarPelaRotina, DIAS as DIAS_ROT } from "../lib/rotina-api.js";
import { todasAsFolhas, daAula, boardAtivo, tirarDaAula } from "../lib/folhas-api.js";
import { abrirEnviarHomework } from "../lib/enviar-hw-ui.js";
import { criarEscolhaDocs } from "../lib/docs-aula.js";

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
const pedidoAluno = new URLSearchParams(location.search).get("nova") === "1" ? new URLSearchParams(location.search).get("aluno") : null;
let itens = [];
let alunos = [];
let mapa = {};
let editando = null;
let seletor = null;
let agendaMudou = () => {}; // Google Agenda: avisado a cada carga da Agenda (definido no início)

// ---------- Semana ----------
async function carregar() {
  $("week").classList.add("is-busy");
  try { itens = await listarPeriodo(segunda, somarDias(segunda, 6)); }
  catch (err) { itens = []; toast(friendlyError(err)); }
  $("week").classList.remove("is-busy");
  render();
  agendaMudou();
}

function nomes(ids) {
  const l = ids.map((id) => mapa[id]).filter(Boolean);
  return l.length ? l.map((a) => firstName(a.nome)).join(", ") : "Sem aluno";
}

/** "7 a 13 de dezembro de 2026" (ou com os dois meses/anos quando a semana atravessa). */
function rotuloSemana(ini, fim) {
  const a = deTexto(ini), b = deTexto(fim);
  const mes = (d) => d.toLocaleDateString("pt-BR", { month: "long" });
  if (a.getFullYear() !== b.getFullYear()) return `${a.getDate()} de ${mes(a)} de ${a.getFullYear()} a ${b.getDate()} de ${mes(b)} de ${b.getFullYear()}`;
  if (a.getMonth() !== b.getMonth()) return `${a.getDate()} de ${mes(a)} a ${b.getDate()} de ${mes(b)} de ${b.getFullYear()}`;
  return `${a.getDate()} a ${b.getDate()} de ${mes(b)} de ${b.getFullYear()}`;
}

// ---------- Grade da semana (computador): dias nas colunas, horas nas linhas ----------
const LARGA = matchMedia("(min-width: 900px)");
const ALT_H = 84, ALT_SALTO = 44;                 // altura de uma hora e da faixa "Salto"
const minutos = (h) => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };
const hh = (h) => `${String(h).padStart(2, "0")}:00`;
const ROTULO_ST = { agendada: "Agendada", realizada: "Dada", falta: "Faltou", cancelada: "Cancelada" };

function tagDaAula(a) {
  if (a.status !== "agendada") return `<span class="ag-tag">${ROTULO_ST[a.status]}</span>`;
  if (a.data === hojeTexto()) {
    const agora = new Date().getHours() * 60 + new Date().getMinutes(), ini = minutos(a.hora);
    if (agora >= ini && agora < ini + Number(a.duracao || 60)) return `<span class="ag-tag em-aula"><i class="pulso"></i>Em aula</span>`;
  }
  if (Object.values(a.confirmacoes || {}).includes("remarcar")) return `<span class="ag-tag warn">Pediu para remarcar</span>`;
  if (a.alunos.length && a.alunos.every((u) => a.confirmacoes?.[u] === "confirmada")) return `<span class="ag-tag">Confirmada ✓</span>`;
  return `<span class="ag-tag">Agendada</span>`;
}

function renderGrade(hoje) {
  // horas com aula (mais uma antes e a do fim); horas vazias seguidas viram "Salto"
  const marcadas = new Set();
  for (const a of itens) {
    const ini = minutos(a.hora), fim = ini + Number(a.duracao || 60);
    for (let h = Math.max(0, Math.floor(ini / 60) - 1); h <= Math.min(23, Math.ceil(fim / 60)); h++) marcadas.add(h);
  }
  if (!marcadas.size) for (let h = 8; h <= 20; h++) marcadas.add(h);
  const horas = [...marcadas].sort((a, b) => a - b);
  const linhas = []; // { tipo: "h", h, top } | { tipo: "salto", de, ate, top }
  let top = 0;
  horas.forEach((h, i) => {
    const ant = horas[i - 1];
    if (ant !== undefined && h - ant > 1) {
      if (h - ant === 2) { linhas.push({ tipo: "h", h: ant + 1, top }); top += ALT_H; }
      else { linhas.push({ tipo: "salto", de: ant + 1, ate: h, top }); top += ALT_SALTO; }
    }
    linhas.push({ tipo: "h", h, top }); top += ALT_H;
  });
  const total = top;
  const yDe = (min) => {
    const l = linhas.find((x) => x.tipo === "h" && x.h === Math.floor(min / 60));
    if (l) return l.top + ((min % 60) / 60) * ALT_H;
    const prox = linhas.find((x) => x.tipo === "h" && x.h * 60 > min);
    return prox ? prox.top : total;
  };

  const dias = DIAS.map((nome, i) => ({ nome, i, dia: somarDias(segunda, i) }));
  const cab = `<div class="ag-canto"></div>` + dias.map((d) => `<div class="ag-dia-cab ${d.dia === hoje ? "is-hoje" : ""}">
      <strong>${d.nome}</strong><span>${deTexto(d.dia).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" }).replace(".", "").replace(" de ", " ")}</span></div>`).join("");
  const fundo = linhas.map((l) => l.tipo === "salto"
    ? `<div class="ag-salto" style="top:${l.top}px;height:${ALT_SALTO}px"><span>··· Salto de ${hh(l.de)} a ${hh(l.ate)} ···</span></div>`
    : `<div class="ag-linha" style="top:${l.top}px;height:${ALT_H}px"><span class="ag-hora">${hh(l.h)}</span>${dias.map((d) =>
        `<button type="button" class="ag-cel ${d.dia === hoje ? "is-hoje" : ""}" data-add="${d.dia}" data-hora="${hh(l.h)}" aria-label="Agendar ${longa(d.dia)} às ${hh(l.h)}"></button>`).join("")}</div>`).join("");

  // aulas: posição pela hora. Só as que se cruzam dividem a coluna; as outras do dia ficam inteiras
  const cartoes = dias.map((d) => {
    const doDia = itens.filter((x) => x.data === d.dia).sort((a, b) => minutos(a.hora) - minutos(b.hora));
    let grupo = null; // aulas seguidas que se cruzam: { faixas: fim de cada faixa }
    const pos = doDia.map((a) => {
      const ini = minutos(a.hora), fim = ini + Number(a.duracao || 60);
      if (!grupo || ini >= Math.max(...grupo.faixas)) grupo = { faixas: [] };
      let k = grupo.faixas.findIndex((f) => f <= ini);
      if (k < 0) k = grupo.faixas.length;
      grupo.faixas[k] = fim;
      return { a, ini, fim, k, grupo };
    });
    return pos.map(({ a, ini, fim, k, grupo: g }) => {
      const nf = g.faixas.length;
      const y = yDe(ini), alt = Math.max(30, yDe(fim) - y - 4);
      return `<div class="ag-aula st-${a.status} ${a.alunos.length && a.alunos.every(ehExterno) ? "is-ext" : ""} ${alt < 70 ? "is-curta" : ""} ${nf > 1 ? "is-estreita" : ""}" style="top:${y + 2}px;height:${alt}px;left:calc(${d.i} * 100% / 7 + 4px + ${k} * (100% / 7 - 4px) / ${nf});width:calc((100% / 7 - 4px) / ${nf} - 4px)">
        <button type="button" class="ag-aula-btn" data-item="${a.id}" title="${esc(nomes(a.alunos))} · ${a.hora} – ${horaFim(a.hora, a.duracao)}">
          <strong>${esc(nomes(a.alunos))}</strong>
          <span class="ag-aula-hora">${a.hora}<span class="ag-ate"> – ${horaFim(a.hora, a.duracao)}</span></span>
          ${tagDaAula(a)}
        </button>
        ${a.status === "agendada" && jaComecou(a) && !soExternos(a.alunos) ? `<button type="button" class="ag-ok" data-ok="${a.id}" aria-label="Encerrar a aula das ${a.hora}" title="Encerrar aula">${icon("check")}</button>` : ""}
      </div>`;
    }).join("");
  }).join("");

  return `<div class="ag-grade">
    <div class="ag-cab">${cab}</div>
    <div class="ag-corpo" style="height:${total}px">
      ${fundo}
      <div class="ag-aulas">${cartoes}</div>
    </div>
  </div>`;
}

function render() {
  const fim = somarDias(segunda, 6);
  $("wk-label").textContent = rotuloSemana(segunda, fim);
  const ativas = itens.filter((i) => i.status !== "cancelada").length;
  const canc = itens.length - ativas;
  $("wk-sum").textContent = itens.length ? `${ativas} aula(s)${canc ? ` · ${canc} cancelada(s)` : ""}` : "Semana vazia";
  $("wk-today").classList.toggle("is-atual", segunda === segundaDe(hojeTexto()));
  const temSt = new Set(itens.map((x) => x.status));
  $("ag-legenda").innerHTML = ["realizada", "agendada", "falta", "cancelada"].filter((s) => s === "realizada" || s === "agendada" || temSt.has(s))
    .map((s) => `<span class="ag-leg st-${s}"><i></i>${ROTULO_ST[s]}</span>`).join("")
    + (itens.some((x) => x.status === "agendada" && x.alunos.length && x.alunos.every(ehExterno)) ? `<span class="ag-leg st-ext"><i></i>Externo</span>` : "");
  history.replaceState(null, "", segunda === segundaDe(hojeTexto()) ? location.pathname : `?semana=${segunda}`);

  const hoje = hojeTexto();
  $("week").classList.toggle("is-grade", LARGA.matches);
  if (LARGA.matches) { $("week").innerHTML = renderGrade(hoje); return; }
  $("week").innerHTML = DIAS.map((nome, i) => {
    const dia = somarDias(segunda, i);
    const doDia = itens.filter((x) => x.data === dia);
    return `<section class="day ${dia === hoje ? "is-today" : ""} ${dia < hoje ? "is-past" : ""} ${doDia.length ? "" : "is-empty"}" aria-label="${longa(dia)}">
      <header class="day-head">
        <span><strong>${nome}</strong> ${curta(dia)}${dia === hoje ? ' <em class="today-tag">hoje</em>' : ""}</span>
        <button class="day-add" type="button" data-add="${dia}" aria-label="Agendar em ${longa(dia)}">${icon("plus")}</button>
      </header>
      ${doDia.length ? doDia.map((a) => `
        <div class="slot-wrap st-${a.status} ${a.alunos.length && a.alunos.every(ehExterno) ? "is-ext" : ""}">
        <button type="button" class="slot st-${a.status}" data-item="${a.id}">
          <span class="slot-time">${a.hora}<small>–${horaFim(a.hora, a.duracao)}</small></span>
          <span class="slot-who">
            <span class="stack">${a.alunos.slice(0, 3).map((id) => `<span class="avatar xs" data-av="${esc(id)}"></span>`).join("")}</span>
            <span class="slot-names">${esc(nomes(a.alunos))}</span>
          </span>
          ${a.status !== "agendada" ? `<span class="slot-tag">${STATUS[a.status]}</span>`
            : Object.values(a.confirmacoes || {}).includes("remarcar") ? `<span class="slot-tag warn">Pediu para remarcar</span>`
            : a.alunos.length && a.alunos.every((u) => a.confirmacoes?.[u] === "confirmada") ? `<span class="slot-tag ok">Confirmada ✓</span>`
            : a.local ? `<span class="slot-tag soft">${ehLink(a.local) ? "Online" : "Presencial"}</span>` : ""}
        </button>
        ${a.status === "agendada" && jaComecou(a) && !soExternos(a.alunos) ? `<button type="button" class="slot-ok" data-ok="${a.id}" aria-label="Encerrar a aula das ${a.hora}">${icon("check")}<span>Encerrar aula</span></button>` : ""}
        </div>`).join("") : `<p class="day-free">Livre</p>`}
    </section>`;
  }).join("");
  $("week").querySelectorAll("[data-av]").forEach((el) => { const s = mapa[el.dataset.av]; if (s) renderAvatar(el, s); });
}

// ---------- Formulário (agendar / editar) ----------
const dlgForm = $("dlg-form");
const docsForm = criarEscolhaDocs($("g-docs"));
function abrirForm(item = null, dia = null, hora = "") {
  editando = item?.id || null;
  $("f-title").textContent = !item ? "Agendar aula" : ["realizada", "falta"].includes(item.status) ? "Corrigir aula" : "Editar aula";
  $("f-eyebrow").textContent = item ? longa(item.data) : "Agenda";
  $("g-save").textContent = item ? "Salvar" : "Agendar";
  $("g-data").value = item?.data || dia || (segunda <= hojeTexto() && hojeTexto() <= somarDias(segunda, 6) ? hojeTexto() : segunda);
  $("g-hora").value = item?.hora || hora || "";
  $("g-dur").value = String(item?.duracao || 60);
  $("g-local").value = item?.local || "";
  $("g-obs").value = item?.obs || "";
  $("g-tema").value = item?.tema || "";
  docsForm.set(item?.documentos);
  setTimeout(temaSoParaApp, 0);
  $("g-alert").className = "alert";
  avisosOk.clear();
  seletor.set(item?.alunos || []);
  $("g-dada").checked = false;
  $("g-dada-box").hidden = !!item;
  dlgForm.showModal();
  if (!item) $("g-hora").focus();
}

// Avisos do formulário aparecem dentro dele (não em janelas do navegador, que podem ser bloqueadas).
// Aviso que só pede atenção: o botão vira "… mesmo assim" e o segundo clique confirma.
const avisosOk = new Set();
const linkPacote = (uid) => `<a class="text-link" href="prof-financeiro.html?novo=${encodeURIComponent(uid)}">Criar pacote de ${esc(firstName(mapa[uid]?.nome || "Aluno"))}</a>`;
function avisar(html, tipo = "err") {
  $("g-alert").className = `alert ${tipo} show`;
  $("g-alert").innerHTML = html;
  $("g-alert").scrollIntoView({ behavior: "smooth", block: "nearest" });
}
function pedirConfirmacao(chave, html) {
  if (avisosOk.has(chave)) return true;
  avisosOk.add(chave);
  avisar(`${html}<br><small>Toque de novo em “${editando ? "Salvar" : "Agendar"} mesmo assim” para continuar.</small>`, "warn");
  $("g-save").textContent = `${editando ? "Salvar" : "Agendar"} mesmo assim`;
  return false;
}
$("f-ag").addEventListener("input", () => { if (avisosOk.size) { avisosOk.clear(); $("g-save").textContent = editando ? "Salvar" : "Agendar"; $("g-alert").className = "alert"; } });

function conflito(dados) {
  const ini = (h) => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };
  const s = ini(dados.hora), e = s + Number(dados.duracao);
  return itens.find((x) => x.id !== editando && x.data === dados.data && x.status !== "cancelada" && ini(x.hora) < e && s < ini(x.hora) + x.duracao);
}

$("f-ag").addEventListener("submit", async (e) => {
  e.preventDefault();
  const dados = { id: editando, data: $("g-data").value, hora: $("g-hora").value, duracao: Number($("g-dur").value), alunos: seletor.get(), local: $("g-local").value, obs: $("g-obs").value, tema: soExternos(seletor.get()) ? "" : $("g-tema").value };
  // o aviso fica no fim do formulário: rola até ele e leva o cursor ao campo com problema
  const say = (m, campo = null) => {
    $("g-alert").className = "alert err show"; $("g-alert").textContent = m;
    if (campo) { campo.focus(); campo.scrollIntoView({ behavior: "smooth", block: "center" }); }
    else $("g-alert").scrollIntoView({ behavior: "smooth", block: "nearest" });
    toast(m);
  };
  if (!dados.data) return say($("g-data").validity.badInput ? "Complete a data (dia, mês e ano)." : "Escolha a data.", $("g-data"));
  if (!dados.hora) return say($("g-hora").validity.badInput ? "Complete o horário: faltam os minutos (ex.: 11:00)." : "Escolha o horário.", $("g-hora"));
  if (!dados.alunos.length) return say("Selecione pelo menos um aluno.");
  const old = editando ? itens.find((x) => x.id === editando) : null;
  const jaDada = !editando && $("g-dada").checked;
  const nomesDe = (l) => esc(l.map((id) => firstName(mapa[id]?.nome || "Aluno")).join(", "));
  $("g-save").disabled = true;
  try {
    // Aula já dada: precisa de pacote (desconta agora) — sem pacote não registra, e diz por quê
    if (jaDada) {
      const falta = await alunosSemPacote(dados.alunos);
      if (falta.length) {
        return avisar(`<b>Não foi possível registrar: ${nomesDe(falta)} ${falta.length > 1 ? "não têm" : "não tem"} pacote ativo</b> (ou o pacote acabou). A aula dada precisa ser descontada de um pacote.<br>${falta.map(linkPacote).join(" · ")}`);
      }
    }
    // Agendar sem pacote é permitido (pode comprar até o dia), mas avisa
    const novos = dados.alunos.filter((uid) => !(old?.alunos || []).includes(uid));
    if (!jaDada && (!editando || novos.length)) {
      let falta = [];
      try { falta = await alunosSemPacote(editando ? novos : dados.alunos); } catch { /* sem conexão com o financeiro: segue */ }
      if (falta.length && !pedirConfirmacao("pacote", `<b>${nomesDe(falta)} ainda não ${falta.length > 1 ? "têm" : "tem"} pacote ativo.</b> A aula pode ficar agendada, mas para marcá-la como dada será preciso criar o pacote.<br>${falta.map(linkPacote).join(" · ")}`)) return;
    }
    const c = conflito(dados);
    if (c && !pedirConfirmacao("conflito", `<b>Já existe aula às ${esc(c.hora)} nesse dia</b> (${esc(nomes(c.alunos))}).`)) return;
  } finally { $("g-save").disabled = false; }
  if (old) dados.status = old.status;
  $("g-save").disabled = true;
  try {
    await docsForm.esperar();
    const semApp = soExternos(dados.alunos); // aluno externo não acessa documentos
    if (!editando) dados.documentos = semApp ? [] : docsForm.get();
    const novoId = await salvarItem(dados);
    if (editando && (docsForm.mudou() || (semApp && old?.documentos?.length))) await definirDocumentos(editando, semApp ? [] : docsForm.get());
    if (jaDada) {
      // vai direto para a janela de encerrar (presença, tema, homework)
      dlgForm.close();
      if (segundaDe(dados.data) !== segunda) segunda = segundaDe(dados.data);
      await carregar();
      const nova = itens.find((x) => x.id === novoId);
      if (nova) abrirEncerrar(nova, { alunos, aoSalvar: carregar });
      return;
    }
    dlgForm.close();
    $("g-save").textContent = editando ? "Salvar" : "Agendar";
    toast(editando ? "Aula atualizada." : "Aula agendada.");
    // aula nova: oferece avisar o aluno no WhatsApp
    if (!editando) avisoWhats({ ...dados, id: novoId, confirmacoes: {} });
    // Se mudou a aula para outra semana, vai junto
    if (segundaDe(dados.data) !== segunda) segunda = segundaDe(dados.data);
    await carregar();
  } catch (err) { avisar(`<b>Não foi possível salvar a aula.</b> ${esc(friendlyError(err))}`); }
  $("g-save").disabled = false;
});

/** Faixa "Aula agendada · Avisar no WhatsApp" (some sozinha; não trava a tela). */
function avisoWhats(aula) {
  document.querySelector(".whats-bar")?.remove();
  const bar = document.createElement("div");
  bar.className = "update-bar whats-bar";
  bar.innerHTML = `<span>Aula agendada.</span><button type="button">${ICONE_WHATS} Avisar no WhatsApp</button>`;
  bar.querySelector("button").addEventListener("click", () => { bar.remove(); abrirWhats(aula, alunos, "agendada"); });
  document.body.appendChild(bar);
  setTimeout(() => bar.remove(), 15000);
}

// Aula só com alunos sem app: acontece fora do app — sem tema, Board, encerrar ou confirmação pelo app
const soExternos = (uids) => uids.length > 0 && uids.every(ehExterno);
function temaSoParaApp() {
  const campo = $("g-tema")?.closest(".field");
  if (campo) campo.hidden = soExternos(seletor?.get?.() || []);
  $("g-docs-box").hidden = soExternos(seletor?.get?.() || []);
}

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
    <ul class="item-people">${quem.map((s) => `<li><span class="avatar sm" data-av="${esc(s.id)}"></span>${esc(s.nome)}${a.confirmacoes?.[s.id] === "confirmada" ? ` <span class="tag pub">confirmou</span>` : a.confirmacoes?.[s.id] === "remarcar" ? ` <span class="tag warn">pediu para remarcar</span>` : ""}</li>`).join("")}</ul>
    ${a.status === "agendada" ? `<div class="item-whats">
      <button class="act" type="button" data-w="agendada">${ICONE_WHATS}Avisar</button>
      <button class="act" type="button" data-w="confirmar">${ICONE_WHATS}Pedir confirmação</button>
      <button class="act" type="button" data-w="link">${ICONE_WHATS}Enviar link</button>
    </div>` : ""}
    <dl class="item-info">
      <dt>Duração</dt><dd>${a.duracao} min</dd>
      ${a.local ? `<dt>Local</dt><dd>${ehLink(a.local) ? `<a href="${esc(a.local)}" target="_blank" rel="noopener">${esc(a.local)}</a>` : esc(a.local)}</dd>` : ""}
      ${a.tema ? `<dt>Tema</dt><dd>${esc(a.tema)}</dd>` : ""}
      ${a.obs ? `<dt>Observação</dt><dd>${esc(a.obs)}</dd>` : ""}
    </dl>
    <div class="item-boards" id="i-boards"></div>
    ${a.status === "cancelada" || a.alunos.every(ehExterno) ? "" : `<div class="item-boards"><span class="lesson-hws-label">Documentos desta aula</span><div id="i-docs"></div></div>`}`;
  // Documentos: cada mudança já fica salva (uma gravação por vez, na ordem)
  if ($("i-docs")) {
    let fila = Promise.resolve();
    const esc1 = criarEscolhaDocs($("i-docs"), { fechado: true, aoMudar: (ids) => {
      fila = fila.then(async () => { a.documentos = await definirDocumentos(a.id, ids); toast("Documentos da aula salvos."); })
        .catch((err) => { toast(friendlyError(err)); esc1.set(a.documentos); });
    } });
    esc1.set(a.documentos);
  }
  // Boards ligados a esta aula
  const pintarBoards = () => todasAsFolhas().then((fs) => {
    const l = fs.filter((f) => daAula(f, a.id));
    const el = $("i-boards"); if (!el) return;
    el.innerHTML = `<span class="lesson-hws-label">Boards desta aula</span>
      ${l.map((f) => `<span class="board-linha"><a class="hw-pill" href="folha.html?id=${encodeURIComponent(f.id)}">${icon("edit")}${esc(f.titulo)} · ${esc(firstName(f.aluno_nome))}${f.aula !== a.id ? " · continuou depois" : f.aulas?.length ? " · continuação" : ""}</a>
        <button type="button" class="board-x" data-tirar="${esc(f.id)}" title="Tirar este Board da aula" aria-label="Tirar o Board ${esc(f.titulo)} desta aula">${icon("trash")}</button></span>`).join("")}
      ${l.some(boardAtivo) ? `<button type="button" class="btn-whats-sm" id="i-enviar-boards" title="Enviar o link do Board de cada aluno pelo WhatsApp">${ICONE_WHATS}Enviar ${l.filter(boardAtivo).length > 1 ? "os Boards" : "o Board"} pelo WhatsApp</button>` : ""}
      ${a.status === "cancelada" || a.alunos.every(ehExterno) ? "" : `<a class="text-link" href="prof-materiais.html?aula=${encodeURIComponent(a.id)}">${icon("plus")}Usar um Board nesta aula</a>`}`;
    el.querySelector("#i-enviar-boards")?.addEventListener("click", () => import("../lib/whats-ui.js").then((m) => m.abrirBoardWhats(l.filter(boardAtivo))));
    el.querySelectorAll("[data-tirar]").forEach((b) => b.addEventListener("click", async () => {
      const f = l.find((x) => x.id === b.dataset.tirar);
      const volta = f.aulas?.length && f.aula === a.id;
      const msg = volta
        ? `Tirar “${f.titulo}” desta aula?\n\nEle volta para a aula anterior, com tudo o que já foi feito.`
        : f.aula !== a.id
          ? `Tirar “${f.titulo}” desta aula?\n\nEle continua na aula seguinte, onde foi continuado.`
          : `Excluir o Board “${f.titulo}” de ${firstName(f.aluno_nome)}?\n\nO que foi escrito nele será apagado. O Board original continua em Boards.`;
      if (!confirm(msg)) return;
      b.disabled = true;
      try {
        const r = await tirarDaAula(f, a.id);
        toast(r === "excluido" ? "Board excluído desta aula." : "Board tirado desta aula.");
        pintarBoards();
      } catch (err) { toast(friendlyError(err)); b.disabled = false; }
    }));
  }).catch(() => {});
  pintarBoards();
  $("i-body").querySelectorAll("[data-av]").forEach((el) => { const s = mapa[el.dataset.av]; if (s) renderAvatar(el, s); });
  const acts = {
    agendada: `
      <button class="${jaComecou(a) ? "btn btn-primary" : "act"}" type="button" data-do="encerrar">${icon("check")}Encerrar aula</button>
      <button class="act" type="button" data-do="cancelar" title="Avisou com antecedência: não consome aula do pacote">Cancelar (avisou antes)</button>
      <button class="act" type="button" data-do="editar">${icon("edit")}Editar / remarcar</button>
      <button class="act" type="button" data-do="enviarhw">${icon("homework")}Enviar homework</button>
      <button class="act danger" type="button" data-do="excluir">${icon("trash")}Excluir</button>
      <p class="hint item-rule">Faltou ou avisou em cima da hora: toque em Encerrar aula e escolha “Faltou” (conta como dada). Avisou antes: cancele e reagende.</p>`,
    cancelada: `
      <button class="btn btn-soft" type="button" data-do="enviarhw">${icon("homework")}Enviar homework mesmo assim</button>
      <button class="act danger" type="button" data-do="excluir">${icon("trash")}Excluir</button>
      <button class="btn btn-primary" type="button" data-do="reativar">Reativar aula</button>`,
    realizada: `
      <button class="act" type="button" data-do="editar">${icon("edit")}Editar data e horário</button>
      <button class="act" type="button" data-do="reativar">Desfazer “dada”</button>
      <button class="btn btn-primary" type="button" data-do="encerrar">${icon("book")}Registro da aula</button>`,
    falta: `
      <button class="act" type="button" data-do="editar">${icon("edit")}Editar data e horário</button>
      <button class="act" type="button" data-do="reativar">Desfazer “falta”</button>
      <button class="btn btn-primary" type="button" data-do="encerrar">${icon("book")}Registro da aula</button>`,
  };
  if (soExternos(a.alunos)) {
    acts.agendada = `
      <button class="act" type="button" data-do="editar">${icon("edit")}Editar / remarcar</button>
      <button class="act" type="button" data-do="cancelar">Cancelar aula</button>
      <button class="act danger" type="button" data-do="excluir">${icon("trash")}Excluir</button>
      <p class="hint item-rule">Aluno externo: a aula acontece fora do app (sem tema, Board ou encerrar). Ela fica só na agenda e no Google Agenda.</p>`;
    acts.realizada = acts.realizada.replace(/<button class="btn btn-primary"[\s\S]*$/, "");
    acts.falta = acts.falta.replace(/<button class="btn btn-primary"[\s\S]*$/, "");
  }
  $("i-actions").innerHTML = acts[a.status];
  // aluno sem app: sem homework nem Board
  if (a.alunos.every(ehExterno)) $("i-actions").querySelectorAll("[data-do=enviarhw]").forEach((b) => b.remove());
  $("i-actions").dataset.id = a.id;
  dlgItem.showModal();
}

$("i-actions").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-do]");
  if (!b) return;
  const a = itens.find((x) => x.id === $("i-actions").dataset.id);
  const acao = b.dataset.do;
  if (acao === "editar") { dlgItem.close(); return abrirForm(a); }
  if (acao === "encerrar") { dlgItem.close(); return abrirEncerrar(a, { alunos, aoSalvar: carregar }); }
  if (acao === "enviarhw") {
    dlgItem.close();
    return abrirEnviarHomework({ alunos, para: a.alunos, agenda: a.id, titulo: `Aula de ${a.data.split("-").reverse().join("/")} · ${a.hora}` });
  }
  try {
    if (acao === "cancelar") {
      if (!confirm(`Cancelar a aula de ${longa(a.data)} às ${a.hora}? Ela NÃO será descontada do pacote, e os alunos verão como cancelada.`)) return;
      await definirStatus(a.id, "cancelada"); toast("Aula cancelada.");
    } else if (acao === "reativar") {
      await definirStatus(a.id, "agendada"); toast("Aula reativada.");
    } else if (acao === "excluir") {
      // Boards desta aula: os não concluídos vão junto (senão ficam "em andamento" para o aluno);
      // Board que veio de uma aula anterior volta para ela; concluído fica guardado no histórico
      let boards = [];
      try { boards = (await todasAsFolhas()).filter((f) => daAula(f, a.id) && !f.importado); } catch {}
      const vaoJunto = boards.filter((f) => !f.concluida || (f.aulas || []).some((x) => x !== a.id));
      if (!confirm(`Excluir esta aula da agenda? Ela some também para os alunos.${vaoJunto.length ? `\n\n${vaoJunto.length === 1 ? "O Board desta aula também será tirado" : `Os ${vaoJunto.length} Boards desta aula também serão tirados`} (o Board original continua em Boards).` : ""}`)) return;
      for (const f of vaoJunto) { try { await tirarDaAula(f, a.id); } catch {} }
      await excluirItem(a.id); toast(vaoJunto.length ? "Aula e Boards excluídos." : "Aula excluída.");
    }
    dlgItem.close();
    await carregar();
  } catch (err) { toast(friendlyError(err)); }
});

// ---------- Início ----------
if (p) {
  $("logout").addEventListener("click", logout);
  try { alunos = await listarParaAgenda(); } catch (err) { toast(friendlyError(err)); }
  mapa = Object.fromEntries(alunos.map((a) => [a.id, a]));
  seletor = criarSeletor("gpick", alunos, { aoMudar: temaSoParaApp });
  const pedidoItem = new URLSearchParams(location.search).get("item");
  if (pedidoItem) segunda = segundaDe(new URLSearchParams(location.search).get("dia") || hojeTexto());
  await carregar();
  if (pedidoItem) abrirItem(pedidoItem);

  $("wk-prev").addEventListener("click", () => { segunda = somarDias(segunda, -7); carregar(); });
  $("wk-next").addEventListener("click", () => { segunda = somarDias(segunda, 7); carregar(); });
  $("wk-today").addEventListener("click", () => { segunda = segundaDe(hojeTexto()); carregar(); });
  LARGA.addEventListener("change", render);
  $("btn-new").addEventListener("click", () => abrirForm());
  $("i-body").addEventListener("click", (e) => {
    const w = e.target.closest("[data-w]");
    if (!w) return;
    const a = itens.find((x) => x.id === $("i-actions").dataset.id);
    if (a) abrirWhats(a, alunos, w.dataset.w);
  });
  // ---------- Sala do Teams ----------
  // recarrega a lista de alunos (mesmo array: o seletor e o mapa enxergam a mudança)
  const recarregarAlunos = async () => {
    const novos = await listarParaAgenda();
    alunos.length = 0; alunos.push(...novos);
    mapa = Object.fromEntries(alunos.map((a) => [a.id, a]));
    seletor.set(seletor.get());
  };
  let salasAntes = {};
  const pintarSalas = () => {
    const q = $("sl-q").value.trim().toLowerCase();
    $("sl-lista").innerHTML = alunos.filter((a) => !q || a.nome.toLowerCase().includes(q)).map((a) => `<label class="sl-linha">
      <span>${esc(a.nome)}<small>${a.externo ? `Externo${a.empresa ? ` · ${esc(a.empresa)}` : ""}` : esc(a.nivel || "")}</small></span>
      <input class="input" type="url" data-sala="${esc(a.id)}" value="${esc(salasAntes[a.id] ?? a.sala ?? "")}" placeholder="Link próprio (opcional)"></label>`).join("") || `<p class="hint">Nenhum aluno.</p>`;
  };
  $("sl-q").addEventListener("input", () => {
    $("sl-lista").querySelectorAll("[data-sala]").forEach((i) => { salasAntes[i.dataset.sala] = i.value; });
    pintarSalas();
  });
  $("btn-sala").addEventListener("click", async () => {
    $("sl-link").value = await lerSala().catch(() => "");
    const salas = await listarSalas().catch(() => ({}));
    alunos.forEach((a) => { a.sala = salas[a.id] || ""; });
    salasAntes = {}; $("sl-q").value = "";
    $("sl-q").hidden = alunos.length < 8;
    pintarSalas();
    $("sl-alert").className = "alert";
    $("dlg-sala").showModal();
  });
  $("f-sala").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("sl-lista").querySelectorAll("[data-sala]").forEach((i) => { salasAntes[i.dataset.sala] = i.value; });
    try {
      await salvarSala($("sl-link").value);
      const mudou = alunos.filter((a) => (salasAntes[a.id] ?? a.sala ?? "").trim() !== (a.sala || ""));
      for (const a of mudou) { await salvarSalaDoAluno(a.id, salasAntes[a.id]); a.sala = (salasAntes[a.id] || "").trim(); }
      $("dlg-sala").close(); toast("Links salvos.");
    } catch (err) { $("sl-alert").className = "alert err show"; $("sl-alert").textContent = friendlyError(err); }
  });

  // ---------- Google Agenda ----------
  const gcTexto = () => {
    $("gcal-txt").textContent = gcal.automatico() ? "Google Agenda ✓" : !gcal.ligado() ? "Google Agenda" : gcal.temToken() ? "Google Agenda ✓" : "Google Agenda · atualizar";
    const atencao = !gcal.automatico() && gcal.ligado() && !gcal.temToken();
    $("btn-gcal").classList.toggle("gc-atencao", atencao);
    $("btn-mais").classList.toggle("gc-atencao", atencao); // o aviso também aparece com o menu fechado
  };
  const gcStatus = (t, erro = false) => { $("gc-alert").className = erro ? "alert err show" : "alert"; $("gc-alert").textContent = erro ? t : ""; if (!erro) $("gc-status").textContent = t; };
  const pintarGcal = () => {
    gcTexto();
    $("gc-sair").hidden = !gcal.ligado();
    if (!gcal.configurado()) { $("gc-status").innerHTML = "<b>Falta configurar.</b> Siga o passo a passo do Google Cloud e me envie o “ID do cliente”."; $("gc-ok").hidden = true; return; }
    $("gc-ok").hidden = false;
    $("gc-auto").hidden = gcal.automatico();
    if (gcal.automatico()) { $("gc-status").innerHTML = "<b>Automático ✓</b> O servidor envia cada aula para o Google na hora em que você agenda, muda ou cancela — mesmo com o app fechado."; $("gc-ok").textContent = "Conferir tudo agora"; $("gc-sair").hidden = true; return; }
    if (!gcal.ligado()) { $("gc-status").textContent = "Não conectado."; $("gc-ok").textContent = "Conectar com Google"; }
    else if (!gcal.temToken()) { $("gc-status").textContent = "Conectado, mas o Google pede para confirmar de novo (vale por cerca de 1 hora por vez)."; $("gc-ok").textContent = "Confirmar e sincronizar"; }
    else { $("gc-status").textContent = "Conectado. As aulas são enviadas sempre que a Agenda muda."; $("gc-ok").textContent = "Sincronizar agora"; }
  };
  const sincronizarGcal = async (avisar = false) => {
    try {
      const r = await gcal.sincronizarJanela();
      if (r && avisar) toast(`Google Agenda em dia: ${r.criadas} nova(s), ${r.mudadas} atualizada(s), ${r.apagadas} removida(s).`);
    } catch (err) {
      if (avisar) toast(friendlyError(err));
    }
    gcTexto();
  };
  let gcTimer = null;
  agendaMudou = () => { clearTimeout(gcTimer); gcTimer = setTimeout(() => sincronizarGcal(false), 1200); };
  $("btn-gcal").addEventListener("click", () => {
    $("gc-alert").className = "alert"; pintarGcal();
    gcal.statusAutomatico().then(() => { pintarGcal(); gcTexto(); });
    // conectado e com permissão válida: sincroniza direto (sem abrir janela)
    $("dlg-gcal").showModal();
  });
  $("dlg-gcal").querySelector("[data-close]").addEventListener("click", () => $("dlg-gcal").close());
  $("gc-auto").addEventListener("click", async () => {
    $("gc-auto").disabled = true; gcStatus("Abrindo o Google…");
    try {
      const r = await gcal.ligarAutomatico();
      gcStatus(`Automático ligado ✓ ${r?.aulas ? `· ${r.aulas} aula(s) conferidas no Google` : ""}`);
      toast("Google Agenda automático ligado.");
    } catch (err) { gcStatus(err?.message || "Não foi possível ligar o automático.", true); }
    $("gc-auto").disabled = false; pintarGcal(); gcTexto();
  });
  $("gc-ok").addEventListener("click", async () => {
    if (gcal.automatico()) { // pede ao servidor uma conferência completa (reconectar não é preciso)
      $("gc-ok").disabled = true;
      try { const { chamarFuncao } = await import("../lib/firebase.js"); const r = await chamarFuncao("gcalConectar", {}); gcStatus(`Tudo conferido ✓ · ${r?.aulas || 0} aula(s) no Google`); } catch (err) { gcStatus(err?.message || "Não deu para conferir agora.", true); }
      $("gc-ok").disabled = false; return;
    }
    $("gc-ok").disabled = true;
    try {
      if (!gcal.temToken()) await gcal.conectar(); // abre a janelinha do Google (precisa do toque)
      gcStatus("Enviando as aulas…");
      const r = await gcal.sincronizarJanela();
      pintarGcal();
      if (r) gcStatus(`Pronto! ${r.criadas} aula(s) nova(s), ${r.mudadas} atualizada(s), ${r.apagadas} removida(s) no Google Agenda.`);
    } catch (err) { gcStatus(friendlyError(err), true); }
    $("gc-ok").disabled = false; gcTexto();
  });
  $("gc-sair").addEventListener("click", () => {
    if (!confirm("Desconectar o Google Agenda? As aulas que já estão lá continuam, mas deixam de ser atualizadas.")) return;
    gcal.desconectar(); pintarGcal();
  });
  gcTexto();
  gcal.instalarAviso();
  document.addEventListener("gcal-pendente", gcTexto);
  gcal.statusAutomatico().then(gcTexto).catch(() => {});
  sincronizarGcal(false);

  // ---------- Alunos sem app ----------
  const limparExt = () => {
    ["ex-id", "ex-nome", "ex-tel", "ex-emp", "ex-link"].forEach((i) => { $(i).value = ""; });
    $("ex-form-tit").textContent = "Novo aluno externo"; $("ex-save").textContent = "Adicionar"; $("ex-novo").hidden = true;
    $("ex-alert").className = "alert";
  };
  const pintarExt = async () => {
    const [l, salas] = await Promise.all([listarExternos(), listarSalas().catch(() => ({}))]);
    $("ex-lista").innerHTML = l.length ? l.map((x) => `<div class="ex-item" data-ext="${esc(x.id)}">
      <span class="nome"><b>${esc(x.nome)}</b><small>${[x.empresa, x.telefone, salas[x.id] ? "link do Teams ✓" : ""].filter(Boolean).map(esc).join(" · ") || "sem dados extras"}</small></span>
      <button class="act" type="button" data-ext-edit="${esc(x.id)}">${icon("edit")}Editar</button>
      <button class="act danger" type="button" data-ext-del="${esc(x.id)}" aria-label="Excluir ${esc(x.nome)}">${icon("trash")}</button></div>`).join("")
      : `<p class="hint">Nenhum aluno externo ainda.</p>`;
    $("ex-lista").dataset.salas = JSON.stringify(salas);
    $("ex-lista").dataset.lista = JSON.stringify(l);
  };
  $("btn-ext").addEventListener("click", async () => { limparExt(); await pintarExt(); $("dlg-ext").showModal(); });
  $("dlg-ext").querySelector("[data-close]").addEventListener("click", () => $("dlg-ext").close());
  $("ex-novo").addEventListener("click", limparExt);
  $("ex-lista").addEventListener("click", async (e) => {
    const lista = JSON.parse($("ex-lista").dataset.lista || "[]"), salas = JSON.parse($("ex-lista").dataset.salas || "{}");
    const ed = e.target.closest("[data-ext-edit]");
    if (ed) {
      const x = lista.find((y) => y.id === ed.dataset.extEdit); if (!x) return;
      $("ex-id").value = x.id; $("ex-nome").value = x.nome; $("ex-tel").value = x.telefone || ""; $("ex-emp").value = x.empresa || ""; $("ex-link").value = salas[x.id] || "";
      $("ex-form-tit").textContent = `Editar ${x.nome}`; $("ex-save").textContent = "Salvar"; $("ex-novo").hidden = false;
      $("ex-nome").focus();
      return;
    }
    const del = e.target.closest("[data-ext-del]");
    if (del) {
      const x = lista.find((y) => y.id === del.dataset.extDel);
      if (!confirm(`Excluir ${x?.nome || "este aluno"}? As aulas já marcadas continuam na Agenda, mas sem o nome.`)) return;
      try { await excluirExterno(del.dataset.extDel); await pintarExt(); await recarregarAlunos(); await carregar(); toast("Aluno excluído."); }
      catch (err) { toast(friendlyError(err)); }
    }
  });
  $("f-ext").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("ex-save").disabled = true;
    try {
      const id = await salvarExterno({ id: $("ex-id").value || null, nome: $("ex-nome").value, telefone: $("ex-tel").value, empresa: $("ex-emp").value });
      await salvarSalaDoAluno(id, $("ex-link").value);
      toast($("ex-id").value ? "Aluno atualizado." : "Aluno adicionado. Ele já aparece ao agendar aula.");
      limparExt(); await pintarExt(); await recarregarAlunos(); await carregar();
    } catch (err) { $("ex-alert").className = "alert err show"; $("ex-alert").textContent = friendlyError(err); }
    $("ex-save").disabled = false;
  });
  // ---------- Horários de costume ----------
  let rotinas = {};
  const linhaRotina = (h = { dia: 1, hora: "", duracao: 60 }) => `<div class="rt-linha">
      <select class="input" data-k="dia">${DIAS_ROT.slice(1).map((d, i) => `<option value="${i + 1}" ${h.dia === i + 1 ? "selected" : ""}>${d}</option>`).join("")}</select>
      <input class="input" data-k="hora" type="time" step="300" value="${esc(h.hora)}">
      <select class="input" data-k="duracao">${[30, 45, 60, 90, 120].map((m) => `<option value="${m}" ${Number(h.duracao) === m ? "selected" : ""}>${m} min</option>`).join("")}</select>
      <button class="del" type="button" data-rt-rm aria-label="Tirar">${icon("trash")}</button>
    </div>`;
  const pintarRotina = () => {
    const uid = $("rt-aluno").value;
    const hs = rotinas[uid] || [];
    $("rt-lista").innerHTML = hs.length ? hs.map(linhaRotina).join("") : linhaRotina();
  };
  const lerLinhas = () => [...$("rt-lista").querySelectorAll(".rt-linha")].map((l) => ({
    dia: Number(l.querySelector("[data-k=dia]").value), hora: l.querySelector("[data-k=hora]").value, duracao: Number(l.querySelector("[data-k=duracao]").value),
  })).filter((h) => h.hora);
  $("btn-rotina").addEventListener("click", async () => {
    rotinas = await listarRotinas().catch(() => ({}));
    $("rt-aluno").innerHTML = alunos.map((a) => `<option value="${esc(a.id)}">${esc(a.nome)}${rotinas[a.id]?.length ? ` · ${rotinas[a.id].map((h) => `${DIAS_ROT[h.dia].slice(0, 3)} ${h.hora}`).join(", ")}` : ""}</option>`).join("");
    $("rt-alert").className = "alert";
    pintarRotina();
    $("dlg-rotina").showModal();
  });
  $("rt-aluno").addEventListener("change", () => { $("rt-alert").className = "alert"; pintarRotina(); });
  $("rt-add").addEventListener("click", () => $("rt-lista").insertAdjacentHTML("beforeend", linhaRotina()));
  $("rt-lista").addEventListener("click", (e) => { if (e.target.closest("[data-rt-rm]")) e.target.closest(".rt-linha").remove(); });
  // horário pela metade (ex.: "11:--") não pode ser descartado em silêncio
  const horaIncompleta = () => {
    const ruim = [...$("rt-lista").querySelectorAll("[data-k=hora]")].find((i) => i.validity.badInput);
    if (!ruim) return false;
    $("rt-alert").className = "alert err show";
    $("rt-alert").textContent = "Complete o horário: faltam os minutos (ex.: 11:00).";
    ruim.focus(); ruim.scrollIntoView({ behavior: "smooth", block: "center" });
    toast("Complete o horário: faltam os minutos.");
    return true;
  };
  $("f-rotina").addEventListener("submit", async (e) => {
    e.preventDefault();
    const uid = $("rt-aluno").value;
    if (horaIncompleta()) return;
    try {
      rotinas[uid] = lerLinhas();
      await salvarRotina(uid, rotinas[uid]);
      toast(`Horário de ${firstName(mapa[uid]?.nome || "aluno")} salvo.`);
      $("rt-alert").className = "alert ok show";
      $("rt-alert").textContent = rotinas[uid].length
        ? "Horário salvo. Para colocar as aulas na agenda, toque em “Agendar as próximas 4 semanas”."
        : "Horário removido.";
      $("rt-alert").scrollIntoView({ behavior: "smooth", block: "nearest" });
      $("rt-aluno").querySelector(`option[value="${CSS.escape(uid)}"]`).textContent = `${mapa[uid]?.nome}${rotinas[uid].length ? ` · ${rotinas[uid].map((h) => `${DIAS_ROT[h.dia].slice(0, 3)} ${h.hora}`).join(", ")}` : ""}`;
    } catch (err) { $("rt-alert").className = "alert err show"; $("rt-alert").textContent = friendlyError(err); }
  });
  $("rt-gerar").addEventListener("click", async () => {
    const uid = $("rt-aluno").value;
    if (horaIncompleta()) return;
    if (lerLinhas().length) { rotinas[uid] = lerLinhas(); await salvarRotina(uid, rotinas[uid]).catch(() => {}); }
    const com = Object.entries(rotinas).filter(([, hs]) => hs.length);
    if (!com.length) { $("rt-alert").className = "alert err show"; $("rt-alert").textContent = "Cadastre o horário de pelo menos um aluno."; return; }
    if (!confirm(`Agendar as próximas 4 semanas para ${com.length} aluno(s) pelo horário de costume? Aulas que já existem no mesmo dia e horário não são repetidas.`)) return;
    $("rt-gerar").disabled = true;
    try {
      const n = await agendarPelaRotina(Object.fromEntries(com));
      $("dlg-rotina").close();
      toast(n ? `${n} aula(s) agendada(s).` : "Nada novo para agendar: as aulas já estavam na agenda.");
      await carregar();
    } catch (err) { $("rt-alert").className = "alert err show"; $("rt-alert").textContent = friendlyError(err); }
    $("rt-gerar").disabled = false;
  });
  // Menu "Mais": fecha ao escolher, ao tocar fora e com Esc
  const mais = $("ag-mais");
  mais.addEventListener("click", (e) => { if (e.target.closest(".mais-pop button")) mais.open = false; });
  document.addEventListener("click", (e) => { if (mais.open && !mais.contains(e.target)) mais.open = false; });
  mais.addEventListener("keydown", (e) => { if (e.key === "Escape" && mais.open) { mais.open = false; $("btn-mais").focus(); } });
  // Minhas Aulas → "Aula dada agora": já abre com hoje, a hora atual e "já dada" marcado
  if (pedidoDada) {
    abrirForm(null, hojeTexto());
    const d = new Date(); $("g-hora").value = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes() - (d.getMinutes() % 5)).padStart(2, "0")}`;
    $("g-dada").checked = true;
  }
  // Pendências → "Aluno novo": já abre com o aluno escolhido
  if (pedidoAluno && mapa[pedidoAluno]) { abrirForm(null, hojeTexto()); seletor.set([pedidoAluno]); }
  $("week").addEventListener("click", (e) => {
    const add = e.target.closest("[data-add]");
    if (add) return abrirForm(null, add.dataset.add, add.dataset.hora || "");
    const ok = e.target.closest("[data-ok]");
    if (ok) return abrirEncerrar(itens.find((x) => x.id === ok.dataset.ok), { alunos, aoSalvar: carregar });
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
