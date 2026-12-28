(function (global) {
  'use strict';

  var reducedMotionQuery =
    typeof global.matchMedia === 'function'
      ? global.matchMedia('(prefers-reduced-motion: reduce)')
      : null;

  var finePointerQuery =
    typeof global.matchMedia === 'function'
      ? global.matchMedia('(hover: hover) and (pointer: fine)')
      : null;

  function prefersReducedMotion() {
    return !!(reducedMotionQuery && reducedMotionQuery.matches);
  }

  function canHoverFinePointer() {
    return !!(finePointerQuery && finePointerQuery.matches);
  }

  function onMotionChange(cb) {
    if (!reducedMotionQuery) {
      return function () {};
    }
    var handler = function () {
      cb(reducedMotionQuery.matches);
    };
    if (typeof reducedMotionQuery.addEventListener === 'function') {
      reducedMotionQuery.addEventListener('change', handler);
      return function () {
        reducedMotionQuery.removeEventListener('change', handler);
      };
    }
    if (typeof reducedMotionQuery.addListener === 'function') {
      reducedMotionQuery.addListener(handler);
      return function () {
        reducedMotionQuery.removeListener(handler);
      };
    }
    return function () {};
  }

  function getTheme() {
    var root = document.documentElement;
    return root && root.dataset && root.dataset.theme === 'dark' ? 'dark' : 'light';
  }

  function isCompactViewport() {
    var w = global.innerWidth || (document.documentElement && document.documentElement.clientWidth) || 1280;
    return w < 768;
  }

  function clamp(num, min, max) {
    return num < min ? min : num > max ? max : num;
  }

  function rand(min, max) {
    return min + Math.random() * (max - min);
  }

  function easeOutExpo(t) {
    return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
  }

  function rgba(rgb, alpha) {
    return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + alpha.toFixed(4) + ')';
  }

  function damp(current, target, strength, dt) {
    var k = 1 - Math.pow(1 - strength, clamp(dt * 60, 0.25, 3));
    return current + (target - current) * k;
  }

  function getScrollTop() {
    return global.pageYOffset || (document.documentElement && document.documentElement.scrollTop) || 0;
  }

  /* -------------------------------------------------------------------------- */
  /* 1. Zero-GC 60fps Ambient Bokeh Sprite Canvas                               */
  /* -------------------------------------------------------------------------- */

  var AMBIENT_PALETTES = {
    light: {
      bokeh: [
        [218, 178, 122], // warm champagne gold
        [208, 134, 130], // soft rosewood blush
        [244, 224, 198]  // warm ivory pearl
      ],
      mote: [194, 152, 96],
      petal: [210, 146, 142],
      bokehAlpha: 0.16,
      moteAlpha: 0.34,
      petalAlpha: 0.24
    },
    dark: {
      bokeh: [
        [215, 170, 108], // candlelit antique gold
        [212, 128, 126], // muted twilight rose
        [238, 214, 186]  // soft warm candle ivory
      ],
      mote: [228, 190, 128],
      petal: [222, 138, 136],
      bokehAlpha: 0.11,
      moteAlpha: 0.42,
      petalAlpha: 0.16
    }
  };

  function buildBokehSprite(rgb, size) {
    var sprite = document.createElement('canvas');
    sprite.width = size;
    sprite.height = size;
    var sctx = sprite.getContext && sprite.getContext('2d');
    if (!sctx) {
      return null;
    }
    var half = size * 0.5;
    var grad = sctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, rgba(rgb, 1));
    grad.addColorStop(0.45, rgba(rgb, 0.5));
    grad.addColorStop(0.78, rgba(rgb, 0.14));
    grad.addColorStop(1, rgba(rgb, 0));
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, size, size);
    return sprite;
  }

  function initAmbientCanvas(canvas) {
    if (!canvas || typeof canvas.getContext !== 'function') {
      return { refresh: function () {}, destroy: function () {} };
    }
    var ctx = canvas.getContext('2d');
    if (!ctx) {
      return { refresh: function () {}, destroy: function () {} };
    }

    var width = 0;
    var height = 0;
    var dpr = 1;
    var rafId = 0;
    var lastTime = 0;
    var destroyed = false;
    var resizeTimer = 0;
    var activeTheme = getTheme();
    var sprites = [];

    var bokehs = [];
    var motes = [];
    var petals = [];

    function rebuildSprites() {
      var palette = AMBIENT_PALETTES[activeTheme] || AMBIENT_PALETTES.light;
      sprites = [];
      for (var i = 0; i < palette.bokeh.length; i++) {
        sprites.push(buildBokehSprite(palette.bokeh[i], 96));
      }
    }

    function seedParticles() {
      var compact = isCompactViewport();
      var bokehCount = compact ? 5 : 8;
      var moteCount = compact ? 7 : 13;
      var petalCount = compact ? 2 : 4;
      var minDim = Math.min(width, height);

      bokehs = [];
      for (var i = 0; i < bokehCount; i++) {
        var radius = rand(minDim * 0.11, minDim * 0.27);
        bokehs.push({
          x: rand(0, width),
          y: rand(0, height),
          r: radius,
          d: radius * 2,
          vx: rand(-8, 8),
          vy: rand(-5.5, 5.5),
          spriteIdx: i % 3,
          phase: rand(0, Math.PI * 2),
          pulseSpeed: rand(0.22, 0.5),
          alphaScale: rand(0.62, 1.1)
        });
      }

      motes = [];
      for (var j = 0; j < moteCount; j++) {
        motes.push({
          x: rand(0, width),
          y: rand(0, height),
          r: rand(0.95, 2.2),
          vx: rand(-4.5, 4.5),
          vy: rand(-12, -4),
          swaySpeed: rand(0.38, 0.85),
          phase: rand(0, Math.PI * 2),
          alphaScale: rand(0.4, 1)
        });
      }

      petals = [];
      for (var k = 0; k < petalCount; k++) {
        petals.push({
          x: rand(0, width),
          y: rand(0, height),
          size: rand(5.5, 10),
          vx: rand(6, 15),
          vy: rand(9, 19),
          rot: rand(0, Math.PI * 2),
          rotSpeed: rand(-0.4, 0.4),
          swayPhase: rand(0, Math.PI * 2),
          swaySpeed: rand(0.55, 1.1),
          alphaScale: rand(0.6, 1)
        });
      }
    }

    function resize() {
      dpr = Math.min(global.devicePixelRatio || 1, 1.5);
      width = global.innerWidth || document.documentElement.clientWidth || 1280;
      height = global.innerHeight || document.documentElement.clientHeight || 800;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (bokehs.length === 0) {
        seedParticles();
      }
    }

    function drawFrame(now, dt) {
      var palette = AMBIENT_PALETTES[activeTheme] || AMBIENT_PALETTES.light;
      var t = now * 0.001;

      ctx.clearRect(0, 0, width, height);

      // Fast offscreen-sprite bokeh blits (zero per-frame gradient allocations)
      for (var i = 0; i < bokehs.length; i++) {
        var b = bokehs[i];
        if (dt > 0) {
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          var pad = b.r;
          if (b.x < -pad) b.x = width + pad;
          if (b.x > width + pad) b.x = -pad;
          if (b.y < -pad) b.y = height + pad;
          if (b.y > height + pad) b.y = -pad;
        }
        var sprite = sprites[b.spriteIdx];
        if (!sprite) {
          continue;
        }
        var pulse = 0.8 + 0.2 * Math.sin(t * b.pulseSpeed + b.phase);
        ctx.globalAlpha = palette.bokehAlpha * b.alphaScale * pulse;
        ctx.drawImage(sprite, b.x - b.r, b.y - b.r, b.d, b.d);
      }

      // Delicate floating dust motes
      ctx.fillStyle = rgba(palette.mote, 1);
      for (var j = 0; j < motes.length; j++) {
        var m = motes[j];
        if (dt > 0) {
          m.x += (m.vx + Math.sin(t * m.swaySpeed + m.phase) * 6.5) * dt;
          m.y += m.vy * dt;
          if (m.y < -12) {
            m.y = height + 12;
            m.x = rand(0, width);
          }
          if (m.x < -12) m.x = width + 12;
          if (m.x > width + 12) m.x = -12;
        }
        var twinkle = 0.55 + 0.45 * Math.sin(t * (m.swaySpeed * 1.35) + m.phase);
        ctx.globalAlpha = palette.moteAlpha * m.alphaScale * twinkle;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Whisper-light drifting petals
      ctx.fillStyle = rgba(palette.petal, 1);
      for (var k = 0; k < petals.length; k++) {
        var p = petals[k];
        if (dt > 0) {
          p.x += (p.vx + Math.sin(t * p.swaySpeed + p.swayPhase) * 12) * dt;
          p.y += p.vy * dt;
          p.rot += p.rotSpeed * dt;
          if (p.y > height + 24) {
            p.y = -24;
            p.x = rand(-40, width * 0.9);
          }
          if (p.x > width + 32) {
            p.x = -28;
          }
        }
        var swayScale = 0.55 + 0.45 * Math.cos(t * p.swaySpeed + p.swayPhase);
        ctx.globalAlpha = palette.petalAlpha * p.alphaScale;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, swayScale);
        ctx.beginPath();
        ctx.moveTo(0, -p.size);
        ctx.bezierCurveTo(p.size * 0.9, -p.size * 0.65, p.size * 0.75, p.size * 0.75, 0, p.size);
        ctx.bezierCurveTo(-p.size * 0.75, p.size * 0.75, -p.size * 0.9, -p.size * 0.65, 0, -p.size);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      ctx.globalAlpha = 1;
    }

    function stopLoop() {
      if (rafId) {
        global.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    function tick(now) {
      if (destroyed || document.hidden || prefersReducedMotion()) {
        rafId = 0;
        return;
      }
      var dt = lastTime ? Math.min((now - lastTime) * 0.001, 0.05) : 0.016;
      lastTime = now;
      drawFrame(now, dt);
      rafId = global.requestAnimationFrame(tick);
    }

    function startLoop() {
      stopLoop();
      if (destroyed || document.hidden) {
        return;
      }
      if (prefersReducedMotion()) {
        drawFrame(performance.now(), 0);
        return;
      }
      lastTime = 0;
      rafId = global.requestAnimationFrame(tick);
    }

    function syncTheme() {
      var next = getTheme();
      if (next !== activeTheme || sprites.length === 0) {
        activeTheme = next;
        rebuildSprites();
      }
      if (prefersReducedMotion()) {
        drawFrame(performance.now(), 0);
      }
    }

    function onVisibilityChange() {
      if (document.hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    }

    function onResize() {
      global.clearTimeout(resizeTimer);
      resizeTimer = global.setTimeout(function () {
        if (destroyed) return;
        var prevW = width || 1;
        var prevH = height || 1;
        resize();
        for (var i = 0; i < bokehs.length; i++) {
          bokehs[i].x = (bokehs[i].x / prevW) * width;
          bokehs[i].y = (bokehs[i].y / prevH) * height;
        }
        for (var j = 0; j < motes.length; j++) {
          motes[j].x = (motes[j].x / prevW) * width;
          motes[j].y = (motes[j].y / prevH) * height;
        }
        for (var k = 0; k < petals.length; k++) {
          petals[k].x = (petals[k].x / prevW) * width;
          petals[k].y = (petals[k].y / prevH) * height;
        }
        if (prefersReducedMotion()) {
          drawFrame(performance.now(), 0);
        }
      }, 150);
    }

    var themeObserver = null;
    if (typeof global.MutationObserver === 'function') {
      themeObserver = new global.MutationObserver(syncTheme);
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme']
      });
    }

    var offMotion = onMotionChange(startLoop);

    rebuildSprites();
    resize();
    document.addEventListener('visibilitychange', onVisibilityChange);
    global.addEventListener('resize', onResize, { passive: true });
    startLoop();

    return {
      refresh: syncTheme,
      destroy: function () {
        destroyed = true;
        stopLoop();
        global.clearTimeout(resizeTimer);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        global.removeEventListener('resize', onResize);
        if (themeObserver) {
          themeObserver.disconnect();
        }
        offMotion();
      }
    };
  }

  /* -------------------------------------------------------------------------- */
  /* 2. Unified Lerped rAF Scroll Engine (Progress Bar + Parallax)              */
  /* -------------------------------------------------------------------------- */

  var scrollEngine = (function () {
    var initialized = false;
    var rafId = 0;
    var lastTime = 0;
    var targetY = 0;
    var currentY = 0;
    var maxScroll = 0;
    var vh = 800;
    var progressBar = null;
    var lastRatio = -1;
    var parallaxItems = [];
    var resizeObserver = null;
    var measureRaf = 0;

    function measureAll() {
      measureRaf = 0;
      var doc = document.documentElement;
      vh = global.innerHeight || (doc && doc.clientHeight) || 800;
      var scrollHeight = Math.max(
        (doc && doc.scrollHeight) || 0,
        (document.body && document.body.scrollHeight) || 0
      );
      maxScroll = Math.max(0, scrollHeight - vh);
      targetY = getScrollTop();

      // Measure baseline offsets once outside the hot scroll loop (zero thrashing)
      var sy = targetY;
      for (var i = 0; i < parallaxItems.length; i++) {
        var item = parallaxItems[i];
        var el = item.el;
        if (!el || !el.isConnected) {
          continue;
        }
        var prevTransform = el.style.transform;
        el.style.transform = '';
        var rect = el.getBoundingClientRect();
        item.baseTop = rect.top + sy;
        item.height = rect.height;
        el.style.transform = prevTransform;
      }

      if (prefersReducedMotion()) {
        currentY = targetY;
        applyFrame();
      } else {
        wake();
      }
    }

    function scheduleMeasure() {
      if (!measureRaf) {
        measureRaf = global.requestAnimationFrame(measureAll);
      }
    }

    function applyFrame(force) {
      if (progressBar) {
        var ratio = maxScroll > 0 ? clamp(currentY / maxScroll, 0, 1) : 0;
        if (force || Math.abs(ratio - lastRatio) > 0.0004) {
          lastRatio = ratio;
          progressBar.style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
        }
      }

      if (prefersReducedMotion()) {
        for (var r = 0; r < parallaxItems.length; r++) {
          var pItem = parallaxItems[r];
          if (pItem.lastOffset !== 0) {
            pItem.el.style.transform = '';
            pItem.lastOffset = 0;
          }
        }
        return;
      }

      var viewCenter = currentY + vh * 0.5;
      var minVis = currentY - 260;
      var maxVis = currentY + vh + 260;

      for (var i = 0; i < parallaxItems.length; i++) {
        var item = parallaxItems[i];
        if (!item.el || !item.el.isConnected) {
          continue;
        }
        var top = item.baseTop;
        var bottom = top + item.height;
        if (bottom < minVis || top > maxVis) {
          continue;
        }
        var elCenter = top + item.height * 0.5;
        var offset = clamp((viewCenter - elCenter) * item.strength, -88, 88);
        if (Math.abs(offset - item.lastOffset) > 0.04) {
          item.lastOffset = offset;
          item.el.style.transform = 'translate3d(0,' + offset.toFixed(2) + 'px,0)';
        }
      }
    }

    function tick(now) {
      var dt = lastTime ? Math.min((now - lastTime) * 0.001, 0.05) : 0.016;
      lastTime = now;

      var diff = targetY - currentY;
      if (prefersReducedMotion() || Math.abs(diff) < 0.08) {
        currentY = targetY;
        applyFrame(true);
        rafId = 0;
        lastTime = 0;
        return; // Sleep cleanly at 0% idle CPU
      }

      currentY = damp(currentY, targetY, 0.14, dt);
      applyFrame();
      rafId = global.requestAnimationFrame(tick);
    }

    function wake() {
      if (!rafId) {
        lastTime = 0;
        rafId = global.requestAnimationFrame(tick);
      }
    }

    function onScroll() {
      targetY = getScrollTop();
      if (prefersReducedMotion()) {
        currentY = targetY;
        applyFrame();
        return;
      }
      wake();
    }

    function ensureInit() {
      if (initialized) {
        return;
      }
      initialized = true;
      currentY = getScrollTop();
      targetY = currentY;
      global.addEventListener('scroll', onScroll, { passive: true });
      global.addEventListener('resize', scheduleMeasure, { passive: true });

      if (typeof global.ResizeObserver === 'function' && document.body) {
        resizeObserver = new global.ResizeObserver(scheduleMeasure);
        resizeObserver.observe(document.body);
      }

      onMotionChange(function () {
        lastRatio = -1;
        scheduleMeasure();
      });
    }

    function setProgressBar(barEl) {
      ensureInit();
      progressBar = barEl || null;
      lastRatio = -1;
      if (progressBar) {
        progressBar.style.transformOrigin = '0 50%';
        progressBar.style.willChange = 'transform';
      }
      measureAll();
    }

    function clearParallaxByRoot(root) {
      var kept = [];
      for (var i = 0; i < parallaxItems.length; i++) {
        if (parallaxItems[i].root !== root) {
          kept.push(parallaxItems[i]);
        }
      }
      parallaxItems = kept;
    }

    function registerParallax(root) {
      ensureInit();
      var scope = root || document;
      clearParallaxByRoot(scope);

      var nodes = scope.querySelectorAll('[data-parallax]');
      for (var i = 0; i < nodes.length; i++) {
        var el = nodes[i];
        var rawStrength = parseFloat(el.getAttribute('data-parallax'));
        var strength = Number.isFinite(rawStrength) ? rawStrength : 0.12;
        parallaxItems.push({
          root: scope,
          el: el,
          strength: strength,
          baseTop: 0,
          height: 0,
          lastOffset: 99999
        });
      }
      measureAll();
    }

    return {
      setProgressBar: setProgressBar,
      registerParallax: registerParallax,
      clearParallaxByRoot: clearParallaxByRoot,
      refresh: measureAll,
      scheduleMeasure: scheduleMeasure
    };
  })();

  function initScrollProgress(barEl) {
    if (!barEl) {
      return { update: function () {}, destroy: function () {} };
    }
    scrollEngine.setProgressBar(barEl);
    return {
      update: function () {
        scrollEngine.refresh();
      },
      destroy: function () {
        scrollEngine.setProgressBar(null);
      }
    };
  }

  function initParallax(root) {
    var scope = root || document;
    scrollEngine.registerParallax(scope);
    return {
      refresh: function () {
        scrollEngine.refresh();
      },
      destroy: function () {
        scrollEngine.clearParallaxByRoot(scope);
      }
    };
  }

  /* -------------------------------------------------------------------------- */
  /* 3. Butter-Smooth Scroll Reveal Observer                                    */
  /* -------------------------------------------------------------------------- */

  var revealObservers = new WeakMap();

  function capRevealDelay(el) {
    if (!el || !el.style || typeof el.style.getPropertyValue !== 'function') {
      return;
    }
    var raw = el.style.getPropertyValue('--reveal-delay');
    if (!raw) {
      return;
    }
    var trimmed = raw.trim();
    var ms = NaN;
    if (trimmed.slice(-2) === 'ms') {
      ms = parseFloat(trimmed);
    } else if (trimmed.slice(-1) === 's') {
      ms = parseFloat(trimmed) * 1000;
    }
    if (Number.isFinite(ms) && ms > 280) {
      el.style.setProperty('--reveal-delay', '280ms');
    }
  }

  function initScrollObserver(root) {
    var scope = root || document;
    var elements = scope.querySelectorAll('[data-reveal]');
    if (!elements.length) {
      return;
    }

    if (prefersReducedMotion() || typeof global.IntersectionObserver !== 'function') {
      for (var i = 0; i < elements.length; i++) {
        elements[i].classList.add('is-visible');
      }
      return;
    }

    var prevObserver = revealObservers.get(scope);
    if (prevObserver) {
      prevObserver.disconnect();
    }

    var observer = new global.IntersectionObserver(
      function (entries) {
        for (var j = 0; j < entries.length; j++) {
          var entry = entries[j];
          if (entry.isIntersecting || entry.intersectionRatio > 0) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        }
      },
      {
        rootMargin: '0px 0px -6% 0px',
        threshold: 0.06
      }
    );

    var vh = global.innerHeight || document.documentElement.clientHeight || 800;
    for (var k = 0; k < elements.length; k++) {
      var el = elements[k];
      capRevealDelay(el);
      if (el.classList.contains('is-visible')) {
        continue;
      }
      var rect = el.getBoundingClientRect();
      if (rect.top < vh * 0.96 && rect.bottom > 0) {
        el.classList.add('is-visible');
      } else {
        observer.observe(el);
      }
    }

    revealObservers.set(scope, observer);
  }

  /* -------------------------------------------------------------------------- */
  /* 4. Shared Spring-Lerped Tilt + Liquid Glass Caustic Sheen Engine           */
  /* -------------------------------------------------------------------------- */

  var MAX_TILT = 5.2;

  var pointerSpringEngine = (function () {
    var boundTilt = new WeakSet();
    var boundGlass = new WeakSet();
    var states = new WeakMap();
    var activeStates = [];
    var rafId = 0;
    var lastTime = 0;
    var rectDirty = false;
    var listenersInstalled = false;

    function installInvalidationListeners() {
      if (listenersInstalled) {
        return;
      }
      listenersInstalled = true;
      var markDirty = function () {
        rectDirty = true;
      };
      global.addEventListener('scroll', markDirty, { passive: true });
      global.addEventListener('resize', markDirty, { passive: true });
    }

    function getState(el) {
      var state = states.get(el);
      if (!state) {
        state = {
          el: el,
          isTilt: false,
          isGlass: false,
          cx: 0.5,
          cy: 0.5,
          tx: 0.5,
          ty: 0.5,
          rect: null,
          active: false
        };
        states.set(el, state);
      }
      return state;
    }

    function enqueue(state) {
      if (!state.active) {
        state.active = true;
        activeStates.push(state);
      }
      if (!rafId) {
        lastTime = 0;
        rafId = global.requestAnimationFrame(tick);
      }
    }

    function tick(now) {
      var dt = lastTime ? Math.min((now - lastTime) * 0.001, 0.05) : 0.016;
      lastTime = now;

      for (var i = activeStates.length - 1; i >= 0; i--) {
        var s = activeStates[i];
        if (!s.el || !s.el.isConnected) {
          s.active = false;
          activeStates.splice(i, 1);
          continue;
        }

        s.cx = damp(s.cx, s.tx, 0.16, dt);
        s.cy = damp(s.cy, s.ty, 0.16, dt);

        var done = Math.abs(s.tx - s.cx) < 0.001 && Math.abs(s.ty - s.cy) < 0.001;
        if (done) {
          s.cx = s.tx;
          s.cy = s.ty;
        }

        var pxPct = (s.cx * 100).toFixed(2) + '%';
        var pyPct = (s.cy * 100).toFixed(2) + '%';

        if (s.isGlass) {
          s.el.style.setProperty('--mx', pxPct);
          s.el.style.setProperty('--my', pyPct);
        }
        if (s.isTilt) {
          var tiltY = (s.cx - 0.5) * 2 * MAX_TILT;
          var tiltX = (0.5 - s.cy) * 2 * MAX_TILT;
          s.el.style.setProperty('--tilt-x', tiltX.toFixed(2) + 'deg');
          s.el.style.setProperty('--tilt-y', tiltY.toFixed(2) + 'deg');
          s.el.style.setProperty('--sheen-x', pxPct);
          s.el.style.setProperty('--sheen-y', pyPct);
        }

        if (done) {
          s.active = false;
          activeStates.splice(i, 1);
        }
      }

      if (activeStates.length > 0) {
        rafId = global.requestAnimationFrame(tick);
      } else {
        rafId = 0;
        lastTime = 0;
      }
    }

    function bindElement(el, role) {
      var state = getState(el);
      if (role === 'tilt') {
        state.isTilt = true;
      }
      if (role === 'glass') {
        state.isGlass = true;
      }
      if (state.listenersBound) {
        return;
      }
      state.listenersBound = true;
      installInvalidationListeners();

      el.addEventListener('pointerenter', function (e) {
        if (prefersReducedMotion() || (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen')) {
          return;
        }
        state.rect = el.getBoundingClientRect();
        rectDirty = false;
      }, { passive: true });

      el.addEventListener('pointermove', function (e) {
        if (prefersReducedMotion() || (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen')) {
          return;
        }
        if (!state.rect || rectDirty) {
          state.rect = el.getBoundingClientRect();
          rectDirty = false;
        }
        var r = state.rect;
        if (!r || !r.width || !r.height) {
          return;
        }
        state.tx = clamp((e.clientX - r.left) / r.width, 0, 1);
        state.ty = clamp((e.clientY - r.top) / r.height, 0, 1);
        enqueue(state);
      }, { passive: true });

      function reset() {
        state.rect = null;
        state.tx = 0.5;
        state.ty = 0.5;
        enqueue(state);
      }

      el.addEventListener('pointerleave', reset, { passive: true });
      el.addEventListener('pointercancel', reset, { passive: true });
    }

    return {
      registerTilt: function (root) {
        var scope = root || document;
        var cards = scope.querySelectorAll('[data-tilt]');
        if (!cards.length || !canHoverFinePointer() || prefersReducedMotion()) {
          return;
        }
        for (var i = 0; i < cards.length; i++) {
          var card = cards[i];
          if (boundTilt.has(card)) {
            continue;
          }
          boundTilt.add(card);
          card.setAttribute('data-tilt-bound', '1');
          bindElement(card, 'tilt');
        }
      },
      registerGlass: function (root) {
        var scope = root || document;
        var panels = scope.querySelectorAll('[data-glass]');
        if (!panels.length || !canHoverFinePointer() || prefersReducedMotion()) {
          return;
        }
        for (var i = 0; i < panels.length; i++) {
          var panel = panels[i];
          if (boundGlass.has(panel)) {
            continue;
          }
          boundGlass.add(panel);
          bindElement(panel, 'glass');
        }
      }
    };
  })();

  function initTiltCards(root) {
    pointerSpringEngine.registerTilt(root);
  }

  function initGlassSheen(root) {
    pointerSpringEngine.registerGlass(root);
  }

  /* -------------------------------------------------------------------------- */
  /* 5. Sliding Liquid Glass Pill Indicator                                     */
  /* -------------------------------------------------------------------------- */

  var pillInstances = new WeakMap();

  function initSlidingPill(container, itemSelector, activeClass) {
    var noopHandle = { update: function () {}, destroy: function () {} };
    if (!container || typeof container.querySelector !== 'function') {
      return noopHandle;
    }

    var prev = pillInstances.get(container);
    if (prev && typeof prev.destroy === 'function') {
      prev.destroy();
    }

    var cls = typeof activeClass === 'string' && activeClass ? activeClass : 'is-active';
    var sel = typeof itemSelector === 'string' && itemSelector ? itemSelector : 'button, a';
    var hasPlaced = false;
    var destroyed = false;
    var resizeObserver = null;
    var rafId = 0;

    if (typeof global.getComputedStyle === 'function') {
      var pos = global.getComputedStyle(container).position;
      if (pos === 'static') {
        container.style.position = 'relative';
      }
    }

    function ensurePill() {
      var existing = container.querySelector(':scope > .pill-glide') || container.querySelector('.pill-glide');
      if (existing && existing.parentNode === container) {
        return existing;
      }
      var el = document.createElement('span');
      el.className = 'pill-glide';
      el.setAttribute('aria-hidden', 'true');
      el.style.opacity = '0';
      if (container.firstChild) {
        container.insertBefore(el, container.firstChild);
      } else {
        container.appendChild(el);
      }
      hasPlaced = false;
      return el;
    }

    function findActiveItem() {
      var candidates = container.querySelectorAll(sel);
      for (var i = 0; i < candidates.length; i++) {
        if (candidates[i].classList && candidates[i].classList.contains(cls)) {
          return candidates[i];
        }
      }
      return container.querySelector('.' + cls);
    }

    function measure() {
      rafId = 0;
      if (destroyed || !container.isConnected) {
        return;
      }
      var pill = ensurePill();
      var active = findActiveItem();
      if (!active || active.offsetWidth === 0 || active.offsetHeight === 0) {
        pill.style.opacity = '0';
        return;
      }

      var x = active.offsetLeft;
      var y = active.offsetTop;
      var w = active.offsetWidth;
      var h = active.offsetHeight;

      if (!hasPlaced || prefersReducedMotion()) {
        pill.style.transition = 'none';
        pill.style.width = w + 'px';
        pill.style.height = h + 'px';
        pill.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
        pill.style.opacity = '1';
        void pill.offsetWidth;
        pill.style.transition = '';
        hasPlaced = true;
      } else {
        pill.style.width = w + 'px';
        pill.style.height = h + 'px';
        pill.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
        pill.style.opacity = '1';
      }
    }

    function scheduleUpdate() {
      if (destroyed) {
        return;
      }
      if (!rafId) {
        rafId = global.requestAnimationFrame(measure);
      }
    }

    global.addEventListener('resize', scheduleUpdate, { passive: true });
    if (typeof global.ResizeObserver === 'function') {
      resizeObserver = new global.ResizeObserver(scheduleUpdate);
      resizeObserver.observe(container);
    }

    measure();

    var handle = {
      update: scheduleUpdate,
      destroy: function () {
        destroyed = true;
        if (rafId) {
          global.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        global.removeEventListener('resize', scheduleUpdate);
        if (resizeObserver) {
          resizeObserver.disconnect();
          resizeObserver = null;
        }
        if (pillInstances.get(container) === handle) {
          pillInstances.delete(container);
        }
      }
    };

    pillInstances.set(container, handle);
    return handle;
  }

  /* -------------------------------------------------------------------------- */
  /* 6. Animated Counters (easeOutExpo)                                         */
  /* -------------------------------------------------------------------------- */

  var activeCounters = new WeakMap();
  var counterObservers = new WeakMap();

  function formatNumber(val) {
    return Math.round(val).toLocaleString('en-US');
  }

  function runCounter(el, target, suffix) {
    if (!el) {
      return;
    }
    var finalSuffix = typeof suffix === 'string' ? suffix : el.getAttribute('data-suffix') || '';
    var numericTarget = Number(target);
    if (!Number.isFinite(numericTarget)) {
      numericTarget = 0;
    }

    var prevRaf = activeCounters.get(el);
    if (prevRaf) {
      global.cancelAnimationFrame(prevRaf);
      activeCounters.delete(el);
    }

    el.setAttribute('data-counted', 'true');

    if (prefersReducedMotion() || numericTarget === 0) {
      el.textContent = formatNumber(numericTarget) + finalSuffix;
      return;
    }

    var duration = clamp(900 + Math.log10(Math.abs(numericTarget) + 10) * 260, 1000, 1750);
    var start = null;

    function step(now) {
      if (start === null) {
        start = now;
      }
      var progress = clamp((now - start) / duration, 0, 1);
      var current = numericTarget * easeOutExpo(progress);
      el.textContent = formatNumber(current) + finalSuffix;
      if (progress < 1) {
        var id = global.requestAnimationFrame(step);
        activeCounters.set(el, id);
      } else {
        el.textContent = formatNumber(numericTarget) + finalSuffix;
        activeCounters.delete(el);
      }
    }

    el.textContent = '0' + finalSuffix;
    var rafId = global.requestAnimationFrame(step);
    activeCounters.set(el, rafId);
  }

  function animateCounters(root) {
    var scope = root || document;
    var nodes = scope.querySelectorAll('[data-count]');
    if (!nodes.length) {
      return;
    }

    if (prefersReducedMotion() || typeof global.IntersectionObserver !== 'function') {
      for (var i = 0; i < nodes.length; i++) {
        var n = nodes[i];
        var val = parseFloat(n.getAttribute('data-count'));
        var suf = n.getAttribute('data-suffix') || '';
        n.textContent = formatNumber(Number.isFinite(val) ? val : 0) + suf;
        n.setAttribute('data-counted', 'true');
      }
      return;
    }

    var prevObs = counterObservers.get(scope);
    if (prevObs) {
      prevObs.disconnect();
    }

    var observer = new global.IntersectionObserver(
      function (entries) {
        for (var j = 0; j < entries.length; j++) {
          var entry = entries[j];
          if (entry.isIntersecting) {
            var el = entry.target;
            var target = parseFloat(el.getAttribute('data-count'));
            var suffix = el.getAttribute('data-suffix') || '';
            runCounter(el, target, suffix);
            observer.unobserve(el);
          }
        }
      },
      { threshold: 0.25 }
    );

    var vh = global.innerHeight || document.documentElement.clientHeight || 800;
    for (var k = 0; k < nodes.length; k++) {
      var node = nodes[k];
      if (node.getAttribute('data-counted') === 'true') {
        continue;
      }
      var rect = node.getBoundingClientRect();
      if (rect.top < vh * 0.92 && rect.bottom > 0) {
        runCounter(node, parseFloat(node.getAttribute('data-count')), node.getAttribute('data-suffix') || '');
      } else {
        observer.observe(node);
      }
    }

    counterObservers.set(scope, observer);
  }

  /* -------------------------------------------------------------------------- */
  /* 7. Lightweight Foil Confetti & Sparkle Celebration Burst                   */
  /* -------------------------------------------------------------------------- */

  var activeCelebrationCanvas = null;
  var activeCelebrationRaf = 0;

  function drawFourPointStar(ctx, size) {
    var inner = size * 0.28;
    ctx.beginPath();
    ctx.moveTo(0, -size);
    ctx.lineTo(inner, -inner);
    ctx.lineTo(size, 0);
    ctx.lineTo(inner, inner);
    ctx.lineTo(0, size);
    ctx.lineTo(-inner, inner);
    ctx.lineTo(-size, 0);
    ctx.lineTo(-inner, -inner);
    ctx.closePath();
    ctx.fill();
  }

  function triggerCelebration(originX, originY) {
    if (activeCelebrationRaf) {
      global.cancelAnimationFrame(activeCelebrationRaf);
      activeCelebrationRaf = 0;
    }
    if (activeCelebrationCanvas && activeCelebrationCanvas.parentNode) {
      activeCelebrationCanvas.parentNode.removeChild(activeCelebrationCanvas);
      activeCelebrationCanvas = null;
    }

    var w = global.innerWidth || document.documentElement.clientWidth || 1280;
    var h = global.innerHeight || document.documentElement.clientHeight || 800;
    var dpr = Math.min(global.devicePixelRatio || 1, 1.5);
    var ox = typeof originX === 'number' && Number.isFinite(originX) ? originX : w * 0.5;
    var oy = typeof originY === 'number' && Number.isFinite(originY) ? originY : h * 0.44;

    var canvas = document.createElement('canvas');
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.position = 'fixed';
    canvas.style.inset = '0';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.pointerEvents = 'none';
    canvas.style.zIndex = '9999';
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    document.body.appendChild(canvas);
    activeCelebrationCanvas = canvas;

    var ctx = canvas.getContext('2d');
    if (!ctx) {
      if (canvas.parentNode) {
        canvas.parentNode.removeChild(canvas);
      }
      activeCelebrationCanvas = null;
      return;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var colors = [
      [215, 178, 118], // antique champagne gold
      [235, 206, 152], // soft pale gold
      [214, 134, 132], // muted rosewood
      [246, 236, 224], // ivory silk
      [196, 148, 112]  // warm bronze
    ];

    if (prefersReducedMotion()) {
      for (var s = 0; s < 12; s++) {
        var ang = (Math.PI * 2 * s) / 12 + rand(-0.15, 0.15);
        var dist = rand(28, 120);
        var sc = colors[s % colors.length];
        ctx.fillStyle = rgba(sc, rand(0.55, 0.9));
        ctx.save();
        ctx.translate(ox + Math.cos(ang) * dist, oy + Math.sin(ang) * dist);
        drawFourPointStar(ctx, rand(4, 8.5));
        ctx.restore();
      }
      canvas.style.transition = 'opacity 900ms ease';
      global.setTimeout(function () {
        canvas.style.opacity = '0';
      }, 60);
      global.setTimeout(function () {
        if (canvas.parentNode) {
          canvas.parentNode.removeChild(canvas);
        }
        if (activeCelebrationCanvas === canvas) {
          activeCelebrationCanvas = null;
        }
      }, 1050);
      return;
    }

    var compact = isCompactViewport();
    var foilCount = compact ? 22 : 44;
    var starCount = compact ? 8 : 14;
    var particles = [];

    for (var i = 0; i < foilCount; i++) {
      var angle = rand(-Math.PI * 0.88, -Math.PI * 0.12);
      var speed = rand(180, 470);
      particles.push({
        type: 'foil',
        x: ox + rand(-16, 16),
        y: oy + rand(-10, 10),
        vx: Math.cos(angle) * speed * rand(0.65, 1.15),
        vy: Math.sin(angle) * speed * rand(0.75, 1.12),
        gravity: rand(195, 285),
        drag: rand(0.968, 0.984),
        w: rand(5, 9),
        h: rand(2.5, 4.5),
        rot: rand(0, Math.PI * 2),
        rotSpeed: rand(-4.2, 4.2),
        flutter: rand(0, Math.PI * 2),
        flutterSpeed: rand(5, 8.5),
        swayAmp: rand(16, 42),
        life: 0,
        maxLife: rand(1.9, 2.9),
        color: colors[i % colors.length]
      });
    }

    for (var j = 0; j < starCount; j++) {
      var sAngle = rand(0, Math.PI * 2);
      var sSpeed = rand(65, 235);
      particles.push({
        type: 'star',
        x: ox + rand(-10, 10),
        y: oy + rand(-10, 10),
        vx: Math.cos(sAngle) * sSpeed,
        vy: Math.sin(sAngle) * sSpeed - 52,
        gravity: 48,
        drag: 0.955,
        size: rand(3.5, 8),
        rot: rand(0, Math.PI),
        rotSpeed: rand(-1.6, 1.6),
        twinklePhase: rand(0, Math.PI * 2),
        life: 0,
        maxLife: rand(1.05, 1.9),
        color: colors[j % 3 === 0 ? 3 : j % 2 === 0 ? 0 : 1]
      });
    }

    var last = performance.now();

    function frame(now) {
      var dt = Math.min((now - last) * 0.001, 0.05);
      last = now;
      ctx.clearRect(0, 0, w, h);

      var alive = 0;
      for (var p = 0; p < particles.length; p++) {
        var pt = particles[p];
        pt.life += dt;
        if (pt.life >= pt.maxLife) {
          continue;
        }
        alive++;
        var t = pt.life / pt.maxLife;
        var fade = t < 0.68 ? 1 : clamp(1 - (t - 0.68) / 0.32, 0, 1);

        var dragFactor = Math.pow(pt.drag, dt * 60);
        pt.vx *= dragFactor;
        pt.vy = pt.vy * dragFactor + pt.gravity * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.rot += pt.rotSpeed * dt;

        ctx.save();
        if (pt.type === 'foil') {
          pt.x += Math.sin(pt.life * 3.8 + pt.flutter) * pt.swayAmp * dt;
          var flipY = Math.cos(pt.life * pt.flutterSpeed + pt.flutter);
          ctx.translate(pt.x, pt.y);
          ctx.rotate(pt.rot);
          ctx.scale(1, flipY);
          ctx.globalAlpha = fade * 0.92;
          ctx.fillStyle = rgba(pt.color, 1);
          ctx.fillRect(-pt.w * 0.5, -pt.h * 0.5, pt.w, pt.h);
        } else {
          var twinkle = 0.45 + 0.55 * Math.abs(Math.sin(pt.life * 6 + pt.twinklePhase));
          var scale = (0.65 + 0.45 * Math.sin(t * Math.PI)) * (0.7 + 0.3 * twinkle);
          ctx.translate(pt.x, pt.y);
          ctx.rotate(pt.rot);
          ctx.scale(scale, scale);
          ctx.globalAlpha = fade * twinkle;
          ctx.fillStyle = rgba(pt.color, 1);
          drawFourPointStar(ctx, pt.size);
        }
        ctx.restore();
      }
      ctx.globalAlpha = 1;

      if (alive > 0 && activeCelebrationCanvas === canvas) {
        activeCelebrationRaf = global.requestAnimationFrame(frame);
      } else {
        activeCelebrationRaf = 0;
        if (canvas.parentNode) {
          canvas.parentNode.removeChild(canvas);
        }
        if (activeCelebrationCanvas === canvas) {
          activeCelebrationCanvas = null;
        }
      }
    }

    activeCelebrationRaf = global.requestAnimationFrame(frame);
  }

  /* -------------------------------------------------------------------------- */
  /* 8. Warm Ambient Rhodes / Music-Box Web Audio Synth Engine                  */
  /* -------------------------------------------------------------------------- */

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  var TRACKS = [
    {
      name: 'Sunday Linen',
      durationSec: 168,
      beatSec: 60 / 72,
      beatsPerChord: 8,
      filterHz: 2150,
      hasRain: false,
      style: 'musicbox',
      chords: [
        [53, 57, 60, 64, 67], // Fmaj9
        [50, 53, 57, 60, 64], // Dm9
        [46, 53, 58, 62, 65], // Bbmaj7
        [48, 55, 60, 64, 69]  // C6/9
      ],
      arpOffsets: [0, 1, 2, 3.5, 4, 5, 6, 7],
      arpNotes: [
        [72, 76, 79, 81, 79, 76, 72, 69],
        [72, 74, 77, 81, 77, 74, 72, 69],
        [70, 74, 77, 81, 77, 74, 70, 65],
        [72, 76, 79, 84, 81, 79, 76, 74]
      ]
    },
    {
      name: 'Highway 1 at 6 PM',
      durationSec: 192,
      beatSec: 60 / 66,
      beatsPerChord: 8,
      filterHz: 1850,
      hasRain: false,
      style: 'sunsetpad',
      chords: [
        [48, 55, 59, 62, 64], // Cmaj9
        [45, 52, 55, 59, 60], // Am9
        [41, 48, 52, 55, 59], // Fmaj7#11 (open airy)
        [43, 50, 55, 59, 64]  // G6
      ],
      arpOffsets: [0.5, 2.5, 4.5, 6.25],
      arpNotes: [
        [74, 76, 79, 83],
        [72, 76, 79, 74],
        [71, 76, 79, 72],
        [74, 76, 79, 81]
      ]
    },
    {
      name: 'Rain on the Third Floor',
      durationSec: 174,
      beatSec: 60 / 64,
      beatsPerChord: 8,
      filterHz: 1450,
      hasRain: true,
      style: 'rhodes',
      chords: [
        [51, 55, 58, 62, 65], // Ebmaj9
        [48, 51, 55, 58, 62], // Cm9
        [44, 51, 56, 60, 63], // Abmaj7
        [46, 53, 56, 60, 65]  // Bb13sus4
      ],
      arpOffsets: [0, 3, 5, 6.75],
      arpNotes: [
        [67, 70, 74, 75],
        [67, 70, 74, 72],
        [68, 72, 75, 70],
        [65, 68, 72, 70]
      ]
    },
    {
      name: 'Stargazing by the Dock',
      durationSec: 204,
      beatSec: 60 / 58,
      beatsPerChord: 8,
      filterHz: 2550,
      hasRain: false,
      style: 'celesta',
      chords: [
        [43, 50, 55, 59, 66], // Gmaj7
        [40, 47, 50, 55, 62], // Em7(9)
        [48, 55, 59, 62, 67], // Cmaj9
        [50, 57, 62, 66, 69]  // D6add9
      ],
      arpOffsets: [0.25, 1.75, 3.25, 4.75, 6.25],
      arpNotes: [
        [74, 78, 83, 81, 78],
        [71, 74, 79, 78, 74],
        [76, 79, 83, 86, 83],
        [74, 78, 81, 86, 83]
      ]
    }
  ];

  var audioEngine = (function () {
    var ctx = null;
    var masterGain = null;
    var warmFilter = null;
    var compressor = null;
    var dryBus = null;
    var delaySend = null;
    var rainSource = null;
    var rainGain = null;

    var playing = false;
    var trackIndex = 0;
    var volume = 0.65;
    var chordCursor = 0;
    var stepTimer = 0;
    var progressTimer = 0;
    var elapsedSec = 0;
    var lastTickMs = 0;
    var listeners = [];
    var activeNodes = [];

    function trackNode(node) {
      activeNodes.push(node);
      if (activeNodes.length > 90) {
        activeNodes.shift();
      }
    }

    function emit() {
      var snap = {
        playing: playing,
        trackIndex: trackIndex,
        progress: getProgress(),
        volume: volume
      };
      for (var i = 0; i < listeners.length; i++) {
        try {
          listeners[i](snap);
        } catch (_) {
          // Keep notifying remaining listeners
        }
      }
    }

    function ensureContext() {
      if (ctx) {
        return true;
      }
      var AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) {
        return false;
      }
      try {
        ctx = new AudioCtx();
      } catch (_) {
        return false;
      }

      dryBus = ctx.createGain();
      dryBus.gain.value = 0.85;

      delaySend = ctx.createGain();
      delaySend.gain.value = 0.34;

      var delayL = ctx.createDelay(1.2);
      var delayR = ctx.createDelay(1.2);
      delayL.delayTime.value = 0.38;
      delayR.delayTime.value = 0.56;

      var fbL = ctx.createGain();
      var fbR = ctx.createGain();
      fbL.gain.value = 0.36;
      fbR.gain.value = 0.32;

      var echoFilter = ctx.createBiquadFilter();
      echoFilter.type = 'lowpass';
      echoFilter.frequency.value = 1650;

      warmFilter = ctx.createBiquadFilter();
      warmFilter.type = 'lowpass';
      warmFilter.frequency.value = TRACKS[trackIndex].filterHz;
      warmFilter.Q.value = 0.55;

      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 24;
      compressor.ratio.value = 3.2;
      compressor.attack.value = 0.025;
      compressor.release.value = 0.25;

      masterGain = ctx.createGain();
      masterGain.gain.value = 0.0001;

      dryBus.connect(warmFilter);
      delaySend.connect(delayL);
      delaySend.connect(delayR);
      delayL.connect(fbL);
      fbL.connect(delayR);
      delayR.connect(fbR);
      fbR.connect(echoFilter);
      echoFilter.connect(delayL);
      delayL.connect(warmFilter);
      delayR.connect(warmFilter);

      warmFilter.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      return true;
    }

    function createRainLayer() {
      if (!ctx || rainSource) {
        return;
      }
      var len = ctx.sampleRate * 3;
      var buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = buffer.getChannelData(0);
      var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (var i = 0; i < len; i++) {
        var white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.032;
        b6 = white * 0.115926;
      }

      rainSource = ctx.createBufferSource();
      rainSource.buffer = buffer;
      rainSource.loop = true;

      var lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1100;

      var hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 260;

      rainGain = ctx.createGain();
      rainGain.gain.value = 0.0001;

      rainSource.connect(hp);
      hp.connect(lp);
      lp.connect(rainGain);
      rainGain.connect(warmFilter);
      rainSource.start();
    }

    function setRainLevel(active) {
      if (!ctx) {
        return;
      }
      if (active && !rainSource) {
        createRainLayer();
      }
      if (!rainGain) {
        return;
      }
      var now = ctx.currentTime;
      rainGain.gain.cancelScheduledValues(now);
      rainGain.gain.setValueAtTime(Math.max(0.0001, rainGain.gain.value), now);
      rainGain.gain.exponentialRampToValueAtTime(active ? 0.19 : 0.0001, now + 1.1);
    }

    function triggerPadVoice(midi, startTime, duration, peak, detuneCents) {
      if (!ctx || !dryBus) return;
      var osc = ctx.createOscillator();
      var sub = ctx.createOscillator();
      var env = ctx.createGain();
      var lp = ctx.createBiquadFilter();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(midi), startTime);
      osc.detune.setValueAtTime(detuneCents || 0, startTime);

      sub.type = 'sine';
      sub.frequency.setValueAtTime(midiToFreq(midi), startTime);
      sub.detune.setValueAtTime(-(detuneCents || 0) * 0.6, startTime);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(Math.min(midiToFreq(midi) * 3.1, 1450), startTime);

      var subGain = ctx.createGain();
      subGain.gain.value = 0.62;

      var attack = Math.min(1.4, duration * 0.28);
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(peak, startTime + attack);
      env.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * 0.65), startTime + duration * 0.72);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration + 0.9);

      osc.connect(lp);
      sub.connect(subGain);
      subGain.connect(lp);
      lp.connect(env);
      env.connect(dryBus);
      env.connect(delaySend);

      var stopAt = startTime + duration + 1.05;
      osc.start(startTime);
      sub.start(startTime);
      osc.stop(stopAt);
      sub.stop(stopAt);
      trackNode(osc);
      trackNode(sub);
    }

    function triggerBellVoice(midi, startTime, duration, peak, style) {
      if (!ctx || !dryBus) return;
      var freq = midiToFreq(midi);
      var fundamental = ctx.createOscillator();
      var overtone = ctx.createOscillator();
      var overtoneGain = ctx.createGain();
      var env = ctx.createGain();

      fundamental.type = 'sine';
      fundamental.frequency.setValueAtTime(freq, startTime);

      var ratio = style === 'celesta' ? 3 : 2;
      overtone.type = style === 'rhodes' ? 'triangle' : 'sine';
      overtone.frequency.setValueAtTime(freq * ratio, startTime);
      overtoneGain.gain.setValueAtTime(
        style === 'celesta' ? 0.2 : style === 'musicbox' ? 0.24 : 0.14,
        startTime
      );
      overtoneGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration * 0.45);

      var attack = style === 'sunsetpad' ? 0.09 : 0.016;
      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(peak, startTime + attack);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      fundamental.connect(env);
      overtone.connect(overtoneGain);
      overtoneGain.connect(env);
      env.connect(dryBus);
      env.connect(delaySend);

      fundamental.start(startTime);
      overtone.start(startTime);
      fundamental.stop(startTime + duration + 0.12);
      overtone.stop(startTime + duration + 0.12);
      trackNode(fundamental);
      trackNode(overtone);
    }

    function scheduleNextChord() {
      if (!playing || !ctx) {
        return;
      }
      var track = TRACKS[trackIndex];
      var chordIdx = chordCursor % track.chords.length;
      var chord = track.chords[chordIdx];
      var chordDur = track.beatSec * track.beatsPerChord;
      var now = ctx.currentTime + 0.06;

      if (warmFilter) {
        warmFilter.frequency.setTargetAtTime(track.filterHz, now, 0.35);
      }

      var padPeak = track.style === 'sunsetpad' ? 0.068 : track.style === 'rhodes' ? 0.056 : 0.044;
      for (var i = 0; i < chord.length; i++) {
        var stagger = i * (track.style === 'rhodes' ? 0.055 : 0.085);
        var detune = (i - 2) * 3.2;
        triggerPadVoice(chord[i], now + stagger, chordDur * 0.96, padPeak, detune);
      }

      var notes = track.arpNotes[chordIdx] || [];
      var offsets = track.arpOffsets || [];
      var bellPeak =
        track.style === 'musicbox' ? 0.072 : track.style === 'celesta' ? 0.062 : 0.052;
      for (var j = 0; j < notes.length && j < offsets.length; j++) {
        var nStart = now + offsets[j] * track.beatSec;
        var nDur =
          track.style === 'celesta' ? 2.6 : track.style === 'musicbox' ? 2.2 : 2.8;
        triggerBellVoice(notes[j], nStart, nDur, bellPeak * rand(0.84, 1.05), track.style);
      }

      chordCursor++;
      stepTimer = global.setTimeout(scheduleNextChord, Math.round(chordDur * 1000));
    }

    function stopTimers() {
      if (stepTimer) {
        global.clearTimeout(stepTimer);
        stepTimer = 0;
      }
      if (progressTimer) {
        global.clearInterval(progressTimer);
        progressTimer = 0;
      }
    }

    function startProgressTimer() {
      if (progressTimer) {
        global.clearInterval(progressTimer);
      }
      lastTickMs = performance.now();
      progressTimer = global.setInterval(function () {
        if (!playing) {
          return;
        }
        var now = performance.now();
        var dt = (now - lastTickMs) * 0.001;
        lastTickMs = now;
        var dur = TRACKS[trackIndex].durationSec;
        elapsedSec = (elapsedSec + dt) % dur;
        emit();
      }, 250);
    }

    function fadeMaster(target, seconds) {
      if (!ctx || !masterGain) return;
      var now = ctx.currentTime;
      var safeTarget = Math.max(0.0001, target);
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), now);
      masterGain.gain.exponentialRampToValueAtTime(safeTarget, now + seconds);
    }

    function beginPlayback() {
      if (!ensureContext()) {
        playing = false;
        emit();
        return false;
      }
      if (ctx.state === 'suspended') {
        try {
          ctx.resume();
        } catch (_) {
          // Will unlock on next user gesture
        }
      }
      stopTimers();
      playing = true;
      var targetVol = Math.max(0.0001, volume * 0.85);
      fadeMaster(targetVol, 0.72);
      setRainLevel(TRACKS[trackIndex].hasRain);
      scheduleNextChord();
      startProgressTimer();
      emit();
      return true;
    }

    function playTrack(index) {
      var len = TRACKS.length;
      var normalized = ((Number(index) || 0) % len + len) % len;
      trackIndex = normalized;
      chordCursor = 0;
      elapsedSec = 0;
      return beginPlayback();
    }

    function stop() {
      playing = false;
      stopTimers();
      if (ctx && masterGain) {
        fadeMaster(0.0001, 0.36);
        setRainLevel(false);
      }
      emit();
      return false;
    }

    function toggle() {
      if (playing) {
        stop();
        return false;
      }
      return beginPlayback();
    }

    function setVolume(v) {
      var num = parseFloat(v);
      if (!Number.isFinite(num)) {
        return volume;
      }
      volume = clamp(num, 0, 1);
      if (playing && ctx && masterGain) {
        fadeMaster(Math.max(0.0001, volume * 0.85), 0.08);
      }
      emit();
      return volume;
    }

    function isPlaying() {
      return playing;
    }

    function getCurrentTrack() {
      return trackIndex;
    }

    function getProgress() {
      var dur = TRACKS[trackIndex].durationSec;
      return dur > 0 ? clamp(elapsedSec / dur, 0, 1) : 0;
    }

    function onChange(cb) {
      if (typeof cb !== 'function') {
        return function () {};
      }
      listeners.push(cb);
      return function () {
        var idx = listeners.indexOf(cb);
        if (idx >= 0) {
          listeners.splice(idx, 1);
        }
      };
    }

    function playChime() {
      if (!ensureContext()) {
        return;
      }
      if (ctx.state === 'suspended') {
        try {
          ctx.resume();
        } catch (_) {
          return;
        }
      }
      if (!playing && masterGain) {
        fadeMaster(Math.max(0.0001, volume * 0.7), 0.05);
      }
      var notes = [65, 69, 72, 76, 79]; // gentle Fmaj9 opening shimmer
      var start = ctx.currentTime + 0.02;
      for (var i = 0; i < notes.length; i++) {
        triggerBellVoice(notes[i], start + i * 0.095, 2.2, 0.065, 'celesta');
      }
    }

    return {
      toggle: toggle,
      playTrack: playTrack,
      stop: stop,
      setVolume: setVolume,
      isPlaying: isPlaying,
      getCurrentTrack: getCurrentTrack,
      getProgress: getProgress,
      onChange: onChange,
      playChime: playChime
    };
  })();

  global.WrapEffects = {
    initAmbientCanvas: initAmbientCanvas,
    initScrollProgress: initScrollProgress,
    initScrollObserver: initScrollObserver,
    initParallax: initParallax,
    initTiltCards: initTiltCards,
    initGlassSheen: initGlassSheen,
    initSlidingPill: initSlidingPill,
    animateCounters: animateCounters,
    runCounter: runCounter,
    triggerCelebration: triggerCelebration,
    audio: audioEngine
  };
})(window);
