// ============================================================
// LISTAS COM CÓPIA NO APARELHO (teacher) — homeworks e aulas dadas.
// Em vez de baixar a coleção inteira a cada tela, guarda um resumo neste aparelho e, nas próximas vezes,
// busca só o que mudou desde então. A contagem do servidor confere se algo foi apagado; não bateu, baixa tudo de novo.
// • precisa que toda gravação na coleção ponha atualizado_em (horário do servidor)
// • uma vez por dia baixa tudo de novo, para qualquer diferença se acertar sozinha
// • sai do aparelho ao tocar em "Sair" (core.js › logout)
// ============================================================
import { store } from "./core.js";
import { fb } from "./firebase.js";

const VALE = 24 * 3600e3, FOLGA = 60e3; // folga: gravações que terminam quase juntas podem chegar fora de ordem
const FORMATO = 2; // mude se o resumo guardado ganhar campos novos
const chave = (nome, uid) => `ispeak-copia:${nome}:${uid}`;
const ler = (k) => { try { const c = JSON.parse(store.get(k)); return c?.f === FORMATO && c.itens ? c : null; } catch { return null; } };
const emVoo = new Map(); // a mesma lista pedida duas vezes ao mesmo tempo: uma busca só

/** Todos os itens da coleção, já resumidos por resumir(doc). */
export function listaComCopia(nome, resumir) {
  if (!emVoo.has(nome)) emVoo.set(nome, buscar(nome, resumir).finally(() => emVoo.delete(nome)));
  return emVoo.get(nome).then((l) => l.map((x) => ({ ...x })));
}

async function buscar(nome, resumir) {
  const { auth, fs, F } = await fb();
  const k = chave(nome, auth.currentUser?.uid), col = F.collection(fs, nome);
  const ate = (docs, base = 0) => docs.reduce((m, d) => Math.max(m, d.data().atualizado_em?.toMillis?.() || 0), base);
  const c = ler(k), idade = Date.now() - (c?.em || 0);
  if (c && c.ate && idade >= 0 && idade < VALE) {
    try {
      const [novos, total] = await Promise.all([
        F.getDocs(F.query(col, F.where("atualizado_em", ">=", new Date(c.ate - FOLGA)))),
        F.getCountFromServer(col),
      ]);
      novos.docs.forEach((d) => { c.itens[d.id] = resumir(d); });
      const l = Object.values(c.itens);
      if (l.length === total.data().count) {
        store.set(k, JSON.stringify({ ...c, ate: ate(novos.docs, c.ate) }));
        return l;
      }
    } catch { /* sem a contagem: busca do jeito completo */ }
  }
  const snap = await F.getDocs(col);
  const itens = Object.fromEntries(snap.docs.map((d) => [d.id, resumir(d)]));
  if (snap.metadata?.fromCache) return Object.values(c ? c.itens : itens); // sem internet: mostra a última cópia e não guarda uma lista pela metade
  store.del(k); // (se não couber, melhor nenhuma cópia do que uma velha)
  store.set(k, JSON.stringify({ f: FORMATO, em: Date.now(), ate: ate(snap.docs), itens }));
  return Object.values(itens);
}

/** Apagado aqui mesmo: tira da cópia, para não precisar baixar tudo de novo. */
export async function tirarDaCopia(nome, id) {
  const { auth } = await fb();
  const k = chave(nome, auth.currentUser?.uid), c = ler(k);
  if (c?.itens[id]) { delete c.itens[id]; store.set(k, JSON.stringify(c)); }
}
/** Mudança grande (limpar histórico, excluir aluno): a próxima lista vem inteira do servidor. */
export async function esquecerCopia(nome) {
  const { auth } = await fb();
  store.del(chave(nome, auth.currentUser?.uid));
}
