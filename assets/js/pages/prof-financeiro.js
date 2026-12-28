import { requireRole, logout, toast, friendlyError, registerSW, setTitle, renderAvatar } from "../lib/core.js";
import { listarAlunosBasico } from "../lib/alunos-api.js";
import { resumoGeral, salvarPacote, marcarPago, excluirPacote, PACOTES_SUGERIDOS, brl } from "../lib/financeiro-api.js";
import { cartaoAtual, historico } from "../lib/financeiro-ui.js";
import { hojeTexto } from "../lib/agenda-api.js";
import { esc, icon } from "../lib/questoes.js";
import { lerPix, salvarPix, tipoChave } from "../lib/pix.js";
import { marcarMesPago, salvarPlano, nomeMesCurto } from "../lib/mensal-api.js";
import { camposPlanoHtml, ligarPlano, preencherPlano, lerPlano } from "../lib/plano-ui.js";

setTitle("Financeiro");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("professora");

let alunos = [];
let porAluno = {};
let pacotes = [];
let mensalidades = [];
let filtro = "";
let busca = "";
const semAcento = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
let voltarPendencias = false; // aberto pelo "Aluno novo" das Pendências
let editando = null;
const abertos = new Set();

const vazio = { pacotes: [], atual: null, semPacote: [], naoPagos: [], aReceber: 0, pendente: false, situacao: "sem" };
const resumoDe = (uid) => porAluno[uid] || vazio;
const precisaRenovar = (r) => !r.mensal && (r.situacao === "acabou" || r.situacao === "devendo" || (r.atual && r.atual.restantes <= 1 && r.atual.restantes < r.atual.aulas));
const peso = (r) => (r.emAnalise?.length ? -1 : r.pendente ? 0 : precisaRenovar(r) ? 1 : r.situacao === "sem" ? 3 : 2);

async function carregar() {
  try {
    const r = await resumoGeral();
    porAluno = r.porAluno;
    pacotes = r.pacotes;
    mensalidades = r.mensalidades || [];
  } catch (err) { toast(friendlyError(err)); }
  render();
}

