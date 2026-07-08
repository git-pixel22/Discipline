/*
 * Discipline
 * Detects YouTube Shorts, pauses the video, and covers the page with a
 * judgmental overlay (mouse-tracking eyes + a rotating funny message).
 *
 * YouTube is a single-page app, so a plain page-load check is not enough.
 * We watch history navigation, YouTube's own navigate event, and poll as a
 * fallback so we catch every trip into /shorts/.
 */
(function () {
  "use strict";

  var SHORTS_RE = /^\/shorts(\/|$)/;
  var HOME = "https://www.youtube.com/feed/subscriptions";

  var MESSAGES = [
    "This is not the content that pays your rent.",
    "Your future self is watching. They are not impressed.",
    "Zero shorts today would look great on you.",
    "You opened this to do something. It was not this.",
    "The algorithm is winning. You can take it back.",
    "Ten seconds each, and somehow the whole evening is gone.",
    "You are capable of so much more than a thumb flick.",
    "Nothing down here will matter tomorrow. Go make something that does.",
    "Real people are building things right now. Be one of them.",
    "Close the tab. You already know you should.",
    "Dopamine on layaway. The bill always comes.",
    "Be honest, you were not looking for anything.",
    "That project you keep putting off says hi.",
    "Scrolling is easy. That is exactly why it is not worth it."
  ];

  var overlayEl = null;
  var pauseTimer = null;
  var msgTimer = null;
  var mouseHandler = null;
  var lastPath = null;

  function isShorts() {
    return SHORTS_RE.test(location.pathname);
  }

  function pauseAllVideos() {
    var vids = document.querySelectorAll("video");
    for (var i = 0; i < vids.length; i++) {
      try {
        vids[i].pause();
        vids[i].muted = true;
      } catch (e) {}
    }
  }

  function randomMessage() {
    return MESSAGES[Math.floor(Math.random() * MESSAGES.length)];
  }

  function eyeSVG() {
    // Two eyes. The .ytsb-iris groups are moved by JS to track the cursor;
    // the blink is a pure CSS animation on each .ytsb-eye.
    return (
      '<svg class="ytsb-eyes" viewBox="0 0 320 150" aria-hidden="true">' +
      eyeGroup(80) +
      eyeGroup(240) +
      "</svg>"
    );
  }

  function eyeGroup(cx) {
    return (
      '<g class="ytsb-eye">' +
      '<ellipse class="ytsb-white" cx="' + cx + '" cy="75" rx="62" ry="52"></ellipse>' +
      '<g class="ytsb-iris" data-cx="' + cx + '" data-cy="75">' +
      '<circle cx="' + cx + '" cy="75" r="30" fill="#3f74c9"></circle>' +
      '<circle cx="' + cx + '" cy="75" r="15" fill="#0a0a0c"></circle>' +
      '<circle cx="' + (cx - 10) + '" cy="65" r="6" fill="#ffffff"></circle>' +
      "</g>" +
      // heavy judgmental brow
      '<path class="ytsb-brow" d="M ' + (cx - 60) + ' 24 L ' + (cx + 60) + ' 8" ' +
      'stroke="#e8e8ee" stroke-width="12" stroke-linecap="round" fill="none"></path>' +
      "</g>"
    );
  }

  function buildOverlay() {
    var wrap = document.createElement("div");
    wrap.id = "ytsb-overlay";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.innerHTML =
      '<div class="ytsb-card">' +
      eyeSVG() +
      '<div class="ytsb-title">Caught you.</div>' +
      '<div class="ytsb-msg"></div>' +
      '<button class="ytsb-btn" type="button">Get me out of here</button>' +
      '<div class="ytsb-sub">Discipline is doing its job.</div>' +
      "</div>";

    wrap.querySelector(".ytsb-msg").textContent = randomMessage();
    wrap.querySelector(".ytsb-btn").addEventListener("click", function () {
      location.href = HOME;
    });
    return wrap;
  }

  function attachEyeTracking() {
    var irises = overlayEl.querySelectorAll(".ytsb-iris");
    var svg = overlayEl.querySelector(".ytsb-eyes");
    var MAX = 16; // max pupil travel in viewBox units

    mouseHandler = function (ev) {
      if (!svg) return;
      var rect = svg.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      var vbW = 320, vbH = 150;
      for (var i = 0; i < irises.length; i++) {
        var iris = irises[i];
        var cx = parseFloat(iris.getAttribute("data-cx"));
        var cy = parseFloat(iris.getAttribute("data-cy"));
        // eye centre in client coordinates
        var ex = rect.left + (cx / vbW) * rect.width;
        var ey = rect.top + (cy / vbH) * rect.height;
        var dx = ev.clientX - ex;
        var dy = ev.clientY - ey;
        var len = Math.sqrt(dx * dx + dy * dy);
        var ox = 0, oy = 0;
        if (len > 0.001) {
          ox = (dx / len) * MAX;
          oy = (dy / len) * MAX;
        }
        iris.setAttribute("transform", "translate(" + ox.toFixed(1) + "," + oy.toFixed(1) + ")");
      }
    };
    window.addEventListener("mousemove", mouseHandler, true);
  }

  function showOverlay() {
    if (overlayEl) return;
    pauseAllVideos();

    overlayEl = buildOverlay();
    (document.body || document.documentElement).appendChild(overlayEl);
    document.documentElement.classList.add("ytsb-locked");

    attachEyeTracking();

    // YouTube keeps trying to autoplay; keep it paused and muted while blocked.
    pauseTimer = setInterval(pauseAllVideos, 400);
    // Rotate the message so it stays interesting if you linger.
    msgTimer = setInterval(function () {
      var m = overlayEl && overlayEl.querySelector(".ytsb-msg");
      if (m) m.textContent = randomMessage();
    }, 6000);
  }

  function removeOverlay() {
    if (!overlayEl) return;
    if (mouseHandler) {
      window.removeEventListener("mousemove", mouseHandler, true);
      mouseHandler = null;
    }
    clearInterval(pauseTimer);
    clearInterval(msgTimer);
    pauseTimer = msgTimer = null;
    overlayEl.remove();
    overlayEl = null;
    document.documentElement.classList.remove("ytsb-locked");
  }

  function sync() {
    if (isShorts()) {
      showOverlay();
    } else {
      removeOverlay();
    }
  }

  function watchNavigation() {
    // 1) YouTube's own SPA navigation event.
    document.addEventListener("yt-navigate-finish", sync, true);
    // 2) Back/forward.
    window.addEventListener("popstate", sync);
    // 3) pushState / replaceState (patched to notify us).
    ["pushState", "replaceState"].forEach(function (fn) {
      var orig = history[fn];
      if (typeof orig !== "function") return;
      history[fn] = function () {
        var r = orig.apply(this, arguments);
        setTimeout(sync, 0);
        return r;
      };
    });
    // 4) Belt-and-suspenders fallback: poll for path changes.
    setInterval(function () {
      if (location.pathname !== lastPath) {
        lastPath = location.pathname;
        sync();
      }
    }, 500);
  }

  function init() {
    lastPath = location.pathname;
    watchNavigation();
    sync();
    // In case the very first paint hasn't happened yet.
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", sync);
    }
  }

  // Expose for the local test harness (demo/demo.html) without auto-running.
  try {
    window.__ytShortsBlocker = {
      show: showOverlay,
      hide: removeOverlay,
      isShorts: isShorts,
      sync: sync
    };
  } catch (e) {}

  // Only auto-run on the real site.
  if (/(^|\.)youtube\.com$/.test(location.hostname)) {
    init();
  }
})();
