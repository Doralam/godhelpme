(function (root) {
  'use strict';

  function traceCrescentPath(ctx, w, h) {
    // Classic crescent/kidney moon-block profile centered near (0, 0)
    // w controls width/thickness, h controls overall half-length
    ctx.beginPath();
    ctx.moveTo(-w * 0.56, -h * 0.94);
    ctx.bezierCurveTo(
      w * 0.42, -h * 1.06,
      w * 0.88, -h * 0.42,
      w * 0.88, 0
    );
    ctx.bezierCurveTo(
      w * 0.88, h * 0.42,
      w * 0.42, h * 1.06,
      -w * 0.56, h * 0.94
    );
    ctx.bezierCurveTo(
      -w * 0.16, h * 0.52,
      -w * 0.12, h * 0.22,
      -w * 0.12, 0
    );
    ctx.bezierCurveTo(
      -w * 0.12, -h * 0.22,
      -w * 0.16, -h * 0.52,
      -w * 0.56, -h * 0.94
    );
    ctx.closePath();
  }

  function BlocksStage(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.width = 0;
    this.height = 0;
    this.dpr = 1;
    this.rafId = null;
    this.animating = false;
    this.resizeObserver = null;

    // Resting states (x/y are relative offsets from canvas center)
    this.blocks = [
      {
        x: -0.2,
        y: -0.02,
        z: 0,
        yaw: -0.34,
        tumble: 0, // 0 = convex, Math.PI = flat
        mirror: 1,
        seed: 0
      },
      {
        x: 0.2,
        y: 0.02,
        z: 0,
        yaw: 0.36,
        tumble: Math.PI,
        mirror: -1,
        seed: 1
      }
    ];

    this.resize();
    this._bindResize();
    this.render();
  }

  BlocksStage.prototype._bindResize = function () {
    var self = this;
    if (!this.canvas) return;

    if (typeof ResizeObserver === 'function') {
      this.resizeObserver = new ResizeObserver(function () {
        self.resize();
      });
      this.resizeObserver.observe(this.canvas.parentElement || this.canvas);
    }
    window.addEventListener('resize', function () {
      self.resize();
    });
  };

  BlocksStage.prototype.resize = function () {
    if (!this.canvas || !this.ctx) return false;
    var rect = this.canvas.getBoundingClientRect();
    var w = Math.floor(rect.width);
    var h = Math.floor(rect.height);
    // Guard against hidden tab 0x0 size
    if (w <= 0 || h <= 0) return false;

    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (w !== this.width || h !== this.height || dpr !== this.dpr) {
      this.width = w;
      this.height = h;
      this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    this.render();
    return true;
  };

  BlocksStage.prototype.setIdlePose = function () {
    this.cancel();
    this.blocks = [
      { x: -0.2, y: -0.02, z: 0, yaw: -0.34, tumble: 0, mirror: 1, seed: 0 },
      { x: 0.2, y: 0.02, z: 0, yaw: 0.36, tumble: Math.PI, mirror: -1, seed: 1 }
    ];
    this.render();
  };

  BlocksStage.prototype.cancel = function () {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.animating = false;
  };

  BlocksStage.prototype._drawFloorMotif = function (ctx, cx, cy, minDim) {
    ctx.save();
    ctx.strokeStyle = 'rgba(197, 155, 95, 0.22)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.ellipse(cx, cy, minDim * 0.44, minDim * 0.34, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(197, 155, 95, 0.14)';
    ctx.setLineDash([4, 5]);
    ctx.beginPath();
    ctx.ellipse(cx, cy, minDim * 0.36, minDim * 0.27, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  };

  BlocksStage.prototype._drawBlock = function (ctx, block, cx, cy, minDim) {
    var baseH = Math.max(36, Math.min(58, minDim * 0.225));
    var baseW = baseH * 0.54;

    var px = cx + block.x * this.width;
    var py = cy + block.y * this.height;
    var altitude = Math.max(0, block.z);
    var airScale = 1 + altitude * 0.22;

    var cosT = Math.cos(block.tumble);
    var sinT = Math.sin(block.tumble);
    var isConvex = cosT >= 0;
    var flipScaleX = Math.max(0.14, Math.abs(cosT));
    var edgeThickness = Math.max(4.5, baseH * 0.16) * (0.38 + Math.abs(sinT) * 0.92);

    // 1. Soft projected floor shadow
    ctx.save();
    var shadowScale = Math.max(0.55, 1 - altitude * 0.28);
    var shadowAlpha = Math.max(0.08, 0.24 - altitude * 0.11);
    ctx.translate(px + altitude * 14, py + 7 + altitude * 26);
    ctx.rotate(block.yaw);
    ctx.scale(block.mirror * flipScaleX * shadowScale * 1.03, shadowScale * 1.02);
    traceCrescentPath(ctx, baseW, baseH);
    ctx.fillStyle = 'rgba(35, 24, 18, ' + shadowAlpha.toFixed(3) + ')';
    ctx.fill();
    ctx.restore();

    // 2. Elevated block body
    ctx.save();
    var liftY = -altitude * Math.min(115, this.height * 0.44);
    ctx.translate(px, py + liftY);
    ctx.rotate(block.yaw);
    ctx.scale(block.mirror * airScale, airScale);

    // 3D rim/thickness extrusion beneath the visible face
    var sideShiftX = sinT >= 0 ? -edgeThickness * 0.65 : edgeThickness * 0.65;
    var sideShiftY = Math.max(4.2, edgeThickness * 0.72);
    var layers = 5;
    for (var i = layers; i >= 1; i -= 1) {
      var frac = i / layers;
      ctx.save();
      ctx.translate(sideShiftX * frac, sideShiftY * frac);
      ctx.scale(flipScaleX, 1);
      traceCrescentPath(ctx, baseW, baseH);
      ctx.fillStyle = i === layers ? '#5C150E' : (i >= 3 ? '#771E14' : '#8D2619');
      ctx.fill();
      ctx.restore();
    }

    // Main visible face
    ctx.save();
    ctx.scale(flipScaleX, 1);
    traceCrescentPath(ctx, baseW, baseH);

    if (isConvex) {
      // Convex lacquered cinnabar-red dome back (凸面)
      var cGrad = ctx.createLinearGradient(-baseW * 0.4, -baseH * 0.9, baseW * 0.9, baseH * 0.8);
      cGrad.addColorStop(0, '#D44B37');
      cGrad.addColorStop(0.38, '#B83625');
      cGrad.addColorStop(0.75, '#8F2216');
      cGrad.addColorStop(1, '#681710');
      ctx.fillStyle = cGrad;
      ctx.fill();

      // Subtle glossy highlight along dome crest
      ctx.save();
      ctx.clip();
      var sheen = ctx.createRadialGradient(
        baseW * 0.25, -baseH * 0.25, 2,
        baseW * 0.25, -baseH * 0.15, baseH * 0.95
      );
      sheen.addColorStop(0, 'rgba(255, 226, 206, 0.34)');
      sheen.addColorStop(0.45, 'rgba(255, 190, 160, 0.08)');
      sheen.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(-baseW, -baseH * 1.2, baseW * 2.2, baseH * 2.4);

      // Subtle curved lacquer highlight stroke
      ctx.beginPath();
      ctx.moveTo(baseW * 0.02, -baseH * 0.68);
      ctx.bezierCurveTo(
        baseW * 0.46, -baseH * 0.56,
        baseW * 0.56, -baseH * 0.1,
        baseW * 0.42, baseH * 0.42
      );
      ctx.strokeStyle = 'rgba(255, 222, 204, 0.26)';
      ctx.lineWidth = 4.2;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Small faint dark-gold ridge indicator
      ctx.beginPath();
      ctx.moveTo(-baseW * 0.08, -baseH * 0.72);
      ctx.bezierCurveTo(
        baseW * 0.22, -baseH * 0.46,
        baseW * 0.28, baseH * 0.18,
        -baseW * 0.04, baseH * 0.66
      );
      ctx.strokeStyle = 'rgba(72, 14, 9, 0.18)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();

      // Outer edge crispness
      traceCrescentPath(ctx, baseW, baseH);
      ctx.strokeStyle = '#6A1710';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    } else {
      // Flat warm bamboo-root / hardwood face (平面)
      var fGrad = ctx.createLinearGradient(-baseW * 0.5, -baseH * 0.9, baseW * 0.9, baseH * 0.9);
      fGrad.addColorStop(0, '#F5E6C8');
      fGrad.addColorStop(0.45, '#EAD2A6');
      fGrad.addColorStop(0.85, '#DAB681');
      fGrad.addColorStop(1, '#CC9F65');
      ctx.fillStyle = fGrad;
      ctx.fill();

      // Clipped delicate wood grain lines
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = 'rgba(138, 92, 42, 0.15)';
      ctx.lineWidth = 1.1;
      for (var g = -4; g <= 4; g += 1) {
        var gx = g * (baseW * 0.2);
        var bend = (block.seed === 0 ? 1 : -1) * (g * 1.4);
        ctx.beginPath();
        ctx.moveTo(gx, -baseH * 1.05);
        ctx.bezierCurveTo(
          gx + baseW * 0.12 + bend, -baseH * 0.35,
          gx + baseW * 0.18 - bend, baseH * 0.35,
          gx - baseW * 0.05, baseH * 1.05
        );
        ctx.stroke();
      }
      // Subtle center knot patina
      var patina = ctx.createRadialGradient(
        baseW * 0.18, baseH * 0.08, 2,
        baseW * 0.18, baseH * 0.08, baseH * 0.65
      );
      patina.addColorStop(0, 'rgba(255, 248, 232, 0.28)');
      patina.addColorStop(1, 'rgba(138, 92, 42, 0)');
      ctx.fillStyle = patina;
      ctx.fillRect(-baseW, -baseH * 1.2, baseW * 2.2, baseH * 2.4);
      ctx.restore();

      // Authentic red lacquer painted rim around the flat inner face
      traceCrescentPath(ctx, baseW, baseH);
      ctx.strokeStyle = '#9D2A1C';
      ctx.lineWidth = 3.2;
      ctx.stroke();
    }

    ctx.restore();
    ctx.restore();
  };

  BlocksStage.prototype.render = function () {
    if (!this.ctx || this.width <= 0 || this.height <= 0) return;
    var ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    var cx = this.width / 2;
    var cy = this.height * 0.50;
    var minDim = Math.min(this.width, this.height);

    this._drawFloorMotif(ctx, cx, cy, minDim);

    // Draw lower-altitude block first so airborne block overlaps naturally
    var sorted = this.blocks.slice().sort(function (a, b) {
      return a.z - b.z;
    });
    for (var i = 0; i < sorted.length; i += 1) {
      this._drawBlock(ctx, sorted[i], cx, cy, minDim);
    }
  };

  BlocksStage.prototype.throwBlocks = function (targetFaces, callbacks) {
    var self = this;
    callbacks = callbacks || {};
    this.cancel();
    this.animating = true;

    var reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Guaranteed non-overlapping final rest coordinates with natural scatter
    var jitter = function (amp) { return (Math.random() * 2 - 1) * amp; };
    var endState = [
      {
        x: -0.19 + jitter(0.045),
        y: -0.02 + jitter(0.08),
        yaw: -0.45 + jitter(0.32),
        face: targetFaces[0]
      },
      {
        x: 0.19 + jitter(0.045),
        y: 0.01 + jitter(0.08),
        yaw: 0.42 + jitter(0.32),
        face: targetFaces[1]
      }
    ];

    if (reducedMotion) {
      var quickStart = performance.now();
      var quickDuration = 260;
      var stepQuick = function (now) {
        var t = Math.min(1, (now - quickStart) / quickDuration);
        for (var i = 0; i < 2; i += 1) {
          var targetTumble = endState[i].face === 'convex' ? 0 : Math.PI;
          self.blocks[i].x = endState[i].x;
          self.blocks[i].y = endState[i].y;
          self.blocks[i].z = Math.sin(t * Math.PI) * 0.18;
          self.blocks[i].yaw = endState[i].yaw;
          self.blocks[i].tumble = targetTumble + (1 - t) * Math.PI;
        }
        self.render();
        if (t < 1) {
          self.rafId = requestAnimationFrame(stepQuick);
        } else {
          self.animating = false;
          self.rafId = null;
          if (typeof callbacks.onBounce === 'function') callbacks.onBounce(0, 0.8);
          if (typeof callbacks.onComplete === 'function') callbacks.onComplete();
        }
      };
      this.rafId = requestAnimationFrame(stepQuick);
      return;
    }

    var startTime = performance.now();
    var tracks = [];
    for (var i = 0; i < 2; i += 1) {
      var land1 = 500 + i * 75 + Math.random() * 45;
      var bounce1Dur = 210 + Math.random() * 35;
      var bounce2Dur = 140 + Math.random() * 25;
      var fullTurns = (3 + i) * 2 * Math.PI; // integer turns => lands cleanly on target
      var finalTumble = endState[i].face === 'convex' ? 0 : Math.PI;
      var startX = i === 0 ? -0.10 : 0.10;
      var startY = 0.28;
      var peakZ = 0.92 + Math.random() * 0.12;
      var startYaw = i === 0 ? -0.15 : 0.15;

      tracks.push({
        startX: startX,
        startY: startY,
        endX: endState[i].x,
        endY: endState[i].y,
        startYaw: startYaw,
        endYaw: endState[i].yaw,
        yawSpin: (i === 0 ? -1 : 1) * (Math.PI * 1.4 + Math.random() * 0.7),
        finalTumble: finalTumble,
        startTumble: this.blocks[i].tumble,
        totalTumbleDelta: finalTumble + fullTurns - this.blocks[i].tumble,
        peakZ: peakZ,
        land1: land1,
        bounce1End: land1 + bounce1Dur,
        bounce2End: land1 + bounce1Dur + bounce2Dur,
        firedBounce1: false,
        firedBounce2: false,
        settled: false
      });
    }

    var tick = function (now) {
      var elapsed = now - startTime;
      var allDone = true;

      for (var i = 0; i < 2; i += 1) {
        var tr = tracks[i];
        var b = self.blocks[i];

        if (elapsed < tr.land1) {
          allDone = false;
          var u = elapsed / tr.land1;
          var easeX = 1 - Math.pow(1 - u, 2);
          b.x = tr.startX + (tr.endX - tr.startX) * easeX * 0.82;
          b.y = tr.startY + (tr.endY - tr.startY) * easeX * 0.88;
          // Parabolic upward toss arc
          b.z = tr.peakZ * (4 * u * (1 - u));
          b.yaw = tr.startYaw + tr.yawSpin * u;
          b.tumble = tr.startTumble + tr.totalTumbleDelta * (u * 0.86);
        } else if (elapsed < tr.bounce1End) {
          allDone = false;
          if (!tr.firedBounce1) {
            tr.firedBounce1 = true;
            if (typeof callbacks.onBounce === 'function') {
              callbacks.onBounce(i, 0.92 - i * 0.08);
            }
          }
          var u1 = (elapsed - tr.land1) / (tr.bounce1End - tr.land1);
          b.x = tr.startX + (tr.endX - tr.startX) * (0.82 + 0.14 * u1);
          b.y = tr.startY + (tr.endY - tr.startY) * (0.88 + 0.09 * u1);
          b.z = 0.25 * (4 * u1 * (1 - u1));
          b.yaw = tr.startYaw + tr.yawSpin + (tr.endYaw - (tr.startYaw + tr.yawSpin)) * (0.68 * u1);
          b.tumble = tr.startTumble + tr.totalTumbleDelta * (0.86 + 0.11 * u1);
        } else if (elapsed < tr.bounce2End) {
          allDone = false;
          if (!tr.firedBounce2) {
            tr.firedBounce2 = true;
            if (typeof callbacks.onBounce === 'function') {
              callbacks.onBounce(i, 0.42);
            }
          }
          var u2 = (elapsed - tr.bounce1End) / (tr.bounce2End - tr.bounce1End);
          b.x = tr.startX + (tr.endX - tr.startX) * (0.96 + 0.04 * u2);
          b.y = tr.startY + (tr.endY - tr.startY) * (0.97 + 0.03 * u2);
          b.z = 0.075 * (4 * u2 * (1 - u2));
          b.yaw = tr.startYaw + tr.yawSpin + (tr.endYaw - (tr.startYaw + tr.yawSpin)) * (0.68 + 0.32 * u2);
          b.tumble = tr.startTumble + tr.totalTumbleDelta * (0.97 + 0.03 * u2);
        } else {
          if (!tr.settled) {
            tr.settled = true;
            if (typeof callbacks.onBounce === 'function') {
              callbacks.onBounce(i, 0.2);
            }
          }
          b.x = tr.endX;
          b.y = tr.endY;
          b.z = 0;
          b.yaw = tr.endYaw;
          b.tumble = tr.finalTumble;
        }
      }

      self.render();

      if (!allDone) {
        self.rafId = requestAnimationFrame(tick);
      } else {
        self.animating = false;
        self.rafId = null;
        if (typeof callbacks.onComplete === 'function') {
          callbacks.onComplete();
        }
      }
    };

    this.rafId = requestAnimationFrame(tick);
  };

  root.KauCim = root.KauCim || {};
  root.KauCim.Blocks = {
    BlocksStage: BlocksStage
  };
})(typeof window !== 'undefined' ? window : globalThis);
