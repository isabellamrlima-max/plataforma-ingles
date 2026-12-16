// ============================================================
// SERVIDOR DO ISPEAK (Cloud Functions, plano Blaze)
// - Avisos no celular na hora para tudo que aparece no sininho.
// - Corte automático: se o gasto do mês passar do orçamento, desliga o faturamento.
// Publicado pelo GitHub (workflow "Funções"); as regras de quem avisar estão em avisos.js.
// ============================================================
import { setGlobalOptions, logger } from "firebase-functions";
import { onDocumentWritten, onDocumentCreated, onDocumentUpdated } from "firebase-functions/firestore";
import { onMessagePublished } from "firebase-functions/pubsub";
import { onCall, onRequest, HttpsError } from "firebase-functions/https";
import { getAuth } from "firebase-admin/auth";
import { onSchedule } from "firebase-functions/scheduler";
import * as E from "./emails.js";
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import * as R from "./avisos.js";

const REGIAO = process.env.REGIAO || "southamerica-east1";
setGlobalOptions({ region: REGIAO, maxInstances: 3, memory: "256MiB", timeoutSeconds: 60 });
// As funções do app rodam com a conta do Firebase Admin (a mesma do lembrete diário),
// que já tem acesso ao banco, ao login e às notificações.
const CONTA = process.env.CONTA_SERVICO || undefined;
const comConta = (o = {}) => (CONTA ? { ...o, serviceAccount: CONTA } : o);
initializeApp();
const db = getFirestore();
const SITE = "https://ispeakbyisabella.com.br/";

// ---------- quem é quem (guardado por alguns minutos) ----------
let cache = { em: 0, teacher: null, alunos: [], nomes: {} };
async function pessoas() {
  if (Date.now() - cache.em < 5 * 60e3) return cache;
  const s = await db.collection("perfis").get();
  const nomes = {}; let teacher = null; const alunos = [];
  s.forEach((d) => { const p = d.data(); nomes[d.id] = p.nome || ""; if (p.papel === "professora") teacher = d.id; else if (p.papel === "aluno") alunos.push(d.id); });
  cache = { em: Date.now(), teacher, alunos, nomes };
  return cache;
}

// ---------- envio ----------
async function enviar(avisos, autor = null) {
  for (const a of avisos) {
    const para = [...new Set(a.para)].filter((u) => u && u !== autor);
    for (const uid of para) {
      const ref = db.collection("push").doc(uid);
      const d = await ref.get();
      const tokens = (d.exists ? d.data().tokens || [] : []).filter(Boolean);
      if (!tokens.length) continue;
      const r = await getMessaging().sendEachForMulticast({
        tokens,
        data: { title: a.title, body: a.body, url: a.url, tag: a.tag },
        webpush: { headers: { Urgency: "high", TTL: "86400" }, fcmOptions: { link: SITE + a.url } },
      });
      const mortos = r.responses.map((x, i) => (!x.success && /registration-token-not-registered|invalid-registration-token|invalid-argument/.test(x.error?.code || "") ? tokens[i] : null)).filter(Boolean);
      if (mortos.length) await ref.update({ tokens: FieldValue.arrayRemove(...mortos) }).catch(() => {});
      logger.info(`aviso "${a.tag}" → ${uid}: ${r.successCount}/${tokens.length}`);
    }
  }
}
const dados = (snap) => (snap?.exists ? snap.data() : null);

// ---------- gatilhos ----------
export const avisoPost = onDocumentWritten(comConta({ document: "posts/{id}" }), async (ev) => {
  const { alunos } = await pessoas();
  await enviar(R.avisoPost(dados(ev.data.before), dados(ev.data.after), ev.params.id, alunos));
});

export const avisoBoard = onDocumentWritten(comConta({ document: "folhas/{id}" }), async (ev) => {
  await enviar(R.avisoBoard(dados(ev.data.before), dados(ev.data.after), ev.params.id));
});

export const avisoHomeworkAula = onDocumentWritten(comConta({ document: "aulas/{id}" }), async (ev) => {
  await enviar(R.avisoHomeworkAula(dados(ev.data.before), dados(ev.data.after), ev.params.id));
});

export const avisoEnvio = onDocumentCreated(comConta({ document: "envios/{id}" }), async (ev) => {
  await enviar(R.avisoEnvio(dados(ev.data), ev.params.id));
});

