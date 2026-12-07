/**
 * Cezeri Games — MultiMind Play Page Integration
 * Connects ?game= & ?lang= URL parameters with Unity WebGL (MiniGameManager),
 * listens for multimind:event / postMessage events, and provides an in-page
 * Quick Switcher drawer so switching mini-games never reloads the Unity engine.
 */
(function () {
  var CATALOG_URL = "../games-catalog.json";
  var ICONS_BASE = "../icons/";
  var MINIGAMES_LIST_URL = "../minigames/index.html";

  var params = new URLSearchParams(window.location.search || "");
  var activeGameKey = (params.get("game") || "").trim();
  var activeLang = normalizeLang(params.get("lang") || "tr");
  var catalogGames = [];
  var groupedGames = [];
  var drawerSearch = "";

  var UI_TEXT = {
    tr: { switchBtn: "Oyun Değiştir", drawerTitle: "Hızlı Oyun Geçişi", search: "Oyun ara...", easy: "Kolay", medium: "Orta", hard: "Zor", next: "Sonraki Oyun →", all: "Tüm Oyunlar" },
    en: { switchBtn: "Switch Game", drawerTitle: "Quick Game Switcher", search: "Search games...", easy: "Easy", medium: "Medium", hard: "Hard", next: "Next Game →", all: "All Games" },
    de: { switchBtn: "Spiel wechseln", drawerTitle: "Schnellwechsel", search: "Spiele suchen...", easy: "Leicht", medium: "Mittel", hard: "Schwer", next: "Nächstes Spiel →", all: "Alle Spiele" },
    fr: { switchBtn: "Changer de jeu", drawerTitle: "Changement rapide", search: "Rechercher...", easy: "Facile", medium: "Moyen", hard: "Difficile", next: "Jeu suivant →", all: "Tous les jeux" },
    es: { switchBtn: "Cambiar juego", drawerTitle: "Cambio rápido", search: "Buscar juegos...", easy: "Fácil", medium: "Medio", hard: "Difícil", next: "Siguiente →", all: "Todos" },
    pt: { switchBtn: "Trocar jogo", drawerTitle: "Troca rápida", search: "Pesquisar...", easy: "Fácil", medium: "Médio", hard: "Difícil", next: "Próximo →", all: "Todos" }
  };

  function normalizeLang(code) {
    var c = (code || "tr").trim().toLowerCase().split("-")[0];
    if (c === "pr") c = "pt";
    return ["tr", "en", "de", "fr", "es", "pt"].indexOf(c) >= 0 ? c : "tr";
  }

  function groupVariants(rawGames) {
    var map = new Map();
    for (var i = 0; i < rawGames.length; i++) {
      var g = rawGames[i];
      var lvlMatch = g.key.match(/_(1|2|3)$/);
      var levelIdx = lvlMatch ? Number(lvlMatch[1]) : (g.level >= 1 && g.level <= 3 ? g.level : 1);
      var baseKey = (g.baseName || g.key.replace(/^\d+_/, "").replace(/_(1|2|3|4|5)$/i, "")).toLowerCase();

      if (!map.has(baseKey)) {
        map.set(baseKey, { baseKey: baseKey, primary: g, variants: {} });
      }
      var group = map.get(baseKey);
      if (!group.variants[levelIdx]) group.variants[levelIdx] = g.key;
      if (!group.primary.icon && g.icon) group.primary = g;
    }
    return Array.from(map.values());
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
    updateDrawerTexts();
    renderDrawerList();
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
      closeDrawer();
    } else {
      window.location.href = u.toString();
    }
  }

  function ensureQuickSwitcherUI() {
    if (document.getElementById("mm-quick-switch-btn")) return;

    var fsBtn = document.getElementById("fullscreen-btn");
    if (fsBtn && fsBtn.parentElement) {
      var btn = document.createElement("button");
      btn.id = "mm-quick-switch-btn";
      btn.type = "button";
      btn.className = "btn-secondary h-9 px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1.5";
      btn.innerHTML = '<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16"/></svg><span id="mm-switch-label"></span>';
      btn.onclick = openDrawer;
      fsBtn.parentElement.insertBefore(btn, fsBtn);
    }

    var drawer = document.createElement("div");
    drawer.id = "mm-quick-drawer";
    drawer.style.cssText = "position:fixed;inset:0;z-index:120;display:none;background:rgba(15,23,42,0.55);backdrop-filter:blur(4px);justify-content:flex-end;";
    drawer.innerHTML =
      '<div style="width:min(420px,92vw);height:100%;background:#0f172a;color:#f8fafc;border-left:1px solid rgba(148,163,184,0.2);display:flex;flex-direction:column;font-family:\'Plus Jakarta Sans\',sans-serif;">' +
        '<div style="padding:14px 16px;border-bottom:1px solid rgba(148,163,184,0.16);display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
          '<strong id="mm-drawer-title" style="font-size:15px;"></strong>' +
          '<button id="mm-drawer-close" type="button" style="background:none;border:none;color:#94a3b8;font-size:22px;cursor:pointer;line-height:1;">×</button>' +
        '</div>' +
        '<div style="padding:10px 16px;border-bottom:1px solid rgba(148,163,184,0.12);">' +
          '<input id="mm-drawer-search" type="search" style="width:100%;padding:8px 12px;border-radius:10px;background:#1e293b;border:1px solid rgba(148,163,184,0.25);color:#f8fafc;font-size:13px;outline:none;">' +
        '</div>' +
        '<div id="mm-drawer-list" style="flex:1;overflow-y:auto;padding:12px 16px;display:flex;flex-direction:column;gap:10px;"></div>' +
      '</div>';

    drawer.addEventListener("click", function (e) {
      if (e.target === drawer) closeDrawer();
    });
    document.body.appendChild(drawer);

    document.getElementById("mm-drawer-close").onclick = closeDrawer;
    document.getElementById("mm-drawer-search").addEventListener("input", function (e) {
      drawerSearch = e.target.value || "";
      renderDrawerList();
    });

    updateDrawerTexts();
  }

  function updateDrawerTexts() {
    var t = UI_TEXT[activeLang] || UI_TEXT.tr;
    var lbl = document.getElementById("mm-switch-label");
    var title = document.getElementById("mm-drawer-title");
    var search = document.getElementById("mm-drawer-search");
    if (lbl) lbl.textContent = t.switchBtn;
    if (title) title.textContent = t.drawerTitle;
    if (search) search.placeholder = t.search;
  }

  function openDrawer() {
    ensureQuickSwitcherUI();
    var drawer = document.getElementById("mm-quick-drawer");
    if (drawer) drawer.style.display = "flex";
    renderDrawerList();
  }

  function closeDrawer() {
    var drawer = document.getElementById("mm-quick-drawer");
    if (drawer) drawer.style.display = "none";
  }

  function renderDrawerList() {
    var listEl = document.getElementById("mm-drawer-list");
    if (!listEl) return;
    var t = UI_TEXT[activeLang] || UI_TEXT.tr;
    var q = drawerSearch.trim().toLowerCase();

    var filtered = groupedGames.filter(function (item) {
      if (!q) return true;
      var g = item.primary;
      var loc = (g.locales && (g.locales[activeLang] || g.locales.en)) || {};
      return ((loc.title || "") + " " + item.baseKey).toLowerCase().indexOf(q) >= 0;
    });

    listEl.innerHTML = "";
    filtered.forEach(function (item) {
      var g = item.primary;
      var loc = (g.locales && (g.locales[activeLang] || g.locales.en)) || {};
      var title = loc.title || item.baseKey;
      var row = document.createElement("div");
      row.style.cssText = "padding:10px;border-radius:12px;background:#1e293b;border:1px solid rgba(148,163,184,0.15);display:flex;align-items:center;justify-content:space-between;gap:10px;";

      var iconHtml = g.icon
        ? '<img src="' + ICONS_BASE + encodeURIComponent(g.icon) + '" alt="" loading="lazy" style="width:40px;height:40px;border-radius:8px;object-fit:contain;background:#0f172a;padding:3px;flex-shrink:0;">'
        : "";

      var btnsHtml = [1, 2, 3].filter(function (lvl) { return !!item.variants[lvl]; }).map(function (lvl) {
        var lbl = lvl === 1 ? t.easy : (lvl === 2 ? t.medium : t.hard);
        var key = item.variants[lvl];
        var isActive = key === activeGameKey;
        return '<button type="button" data-launch-key="' + key + '" style="padding:4px 8px;border-radius:6px;border:none;font-size:11px;font-weight:700;cursor:pointer;' +
          (isActive ? "background:#38bdf8;color:#0f172a;" : "background:#334155;color:#e2e8f0;") + '">' + lbl + "</button>";
      }).join("");

      row.innerHTML =
        '<div style="display:flex;align-items:center;gap:10px;min-width:0;">' +
          iconHtml +
          '<div style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + title + "</div>" +
        "</div>" +
        '<div style="display:flex;gap:4px;flex-shrink:0;">' + btnsHtml + "</div>";

      row.querySelectorAll("button[data-launch-key]").forEach(function (b) {
        b.onclick = function () { launchGame(b.getAttribute("data-launch-key")); };
      });
      listEl.appendChild(row);
    });
  }

  function showCompletionBanner(payload) {
    var t = UI_TEXT[activeLang] || UI_TEXT.tr;
    var banner = document.getElementById("mm-web-complete-banner");
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "mm-web-complete-banner";
      banner.style.cssText =
        "position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:95;" +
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
      (nextKey ? '<button id="mm-next-btn" style="padding:6px 12px;border-radius:8px;border:none;background:#38bdf8;color:#0f172a;font-weight:700;cursor:pointer;">' + t.next + "</button>" : "") +
      '<a href="' + MINIGAMES_LIST_URL + "?lang=" + activeLang.toUpperCase() + '" style="color:#94a3b8;text-decoration:none;font-weight:600;">' + t.all + "</a>" +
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

  document.addEventListener("click", function (e) {
    var item = e.target && e.target.closest ? e.target.closest(".lang-item[data-lang]") : null;
    if (item) {
      setLanguage(item.getAttribute("data-lang"));
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", ensureQuickSwitcherUI);
  } else {
    ensureQuickSwitcherUI();
  }

  fetch(CATALOG_URL)
    .then(function (r) { return r.json(); })
    .then(function (data) {
      catalogGames = data.games || [];
      groupedGames = groupVariants(catalogGames);
      renderDrawerList();
    })
    .catch(function () {});

  window.MultiMindWeb = {
    setLanguage: setLanguage,
    launchGame: launchGame,
    openQuickSwitcher: openDrawer,
    getActiveGameKey: function () { return activeGameKey; },
    getActiveLang: function () { return activeLang; }
  };
})();
