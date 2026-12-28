import { requireRole, logout, toast, friendlyError, registerSW, setTitle } from "../lib/core.js";
import { listarConvites, criarConvite, apagarConvite, atualizarConvite } from "../lib/convites-api.js";
import { camposPlanoHtml, ligarPlano, preencherPlano, lerPlano } from "../lib/plano-ui.js";
import { brl } from "../lib/financeiro-api.js";
import { mensagemConvite, whatsConvite } from "../lib/aluno-novo.js";
import { ICONE_WHATS } from "../lib/whats-ui.js";

setTitle("Pré-cadastro");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("professora");

// ---------- Interface ----------
let all = [];
let filter = "todos";

const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtDate = (iso) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");

function say(msg, kind = "err") {
  const a = $("a-invite");
  a.className = `alert ${kind} show`;
  a.textContent = msg;
}

function render() {
  const q = $("q").value.trim().toLowerCase();
  const rows = all.filter((i) =>
    (filter === "todos" || (filter === "ativo" ? i.usado_em : !i.usado_em)) &&
    (!q || i.email.includes(q) || (i.nome || "").toLowerCase().includes(q))
  );
  const pend = all.filter((i) => !i.usado_em).length;

  $("list").innerHTML = rows.length
    ? rows.map((i) => {
        const active = !!i.usado_em;
        return `<div class="invite ${active ? "active" : "pending"}">
          <span class="dot" aria-hidden="true">${esc((i.nome || i.email)[0].toUpperCase())}</span>
          <div class="invite-main">
            <b>${esc(i.nome || i.email)}</b>
            <small>${i.nome ? esc(i.email) + " · " : ""}Nasc. ${fmtDate(i.data_nascimento)}${i.nivel ? " · " + esc(i.nivel) : ""}</small>
            <small class="plano-tag ${i.plano?.cobranca === "mensal" ? "mensal" : ""}">${i.plano?.cobranca === "mensal" ? `Mensal · ${brl(i.plano.valor)} · vence dia ${i.plano.dia} · ${i.plano.aulas} aulas/mês` : "Por pacote"}</small>
          </div>
          <span class="status ${active ? "active" : "pending"}">${active ? "Conta ativa" : "Aguardando"}</span>
          ${active ? "" : `<a class="btn-whats" target="_blank" rel="noopener" href="${esc(whatsConvite(i))}" aria-label="Enviar o convite de ${esc(i.email)} pelo WhatsApp">${ICONE_WHATS}Enviar</a>`}
          <button class="del" type="button" data-edit="${i.id}" aria-label="Editar ${esc(i.email)}" title="Editar"><svg><use href="assets/icons/sprite.svg#edit"/></svg></button>
          ${active ? "" : `<button class="del" type="button" data-del="${i.id}" aria-label="Apagar convite de ${esc(i.email)}"><svg><use href="assets/icons/sprite.svg#trash"/></svg></button>`}
        </div>`;
      }).join("")
    : `<div class="empty"><strong>${all.length ? "Nada encontrado" : "Nenhum convite ainda"}</strong>${all.length ? "Tente outro filtro ou busca." : "Cadastre o primeiro aluno ao lado."}</div>`;

  $("count").textContent = all.length ? `${all.length} convite(s) · ${pend} aguardando primeiro acesso` : "";
}

/** Convite criado: o que fazer agora (enviar) e o que vem depois. */
function mostrarPassos(c) {
  const box = $("convite-passos");
  box.hidden = false;
  box.innerHTML = `
    <ol>
      <li><b>Envie o convite</b><small>A mensagem já vai com o link e o passo a passo.</small>
        <span class="cp-acoes"><a class="btn-whats" target="_blank" rel="noopener" href="${esc(whatsConvite(c))}">${ICONE_WHATS}Enviar pelo WhatsApp</a>
        <button class="act" type="button" id="cp-copiar"><svg aria-hidden="true"><use href="assets/icons/sprite.svg#copy"/></svg>Copiar</button></span></li>
      <li><b>Quando ele entrar</b><small>Em <a href="prof-pendencias.html">Pendências</a> aparece o que falta: ${c.nivel ? "" : "nível, "}${c.plano?.cobranca === "mensal" ? "" : "pacote e "}primeira aula.</small></li>
    </ol>`;
  $("cp-copiar").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(mensagemConvite(c)); toast("Mensagem copiada."); }
    catch { toast("Não deu para copiar. Use “Enviar pelo WhatsApp”."); }
  });
  box.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