export const avisoCorrecao = onDocumentUpdated(comConta({ document: "entregas/{id}" }), async (ev) => {
  const depois = dados(ev.data.after);
  if (!depois?.hw || !depois.visto_em) return;
  const hw = await db.collection("homeworks").doc(depois.hw).get().catch(() => null);
  await enviar(R.avisoCorrecao(dados(ev.data.before), depois, hw?.exists ? hw.data().titulo : ""));
});

export const avisoComentario = onDocumentCreated(comConta({ document: "comentarios/{id}" }), async (ev) => {
  const c = dados(ev.data); const { teacher } = await pessoas();
  await enviar(R.avisoComentario(c, ev.params.id, teacher), c?.autor);
});

export const avisoComentarioMudou = onDocumentUpdated(comConta({ document: "comentarios/{id}" }), async (ev) => {
  const { teacher, nomes } = await pessoas();
  await enviar(R.avisoComentarioMudou(dados(ev.data.before), dados(ev.data.after), ev.params.id, teacher, (u) => nomes[u]));
});

export const avisoReacaoTip = onDocumentWritten(comConta({ document: "reacoes/{post}" }), async (ev) => {
  const { teacher, nomes } = await pessoas();
  const post = await db.collection("posts").doc(ev.params.post).get().catch(() => null);
  await enviar(R.avisoReacaoPost(dados(ev.data.before), dados(ev.data.after), ev.params.post, teacher, (u) => nomes[u], post?.exists ? post.data().titulo : ""));
});

// ---------- corte automático do faturamento ----------
// O orçamento "ISpeak" publica no tópico "orcamento-ispeak". Passou de 100%? Desliga o faturamento
// do projeto (o app volta ao plano grátis; as funções param até religar o Blaze no console).
export const cortarFaturamento = onMessagePublished({ topic: "orcamento-ispeak", maxInstances: 1 }, async (ev) => {
  const msg = ev.data.message.json || {};
  logger.info("orçamento", { custo: msg.costAmount, orcamento: msg.budgetAmount, moeda: msg.currencyCode });
  if (!R.deveCortar(msg)) return;
  const projeto = process.env.GCLOUD_PROJECT || JSON.parse(process.env.FIREBASE_CONFIG || "{}").projectId;
  const { CloudBillingClient } = await import("@google-cloud/billing");
  const billing = new CloudBillingClient();
  const nome = `projects/${projeto}`;
  try {
    const [info] = await billing.getProjectBillingInfo({ name: nome });
    if (!info.billingEnabled) { logger.info("faturamento já está desligado"); return; }
  } catch (err) { logger.warn("não deu para ler o faturamento; desligando mesmo assim", err.message); }
  await billing.updateProjectBillingInfo({ name: nome, projectBillingInfo: { billingAccountName: "" } });
  logger.warn(`FATURAMENTO DESLIGADO: gasto ${msg.costAmount} ${msg.currencyCode} passou do orçamento ${msg.budgetAmount}.`);
});

// ---------- Link de nova senha (a teacher manda pelo WhatsApp) ----------
// Só a professora chama. Devolve o link do Firebase (vale ~1 h) e como o aluno entra.
export const linkNovaSenha = onCall(comConta({ maxInstances: 2 }), async (req) => {
  const quem = req.auth?.uid;
  if (!quem) throw new HttpsError("unauthenticated", "Entre no app de novo.");
  const eu = await db.collection("perfis").doc(quem).get();
  if (eu.data()?.papel !== "professora") throw new HttpsError("permission-denied", "Só a teacher pode gerar o link.");
  const uid = String(req.data?.uid || "");
  if (!uid) throw new HttpsError("invalid-argument", "Escolha o aluno.");
  let user;
  try { user = await getAuth().getUser(uid); }
  catch { throw new HttpsError("not-found", "Este aluno não tem conta de login no app."); }
  if (!user.email) throw new HttpsError("failed-precondition", "A conta deste aluno não tem e-mail.");
  const provedores = user.providerData.map((x) => x.providerId);
  const link = await getAuth().generatePasswordResetLink(user.email, { url: SITE + "index.html" });
  logger.info(`link de nova senha gerado para ${uid}`);
  return {
    link, email: user.email, provedores,
    ultimoLogin: user.metadata.lastSignInTime || null,
    desativado: !!user.disabled,
  };
});

// ---------- E-mail de aula agendada / remarcada / cancelada ----------
// Só para aulas dos próximos 7 dias (a rotina cria 4 semanas de uma vez: as mais
// distantes recebem o e-mail quando entram na janela, pelo envio diário das 7h).
const JANELA_DIAS = 7;
const hojeSP = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const somarDias = (d, n) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd + n)).toISOString().slice(0, 10); };

