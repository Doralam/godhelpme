(function (root) {
  'use strict';

  var audioCtx = null;
  var muted = true; // Default muted per temple etiquette
  var noiseBuffer = null;

  function ensureContext() {
    if (audioCtx) return audioCtx;
    var AudioContextCtor = root.AudioContext || root.webkitAudioContext;
    if (!AudioContextCtor) return null;
    try {
      audioCtx = new AudioContextCtor();
    } catch (err) {
      audioCtx = null;
    }
    return audioCtx;
  }

  function unlock() {
    var ctx = ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().catch(function () {});
    }
    if (!noiseBuffer) {
      var sampleRate = ctx.sampleRate || 44100;
      var length = Math.floor(sampleRate * 0.08);
      var buffer = ctx.createBuffer(1, length, sampleRate);
      var data = buffer.getChannelData(0);
      for (var i = 0; i < length; i += 1) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.35));
      }
      noiseBuffer = buffer;
    }
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    if (!muted) {
      unlock();
    }
  }

  function isMuted() {
    return muted;
  }

  function playWoodClack(intensity, pitchShift) {
    if (muted) return;
    var ctx = ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    var level = Math.max(0.15, Math.min(1.0, typeof intensity === 'number' ? intensity : 0.85));
    var pitch = typeof pitchShift === 'number' ? pitchShift : 1;
    var now = ctx.currentTime;

    try {
      // Filtered noise transient for the hard wood slap
      if (noiseBuffer) {
        var noise = ctx.createBufferSource();
        noise.buffer = noiseBuffer;

        var bp1 = ctx.createBiquadFilter();
        bp1.type = 'bandpass';
        bp1.frequency.setValueAtTime(980 * pitch, now);
        bp1.Q.setValueAtTime(7, now);

        var bp2 = ctx.createBiquadFilter();
        bp2.type = 'bandpass';
        bp2.frequency.setValueAtTime(2280 * pitch, now);
        bp2.Q.setValueAtTime(9, now);

        var nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.0001, now);
        nGain.gain.linearRampToValueAtTime(0.32 * level, now + 0.002);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);

        noise.connect(bp1);
        noise.connect(bp2);
        bp1.connect(nGain);
        bp2.connect(nGain);
        nGain.connect(ctx.destination);

        noise.start(now);
        noise.stop(now + 0.045);
      }

      // Hollow bamboo-root / hardwood cavity resonance tones
      var osc1 = ctx.createOscillator();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(760 * pitch, now);
      osc1.frequency.exponentialRampToValueAtTime(520 * pitch, now + 0.048);

      var g1 = ctx.createGain();
      g1.gain.setValueAtTime(0.0001, now);
      g1.gain.linearRampToValueAtTime(0.28 * level, now + 0.002);
      g1.gain.exponentialRampToValueAtTime(0.0001, now + 0.052);

      osc1.connect(g1);
      g1.connect(ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.058);

      var osc2 = ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(1420 * pitch, now);
      osc2.frequency.exponentialRampToValueAtTime(1060 * pitch, now + 0.038);

      var g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.0001, now);
      g2.gain.linearRampToValueAtTime(0.14 * level, now + 0.002);
      g2.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);

      osc2.connect(g2);
      g2.connect(ctx.destination);
      osc2.start(now);
      osc2.stop(now + 0.046);
    } catch (err) {
      // Ignore audio scheduling errors safely
    }
  }

  function playConfirmChime() {
    if (muted) return;
    var ctx = ensureContext();
    if (!ctx || ctx.state !== 'running') return;

    var now = ctx.currentTime;
    var freqs = [528, 792];
    try {
      for (var i = 0; i < freqs.length; i += 1) {
        var osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freqs[i], now + i * 0.07);

        var gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now + i * 0.07);
        gain.gain.linearRampToValueAtTime(i === 0 ? 0.12 : 0.08, now + i * 0.07 + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.07 + 0.55);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.07);
        osc.stop(now + i * 0.07 + 0.58);
      }
    } catch (err) {
      // Ignore safely
    }
  }

  function vibrate(pattern) {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch (err) {
      // Haptics unavailable or blocked
    }
  }

  function hapticThrow() {
    vibrate([18]);
  }

  function hapticImpact(strength) {
    var ms = Math.round(14 + Math.max(0, Math.min(1, strength || 0.5)) * 16);
    vibrate([ms]);
  }

  function hapticConfirmed() {
    vibrate([35, 55, 65]);
  }

  function hapticYin() {
    vibrate([55]);
  }

  root.KauCim = root.KauCim || {};
  root.KauCim.Audio = {
    unlock: unlock,
    setMuted: setMuted,
    isMuted: isMuted,
    playWoodClack: playWoodClack,
    playConfirmChime: playConfirmChime,
    vibrate: vibrate,
    hapticThrow: hapticThrow,
    hapticImpact: hapticImpact,
    hapticConfirmed: hapticConfirmed,
    hapticYin: hapticYin
  };
})(typeof window !== 'undefined' ? window : globalThis);
