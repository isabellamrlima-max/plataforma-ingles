import { test } from "node:test";
import assert from "node:assert/strict";
import * as S from "./seguranca.js";
import { emailLoginNovo, emailBibliotecas } from "./emails.js";

test("nome do aparelho", () => {
  assert.equal(S.nomeAparelho("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36"), "Chrome no Windows");
  assert.equal(S.nomeAparelho("Mozilla/5.0 (Windows NT 10.0) Chrome/143.0 Safari/537.36 Edg/143.0"), "Edge no Windows");
  assert.equal(S.nomeAparelho("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605 Mobile/15E148", true), "Safari no iPhone (app instalado)");
  assert.equal(S.nomeAparelho(""), "Navegador no aparelho desconhecido");
});
test("login de antes do 'Sair de todos' não vale", () => {
  assert.ok(S.sessaoVale({}, 5)); assert.ok(S.sessaoVale({ sessoes_desde: 5 }, 5)); assert.ok(!S.sessaoVale({ sessoes_desde: 6 }, 5)); assert.ok(!S.sessaoVale({ sessoes_desde: 6 }, undefined));
});
test("e-mails: dizem o aparelho, a hora de Brasília e escapam o texto", () => {
  const m = emailLoginNovo({ nome: "<b>Isa" }, "Chrome no Windows", new Date("2026-12-22T20:05:00Z"));
  assert.match(m.html, /Chrome no Windows/); assert.match(m.texto, /22\/12\/2026,? 17:05/); assert.doesNotMatch(m.html, /<b>Isa/);
  assert.match(emailBibliotecas([{ onde: "site", pacote: "x", gravidade: "alta", titulo: "<i>y" }]).html, /&lt;i&gt;y/);
});