async function emailDeAula(tipo, aula, uids) {
  if (!process.env.RESEND_API_KEY) { logger.info(`(sem RESEND_API_KEY) e-mail "${tipo}" da aula ${aula.id} não enviado`); return; }
  const { teacher } = await pessoas();
  const [cfg, prof] = await Promise.all([
    db.collection("config").doc("aulas").get().catch(() => null),
    teacher ? db.collection("perfis").doc(teacher).get().catch(() => null) : null,
  ]);
  const salaGeral = cfg?.exists ? cfg.data().link_sala || "" : "";
  const responder = prof?.exists ? prof.data().email || null : null;
  for (const uid of uids.filter((u) => u && !String(u).startsWith("ext_"))) {
    const chave = `aula_${aula.id}_${uid}_${tipo === "cancelada" ? "c" : "a"}_${aula.data}_${aula.hora.replace(":", "")}`;
    const marca = db.collection("emails").doc(chave);
    try { await marca.create({ tipo, aula: aula.id, aluno: uid, em: FieldValue.serverTimestamp() }); }
    catch { continue; } // já enviado
    try {
      const [perfil, sala] = await Promise.all([
        db.collection("perfis").doc(uid).get(),
        db.collection("salas").doc(uid).get().catch(() => null),
      ]);
      const a = perfil.data();
      if (!a?.email) { await marca.delete(); continue; }
      const link = E.linkDaAula(aula, (sala?.exists && sala.data().link) || salaGeral);
      const m = E.emailAula(tipo, a, aula, link);
      const id = await E.enviarEmail({ para: a.email, assunto: m.assunto, html: m.html, texto: m.texto, anexos: m.anexos, responderPara: responder, idem: chave });
      await marca.update({ resend: id });
      logger.info(`e-mail "${tipo}" → ${uid} (${id})`);
    } catch (err) {
      await marca.delete().catch(() => {});
      logger.error(`e-mail "${tipo}" → ${uid} falhou`, err.message);
    }
  }
}

export const emailAula = onDocumentWritten(comConta({ document: "agenda/{id}" }), async (ev) => {
  const antes = dados(ev.data.before), depois = dados(ev.data.after);
  if (!depois) return;
  const aula = { id: ev.params.id, duracao: 60, ...depois };
  const hoje = hojeSP();
  if (aula.data > somarDias(hoje, JANELA_DIAS)) return; // longe demais: o envio diário cuida
  const tipo = E.tipoEmailAula(antes, depois, hoje);
  if (tipo) return emailDeAula(tipo, aula, depois.alunos || []);
  // mesmo horário, mas entrou aluno novo na aula
  if (depois.status === "agendada" && depois.data >= hoje && antes) {
    const novos = E.alunosNovos(antes, depois);
    if (novos.length) await emailDeAula("agendada", aula, novos);
  }
});

export const emailAulasDaSemana = onSchedule(comConta({ schedule: "every day 07:00", timeZone: "America/Sao_Paulo", maxInstances: 1 }), async () => {
  const hoje = hojeSP();
  const s = await db.collection("agenda").where("data", ">=", hoje).where("data", "<=", somarDias(hoje, JANELA_DIAS)).get();
  for (const d of s.docs) {
    const a = { id: d.id, duracao: 60, ...d.data() };
    if (a.status === "agendada") await emailDeAula("agendada", a, a.alunos || []); // os já avisados são pulados
  }
});