function render() {
  const mes = hojeTexto().slice(0, 7);
  const lista = alunos.map((a) => ({ a, r: resumoDe(a.id) }));
  const aReceber = lista.reduce((s, x) => s + x.r.aReceber, 0);
  const recebidoMes = pacotes.filter((x) => x.pago && (x.pago_em || "").slice(0, 7) === mes).reduce((s, x) => s + x.valor, 0)
    + mensalidades.filter((x) => x.pago && (x.pago_em || "").slice(0, 7) === mes).reduce((s, x) => s + x.valor, 0);
  const ativos = lista.filter((x) => !x.r.pendente && (x.r.mensal || x.r.situacao === "ativo")).length;
  const renovar = lista.filter((x) => precisaRenovar(x.r)).length;
  const nomeMes = new Date().toLocaleDateString("pt-BR", { month: "long" });
  $("stats").innerHTML = [
    ["A receber", brl(aReceber), aReceber ? "bad" : ""],
    [`Recebido em ${nomeMes}`, brl(recebidoMes), ""],
    ["Alunos em dia", ativos, ""],
    ["Para renovar", renovar, renovar ? "warn" : ""],
  ].map(([l, v, c]) => `<div class="stat ${c}"><span class="eyebrow">${l}</span><b>${v}</b></div>`).join("");

  const conferir = lista.filter((x) => x.r.emAnalise?.length).length;
  $("notice").hidden = !conferir;
  $("notice").innerHTML = conferir ? `${icon("check")}<span><b>${conferir} aluno(s) informaram pagamento por Pix.</b> Confira no app do banco e toque em “Marcar como pago”.</span>` : "";

  const visiveis = lista
    .filter(({ r }) => !filtro || (filtro === "pendente" ? r.pendente : precisaRenovar(r)))
    .filter(({ a }) => !busca || semAcento(a.nome).includes(busca))
    .sort((x, y) => peso(x.r) - peso(y.r) || x.a.nome.localeCompare(y.a.nome, "pt-BR"));

  $("list").innerHTML = visiveis.length ? visiveis.map(({ a, r }) => {
    const pendente = r.naoPagos[0];
    // pacote para editar direto do cartão: o atual, o pendente ou o último
    const alvo = !r.mensal ? (r.atual || pendente || r.pacotes?.[r.pacotes.length - 1] || null) : null;
    const ultimoPago = r.mensal ? r.linhas.find((l) => l.pago) : null;
    return `<article class="fin-card ${r.pendente ? "is-pending" : ""}" data-aluno="${esc(a.id)}">
      <header class="fin-head">
        <a class="fin-who" href="prof-aluno.html?id=${encodeURIComponent(a.id)}">
          <span class="avatar sm" data-av="${esc(a.id)}"></span>
          <span><strong>${esc(a.nome)}</strong><small>${a.nivel ? esc(a.nivel) : "Sem nível"} · ${r.mensal ? "Mensal" : "Por pacote"}</small></span>
        </a>
      </header>
      ${cartaoAtual(r)}
      <div class="hw-actions">
        ${r.mensal
          ? `${r.aberta ? `<button class="act" type="button" data-mes="${r.aberta.mes}" data-valor="${r.aberta.valor}" data-v="1">${icon("check")}Marcar ${nomeMesCurto(r.aberta.mes)} como pago · ${brl(r.aberta.valor)}</button>` : ""}
            ${ultimoPago ? `<button class="act" type="button" data-mes="${ultimoPago.mes}" data-valor="${ultimoPago.valor}" data-v="0" title="Desfaz o pagamento lançado por engano">Desfazer pago de ${nomeMesCurto(ultimoPago.mes)}</button>` : ""}`
          : `${pendente ? `<button class="act" type="button" data-pago="${pendente.id}" data-v="1">${icon("check")}Marcar como pago · ${brl(pendente.valor)}</button>` : ""}
        ${alvo?.pago && alvo !== pendente ? `<button class="act" type="button" data-pago="${alvo.id}" data-v="0" title="Volta para pagamento pendente">Marcar como não pago</button>` : ""}
        ${alvo ? `<button class="act" type="button" data-edit="${alvo.id}">${icon("edit")}Editar pacote</button>` : ""}
        <button class="act primary" type="button" data-novo="${esc(a.id)}">${icon("plus")}Novo pacote</button>`}
        <button class="act" type="button" data-plano="${esc(a.id)}">Plano</button>
        ${r.mensal ? (r.linhas.length ? `<button class="act" type="button" data-hist="${esc(a.id)}" aria-expanded="${abertos.has(a.id)}">Histórico</button>` : "")
          : r.pacotes.length || r.semPacote.length ? `<button class="act" type="button" data-hist="${esc(a.id)}" aria-expanded="${abertos.has(a.id)}">Histórico</button>` : ""}
      </div>
      <div class="fin-hist" ${abertos.has(a.id) ? "" : "hidden"}>${historico(r, { acoes: true })}</div>
    </article>`;
  }).join("")
    : `<div class="empty"><strong>${alunos.length ? (busca ? "Nenhum aluno com esse nome" : "Nenhum aluno nesse filtro") : "Ainda não há alunos"}</strong>${alunos.length ? (busca ? "Confira o nome ou apague a busca." : "Escolha “Todos” para ver a lista completa.") : "Os alunos aparecem aqui depois do primeiro acesso."}</div>`;
  $("list").querySelectorAll("[data-av]").forEach((el) => { const s = alunos.find((a) => a.id === el.dataset.av); if (s) renderAvatar(el, s); });
}

// ---------- Novo / editar pacote ----------
const dlg = $("dlg");
function ultimoValor(uid) {
  const ps = pacotes.filter((x) => x.aluno === uid);
  return ps.length ? ps[ps.length - 1].valor : "";
}
function marcarSugestao() {
  $("d-sug").querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.n === $("d-aulas").value)));
}
function abrir({ uid = "", pacote = null } = {}) {
  editando = pacote?.id || null;
  $("d-title").textContent = pacote ? "Editar pacote" : "Novo pacote";
  $("d-save").textContent = pacote ? "Salvar" : "Criar pacote";
  $("d-aluno").innerHTML = `<option value="">Escolha o aluno</option>` + alunos.map((a) => `<option value="${esc(a.id)}">${esc(a.nome)}</option>`).join("");
  $("d-aluno").value = pacote?.aluno || uid;
  $("d-aluno").disabled = !!pacote;
  const ultimoAulas = pacotes.filter((x) => x.aluno === (pacote?.aluno || uid)).slice(-1)[0]?.aulas;
  $("d-aulas").value = String(pacote?.aulas || ultimoAulas || 4);
  $("d-valor").value = pacote ? pacote.valor : ultimoValor(uid);
  $("d-inicio").value = pacote?.inicio || hojeTexto();
  $("d-pago").checked = pacote ? pacote.pago : false;
  $("d-obs").value = pacote?.obs || "";
  $("d-alert").className = "alert";
  marcarSugestao();
  dlg.showModal();
}
$("d-sug").innerHTML = PACOTES_SUGERIDOS.map((n) => `<button class="chip" type="button" data-n="${n}">${n} aulas</button>`).join("");
$("d-sug").addEventListener("click", (e) => {
  const c = e.target.closest(".chip");
  if (!c) return;
  $("d-aulas").value = c.dataset.n;
  marcarSugestao();
});
$("d-aulas").addEventListener("input", marcarSugestao);
$("d-aluno").addEventListener("change", () => {
  if (!editando && !$("d-valor").value) $("d-valor").value = ultimoValor($("d-aluno").value);
});

