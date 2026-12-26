// Vigia: se a página não terminar de carregar, mostra o motivo e um botão
// para tentar de novo (em vez de ficar só "carregando"). Script comum, roda
// mesmo quando um módulo da página falha.
(function () {
  var ultimo = "";
  window.addEventListener("error", function (e) {
    var t = e && (e.message || (e.target && e.target.src && "Não carregou: " + e.target.src.split("/").pop()));
    if (t) ultimo = String(t);
  }, true);
  window.addEventListener("unhandledrejection", function (e) {
    var r = e && e.reason;
    ultimo = String((r && (r.code || r.message)) || r || "");
  });
  setTimeout(function () {
    if (!document.body || !document.body.classList.contains("is-loading")) return;
    var box = document.querySelector(".loader") || document.body;
    var msg = document.createElement("div");
    msg.className = "vigia";
    msg.innerHTML = "<p><b>Está demorando mais que o normal.</b><br>Confira a internet e tente de novo.</p>" +
      (ultimo ? "<small>Detalhe: " + ultimo.replace(/[<>&]/g, "") + "</small>" : "") +
      '<button type="button">Tentar de novo</button>';
    msg.querySelector("button").onclick = function () {
      // apaga a cópia guardada (pode ser ela o problema) e abre de novo, direto da internet
      var ir = function () { var u = new URL(location.href); u.searchParams.set("atualizar", "1"); location.replace(u.href); };
      setTimeout(ir, 2500);
      try {
        caches.keys().then(function (l) {
          return Promise.all(l.filter(function (k) { return k !== "ispeak-boards" && k !== "ispeak-audios"; }).map(function (k) { return caches.delete(k); }));
        }).then(ir, ir);
      } catch (e) { ir(); }
    };
    box.appendChild(msg);
  }, 15000);
})();
