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
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import * as R from "./avisos.js";
import { excluirPorCompleto } from "./excluir.js";
import * as S from "./seguranca.js";
import { idDoLink, respostaDocumento } from "./docs.js";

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

/** Só a teacher, e com um login que ainda vale (ver "Sair de todos os aparelhos"). Devolve o perfil dela. */
async function soTeacher(req, recusa) {
  const uid = req.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Entre no app de novo.");
  const p = (await db.collection("perfis").doc(uid).get()).data();
  if (p?.papel !== "professora") throw new HttpsError("permission-denied", recusa);
  if (!S.sessaoVale(p, req.auth.token.auth_time)) throw new HttpsError("unauthenticated", "Este login foi encerrado. Entre no app de novo.");
  return p;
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
  await soTeacher(req, "Só a teacher pode gerar o link.");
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

// ---------- Segurança da conta da teacher ----------
/** O app chama uma vez por login: se o aparelho nunca entrou, a teacher recebe um e-mail. */
export const registrarAparelho = onCall(comConta({ maxInstances: 1 }), async (req) => {
  const p = await soTeacher(req, "Só para a conta da teacher.");
  const { id, app } = req.data || {};
  if (!S.codigoValido(id)) throw new HttpsError("invalid-argument", "Aparelho inválido.");
  const uid = req.auth.uid, authTime = req.auth.token.auth_time;
  const nome = S.nomeAparelho(String(req.rawRequest?.headers?.["user-agent"] || "").slice(0, 400), app === true);
  try {
    const r = await S.registrarAparelho({ db, uid, id, nome, authTime, avisar: async () => {
      const m = E.emailLoginNovo(p, nome, new Date(authTime * 1000));
      const env = await E.enviarEmail({ para: req.auth.token.email || p.email, assunto: m.assunto, html: m.html, texto: m.texto, idem: `login_${uid}_${id}_${authTime}` });
      logger.info(`login novo da teacher: ${nome} (e-mail ${env || "não enviado: falta a chave"})`);
    } });
    return { ok: true, novo: r.novo };
  } catch (err) { logger.error("registrar aparelho", err.message); throw new HttpsError("internal", "Não foi possível registrar o aparelho."); }
});
/** Encerra todos os logins da teacher, inclusive este. */
export const sairDeTodosAparelhos = onCall(comConta({ maxInstances: 1 }), async (req) => {
  await soTeacher(req, "Só para a conta da teacher.");
  const id = S.codigoValido(req.data?.id) ? req.data.id : null;
  try { await S.sairDeTodos({ db, auth: getAuth(), uid: req.auth.uid, id }); }
  catch (err) { logger.error("sair de todos", err.message); throw new HttpsError("internal", "Não foi possível sair agora. Tente de novo em instantes."); }
  logger.info("teacher saiu de todos os aparelhos");
  return { ok: true };
});

// ---------- Excluir aluno por completo (login, avisos, cartão, @, acessos, comentários…) ----------
export const excluirAlunoTudo = onCall(comConta({ maxInstances: 1, timeoutSeconds: 120 }), async (req) => {
  await soTeacher(req, "Só a teacher pode excluir alunos.");
  const uid = req.data?.uid;
  if (typeof uid !== "string" || !/^[\w-]{4,128}$/.test(uid) || uid === req.auth.uid) throw new HttpsError("invalid-argument", "Aluno inválido.");
  try {
    const r = await excluirPorCompleto({ db, auth: getAuth(), FV: FieldValue, uid });
    cache.em = 0;
    logger.info(`aluno ${uid} excluído por completo (${r.registros} registros)`);
    return { ok: true };
  } catch (err) {
    logger.error(`excluir ${uid}`, err.message);
    if (err.message === "nao-e-aluno") throw new HttpsError("permission-denied", "Esta conta não é de aluno.");
    throw new HttpsError("internal", "Não foi possível excluir tudo agora. Tente de novo em instantes.");
  }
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
      const respostas = tipo === "cancelada" ? null : await linksResposta(aula, uid);
      const m = E.emailAula(tipo, a, aula, link, respostas);
      const id = await E.enviarEmail({ para: a.email, assunto: m.assunto, html: m.html, texto: m.texto, anexos: m.anexos, responderPara: responder, idem: chave });
      await marca.update({ resend: id });
      logger.info(`e-mail "${tipo}" → ${uid} (${id})`);
    } catch (err) {
      await marca.delete().catch(() => {});
      logger.error(`e-mail "${tipo}" → ${uid} falhou`, err.message);
    }
  }
}

