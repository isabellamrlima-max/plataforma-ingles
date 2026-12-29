// Testa as regras do Firestore no emulador (dados fictícios; não toca no banco de verdade).
import { test, before, after, beforeEach } from "node:test";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails as nega, assertSucceeds as deixa } from "@firebase/rules-unit-testing";
import { doc, getDoc, getDocs, setDoc, updateDoc, addDoc, deleteDoc, collection, query, where, writeBatch, serverTimestamp as agora } from "firebase/firestore";

let env;
const db = (uid, email) => env.authenticatedContext(uid, { email: email || `${uid}@ex.com` }).firestore();
before(async () => { env = await initializeTestEnvironment({ projectId: "demo-ispeak", firestore: { rules: readFileSync("firestore.rules", "utf8") } }); });
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const f = c.firestore(), s = (p, d) => setDoc(doc(f, p), d);
    await s("perfis/prof", { papel: "professora", nome: "Isabella", email: "prof@ex.com" });
    await s("perfis/ana", { papel: "aluno", nome: "Ana", nivel: null, convite: "c-ana", email: "ana@ex.com" });
    await s("perfis/bia", { papel: "aluno", nome: "Bia", nivel: null, convite: "c-bia", email: "bia@ex.com" });
    await s("convites/c-ana", { papel: "aluno", email: "ana@ex.com", uid: "ana", usado_em: new Date(), cobranca: "mensal", mensal_valor: 280, mensal_dia: 10, mensal_aulas: 4, mensal_inicio: "2026-12" });
    await s("convites/c-bia", { papel: "aluno", email: "bia@ex.com", uid: "bia", usado_em: new Date() });
    await s("convites/c-novo", { papel: "aluno", email: "novo@ex.com", data_nascimento: "2001-01-01", nivel: null, usado_em: null });
    for (const p of ["materiais/m", "materiais/m/paginas/p001", "comunidade/ana", "comentarios/k", "reacoes/t", "config/pix", "config/aulas", "imagens/i", "audios/a", "audios/a/partes/0"]) await s(p, { x: 1, reacoes: {} });
    await s("posts/t", { publicado: true, titulo: "Tip" });
    await s("posts/r", { publicado: false, titulo: "Rascunho" });
  });
});