$("f-pac").addEventListener("submit", async (e) => {
  e.preventDefault();
  const say = (m) => { $("d-alert").className = "alert err show"; $("d-alert").textContent = m; };
  const dados = {
    id: editando,
    aluno: $("d-aluno").value,
    aulas: Number($("d-aulas").value),
    valor: Number(String($("d-valor").value).replace(",", ".")),
    inicio: $("d-inicio").value,
    pago: $("d-pago").checked,
    obs: $("d-obs").value,
  };
  if (!dados.aluno) return say("Escolha o aluno.");
  if (!Number.isInteger(dados.aulas) || dados.aulas < 1) return say("Informe o número de aulas.");
  if (!(dados.valor >= 0) || $("d-valor").value === "") return say("Informe o valor do pacote.");
  if (!dados.inicio) return say("Informe a data de início.");
  $("d-save").disabled = true;
  try {
    await salvarPacote(dados);
    dlg.close();
    if (voltarPendencias && !editando) return history.back(); // veio do "Aluno novo": segue para o próximo passo
    toast(editando ? "Pacote atualizado." : dados.pago ? "Pacote criado." : "Pacote criado com pagamento pendente. O aluno verá o aviso.");
    await carregar();
  } catch (err) { say(friendlyError(err)); }
  $("d-save").disabled = false;
});

// ---------- Plano de cobrança (pacote x mensal) ----------
dlg.addEventListener("close", () => { voltarPendencias = false; }); // fechou sem salvar: fica no Financeiro
const dlgPlano = $("dlg-plano");
let planoUid = null;
$("pl-box").innerHTML = camposPlanoHtml("fp");
ligarPlano("fp");
function abrirPlano(uid) {
  planoUid = uid;
  const r = resumoDe(uid);
  $("pl-nome").textContent = alunos.find((a) => a.id === uid)?.nome || "";
  $("pl-alert").className = "alert";
  preencherPlano("fp", r.mensal ? r.plano : { cobranca: "pacote" });
  dlgPlano.showModal();
}
$("f-plano").addEventListener("submit", async (e) => {
  e.preventDefault();
  const say = (m) => { $("pl-alert").className = "alert err show"; $("pl-alert").textContent = m; };
  const r = lerPlano("fp");
  if (r.erro) return say(r.erro);
  const conv = resumoDe(planoUid).conviteId;
  if (!conv) return say("Não encontrei o pré-cadastro deste aluno.");
  $("pl-save").disabled = true;
  try {
    await salvarPlano(conv, r.plano);
    dlgPlano.close();
    toast(r.plano.cobranca === "mensal" ? "Aluno agora é mensal." : "Aluno agora paga por pacote.");
    await carregar();
  } catch (err) { say(friendlyError(err)); }
  $("pl-save").disabled = false;
});

