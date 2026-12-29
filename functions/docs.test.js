import test from "node:test";
import assert from "node:assert/strict";
import { idDoLink, respostaDocumento } from "./docs.js";

const site = "https://ispeakbyisabella.com.br/", host = "docs.ispeakbyisabella.com.br";
const ID = "Ab3dEf6hIj9kLm2nOp5q";
const doc = { titulo: 'Verbs <b>"list"</b>', nivel: "Documento", capa: "data:image/jpeg;base64,QUJD" };

test("acha o id com ou sem nome na frente", () => {
  assert.equal(idDoLink(`irregular-verbs-list-${ID}`), ID);
  assert.equal(idDoLink(ID), ID);
  for (const x of ["", "a", "../x", "lista-", `x-${ID}?`, `<script>-${ID}`]) assert.equal(idDoLink(x), "");
});
test("página com nome e capa, sem deixar passar HTML do título", () => {
  const { html } = respostaDocumento({ partes: [`verbs-${ID}`], host, doc, site });
  assert.ok(html.includes(`location.replace("${site}documento.html?id=${ID}")`));
  assert.ok(html.includes(`content="https://${host}/verbs-${ID}/foto.jpg"`));
  assert.ok(!html.includes("<b>") && html.includes("&lt;b&gt;"));
});
test("capa", () => {
  assert.deepEqual(respostaDocumento({ partes: [ID, "foto.jpg"], host, doc, site }), { foto: { tipo: "image/jpeg", dados: "QUJD" } });
  assert.deepEqual(respostaDocumento({ partes: [ID, "foto.jpg"], host, doc: { ...doc, capa: null }, site }), { semFoto: true });
});
test("Board, documento excluído ou endereço estranho: vai para o site, sem mostrar nada", () => {
  for (const d of [null, undefined, { titulo: "Board", nivel: "Iniciante", capa: doc.capa }, { titulo: "Board" }]) assert.deepEqual(respostaDocumento({ partes: [ID], host, doc: d, site }), { ir: site });
  assert.deepEqual(respostaDocumento({ partes: [], host, doc, site }), { ir: site });
});
