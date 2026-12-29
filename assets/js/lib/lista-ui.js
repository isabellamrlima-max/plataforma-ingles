// ============================================================
// LISTA COM BUSCA — listas longas (aulas, Boards, homeworks) mostram as 5 primeiras,
// com "Mostrar mais" embaixo e uma lupa em cima para buscar pelo nome ou pela data.
// Uso: depois de preencher o container, chame listaComBusca(container, { item: ".lesson-card" }).
// Cada item pode ter data-busca="..." com textos extras para a busca (ex.: a data 09/12/2026).
// ============================================================
const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/\b0(\d)/g, "$1").replace(/\s+/g, " ").trim();

export function listaComBusca(cont, { item = ":scope > *", porPagina = 5, busca: comBusca = true, placeholder = "Buscar pelo nome ou pela data (ex.: 09/12)" } = {}) {
  if (!cont) return;
  const est = cont._lista ||= { limite: porPagina, q: "" };
  const itens = [...cont.querySelectorAll(item)].filter((el) => !el.classList.contains("empty"));

  // lupa (só aparece quando a lista é maior que uma página)
  let busca = cont.previousElementSibling?.classList?.contains("lista-busca") ? cont.previousElementSibling : null;
  if (!busca) {
    busca = document.createElement("label");
    busca.className = "lista-busca";
    busca.innerHTML = `<svg aria-hidden="true"><use href="assets/icons/sprite.svg#search"/></svg>
      <input type="search" autocomplete="off" placeholder="${placeholder}" aria-label="Buscar na lista">`;
    cont.before(busca);
    busca.querySelector("input").addEventListener("input", (e) => { est.q = e.target.value; est.limite = porPagina; est.aplicar(); });
  }
  let mais = cont.nextElementSibling?.classList?.contains("lista-mais-box") ? cont.nextElementSibling : null;
  if (!mais) {
    mais = document.createElement("div");
    mais.className = "lista-mais-box";
    mais.innerHTML = `<p class="hint lista-nada" hidden>Nada encontrado.</p><button type="button" class="btn btn-soft lista-mais" hidden>Mostrar mais</button>`;
    cont.after(mais);
    mais.querySelector(".lista-mais").addEventListener("click", () => { est.limite += porPagina; est.aplicar(); });
  }
  busca.hidden = !comBusca || (itens.length <= porPagina && !est.q);

  function aplicar() {
    const q = norm(est.q);
    const ok = itens.filter((el) => !q || norm(`${el.dataset.busca || ""} ${el.textContent}`).includes(q));
    itens.forEach((el) => { el.hidden = true; });
    ok.slice(0, est.limite).forEach((el) => { el.hidden = false; });
    const resto = ok.length - est.limite;
    const b = mais.querySelector(".lista-mais");
    b.hidden = resto <= 0;
    b.textContent = `Mostrar mais (${resto > 0 ? resto : 0})`;
    mais.querySelector(".lista-nada").hidden = !(q && !ok.length);
  }
  // a lupa e o botão são criados uma vez só, mas a lista é refeita a cada filtro ou gravação:
  // eles chamam sempre a versão da lista que está na tela agora
  est.aplicar = aplicar;
  aplicar();
}

/** Textos de busca para uma data "AAAA-MM-DD": 09/12/2026, 09/12, dezembro… */
export function buscaData(d) {
  if (!d) return "";
  const [y, m, dd] = d.split("-");
  const dt = new Date(Number(y), Number(m) - 1, Number(dd));
  return `${dd}/${m}/${y} ${dd}/${m} ${dt.toLocaleDateString("pt-BR", { month: "long", weekday: "long" })}`;
}
