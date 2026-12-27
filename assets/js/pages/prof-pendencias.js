import { requireRole, logout, toast, friendlyError, registerSW, setTitle, firstName } from "../lib/core.js";
import { calcularPendencias, marcarVisto } from "../lib/pendencias-api.js";
import { listarParaAgenda } from "../lib/externos-api.js";
import { abrirEncerrar } from "../lib/encerrar-aula.js";
import { deTexto } from "../lib/agenda-api.js";
import { brl } from "../lib/financeiro-api.js";
import { nomeMesCurto } from "../lib/mensal-api.js";
import { esc, icon } from "../lib/questoes.js";
import { abrirCorrecao } from "../lib/correcao-ui.js";
import { dispensar } from "../lib/envios-api.js";
import { dispensarAniversario, parabens } from "../lib/aniversarios-api.js";
import { ICONE_WHATS } from "../lib/whats-ui.js";

setTitle("Pendências");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("professora");
const dia = (d) => deTexto(d).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }).replace(".", "");

let alunos = [];
let dados = null;
const nome = (uid) => alunos.find((a) => a.id === uid)?.nome || "Aluno";
const nomes = (l) => l.map((u) => firstName(nome(u))).join(", ");

async function carregar() {
  try { dados = await calcularPendencias(); } catch (err) { toast(friendlyError(err)); return; }
  const g = dados.grupos;
  $("resumo").textContent = dados.total ? `${dados.total} coisa(s) para resolver. A meta é terminar o dia com esta lista vazia.` : "Tudo em dia. Nada pendente.";
  const bloco = (titulo, dica, itens) => itens.length ? `<section class="pend-grupo">
      <div class="list-head"><h2>${titulo}</h2><span class="pend-num">${itens.length}</span></div>
      <p class="hint">${dica}</p>
      <div class="pend-itens">${itens.join("")}</div>
    </section>` : "";
  const linha = (txt, acao) => `<div class="pend-item"><span>${txt}</span>${acao}</div>`;
  const html = [
    bloco("🎂 Aniversário hoje", "Quer parabenizar? A mensagem já vai pronta no WhatsApp. Depois, tire o aviso.", g.aniversarios.map((a) =>
      linha(`<b>${esc(a.nome)}</b>Faz ${a.idade} anos hoje`,
        `<span class="pend-acoes"><a class="act btn-whats" target="_blank" rel="noopener" href="${esc(parabens(a))}">${ICONE_WHATS}Parabenizar</a>
        <button class="act" type="button" data-aniv="${esc(a.uid)}">Tirar aviso</button></span>`))),
    bloco("Aulas sem presença", "Já passaram e ninguém marcou como dada ou falta.", g.encerrar.map((a) =>
      linha(`<b>${dia(a.data)} · ${a.hora}</b>${esc(nomes(a.alunos))}`, `<button class="act act-forte" type="button" data-encerrar="${esc(a.id)}">${icon("check")}Encerrar aula</button>`))),
    bloco("Pedidos para remarcar", "O aluno respondeu à confirmação pedindo outro horário.", g.remarcar.map((a) =>
      linha(`<b>${dia(a.data)} · ${a.hora}</b>${esc(nomes(Object.entries(a.confirmacoes).filter(([, v]) => v === "remarcar").map(([u]) => u)))}`, `<a class="act" href="prof-agenda.html?semana=${a.data}">Agenda</a>`))),
    bloco("Aulas dadas sem tema", "Complete com o tema, as observações e o homework.", g.semTema.map((a) =>
      linha(`<b>${dia(a.data)} · ${a.hora}</b>${esc(nomes(a.alunos))}${a.status === "falta" ? " · falta" : ""}`, `<button class="act" type="button" data-encerrar="${esc(a.id)}">${icon("edit")}Completar registro</button>`))),
    bloco("Boards em andamento", "Aulas que já passaram com o Board ainda aberto.", g.boards.map((f) =>
      linha(`<b>${esc(f.titulo)}</b>${esc(f.aluno_nome)} · aula de ${f.data.split("-").reverse().join("/")}`, `<a class="act" href="folha.html?id=${encodeURIComponent(f.id)}">Abrir Board</a>`))),
    bloco("Pix para conferir", "O aluno avisou que pagou. Confira no app do banco e marque como pago.", g.pix.map(({ uid }) =>
      linha(`<b>${esc(nome(uid))}</b>`, `<a class="act" href="prof-financeiro.html">Financeiro</a>`))),
    bloco("Pagamentos pendentes", "Pacote sem pagamento, aulas além do pacote ou mensalidade atrasada.", g.pagamentos.map(({ uid, r }) =>
      linha(`<b>${esc(nome(uid))}</b>${r.mensal ? `Mensalidade em atraso · ${r.atrasadas.map((l) => nomeMesCurto(l.mes)).join(", ")} · ${brl(r.aReceber)}` : r.semPacote.length ? `${r.semPacote.length} aula(s) sem pacote` : `Pacote não pago · ${brl(r.aReceber)}`}`, `<a class="act" href="prof-financeiro.html">Financeiro</a>`))),
    bloco("Para renovar", "Pacote no fim: ofereça o próximo.", g.renovar.map(({ uid, r }) =>
      linha(`<b>${esc(nome(uid))}</b>${r.situacao === "acabou" ? "Pacote acabou" : "Última aula do pacote"}`, `<a class="act" href="prof-financeiro.html?novo=${encodeURIComponent(uid)}">${icon("plus")}Novo pacote</a>`))),
    bloco("Homework para corrigir", "Tem resposta escrita: marque certo, parcialmente certo ou errado (a correção escrita é opcional).", g.corrigir.map((e) =>
      linha(`<b>${esc(nome(e.aluno))}</b>${esc(e.titulo)} · enviado em ${e.enviado_em?.toDate ? e.enviado_em.toDate().toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : ""}`,
        `<button class="act act-forte" type="button" data-corrigir="${esc(e.id)}" data-nome="${esc(firstName(nome(e.aluno)))}">${icon("edit")}Corrigir</button>`))),
    bloco("Homework enviado com prazo vencido", "Você enviou fora da aula e o aluno ainda não fez.", g.atrasados.map((x) =>
      linha(`<b>${esc(nome(x.uid))}</b>${esc(x.titulo)} · prazo ${x.prazo.split("-").reverse().slice(0, 2).join("/")}`,
        `<span class="pend-acoes"><a class="act btn-whats" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`Hello, ${firstName(nome(x.uid))}! 📚 Lembrete do homework “${x.titulo}” que te enviei no app. Consegue fazer hoje? ${new URL("aluno-homework.html", location.href).href}`)}">Lembrar</a>
        <button class="act" type="button" data-dispensar="${esc(x.envio)}" data-uid="${esc(x.uid)}" data-hw="${esc(x.hw)}">Dispensar</button></span>`))),
    bloco("Homework feito", `O aluno fez e a nota saiu sozinha. Toque em “Visto” para tirar da lista.${g.feitos.length > 1 ? ` <button class="text-link" type="button" data-visto-todos>Marcar todos como vistos</button>` : ""}`, g.feitos.map((e) =>
      linha(`<b>${esc(nome(e.aluno))}</b>${esc(e.titulo)}${e.nota_final != null ? ` · nota ${String(e.nota_final).replace(".", ",")}` : ""} · ${e.enviado_em?.toDate ? e.enviado_em.toDate().toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : ""}`,
        `<span class="pend-acoes"><a class="act" href="prof-aluno.html?id=${encodeURIComponent(e.aluno)}">Ver</a><button class="act act-forte" type="button" data-visto="${esc(e.id)}">${icon("check")}Visto</button></span>`))),
  ].join("");
  $("grupos").innerHTML = html || `<div class="empty"><strong>Tudo em dia!</strong>Nenhuma pendência agora.</div>`;
}

