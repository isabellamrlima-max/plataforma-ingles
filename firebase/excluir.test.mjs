// Testa a exclusão completa de aluno no emulador (dados fictícios; login simulado).
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue as FV } from "firebase-admin/firestore";
import { excluirPorCompleto } from "../functions/excluir.js";

initializeApp({ projectId: "demo-excluir" });
const db = getFirestore();
let logins;
const auth = { async deleteUser(u) { if (!logins.delete(u)) { const e = new Error("x"); e.code = "auth/user-not-found"; throw e; } } };
const tudo = async () => {
  const r = {};
  const anda = async (cols) => { for (const c of cols) for (const ref of await c.listDocuments()) { const d = await ref.get(); if (d.exists) r[ref.path] = d.data(); await anda(await ref.listCollections()); } };
  await anda(await db.listCollections()); return r;
};
beforeEach(async () => {
  for (const c of await db.listCollections()) await db.recursiveDelete(c);
  logins = new Set(["ana", "bia", "prof"]);
  const s = (p, d) => db.doc(p).set(d);
  await s("perfis/prof", { papel: "professora", nome: "Isabella" });
  for (const u of ["ana", "bia"]) {
    await s(`perfis/${u}`, { papel: "aluno", nome: u, convite: `c-${u}` });
    await s(`convites/c-${u}`, { papel: "aluno", uid: u });
    for (const c of ["entregas", "resultados", "rascunhos", "pacotes", "mensalidades", "emails"]) await s(`${c}/x-${u}`, { aluno: u });
    await s(`acessos/x-${u}`, { uid: u }); await s(`usuarios/nick${u}`, { uid: u });
    for (const c of ["comunidade", "push", "liberados", "rotinas", "salas", "lembretes"]) await s(`${c}/${u}`, { nome: u });
    await s(`agenda/so-${u}`, { alunos: [u] });
    await s(`folhas/f-${u}`, { aluno: u }); await s(`folhas/f-${u}/estado/p1`, { n: 1 }); await s(`folhas/f-${u}/presenca/video`, { k: "1:0" });
  }
  await s("agenda/grupo", { alunos: ["ana", "bia"], confirmacoes: { ana: "confirmada", bia: "remarcar" } });
  await s("envios/grupo", { alunos: ["ana", "bia"], dispensados: ["ana:h1", "bia:h1"] });
  await s("comentarios/k1", { autor: "ana", autor_nome: "Ana", texto: "sozinho", reacoes: {} });
  await s("comentarios/k2", { autor: "ana", autor_nome: "Ana", texto: "com resposta", mencoes: ["bia"], para: ["bia"], reacoes: { bia: { e: "👍" } } });
  await s("comentarios/k3", { autor: "bia", autor_nome: "Bia", texto: "respondi", resposta_a: "k2", resposta_para: "ana", mencoes: ["ana"], para: ["ana", "prof"], reacoes: { ana: { e: "👏" }, prof: { e: "👍" } } });
  await s("reacoes/t", { reacoes: { ana: { e: "👏" }, bia: { e: "👍" } } });
  await s("config/aniversarios", { dispensados: { ana: "2026", bia: "2026" } });
  await s("folhas/f-ana/imagens/i", { src: "x" });
});

test("não sobra nada do aluno: nem no banco, nem o login", async () => {
  await excluirPorCompleto({ db, auth, FV, uid: "ana" });
  const d = await tudo();
  assert.deepEqual(Object.entries(d).filter(([p, v]) => /\bana\b|nickana/i.test(p + JSON.stringify(v))), []);
  assert.deepEqual([...logins].sort(), ["bia", "prof"]);
});
test("não mexe em mais ninguém", async () => {
  const antes = await tudo();
  await excluirPorCompleto({ db, auth, FV, uid: "ana" });
  const d = await tudo();
  for (const p of Object.keys(antes).filter((x) => /bia/.test(x) || x === "perfis/prof")) assert.deepEqual(d[p], antes[p], p);
  assert.deepEqual(d["agenda/grupo"], { alunos: ["bia"], confirmacoes: { bia: "remarcar" } });
  assert.deepEqual(d["envios/grupo"], { alunos: ["bia"], dispensados: ["bia:h1"] });
  assert.equal(d["comentarios/k2"].texto, "Comentário removido.");
  assert.equal(d["comentarios/k3"].texto, "respondi");
  assert.deepEqual(d["comentarios/k3"].reacoes, { prof: { e: "👍" } });
  assert.deepEqual(d["reacoes/t"].reacoes, { bia: { e: "👍" } });
});
test("a teacher nunca pode ser excluída", async () => {
  await assert.rejects(excluirPorCompleto({ db, auth, FV, uid: "prof" }), /nao-e-aluno/);
  assert.ok(logins.has("prof") && (await db.doc("perfis/prof").get()).exists);
});
test("se o login falhar, o perfil fica e dá para repetir", async () => {
  const ruim = { deleteUser: async () => { throw new Error("rede"); } };
  await assert.rejects(excluirPorCompleto({ db, auth: ruim, FV, uid: "ana" }), /rede/);
  assert.ok((await db.doc("perfis/ana").get()).exists);
  await excluirPorCompleto({ db, auth, FV, uid: "ana" });
  await excluirPorCompleto({ db, auth, FV, uid: "ana" }); // repetir não quebra
  assert.ok(!(await db.doc("perfis/ana").get()).exists && !logins.has("ana"));
});
