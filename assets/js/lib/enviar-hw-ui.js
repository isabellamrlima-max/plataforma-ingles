// ============================================================
// JANELA "ENVIAR HOMEWORK" — usada no cartão do aluno, na Agenda e no banco de Homework.
// abrirEnviarHomework({ alunos, para: [uids], hws: [{id,titulo}], agenda, titulo }) → true se enviou
// ============================================================
import { toast, friendlyError, firstName } from "./core.js";
import { esc, icon } from "./questoes.js";
import { criarSeletor } from "./seletor-alunos.js";
import { criarBuscaHomework } from "./busca-homework.js";
import { listarTodos } from "./homework-api.js";
import { enviarHomework } from "./envios-api.js";

let banco = null, sel = null, busca = null, alunosDe = null;
const hojeTxt = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const dataBr = (s) => s.split("-").reverse().join("/");

function dialogo() {
  let d = document.getElementById("dlg-enviar-hw");
  if (d) return d;
  d = document.createElement("dialog");
  d.className = "sheet";
  d.id = "dlg-enviar-hw";
  d.innerHTML = `<form class="sheet-form" novalidate>
    <div class="sheet-head">
      <div><span class="eyebrow" id="evh-eyebrow">Homework</span><h2>Enviar homework</h2></div>
      <button class="icon-x" type="button" data-evh-close aria-label="Fechar"><svg aria-hidden="true"><use href="assets/icons/sprite.svg#x"/></svg></button>
    </div>
    <div class="pv-body form" id="evh-corpo">
      <div class="field">
        <div class="pick-head"><label id="evh-l-alunos">Para quem</label><button class="text-link" type="button" id="evhp-all">Selecionar todos</button></div>
        <input class="input pick-search" id="evhp-q" type="search" placeholder="Buscar aluno" aria-label="Buscar aluno" hidden>
        <div class="pick-list" id="evhp" role="group" aria-labelledby="evh-l-alunos"></div>
        <small class="hint" id="evhp-count">Nenhum aluno selecionado.</small>
      </div>
      <div class="field">
        <label for="evhh-q">Homework</label>
        <div class="hw-linked" id="evhh-linked"></div>
        <div class="hw-search">
          <input class="input" id="evhh-q" type="search" placeholder="Buscar homework por título, conteúdo ou nível" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="evhh-results">
          <div class="hw-results" id="evhh-results" role="listbox" hidden></div>
        </div>
        <small class="hint">Pode ser de qualquer nível: o aluno consegue abrir o que você enviar.</small>
      </div>
      <div class="field">
        <label for="evh-prazo">Prazo <span class="opt-label">(opcional)</span></label>
        <input class="input" id="evh-prazo" type="date">
      </div>
      <div class="field">
        <label for="evh-msg">Mensagem <span class="opt-label">(opcional)</span></label>
        <textarea class="input" id="evh-msg" rows="2" maxlength="500" placeholder="Ex.: Para a gente revisar na aula remarcada 😉"></textarea>
      </div>
      <div class="alert" id="evh-alert" role="alert"></div>
    </div>
    <div class="pv-body evh-ok" id="evh-ok" hidden></div>
    <div class="sheet-foot" id="evh-foot">
      <button class="btn btn-soft" type="button" data-evh-close>Cancelar</button>
      <button class="btn btn-primary" type="submit" id="evh-save">Enviar</button>
    </div>
  </form>`;
  document.body.append(d);
  return d;
}

export async function abrirEnviarHomework({ alunos = [], para = [], hws = [], agenda = null, titulo = "" } = {}) {
  const d = dialogo();
  const $ = (id) => d.querySelector("#" + id);
  $("evh-eyebrow").textContent = titulo || "Homework";
  $("evh-corpo").hidden = false; $("evh-foot").hidden = false; $("evh-ok").hidden = true;
  $("evh-alert").className = "alert"; $("evh-alert").textContent = "";
  $("evh-prazo").value = ""; $("evh-prazo").min = hojeTxt(); $("evh-msg").value = "";
  try { banco = await listarTodos(); } catch { banco ||= []; } // a cada abertura: ela pode ter acabado de publicar
  // criados uma vez por página (cada um prende os próprios ouvintes nos campos)
  if (!sel || alunosDe !== alunos) { sel = criarSeletor("evhp", alunos); alunosDe = alunos; }
  if (busca) busca.usarBanco(banco); else busca = criarBuscaHomework("evhh", banco);
  sel.set(para);
  busca.set(hws);

  return new Promise((resolve) => {
    let enviou = false;
    const form = d.querySelector("form");
    const fechar = () => d.close();
    d.querySelectorAll("[data-evh-close]").forEach((b) => { b.onclick = fechar; });
    d.onclose = () => resolve(enviou);
    const alerta = (t) => { $("evh-alert").className = "alert show err"; $("evh-alert").textContent = t; };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const quem = sel.get(), escolhidos = busca.get();
      if (!quem.length) return alerta("Escolha pelo menos um aluno.");
      if (!escolhidos.length) return alerta("Escolha pelo menos um homework.");
      const rasc = escolhidos.filter((h) => { const b = banco.find((x) => x.id === h.id); return !b || !b.publicado; });
      if (rasc.length) return alerta(`“${rasc[0].titulo}” é rascunho: publique no banco de Homework antes de enviar.`);
      const prazo = $("evh-prazo").value || null;
      const mensagem = $("evh-msg").value;
      $("evh-save").disabled = true;
      try {
        await enviarHomework({ alunos: quem, homeworks: escolhidos, mensagem, prazo, agenda });
        enviou = true;
        // pronto: opção de avisar no WhatsApp
        const nomes = quem.map((u) => firstName(alunos.find((a) => a.id === u)?.nome || "")).filter(Boolean);
        const link = new URL("aluno-homework.html", location.href).href;
        const texto = `Hello${quem.length === 1 && nomes[0] ? `, ${nomes[0]}` : ""}! 📚 Te enviei ${escolhidos.length === 1 ? "um homework" : `${escolhidos.length} homeworks`} no app: ${escolhidos.map((h) => h.titulo).join(", ")}.`
          + `${prazo ? ` Prazo: ${dataBr(prazo)}.` : ""}${mensagem.trim() ? `\n${mensagem.trim()}` : ""}\n${link}`;
        $("evh-corpo").hidden = true; $("evh-foot").hidden = true; $("evh-ok").hidden = false;
        $("evh-ok").innerHTML = `<div class="evh-feito">${icon("check")}<h3>Enviado!</h3>
          <p>${esc(nomes.join(", ") || "O aluno")} ${quem.length === 1 ? "já recebeu" : "já receberam"} o aviso no sininho do app.</p>
          <a class="btn btn-primary btn-whats" href="https://wa.me/?text=${encodeURIComponent(texto)}" target="_blank" rel="noopener">Avisar também no WhatsApp</a>
          <button class="btn btn-soft" type="button" data-evh-close>Fechar</button></div>`;
        $("evh-ok").querySelector("[data-evh-close]").onclick = fechar;
        toast("Homework enviado.");
      } catch (err) { alerta(friendlyError(err)); }
      $("evh-save").disabled = false;
    };
    d.showModal();
  });
}
