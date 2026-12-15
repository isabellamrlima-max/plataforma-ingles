// ============================================================
// SERVIDOR DO ISPEAK (Cloud Functions, plano Blaze)
// - Avisos no celular na hora para tudo que aparece no sininho.
// - Corte automático: se o gasto do mês passar do orçamento, desliga o faturamento.
// Publicado pelo GitHub (workflow "Funções"); as regras de quem avisar estão em avisos.js.
// ============================================================
import { setGlobalOptions, logger } from "firebase-functions";
import { onDocumentWritten, onDocumentCreated, onDocumentUpdated } from "firebase-functions/firestore";
import { onMessagePublished } from "firebase-functions/pubsub";
import { onCall, HttpsError } from "firebase-functions/https";
import { getAuth } from "firebase-admin/auth";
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
