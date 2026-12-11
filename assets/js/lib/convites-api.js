// ============================================================
// CONVITES (pré-cadastro) e CRIAÇÃO DE CONTA — Firebase.
// Cada convite fica em convites/<chave>, onde a chave é gerada
// a partir do e-mail + data de nascimento (ver chaveConvite).
// ============================================================
import { DEMO, fb, iso, chaveConvite } from "./firebase.js";
import { store } from "./core.js";
import { planoDe, camposPlano } from "./mensal-api.js";

// ---------- Modo demonstração ----------
const DEMO_KEY = "demo_convites";
const demoSeed = [
  { id: "d1", email: "ana@exemplo.com", data_nascimento: "2008-03-15", nivel: "Intermediário", usado_em: "2026-10-01T12:00:00Z", nome: "Ana Souza" },
  { id: "d2", email: "pedro@exemplo.com", data_nascimento: "2010-07-02", nivel: "Básico", usado_em: null },
];
const demoList = () => { try { return JSON.parse(store.get(DEMO_KEY)) || demoSeed; } catch { return demoSeed; } };
const demoSave = (l) => store.set(DEMO_KEY, JSON.stringify(l));

// ---------- Primeiro acesso ----------

/** Confere o convite. Retorna "ok" | "nao_encontrado" | "ja_cadastrado". */
export async function verificarConvite(email, nascimento) {
  if (DEMO) return "ok";
  const { fs, F } = await fb();
  const snap = await F.getDoc(F.doc(fs, "convites", await chaveConvite(email, nascimento)));
  if (!snap.exists()) return "nao_encontrado";
  return snap.data().usado_em ? "ja_cadastrado" : snap.data().papel === "professora" ? "ok_professora" : "ok";
}

/** Cria a conta (login + perfil) a partir de um convite válido. Retorna o papel. */
export async function criarConta({ email, nascimento, nome, usuario, telefone, senha }) {
  const { auth, fs, A, F } = await fb();
  const chave = await chaveConvite(email, nascimento);
  const convRef = F.doc(fs, "convites", chave);
  const conv = await F.getDoc(convRef);
  if (!conv.exists() || conv.data().usado_em) throw new Error("Cadastro não autorizado.");
  const c = conv.data();

  let cred;
  try {
    cred = await A.createUserWithEmailAndPassword(auth, email, senha);
  } catch (err) {
    // Aluno excluído e convidado de novo: o login antigo ainda existe.
    // Com a mesma senha de antes, reaproveitamos esse login.
    if (err?.code !== "auth/email-already-in-use") throw err;
    try { cred = await A.signInWithEmailAndPassword(auth, email, senha); }
    catch { throw new Error("Este e-mail já teve uma conta. Use a mesma senha de antes ou toque em “Esqueci minha senha” na tela de entrada."); }
    const antigo = await F.getDoc(F.doc(fs, "perfis", cred.user.uid));
    if (antigo.exists()) { await auth.signOut(); throw new Error("Você já tem uma conta. Volte e entre com seu e-mail e senha."); }
    cred.reaproveitado = true;
  }
  try {
    // o @ não pode repetir: confere e reserva junto com o perfil
    const { usuarioLivre } = await import("./comunidade-api.js");
    if (!(await usuarioLivre(usuario, cred.user.uid))) {
      const e = new Error(`O @${usuario} já está em uso. Escolha outro (por exemplo, com um número no fim).`);
      e.code = "usuario-em-uso"; throw e;
    }
    const batch = F.writeBatch(fs);
    batch.set(F.doc(fs, "usuarios", usuario.toLowerCase()), { uid: cred.user.uid });
    batch.set(F.doc(fs, "perfis", cred.user.uid), {
      email, nome, usuario, telefone: telefone || null, data_nascimento: nascimento,
      papel: c.papel, nivel: c.nivel ?? null, avatar_url: null,
      convite: chave, criado_em: F.serverTimestamp(),
    });
    batch.update(convRef, { usado_em: F.serverTimestamp(), uid: cred.user.uid });
    await batch.commit();
  } catch (err) {
    // não deixa uma conta "pela metade": desfaz o login criado (o reaproveitado fica)
    if (!cred.reaproveitado) await cred.user.delete().catch(() => {});
    throw err;
  }
  return c.papel;
}

/** Configuração inicial: cria o convite da professora (só funciona uma vez). */
export async function configurarProfessora(email, nascimento) {
  const { fs, F } = await fb();
  const cfg = await F.getDoc(F.doc(fs, "config", "professora"));
  if (cfg.exists()) return "ja_configurado";
  const chave = await chaveConvite(email, nascimento);
  const batch = F.writeBatch(fs);
  batch.set(F.doc(fs, "convites", chave), {
    email, data_nascimento: nascimento, papel: "professora", nivel: null,
    usado_em: null, criado_em: F.serverTimestamp(),
  });
  batch.set(F.doc(fs, "config", "professora"), { chave, criado_em: F.serverTimestamp() });
  await batch.commit();
  return "ok";
}

// ---------- Professora: gerenciar convites ----------

export async function listarConvites() {
  if (DEMO) return demoList();
  const { fs, F } = await fb();
  const [inv, perfis] = await Promise.all([
    F.getDocs(F.query(F.collection(fs, "convites"), F.where("papel", "==", "aluno"))),
    F.getDocs(F.query(F.collection(fs, "perfis"), F.where("papel", "==", "aluno"))),
  ]);
  const nomes = Object.fromEntries(perfis.docs.map((d) => [d.data().email, d.data().nome]));
  return inv.docs
    .map((d) => {
      const x = d.data();
      return { id: d.id, email: x.email, data_nascimento: x.data_nascimento, nivel: x.nivel,
        usado_em: iso(x.usado_em), criado_em: iso(x.criado_em), nome: nomes[x.email], uid: x.uid || null, plano: planoDe(x) };
    })
    .sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em)));
}

export async function criarConvite({ email, data_nascimento, nivel, plano = { cobranca: "pacote" } }) {
  if (DEMO) {
    const l = demoList();
    if (l.some((x) => x.email === email)) throw { code: "duplicado" };
    l.unshift({ id: "d" + Date.now(), usado_em: null, email, data_nascimento, nivel, plano });
    return demoSave(l);
  }
  const { fs, F } = await fb();
  const ja = await F.getDocs(F.query(F.collection(fs, "convites"), F.where("email", "==", email)));
  if (!ja.empty) throw { code: "duplicado" };
  await F.setDoc(F.doc(fs, "convites", await chaveConvite(email, data_nascimento)), {
    email, data_nascimento, nivel: nivel || null, papel: "aluno",
    usado_em: null, criado_em: F.serverTimestamp(), ...camposPlano(plano),
  });
}

/** Professora: muda o nível (só antes do primeiro acesso) e o plano de cobrança. */
export async function atualizarConvite(id, { nivel, plano, usado = false }) {
  if (DEMO) { const l = demoList(); const c = l.find((x) => x.id === id); if (c) Object.assign(c, usado ? {} : { nivel }, { plano }); return demoSave(l); }
  const { fs, F } = await fb();
  await F.updateDoc(F.doc(fs, "convites", id), { ...(usado ? {} : { nivel: nivel || null }), ...camposPlano(plano) });
}

export async function apagarConvite(id) {
  if (DEMO) return demoSave(demoList().filter((x) => x.id !== id));
  const { fs, F } = await fb();
  await F.deleteDoc(F.doc(fs, "convites", id));
}

export async function contarPendentes() {
  if (DEMO) return demoList().filter((x) => !x.usado_em).length;
  return (await listarConvites()).filter((x) => !x.usado_em).length;
}
