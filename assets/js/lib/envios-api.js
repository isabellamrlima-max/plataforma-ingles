// ============================================================
// ENVIAR HOMEWORK — homework mandado direto para o aluno, sem depender de aula
// (ex.: aluna não pôde vir e a aula vai ser remarcada).
//
// envios/<id>:    { alunos [uids], homeworks [{id, titulo}], mensagem, prazo (AAAA-MM-DD ou null),
//                   agenda (aula da agenda ou null), dispensados [ "uid:hw" ], criado_em }
// liberados/<uid>: { hws [ids] } — homeworks que o aluno pode abrir mesmo sendo de outro nível
// Feito = o aluno entregou aquele homework depois do envio.
// ============================================================
import { DEMO, store } from "./core.js";
import { fb, iso } from "./firebase.js";

const KEY = "demo_envios_v1";
const demoList = () => { try { return JSON.parse(store.get(KEY)) || []; } catch { return []; } };
const demoSave = (l) => store.set(KEY, JSON.stringify(l));

const daBase = (d) => {
  const e = d.data();
  return { id: d.id, alunos: e.alunos || [], homeworks: e.homeworks || [], mensagem: e.mensagem || "", prazo: e.prazo || null,
    agenda: e.agenda || null, dispensados: e.dispensados || [], criado_em: iso(e.criado_em) || new Date().toISOString() };
};
const recentes = (l) => l.sort((a, b) => b.criado_em.localeCompare(a.criado_em));

/** Professora: envia um ou mais homeworks para um ou mais alunos. */
export async function enviarHomework({ alunos, homeworks, mensagem = "", prazo = null, agenda = null }) {
  const hws = homeworks.filter((h) => h?.id).slice(0, 10).map((h) => ({ id: String(h.id), titulo: String(h.titulo || "").slice(0, 200) }));
  const quem = [...new Set(alunos)].slice(0, 200);
  if (!quem.length) throw new Error("Escolha pelo menos um aluno.");
  if (!hws.length) throw new Error("Escolha pelo menos um homework.");
  const dados = { alunos: quem, homeworks: hws, mensagem: String(mensagem || "").trim().slice(0, 500), prazo: prazo || null, agenda: agenda || null, dispensados: [] };
  if (DEMO) { const l = demoList(); const id = Math.random().toString(36).slice(2, 10); l.push({ id, ...dados, criado_em: new Date().toISOString() }); demoSave(l); return id; }
  const { fs, F } = await fb();
  const b = F.writeBatch(fs);
  const ref = F.doc(F.collection(fs, "envios"));
  b.set(ref, { ...dados, criado_em: F.serverTimestamp() });
  // libera para o aluno abrir (mesmo que seja de outro nível)
  for (const u of quem) b.set(F.doc(fs, "liberados", u), { hws: F.arrayUnion(...hws.map((h) => h.id)) }, { merge: true });
  await b.commit();
  return ref.id;
}

/** Professora: todos os envios (opcional: de um aluno). */
export async function listarEnvios(uid = null) {
  if (DEMO) return recentes(demoList().filter((e) => !uid || e.alunos.includes(uid)));
  const { fs, F } = await fb();
  const q = uid ? F.query(F.collection(fs, "envios"), F.where("alunos", "array-contains", uid)) : F.collection(fs, "envios");
  return recentes((await F.getDocs(q)).docs.map(daBase));
}

/** Aluno: o que a teacher mandou para ele. */
export async function meusEnvios(uid) { return listarEnvios(uid); }

export async function excluirEnvio(id) {
  if (DEMO) return demoSave(demoList().filter((e) => e.id !== id));
  const { fs, F } = await fb();
  await F.deleteDoc(F.doc(fs, "envios", id));
}

/** Professora: tira das pendências (o aluno não vai fazer, ou já resolveram de outro jeito). */
export async function dispensar(envioId, uid, hw) {
  if (DEMO) return;
  const { fs, F } = await fb();
  await F.updateDoc(F.doc(fs, "envios", envioId), { dispensados: F.arrayUnion(`${uid}:${hw}`) });
}

/** Professora: entregas de cada aluno+homework (para saber se fez depois do envio). { "uid:hw": [datas iso] } */
export async function entregasPorAlunoHw(uids = null) {
  if (DEMO) return {};
  const { fs, F } = await fb();
  const snap = await F.getDocs(uids?.length === 1
    ? F.query(F.collection(fs, "entregas"), F.where("aluno", "==", uids[0]))
    : F.collection(fs, "entregas"));
  const out = {};
  for (const d of snap.docs) {
    const e = d.data();
    (out[`${e.aluno}:${e.hw}`] ||= []).push({ em: iso(e.enviado_em), nota: e.nota_professora ?? e.nota ?? null, id: d.id });
  }
  return out;
}

/** Situação de um homework enviado para um aluno: "feito" | "atrasado" | "pendente" | "dispensado". */
export function situacao(envio, uid, hwId, entregas, hoje) {
  if (envio.dispensados.includes(`${uid}:${hwId}`)) return { st: "dispensado" };
  const feita = (entregas[`${uid}:${hwId}`] || []).filter((x) => x.em && x.em >= envio.criado_em).sort((a, b) => b.em.localeCompare(a.em))[0];
  if (feita) return { st: "feito", em: feita.em, nota: feita.nota };
  if (envio.prazo && envio.prazo < hoje) return { st: "atrasado" };
  return { st: "pendente" };
}
