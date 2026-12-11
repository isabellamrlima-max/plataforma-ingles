// ============================================================
// AULAS DADAS (Conteúdos) — registro de cada aula: tema, data,
// alunos presentes e observações. Coleção aulas/<id>.
// A professora vê e edita todas; cada aluno vê só as aulas dele.
// ============================================================
import { DEMO, store } from "./core.js";
import { fb, iso } from "./firebase.js";

const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36));
const ordenar = (l) => l.sort((a, b) => b.data.localeCompare(a.data) || String(b.criado_em).localeCompare(String(a.criado_em)));

// ---------- Modo demonstração ----------
const KEY = "demo_aulas_v1";
const hoje = () => new Date().toISOString().slice(0, 10);
const demoSeed = () => [
  { id: "a1", tema: "Simple Present – affirmative and negative", data: hoje(), alunos: ["demo-aluno", "demo-pedro"], observacoes: "Revisar he/she/it + s.", criado_em: new Date().toISOString() },
  { id: "a2", tema: "Verb To Be", data: "2026-11-27", alunos: ["demo-aluno"], observacoes: "", criado_em: "2026-11-27T12:00:00Z" },
];
const demoList = () => { try { return JSON.parse(store.get(KEY)) || demoSeed(); } catch { return demoSeed(); } };
const demoSave = (l) => store.set(KEY, JSON.stringify(l));

const daBase = (d) => {
  const a = d.data();
  return { id: d.id, tema: a.tema, data: a.data, alunos: a.alunos || [], observacoes: a.observacoes || "", homeworks: a.homeworks || [],
    homeworks_em: Object.fromEntries(Object.entries(a.homeworks_em || {}).map(([k, v]) => [k, iso(v)])), criado_em: iso(a.criado_em) };
};

/** Professora: todas as aulas, da mais recente para a mais antiga. */
export async function listarAulas() {
  if (DEMO) return ordenar(demoList());
  const { fs, F } = await fb();
  const snap = await F.getDocs(F.collection(fs, "aulas"));
  return ordenar(snap.docs.map(daBase));
}

/** Professora: cria ou atualiza uma aula. Devolve o id. */
/** homeworks: exercícios do banco ligados à aula, [{ id, titulo }] (o aluno abre direto). */
export async function salvarAula({ id, tema, data, alunos, observacoes, homeworks = [] }) {
  const hws = homeworks.filter((h) => h?.id).slice(0, 10).map((h) => ({ id: String(h.id), titulo: String(h.titulo || "").slice(0, 200) }));
  const dados = { tema: tema.trim(), data, alunos: [...new Set(alunos)], observacoes: (observacoes || "").trim(), homeworks: hws };
  if (DEMO) {
    const l = demoList();
    const i = l.findIndex((x) => x.id === id);
    const novo = i >= 0 ? id : uuid();
    if (i >= 0) l[i] = { ...l[i], ...dados };
    else l.unshift({ id: novo, ...dados, criado_em: new Date().toISOString() });
    demoSave(l);
    return novo;
  }
  const { fs, F } = await fb();
  // hora em que cada homework entrou na aula: o sininho do aluno avisa a cada inclusão
  // (os que já estavam guardam a hora antiga; os novos ganham a hora de agora)
  if (id) {
    let antes = {}, antigos = [];
    try { const d = await F.getDoc(F.doc(fs, "aulas", id)); antes = d.data()?.homeworks_em || {}; antigos = (d.data()?.homeworks || []).map((h) => h.id); } catch {}
    const homeworks_em = Object.fromEntries(hws.map((h) => [h.id, antes[h.id] || (antigos.includes(h.id) ? null : F.serverTimestamp())]).filter(([, v]) => v));
    await F.updateDoc(F.doc(fs, "aulas", id), { ...dados, homeworks_em, atualizado_em: F.serverTimestamp() });
    return id;
  }
  const homeworks_em = Object.fromEntries(hws.map((h) => [h.id, F.serverTimestamp()]));
  const ref = await F.addDoc(F.collection(fs, "aulas"), { ...dados, homeworks_em, criado_em: F.serverTimestamp(), atualizado_em: F.serverTimestamp() });
  return ref.id;
}

export async function excluirAula(id) {
  if (DEMO) return demoSave(demoList().filter((x) => x.id !== id));
  const { fs, F } = await fb();
  await F.deleteDoc(F.doc(fs, "aulas", id));
}

/** Aluno: só as aulas em que ele foi incluído. */
export async function minhasAulas(uid) {
  if (DEMO) return ordenar(demoList().filter((a) => a.alunos.includes(uid)));
  const { fs, F } = await fb();
  const snap = await F.getDocs(F.query(F.collection(fs, "aulas"), F.where("alunos", "array-contains", uid)));
  return ordenar(snap.docs.map(daBase));
}
