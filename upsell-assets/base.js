/* Cada página define window.PAGINA antes deste arquivo:
   { nome, preco, checkout, acesso, video, recusa }                          */
(function () {
  var P = window.PAGINA, $ = function (s) { return document.querySelectorAll(s); };
  // Pixel desligado nos upsells por decisao do Bruno (12/12/2026). Para ligar: pixel: true em window.PAGINA.
  var noAr = P.pixel === true && location.hostname === "polimento-quiz.vercel.app";

  // Vídeo (mini VSL): preencheu P.video, aparece no topo e a foto sai.
  if (P.video) {
    var box = document.getElementById("video"), foto = document.getElementById("foto-topo");
    var mp4 = /\.mp4($|\?)/.test(P.video), v = document.createElement(mp4 ? "video" : "iframe");
    v.src = P.video;
    if (mp4) { v.controls = true; v.playsInline = true; v.preload = "metadata"; }
    else { v.allow = "autoplay; fullscreen; picture-in-picture"; v.allowFullscreen = true; v.title = "Vídeo de apresentação"; }
    box.appendChild(v); box.hidden = false; if (foto) foto.hidden = true;
  }

  // Pixel só no site publicado, para testes não chegarem na Meta.
  function evento(nome) {
    if (window.fbq) fbq("track", nome, { content_name: P.nome, content_category: "backend_polimento", value: P.preco, currency: "BRL" });
  }
  if (noAr) {
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version="2.0";n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,"script","https://connect.facebook.net/en_US/fbevents.js");
    fbq("init", "1393400136040676"); fbq("track", "PageView"); evento("ViewContent");
  }

  // Botões de compra: levam as UTMs da página para o checkout.
  if (P.checkout) {
    var u = new URL(P.checkout);
    new URLSearchParams(location.search).forEach(function (v, k) { if (/^(utm_|fbclid)/.test(k)) u.searchParams.set(k, v); });
    if (!u.searchParams.get("utm_source")) u.searchParams.set("utm_source", "backend");
    $(".comprar").forEach(function (a) {
      a.href = u.toString();
      a.addEventListener("click", function () {
        var k = "_ck_" + P.nome;
        try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1"); } catch (e) {}
        evento("InitiateCheckout");
      });
    });
  } else {
    var av = document.createElement("div"); av.className = "aviso";
    av.textContent = "Rascunho: falta colar o link do checkout da Lastlink."; document.body.prepend(av);
    $(".comprar").forEach(function (a) { a.href = "#oferta"; });
  }

  // Recusa: vai para o downsell (com as UTMs), para o curso, ou avisa que o acesso continua normal.
  var nao = document.getElementById("nao");
  nao.addEventListener("click", function () {
    if (P.recusa) { location.href = P.recusa + location.search; return; }
    if (P.acesso) { location.href = P.acesso; return; }
    document.getElementById("recusa").hidden = false;
  });
})();
