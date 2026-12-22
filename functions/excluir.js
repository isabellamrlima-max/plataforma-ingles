// ============================================================
// EXCLUIR ALUNO POR COMPLETO — o que o app não consegue apagar sozinho:
// o login, os aparelhos dos avisos, o cartão com nome e foto, o @, os acessos,
// os comentários e as reações. O histórico (homeworks, aulas, Boards, financeiro)
// o app já apagou antes; aqui sai também o que tiver sobrado.
// O perfil é o ÚLTIMO a sair: se algo falhar no meio, dá para tentar de novo.
// ============================================================
/** db = Firestore admin, auth = Auth admin, FV = FieldValue. Devolve quantos registros mudaram. */
export async function excluirPorCompleto({ db, auth, FV, uid }) {
  if (!uid || String(uid).startsWith("ext_") || String(uid).includes("/")) throw new Error("aluno-invalido");
  const refPerfil = db.collection("perfis").doc(uid);
  const perfil = (await refPerfil.get()).data() || null;
  if (perfil && perfil.papel !== "aluno") throw new Error("nao-e-aluno"); // nunca a teacher

  const ops = new Map(); // caminho → [tipo, ref, dados] (um registro só entra uma vez)
  const apagar = (ref) => ops.set(ref.path, ["apagar", ref]);
  const mudar = (ref, d) => { if (ops.get(ref.path)?.[0] !== "apagar") ops.set(ref.path, ["mudar", ref, { ...(ops.get(ref.path)?.[2] || {}), ...d }]); };
  const lista = async (col, campo, op = "==") => (await db.collection(col).where(campo, op, uid).get()).docs;

  // só dele: apaga
  for (const [col, campo] of [["entregas", "aluno"], ["resultados", "aluno"], ["rascunhos", "aluno"], ["pacotes", "aluno"], ["mensalidades", "aluno"],
    ["acessos", "uid"], ["usuarios", "uid"], ["emails", "aluno"]]) (await lista(col, campo)).forEach((d) => apagar(d.ref));
  for (const col of ["comunidade", "push", "liberados", "rotinas", "salas", "lembretes"]) apagar(db.collection(col).doc(uid));
  for (const d of await lista("convites", "uid")) if (d.data().papel === "aluno") apagar(d.ref);
  if (perfil?.convite) apagar(db.collection("convites").doc(perfil.convite));

  // de um grupo: só tira o aluno
  for (const col of ["agenda", "aulas", "envios"]) {
    for (const d of await lista(col, "alunos", "array-contains")) {
      const x = d.data(), resto = x.alunos.filter((u) => u !== uid);
      if (!resto.length) { apagar(d.ref); continue; }
      const ch = { alunos: resto };
      if (x.confirmacoes && uid in x.confirmacoes) ch[`confirmacoes.${uid}`] = FV.delete();
      if (x.dispensados?.some((k) => String(k).startsWith(`${uid}:`))) ch.dispensados = x.dispensados.filter((k) => !String(k).startsWith(`${uid}:`));
      mudar(d.ref, ch);
    }
  }

  // Tips: comentários dele saem; se alguém respondeu, fica só o lugar vazio (sem nome nem texto) para a conversa não sumir
  const cmts = (await db.collection("comentarios").get()).docs;
  const comResposta = new Set(cmts.filter((d) => d.data().autor !== uid && d.data().resposta_a).map((d) => d.data().resposta_a));
  for (const d of cmts) {
    const c = d.data();
    if (c.autor === uid && !comResposta.has(d.id)) { apagar(d.ref); continue; }
    if (c.autor === uid) mudar(d.ref, { autor: "removido", autor_nome: "Aluno removido", texto: "Comentário removido.", mencoes: [], para: [], resposta_para: null });
    else {
      if (c.mencoes?.includes(uid)) mudar(d.ref, { mencoes: c.mencoes.filter((u) => u !== uid) });
      if (c.para?.includes(uid)) mudar(d.ref, { para: c.para.filter((u) => u !== uid) });
      if (c.resposta_para === uid) mudar(d.ref, { resposta_para: null });
    }
    if (c.reacoes && uid in c.reacoes) mudar(d.ref, { [`reacoes.${uid}`]: FV.delete() });
  }
  for (const d of (await db.collection("reacoes").get()).docs) if (uid in (d.data().reacoes || {})) mudar(d.ref, { [`reacoes.${uid}`]: FV.delete() });
  const aniv = await db.collection("config").doc("aniversarios").get();
  if (aniv.exists && uid in (aniv.data().dispensados || {})) mudar(aniv.ref, { [`dispensados.${uid}`]: FV.delete() });

  // Boards dele, com tudo o que foi escrito dentro
  for (const d of await lista("folhas", "aluno")) await db.recursiveDelete(d.ref);

  const l = [...ops.values()];
  for (let i = 0; i < l.length; i += 400) {
    const b = db.batch();
    for (const [tipo, ref, d] of l.slice(i, i + 400)) if (tipo === "apagar") b.delete(ref); else b.update(ref, d);
    await b.commit();
  }

  // login: some a conta (e-mail e senha); depois, por último, o perfil
  try { await auth.deleteUser(uid); } catch (err) { if (err?.code !== "auth/user-not-found") throw err; }
  await refPerfil.delete();
  return { registros: l.length };
}