// ---------- Link da Tip para o WhatsApp (prévia com a foto da Tip) ----------
// /tip/<id>         → página com título e foto (o WhatsApp lê) que leva o aluno à Tip no app
// /tip/<id>/foto.jpg → a foto da Tip
const escH = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const tip = onRequest(comConta({ maxInstances: 3, memory: "256MiB", invoker: "public" }), async (req, res) => {
  const partes = req.path.split("/").filter(Boolean);
  // resposta rápida do aluno sem app: /sim/2300 ou /nao/2300 → WhatsApp da teacher com a resposta pronta
  if (/^(sim|nao)$/.test(partes[0] || "") && /^\d{4}$/.test(partes[1] || "")) {
    const hora = `${partes[1].slice(0, 2)}:${partes[1].slice(2)}`;
    const { teacher } = await pessoas();
    const fone = teacher ? String((await db.collection("perfis").doc(teacher).get()).data()?.telefone || "").replace(/\D/g, "") : "";
    const num = fone.length === 10 || fone.length === 11 ? "55" + fone : fone;
    const texto = partes[0] === "sim" ? `Sim, confirmo a aula das ${hora} ✅` : `Não vou conseguir ir à aula das ${hora}. Podemos remarcar?`;
    res.set("Cache-Control", "no-store").redirect(302, num ? `https://wa.me/${num}?text=${encodeURIComponent(texto)}` : SITE);
    return;
  }
  const idTip = (partes[0] === "tip" ? partes[1] : partes[0]) || String(req.query.id || "");
  const pedeFoto = /\.(jpe?g|png|webp)$/i.test(partes[partes.length - 1] || "");
  if (!/^[\w-]{4,60}$/.test(idTip)) { res.redirect(302, SITE + "aluno-tips.html"); return; }
  const d = await db.collection("posts").doc(idTip).get().catch(() => null);
  const post = d?.exists ? d.data() : null;
  const destino = `${SITE}aluno-tips.html#post-${idTip}`;
  if (!post?.publicado) { res.redirect(302, SITE + "aluno-tips.html"); return; }
  const refImg = String(post.imagem || "").startsWith("img:") ? post.imagem.slice(4) : "";
  if (pedeFoto) {
    if (!refImg) { res.status(404).send("sem foto"); return; }
    const im = await db.collection("imagens").doc(refImg).get().catch(() => null);
    const m = /^data:(image\/[\w+.-]+);base64,(.+)$/.exec(im?.exists ? im.data().data || "" : "");
    if (!m) { res.status(404).send("sem foto"); return; }
    res.set("Content-Type", m[1]).set("Cache-Control", "public, max-age=86400").send(Buffer.from(m[2], "base64"));
    return;
  }
  // pelo domínio (tips.ispeakbyisabella.com.br/<id>, via Firebase Hosting) ou pelo endereço do servidor
  const host = String(req.get("x-forwarded-host") || req.get("host") || "").split(",")[0].trim();
  const projeto = process.env.GCLOUD_PROJECT || JSON.parse(process.env.FIREBASE_CONFIG || "{}").projectId;
  const urlEsta = /ispeakbyisabella\.com\.br$/i.test(host)
    ? `https://${host}/${idTip}`
    : `https://${REGIAO}-${projeto}.cloudfunctions.net/tip/${idTip}`;
  const foto = refImg ? `${urlEsta}/foto.jpg` : `${SITE}assets/img/og-ispeak.jpg`;
  const titulo = `${post.tipo === "aviso" ? "Aviso" : "Tip da semana"}: ${post.titulo || ""}`;
  const desc = String(post.texto || "Toque para ver, reagir e comentar no app ISpeak.").replace(/\s+/g, " ").slice(0, 180);
  res.set("Cache-Control", "public, max-age=300").send(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>${escH(titulo)} · ISpeak</title>
<meta property="og:type" content="article"><meta property="og:site_name" content="ISpeak by Isabella">
<meta property="og:title" content="${escH(titulo)}"><meta property="og:description" content="${escH(desc)}">
<meta property="og:image" content="${escH(foto)}"><meta property="og:url" content="${escH(urlEsta)}">
<meta name="twitter:card" content="summary_large_image"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="0;url=${escH(destino)}"></head>
<body style="font-family:sans-serif;padding:24px"><p>Abrindo a Tip no app ISpeak… <a href="${escH(destino)}">toque aqui</a> se não abrir.</p>
<script>location.replace(${JSON.stringify(destino)})</script></body></html>`);
});

// ---------- Vídeo da aula (Daily) — teste só para a teacher e os e-mails de VIDEO_BETA ----------
// Sala privada por Board e por dia; só entra quem recebe um token daqui.
const DAILY = "https://api.daily.co/v1";
const betaEmails = () => String(process.env.VIDEO_BETA || "").toLowerCase().split(/[,\s;]+/).filter(Boolean);
async function podeVideo(uid) {
  if (!uid || !process.env.DAILY_API_KEY) return { ok: false };
  const p = (await db.collection("perfis").doc(uid).get()).data() || {};
  if (p.papel === "professora") return { ok: true, perfil: p, teacher: true };
  return { ok: betaEmails().includes(String(p.email || "").toLowerCase()), perfil: p, teacher: false };
}
async function daily(metodo, caminho, corpo) {
  const r = await fetch(DAILY + caminho, {
    method: metodo,
    headers: { Authorization: `Bearer ${process.env.DAILY_API_KEY}`, "Content-Type": "application/json" },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, j };
}

const nomeSala = (folhaId, dia) => `ispeak-${folhaId.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 24)}-${dia.replace(/-/g, "")}`;

/** O botão de vídeo aparece? (sem custo: não cria sala) */
export const videoLiberado = onCall(comConta({ maxInstances: 2 }), async (req) => {
  const r = await podeVideo(req.auth?.uid);
  return { ok: r.ok };
});

/** Entra no vídeo do Board de hoje: cria (ou reaproveita) a sala e devolve o endereço com o token. */
export const entrarNaAula = onCall(comConta({ maxInstances: 3 }), async (req) => {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Entre no app de novo.");
  const acesso = await podeVideo(uid);
  if (!acesso.ok) throw new HttpsError("permission-denied", "O vídeo ainda está em teste e não está liberado para esta conta.");
  const folhaId = String(req.data?.folha || "");
  if (!/^[\w-]{4,60}$/.test(folhaId)) throw new HttpsError("invalid-argument", "Board inválido.");
  const f = (await db.collection("folhas").doc(folhaId).get()).data();
  if (!f) throw new HttpsError("not-found", "Board não encontrado.");
  if (!acesso.teacher && f.aluno !== uid) throw new HttpsError("permission-denied", "Este Board é de outro aluno.");
  const hoje = hojeSP();
  if (!acesso.teacher && f.data !== hoje) throw new HttpsError("failed-precondition", "O vídeo abre no dia da aula.");
  // uma sala por Board e por dia
  const sala = nomeSala(folhaId, hoje);
  const agora = Math.floor(Date.now() / 1000);
  const props = { enable_chat: true, enable_screenshare: true, enable_knocking: true, enable_prejoin_ui: true,
    start_video_off: false, start_audio_off: false, lang: "pt-BR" };
  let r = await daily("GET", `/rooms/${sala}`);
  if (!r.ok) {
    r = await daily("POST", "/rooms", { name: sala, privacy: "private", properties: {
      ...props, exp: agora + 6 * 3600, eject_at_room_exp: true, max_participants: 4,
    } });
    if (!r.ok) { logger.error("Daily: criar sala", r.status, r.j); throw new HttpsError("unavailable", "Não foi possível abrir a sala de vídeo agora."); }
  } else if (!r.j?.config?.enable_knocking) {
    await daily("POST", `/rooms/${sala}`, { properties: props }); // sala criada antes: passa a ter sala de espera
  }
  const nome = String(acesso.perfil?.nome || (acesso.teacher ? "Teacher" : "Aluno")).trim().split(/\s+/)[0];
  const t = await daily("POST", "/meeting-tokens", { properties: {
    room_name: sala, user_id: uid, user_name: acesso.teacher ? `Teacher ${nome}` : nome,
    is_owner: acesso.teacher, exp: agora + 4 * 3600,
    lang: "pt-BR", start_video_off: false, start_audio_off: false,
    // aluno espera na porta até a teacher aprovar; a teacher (dona da sala) entra direto e aprova
    ...(acesso.teacher ? {} : { knocking: true }),
  } });
  if (!t.ok || !t.j.token) { logger.error("Daily: token", t.status, t.j); throw new HttpsError("unavailable", "Não foi possível abrir a sala de vídeo agora."); }
  logger.info(`vídeo: ${acesso.teacher ? "teacher" : "aluno"} ${uid} → ${sala}`);
  return { url: `${r.j.url || `https://ispeak.daily.co/${sala}`}?t=${encodeURIComponent(t.j.token)}`, sala };
});

/** Teacher: encerra o vídeo para todos (apaga a sala; quem estiver dentro sai na hora). */
export const encerrarVideo = onCall(comConta({ maxInstances: 2 }), async (req) => {
  const acesso = await podeVideo(req.auth?.uid);
  if (!acesso.ok || !acesso.teacher) throw new HttpsError("permission-denied", "Só a teacher pode encerrar o vídeo para todos.");
  const folhaId = String(req.data?.folha || "");
  if (!/^[\w-]{4,60}$/.test(folhaId)) throw new HttpsError("invalid-argument", "Board inválido.");
  const r = await daily("DELETE", `/rooms/${nomeSala(folhaId, hojeSP())}`);
  if (!r.ok && r.status !== 404) { logger.error("Daily: encerrar", r.status, r.j); throw new HttpsError("unavailable", "Não foi possível encerrar agora."); }
  return { ok: true };
});
