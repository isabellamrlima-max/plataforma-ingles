// ============================================================
// AULAS DADAS (Conteúdos) — registro de cada aula: tema, data,
// alunos presentes e observações. Coleção aulas/<id>.
// A professora vê e edita todas; cada aluno vê só as aulas dele.
// ============================================================
import { DEMO, store } from "./core.js";
import { fb, iso } from "./firebase.js";
import { listaComCopia, tirarDaCopia } from "./copia-local.js";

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
  return { id: d.id, tema: a.tema, data: a.data, alunos: a.alunos || [], observacoes: a.observacoes || "", homeworks: a.homeworks || [], planejada: !!a.planejada,
    homeworks_em: Object.fromEntries(Object.entries(a.homeworks_em || {}).map(([k, v]) => [k, iso(v)])), criado_em: iso(a.criado_em) };
};

/** Professora: todas as aulas, da mais recente para a mais antiga. */
export async function listarAulas() {
  if (DEMO) return ordenar(demoList());
  return ordenar(await listaComCopia("aulas", daBase));
}

/** Professora: cria ou atualiza uma aula. Devolve o id. */
/** homeworks: exercícios do banco ligados à aula, [{ id, titulo }] (o aluno abre direto). */
/** planejada: tema adiantado de uma aula que ainda vai acontecer — o aluno só vê (e é avisado) quando a aula for dada. */
export async function salvarAula({ id, tema, data, alunos, observacoes, homeworks = [], planejada = false }) {
  const hws = homeworks.filter((h) => h?.id).slice(0, 10).map((h) => ({ id: String(h.id), titulo: String(h.titulo || "").slice(0, 200) }));
  const dados = { tema: tema.trim(), data, alunos: [...new Set(alunos)], observacoes: (observacoes || "").trim(), homeworks: hws, planejada: !!planejada };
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
    try {
      const d = await F.getDoc(F.doc(fs, "aulas", id));
      // aula que era só planejamento: ao ser dada, todos os homeworks contam como novos
      if (!d.data()?.planejada) { antes = d.data()?.homeworks_em || {}; antigos = (d.data()?.homeworks || []).map((h) => h.id); }
    } catch {}
    const homeworks_em = planejada ? {} : Object.fromEntries(hws.map((h) => [h.id, antes[h.id] || (antigos.includes(h.id) ? null : F.serverTimestamp())]).filter(([, v]) => v));
    await F.updateDoc(F.doc(fs, "aulas", id), { ...dados, homeworks_em, atualizado_em: F.serverTimestamp() });
    return id;
  }
  const homeworks_em = planejada ? {} : Object.fromEntries(hws.map((h) => [h.id, F.serverTimestamp()]));
  const ref = await F.addDoc(F.collection(fs, "aulas"), { ...dados, homeworks_em, criado_em: F.serverTimestamp(), atualizado_em: F.serverTimestamp() });
  return ref.id;
}

export async function excluirAula(id) {
  if (DEMO) return demoSave(demoList().filter((x) => x.id !== id));
  const { fs, F } = await fb();
  await F.deleteDoc(F.doc(fs, "aulas", id));
  await tirarDaCopia("aulas", id);
}

/** Aluno: só as aulas em que ele foi incluído. */
export async function minhasAulas(uid) {
  if (DEMO) return ordenar(demoList().filter((a) => a.alunos.includes(uid) && !a.planejada));
  const { fs, F } = await fb();
  const snap = await F.getDocs(F.query(F.collection(fs, "aulas"), F.where("alunos", "array-contains", uid)));
  return ordenar(snap.docs.map(daBase).filter((a) => !a.planejada)); // planejamento da teacher: só depois da aula
}

/** A aula planejada foi dada: o aluno passa a ver o tema e os homeworks (e é avisado deles). */
export async function liberarPlanejamento(id) {
  if (!id) return;
  if (DEMO) { const l = demoList(); const a = l.find((x) => x.id === id); if (a?.planejada) { a.planejada = false; demoSave(l); } return; }
  const { fs, F } = await fb();
  const d = await F.getDoc(F.doc(fs, "aulas", id));
  if (!d.exists() || !d.data().planejada) return;
  const homeworks_em = Object.fromEntries((d.data().homeworks || []).map((h) => [h.id, F.serverTimestamp()]));
  await F.updateDoc(F.doc(fs, "aulas", id), { planejada: false, homeworks_em, atualizado_em: F.serverTimestamp() });
}
