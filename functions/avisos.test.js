import { test } from "node:test";
import assert from "node:assert/strict";
import * as R from "./avisos.js";

test("Tip publicada avisa todos os alunos uma vez", () => {
  assert.equal(R.avisoPost(null, { publicado: true, tipo: "tip", titulo: "At ou On", texto: "Natal" }, "p1", ["a", "b"])[0].para.length, 2);
  assert.equal(R.avisoPost({ publicado: true }, { publicado: true }, "p1", ["a"]).length, 0);
  assert.equal(R.avisoPost(null, { publicado: false }, "p1", ["a"]).length, 0);
  assert.match(R.avisoPost({ publicado: false }, { publicado: true, tipo: "aviso", titulo: "Feriado" }, "p1", ["a"])[0].title, /Aviso/);
});

test("Board: novo, aberto de novo, preparado e importado", () => {
  const f = { aluno: "a", titulo: "Verb", data: "2026-12-15", hora: "10:00" };
  assert.match(R.avisoBoard(null, f, "f1")[0].title, /Board novo/);
  assert.equal(R.avisoBoard(null, { ...f, preparada: true }, "f1").length, 0);
  assert.match(R.avisoBoard({ ...f, preparada: true }, f, "f1")[0].title, /Board novo/);
  assert.match(R.avisoBoard({ ...f, aulas: [] }, { ...f, aulas: ["x"] }, "f1")[0].title, /aberto de novo/);
  assert.equal(R.avisoBoard(f, { ...f, paginas: 3 }, "f1").length, 0);
  assert.equal(R.avisoBoard(null, { ...f, importado: true }, "f1").length, 0);
  assert.equal(R.avisoBoard(null, { ...f, aluno: "ext_1" }, "f1").length, 0);
});

test("Homework na aula: só os novos, não planejada, sem externos", () => {
  const a = { alunos: ["a", "ext_1"], data: "2026-12-15", homeworks: [{ id: "h1", titulo: "A" }, { id: "h2", titulo: "B" }], homeworks_em: { h1: "t1" } };
  const r = R.avisoHomeworkAula(null, a, "au");
  assert.deepEqual(r[0].para, ["a"]); assert.match(r[0].title, /Homework novo: A/);
  const b = { ...a, homeworks_em: { h1: "t1", h2: "t2" } };
  assert.match(R.avisoHomeworkAula(a, b, "au")[0].title, /Homework novo: B/);
  assert.equal(R.avisoHomeworkAula(b, { ...b, tema: "x" }, "au").length, 0);
  assert.equal(R.avisoHomeworkAula(null, { ...b, planejada: true }, "au").length, 0);
  assert.match(R.avisoHomeworkAula({ ...b, planejada: true }, b, "au")[0].title, /2 homeworks/);
});

test("Envio e correção", () => {
  assert.match(R.avisoEnvio({ alunos: ["a"], homeworks: [{ id: "h", titulo: "T" }], prazo: "2026-12-20" }, "e")[0].body, /prazo 20\/12/);
  const ent = { aluno: "a", hw: "h", detalhes: [{ id: "q1", pontos: null }, { id: "q2", pontos: 1 }], correcao: { q1: { r: "certo" } }, visto_em: 2, nota_professora: 8.5 };
  assert.match(R.avisoCorrecao({ ...ent, visto_em: 1 }, ent, "Food")[0].body, /nota 8,5/);
  assert.equal(R.avisoCorrecao(ent, ent, "Food").length, 0);
  assert.equal(R.avisoCorrecao({ visto_em: 1 }, { ...ent, correcao: { q2: { r: "certo" } } }, "Food").length, 0); // só automática
});

test("Comentário: marcados, resposta e teacher sem duplicar", () => {
  const c = { autor: "a", autor_nome: "Ana Souza", texto: "hi @Bia", mencoes: ["b"], resposta_a: null, resposta_para: null };
  const r = R.avisoComentario(c, "c1", "t");
  assert.deepEqual(r.map((x) => x.para[0]), ["b", "t"]);
  const r2 = R.avisoComentario({ ...c, mencoes: ["t"], resposta_a: "c0", resposta_para: "b" }, "c1", "t");
  assert.deepEqual(r2.map((x) => x.para[0]), ["t", "b"]);
  assert.match(r2[0].url, /prof-tips/);
  assert.equal(R.avisoComentario({ ...c, autor: "t", mencoes: [] }, "c1", "t").length, 0);
});

test("Reações e edição", () => {
  const c = { autor: "a", autor_nome: "Ana", texto: "x", mencoes: [], reacoes: {} };
  const nome = (u) => ({ t: "Isabella Lima", b: "Bia" }[u]);
  const r = R.avisoComentarioMudou(c, { ...c, reacoes: { t: { e: "❤️" } } }, "c1", "t", nome);
  assert.equal(r.length, 1); assert.match(r[0].title, /❤️ Isabella reagiu ao seu comentário/);
  const r2 = R.avisoComentarioMudou(c, { ...c, reacoes: { b: { e: "😂" } } }, "c1", "t", nome);
  assert.deepEqual(r2.map((x) => x.para[0]), ["a", "t"]);
  assert.equal(R.avisoComentarioMudou({ ...c, reacoes: { b: { e: "😂" } } }, { ...c, reacoes: {} }, "c1", "t", nome).length, 0);
  assert.equal(R.avisoComentarioMudou(c, { ...c, mencoes: ["b"] }, "c1", "t", nome)[0].para[0], "b");
  const p = R.avisoReacaoPost({ reacoes: {} }, { reacoes: { b: { e: "🔥" } } }, "p1", "t", nome, "At ou On");
  assert.match(p[0].title, /🔥 Bia reagiu à sua Tip/);
});

