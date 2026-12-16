// ============================================================
// GOOGLE AGENDA — as aulas da Agenda do app vão para uma agenda "ISpeak"
// na conta Google da professora (e daí para o Calendário do iPhone).
//
// - Login Google pelo próprio navegador (Google Identity Services), sem servidor.
// - Permissão mínima: só as agendas que o app criar (calendar.app.created).
// - config/gcal: { calendar_id } — a mesma agenda em todos os aparelhos dela.
// - Sincroniza uma janela (7 dias atrás → 60 dias à frente): cria, atualiza e apaga
//   só o que mudou. Cada evento guarda o id da aula (extendedProperties.private.ispeak).
// - Só vai do app para o Google (o que ela criar direto no Google não volta).
// ============================================================
import { DEMO } from "./core.js";
import { fb } from "./firebase.js";
import { GOOGLE_CLIENT_ID } from "../config.js";

const ESCOPO = "https://www.googleapis.com/auth/calendar.app.created";
const API = "https://www.googleapis.com/calendar/v3";
const FUSO = "America/Sao_Paulo";
const KTOKEN = "ispeak-gcal-token";
const KLIGADO = "ispeak-gcal-ligado";
const KPEND = "ispeak-gcal-pendente"; // a Agenda mudou e ainda não foi para o Google

export const configurado = () => !!GOOGLE_CLIENT_ID && !DEMO;

// ---------- envio automático pelo servidor (não precisa do app aberto nem de confirmar) ----------
const KAUTO = "ispeak-gcal-auto";
export const automatico = () => { try { return localStorage.getItem(KAUTO) === "1"; } catch { return false; } };
/** Pergunta ao servidor se o automático está ligado (guarda a resposta neste aparelho). */
export async function statusAutomatico() {
  if (!configurado()) return { ativo: false };
  try {
    const { chamarFuncao } = await import("./firebase.js");
    const r = await chamarFuncao("gcalStatus");
    try { localStorage.setItem(KAUTO, r?.ativo ? "1" : "0"); } catch {}
    if (r?.ativo) { try { localStorage.removeItem(KPEND); } catch {} document.dispatchEvent(new Event("gcal-pendente")); }
    return r || { ativo: false };
  } catch { return { ativo: automatico() }; }
}
/** Liga o automático: a Isabella autoriza uma vez (toque) e o servidor passa a enviar sozinho. */
export async function ligarAutomatico() {
  if (!configurado()) throw new Error("O Google Agenda ainda não foi configurado no app.");
  await carregarGis();
  const code = await new Promise((ok, erro) => {
    const cli = google.accounts.oauth2.initCodeClient({
      client_id: GOOGLE_CLIENT_ID, scope: ESCOPO, ux_mode: "popup", select_account: true,
      callback: (r) => (r.error ? erro(new Error("O Google não autorizou: " + r.error)) : r.code ? ok(r.code) : erro(new Error("O Google não devolveu a autorização."))),
      error_callback: (e) => erro(new Error(e?.type === "popup_closed" ? "A janela do Google foi fechada." : "O Google não abriu a janela. Libere pop-ups para este site.")),
    });
    cli.requestCode();
  });
  const { chamarFuncao } = await import("./firebase.js");
  const r = await chamarFuncao("gcalConectar", { code });
  try { localStorage.setItem(KAUTO, "1"); localStorage.setItem(KLIGADO, "1"); localStorage.removeItem(KPEND); } catch {}
  document.dispatchEvent(new Event("gcal-pendente"));
  return r;
}
export const ligado = () => { try { return localStorage.getItem(KLIGADO) === "1"; } catch { return false; } };

// ---------- token (vale ~1 hora; fica só nesta aba/aparelho) ----------
function tokenGuardado() {
  try { const t = JSON.parse(localStorage.getItem(KTOKEN)); return t && t.exp > Date.now() + 60000 ? t.v : null; } catch { return null; }
}
function guardarToken(v, segs) { try { localStorage.setItem(KTOKEN, JSON.stringify({ v, exp: Date.now() + (segs || 3500) * 1000 })); } catch {} }
export const temToken = () => !!tokenGuardado();