const COMUM = ["materiais/m", "materiais/m/paginas/p001", "comunidade/ana", "comentarios/k", "reacoes/t", "posts/t", "config/pix", "config/aulas", "imagens/i", "audios/a", "audios/a/partes/0"];
test("aluno e teacher leem o que é comum", async () => {
  for (const u of ["ana", "prof"]) for (const p of COMUM) await deixa(getDoc(doc(db(u), p)));
  const f = db("ana");
  for (const c of ["materiais", "materiais/m/paginas", "comunidade", "comentarios"]) await deixa(getDocs(collection(f, c)));
  await deixa(getDocs(query(collection(f, "posts"), where("publicado", "==", true))));
});
test("login sem perfil (excluído ou de fora) não lê nada", async () => {
  const f = db("fora");
  for (const p of COMUM) await nega(getDoc(doc(f, p)));
  for (const c of ["materiais", "materiais/m/paginas", "comunidade", "comentarios"]) await nega(getDocs(collection(f, c)));
  await nega(getDocs(query(collection(f, "posts"), where("publicado", "==", true))));
  await nega(addDoc(collection(f, "acessos"), { uid: "fora", em: agora(), aparelho: "celular", app: false }));
});
test("sem login: nada", async () => { const f = env.unauthenticatedContext().firestore(); for (const p of COMUM) await nega(getDoc(doc(f, p))); });
test("rascunho de Tip continua escondido do aluno", async () => { await nega(getDoc(doc(db("ana"), "posts/r"))); });
test("primeiro acesso continua funcionando", async () => {
  const f = db("novo");
  await deixa(getDoc(doc(f, "convites/c-novo")));
  await deixa(getDoc(doc(f, "usuarios/novinho")));
  const b = writeBatch(f);
  b.set(doc(f, "usuarios/novinho"), { uid: "novo" });
  b.set(doc(f, "perfis/novo"), { email: "novo@ex.com", nome: "Novo", usuario: "novinho", telefone: null, data_nascimento: "2001-01-01", papel: "aluno", nivel: null, avatar_url: null, convite: "c-novo", criado_em: agora() });
  b.update(doc(f, "convites/c-novo"), { usado_em: agora(), uid: "novo" });
  await deixa(b.commit());
  await deixa(getDoc(doc(f, "materiais/m")));
});
test("aluno comenta, reage e registra o acesso", async () => {
  const f = db("ana");
  await deixa(addDoc(collection(f, "comentarios"), { post: "t", autor: "ana", autor_nome: "Ana", texto: "oi", mencoes: [], para: [], reacoes: {}, criado_em: agora() }));
  await deixa(setDoc(doc(f, "reacoes/t"), { reacoes: { ana: { e: "👏", em: agora() } } }, { merge: true }));
  await deixa(addDoc(collection(f, "acessos"), { uid: "ana", em: agora(), aparelho: "celular", app: true }));
});
const aviso = (uid, valor, mais = {}) => ({ aluno: uid, mes: "2026-12", valor, pago: false, aviso_pagamento: agora(), ...mais });
test("mensalidade: 'já paguei' só com o valor do plano", async () => {
  const r = doc(db("ana"), "mensalidades/ana_2026-12");
  await nega(setDoc(r, aviso("ana", 1)));
  await nega(setDoc(r, aviso("ana", 280, { pago: true })));
  await deixa(setDoc(r, aviso("ana", 280)));
  await deixa(setDoc(r, aviso("ana", 280)));
  await nega(setDoc(r, aviso("ana", 5)));
});
test("mensalidade: valor que a teacher já gravou no mês também vale", async () => {
  await deixa(setDoc(doc(db("prof"), "mensalidades/ana_2026-12"), { aluno: "ana", mes: "2026-12", valor: 250, pago: false, pago_em: null, aviso_pagamento: null }));
  await deixa(setDoc(doc(db("ana"), "mensalidades/ana_2026-12"), aviso("ana", 250)));
  await nega(setDoc(doc(db("ana"), "mensalidades/ana_2026-12"), aviso("ana", 100)));
});
test("mensalidade: aluno sem plano mensal ou mexendo na de outro é recusado", async () => {
  await nega(setDoc(doc(db("bia"), "mensalidades/bia_2026-12"), aviso("bia", 1)));
  await nega(setDoc(doc(db("bia"), "mensalidades/ana_2026-12"), aviso("ana", 280)));
});
test("teacher marca como pago com qualquer valor", async () => {
  await deixa(setDoc(doc(db("prof"), "mensalidades/ana_2026-12"), { aluno: "ana", mes: "2026-12", valor: 200, pago: true, pago_em: agora(), aviso_pagamento: null }));
});
test("sair de todos os aparelhos: login antigo da teacher perde o acesso na hora; o novo entra", async () => {
  await env.withSecurityRulesDisabled((c) => updateDoc(doc(c.firestore(), "perfis/prof"), { sessoes_desde: 1000 }));
  const com = (t) => env.authenticatedContext("prof", { email: "prof@ex.com", auth_time: t }).firestore();
  await nega(getDoc(doc(com(999), "perfis/ana"))); await deixa(getDoc(doc(com(1000), "perfis/ana")));
  await nega(updateDoc(doc(com(1000), "perfis/prof"), { sessoes_desde: 0 }));       // nem ela muda pelo app
  await nega(getDoc(doc(com(1000), "seguranca/prof")));                               // lista só no servidor
});
test("documentos da aula: só a teacher liga (até 10); o aluno da aula lê, não mexe", async () => {
  const aula = { data: "2026-12-30", hora: "10:00", duracao: 60, alunos: ["ana"], local: "", obs: "", tema: "", status: "agendada", conteudo_id: null, origem: null, confirmacoes: {} };
  const r = (u) => doc(db(u), "agenda/g");
  await deixa(setDoc(r("prof"), aula));                                        // aula antiga, sem o campo
  await deixa(updateDoc(r("prof"), { documentos: ["m"] }));
  await deixa(updateDoc(r("prof"), { obs: "oi" }));
  await deixa(getDoc(r("ana"))); await nega(getDoc(r("bia")));
  await nega(updateDoc(r("ana"), { documentos: [] }));
  await deixa(updateDoc(r("ana"), { confirmacoes: { ana: "confirmada" } }));   // confirmar continua funcionando
  await nega(updateDoc(r("prof"), { documentos: "m" }));
  await nega(updateDoc(r("prof"), { documentos: Array(11).fill("m") }));
});
test("áudio pelo conteúdo: guardado não é regravado; pedaço que sobrou de envio interrompido é trocado", async () => {
  const f = db("prof"), p = doc(f, "audios/novo/partes/0");
  await deixa(getDoc(doc(f, "audios/novo")));                 // ainda não existe: a teacher pode perguntar
  await deixa(setDoc(p, { d: "x" }));
  await nega(setDoc(p, { d: "x" }));
  await deixa(deleteDoc(p)); await deixa(setDoc(p, { d: "x" }));
  await nega(setDoc(doc(db("ana"), "audios/novo/partes/1"), { d: "x" }));
});