if (p) {
  $("logout").addEventListener("click", logout);
  try { alunos = await listarParaAgenda(); } catch {}
  await carregar();
  $("grupos").addEventListener("click", async (e) => {
    const an = e.target.closest("[data-aniv]");
    if (an) { an.disabled = true; try { await dispensarAniversario(an.dataset.aniv); toast("Aviso de aniversário tirado."); await carregar(); } catch (err) { toast(friendlyError(err)); an.disabled = false; } return; }
    const ds = e.target.closest("[data-dispensar]");
    if (ds) { ds.disabled = true; try { await dispensar(ds.dataset.dispensar, ds.dataset.uid, ds.dataset.hw); toast("Dispensado."); await carregar(); } catch (err) { toast(friendlyError(err)); ds.disabled = false; } return; }
    const c = e.target.closest("[data-corrigir]");
    if (c) { if (await abrirCorrecao(c.dataset.corrigir, c.dataset.nome)) await carregar(); return; }
    const v = e.target.closest("[data-visto], [data-visto-todos]");
    if (v) {
      const ids = v.dataset.visto ? [v.dataset.visto] : dados.grupos.feitos.map((x) => x.id);
      v.disabled = true;
      try { await marcarVisto(ids); toast(ids.length > 1 ? "Todos marcados como vistos." : "Visto."); await carregar(); }
      catch (err) { toast(friendlyError(err)); v.disabled = false; }
      return;
    }
    const b = e.target.closest("[data-encerrar]");
    if (!b) return;
    const aula = [...dados.grupos.encerrar, ...dados.grupos.semTema].find((x) => x.id === b.dataset.encerrar);
    await abrirEncerrar(aula, { alunos, aoSalvar: carregar });
  });
}
