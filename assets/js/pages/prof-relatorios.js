import { requireRole, logout, toast, friendlyError, registerSW, setTitle } from "../lib/core.js";
import { cobrancas, resumoMes, ultimosMeses } from "../lib/relatorios-api.js";
import { acessosEntre, ultimosAcessos } from "../lib/acessos-api.js";
import { listarAlunosBasico } from "../lib/alunos-api.js";
import { brl } from "../lib/financeiro-api.js";
import { mesAtual, somarMes, nomeMes, nomeMesCurto } from "../lib/mensal-api.js";
import { esc } from "../lib/questoes.js";

setTitle("Relatórios");
registerSW();
const $ = (id) => document.getElementById(id);
const p = await requireRole("professora");

let mes = new URLSearchParams(location.search).get("mes") || mesAtual();
let aba = "fat";
let lista = [], alunos = [], nomes = {};
const nome = (uid) => nomes[uid] || "Aluno removido";
const br = (d) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "");
const hora = (iso) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
const APARELHO = { celular: "📱 Celular", tablet: "📱 Tablet", computador: "💻 Computador" };

function situacao(c) {
  if (c.sit === "pago") return `<span class="tag done">Pago ${br(c.pago_em)}</span>`;
  if (c.sit === "pago_atraso") return `<span class="tag warn">Pago com ${c.diasAtraso} dia${c.diasAtraso === 1 ? "" : "s"} de atraso</span>`;
  if (c.sit === "atraso") return `<span class="tag bad">Em atraso · ${c.diasAtraso} dia${c.diasAtraso === 1 ? "" : "s"}</span>`;
  return `<span class="tag">A vencer</span>`;
}
const linhaCobranca = (c, comMes = false) => `<div class="rel-linha">
    <span class="rl-nome"><b>${esc(nome(c.uid))}</b><small>${esc(c.desc)}${comMes ? ` · ${esc(nomeMes(c.comp))}` : ""} · vence ${br(c.venc)}</small></span>
    <span class="rl-valor">${brl(c.valor)}</span>
    <span class="rl-sit">${situacao(c)}</span>
  </div>`;

// ---------- Faturamento ----------
function pintarFat() {
  const r = resumoMes(lista, mes);
  $("fat-stats").innerHTML = [
    ["Faturado", brl(r.faturado), ""],
    ["Recebido", brl(r.recebido), ""],
    ["Em atraso", brl(r.atraso), r.atraso ? "bad" : ""],
    ["A vencer", brl(r.aVencer), ""],
  ].map(([l, v, c]) => `<div class="stat ${c}"><span class="eyebrow">${l}</span><b>${v}</b></div>`).join("");
  $("fat-nota").innerHTML = `Competência: o valor conta no mês a que pertence (pacote: no mês em que começa; mensalidade: no mês dela).`
    + (r.pagoAtraso ? ` <b>${brl(r.pagoAtraso)}</b> foram pagos com atraso.` : "")
    + ` Entrou no caixa em ${esc(nomeMes(mes))}, pela data do pagamento: <b>${brl(r.entrouNoMes)}</b>.`;
  // gráfico
  const meses = ultimosMeses(lista, mes > mesAtual() ? mes : mesAtual(), 12);
  const max = Math.max(1, ...meses.map((m) => m.faturado));
  const W = 720, H = 220, base = 190, larg = W / meses.length, barra = Math.min(34, larg * 0.56);
  const y = (v) => (v / max) * (base - 20);
  $("fat-grafico").innerHTML = `<svg class="rel-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Faturamento dos últimos 12 meses">
    ${meses.map((m, i) => {
      const x = i * larg + (larg - barra) / 2;
      const hr = y(m.recebido), ha = y(m.atraso), hv = y(m.aVencer);
      const sel = m.mes === mes;
      return `<g class="rel-col${sel ? " sel" : ""}" data-mes="${m.mes}" tabindex="0" role="button" aria-label="${esc(nomeMes(m.mes))}: faturado ${brl(m.faturado)}">
        <title>${esc(nomeMes(m.mes))}\nFaturado ${brl(m.faturado)}\nRecebido ${brl(m.recebido)}\nEm atraso ${brl(m.atraso)}\nA vencer ${brl(m.aVencer)}</title>
        <rect class="rel-fundo" x="${i * larg + 2}" y="0" width="${larg - 4}" height="${H}" rx="8"/>
        <rect class="b-rec" x="${x}" y="${base - hr}" width="${barra}" height="${hr}" rx="3"/>
        <rect class="b-atr" x="${x}" y="${base - hr - ha}" width="${barra}" height="${ha}" rx="3"/>
        <rect class="b-av" x="${x}" y="${base - hr - ha - hv}" width="${barra}" height="${hv}" rx="3"/>
        ${m.faturado ? `<text class="rel-v" x="${x + barra / 2}" y="${base - hr - ha - hv - 6}">${Math.round(m.faturado) >= 1000 ? (m.faturado / 1000).toFixed(1).replace(".", ",") + "k" : Math.round(m.faturado)}</text>` : ""}
        <text class="rel-m" x="${x + barra / 2}" y="${base + 20}">${esc(nomeMesCurto(m.mes))}</text>
      </g>`;
    }).join("")}
    <line x1="0" x2="${W}" y1="${base}" y2="${base}" class="rel-eixo"/>
  </svg>`;
  // por aluno (no mês)
  $("t-fat-alunos").textContent = `Por aluno · ${nomeMes(mes)}`;
  $("fat-alunos").innerHTML = r.itens.length ? r.itens.sort((a, b) => nome(a.uid).localeCompare(nome(b.uid), "pt-BR")).map((c) => linhaCobranca(c)).join("")
    : `<div class="empty"><strong>Nada faturado neste mês</strong>Pacotes que começam e mensalidades deste mês aparecem aqui.</div>`;
  // quem deve (qualquer mês)
  const dev = lista.filter((c) => c.sit === "atraso").sort((a, b) => b.diasAtraso - a.diasAtraso);
  $("t-devendo").hidden = !dev.length;
  $("fat-devendo").innerHTML = dev.map((c) => linhaCobranca(c, true)).join("");
}

