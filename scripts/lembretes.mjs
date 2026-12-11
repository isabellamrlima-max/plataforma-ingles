// ============================================================
// LEMBRETES DE PAGAMENTO — roda todo dia no GitHub (workflow "Lembretes").
// Confere quem está com pagamento em aberto e manda um aviso no celular
// (para quem ativou os avisos no app). No máximo um aviso a cada 3 dias por aluno.
// Precisa do segredo FIREBASE_SERVICE_ACCOUNT no GitHub (chave da conta de serviço).
// ============================================================
import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";

const SITE = "https://ispeakbyisabella.com.br/";
const INTERVALO_DIAS = 3;
const TESTE = process.env.SO_TESTAR === "1";          // só mostra quem receberia, sem enviar

const conta = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || "{}");
if (!conta.project_id) { console.error("Falta o segredo FIREBASE_SERVICE_ACCOUNT."); process.exit(1); }
initializeApp({ credential: cert(conta) });
const db = getFirestore();
const fcm = getMessaging();

// hoje no fuso de São Paulo
const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const pad = (n) => String(n).padStart(2, "0");
const somarMes = (m, n) => { const [y, mm] = m.split("-").map(Number); const d = new Date(y, mm - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const ultimoDia = (m) => { const [y, mm] = m.split("-").map(Number); return new Date(y, mm, 0).getDate(); };
const vencimento = (m, dia) => `${m}-${pad(Math.min(Number(dia) || 10, ultimoDia(m)))}`;
const nomeMes = (m) => { const [y, mm] = m.split("-").map(Number); return new Date(y, mm - 1, 1).toLocaleDateString("pt-BR", { month: "long" }); };

const [convites, mensalidades, pacotes, aparelhos] = await Promise.all(
  ["convites", "mensalidades", "pacotes", "push"].map((c) => db.collection(c).get()));

const planoDe = new Map();          // uid -> convite com plano
convites.forEach((d) => { const c = d.data(); if (c.uid) planoDe.set(c.uid, c); });
const pagos = new Map();            // uid -> { mes: registro }
mensalidades.forEach((d) => { const m = d.data(); if (!pagos.has(m.aluno)) pagos.set(m.aluno, {}); pagos.get(m.aluno)[m.mes] = m; });
const pacotesDe = new Map();
pacotes.forEach((d) => { const p = d.data(); if (!pacotesDe.has(p.aluno)) pacotesDe.set(p.aluno, []); pacotesDe.get(p.aluno).push(p); });

/** Mensagem de pendência do aluno, ou null se está em dia. */
function pendencia(uid) {
  const c = planoDe.get(uid);
  if (c?.cobranca === "mensal") {
    const atual = hoje.slice(0, 7), regs = pagos.get(uid) || {};
    const abertas = [];
    for (let m = c.mensal_inicio || atual; m <= atual; m = somarMes(m, 1)) {
      const r = regs[m];
      if (hoje > vencimento(m, c.mensal_dia) && !r?.pago && !r?.aviso_pagamento) abertas.push(m);
    }
    if (!abertas.length) return null;
    return {
      title: "Mensalidade em aberto",
      body: abertas.length === 1
        ? `Sua mensalidade de ${nomeMes(abertas[0])} está em aberto. Toque para pagar com Pix.`
        : `Você tem ${abertas.length} mensalidades em aberto. Toque para ver e pagar com Pix.`,
    };
  }
  const naoPagos = (pacotesDe.get(uid) || []).filter((p) => !p.pago && !p.aviso_pagamento);
  if (!naoPagos.length) return null;
  return { title: "Pagamento do pacote pendente", body: "O pagamento do seu pacote de aulas está pendente. Toque para pagar com Pix." };
}

let enviados = 0;
for (const doc of aparelhos.docs) {
  const uid = doc.id, a = doc.data();
  const tokens = (a.tokens || []).filter(Boolean);
  if (!tokens.length) continue;
  const msg = pendencia(uid);
  if (!msg) continue;
  const ultimo = a.ultimo_aviso?.toDate?.();
  if (ultimo && Date.now() - ultimo.getTime() < INTERVALO_DIAS * 86400000 - 3600000) continue;
  console.log(`${TESTE ? "[teste] " : ""}${uid}: ${msg.body}`);
  if (TESTE) continue;
  const r = await fcm.sendEachForMulticast({
    tokens,
    data: { title: msg.title, body: msg.body, url: "aluno-financeiro.html", tag: "pagamento" },
    webpush: { headers: { Urgency: "high", TTL: "86400" }, fcmOptions: { link: SITE + "aluno-financeiro.html" } },
  });
  // aparelhos que não existem mais saem da lista
  const mortos = r.responses.map((x, i) => (!x.success && /registration-token-not-registered|invalid-registration-token/.test(x.error?.code || "") ? tokens[i] : null)).filter(Boolean);
  await doc.ref.update({
    ultimo_aviso: FieldValue.serverTimestamp(),
    ...(mortos.length ? { tokens: FieldValue.arrayRemove(...mortos) } : {}),
  });
  enviados += r.successCount;
}
console.log(`Pronto: ${enviados} aviso(s) enviado(s) em ${hoje}.`);
