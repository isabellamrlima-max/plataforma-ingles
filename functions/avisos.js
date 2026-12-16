// ============================================================
// QUEM AVISAR E O QUÊ — regras puras (sem banco), testadas em avisos.test.js.
// Cada função recebe o documento antes/depois e devolve
// [{ para: [uids], title, body, url, tag }] — o index.js só envia.
// ============================================================

const curto = (t, n = 90) => { const s = String(t || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; };
const data = (d) => String(d || "").split("-").reverse().join("/");
const semExternos = (l) => [...new Set((l || []).filter((u) => u && !String(u).startsWith("ext_")))];
const tirar = (l, ...fora) => l.filter((u) => !fora.includes(u));
// reacoes: { uid: {e, em} } (ou só o emoji, no formato antigo)
const emoji = (v) => (v && typeof v === "object" ? v.e : v) || "❤️";
const novasChaves = (antes = {}, depois = {}) => Object.keys(depois || {}).filter((k) => !(antes || {})[k] || emoji(antes[k]) !== emoji(depois[k]));

/** Tip ou aviso publicado agora → todos os alunos. */
export function avisoPost(antes, depois, id, alunos) {
  if (!depois?.publicado || antes?.publicado) return [];
  const aviso = depois.tipo === "aviso";
  return [{ para: alunos, title: `${aviso ? "📣 Aviso" : "💡 Tip nova"}: ${curto(depois.titulo, 60)}`,
    body: curto(depois.texto) || "Toque para ver.", url: `aluno-tips.html#post-${id}`, tag: `post-${id}` }];
}

/** Board que o aluno passou a ver (novo ou aberto de novo para outra aula). */
export function avisoBoard(antes, depois, id) {
  if (!depois || depois.importado || depois.preparada || !depois.aluno || String(depois.aluno).startsWith("ext_")) return [];
  const quando = `${data(depois.data)}${depois.hora ? ` às ${depois.hora}` : ""}`;
  const url = `folha.html?id=${encodeURIComponent(id)}`;
  if (!antes || antes.preparada) {
    return [{ para: [depois.aluno], title: `📝 Board novo: ${curto(depois.titulo, 60)}`, body: `Board da aula de ${quando}.`, url, tag: `board-${id}` }];
  }
  if ((depois.aulas?.length || 0) > (antes.aulas?.length || 0)) {
    return [{ para: [depois.aluno], title: `📝 Board aberto de novo: ${curto(depois.titulo, 50)}`, body: `A teacher abriu este Board para a aula de ${quando}. Continue de onde parou.`, url, tag: `board-${id}` }];
  }
  return [];
}

/** Homework incluído numa aula (já liberada para o aluno). */
export function avisoHomeworkAula(antes, depois, id) {
  if (!depois || depois.planejada) return [];
  const eraOculta = !antes || antes.planejada;
  const em0 = eraOculta ? {} : antes.homeworks_em || {};
  const em1 = depois.homeworks_em || {};
  const novos = (depois.homeworks || []).filter((h) => em1[h.id] && em1[h.id] !== em0[h.id]);
  if (!novos.length) return [];
  const para = semExternos(depois.alunos);
  if (!para.length) return [];
  const url = novos.length === 1 ? `aluno-homework-fazer.html?id=${encodeURIComponent(novos[0].id)}` : `aluno-conteudos.html#aula-${encodeURIComponent(id)}`;
  return [{ para, title: novos.length === 1 ? `📚 Homework novo: ${curto(novos[0].titulo, 60)}` : `📚 ${novos.length} homeworks novos`,
    body: `${novos.length === 1 ? "" : novos.map((h) => h.titulo).join(" · ") + " — "}aula de ${data(depois.data)}${depois.tema ? ` (${curto(depois.tema, 40)})` : ""}.`,
    url, tag: `hwa-${id}` }];
}

/** Homework enviado pela teacher fora da aula. */
export function avisoEnvio(e, id) {
  const hws = e?.homeworks || [];
  const para = semExternos(e?.alunos);
  if (!hws.length || !para.length) return [];
  const prazo = e.prazo ? ` · prazo ${String(e.prazo).split("-").reverse().slice(0, 2).join("/")}` : "";
  return [{ para, title: hws.length === 1 ? `📚 Homework novo: ${curto(hws[0].titulo, 60)}` : `📚 ${hws.length} homeworks novos`,
    body: `${hws.length === 1 ? "A teacher te enviou este homework" : hws.map((h) => h.titulo).join(" · ")}${prazo}.${e.mensagem ? ` “${curto(e.mensagem, 80)}”` : ""}`,
    url: hws.length === 1 ? `aluno-homework-fazer.html?id=${encodeURIComponent(hws[0].id)}` : "aluno-homework.html#enviados", tag: `env-${id}` }];
}

/** A teacher corrigiu respostas escritas (a correção automática não avisa). */
export function avisoCorrecao(antes, depois, tituloHw) {
  if (!depois?.aluno || !depois.correcao) return [];
  const t0 = antes?.visto_em?.toMillis?.() ?? antes?.visto_em ?? null;
  const t1 = depois.visto_em?.toMillis?.() ?? depois.visto_em ?? null;
  if (!t1 || t1 === t0) return [];
  const escritas = (depois.detalhes || []).filter((x) => x.pontos === null || x.pontos === undefined).map((x) => x.id);
  if (!escritas.some((q) => depois.correcao[q]?.r)) return [];
  const nota = depois.nota_professora ?? depois.nota;
  return [{ para: [depois.aluno], title: `✅ Homework corrigido${tituloHw ? `: ${curto(tituloHw, 50)}` : ""}`,
    body: `A teacher corrigiu seu homework${nota != null ? ` · nota ${String(nota).replace(".", ",")}` : ""}. Veja o que acertou e o que ajustar.`,
    url: `aluno-homework-fazer.html?id=${encodeURIComponent(depois.hw)}`, tag: `corr-${depois.hw}` }];
}

const linkTip = (papel, c, id) => `${papel === "professora" ? "prof-tips" : "aluno-tips"}.html#c-${id}`;

/** Comentário novo: marcados e a pessoa respondida; a teacher recebe todos. */
export function avisoComentario(c, id, teacher) {
  if (!c?.autor) return [];
  const out = [];
  const quem = curto(c.autor_nome || "Alguém", 30).split(" ")[0];
  const marcados = tirar(semExternos(c.mencoes), c.autor);
  const respondido = c.resposta_para && c.resposta_para !== c.autor && !marcados.includes(c.resposta_para) ? c.resposta_para : null;
  const corpo = `“${curto(c.texto)}”`;
  for (const u of marcados) out.push({ para: [u], title: `💬 ${quem} marcou você num comentário`, body: corpo, url: linkTip(u === teacher ? "professora" : "aluno", c, id), tag: `c-${id}` });
  if (respondido) out.push({ para: [respondido], title: `💬 ${quem} respondeu você`, body: corpo, url: linkTip(respondido === teacher ? "professora" : "aluno", c, id), tag: `c-${id}` });
  if (teacher && teacher !== c.autor && !marcados.includes(teacher) && respondido !== teacher) {
    out.push({ para: [teacher], title: `💬 ${quem} ${c.resposta_a ? "respondeu um comentário" : "comentou numa Tip"}`, body: corpo, url: linkTip("professora", c, id), tag: `c-${id}` });
  }
  return out;
}

/** Comentário editado: quem passou a ser marcado agora. Reação nova: o autor (e a teacher). */
export function avisoComentarioMudou(antes, depois, id, teacher, nomeDe) {
  if (!antes || !depois) return [];
  const out = [];
  const quem = curto(depois.autor_nome || "Alguém", 30).split(" ")[0];
  const novosMarcados = tirar(semExternos(depois.mencoes).filter((u) => !(antes.mencoes || []).includes(u)), depois.autor);
  for (const u of novosMarcados) out.push({ para: [u], title: `💬 ${quem} marcou você num comentário`, body: `“${curto(depois.texto)}”`, url: linkTip(u === teacher ? "professora" : "aluno", depois, id), tag: `c-${id}` });
  for (const u of novasChaves(antes.reacoes, depois.reacoes)) {
    const e = emoji(depois.reacoes[u]);
    const nome = curto(nomeDe(u) || "Alguém", 30).split(" ")[0];
    if (depois.autor && depois.autor !== u) {
      out.push({ para: [depois.autor], title: `${e} ${nome} reagiu ao seu comentário`, body: `“${curto(depois.texto)}”`, url: linkTip(depois.autor === teacher ? "professora" : "aluno", depois, id), tag: `rx-${id}` });
    }
    if (teacher && teacher !== u && teacher !== depois.autor) {
      out.push({ para: [teacher], title: `${e} ${nome} reagiu a um comentário de ${quem}`, body: `“${curto(depois.texto)}”`, url: linkTip("professora", depois, id), tag: `rx-${id}` });
    }
  }
  return out;
}

/** Reação numa Tip → a teacher (autora das Tips). */
export function avisoReacaoPost(antes, depois, post, teacher, nomeDe, tituloTip) {
  if (!teacher || !depois?.reacoes) return [];
  return novasChaves(antes?.reacoes, depois.reacoes).filter((u) => u !== teacher).map((u) => ({
    para: [teacher], title: `${emoji(depois.reacoes[u])} ${curto(nomeDe(u) || "Alguém", 30).split(" ")[0]} reagiu à sua Tip`,
    body: tituloTip ? curto(tituloTip) : "Toque para ver.", url: `prof-tips.html#post-${post}`, tag: `rxp-${post}`,
  }));
}

/** Orçamento: desliga o faturamento só quando o gasto real passou do orçamento. */
export function deveCortar(msg) {
  const custo = Number(msg?.costAmount), orc = Number(msg?.budgetAmount);
  return Number.isFinite(custo) && Number.isFinite(orc) && orc > 0 && custo >= orc;
}

// ---------- Google Agenda: como cada aula vira evento (igual ao app: assets/js/lib/gcal.js) ----------
const FUSO = "America/Sao_Paulo";
const somarMin = (data, hora, min) => {
  const [y, m, d] = data.split("-").map(Number), [h, mi] = hora.split(":").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d, h, mi + Number(min || 60)));
  return `${t.toISOString().slice(0, 10)}T${t.toISOString().slice(11, 16)}:00`;
};
const ehLinkG = (s) => /^https?:\/\//i.test(String(s || "").trim());
export function eventoGoogle(a, nomeDe, linkDe) {
  const alunos = a.alunos || [];
  const nomes = alunos.map(nomeDe).filter(Boolean);
  const prefixo = a.status === "falta" ? "Faltou · " : a.status === "realizada" ? "✓ " : "";
  const link = ehLinkG(a.local) ? a.local.trim() : alunos.length === 1 ? linkDe(alunos[0]) : linkDe(null);
  const desc = [a.tema ? `Tema: ${a.tema}` : "", link ? `Link da aula: ${link}` : "", a.obs ? `Obs.: ${a.obs}` : "", "— ISpeak"].filter(Boolean).join("\n");
  return {
    summary: `${prefixo}${nomes.join(", ") || "Aula"}`, description: desc, location: link || (a.local || ""),
    start: { dateTime: `${a.data}T${a.hora}:00`, timeZone: FUSO }, end: { dateTime: somarMin(a.data, a.hora, a.duracao), timeZone: FUSO },
    extendedProperties: { private: { ispeak: a.id } }, reminders: { useDefault: true },
  };
}
export const eventoChave = (ev) => JSON.stringify([ev.summary, ev.description, ev.location, ev.start.dateTime, ev.end.dateTime]);
export const eventoDoGoogle = (g) => JSON.stringify([g.summary || "", g.description || "", g.location || "", (g.start?.dateTime || "").slice(0, 19), (g.end?.dateTime || "").slice(0, 19)]);