// ---------- Chave Pix ----------
const dlgPix = $("dlg-pix");
async function verPix() {
  let pix = null;
  try { pix = await lerPix(); } catch {}
  $("pix-alert").className = pix?.chave ? "alert" : "alert err show";
  $("pix-alert").innerHTML = pix?.chave ? "" : `Cadastre sua <b>chave Pix</b> para os alunos poderem pagar pelo site. <button class="text-link" type="button" id="pix-now">Cadastrar agora</button>`;
  return pix;
}
async function abrirPix() {
  const pix = await lerPix().catch(() => null);
  $("x-chave").value = pix?.chave || "";
  $("x-nome").value = pix?.nome || "";
  $("x-cidade").value = pix?.cidade || "";
  $("x-alert").className = "alert";
  mostrarTipo();
  dlgPix.showModal();
}
function mostrarTipo() {
  const v = $("x-chave").value.trim();
  $("x-tipo").textContent = v ? `Tipo: ${tipoChave(v)}` : "";
}
$("x-chave").addEventListener("input", mostrarTipo);
$("f-pix").addEventListener("submit", async (e) => {
  e.preventDefault();
  const say = (m) => { $("x-alert").className = "alert err show"; $("x-alert").textContent = m; };
  const dados = { chave: $("x-chave").value, nome: $("x-nome").value, cidade: $("x-cidade").value };
  if (tipoChave(dados.chave) === "inválida") return say("Essa chave não parece válida. Use CPF, celular com DDD, e-mail ou chave aleatória.");
  if (!dados.nome.trim()) return say("Informe o nome do recebedor.");
  if (!dados.cidade.trim()) return say("Informe a cidade.");
  $("x-save").disabled = true;
  try {
    await salvarPix(dados);
    dlgPix.close();
    toast("Chave Pix salva. Os alunos já podem pagar pelo site.");
    await verPix();
  } catch (err) { say(friendlyError(err)); }
  $("x-save").disabled = false;
});

// ---------- Início ----------
if (p) {
  $("logout").addEventListener("click", logout);
  try { alunos = await listarAlunosBasico(); } catch (err) { toast(friendlyError(err)); }
  await carregar();

  $("btn-new").addEventListener("click", () => abrir());
  // Atalho vindo de Conteúdos/Agenda: já abre "Novo pacote" para o aluno
  const novoPara = new URLSearchParams(location.search).get("novo");
  if (novoPara && alunos.some((a) => a.id === novoPara)) {
    voltarPendencias = new URLSearchParams(location.search).get("volta") === "1" && history.length > 1;
    history.replaceState(null, "", location.pathname);
    abrir({ uid: novoPara });
  }
  $("busca").addEventListener("input", (e) => { busca = semAcento(e.target.value.trim()); render(); });
  $("btn-pix").addEventListener("click", abrirPix);
  $("pix-alert").addEventListener("click", (e) => { if (e.target.closest("#pix-now")) abrirPix(); });
  verPix();
  $("filtros").addEventListener("click", (e) => {
    const c = e.target.closest(".chip");
    if (!c) return;
    filtro = c.dataset.f;
    $("filtros").querySelectorAll(".chip").forEach((x) => x.setAttribute("aria-pressed", String(x === c)));
    render();
  });
  $("list").addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.novo !== undefined) return abrir({ uid: b.dataset.novo });
    if (b.dataset.hist) {
      abertos.has(b.dataset.hist) ? abertos.delete(b.dataset.hist) : abertos.add(b.dataset.hist);
      return render();
    }
    if (b.dataset.edit) return abrir({ pacote: pacotes.find((x) => x.id === b.dataset.edit) });
    if (b.dataset.plano) return abrirPlano(b.dataset.plano);
    try {
      if (b.dataset.mes) {
        const uid = b.closest("[data-aluno]").dataset.aluno;
        const pago = b.dataset.v === "1";
        if (!pago && !confirm(`Desfazer o pagamento de ${nomeMesCurto(b.dataset.mes)}? O mês volta a ficar em aberto.`)) return;
        await marcarMesPago(uid, b.dataset.mes, Number(b.dataset.valor), pago);
        toast(pago ? "Mensalidade registrada como paga." : "Mensalidade marcada como não paga.");
      } else if (b.dataset.pago) {
        const pago = b.dataset.v === "1";
        if (!pago && !confirm("Marcar este pacote como NÃO pago? O aluno volta a ver o aviso de pagamento pendente.")) return;
        await marcarPago(b.dataset.pago, pago);
        toast(pago ? "Pagamento registrado." : "Pacote marcado como não pago.");
      } else if (b.dataset.del) {
        if (!confirm("Excluir este pacote? As aulas dadas dele passam para o próximo pacote (ou ficam como “sem pacote”).")) return;
        await excluirPacote(b.dataset.del);
        toast("Pacote excluído.");
      } else return;
      await carregar();
    } catch (err) { toast(friendlyError(err)); }
  });
  document.querySelectorAll("dialog").forEach((d) => {
    d.querySelectorAll("[data-close]").forEach((x) => x.addEventListener("click", () => d.close()));
    d.addEventListener("click", (ev) => { if (ev.target === d) d.close(); });
  });
}
