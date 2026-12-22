// Aparelhos da teacher e "Sair de todos os aparelhos", no emulador (login simulado).
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import * as S from "../functions/seguranca.js";
initializeApp({ projectId: "demo-seguranca" });
const db = getFirestore(), A = "a".repeat(32), B = "b".repeat(32), C = "c".repeat(32);
let emails; const depois = S.INICIO + 100;
const reg = (id, authTime = depois) => S.registrarAparelho({ db, uid: "prof", id, nome: id[0], authTime, avisar: async (n) => { emails.push(n); } });
const lista = async () => Object.keys((await db.doc("seguranca/prof").get()).data()?.aparelhos || {}).sort();
beforeEach(async () => { emails = []; for (const c of await db.listCollections()) await db.recursiveDelete(c); await db.doc("perfis/prof").set({ papel: "professora", nome: "Isabella" }); await db.doc("push/prof").set({ tokens: ["t"] }); });

test("aparelho novo avisa uma vez; quem já estava logado entra sem aviso", async () => {
  await reg(A, S.INICIO - 10); assert.deepEqual(emails, []);
  await reg(B); await reg(B, depois + 50); assert.deepEqual(emails, ["b"]);
  await reg(A, depois); assert.deepEqual(emails, ["b"]);
  assert.deepEqual(await lista(), [A, B]);
});
test("se o e-mail falhar, o aparelho não é guardado (tenta de novo)", async () => {
  await assert.rejects(S.registrarAparelho({ db, uid: "prof", id: A, nome: "a", authTime: depois, avisar: async () => { throw new Error("x"); } }));
  assert.deepEqual(await lista(), []);
});
test("sair de todos: corta os logins, esquece os outros aparelhos e os avisos", async () => {
  await reg(A); await reg(B); await reg(C); emails = [];
  let cortou = null;
  const auth = { revokeRefreshTokens: async (u) => { cortou = u; }, getUser: async () => ({ tokensValidAfterTime: "Tue, 22 Dec 2026 20:00:00 GMT" }) };
  await S.sairDeTodos({ db, auth, uid: "prof", id: A });
  assert.equal(cortou, "prof");
  const p = (await db.doc("perfis/prof").get()).data();
  assert.equal(p.sessoes_desde, Date.UTC(2026, 11, 22, 20) / 1000); assert.equal(p.nome, "Isabella");
  assert.ok(!(await db.doc("push/prof").get()).exists); assert.deepEqual(await lista(), [A]);
  await reg(B); await reg(A); assert.deepEqual(emails, ["b"]); // o outro, se voltar a entrar, avisa
});
