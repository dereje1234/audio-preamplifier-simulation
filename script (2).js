/* Three-band audio preamplifier, 3D simulation
   1. Circuit   2. Sound   3. 3D model   4. Animation   5. Graph   6. Controls */
(() => {
  'use strict';

  // Chip on the 3D board: 'LM358N' (7 chips, 2 op-amps each) or 'TL074' (4 chips, 4 op-amps each)
  const CHIP = 'LM358N';

  const $ = (id) => document.getElementById(id);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  /* ==================== 1. Circuit ==================== */

  // hp: resistor and capacitor of the high-pass filter. lp: the same for the low-pass filter.
  const BANDS = [
    { name: 'Bass', color: '#ff6b3d', hp: { r: 8200, c: 1e-6 }, lp: { r: 6340, c: 100e-9 } },
    { name: 'Mid', color: '#f2c230', hp: { r: 6340, c: 100e-9 }, lp: { r: 7870, c: 10e-9 } },
    { name: 'Treble', color: '#3fa0ff', hp: { r: 7870, c: 10e-9 }, lp: { r: 2670, c: 10e-9 } },
  ];
  const cutoff = ({ r, c }) => 1 / (2 * Math.PI * r * c); // Hz
  for (const b of BANDS) {
    b.low = cutoff(b.hp);
    b.high = cutoff(b.lp);
  }
  const PREAMP = 100000 / 2200; //                    Rf / Rin of the first op-amp
  const bandGain = (pot) => (11000 + pot) / 36500; // pot: 0 to 100,000 ohm
  const MIN = bandGain(0),
    MAX = bandGain(100000); // 0.30 and 3.04

  /** Response of one filter pair at frequency f, as [real, imaginary]. */
  function filter(b, f) {
    const x = f / b.low,
      y = f / b.high;
    const size = (1 - x * y) ** 2 + (x + y) ** 2;
    return [(x * (x + y)) / size, (x * (1 - x * y)) / size];
  }
  const state = { gains: [1, 1, 1], source: 'music', playing: false };

  /** Size of one band after its knob, and of the three bands added together. */
  const bandSize = (i, f) => state.gains[i] * Math.hypot(...filter(BANDS[i], f));
  function totalGain(f) {
    let re = 0,
      im = 0;
    BANDS.forEach((b, i) => {
      const h = filter(b, f);
      re += state.gains[i] * h[0];
      im += state.gains[i] * h[1];
    });
    return Math.hypot(re, im);
  }

  /* ==================== 2. Sound (Web Audio) ==================== */

  let audio = null; // built after the first click, because browsers block sound before that

  /** The same RC filters as digital filters (bilinear transform). */
  function makeFilter(ctx, b) {
    const h = Math.tan((Math.PI * b.low) / ctx.sampleRate),
      l = Math.tan((Math.PI * b.high) / ctx.sampleRate);
    const hb = 1 / (1 + h),
      ha = (h - 1) / (h + 1),
      lb = l / (1 + l),
      la = (l - 1) / (l + 1);
    return ctx.createIIRFilter([hb * lb, 0, -hb * lb], [1, ha + la, ha * la]);
  }

  function buildAudio() {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const input = ctx.createGain(),
      mixer = ctx.createGain(),
      volume = ctx.createGain(),
      spectrum = ctx.createAnalyser();
    spectrum.fftSize = 8192;
    spectrum.smoothingTimeConstant = 0.7;
    volume.gain.value = 0.35;
    const bands = BANDS.map((b, i) => {
      const knob = ctx.createGain(),
        meter = ctx.createAnalyser();
      meter.fftSize = 2048;
      knob.gain.value = state.gains[i];
      input.connect(makeFilter(ctx, b)).connect(knob).connect(meter);
      knob.connect(mixer);
      return { knob, meter };
    });
    mixer.connect(spectrum);
    mixer.connect(volume).connect(ctx.destination);
    return { ctx, input, bands, spectrum, music: null, node: null, stream: null };
  }

  /** A short original tune with bass, chords, melody and cymbals, so every band has something to play. */
  function makeMusic(ctx) {
    const rate = ctx.sampleRate,
      beat = 0.56,
      beats = 16;
    const buffer = ctx.createBuffer(1, Math.round(rate * beat * beats), rate),
      out = buffer.getChannelData(0);
    const add = (start, length, wave) => {
      const from = Math.round(start * beat * rate),
        n = Math.round(length * rate);
      for (let i = 0; i < n; i++)
        out[(from + i) % out.length] += wave(i / rate) * Math.min(1, i / 120) * Math.min(1, (n - i) / 400);
    };
    const tone = (f, fade, size) => (t) =>
      size * Math.exp(-t * fade) * (Math.sin(2 * Math.PI * f * t) + 0.3 * Math.sin(4 * Math.PI * f * t));
    const note = (n) => 440 * 2 ** (n / 12); // n: half steps from A4
    const roots = [-36, -31, -33, -29],
      chords = [
        [-12, -9, -5],
        [-7, -4, 0],
        [-9, -5, -2],
        [-5, -2, 2],
      ];
    const tune = [3, 0, -2, 0, 5, 3, 0, -4, 3, 7, 5, 3, 2, -2, 0, 2];
    let seed = 5;
    const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    for (let b = 0; b < beats; b++) {
      const bar = Math.floor(b / 4);
      add(b, 0.5, tone(note(roots[bar] + (b % 4 === 3 ? 7 : 0)), 4, 0.6)); // bass
      for (const n of chords[bar]) add(b + 0.5, 0.4, tone(note(n), 7, 0.16)); // chords
      add(b, 0.6, tone(note(tune[b]), 4, 0.24)); // melody
      for (const half of [0, 0.5]) {
        let last = 0;
        add(b + half, 0.09, (t) => {
          // cymbal
          const v = noise(),
            high = v - last;
          last = v;
          return high * 0.36 * Math.exp(-t * 45);
        });
      }
    }
    const peak = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    for (let i = 0; i < out.length; i++) out[i] *= 0.5 / peak;
    return buffer;
  }

  function stopSound() {
    if (audio?.node) audio.node.disconnect();
    audio?.stream?.getTracks().forEach((t) => t.stop());
    if (audio) audio.node = audio.stream = null;
    state.playing = false;
    showStatus();
  }

  async function startSound() {
    audio ??= buildAudio();
    stopSound();
    const { ctx } = audio,
      wanted = state.source;
    await ctx.resume();
    if (wanted === 'mic') {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (state.source !== 'mic') return stream.getTracks().forEach((t) => t.stop());
        audio.stream = stream;
        audio.node = ctx.createMediaStreamSource(stream);
      } catch {
        return showStatus('The microphone is not available. Allow it in the browser, or choose Music.');
      }
    } else if (wanted === 'music') {
      audio.node = ctx.createBufferSource();
      audio.node.buffer = audio.music ??= makeMusic(ctx);
      audio.node.loop = true;
      audio.node.start();
    } else {
      audio.node = ctx.createOscillator();
      audio.node.frequency.value = +wanted;
      const quiet = ctx.createGain();
      quiet.gain.value = 0.35;
      audio.node.connect(quiet).connect(audio.input);
      audio.node.start();
    }
    if (wanted === 'mic' || wanted === 'music') audio.node.connect(audio.input);
    state.playing = true;
    showStatus();
  }

  function showStatus(message) {
    const name = $('source').selectedOptions[0].textContent;
    $('play').textContent = state.playing ? 'Stop sound' : 'Play sound';
    let text = 'School public address system';
    if (state.playing)
      text = state.source === 'mic' ? 'Speak now. Use headphones, or the speakers may whistle.' : `Playing: ${name}`;
    $('status').textContent = message || text;
  }

  /* ---------- What the picture shows: band levels and bars, from 0 to 1 ---------- */

  const BARS = 32;
  const barHz = (i) => 20 * 1000 ** (i / (BARS - 1)); // 20 Hz to 20 kHz
  const wave = new Float32Array(2048),
    bins = new Float32Array(4096);

  function readLevels(time) {
    const tone = +state.source; // NaN for music and microphone
    if (tone) {
      const nearest = Math.round((Math.log10(tone / 20) / 3) * (BARS - 1));
      return {
        input: 0.55,
        bands: BANDS.map((_, i) => bandSize(i, tone) / 2.6),
        output: totalGain(tone) / 2.6,
        bars: Array.from({ length: BARS }, (_, i) => (i === nearest ? totalGain(tone) / 3.1 : 0)),
      };
    }
    if (state.playing && audio.node) {
      const bands = audio.bands.map(({ meter }, i) => {
        meter.getFloatTimeDomainData(wave);
        let sum = 0;
        for (const v of wave) sum += v * v;
        return Math.sqrt(sum / wave.length) * [3, 4.5, 9][i];
      });
      audio.spectrum.getFloatFrequencyData(bins);
      const width = audio.ctx.sampleRate / audio.spectrum.fftSize;
      const bars = Array.from({ length: BARS }, (_, i) => {
        const from = Math.max(1, Math.floor(barHz(i - 0.5) / width)),
          to = Math.max(from + 1, Math.ceil(barHz(i + 0.5) / width));
        let top = -120;
        for (let k = from; k < to && k < bins.length; k++) top = Math.max(top, bins[k]);
        return clamp((top + 88 + i * 0.8) / 72, 0, 1);
      });
      return { input: clamp(Math.max(...bands), 0.1, 0.6), bands, output: Math.max(...bands), bars };
    }
    // Before Play: a quiet preview that still follows the knobs
    const pulse = (i) => 0.8 + 0.2 * Math.sin(time * (2 + i * 1.3));
    return {
      input: 0.45,
      bands: BANDS.map((_, i) => (state.gains[i] / 3) * pulse(i)),
      output: (Math.max(...state.gains) / 3) * 0.9,
      bars: Array.from(
        { length: BARS },
        (_, i) => (totalGain(barHz(i)) / 3.4) * (0.82 + 0.18 * Math.sin(time * 3 + i * 1.7)),
      ),
    };
  }

  /* ==================== 3. 3D model (three.js) ==================== */

  // One unit is one breadboard hole step (2.54 mm)
  const view = $('view');
  let world = null;
  try {
    world = build3D();
  } catch (error) {
    console.warn('3D is not available:', error);
    view.insertAdjacentHTML(
      'beforeend',
      '<p class="no3d">3D is not available in this browser. Turn on graphics acceleration in the browser settings.<br>The sound, the knobs and the frequency graph still work.</p>',
    );
  }

  function build3D() {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    const canvas = renderer.domElement;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Microphone, breadboard with three knobs, and three speakers');
    view.prepend(canvas);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 2, 1, 900);

    scene.add(new THREE.HemisphereLight('#ffffff', '#8aa39b', 1.7));
    const lamp = new THREE.DirectionalLight('#fff4e2', 2.3);
    lamp.position.set(-45, 90, 55);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(2048, 2048);
    Object.assign(lamp.shadow.camera, { left: -90, right: 90, top: 60, bottom: -60, far: 260 });
    lamp.shadow.bias = -0.0008;
    lamp.shadow.normalBias = 0.08;
    scene.add(lamp);

    /* ---------- helpers ---------- */
    const skin = (color, more) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...more });
    function add(shape, material, x = 0, y = 0, z = 0, parent = scene) {
      const mesh = new THREE.Mesh(shape, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    }
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const rod = (top, bottom, h, n = 24) => new THREE.CylinderGeometry(top, bottom, h, n);
    const tube = (points, radius, material) =>
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 9, radius, 7), material);
    /** A jumper wire that jumps from a to b. */
    function jumper(a, b, color, high = 3) {
      const m = a.clone().lerp(b, 0.5);
      m.y += high;
      const q = (from) => V(from.x * 0.78 + m.x * 0.22, Math.max(a.y, b.y) + high * 0.75, from.z * 0.78 + m.z * 0.22);
      tube([a, q(a), m, q(b), b], 0.24, skin(color, { roughness: 0.45 }));
    }

    /* ---------- table, mat and breadboard ---------- */
    const TOP = 3.3; // height of the breadboard surface
    add(box(420, 3, 190), skin('#b9a083', { roughness: 0.85 }), 0, -1.7, 32);
    add(box(84, 0.3, 58), skin('#1f6f66', { roughness: 0.95 }), 0, 0, 3);
    add(box(66, TOP - 0.3, 22), skin('#f7f7f4'), 0, TOP / 2 + 0.1, 0);
    add(box(66, 0.02, 1.3), skin('#d3d6d2'), 0, TOP - 0.03, 0).castShadow = false;
    for (const [z, color] of [
      [-10.1, '#d8342b'],
      [-7.4, '#2458c9'],
      [7.4, '#2458c9'],
      [10.1, '#d8342b'],
    ]) {
      add(box(63, 0.03, 0.16), skin(color), 0, TOP - 0.03, z).castShadow = false;
    }
    const rows = [-9.3, -8.2, -5.5, -4.5, -3.5, -2.5, -1.5, 1.5, 2.5, 3.5, 4.5, 5.5, 8.2, 9.3];
    const holes = new THREE.InstancedMesh(box(0.36, 0.04, 0.36), skin('#6d7572'), rows.length * 63);
    const place = new THREE.Object3D();
    rows.forEach((z, r) => {
      for (let c = 0; c < 63; c++) {
        place.position.set(c - 31, TOP - 0.03, z);
        place.updateMatrix();
        holes.setMatrixAt(r * 63 + c, place.matrix);
      }
    });
    scene.add(holes);

    /* ---------- chips ----------
       The circuit uses 14 op-amps in this order:
       0 preamp, 1-3 bass, 4-6 mid, 7-9 treble (high-pass, low-pass, gain), 10 mixer, 11-13 outputs */
    const quad = CHIP === 'TL074',
      each = quad ? 4 : 2,
      pins = quad ? 7 : 4;
    const chipCount = Math.ceil(14 / each),
      step = quad ? 16 : 8.8;
    const steel = skin('#c9cfd0', { roughness: 0.3, metalness: 0.7 }),
      black = skin('#23272a', { roughness: 0.5 });
    const chipX = (i) => Math.round((i - (chipCount - 1) / 2) * step - 0.5) + 0.5;

    function print(text, w, h, color = '#e8ecec', size = 62) {
      // text drawn on a small picture
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = Math.round((256 * h) / w);
      const pen = c.getContext('2d');
      pen.fillStyle = color;
      pen.font = `600 ${size}px Barlow, Arial, sans-serif`;
      pen.textAlign = 'center';
      pen.textBaseline = 'middle';
      pen.fillText(text, 128, c.height / 2);
      const map = new THREE.CanvasTexture(c);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
      return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true }));
    }
    const legShape = box(0.24, 1.1, 0.12);
    for (let i = 0; i < chipCount; i++) {
      const x = chipX(i);
      add(box(pins + 0.1, 1.25, 2.5), black, x, TOP + 1.1, 0);
      add(rod(0.32, 0.32, 0.06), skin('#565d61'), x - pins / 2 + 0.05, TOP + 1.72, 0);
      const name = print(CHIP, pins * 0.86, 1.3, '#dfe5e5', quad ? 44 : 60);
      name.rotation.x = -Math.PI / 2;
      name.position.set(x + 0.15, TOP + 1.75, 0);
      scene.add(name);
      for (let p = 0; p < pins; p++)
        for (const z of [-1.5, 1.5]) add(legShape, steel, x - (pins - 1) / 2 + p, TOP + 0.45, z);
      // Power wires, and one small capacitor beside each of them
      const plus = quad ? V(x, TOP, 2.5) : V(x - 1.5, TOP, -2.5),
        minus = quad ? V(x, TOP, -2.5) : V(x + 1.5, TOP, 2.5);
      jumper(plus, V(plus.x, TOP, -9.3), '#d8342b', quad ? 3.2 : 1.6);
      jumper(minus, V(minus.x, TOP, 9.3), '#7b4bc4', quad ? 3.2 : 1.6);
    }
    /** Place of op-amp n: the middle of its pins. */
    function opamp(n) {
      const i = Math.floor(n / each),
        s = n % each,
        x = chipX(i);
      if (!quad) return { x, z: s ? -1.5 : 1.5, side: s ? -1 : 1, shift: 0 };
      const right = s === 1 || s === 2;
      return { x: x + (right ? 2 : -2), z: s < 2 ? 1.5 : -1.5, side: s < 2 ? 1 : -1, shift: right ? 1.6 : -1.6 };
    }

    /* ---------- resistors with the real colour code, and capacitors ---------- */
    const CODE = [
      '#1b1b1b',
      '#7a3e1d',
      '#d4291f',
      '#f07d1a',
      '#f4d21f',
      '#2f9e44',
      '#2b5fd0',
      '#7d3fb0',
      '#8b8f92',
      '#f5f5f5',
    ];
    const wireSkin = skin('#c4c9ca', { metalness: 0.6, roughness: 0.35 });
    function resistor(ohm, x, z, turn = 0) {
      const g = new THREE.Group();
      g.position.set(x, TOP, z);
      g.rotation.y = turn;
      scene.add(g);
      add(rod(0.42, 0.42, 2.1, 14).rotateZ(Math.PI / 2), skin('#8fc3d6'), 0, 0.75, 0, g);
      const power = Math.floor(Math.log10(ohm)) - 2,
        digits = String(Math.round(ohm / 10 ** power));
      [...digits, power, 1].forEach((d, i) =>
        add(
          rod(0.45, 0.45, 0.16, 14).rotateZ(Math.PI / 2),
          skin(CODE[+d]),
          -0.75 + i * 0.34 + (i === 4 ? 0.14 : 0),
          0.75,
          0,
          g,
        ),
      );
      add(rod(0.07, 0.07, 3.8, 6).rotateZ(Math.PI / 2), wireSkin, 0, 0.75, 0, g);
      for (const s of [-1.9, 1.9]) add(rod(0.07, 0.07, 0.8, 6), wireSkin, s, 0.4, 0, g);
    }
    function disc(x, z, color = '#e39a3b') {
      // small ceramic or film capacitor
      add(new THREE.SphereGeometry(0.75, 16, 10).scale(1, 1, 0.45), skin(color), x, TOP + 1.5, z);
      for (const s of [-0.35, 0.35]) add(rod(0.07, 0.07, 1.2, 6), wireSkin, x + s, TOP + 0.5, z);
    }
    function can(x, z, size = 1) {
      // electrolytic capacitor
      add(rod(1.05 * size, 1.05 * size, 3 * size), skin('#27406b', { roughness: 0.4 }), x, TOP + 1.7 * size, z);
      add(rod(0.95 * size, 0.95 * size, 0.06), steel, x, TOP + 3.22 * size, z);
      add(box(0.5 * size, 2.9 * size, 0.1), skin('#d9dfe6'), x, TOP + 1.7 * size, z + 1.03 * size);
    }
    /** Puts the resistors and capacitors of one op-amp beside it. */
    function parts(n, resistors, capacitors = []) {
      const { x, side, shift } = opamp(n),
        at = x + shift * 0.6;
      resistors.forEach((ohm, i) =>
        i < 3 ? resistor(ohm, at, side * (3.6 + i * 1.25)) : resistor(ohm, at + 4.1, side * 4.6, Math.PI / 2),
      );
      capacitors.forEach((color, i) => disc(at + 3.6, side * (3.4 + i * 2), color));
    }
    const film = '#c8452f';
    parts(0, [2200, 100000]);
    parts(1, [BANDS[0].hp.r], [film]);
    parts(2, [BANDS[0].lp.r], ['#e39a3b']);
    parts(4, [BANDS[1].hp.r], ['#e39a3b']);
    parts(5, [BANDS[1].lp.r], ['#e39a3b']);
    parts(7, [BANDS[2].hp.r], ['#e39a3b']);
    parts(8, [BANDS[2].lp.r], ['#e39a3b']);
    for (const n of [3, 6, 9]) parts(n, [36500, 11000]);
    parts(10, [33000, 33000, 33000, 33000]);
    can(-31.2, 4.4, 0.85); // input capacitor
    can(31.4, -8.7);
    can(31.4, 8.7);

    /* ---------- control panel with three knobs ---------- */
    const panel = new THREE.Group();
    panel.position.set(0, 0, 23);
    panel.rotation.x = 0.22;
    scene.add(panel);
    add(box(58, 2.6, 13), skin('#2b3b38', { roughness: 0.5 }), 0, 1.6, 0, panel);
    const knobs = BANDS.map((b, i) => {
      const x = (i - 1) * 18,
        knob = new THREE.Group();
      knob.position.set(x, 2.9, -0.6);
      panel.add(knob);
      add(rod(4, 4.3, 2.8, 48), skin(b.color, { roughness: 0.35 }), 0, 1.4, 0, knob);
      add(rod(3.4, 3.4, 0.3, 48), skin('#f7f7f4', { roughness: 0.4 }), 0, 2.85, 0, knob);
      add(box(0.55, 0.3, 2.6), skin('#12302c'), 0, 3, -1.9, knob);
      const touch = new THREE.Mesh(
        rod(6.4, 6.4, 4),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
      );
      touch.position.y = 1.6; // invisible, makes the knob easier to catch
      knob.add(touch);
      knob.traverse((m) => (m.userData.knob = i));
      for (let k = 0; k <= 10; k++) {
        // scale marks
        const a = -2.4 + k * 0.48;
        const mark = add(
          box(0.3, 0.1, k % 5 ? 0.8 : 1.4),
          skin('#dfe8e5'),
          x + Math.sin(a) * 5.4,
          2.95,
          -0.6 - Math.cos(a) * 5.4,
          panel,
        );
        mark.rotation.y = -a;
      }
      const name = print(b.name.toUpperCase(), 9, 2.2, '#ffffff', 46);
      name.rotation.x = -Math.PI / 2;
      name.position.set(x, 2.95, 5);
      panel.add(name);
      return knob;
    });

    /* ---------- microphone ---------- */
    const dark = skin('#2a2f31', { roughness: 0.4 });
    const MIC = V(-50, 17, 8);
    add(rod(6, 6.6, 1.2, 48), dark, -58, 0.5, 6);
    tube([V(-58, 1, 6), V(-59, 9, 6), V(-57, 13, 6.4), V(-54, 15, 7.2)], 0.45, steel);
    const mic = new THREE.Group();
    mic.position.copy(MIC);
    mic.rotation.set(0, -0.25, -0.95);
    scene.add(mic);
    add(rod(1.9, 1.2, 9), dark, 0, -5, 0, mic);
    add(rod(2.2, 2.2, 0.7), steel, 0, -0.4, 0, mic);
    add(new THREE.SphereGeometry(2.7, 28, 20), skin('#a9b2b4', { metalness: 0.7, roughness: 0.35 }), 0, 1.6, 0, mic);
    add(
      new THREE.SphereGeometry(2.74, 18, 12),
      new THREE.MeshBasicMaterial({ color: '#4d5658', wireframe: true }),
      0,
      1.6,
      0,
      mic,
    ).castShadow = false;

    /* ---------- three speakers with power amplifiers ---------- */
    const wood = skin('#3a2c25', { roughness: 0.7 });
    const speakers = [-17, 0, 17].map((z, i) => {
      const s = new THREE.Group();
      s.scale.setScalar(0.86);
      s.position.set(57 - Math.abs(z) * 0.1, 0, z - 4);
      s.rotation.y = -0.85 + i * 0.12;
      scene.add(s);
      add(box(13, 19, 10), wood, 0, 9.6, 0, s);
      add(box(12, 18, 0.2), skin('#1d2123'), 0, 9.6, 5.05, s);
      const face = (r, h, material, y, z0) => add(rod(r, r, h, 40).rotateX(Math.PI / 2), material, 0, y, z0, s);
      face(4.9, 0.4, steel, 7.4, 5.2);
      const cone = new THREE.Group();
      cone.position.set(0, 7.4, 5.4);
      s.add(cone);
      add(
        new THREE.ConeGeometry(4.4, 1.6, 40, 1, true).rotateX(-Math.PI / 2),
        skin('#4a5256', { side: THREE.DoubleSide }),
        0,
        0,
        -0.6,
        cone,
      );
      add(new THREE.SphereGeometry(1.5, 24, 14).scale(1, 1, 0.5), skin('#8d979a', { metalness: 0.4 }), 0, 0, 0, cone);
      face(2.1, 0.4, steel, 15.4, 5.2);
      add(new THREE.SphereGeometry(1.3, 20, 12).scale(1, 1, 0.5), skin('#8d979a'), 0, 15.4, 5.4, s);
      const ring = add(
        new THREE.TorusGeometry(4.6, 0.16, 8, 48),
        new THREE.MeshBasicMaterial({ color: '#12302c', transparent: true }),
        0,
        7.4,
        6,
        s,
      );
      ring.castShadow = false;
      return { cone, ring, box: s };
    });

    /* ---------- wires that carry the signal ---------- */
    const up = 2.6;
    const pinOf = (n) => {
      const o = opamp(n);
      return V(o.x, TOP + 0.2, o.z * 1.7);
    };
    const micCable = [
      V(-54.4, 12, 9),
      V(-55, 5, 13),
      V(-47, 0.8, 16),
      V(-38, 1.5, 12),
      V(-33.5, 5.6, 6),
      V(-31, TOP + 0.4, 4.6),
    ];
    tube(micCable, 0.42, dark);
    jumper(V(-30, TOP, 5.5), pinOf(0), '#ffffff', 2);
    const toMixer = opamp(10);
    const paths = BANDS.map((b, i) => {
      const first = 1 + i * 3,
        points = [pinOf(0)];
      const hop = (to, high) => {
        const from = points[points.length - 1],
          m = from.clone().lerp(to, 0.5);
        m.y = TOP + high;
        points.push(m, to);
        jumper(from, to, b.color, high);
      };
      hop(pinOf(first), up + i * 1.6);
      hop(pinOf(first + 1), up);
      hop(pinOf(first + 2), up);
      // Down to the knob and back
      const from = points[points.length - 1],
        x = (i - 1) * 18,
        knobIn = V(x - 2, 3.4, 17.4),
        knobOut = V(x + 2, 3.4, 17.4);
      const down = [from, V((from.x + x) / 2 - 1, 8, 9), knobIn],
        back = [knobOut, V((toMixer.x + x) / 2 + 2, 8.6, 10), V(toMixer.x - 1.5 + i, TOP + 0.2, 2.6)];
      tube(down, 0.24, skin(b.color));
      tube(back, 0.24, skin(b.color));
      points.push(...down.slice(1), V(x, 5, 18.4), ...back);
      return new THREE.CatmullRomCurve3(points);
    });
    const outputs = speakers.map((s, i) => {
      const from = pinOf(11 + i),
        end = V(-4.6, 2.6, -4.4)
          .applyAxisAngle(V(0, 1, 0), s.box.rotation.y)
          .add(s.box.position);
      const cable = [
        from,
        V(from.x + 3, 8, from.z + (i - 1) * 3),
        V(37, 2.2, (i - 1) * 9),
        V(44, 0.8, (i - 1) * 13 - 2),
        end,
      ];
      tube(cable, 0.34, skin('#f7f7f4'));
      return new THREE.CatmullRomCurve3([V(toMixer.x, TOP + 0.4, 2), ...cable]);
    });
    const inputPath = new THREE.CatmullRomCurve3([...micCable, pinOf(0)]);

    /* ---------- moving signal dots ---------- */
    const makeDots = (count, color) => {
      const dots = new THREE.InstancedMesh(
        new THREE.SphereGeometry(1, 14, 10),
        new THREE.MeshBasicMaterial({ color }),
        count,
      );
      dots.frustumCulled = false;
      scene.add(dots);
      return dots;
    };
    const flows = [
      { path: inputPath, dots: makeDots(7, '#ffffff') },
      ...paths.map((path, i) => ({ path, dots: makeDots(16, BANDS[i].color) })),
      ...outputs.map((path) => ({ path, dots: makeDots(8, '#ffffff') })),
    ];

    /* ---------- frequency bars behind the board ---------- */
    add(box(68, 1, 4), skin('#2b3b38'), 0, 0.5, -20);
    const bars = Array.from({ length: BARS }, (_, i) => {
      const f = barHz(i),
        band = f < BANDS[0].high ? 0 : f < BANDS[1].high ? 1 : 2;
      const bar = add(
        box(1.6, 1, 2.2).translate(0, 0.5, 0),
        skin(BANDS[band].color, { roughness: 0.4, emissive: BANDS[band].color, emissiveIntensity: 0.25 }),
        (i - (BARS - 1) / 2) * 2.08,
        1,
        -20,
      );
      return { bar, band, height: 0.2 };
    });

    /* ---------- name tags ---------- */
    const tag = (text, x, y, z, main) => {
      const el = document.createElement('span');
      el.className = main ? 'tag main' : 'tag';
      el.textContent = text;
      view.append(el);
      return { el, at: V(x, y, z) };
    };
    const middle = (band) => {
      const list = bars.filter((b) => b.band === band);
      return (list[0].bar.position.x + list[list.length - 1].bar.position.x) / 2;
    };
    const pre = opamp(0);
    const tags = [
      tag('Microphone', -50, 23, 8, true),
      tag('Preamp ×45.5', pre.x, 9.5, 0),
      tag('20 to 250 Hz', middle(0), 22, -20),
      tag('250 Hz to 2 kHz', middle(1), 22, -20),
      tag('2 to 6 kHz', middle(2), 22, -20),
      tag('Mixer', toMixer.x, 9.5, 0),
      tag('Three speakers', 55, 24, -8, true),
    ];
    return { renderer, canvas, scene, camera, lamp, knobs, speakers, flows, bars, tags, place, V };
  }

  /* ==================== 4. Animation and camera ==================== */

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const eye = { turn: -0.12, tilt: 0.6, zoom: 1, moved: false };

  if (world) {
    const { renderer, canvas, scene, camera, lamp, knobs, speakers, flows, bars, tags, place, V } = world;
    const target = V(2, 4, 1);
    const smooth = { input: 0, output: 0, bands: [0, 0, 0] };
    let last = 0,
      travel = 0,
      slow = 0,
      light = false;

    const frame = (ms) => {
      requestAnimationFrame(frame);
      const W = view.clientWidth,
        H = view.clientHeight,
        dt = Math.min(0.05, (ms - last) / 1000),
        time = ms / 1000;
      last = ms;
      if (!W || !H) return;

      // On a slow computer: no shadows and fewer pixels
      slow = slow * 0.97 + (dt >= 0.05 ? 0.03 : 0);
      if (slow > 0.85 && !light) {
        light = true;
        lamp.castShadow = false;
      }
      const ratio = light ? 1 : Math.min(devicePixelRatio || 1, 1.75);
      if (canvas.width !== Math.floor(W * ratio) || canvas.height !== Math.floor(H * ratio)) {
        renderer.setPixelRatio(ratio);
        renderer.setSize(W, H, false);
        camera.aspect = W / H;
        camera.updateProjectionMatrix();
      }

      // Levels, made smooth
      const now = readLevels(calm ? 0 : time),
        ease = Math.min(1, dt * 12);
      smooth.input += (clamp(now.input, 0, 1) - smooth.input) * ease;
      smooth.output += (clamp(now.output, 0, 1.2) - smooth.output) * ease;
      now.bands.forEach((v, i) => (smooth.bands[i] += (clamp(v, 0, 1.2) - smooth.bands[i]) * ease));
      bars.forEach((b, i) => {
        b.height += (0.15 + now.bars[i] * 21 - b.height) * ease;
        b.bar.scale.y = b.height;
      });

      // Dots: size shows the strength of the signal
      if (!calm) travel += dt * 0.11;
      flows.forEach(({ path, dots }, f) => {
        const level = f === 0 ? smooth.input : f < 4 ? smooth.bands[f - 1] : smooth.output;
        const speed = f === 0 ? 1.6 : f < 4 ? 0.9 : 1.5;
        for (let i = 0; i < dots.count; i++) {
          const u = (i / dots.count + travel * speed) % 1;
          path.getPointAt(u, place.position);
          place.scale.setScalar(level < 0.04 ? 0.0001 : 0.3 + level * 0.95);
          place.updateMatrix();
          dots.setMatrixAt(i, place.matrix);
        }
        dots.instanceMatrix.needsUpdate = true;
      });

      // Knobs turn from 7 o'clock (0.3) to 5 o'clock (3)
      knobs.forEach((k, i) => (k.rotation.y = 2.4 - 4.8 * toPosition(state.gains[i])));

      // Speakers move and send out rings
      speakers.forEach(({ cone, ring }, i) => {
        const shake = calm ? 0 : Math.sin(time * 34 + i) * 0.35 * smooth.output;
        cone.position.z = 5.4 + shake;
        const grow = (time * 0.9 + i * 0.18) % 1;
        ring.visible = state.playing && !calm;
        ring.scale.setScalar(1 + grow * 1.1);
        ring.position.z = 6 + grow * 9;
        ring.material.opacity = (1 - grow) * clamp(smooth.output, 0, 1) * 0.8;
      });

      // Camera
      const fit = clamp(2.25 / camera.aspect, 0.92, 4),
        far = 128 * fit * eye.zoom;
      const tilt = eye.tilt + clamp((fit - 1.3) * 0.25, 0, 0.4); // look from higher up on a phone
      const turn = eye.turn + (eye.moved || calm ? 0 : Math.sin(time / 5) * 0.09);
      camera.position.set(
        target.x + Math.sin(turn) * Math.cos(tilt) * far,
        target.y + Math.sin(tilt) * far,
        target.z + Math.cos(turn) * Math.cos(tilt) * far,
      );
      camera.lookAt(target);
      renderer.render(scene, camera);

      for (const { el, at } of tags) {
        const p = at.clone().project(camera),
          half = el.offsetWidth / 2;
        const x = clamp((p.x * 0.5 + 0.5) * W, half + 6, W - half - 6),
          y = clamp((0.5 - p.y * 0.5) * H, 4, H - 28);
        el.style.transform = `translate(${x - half}px, ${y}px)`;
      }
    };
    requestAnimationFrame(frame);

    // Drag a knob to turn it. Drag anywhere else to turn the view.
    const ray = new THREE.Raycaster(),
      pointer = new THREE.Vector2();
    let grip = null;
    const knobAt = (e) => {
      const r = canvas.getBoundingClientRect();
      pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
      ray.setFromCamera(pointer, camera);
      const hit = ray.intersectObjects(knobs, true)[0];
      return hit ? hit.object.userData.knob : -1;
    };
    canvas.addEventListener('pointerdown', (e) => {
      grip = { x: e.clientX, y: e.clientY, knob: knobAt(e) };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!grip) {
        canvas.style.cursor = knobAt(e) >= 0 ? 'ns-resize' : 'grab';
        return;
      }
      const dx = e.clientX - grip.x,
        dy = e.clientY - grip.y;
      if (grip.knob >= 0) setGain(grip.knob, toGain(clamp(toPosition(state.gains[grip.knob]) + (dx - dy) / 260, 0, 1)));
      else {
        eye.turn = clamp(eye.turn - dx * 0.006, -1.5, 1.5);
        eye.tilt = clamp(eye.tilt + dy * 0.005, 0.12, 1.45);
        eye.moved = true;
      }
      grip.x = e.clientX;
      grip.y = e.clientY;
    });
    for (const name of ['pointerup', 'pointercancel']) canvas.addEventListener(name, () => (grip = null));
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        eye.zoom = clamp(eye.zoom * Math.exp(e.deltaY * 0.001), 0.3, 1.7);
      },
      { passive: false },
    );
    canvas.addEventListener('dblclick', () => Object.assign(eye, { turn: -0.12, tilt: 0.6, zoom: 1, moved: false }));
  }

  /* ==================== 5. Frequency graph ==================== */

  const hertz = (f) => (f >= 1000 ? `${+(f / 1000).toFixed(f < 10000 ? 1 : 0)} kHz` : `${Math.round(f)} Hz`);
  let graphScale = null;

  function drawGraph() {
    const svg = $('graph'),
      W = svg.clientWidth,
      H = svg.clientHeight;
    if (!W || !H) return;
    const left = 34,
      right = 12,
      top = 12,
      bottom = 26,
      most = 3.5;
    const X = (f) => left + (Math.log10(f / 20) / 3) * (W - left - right),
      Y = (g) => H - bottom - (g / most) * (H - top - bottom);
    graphScale = { left, width: W - left - right };
    const curve = (size) =>
      Array.from({ length: 161 }, (_, i) => 20 * 1000 ** (i / 160))
        .map((f, i) => `${i ? 'L' : 'M'}${X(f).toFixed(1)} ${Y(size(f)).toFixed(1)}`)
        .join('');
    let out = '';
    for (const g of [0, 1, 2, 3])
      out += `<path d="M${left} ${Y(g)}H${W - right}" stroke="#cfdcd7"/><text x="${left - 8}" y="${Y(g) + 4}" text-anchor="end">×${g}</text>`;
    for (const f of W < 500 ? [20, 250, 2000, 20000] : [20, 50, 100, 250, 500, 1000, 2000, 6000, 20000]) {
      const strong = f === 250 || f === 2000;
      if (strong) out += `<path d="M${X(f)} ${top}V${H - bottom}" stroke="#55706b" stroke-dasharray="4 4"/>`;
      out += `<text x="${X(f)}" y="${H - 7}" text-anchor="${f === 20 ? 'start' : f === 20000 ? 'end' : 'middle'}">${hertz(f)}</text>`;
    }
    BANDS.forEach(
      (b, i) =>
        (out += `<path d="${curve((f) => bandSize(i, f))}" fill="none" stroke="${b.color}" stroke-width="2.5"/>`),
    );
    out += `<path d="${curve(totalGain)}" fill="none" stroke="#12302c" stroke-width="3"/>`;
    const at = X(20 * 1000 ** 0.03);
    out += `<text class="strong" x="${at}" y="${Math.max(top + 12, Y(totalGain(40)) - 10)}">Output (dark line)</text>`;
    const tone = +state.source;
    if (tone)
      out += `<circle cx="${X(tone)}" cy="${Y(totalGain(tone))}" r="6" fill="#12302c" stroke="#fff" stroke-width="2"/>`;
    svg.innerHTML = out;
    $('graphRead').textContent = tone ? `${hertz(tone)}: ×${totalGain(tone).toFixed(2)}` : '';
  }
  $('graph').addEventListener('pointermove', (e) => {
    if (!graphScale) return;
    const part = clamp(
        (e.clientX - $('graph').getBoundingClientRect().left - graphScale.left) / graphScale.width,
        0,
        1,
      ),
      f = 20 * 1000 ** part;
    $('graphRead').textContent = `${hertz(f)}: ×${totalGain(f).toFixed(2)}`;
  });

  /* ==================== 6. Controls ==================== */

  // Sliders use a logarithmic scale, so that ×1 is near the middle
  function toGain(position) {
    return MIN * (MAX / MIN) ** position;
  }
  function toPosition(gain) {
    return Math.log(gain / MIN) / Math.log(MAX / MIN);
  }

  $('knobs').innerHTML = BANDS.map(
    (b, i) =>
      `<label style="--c:${b.color}"><span>${b.name}</span><output id="gain${i}"></output><input type="range" id="knob${i}" min="0" max="1" step="0.005"></label>`,
  ).join('');

  function setGain(i, gain) {
    state.gains[i] = Math.abs(gain - 1) < 0.02 ? 1 : gain;
    audio?.bands[i].knob.gain.setTargetAtTime(state.gains[i], audio.ctx.currentTime, 0.02);
    showGains();
  }
  function showGains() {
    state.gains.forEach((g, i) => {
      $(`gain${i}`).textContent = `×${g.toFixed(2)}`;
      $(`knob${i}`).value = toPosition(g);
    });
    $('bandTable').innerHTML = BANDS.map(
      (b, i) =>
        `<tr><td>${b.name}</td><td>${b.low < 100 ? b.low.toFixed(1) : Math.round(b.low).toLocaleString('en-US')} Hz to ${Math.round(b.high).toLocaleString('en-US')} Hz</td><td>×${state.gains[i].toFixed(2)}</td></tr>`,
    ).join('');
    drawGraph();
  }
  BANDS.forEach((_, i) => $(`knob${i}`).addEventListener('input', (e) => setGain(i, toGain(+e.target.value))));

  $('play').addEventListener('click', () => (state.playing ? stopSound() : startSound()));
  $('source').addEventListener('change', (e) => {
    const wasPlaying = state.playing;
    if (wasPlaying) stopSound();
    state.source = e.target.value;
    showStatus();
    drawGraph();
    if (wasPlaying || state.source === 'mic') startSound();
  });

  const menu = $('menuList');
  const openMenu = (open) => {
    menu.hidden = !open;
    $('menuButton').setAttribute('aria-expanded', open);
  };
  $('menuButton').addEventListener('click', () => openMenu(menu.hidden));
  addEventListener('click', (e) => e.target.closest('#menuButton') || openMenu(false));
  addEventListener('keydown', (e) => e.key === 'Escape' && openMenu(false));

  function showGraph(open) {
    $('graphPanel').hidden = !open;
    $('graphButton').setAttribute('aria-pressed', open);
    drawGraph();
  }
  $('graphButton').addEventListener('click', () => showGraph($('graphPanel').hidden));
  $('graphClose').addEventListener('click', () => showGraph(false));
  $('labelsButton').addEventListener('click', (e) =>
    e.currentTarget.setAttribute('aria-pressed', document.body.classList.toggle('labels')),
  );
  $('aboutButton').addEventListener('click', () => $('about').showModal());
  $('aboutClose').addEventListener('click', () => $('about').close());
  $('resetButton').addEventListener('click', () => [0, 1, 2].forEach((i) => setGain(i, 1)));
  addEventListener('resize', drawGraph);

  showGains();
  showStatus();
  if (!world) showGraph(true);

  // For checking the numbers in the browser console
  window.Preamp = { BANDS, PREAMP, MIN, MAX, totalGain, bandSize, state };
})();