// E-mails de aula (agendada/remarcada/cancelada + confirmação Sim/Não) DESLIGADOS a pedido da teacher (16/12/2026).
// Para religar, troque para true.
const EMAILS_DE_AULA = false;

export const emailAula = onDocumentWritten(comConta({ document: "agenda/{id}" }), async (ev) => {
  if (!EMAILS_DE_AULA) return;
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
  if (!EMAILS_DE_AULA) return;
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
  // board.ispeakbyisabella.com.br/<id>: Board do aluno (prévia com a capa) → abre no app
  const hostB = String(req.get("x-forwarded-host") || req.get("host") || "").split(",")[0].trim();
  if (/^board\./i.test(hostB)) {
    const idB = partes[0] || "";
    if (!/^[\w-]{4,60}$/.test(idB)) { res.redirect(302, SITE); return; }
    const destinoB = `${SITE}folha.html?id=${encodeURIComponent(idB)}`;
    const fb = (await db.collection("folhas").doc(idB).get().catch(() => null))?.data();
    if (!fb) { res.redirect(302, SITE); return; }
    const mB = /^data:(image\/[\w+.-]+);base64,(.+)$/.exec(String(fb.capa || ""));
    if (/\.(jpe?g|png|webp)$/i.test(partes[partes.length - 1] || "")) {
      if (!mB) { res.status(404).send("sem foto"); return; }
      res.set("Content-Type", mB[1]).set("Cache-Control", "public, max-age=86400").send(Buffer.from(mB[2], "base64"));
      return;
    }
    const urlB = `https://${hostB}/${idB}`;
    const fotoB = mB ? `${urlB}/foto.jpg` : `${SITE}assets/img/og-ispeak.jpg`;
    const tituloB = `Board da aula: ${fb.titulo || "ISpeak"}`;
    res.set("Cache-Control", "public, max-age=300").send(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>${escH(tituloB)} · ISpeak</title>
<meta property="og:type" content="website"><meta property="og:site_name" content="ISpeak by Isabella">
<meta property="og:title" content="${escH(tituloB)}"><meta property="og:description" content="Toque para abrir o Board no app ISpeak.">
<meta property="og:image" content="${escH(fotoB)}"><meta property="og:url" content="${escH(urlB)}">
<meta name="twitter:card" content="summary_large_image"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="0;url=${escH(destinoB)}"></head>
<body style="font-family:sans-serif;padding:24px"><p>Abrindo o Board no app ISpeak… <a href="${escH(destinoB)}">toque aqui</a> se não abrir.</p>
<script>location.replace(${JSON.stringify(destinoB)})</script></body></html>`);
    return;
  }
  // docs.ispeakbyisabella.com.br/<nome>-<id>: documento da biblioteca (docs.js)
  if (/^docs\./i.test(hostB)) {
    const idD = idDoLink(partes[0]);
    const doc = idD ? (await db.collection("materiais").doc(idD).get().catch(() => null))?.data() : null;
    const r = respostaDocumento({ partes, host: hostB, doc, site: SITE });
    if (r.html) res.set("Cache-Control", "public, max-age=300").send(r.html);
    else if (r.foto) res.set("Content-Type", r.foto.tipo).set("Cache-Control", "public, max-age=86400").send(Buffer.from(r.foto.dados, "base64"));
    else if (r.semFoto) res.status(404).send("sem foto");
    else res.redirect(302, r.ir);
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

// ---------- Vídeo da aula (Daily) — a teacher e todos os alunos do app ----------
// Sala privada por Board e por dia; só entra quem recebe um token daqui.
const DAILY = "https://api.daily.co/v1";
async function podeVideo(uid) {
  if (!uid || !process.env.DAILY_API_KEY) return { ok: false };
  const p = (await db.collection("perfis").doc(uid).get()).data() || {};
  if (p.papel === "professora") return { ok: true, perfil: p, teacher: true };
  // aberto para todos os alunos com conta no app (o VIDEO_BETA não é mais usado)
  return { ok: p.papel === "aluno", perfil: p, teacher: false };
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

const nomeSala = (chave, dia) => `ispeak-${chave.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 24)}-${dia.replace(/-/g, "")}`;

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
  if (!acesso.teacher && f.data !== hoje) {
    // fora do dia: só se a teacher está com o Board aberto agora (até 15 min)
    const pr = (await db.collection("folhas").doc(folhaId).collection("presenca").doc("professora").get()).data();
    const em = pr?.em?.toMillis?.() || 0;
    if (!pr?.ativo || Date.now() - em > 15 * 60e3) throw new HttpsError("failed-precondition", "O vídeo abre no dia da aula, ou quando a teacher está com o Board aberto.");
  }
  // uma sala por Board e por dia
  // a sala é da AULA (todos os Boards dela usam a mesma chamada) e do dia dela (não muda à meia-noite)
  const sala = nomeSala(f.aula || folhaId, f.data || hoje);
  const agora = Math.floor(Date.now() / 1000);
  const MAX = 5; // a teacher + até 4 alunos ao mesmo tempo
  // leve: sem os efeitos de fundo do Daily (imagens pesam; o app tem o botão só de desfocar) e sem o botão
  // de redução de ruído dele (o app liga a forte para a teacher e a leve do navegador para o aluno)
  const props = { max_participants: MAX, enable_video_processing_ui: false, enable_noise_cancellation_ui: false, enable_chat: true, enable_screenshare: true, enable_knocking: true, enable_prejoin_ui: true,
    start_video_off: false, start_audio_off: false, lang: "pt-BR" };
  let r = await daily("GET", `/rooms/${sala}`);
  if (r.ok && r.j?.config?.exp && r.j.config.exp < agora + 600) { await daily("DELETE", `/rooms/${sala}`); r = { ok: false }; } // vencida: cria de novo
  if (!r.ok) {
    r = await daily("POST", "/rooms", { name: sala, privacy: "private", properties: {
      ...props, exp: agora + 6 * 3600, eject_at_room_exp: true,
    } });
    if (!r.ok) { logger.error("Daily: criar sala", r.status, r.j); throw new HttpsError("unavailable", "Não foi possível abrir a sala de vídeo agora."); }
  } else if (!r.j?.config?.enable_knocking || r.j?.config?.max_participants !== MAX || r.j?.config?.enable_video_processing_ui !== false) {
    await daily("POST", `/rooms/${sala}`, { properties: props }); // sala criada antes: atualiza (sala de espera, limite de pessoas)
  }
  // troca de lugar no app (painel ⇄ janela flutuante): quem JÁ está na chamada volta direto,
  // sem a tela de "entrar" e sem esperar a teacher aprovar de novo
  let reentrada = false;
  if (req.data?.reentrar) {
    if (acesso.teacher) reentrada = true;
    else {
      const p = await daily("GET", `/rooms/${sala}/presence`);
      reentrada = !!p.ok && (p.j?.data || []).some((x) => x.userId === uid);
    }
  }
  const nome = String(acesso.perfil?.nome || (acesso.teacher ? "Teacher" : "Aluno")).trim().split(/\s+/)[0];
  const t = await daily("POST", "/meeting-tokens", { properties: {
    room_name: sala, user_id: uid, user_name: acesso.teacher ? `Teacher ${nome}` : nome,
    is_owner: acesso.teacher, exp: agora + 4 * 3600,
    lang: "pt-BR", start_video_off: false, start_audio_off: false,
    // aluno espera na porta até a teacher aprovar; a teacher (dona da sala) entra direto e aprova
    ...(acesso.teacher || reentrada ? {} : { knocking: true }),
    ...(reentrada ? { enable_prejoin_ui: false } : {}),
  } });
  if (!t.ok || !t.j.token) { logger.error("Daily: token", t.status, t.j); throw new HttpsError("unavailable", "Não foi possível abrir a sala de vídeo agora."); }
  logger.info(`vídeo: ${acesso.teacher ? "teacher" : "aluno"} ${uid} → ${sala}${reentrada ? " (reentrada)" : ""}`);
  return { reentrada, url: `${r.j.url || `https://ispeak.daily.co/${sala}`}?t=${encodeURIComponent(t.j.token)}`, sala };
});

/** Teacher: encerra o vídeo para todos (apaga a sala; quem estiver dentro sai na hora). */
export const encerrarVideo = onCall(comConta({ maxInstances: 2 }), async (req) => {
  const acesso = await podeVideo(req.auth?.uid);
  if (!acesso.ok || !acesso.teacher) throw new HttpsError("permission-denied", "Só a teacher pode encerrar o vídeo para todos.");
  const folhaId = String(req.data?.folha || "");
  if (!/^[\w-]{4,60}$/.test(folhaId)) throw new HttpsError("invalid-argument", "Board inválido.");
  const f = (await db.collection("folhas").doc(folhaId).get()).data();
  const r = await daily("DELETE", `/rooms/${nomeSala(f?.aula || folhaId, f?.data || hojeSP())}`);
  if (!r.ok && r.status !== 404) { logger.error("Daily: encerrar", r.status, r.j); throw new HttpsError("unavailable", "Não foi possível encerrar agora."); }
  return { ok: true };
});

// ---------- Google Agenda automático (o servidor sincroniza; não depende do app aberto) ----------
// A teacher autoriza uma vez (código do Google) → o servidor guarda a "chave de renovação" em privado/gcal
// (fora do alcance do app) e, a cada mudança na Agenda, cria/atualiza/apaga o evento na agenda "ISpeak".
const G_TOKEN = "https://oauth2.googleapis.com/token";
const G_API = "https://www.googleapis.com/calendar/v3";
const G_CLIENT = process.env.GOOGLE_CLIENT_ID || "1029280543684-77p80dol9473dnj71e3sehbcdn25ph0v.apps.googleusercontent.com";
const privGcal = () => db.collection("privado").doc("gcal");
let gAcesso = { v: null, exp: 0 };

async function tokenGoogle() {
  if (gAcesso.v && gAcesso.exp > Date.now() + 60e3) return gAcesso.v;
  const p = (await privGcal().get()).data();
  if (!p?.refresh_token || !process.env.GOOGLE_CLIENT_SECRET) return null;
  const r = await fetch(G_TOKEN, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: G_CLIENT, client_secret: process.env.GOOGLE_CLIENT_SECRET, refresh_token: p.refresh_token, grant_type: "refresh_token" }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) {
    await privGcal().set({ erro: j.error || `http ${r.status}`, erro_em: FieldValue.serverTimestamp() }, { merge: true });
    logger.error("Google: renovar token", r.status, j.error);
    return null;
  }
  gAcesso = { v: j.access_token, exp: Date.now() + (j.expires_in || 3500) * 1000 };
  return gAcesso.v;
}
async function gapi(metodo, caminho, corpo) {
  const t = await tokenGoogle(); if (!t) throw new Error("sem-google");
  const r = await fetch(G_API + caminho, { method: metodo, headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" }, ...(corpo ? { body: JSON.stringify(corpo) } : {}) });
  if (r.status === 204) return null;
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j?.error?.message || `Google ${r.status}`); e.status = r.status; throw e; }
  return j;
}
async function agendaGoogle() {
  const ref = db.collection("config").doc("gcal");
  const id = (await ref.get()).data()?.calendar_id;
  if (id) { try { await gapi("GET", `/calendars/${encodeURIComponent(id)}`); return id; } catch (e) { if (e.status !== 404 && e.status !== 403) throw e; } }
  const cal = await gapi("POST", "/calendars", { summary: "ISpeak", description: "Aulas da Agenda do app ISpeak", timeZone: "America/Sao_Paulo" });
  await ref.set({ calendar_id: cal.id, atualizado_em: FieldValue.serverTimestamp() });
  return cal.id;
}
// nomes (alunos do app e sem app) e links das salas
async function contextoAgenda() {
  const [perf, ext, salas, cfg] = await Promise.all([
    db.collection("perfis").get(), db.collection("externos").get(), db.collection("salas").get(), db.collection("config").doc("aulas").get(),
  ]);
  const nomes = {}; perf.forEach((d) => { nomes[d.id] = d.data().nome || ""; }); ext.forEach((d) => { nomes[d.id] = d.data().nome || ""; });
  const sala = {}; salas.forEach((d) => { sala[d.id] = d.data().link || ""; });
  const geral = cfg.exists ? cfg.data().link_sala || "" : "";
  return { nomeDe: (u) => nomes[u] || "", linkDe: (u) => (u && sala[u]) || geral };
}
async function sincronizarAula(id, aula, ctx, cal) {
  const q = new URLSearchParams({ privateExtendedProperty: `ispeak=${id}`, showDeleted: "false", maxResults: "10" });
  const achados = (await gapi("GET", `/calendars/${encodeURIComponent(cal)}/events?${q}`))?.items || [];
  const quer = aula && aula.status !== "cancelada" && aula.hora && aula.data;
  if (!quer) { for (const g of achados) await gapi("DELETE", `/calendars/${encodeURIComponent(cal)}/events/${encodeURIComponent(g.id)}`); return achados.length ? "apagada" : "nada"; }
  const ev = R.eventoGoogle({ id, ...aula }, ctx.nomeDe, ctx.linkDe);
  const [g, ...repetidos] = achados;
  for (const x of repetidos) await gapi("DELETE", `/calendars/${encodeURIComponent(cal)}/events/${encodeURIComponent(x.id)}`);
  if (!g) { await gapi("POST", `/calendars/${encodeURIComponent(cal)}/events`, ev); return "criada"; }
  if (R.eventoDoGoogle(g) !== R.eventoChave(ev)) { await gapi("PUT", `/calendars/${encodeURIComponent(cal)}/events/${encodeURIComponent(g.id)}`, ev); return "mudada"; }
  return "igual";
}
const gcalAtivo = async () => !!process.env.GOOGLE_CLIENT_SECRET && !!(await privGcal().get()).data()?.refresh_token;

export const gcalAula = onDocumentWritten(comConta({ document: "agenda/{id}", maxInstances: 1 }), async (ev) => {
  if (!(await gcalAtivo())) return;
  try {
    const ctx = await contextoAgenda(); const cal = await agendaGoogle();
    const r = await sincronizarAula(ev.params.id, dados(ev.data.after), ctx, cal);
    logger.info(`Google Agenda: aula ${ev.params.id} ${r}`);
    await privGcal().set({ ultimo_ok: FieldValue.serverTimestamp(), erro: null }, { merge: true });
  } catch (err) { logger.error("Google Agenda: aula", ev.params.id, err.message); }
});

/** Uma vez por dia: confere a janela inteira (7 dias atrás → 60 à frente) e corrige o que tiver escapado. */
export const gcalDiario = onSchedule(comConta({ schedule: "every day 05:40", timeZone: "America/Sao_Paulo", maxInstances: 1 }), async () => {
  if (!(await gcalAtivo())) return;
  const hoje = hojeSP(), de = somarDias(hoje, -7), ate = somarDias(hoje, 60);
  const [s, ctx, cal] = await Promise.all([db.collection("agenda").where("data", ">=", de).where("data", "<=", ate).get(), contextoAgenda(), agendaGoogle()]);
  const q = new URLSearchParams({ timeMin: `${de}T00:00:00-03:00`, timeMax: `${ate}T23:59:59-03:00`, singleEvents: "true", maxResults: "2500", showDeleted: "false" });
  const noGoogle = (await gapi("GET", `/calendars/${encodeURIComponent(cal)}/events?${q}`))?.items || [];
  const ids = new Set(s.docs.map((d) => d.id));
  const n = { aulas: 0, sobras: 0 };
  for (const d of s.docs) { await sincronizarAula(d.id, d.data(), ctx, cal).catch((e) => logger.warn(d.id, e.message)); n.aulas++; }
  for (const g of noGoogle) {
    const dono = g.extendedProperties?.private?.ispeak;
    if (!dono || !ids.has(dono)) { const a = dono ? (await db.collection("agenda").doc(dono).get()).data() : null; if (!a) { await gapi("DELETE", `/calendars/${encodeURIComponent(cal)}/events/${encodeURIComponent(g.id)}`).catch(() => {}); n.sobras++; } }
  }
  await privGcal().set({ ultimo_ok: FieldValue.serverTimestamp(), erro: null }, { merge: true });
  logger.info("Google Agenda diário", n);
});

/** Teacher: liga o automático (troca o código do Google pela chave de renovação) e já sincroniza tudo. */
export const gcalConectar = onCall(comConta({ maxInstances: 1, timeoutSeconds: 120 }), async (req) => {
  await soTeacher(req, "Só a teacher conecta o Google Agenda.");
  const uid = req.auth.uid;
  if (!process.env.GOOGLE_CLIENT_SECRET) throw new HttpsError("failed-precondition", "Falta configurar a chave do Google no servidor.");
  const code = String(req.data?.code || "");
  const conferirSo = !code && (await gcalAtivo()); // sem código: só confere tudo (já conectado)
  if (!code && !conferirSo) throw new HttpsError("invalid-argument", "Código do Google ausente.");
  if (!conferirSo) {
  const r = await fetch(G_TOKEN, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: G_CLIENT, client_secret: process.env.GOOGLE_CLIENT_SECRET, redirect_uri: "postmessage", grant_type: "authorization_code" }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { logger.error("Google: trocar código", r.status, j); throw new HttpsError("failed-precondition", "O Google não aceitou a autorização. Tente de novo."); }
  if (!j.refresh_token) throw new HttpsError("failed-precondition", "O Google não liberou o acesso contínuo. Remova o acesso do ISpeak em myaccount.google.com/permissions e conecte de novo.");
  await privGcal().set({ refresh_token: j.refresh_token, conectado_em: FieldValue.serverTimestamp(), por: uid, erro: null });
  gAcesso = { v: j.access_token, exp: Date.now() + (j.expires_in || 3500) * 1000 };
  }
  // sincronização completa da janela
  const hoje = hojeSP(), de = somarDias(hoje, -7), ate = somarDias(hoje, 60);
  const [s, ctx, cal] = await Promise.all([db.collection("agenda").where("data", ">=", de).where("data", "<=", ate).get(), contextoAgenda(), agendaGoogle()]);
  let n = 0; for (const d of s.docs) { await sincronizarAula(d.id, d.data(), ctx, cal).catch(() => {}); n++; }
  return { ok: true, aulas: n };
});

/** Teacher: o automático está ligado? */
export const gcalStatus = onCall(comConta({ maxInstances: 2 }), async (req) => {
  if ((await db.collection("perfis").doc(req.auth?.uid || "-").get()).data()?.papel !== "professora") return { ativo: false };
  const p = (await privGcal().get()).data() || {};
  const iso = (t) => (t?.toDate ? t.toDate().toISOString() : null);
  return { ativo: !!p.refresh_token && !!process.env.GOOGLE_CLIENT_SECRET, configurado: !!process.env.GOOGLE_CLIENT_SECRET, ultimo_ok: iso(p.ultimo_ok), erro: p.erro || null };
});

// ---------- Confirmar pelo e-mail com um toque (sem login) ----------
// O link leva uma assinatura (HMAC) da aula + aluno; só quem recebeu o e-mail tem o link certo.
const BASE_LINKS = "https://tips.ispeakbyisabella.com.br";
let segredoCache = null;
async function segredo() {
  if (segredoCache) return segredoCache;
  const ref = db.collection("privado").doc("links");
  const d = await ref.get();
  if (d.exists && d.data().segredo) return (segredoCache = d.data().segredo);
  const novo = randomBytes(32).toString("hex");
  await ref.create({ segredo: novo, criado_em: FieldValue.serverTimestamp() }).catch(() => {});
  return (segredoCache = (await ref.get()).data().segredo);
}
const b64 = (x) => Buffer.from(x).toString("base64url");
async function assinar(dados) {
  const corpo = b64(JSON.stringify(dados));
  const sig = createHmac("sha256", await segredo()).update(corpo).digest("base64url").slice(0, 32);
  return `${corpo}.${sig}`;
}
async function conferir(token) {
  const [corpo, sig] = String(token || "").split(".");
  if (!corpo || !sig) return null;
  const certo = createHmac("sha256", await segredo()).update(corpo).digest("base64url").slice(0, 32);
  if (sig.length !== certo.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(certo))) return null;
  try { const d = JSON.parse(Buffer.from(corpo, "base64url").toString()); return d.x && d.x < Date.now() / 1000 ? null : d; } catch { return null; }
}
async function linksResposta(aula, uid) {
  const [y, m, dd] = aula.data.split("-").map(Number);
  const t = await assinar({ a: aula.id, u: uid, x: Math.floor(Date.UTC(y, m - 1, dd + 2) / 1000) }); // vale até 2 dias depois da aula
  return { sim: `${BASE_LINKS}/r/sim/${t}`, nao: `${BASE_LINKS}/r/nao/${t}` };
}

export const responder = onRequest(comConta({ maxInstances: 3, invoker: "public" }), async (req, res) => {
  const [, resp, token] = req.path.split("/").filter(Boolean).slice(-3);
  const pagina = (o, st = 200) => res.status(st).set("Cache-Control", "no-store").send(E.paginaResposta(o));
  const d = /^(sim|nao)$/.test(resp || "") ? await conferir(token) : null;
  if (!d) return pagina({ titulo: "Link expirado", texto: "Este link não vale mais. Abra o app para ver suas aulas.", botoes: [{ texto: "Abrir o app", url: E.SITE + "aluno-agenda.html" }] }, 400);
  const ref = db.collection("agenda").doc(d.a);
  const aula = (await ref.get()).data();
  if (!aula || !(aula.alunos || []).includes(d.u)) return pagina({ titulo: "Aula não encontrada", texto: "Ela pode ter sido remarcada. Veja suas próximas aulas no app.", botoes: [{ texto: "Abrir o app", url: E.SITE + "aluno-agenda.html" }] }, 404);
  const quando = `${E.diaLongo(aula.data)} às ${aula.hora}`;
  if (aula.status !== "agendada") return pagina({ titulo: aula.status === "cancelada" ? "Aula cancelada" : "Aula já registrada", texto: `A aula de ${E.diaLongo(aula.data)} às ${aula.hora} já foi ${aula.status === "cancelada" ? "cancelada" : "registrada"}.`, botoes: [{ texto: "Ver minhas aulas", url: E.SITE + "aluno-agenda.html" }] });
  const valor = resp === "sim" ? "confirmada" : "remarcar";
  await ref.update({ [`confirmacoes.${d.u}`]: valor });
  const outro = `${BASE_LINKS}/r/${resp === "sim" ? "nao" : "sim"}/${token}`;
  return resp === "sim"
    ? pagina({ titulo: "Presença confirmada ✓", texto: `Obrigado! Sua aula de <b>${quando}</b> está confirmada. Até lá!`, botoes: [{ texto: "Abrir o app", url: E.SITE + "aluno-agenda.html" }, { texto: "Na verdade, preciso remarcar", url: outro }] })
    : pagina({ titulo: "Pedido de remarcação enviado", texto: `Avisamos a Teacher Isabella que você não vai conseguir ir à aula de <b>${quando}</b>. Ela vai combinar outro horário com você.`, botoes: [{ texto: "Abrir o app", url: E.SITE + "aluno-agenda.html" }, { texto: "Consigo ir, confirmar presença", url: outro }] });
});

// a teacher fica sabendo na hora de cada confirmação ou pedido de remarcar (pelo e-mail ou pelo app)
export const avisoConfirmacao = onDocumentUpdated(comConta({ document: "agenda/{id}" }), async (ev) => {
  const antes = dados(ev.data.before)?.confirmacoes || {}, depois = dados(ev.data.after)?.confirmacoes || {};
  const a = dados(ev.data.after); if (!a) return;
  const { teacher, nomes } = await pessoas(); if (!teacher) return;
  const mudou = Object.keys(depois).filter((u) => depois[u] !== antes[u]);
  const quando = `${E.diaLongo(a.data)} às ${a.hora}`;
  await enviar(mudou.map((u) => ({
    para: [teacher],
    title: depois[u] === "confirmada" ? `✅ ${String(nomes[u] || "Aluno").split(" ")[0]} confirmou a aula` : `🔁 ${String(nomes[u] || "Aluno").split(" ")[0]} pediu para remarcar`,
    body: quando, url: `prof-agenda.html?item=${encodeURIComponent(ev.params.id)}&dia=${a.data}`, tag: `conf-${ev.params.id}-${u}`,
  })));
});