test("Corte só a partir de 100%", () => {
  assert.equal(R.deveCortar({ costAmount: 49.9, budgetAmount: 50 }), false);
  assert.equal(R.deveCortar({ costAmount: 50, budgetAmount: 50 }), true);
  assert.equal(R.deveCortar({}), false);
});

import * as E from "./emails.js";
test("E-mail de aula: quando mandar", () => {
  const a = { data: "2026-12-20", hora: "10:00", status: "agendada", alunos: ["a"] };
  assert.equal(E.tipoEmailAula(null, a, "2026-12-15"), "agendada");
  assert.equal(E.tipoEmailAula(null, a, "2026-12-21"), null); // passado
  assert.equal(E.tipoEmailAula(a, { ...a, hora: "11:00" }, "2026-12-15"), "remarcada");
  assert.equal(E.tipoEmailAula(a, { ...a, tema: "x" }, "2026-12-15"), null);
  assert.equal(E.tipoEmailAula(a, { ...a, status: "cancelada" }, "2026-12-15"), "cancelada");
  assert.equal(E.tipoEmailAula(a, { ...a, status: "realizada" }, "2026-12-15"), null);
  assert.equal(E.tipoEmailAula({ ...a, status: "cancelada" }, a, "2026-12-15"), "agendada");
  assert.deepEqual(E.alunosNovos(a, { ...a, alunos: ["a", "b"] }), ["b"]);
});
test("E-mail de aula: conteúdo e calendário", () => {
  const m = E.emailAula("agendada", { nome: "Saulo Jardim" }, { id: "x1", data: "2026-12-17", hora: "19:00", duracao: 60, tema: "Past simple" }, "https://teams.live.com/meet/1");
  assert.match(m.assunto, /quinta-feira, 17 de dezembro às 19:00/);
  assert.match(m.html, /Olá, Saulo!/); assert.match(m.html, /confirmar\.html\?id=x1/); assert.match(m.html, /Past simple/);
  const cal = Buffer.from(m.anexos[0].content, "base64").toString();
  assert.match(cal, /DTSTART:20261217T220000Z/); assert.match(cal, /DTEND:20261217T230000Z/); assert.match(cal, /UID:x1@/);
  const c = E.emailAula("cancelada", { nome: "Ana" }, { id: "x1", data: "2026-12-17", hora: "19:00" }, "");
  assert.match(Buffer.from(c.anexos[0].content, "base64").toString(), /METHOD:CANCEL/);
  assert.doesNotMatch(c.html, /Confirmar presença/);
});
test("E-mail de pagamento", () => {
  const m = E.emailPagamento({ nome: "Ana Souza" }, { title: "Mensalidade em aberto", body: "Sua mensalidade de dezembro está em aberto. Toque para pagar com Pix." });
  assert.match(m.html, /Hi Honey! Tudo bem\?/); assert.doesNotMatch(m.html, /Ana/); assert.match(m.html, /Suporte: Saulo Jardim/); assert.match(m.texto, /Suporte: Saulo Jardim/); assert.match(m.html, /aluno-financeiro\.html/); assert.doesNotMatch(m.texto, /Toque para/);
});
test("Pix no e-mail: código válido com valor e txid do app", () => {
  const c = E.brCode({ chave: "isabella@exemplo.com", nome: "Isabella Lima", cidade: "Niterói", valor: 480, txid: E.txidPacote("abc123") });
  assert.equal(E.crc16(c.slice(0, -4)), c.slice(-4));
  assert.match(c, /5406480\.00/); assert.match(c, /ISABELLA LIMA/); assert.match(c, /ISPEAKabc123/); assert.match(c, /NITEROI/);
  const m = E.emailPagamento({ nome: "Ana" }, { title: "Pagamento do pacote pendente", body: "O pagamento do seu pacote de aulas está pendente. Toque para pagar com Pix." }, [{ rotulo: "Pacote de 8 aulas", valor: 480, codigo: c }]);
  assert.match(m.html, /R\$\s?480,00/); assert.ok(m.html.includes(c.replace(/&/g, "&amp;"))); assert.match(m.html, /pix\.html#/);
  assert.match(m.texto, /Pix Copia e Cola:\n000201/);
});
test("Google Agenda: evento da aula", () => {
  const ev = R.eventoGoogle({ id: "a1", data: "2026-12-16", hora: "23:30", duracao: 60, alunos: ["u"], status: "realizada", tema: "Past", local: "" }, () => "Ana", () => "https://teams/x");
  assert.equal(ev.summary, "✓ Ana"); assert.equal(ev.end.dateTime, "2026-12-17T00:30:00"); assert.match(ev.description, /Link da aula: https:\/\/teams\/x/);
  const g = { summary: ev.summary, description: ev.description, location: ev.location, start: { dateTime: "2026-12-16T23:30:00-03:00" }, end: { dateTime: "2026-12-17T00:30:00-03:00" } };
  assert.equal(R.eventoDoGoogle(g), R.eventoChave(ev));
});
test("E-mail de aula com respostas de um toque", () => {
  const m = E.emailAula("agendada", { nome: "Saulo" }, { id: "x1", data: "2026-12-17", hora: "19:00" }, "", { sim: "https://tips.x/r/sim/T", nao: "https://tips.x/r/nao/T" });
  assert.match(m.html, /r\/sim\/T/); assert.match(m.html, /r\/nao\/T/); assert.match(m.texto, /Confirmar presença: https:\/\/tips.x\/r\/sim\/T/);
  assert.match(E.paginaResposta({ titulo: "Presença confirmada ✓", texto: "ok" }), /Presença confirmada/);
});
