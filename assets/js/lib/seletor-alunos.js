// ============================================================
// Seletor de alunos com foto (usado em Conteúdos e Agenda).
// Marcação esperada: #<prefixo>, #<prefixo>-q (busca), #<prefixo>-all, #<prefixo>-count
// ============================================================
import { renderAvatar } from "./core.js";
import { esc, icon } from "./questoes.js";

export function criarSeletor(prefixo, alunos, { aoMudar } = {}) {
  const $ = (s) => document.getElementById(s);
  const box = $(prefixo), busca = $(`${prefixo}-q`), todos = $(`${prefixo}-all`), conta = $(`${prefixo}-count`);
  let sel = new Set();

  function render() {
    const q = (busca?.value || "").trim().toLowerCase();
    const lista = alunos.filter((a) => !q || a.nome.toLowerCase().includes(q));
    box.innerHTML = alunos.length
      ? lista.map((a) => `
        <button type="button" class="pick" data-id="${esc(a.id)}" aria-pressed="${sel.has(a.id)}">
          <span class="avatar sm" data-av="${esc(a.id)}"></span>
          <span class="pick-name">${esc(a.nome)}<small>${a.externo ? `Sem app${a.empresa ? ` · ${esc(a.empresa)}` : ""}` : a.nivel ? esc(a.nivel) : "Sem nível"}</small></span>
          <span class="pick-check">${icon("check")}</span>
        </button>`).join("") || `<p class="hint">Nenhum aluno com esse nome.</p>`
      : `<p class="hint">Ainda não há alunos. Eles aparecem aqui depois do primeiro acesso.</p>`;
    lista.forEach((a) => renderAvatar(box.querySelector(`[data-av="${CSS.escape(a.id)}"]`), a));
    const n = sel.size;
    if (conta) conta.textContent = n ? `${n} aluno(s) selecionado(s).` : "Nenhum aluno selecionado.";
    if (todos) todos.textContent = n === alunos.length && n ? "Limpar seleção" : "Selecionar todos";
  }

  box.addEventListener("click", (e) => {
    const b = e.target.closest(".pick");
    if (!b) return;
    sel.has(b.dataset.id) ? sel.delete(b.dataset.id) : sel.add(b.dataset.id);
    render();
    aoMudar?.();
  });
  busca?.addEventListener("input", render);
  if (busca) busca.hidden = alunos.length < 8;
  todos?.addEventListener("click", () => {
    sel = sel.size === alunos.length ? new Set() : new Set(alunos.map((a) => a.id));
    render();
    aoMudar?.();
  });
  render();

  return {
    get: () => [...sel],
    set: (ids) => { sel = new Set(ids || []); render(); },
  };
}
