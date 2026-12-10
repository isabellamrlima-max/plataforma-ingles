// ============================================================
// FOTO DE PERFIL — aviso na home do aluno enquanto ele não tiver foto:
// "Enviar foto" (escolhe e já salva) ou "Fazer depois" (volta a aparecer na próxima visita).
// ============================================================
import { atualizarPerfil, instalarAvatarTopo, toast, friendlyError, initials } from "./core.js";
import { imagemParaTexto } from "./firebase.js";

export function pedirFoto(p) {
  if (!p || p.avatar_url || document.getElementById("dlg-foto")) return;
  const d = document.createElement("dialog");
  d.className = "sheet foto-dlg";
  d.id = "dlg-foto";
  d.innerHTML = `
    <div class="foto-box">
      <span class="avatar foto-prev" id="foto-prev">${initials(p.nome)}</span>
      <h2>Coloque sua foto de perfil</h2>
      <p class="hint">Assim a teacher Isabella vê seu rosto na agenda, nos Boards e nas aulas. Leva só um instante.</p>
      <input type="file" id="foto-file" accept="image/*" hidden>
      <div class="foto-acoes">
        <button class="btn btn-primary foto-enviar" type="button" id="foto-enviar" autofocus><svg aria-hidden="true"><use href="assets/icons/sprite.svg#camera"/></svg>Enviar minha foto</button>
        <button class="foto-depois" type="button" id="foto-depois">Fazer depois</button>
      </div>
      <p class="hint foto-busy" id="foto-busy" hidden>Salvando sua foto…</p>
    </div>`;
  document.body.append(d);
  const $ = (id) => d.querySelector("#" + id);
  $("foto-depois").addEventListener("click", () => d.close());
  $("foto-enviar").addEventListener("click", () => $("foto-file").click());
  $("foto-file").addEventListener("change", async () => {
    const f = $("foto-file").files[0];
    if (!f) return;
    $("foto-busy").hidden = false; $("foto-enviar").disabled = true;
    try {
      const url = await imagemParaTexto(f, { max: 400, quadrado: true, qualidade: 0.82 });
      await atualizarPerfil(p, { avatar_url: url });
      p.avatar_url = url;
      instalarAvatarTopo(p);
      d.close();
      toast("Foto salva ✨");
    } catch (err) {
      toast(err?.message === "formato" ? "Não consegui abrir essa imagem. Tente outra (JPG ou PNG)." : friendlyError(err));
    } finally { $("foto-busy").hidden = true; $("foto-enviar").disabled = false; $("foto-file").value = ""; }
  });
  d.addEventListener("cancel", () => d.close());
  setTimeout(() => d.showModal(), 600);
}
