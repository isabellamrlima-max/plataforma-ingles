// ============================================================
// ENCERRAR AULA — uma janela só para fechar a aula:
// presença (dada / falta), até qual página cada aluno vê no Board,
// tema, observações e homework. Um "Salvar" e tudo fica ligado:
// Agenda (desconta do pacote), Minhas Aulas e Boards.
// É o ÚNICO jeito de dar uma aula como dada: Hoje, Agenda, Pendências, Minhas Aulas e dentro do Board
// abrem esta mesma janela.
// ============================================================
import { toast, friendlyError, firstName } from "./core.js";
import { esc, icon } from "./questoes.js";
import { definirStatus, definirDocumentos, obterItem, CONSOME, deTexto, horaFim, jaComecou } from "./agenda-api.js";
import { criarEscolhaDocs } from "./docs-aula.js";
import { listarAulas, salvarAula } from "./aulas-api.js";
import { todasAsFolhas, concluirFolha, ultimaPaginaUsada } from "./folhas-api.js";
import { listarMateriais } from "./materiais-api.js";
import { listarTodos } from "./homework-api.js";
import { criarBuscaHomework } from "./busca-homework.js";
import { alunosSemPacoteParaAula } from "./financeiro-api.js";

let dlg = null;
let banco = null;
let busca = null;   // busca de homework (criada uma vez só)
let docs = null;    // documentos da biblioteca ligados à aula

function montar() {
  if (dlg) return dlg;
  dlg = document.createElement("dialog");
  dlg.className = "sheet";
  dlg.id = "dlg-encerrar";
  dlg.setAttribute("aria-labelledby", "ea-title");
  dlg.innerHTML = `
    <form class="sheet-form" id="ea-form" novalidate>
      <div class="sheet-head">
        <div><span class="eyebrow" id="ea-quando"></span><h2 id="ea-title">Encerrar aula</h2></div>
        <button class="icon-x" type="button" data-close aria-label="Fechar">${icon("x")}</button>
      </div>
      <div class="pv-body form">
        <p class="ea-quem" id="ea-quem"></p>
        <p class="aula-aviso" id="ea-antes" hidden></p>
        <div class="field">
          <span class="lbl">Presença</span>
          <div class="seg ea-seg" role="radiogroup" aria-label="Presença">
            <label><input type="radio" name="ea-pres" value="realizada" checked><span>Aula dada</span></label>
            <label><input type="radio" name="ea-pres" value="falta"><span>Faltou / avisou tarde</span></label>
          </div>
          <small class="hint">Faltou ou avisou em cima da hora: conta como aula dada.</small>
        </div>
        <div class="field ea-enviados" id="ea-enviados" hidden></div>
        <div class="field" id="ea-boards-box" hidden>
          <span class="lbl">Board</span>
          <div id="ea-boards" class="ea-boards"></div>
        </div>
        <div class="field" id="ea-falta-box" hidden>
          <label for="ea-obs-falta">Observação <span class="opt-label">(opcional)</span></label>
          <textarea class="input textarea" id="ea-obs-falta" rows="2" maxlength="500" placeholder="Ex.: avisou 10 min antes, estava doente…"></textarea>
        </div>
        <div class="field ea-so-dada">
          <label for="ea-tema">Tema da aula</label>
          <input class="input" id="ea-tema" type="text" maxlength="200" placeholder="Ex.: Simple Present – questions">
        </div>
        <div class="field ea-so-dada">
          <label for="ea-obs">Observações <span class="opt-label">(opcional)</span></label>
          <textarea class="input textarea" id="ea-obs" rows="2" maxlength="3000" placeholder="Ex.: páginas do livro, vocabulário, o que revisar…"></textarea>
        </div>
        <div class="field ea-so-dada">
          <label for="ea-q">Homework <span class="opt-label">(opcional)</span></label>
          <div class="hw-linked" id="ea-linked"></div>
          <div class="hw-search">
            <input class="input" id="ea-q" type="search" placeholder="Buscar homework por título, conteúdo ou nível" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="ea-results">
            <div class="hw-results" id="ea-results" role="listbox" hidden></div>
          </div>
        </div>
        <div class="field ea-so-dada">
          <span class="lbl">Documentos <span class="opt-label">(opcional)</span></span>
          <div id="ea-docs"></div>
          <small class="hint">O aluno abre em Minhas Aulas, quando quiser.</small>
        </div>
        <div class="alert" id="ea-alert" role="alert"></div>
      </div>
      <div class="sheet-foot">
        <button class="btn btn-soft" type="button" data-close>Cancelar</button>
        <button class="btn btn-primary" type="submit" id="ea-save">Salvar e encerrar</button>
      </div>
    </form>`;
  document.body.appendChild(dlg);
  docs = criarEscolhaDocs(dlg.querySelector("#ea-docs"));
  dlg.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => dlg.close()));
  return dlg;
}

/**
 * Abre a janela para a aula da agenda `aula`. alunos = lista básica (nome, id).
 * sugestoes = { idDoBoard: página } quando quem chama já sabe até onde a aula foi.
 * aoSalvar({ status, boards: { idDoBoard: página | null (todas) } }) é chamado depois de gravar.
 */