let gis = null;
function carregarGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  gis ||= new Promise((ok, erro) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client"; s.async = true;
    s.onload = ok; s.onerror = () => erro(new Error("Não foi possível falar com o Google. Confira a internet."));
    document.head.append(s);
  });
  return gis;
}
/** Precisa ser chamado num toque da professora (abre a janelinha do Google). */
export async function conectar() {
  if (!configurado()) throw new Error("O Google Agenda ainda não foi configurado no app.");
  await carregarGis();
  const token = await new Promise((ok, erro) => {
    const cli = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID, scope: ESCOPO,
      callback: (r) => (r.error ? erro(new Error("O Google não autorizou: " + r.error)) : ok(r)),
      error_callback: (e) => erro(new Error(e?.type === "popup_closed" ? "A janela do Google foi fechada." : "O Google não abriu a janela. Libere pop-ups para este site.")),
    });
    cli.requestAccessToken({ prompt: ligado() ? "" : "consent" });
  });
  if (!google.accounts.oauth2.hasGrantedAllScopes(token, ESCOPO)) throw new Error("É preciso marcar a permissão da agenda na janela do Google.");
  guardarToken(token.access_token, token.expires_in);
  try { localStorage.setItem(KLIGADO, "1"); } catch {}
  await agendaId(); // cria a agenda "ISpeak" se ainda não existir
}
export function desconectar() {
  const t = tokenGuardado();
  try { localStorage.removeItem(KTOKEN); localStorage.removeItem(KLIGADO); } catch {}
  if (t && window.google?.accounts?.oauth2) google.accounts.oauth2.revoke(t, () => {});
}

async function api(metodo, caminho, corpo) {
  const t = tokenGuardado();
  if (!t) { const e = new Error("A conexão com o Google expirou. Toque em “Google Agenda” para atualizar."); e.code = "gcal-token"; throw e; }
  const r = await fetch(API + caminho, {
    method: metodo,
    headers: { Authorization: `Bearer ${t}`, ...(corpo ? { "Content-Type": "application/json" } : {}) },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  if (r.status === 401) { try { localStorage.removeItem(KTOKEN); } catch {} const e = new Error("A conexão com o Google expirou."); e.code = "gcal-token"; throw e; }
  if (r.status === 204 || r.status === 410) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j?.error?.message || `Google Agenda: erro ${r.status}`); e.status = r.status; throw e; }
  return j;
}

// ---------- a agenda "ISpeak" ----------
let calId = null;
async function agendaId() {
  if (calId) return calId;
  const { fs, F } = await fb();
  const ref = F.doc(fs, "config", "gcal");
  const d = await F.getDoc(ref);
  const salvo = d.exists() ? d.data().calendar_id : null;
  if (salvo) {
    try { await api("GET", `/calendars/${encodeURIComponent(salvo)}`); calId = salvo; return calId; }
    catch (e) { if (e.code === "gcal-token") throw e; /* apagada ou de outra conta: cria outra */ }
  }
  const cal = await api("POST", "/calendars", { summary: "ISpeak", description: "Aulas da Agenda do app ISpeak", timeZone: FUSO });
  calId = cal.id;
  await F.setDoc(ref, { calendar_id: calId, atualizado_em: F.serverTimestamp() });
  return calId;
}

// ---------- como cada aula vira evento ----------
const somarMin = (data, hora, min) => {
  const [y, m, d] = data.split("-").map(Number), [h, mi] = hora.split(":").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d, h, mi + Number(min || 60)));
  return `${t.toISOString().slice(0, 10)}T${t.toISOString().slice(11, 16)}:00`;
};
const ehLink = (s) => /^https?:\/\//i.test(String(s || "").trim());