// ---------- Acessos ----------
async function pintarAce() {
  $("ace-alunos").innerHTML = `<p class="hint">Carregando…</p>`;
  const [y, m] = mes.split("-").map(Number);
  let doMes = [], ultimos = {};
  try { [doMes, ultimos] = await Promise.all([acessosEntre(new Date(y, m - 1, 1), new Date(y, m, 1)), ultimosAcessos()]); }
  catch (err) { toast(friendlyError(err)); }
  const porAluno = {};
  for (const a of doMes) (porAluno[a.uid] ||= []).push(a);
  const entraram = Object.keys(porAluno).length;
  $("ace-stats").innerHTML = [
    ["Acessos no mês", doMes.length],
    ["Alunos que entraram", `${entraram} de ${alunos.length}`],
  ].map(([l, v]) => `<div class="stat"><span class="eyebrow">${l}</span><b>${v}</b></div>`).join("");
  const agora = Date.now();
  const linhas = alunos.map((a) => ({ a, l: porAluno[a.id] || [], ult: ultimos[a.id] || null }))
    .sort((x, z) => z.l.length - x.l.length || String(z.ult?.em || "").localeCompare(String(x.ult?.em || "")));
  $("ace-alunos").innerHTML = linhas.length ? linhas.map(({ a, l, ult }) => {
    const dias = ult ? Math.floor((agora - new Date(ult.em).getTime()) / 864e5) : null;
    return `<details class="rel-ace">
      <summary class="rel-linha">
        <span class="rl-nome"><b>${esc(a.nome)}</b><small>${ult ? `Último acesso ${hora(ult.em)} · ${APARELHO[ult.aparelho] || ""}${ult.app ? " · app" : ""}` : "Nunca abriu o app (desde que o registro começou)"}</small></span>
        <span class="rl-valor">${l.length} acesso${l.length === 1 ? "" : "s"}</span>
        <span class="rl-sit">${dias == null ? `<span class="tag">Sem registro</span>` : dias >= 7 ? `<span class="tag warn">${dias} dias sem entrar</span>` : `<span class="tag done">Ativo</span>`}</span>
      </summary>
      ${l.length ? `<ul class="rel-lista">${l.map((x) => `<li>${hora(x.em)} <span>${APARELHO[x.aparelho] || ""}${x.app ? " · app instalado" : " · navegador"}</span></li>`).join("")}</ul>` : `<p class="hint rel-vazio">Nenhum acesso em ${esc(nomeMes(mes))}.</p>`}
    </details>`;
  }).join("") : `<div class="empty"><strong>Nenhum aluno ainda</strong></div>`;
}

function pintar() {
  $("mes-nome").textContent = nomeMes(mes).replace(/^./, (c) => c.toUpperCase());
  $("mes-prox").disabled = mes >= somarMes(mesAtual(), 1);
  $("aba-fat").hidden = aba !== "fat"; $("aba-ace").hidden = aba !== "ace";
  document.querySelectorAll("[data-aba]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.aba === aba)));
  if (aba === "fat") pintarFat(); else pintarAce();
  history.replaceState(null, "", `?mes=${mes}${aba === "ace" ? "&aba=ace" : ""}`);
}

if (p) {
  $("logout").addEventListener("click", logout);
  if (new URLSearchParams(location.search).get("aba") === "ace") aba = "ace";
  try {
    [lista, alunos] = await Promise.all([cobrancas(), listarAlunosBasico()]);
    nomes = Object.fromEntries(alunos.map((a) => [a.id, a.nome]));
  } catch (err) { toast(friendlyError(err)); }
  $("mes-ant").addEventListener("click", () => { mes = somarMes(mes, -1); pintar(); });
  $("mes-prox").addEventListener("click", () => { mes = somarMes(mes, 1); pintar(); });
  document.querySelectorAll("[data-aba]").forEach((b) => b.addEventListener("click", () => { aba = b.dataset.aba; pintar(); }));
  const escolher = (e) => { const g = e.target.closest?.("[data-mes]"); if (g) { mes = g.dataset.mes; pintar(); } };
  $("fat-grafico").addEventListener("click", escolher);
  $("fat-grafico").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); escolher(e); } });
  pintar();
}
