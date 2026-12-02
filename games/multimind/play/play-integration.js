/**
 * Cezeri Games — MultiMind Play Page Integration
 * Connects ?game= & ?lang= URL parameters with Unity WebGL (MiniGameManager)
 * and listens for multimind:event / postMessage events (game_completed, game_loaded).
 */
(function () {
  var CATALOG_URL = "../games-catalog.json";
  var MINIGAMES_LIST_URL = "../minigames/index.html";

  var params = new URLSearchParams(window.location.search || "");
  var activeGameKey = (params.get("game") || "").trim();
  var activeLang = normalizeLang(params.get("lang") || "tr");
  var catalogGames = [];

  function normalizeLang(code) {
    var c = (code || "tr").trim().toLowerCase().split("-")[0];
    if (c === "pr") c = "pt";
    return ["tr", "en", "de", "fr", "es", "pt"].indexOf(c) >= 0 ? c : "tr";
  }

  function findNextGameKey(currentKey) {
    if (!catalogGames.length) return "";
    var idx = catalogGames.findIndex(function (g) { return g.key === currentKey; });
    var next = idx >= 0 ? catalogGames[(idx + 1) % catalogGames.length] : catalogGames[0];
    return next ? next.key : "";
  }

  function setLanguage(langCode) {
    activeLang = normalizeLang(langCode);
    var u = new URL(window.location.href);
    u.searchParams.set("lang", activeLang.toUpperCase());
    window.history.replaceState({}, "", u.toString());
    document.documentElement.lang = activeLang;

    if (window.unityInstance && typeof window.unityInstance.SendMessage === "function") {
      window.unityInstance.SendMessage("MiniGameManager", "WebSetLanguage", activeLang);
    }
  }

  function launchGame(gameKey) {
    if (!gameKey) return;
    activeGameKey = gameKey;
    var u = new URL(window.location.href);
    u.searchParams.set("game", gameKey);
    u.searchParams.set("lang", activeLang.toUpperCase());
    window.history.replaceState({}, "", u.toString());

    if (window.unityInstance && typeof window.unityInstance.SendMessage === "function") {
      window.unityInstance.SendMessage("MiniGameManager", "WebLaunchGame", gameKey);
    } else {
      window.location.href = u.toString();
    }
  }

  function showCompletionBanner(payload) {
    var banner = document.getElementById("mm-web-complete-banner");
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "mm-web-complete-banner";
      banner.style.cssText =
        "position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:70;" +
        "display:flex;align-items:center;gap:12px;padding:10px 16px;border-radius:14px;" +
        "background:rgba(15,23,42,0.94);border:1px solid rgba(56,189,248,0.45);" +
        "color:#f8fafc;font-family:'Plus Jakarta Sans',sans-serif;font-size:13px;backdrop-filter:blur(8px);box-shadow:0 12px 32px rgba(0,0,0,0.35);";
      document.body.appendChild(banner);
    }

    var total = (payload.trueMove || 0) + (payload.falseMove || 0);
    var scoreText = (payload.trueMove || 0) + " / " + total;
    var nextKey = findNextGameKey(payload.gameKey || activeGameKey);

    banner.innerHTML =
      "<span>⭐ <strong>" + scoreText + "</strong></span>" +
      (nextKey ? '<button id="mm-next-btn" style="padding:6px 12px;border-radius:8px;border:none;background:#38bdf8;color:#0f172a;font-weight:700;cursor:pointer;">Next Game →</button>' : "") +
      '<a href="' + MINIGAMES_LIST_URL + "?lang=" + activeLang.toUpperCase() + '" style="color:#94a3b8;text-decoration:none;font-weight:600;">All Games</a>' +
      '<button id="mm-close-banner" style="background:none;border:none;color:#94a3b8;cursor:pointer;font-size:16px;">×</button>';
    banner.style.display = "flex";

    var nextBtn = document.getElementById("mm-next-btn");
    if (nextBtn) {
      nextBtn.onclick = function () {
        banner.style.display = "none";
        launchGame(nextKey);
      };
    }
    document.getElementById("mm-close-banner").onclick = function () {
      banner.style.display = "none";
    };
  }

  function handleUnityEvent(detail) {
    if (!detail || detail.source !== "multimind-unity-webgl") return;
    if (detail.event === "game_completed") {
      showCompletionBanner(detail.payload || {});
    }
  }

  window.addEventListener("multimind:event", function (e) {
    handleUnityEvent(e.detail);
  });

  window.addEventListener("message", function (e) {
    handleUnityEvent(e.data);
  });

  // Sync header language dropdown clicks with Unity
  document.addEventListener("click", function (e) {
    var item = e.target && e.target.closest ? e.target.closest(".lang-item[data-lang]") : null;
    if (item) {
      setLanguage(item.getAttribute("data-lang"));
    }
  });

  fetch(CATALOG_URL)
    .then(function (r) { return r.json(); })
    .then(function (data) { catalogGames = data.games || []; })
    .catch(function () {});

  window.MultiMindWeb = {
    setLanguage: setLanguage,
    launchGame: launchGame,
    getActiveGameKey: function () { return activeGameKey; },
    getActiveLang: function () { return activeLang; }
  };
})();
