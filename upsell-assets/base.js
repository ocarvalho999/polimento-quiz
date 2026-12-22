/* Cada página define window.PAGINA antes deste arquivo:
   { nome, preco, checkout, acesso, video, recusa }                          */
(function () {
  var P = window.PAGINA, $ = function (s) { return document.querySelectorAll(s); };
  // Pixel desligado nos upsells por decisao do Bruno (12/12/2026). Para ligar: pixel: true em window.PAGINA.
  var noAr = P.pixel === true && location.hostname === "polimento-quiz.vercel.app";

  // Contagem na planilha do funil (aba Respostas, etapas 101+), sem pixel e sem dado pessoal.
  // Só conta com `contar` em window.PAGINA e no site publicado. Abrir com ?teste=1 não conta.
  var PLANILHA = "https://script.google.com/macros/s/AKfycbwsSQlbgzkUZxyUcnY5Y4nTGNTS-C7gF8cCnmHvTKA-ksv1Cphs8R6GICVXtmkjtnry/exec";
  var ETAPAS = { "viu a página": 101, "viu o preço": 102, "clicou em comprar": 103, "recusou": 104 };
  // Meta: com `meta` em window.PAGINA, cada etapa vira um evento PERSONALIZADO (ex.: Kit67_Viu).
  // Nunca usar aqui Purchase, InitiateCheckout, Lead ou PageView: as campanhas otimizam para
  // Purchase do curso no mesmo pixel, e a conta da Meta descarta os parametros que separariam o kit.
  var NOMES_META = { "viu a página": "Viu", "viu o preço": "ViuPreco", "clicou em comprar": "Clicou", "recusou": "Recusou" };
  function meta(acao) {
    if (!P.meta) return;
    if (!window.fbq) {
      !function(f,b,e,v,n,t,s){n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version="2.0";n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,"script","https://connect.facebook.net/en_US/fbevents.js");
      fbq("set", "autoConfig", false, "1393400136040676"); // sem eventos automaticos de botao
      var ext = ""; try { ext = localStorage.getItem("_fq_ext_id") || ""; } catch (e) {} // mesmo ID anonimo do quiz
      fbq("init", "1393400136040676", ext ? { external_id: ext } : {});
    }
    fbq("trackCustom", P.meta + "_" + NOMES_META[acao]);
  }
  function conta(acao) {
    if (!P.contar || location.hostname !== "polimento-quiz.vercel.app") return;
    try {
      var q = new URLSearchParams(location.search), s = sessionStorage;
      if (q.get("teste")) s.setItem("_kit_teste", "1");
      if (s.getItem("_kit_teste")) return;
      var id = s.getItem("_kit_sessao");
      if (!id) { id = "K-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); s.setItem("_kit_sessao", id); }
      var feito = "_kit_" + P.contar + "_" + ETAPAS[acao];
      if (s.getItem(feito)) return; // 1x por visita
      s.setItem(feito, "1");
      try { meta(acao); } catch (e) {}
      fetch(PLANILHA, {
        method: "POST", mode: "no-cors", keepalive: true,
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ tipo: "resposta", session_id: id, etapa_indice: ETAPAS[acao], etapa_nome: P.contar, resposta: acao, utm_source: q.get("utm_source") || "", utm_campaign: q.get("utm_campaign") || "" })
      }).catch(function () {});
    } catch (e) {}
  }
  conta("viu a página");
  var preco = document.querySelector("#oferta .preco");
  if (preco && window.IntersectionObserver) {
    var olho = new IntersectionObserver(function (e) { if (e[0].isIntersecting) { olho.disconnect(); conta("viu o preço"); } });
    olho.observe(preco);
  }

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
    if (noAr && window.fbq) fbq("track", nome, { content_name: P.nome, content_category: "backend_polimento", value: P.preco, currency: "BRL" });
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
        conta("clicou em comprar");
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
    conta("recusou");
    if (P.recusa) { location.href = P.recusa + location.search; return; }
    if (P.acesso) { location.href = P.acesso; return; }
    document.getElementById("recusa").hidden = false;
  });
})();