export async function abrirEncerrar(aula, { alunos = [], sugestoes = {}, aoSalvar } = {}) {
  const d = montar();
  const $ = (id) => d.querySelector(`#${id}`);
  const nome = (uid) => alunos.find((a) => a.id === uid)?.nome || "Aluno";
  const dataTxt = deTexto(aula.data).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" });
  $("ea-quando").textContent = `${dataTxt} · ${aula.hora}–${horaFim(aula.hora, aula.duracao)}`;
  $("ea-title").textContent = CONSOME.includes(aula.status) ? "Registro da aula" : "Encerrar aula";
  $("ea-quem").textContent = aula.alunos.map(nome).join(", ");
  $("ea-alert").className = "alert";
  const agendada = !CONSOME.includes(aula.status), rotulo = agendada ? "Salvar e encerrar" : "Salvar";
  $("ea-save").textContent = rotulo;
  $("ea-antes").hidden = !(agendada && !jaComecou(aula));
  $("ea-antes").textContent = "Esta aula ainda não aconteceu. Encerre só se ela foi adiantada ou se o aluno avisou em cima da hora.";
  $("ea-form").reset();
  d.querySelector(`input[name="ea-pres"][value="${aula.status === "falta" ? "falta" : "realizada"}"]`).checked = true;
  $("ea-boards-box").hidden = true;
  $("ea-boards").innerHTML = "";
  docs.set(aula.documentos);
  $("ea-obs-falta").value = aula.status === "falta" ? aula.obs || "" : "";
  // Faltou: só a observação. Aula dada: Board, tema, observações e homework.
  let temBoards = false;
  const modo = () => {
    const falta = d.querySelector('input[name="ea-pres"]:checked').value === "falta";
    $("ea-falta-box").hidden = !falta;
    d.querySelectorAll(".ea-so-dada").forEach((el) => { el.hidden = falta; });
    $("ea-boards-box").hidden = falta || !temBoards;
    $("ea-alert").className = "alert";
  };
  d.querySelectorAll('input[name="ea-pres"]').forEach((r) => { r.onchange = modo; });
  modo();
  d.showModal();
  $("ea-save").disabled = true; // até carregar o registro e os Boards: salvar antes disso criaria um registro repetido

  // dados da aula: registro já feito, Boards, banco de homework
  let conteudo = null, folhas = [], mats = [];
  try {
    const [aulas, fs, ms, b] = await Promise.all([listarAulas(), todasAsFolhas(), listarMateriais(), listarTodos()]);
    banco = b;
    conteudo = aula.conteudo_id ? aulas.find((x) => x.id === aula.conteudo_id) || null : null;
    folhas = fs.filter((f) => f.aula === aula.id);
    if (!aula.documentos) docs.set((await obterItem(aula.id))?.documentos);
    mats = ms;
  } catch (err) { toast(friendlyError(err)); }
  if (busca) busca.usarBanco(banco || []); else busca = criarBuscaHomework("ea", banco || []);
  $("ea-tema").value = conteudo?.tema || aula.tema || "";
  // homework enviado fora da aula para estes alunos (últimos 45 dias): para retomar na aula
  $("ea-enviados").hidden = true;
  import("./envios-api.js").then(async ({ listarEnvios, entregasPorAlunoHw, situacao }) => {
    const [envs, ent] = await Promise.all([listarEnvios(), entregasPorAlunoHw()]);
    const desde = new Date(Date.now() - 45 * 864e5).toISOString();
    const d0 = new Date(), hoje = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, "0")}-${String(d0.getDate()).padStart(2, "0")}`;
    const nomeDe = (u) => (alunos || []).find((a) => a.id === u)?.nome?.split(" ")[0] || "";
    const linhas = [];
    for (const e of envs.filter((x) => x.criado_em >= desde)) for (const u of e.alunos.filter((x) => aula.alunos.includes(x))) for (const h of e.homeworks) {
      const s = situacao(e, u, h.id, ent, hoje);
      if (s.st === "dispensado") continue;
      linhas.push(`<li><span>${aula.alunos.length > 1 ? `<b>${esc(nomeDe(u))}</b> · ` : ""}${esc(h.titulo)} <small>enviado em ${new Date(e.criado_em).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}</small></span>
        <span class="tag ${s.st === "feito" ? "done" : s.st === "atrasado" ? "bad" : "warn"}">${s.st === "feito" ? `Feito ✓${s.nota != null ? ` · nota ${String(s.nota).replace(".", ",")}` : ""}` : "Não fez"}</span></li>`);
    }
    if (linhas.length) { $("ea-enviados").innerHTML = `<span class="lbl">Homework enviado fora da aula</span><ul class="envio-hws">${linhas.join("")}</ul>`; $("ea-enviados").hidden = false; }
  }).catch(() => {});
  $("ea-obs").value = conteudo?.observacoes || "";
  busca.set(conteudo?.homeworks || []);

  if (folhas.length) {
    const total = Object.fromEntries(mats.map((m) => [m.id, m.paginas]));
    const usadas = await Promise.all(folhas.map((f) => ultimaPaginaUsada(f.id).catch(() => 0)));
    temBoards = true;
    $("ea-boards").innerHTML = folhas.map((f, i) => {
      const n = total[f.material] || 0;
      const sug = Math.min(sugestoes[f.id] || f.liberado_ate || usadas[i] || n, n); // (sugestão: com páginas acrescentadas o número pode passar do total)
      return `<div class="ea-board">
        <a class="hw-pill" href="folha.html?id=${encodeURIComponent(f.id)}">${icon("edit")}${esc(f.titulo)} · ${esc(firstName(f.aluno_nome))}</a>
        <label class="ea-ate">O aluno vê
          <select class="input" data-folha="${esc(f.id)}">
            ${(f.preparada || f.reabrir) && !sugestoes[f.id] ? `<option value="" selected>não usei nesta aula</option>` : ""}${Array.from({ length: n }, (_, k) => k + 1).map((k) => `<option value="${k}" ${k === sug && !((f.preparada || f.reabrir) && !sugestoes[f.id]) ? "selected" : ""}>até a página ${k}${k === n ? " (todas)" : ""}</option>`).join("")}
          </select>
        </label>
      </div>`;
    }).join("");
  }
  modo();
  $("ea-save").disabled = false;
  let semTemaOk = false;
  $("ea-tema").oninput = () => { if (semTemaOk) { semTemaOk = false; $("ea-save").textContent = rotulo; $("ea-alert").className = "alert"; } };

  return new Promise((resolve) => {
    const form = $("ea-form");
    const enviar = async (e) => {
      e.preventDefault();
      const status = d.querySelector('input[name="ea-pres"]:checked').value;
      const tema = $("ea-tema").value.trim();
      const alerta = (html) => { $("ea-alert").className = "alert err show"; $("ea-alert").innerHTML = html; };
      $("ea-save").disabled = true;
      try {
        // ainda não descontada: precisa de pacote com aula disponível (mensal não precisa)
        if (!CONSOME.includes(aula.status)) {
          const falta = await alunosSemPacoteParaAula({ ...aula, status: "agendada" });
          if (falta.length) {
            alerta(`<b>${esc(falta.map((u) => firstName(nome(u))).join(", "))} ${falta.length > 1 ? "não têm" : "não tem"} pacote com aula disponível.</b> Crie o pacote em Financeiro antes de encerrar.<br>`
              + falta.map((u) => `<a class="text-link" href="prof-financeiro.html?novo=${encodeURIComponent(u)}">Criar pacote de ${esc(firstName(nome(u)))}</a>`).join(" · "));
            return;
          }
        }
        if (status === "falta") {
          // falta: não mexe no registro da aula nem nos Boards (ficam para a próxima)
          await definirStatus(aula.id, status, null, $("ea-obs-falta").value.trim());
          d.close();
          toast("Falta registrada (conta como aula dada).");
          await aoSalvar?.({ status, boards: {} });
          resolve(true);
          return;
        }
        // sem tema: avisa uma vez (o aluno veria "Tema em breve") e deixa salvar assim mesmo
        if (!tema && !conteudo && !semTemaOk) {
          semTemaOk = true;
          $("ea-alert").className = "alert warn show";
          $("ea-alert").innerHTML = "<b>Falta o tema da aula.</b> Sem ele, o aluno vê “Tema em breve” e a aula fica nas Pendências.";
          $("ea-save").textContent = "Salvar sem tema";
          $("ea-tema").focus();
          return;
        }
        let conteudoId = conteudo?.id || null;
        if (tema || conteudo) {
          if (!tema) return alerta("Escreva o tema da aula (ou apague o registro em Minhas Aulas).");
          // aula dada: o planejamento (se havia) passa a valer para o aluno, que é avisado dos homeworks
          conteudoId = await salvarAula({ id: conteudo?.id || null, tema, data: aula.data, alunos: aula.alunos, observacoes: $("ea-obs").value, homeworks: busca.get(), planejada: false });
        }
        await definirStatus(aula.id, status, conteudoId);
        await docs.esperar();
        if (docs.mudou()) aula.documentos = await definirDocumentos(aula.id, docs.get());
        const boards = {};
        for (const sel of d.querySelectorAll("[data-folha]")) {
          if (!sel.value) continue; // Board separado e não usado: continua como estava
          const n = Number(sel.value), max = Number(sel.options[sel.options.length - 1].value);
          boards[sel.dataset.folha] = n >= max ? null : n;
          await concluirFolha(sel.dataset.folha, true, boards[sel.dataset.folha]);
        }
        d.close();
        toast(agendada ? "Aula encerrada. Tudo salvo." : "Registro da aula salvo.");
        await aoSalvar?.({ status, boards });
        resolve(true);
      } catch (err) { alerta(esc(friendlyError(err))); }
      finally { $("ea-save").disabled = false; }
    };
    form.onsubmit = enviar;
    d.addEventListener("close", () => resolve(false), { once: true });
  });
}