export function eventoDaAula(a, nomeDe, linkDe) {
  const nomes = a.alunos.map(nomeDe).filter(Boolean);
  const prefixo = a.status === "falta" ? "Faltou · " : a.status === "realizada" ? "✓ " : "";
  const link = ehLink(a.local) ? a.local.trim() : a.alunos.length === 1 ? linkDe(a.alunos[0]) : linkDe(null);
  const desc = [
    a.tema ? `Tema: ${a.tema}` : "",
    link ? `Link da aula: ${link}` : "",
    a.obs ? `Obs.: ${a.obs}` : "",
    "— ISpeak",
  ].filter(Boolean).join("\n");
  return {
    summary: `${prefixo}${nomes.join(", ") || "Aula"}`,
    description: desc,
    location: link || (a.local || ""),
    start: { dateTime: `${a.data}T${a.hora}:00`, timeZone: FUSO },
    end: { dateTime: somarMin(a.data, a.hora, a.duracao), timeZone: FUSO },
    extendedProperties: { private: { ispeak: a.id } },
    reminders: { useDefault: true },
  };
}
const assinatura = (ev) => JSON.stringify([ev.summary, ev.description, ev.location, ev.start.dateTime, ev.end.dateTime]);
const doGoogle = (g) => JSON.stringify([g.summary || "", g.description || "", g.location || "",
  (g.start?.dateTime || "").slice(0, 19), (g.end?.dateTime || "").slice(0, 19)]);

/**
 * Deixa a agenda "ISpeak" igual às aulas da janela.
 * aulas: itens da Agenda (com id, data, hora, duracao, alunos, status, local, tema, obs).
 * Devolve { criadas, mudadas, apagadas }.
 */
export async function sincronizar(aulas, { de, ate, nomeDe, linkDe }) {
  const cal = await agendaId();
  const q = new URLSearchParams({ timeMin: `${de}T00:00:00-03:00`, timeMax: `${ate}T23:59:59-03:00`, singleEvents: "true", maxResults: "2500", showDeleted: "false" });
  const lista = (await api("GET", `/calendars/${encodeURIComponent(cal)}/events?${q}`))?.items || [];
  const noGoogle = new Map();
  const sobras = [];
  for (const g of lista) {
    const id = g.extendedProperties?.private?.ispeak;
    if (id && !noGoogle.has(id)) noGoogle.set(id, g); else sobras.push(g); // repetido ou sem dono: sai
  }
  const queremos = aulas.filter((a) => a.status !== "cancelada" && a.data >= de && a.data <= ate && a.hora);
  const r = { criadas: 0, mudadas: 0, apagadas: 0 };
  for (const a of queremos) {
    const ev = eventoDaAula(a, nomeDe, linkDe);
    const g = noGoogle.get(a.id);
    noGoogle.delete(a.id);
    // o Google devolve a hora com o fuso (-03:00): compara só data e hora
    const igual = g && doGoogle(g) === JSON.stringify([ev.summary, ev.description, ev.location, ev.start.dateTime, ev.end.dateTime]);
    if (!g) { await api("POST", `/calendars/${encodeURIComponent(cal)}/events`, ev); r.criadas++; }
    else if (!igual) { await api("PUT", `/calendars/${encodeURIComponent(cal)}/events/${encodeURIComponent(g.id)}`, ev); r.mudadas++; }
  }
  for (const g of [...noGoogle.values(), ...sobras]) {
    await api("DELETE", `/calendars/${encodeURIComponent(cal)}/events/${encodeURIComponent(g.id)}`); r.apagadas++;
  }
  void assinatura;
  return r;
}

