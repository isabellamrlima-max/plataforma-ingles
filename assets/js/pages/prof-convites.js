import { requireRole, logout, toast, friendlyError, registerSW, setTitle } from "../lib/core.js";
import { listarConvites, criarConvite, apagarConvite } from "../lib/convites-api.js";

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
          </div>
          <span class="status ${active ? "active" : "pending"}">${active ? "Conta ativa" : "Aguardando"}</span>
          ${active ? "" : `<button class="del" type="button" data-del="${i.id}" aria-label="Apagar convite de ${esc(i.email)}"><svg><use href="assets/icons/sprite.svg#trash"/></svg></button>`}
        </div>`;
      }).join("")
    : `<div class="empty"><strong>${all.length ? "Nada encontrado" : "Nenhum convite ainda"}</strong>${all.length ? "Tente outro filtro ou busca." : "Cadastre o primeiro aluno ao lado."}</div>`;

  $("count").textContent = all.length ? `${all.length} convite(s) · ${pend} aguardando primeiro acesso` : "";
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

  $("list").addEventListener("click", async (e) => {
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
    const email = $("i-email").value.trim().toLowerCase();
    const data_nascimento = $("i-birth").value;
    const nivel = $("i-level").value || null;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return say("Digite um e-mail válido.");
    if (!data_nascimento) return say("Informe a data de nascimento.");

    const btn = e.target.querySelector("button[type=submit]");
    btn.disabled = true;
    try {
      await criarConvite({ email, data_nascimento, nivel });
      say(`Convite criado! Avise o aluno para entrar em “Primeiro acesso” com ${email}.`, "ok");
      e.target.reset();
      load();
    } catch (err) {
      say(err?.code === "duplicado" ? "Este e-mail já tem um convite." : friendlyError(err));
    }
    btn.disabled = false;
  });

  load();
}
