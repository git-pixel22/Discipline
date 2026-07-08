/*
 * Discipline
 * Detects YouTube Shorts, pauses the video, and covers the page with a
 * judgmental overlay (mouse-tracking eyes + a rotating funny message).
 *
 * YouTube is a single-page app, so a plain page-load check is not enough.
 * We watch YouTube's own navigate event plus history API calls so we catch
 * every trip into /shorts/ — no polling.
 *
 * Performance notes:
 * - mousemove only records the pointer position; all geometry and DOM writes
 *   happen at most once per display frame inside requestAnimationFrame.
 * - The SVG's bounding rect is measured once (and on resize), never per event.
 * - Autoplay is stopped by a capture-phase "play" listener instead of a timer.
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

  // SVG viewBox dimensions and pupil travel limit, in viewBox units.
  var VB_W = 320, VB_H = 150, MAX_TRAVEL = 16;
  // Fraction of the remaining distance the pupil covers each frame.
  var EASE = 0.35;

  var overlayEl = null;
  var msgTimer = null;
  var mouseHandler = null;
  var playHandler = null;
  var resizeHandler = null;
  var rafId = null;
  var svgRect = null;
  var irisState = []; // per eye: { el, cx, cy, x, y }
  var pointerX = 0, pointerY = 0, hasPointer = false;

  function isShorts() {
    return SHORTS_RE.test(location.pathname);
  }

  function pauseAllVideos() {
    var vids = document.querySelectorAll("video");
    for (var i = 0; i < vids.length; i++) {
      try {
        vids[i].pause();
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
      '<svg class="ytsb-eyes" viewBox="0 0 ' + VB_W + " " + VB_H + '" aria-hidden="true">' +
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

  // One animation-frame step: ease each pupil toward the cursor direction.
  // Runs only while the pupils are still catching up, then stops itself.
  function eyeStep() {
    rafId = null;
    if (!overlayEl || !svgRect || !svgRect.width || !hasPointer) return;
    var busy = false;
    for (var i = 0; i < irisState.length; i++) {
      var s = irisState[i];
      // eye centre in client coordinates (from the cached rect)
      var ex = svgRect.left + (s.cx / VB_W) * svgRect.width;
      var ey = svgRect.top + (s.cy / VB_H) * svgRect.height;
      var dx = pointerX - ex;
      var dy = pointerY - ey;
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      var tx = (dx / len) * MAX_TRAVEL;
      var ty = (dy / len) * MAX_TRAVEL;
      s.x += (tx - s.x) * EASE;
      s.y += (ty - s.y) * EASE;
      if (Math.abs(tx - s.x) > 0.1 || Math.abs(ty - s.y) > 0.1) busy = true;
      s.el.setAttribute("transform", "translate(" + s.x.toFixed(2) + "," + s.y.toFixed(2) + ")");
    }
    if (busy) rafId = requestAnimationFrame(eyeStep);
  }

  function attachEyeTracking() {
    var svg = overlayEl.querySelector(".ytsb-eyes");
    var irises = overlayEl.querySelectorAll(".ytsb-iris");

    irisState = [];
    for (var i = 0; i < irises.length; i++) {
      irisState.push({
        el: irises[i],
        cx: parseFloat(irises[i].getAttribute("data-cx")),
        cy: parseFloat(irises[i].getAttribute("data-cy")),
        x: 0,
        y: 0
      });
    }

    var measure = function () {
      svgRect = svg.getBoundingClientRect();
    };
    measure();
    // Re-measure once after the entrance animation settles, and on resize.
    setTimeout(measure, 600);
    resizeHandler = measure;
    window.addEventListener("resize", resizeHandler);

    // The hot path: store two numbers, schedule one frame. Nothing else.
    mouseHandler = function (ev) {
      pointerX = ev.clientX;
      pointerY = ev.clientY;
      hasPointer = true;
      if (rafId === null) rafId = requestAnimationFrame(eyeStep);
    };
    window.addEventListener("mousemove", mouseHandler, true);
  }

  function showOverlay() {
    if (overlayEl) return;

    overlayEl = buildOverlay();
    (document.body || document.documentElement).appendChild(overlayEl);
    document.documentElement.classList.add("ytsb-locked");

    attachEyeTracking();

    // Stop whatever is playing now, then instantly re-pause any autoplay
    // attempt. Event-driven: costs nothing while nothing tries to play.
    pauseAllVideos();
    playHandler = function (ev) {
      var t = ev.target;
      if (t && t.tagName === "VIDEO") {
        try {
          t.pause();
        } catch (e) {}
      }
    };
    document.addEventListener("play", playHandler, true);

    // Rotate the message so it stays interesting if you linger.
    msgTimer = setInterval(function () {
      var m = overlayEl && overlayEl.querySelector(".ytsb-msg");
      if (m) m.textContent = randomMessage();
    }, 6000);
  }

  function removeOverlay() {
    if (!overlayEl) return;
    window.removeEventListener("mousemove", mouseHandler, true);
    window.removeEventListener("resize", resizeHandler);
    document.removeEventListener("play", playHandler, true);
    mouseHandler = resizeHandler = playHandler = null;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    clearInterval(msgTimer);
    msgTimer = null;
    irisState = [];
    svgRect = null;
    hasPointer = false;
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
  }

  function init() {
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