async function load() {
  try {
    all = await listarConvites();
  } catch (err) {
    all = [];
    toast(friendlyError(err));
  }
  render();
}

if (p) {
  $("logout").addEventListener("click", logout);
  $("i-birth").max = new Date().toISOString().slice(0, 10);

  document.querySelectorAll("[data-f]").forEach((b) =>
    b.addEventListener("click", () => {
      filter = b.dataset.f;
      document.querySelectorAll("[data-f]").forEach((x) => x.setAttribute("aria-pressed", x === b));
      render();
    })
  );
  $("q").addEventListener("input", render);

  // plano de cobrança: no novo convite e na edição
  $("i-plano-box").innerHTML = camposPlanoHtml("ip");
  ligarPlano("ip");
  $("e-plano-box").innerHTML = camposPlanoHtml("ep");
  ligarPlano("ep");
  let editId = null;
  const dlg = $("dlg-edit");
  dlg.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => dlg.close()));
  $("f-edit").addEventListener("submit", async (e) => {
    e.preventDefault();
    const inv = all.find((x) => x.id === editId);
    const r = lerPlano("ep");
    if (r.erro) { $("e-alert").className = "alert err show"; $("e-alert").textContent = r.erro; return; }
    $("e-save").disabled = true;
    try {
      await atualizarConvite(editId, { nivel: $("e-nivel").value || null, plano: r.plano, usado: !!inv?.usado_em });
      dlg.close(); toast("Pré-cadastro atualizado."); load();
    } catch (err) { $("e-alert").className = "alert err show"; $("e-alert").textContent = friendlyError(err); }
    $("e-save").disabled = false;
  });

  $("list").addEventListener("click", async (e) => {
    const ed = e.target.closest("[data-edit]");
    if (ed) {
      const inv = all.find((x) => x.id === ed.dataset.edit);
      editId = inv.id;
      $("e-email").textContent = inv.nome || inv.email;
      $("e-nivel").value = inv.nivel || "";
      $("e-nivel-box").hidden = !!inv.usado_em; // depois do 1º acesso, o nível muda em Meus Alunos
      $("e-alert").className = "alert";
      preencherPlano("ep", inv.plano);
      dlg.showModal();
      return;
    }
    const btn = e.target.closest("[data-del]");
    if (!btn) return;
    const id = btn.dataset.del;
    const inv = all.find((x) => x.id === id);
    if (!confirm(`Apagar o convite de ${inv?.email}?`)) return;
    try {
      await apagarConvite(id);
      toast("Convite apagado.");
      load();
    } catch (err) { toast(friendlyError(err)); }
  });

  $("f-invite").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("convite-passos").hidden = true;
    const email = $("i-email").value.trim().toLowerCase();
    const data_nascimento = $("i-birth").value;
    const nivel = $("i-level").value || null;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return say("Digite um e-mail válido.");
    if (!data_nascimento) return say("Informe a data de nascimento.");
    const rp = lerPlano("ip");
    if (rp.erro) return say(rp.erro);

    const btn = e.target.querySelector("button[type=submit]");
    btn.disabled = true;
    try {
      await criarConvite({ email, data_nascimento, nivel, plano: rp.plano });
      say(`Convite criado para ${email}. Agora:`, "ok");
      mostrarPassos({ email, nivel, plano: rp.plano });
      e.target.reset();
      preencherPlano("ip", { cobranca: "pacote" });
      load();
    } catch (err) {
      say(err?.code === "duplicado" ? "Este e-mail já tem um convite." : friendlyError(err));
    }
    btn.disabled = false;
  });

  load();
}
