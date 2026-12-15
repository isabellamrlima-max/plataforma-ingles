// ============================================================
// E-MAILS (Resend) — modelos, arquivo de calendário (.ics) e envio.
// A chave fica no segredo RESEND_API_KEY do GitHub (vai para o servidor na publicação).
// Sem chave, nada é enviado (só registra no log).
// ============================================================
export const SITE = "https://ispeakbyisabella.com.br/";
export const REMETENTE = "Teacher Isabella <aulas@ispeakbyisabella.com.br>";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const primeiro = (n) => String(n || "").trim().split(/\s+/)[0] || "";
const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
export function diaLongo(data) {
  const [y, m, d] = String(data).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return `${DIAS[dt.getUTCDay()]}, ${d} de ${MESES[m - 1]}`;
}
export const ehLink = (s) => /^https?:\/\/\S+$/i.test(String(s || "").trim());
export const linkDaAula = (aula, sala) => (ehLink(aula?.local) ? aula.local.trim() : sala || "");
const fimHora = (hora, dur = 60) => { const [h, m] = hora.split(":").map(Number); const t = h * 60 + m + Number(dur || 60); return `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };

/** Moldura comum: cabeçalho ISpeak, corpo, botões e rodapé. */
function moldura({ preheader, titulo, paragrafos, botoes = [], detalhes = [], rodape, assinatura = "" }) {
  const btn = (b, i) => `<a href="${esc(b.url)}" style="display:inline-block;margin:4px 6px 4px 0;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600;font-size:15px;${i === 0 ? "background:#1c1917;color:#faf7f2" : "background:#f3e1dc;color:#1c1917"}">${esc(b.texto)}</a>`;
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f4efe8;font-family:Helvetica,Arial,sans-serif;color:#1c1917">
<span style="display:none;max-height:0;overflow:hidden">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4efe8;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#faf7f2;border-radius:20px;padding:28px 26px">
<tr><td style="font-family:Georgia,serif;font-size:24px;letter-spacing:.5px">ISpeak<div style="font-family:Helvetica,Arial,sans-serif;font-size:10px;letter-spacing:3px;color:#8a7f76">BY ISABELLA</div></td></tr>
<tr><td style="padding-top:22px"><h1 style="font-family:Georgia,serif;font-weight:normal;font-size:24px;margin:0 0 14px">${esc(titulo)}</h1>
${paragrafos.map((p) => `<p style="font-size:15px;line-height:1.55;margin:0 0 12px">${p}</p>`).join("")}
${detalhes.length ? `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;background:#efe7dd;border-radius:14px;padding:14px 16px;margin:6px 0 16px">${detalhes.map(([k, v]) => `<tr><td style="font-size:13px;color:#6b625b;padding:3px 10px 3px 0;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="font-size:15px;padding:3px 0">${v}</td></tr>`).join("")}</table>` : ""}
${botoes.length ? `<div style="margin:8px 0 6px">${botoes.map(btn).join("")}</div>` : ""}
${assinatura ? `<p style="font-size:15px;line-height:1.55;margin:20px 0 4px">${assinatura}</p>` : ""}
</td></tr>
<tr><td style="padding-top:22px;border-top:1px solid #e7ddd2;font-size:12px;line-height:1.5;color:#8a7f76">${rodape || "Você recebe este e-mail porque é aluno(a) da Teacher Isabella no app ISpeak."}</td></tr>
</table></td></tr></table></body></html>`;
}

/** Arquivo de calendário (o celular oferece "Adicionar ao calendário"). Brasília = UTC−3 (sem horário de verão). */
export function ics({ id, data, hora, duracao = 60, titulo, descricao = "", local = "", cancelar = false, sequencia = 0 }) {
  const [y, m, d] = data.split("-").map(Number);
  const [h, mi] = hora.split(":").map(Number);
  const ini = new Date(Date.UTC(y, m - 1, d, h + 3, mi));
  const fim = new Date(ini.getTime() + Number(duracao || 60) * 60000);
  const z = (t) => t.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const txt = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ISpeak//Aulas//PT", `METHOD:${cancelar ? "CANCEL" : "PUBLISH"}`, "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT", `UID:${id}@ispeakbyisabella.com.br`, `SEQUENCE:${sequencia}`, `DTSTAMP:${z(new Date())}`,
    `DTSTART:${z(ini)}`, `DTEND:${z(fim)}`, `SUMMARY:${txt(titulo)}`, `DESCRIPTION:${txt(descricao)}`,
    ...(local ? [`LOCATION:${txt(local)}`, `URL:${txt(local)}`] : []),
    `STATUS:${cancelar ? "CANCELLED" : "CONFIRMED"}`,
    ...(cancelar ? [] : ["BEGIN:VALARM", "TRIGGER:-PT30M", "ACTION:DISPLAY", "DESCRIPTION:Aula de inglês em 30 minutos", "END:VALARM"]),
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
}

/** Aula agendada / remarcada / cancelada. tipo: "agendada" | "remarcada" | "cancelada" */
export function emailAula(tipo, aluno, aula, link) {
  const nome = primeiro(aluno.nome);
  const quando = `${diaLongo(aula.data)}, das ${aula.hora} às ${fimHora(aula.hora, aula.duracao)}`;
  const urlConf = `${SITE}confirmar.html?id=${encodeURIComponent(aula.id)}`;
  const detalhes = [["Quando", esc(quando)], ...(link ? [["Link", `<a href="${esc(link)}" style="color:#1c1917">${esc(link.length > 48 ? link.slice(0, 47) + "…" : link)}</a>`]] : []), ...(aula.tema ? [["Tema", esc(aula.tema)]] : [])];
  const assuntos = {
    agendada: `Aula marcada: ${diaLongo(aula.data)} às ${aula.hora}`,
    remarcada: `Aula remarcada: ${diaLongo(aula.data)} às ${aula.hora}`,
    cancelada: `Aula cancelada: ${diaLongo(aula.data)} às ${aula.hora}`,
  };
  const intro = {
    agendada: `Olá, ${esc(nome)}! Sua aula de inglês está marcada. Confirme sua presença pelo botão abaixo — leva um segundo.`,
    remarcada: `Olá, ${esc(nome)}! Sua aula de inglês mudou de horário. Veja o novo horário e confirme sua presença.`,
    cancelada: `Olá, ${esc(nome)}! A aula abaixo foi cancelada. Se tiver dúvida, é só responder este e-mail ou falar com a teacher no WhatsApp.`,
  }[tipo];
  const html = moldura({
    preheader: `${assuntos[tipo]}${tipo === "cancelada" ? "" : " — confirme sua presença"}`,
    titulo: { agendada: "Aula marcada", remarcada: "Aula remarcada", cancelada: "Aula cancelada" }[tipo],
    paragrafos: [intro, ...(tipo !== "cancelada" ? ["O arquivo anexo adiciona a aula ao seu calendário, com lembrete 30 minutos antes."] : [])],
    detalhes,
    botoes: tipo === "cancelada" ? [{ texto: "Ver minhas aulas", url: `${SITE}aluno-agenda.html` }]
      : [{ texto: "✓ Confirmar presença", url: urlConf }, { texto: "Preciso remarcar", url: urlConf }],
    rodape: "Desmarcar com antecedência permite remarcar. Falta ou aviso em cima da hora conta como aula dada.<br>Você recebe este e-mail porque é aluno(a) da Teacher Isabella no app ISpeak.",
  });
  const texto = `${intro.replace(/&[a-z#0-9]+;/g, "")}\n\nQuando: ${quando}${link ? `\nLink: ${link}` : ""}${aula.tema ? `\nTema: ${aula.tema}` : ""}\n\n${tipo === "cancelada" ? `Suas aulas: ${SITE}aluno-agenda.html` : `Confirmar ou pedir para remarcar: ${urlConf}`}\n\n— Teacher Isabella`;
  const anexo = ics({ id: aula.id, data: aula.data, hora: aula.hora, duracao: aula.duracao, titulo: "Aula de inglês — Teacher Isabella",
    descricao: `${link ? `Link: ${link}\n` : ""}Confirmar: ${urlConf}`, local: link, cancelar: tipo === "cancelada", sequencia: Math.floor(Date.now() / 1000) });
  return { assunto: assuntos[tipo], html, texto, anexos: [{ filename: tipo === "cancelada" ? "aula-cancelada.ics" : "aula.ics", content: Buffer.from(anexo).toString("base64"), content_type: "text/calendar" }] };
}

/** Envia pelo Resend. Devolve o id do e-mail, ou null se não há chave. */
export async function enviarEmail({ para, assunto, html, texto, anexos = [], responderPara = null, chave = process.env.RESEND_API_KEY, idem = null }) {
  if (!chave) return null;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${chave}`, "Content-Type": "application/json", ...(idem ? { "Idempotency-Key": idem.slice(0, 256) } : {}) },
    body: JSON.stringify({ from: REMETENTE, to: [para], subject: assunto, html, text: texto, ...(responderPara ? { reply_to: responderPara } : {}), ...(anexos.length ? { attachments: anexos } : {}) }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Resend ${r.status}: ${j.message || JSON.stringify(j).slice(0, 200)}`);
  return j.id || "ok";
}

/** Qual e-mail de aula mandar (ou null): compara antes/depois do item da agenda. */
export function tipoEmailAula(antes, depois, hoje) {
  if (!depois || depois.data < hoje) return null;
  if (depois.status === "cancelada") return antes && antes.status === "agendada" ? "cancelada" : null;
  if (depois.status !== "agendada") return null;
  if (!antes || antes.status === "cancelada") return "agendada";
  if (antes.data !== depois.data || antes.hora !== depois.hora) return "remarcada";
  return null;
}

/** Alunos que entraram na aula depois (ganham o e-mail de "agendada"). */
export function alunosNovos(antes, depois) {
  const a = new Set(antes?.alunos || []);
  return (depois?.alunos || []).filter((u) => !a.has(u));
}

/** Pagamento em aberto (lembrete diário, no máximo a cada 3 dias). */
export function emailPagamento(aluno, pend) {
  const url = `${SITE}aluno-financeiro.html`;
  const html = moldura({
    preheader: pend.body,
    titulo: pend.title,
    paragrafos: [
      "Hi Honey! Tudo bem?",
      `${esc(pend.body.replace(/ Toque para.*$/, ""))} Pelo app você vê o valor e paga com <b>Pix Copia e Cola</b> ou QR Code em poucos segundos.`,
      "Se você já pagou, toque em <b>“Já paguei”</b> no app para a teacher conferir — e pode desconsiderar este e-mail.",
    ],
    botoes: [{ texto: "Ver e pagar com Pix", url }],
    assinatura: "Um abraço,<br><b>Suporte: Saulo Jardim</b>",
    rodape: "<b>Este é um e-mail automático</b> do app ISpeak, enviado enquanto houver pagamento em aberto.<br>Qualquer dúvida, é só responder este e-mail ou falar com a Teacher Isabella no WhatsApp.<br>Você recebe este e-mail porque é aluno(a) da Teacher Isabella no app ISpeak.",
  });
  const texto = `Hi Honey! Tudo bem?\n\n${pend.body.replace(/ Toque para.*$/, "")}\nVeja o valor e pague com Pix pelo app: ${url}\n\nSe você já pagou, toque em "Já paguei" no app e desconsidere este e-mail.\n\nUm abraço,\nSuporte: Saulo Jardim\n\n(Este é um e-mail automático do app ISpeak.)`;
  return { assunto: `${pend.title} — ISpeak`, html, texto };
}