// ---------- a janela inteira (usado pela Agenda e pela tela inicial) ----------
let rodando = null, deNovo = false;
const hojeTxt = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const somarDiasTxt = (s, n) => { const d = new Date(s + "T12:00"); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

/**
 * Sincroniza 7 dias atrás → 60 dias à frente, se estiver conectado e com a permissão válida.
 * Não abre janela nenhuma (isso só com um toque, em conectar()). Devolve o resumo ou null.
 */
export async function sincronizarJanela() {
  if (automatico()) return null; // o servidor já envia
  if (!configurado() || !ligado() || !temToken()) return null;
  if (rodando) { deNovo = true; return rodando; }
  rodando = (async () => {
    const [{ listarPeriodo }, { listarParaAgenda }, { lerSala }] = await Promise.all([
      import("./agenda-api.js"), import("./externos-api.js"), import("./rotina-api.js"),
    ]);
    const de = somarDiasTxt(hojeTxt(), -7), ate = somarDiasTxt(hojeTxt(), 60);
    const [aulas, alunos, geral] = await Promise.all([listarPeriodo(de, ate), listarParaAgenda(), lerSala().catch(() => "")]);
    const porId = Object.fromEntries(alunos.map((a) => [a.id, a]));
    return sincronizar(aulas, {
      de, ate,
      nomeDe: (u) => porId[u]?.nome || "",
      linkDe: (u) => (u && porId[u]?.sala) || geral,
    });
  })();
  try {
    const r = await rodando;
    if (r) { try { localStorage.removeItem(KPEND); } catch {} document.dispatchEvent(new Event("gcal-pendente")); }
    return r;
  }
  finally {
    rodando = null;
    if (deNovo) { deNovo = false; sincronizarJanela().catch(() => {}); }
  }
}

// ---------- aviso "ainda não foi para o Google" ----------
export const pendente = () => { try { return localStorage.getItem(KPEND) === "1"; } catch { return false; } };
let timerMudou = null;
/** Chamado a cada mudança na Agenda: envia na hora se puder; senão, marca como pendente e mostra o aviso. */
export function agendaMudou() {
  if (automatico() || !configurado() || !ligado()) return;
  try { localStorage.setItem(KPEND, "1"); } catch {}
  document.dispatchEvent(new Event("gcal-pendente"));
  clearTimeout(timerMudou);
  timerMudou = setTimeout(() => { if (temToken()) sincronizarJanela().catch(() => document.dispatchEvent(new Event("gcal-pendente"))); }, 1200);
}

/** Faixa fixa embaixo da tela: "Esta mudança ainda não foi para o Google Agenda" + Enviar agora. */
export function instalarAviso() {
  if (!configurado()) return;
  let faixa = document.getElementById("gcal-aviso");
  if (!faixa) {
    faixa = document.createElement("div");
    faixa.id = "gcal-aviso"; faixa.className = "gcal-aviso"; faixa.setAttribute("role", "status"); faixa.hidden = true;
    faixa.innerHTML = `<span>📅 Há aulas que ainda não foram para o <b>Google Agenda</b>.</span>
      <button class="btn btn-primary btn-sm" type="button">Enviar agora</button>`;
    document.body.append(faixa);
    const btn = faixa.querySelector("button");
    btn.addEventListener("click", async () => {
      btn.disabled = true; btn.textContent = "Enviando…";
      try {
        if (!temToken()) await conectar(); // abre a janelinha do Google (precisa deste toque)
        const r = await sincronizarJanela();
        if (r) { faixa.querySelector("span").innerHTML = "✓ Google Agenda em dia."; setTimeout(pintar, 2500); }
      } catch (err) {
        faixa.querySelector("span").textContent = err?.message || "Não foi possível enviar. Tente de novo.";
      }
      btn.disabled = false; btn.textContent = "Enviar agora";
    });
  }
  const pintar = () => {
    const mostrar = !automatico() && ligado() && pendente() && !temToken();
    faixa.hidden = !mostrar;
    if (mostrar) faixa.querySelector("span").innerHTML = "📅 Há aulas que ainda não foram para o <b>Google Agenda</b>.";
  };
  document.addEventListener("gcal-pendente", () => setTimeout(pintar, 1500));
  pintar();
}
