/* 搖呼拉圈大挑戰 — 純前端、無框架 */
(() => {
  'use strict';

  // ---------------------------------------------------------------- 常數
  const HOOP_STAGE = 5;                                        // 每個呼拉圈階段維持 5 秒
  const HOOP_TIMES = [0, 1, 2, 3, 4].map((i) => i * HOOP_STAGE); // 0, 5, 10, 15, 20 秒加圈
  const GAME_LEN = HOOP_TIMES.length * HOOP_STAGE;              // 共 25 秒
  const COUNTDOWN_FROM = GAME_LEN - 5;                          // 最後 5 秒倒數(第 5 圈)
  const DEBUG = /(?:^|[?&])debug=1(?:&|$)/.test(location.search.slice(1));
  const SVGNS = 'http://www.w3.org/2000/svg';
  const RAINBOW = ['#ff4256', '#ffd02e', '#33d16a', '#3ba4ff', '#a457ff'];
  const WORDS = ['加油加油~', '快成功了!', '太強了吧!', '腰力驚人!', '不要停!', '你就是傳說!', '呼拉圈大師!', '穩住穩住~'];
  const CHEER_COLORS = ['#ffe14d', '#ff6fa5', '#5fe3ff', '#7dff7a', '#ffa53d', '#ffffff', '#c89bff'];
  const TITLE = '許景惟---呼拉圈之王';

  // 呼拉圈的位置(舞台座標 400×600),依加入順序
  const SLOTS = [
    { y: 362, rx: 124, ry: 24, tilt: -4, drop: 70 },             // 1 腰
    { y: 404, rx: 130, ry: 25, tilt: 5, drop: 68 },              // 2 臀
    { y: 320, rx: 118, ry: 23, tilt: -7, drop: 72 },             // 3 胸
    { y: 438, rx: 134, ry: 26, tilt: 3, drop: 60 },              // 4 臀下
    { y: 240, rx: 72, ry: 15, tilt: -8, drop: 50, neck: true },  // 5 脖子
  ];

  // ---------------------------------------------------------------- 工具
  const $ = (s) => document.querySelector(s);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];
  const DEG = Math.PI / 180;
  const f2 = (n) => Math.round(n * 100) / 100;
  const easeOutBounce = (x) => {
    const n1 = 7.5625, d1 = 2.75;
    if (x < 1 / d1) return n1 * x * x;
    if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75;
    if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375;
    return n1 * (x -= 2.625 / d1) * x + 0.984375;
  };
  const storage = {
    get(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* 私密模式等情況忽略 */ } },
  };

  // ---------------------------------------------------------------- 音效(WebAudio)
  const Sound = {
    ctx: null,
    master: null,
    muted: storage.get('hula-muted') === '1',
    init() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.55;
        this.master.connect(this.ctx.destination);
      } catch (e) { this.ctx = null; }
    },
    resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); },
    suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {}); },
    setMuted(m) {
      this.muted = m;
      storage.set('hula-muted', m ? '1' : '0');
      if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.02);
    },
    tone(freq, dur, { type = 'sine', vol = 0.3, at = 0, to = null, attack = 0.005 } = {}) {
      if (!this.ctx || this.muted) return;
      const t0 = this.ctx.currentTime + at;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t0);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g).connect(this.master);
      o.start(t0);
      o.stop(t0 + dur + 0.02);
    },
    tap(energy) {
      const base = 330 + energy * 260;
      this.tone(base, 0.09, { type: 'triangle', vol: 0.32, to: base * 0.55 });
      this.tone(base * 2, 0.04, { type: 'sine', vol: 0.08 });
    },
    addHoop() {
      [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.16, { type: 'square', vol: 0.09, at: i * 0.07 }));
      this.tone(1568, 0.3, { type: 'sine', vol: 0.12, at: 0.28 });
    },
    neck() {
      this.tone(220, 0.35, { type: 'sawtooth', vol: 0.1, to: 880 });
      [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.14, { type: 'square', vol: 0.08, at: 0.3 + i * 0.06 }));
    },
    beep(last) { this.tone(last ? 1320 : 880, 0.14, { type: 'sine', vol: 0.3 }); },
    end() {
      const seq = [[523, 0], [659, 0.12], [784, 0.24], [1047, 0.36], [784, 0.52], [1047, 0.64]];
      seq.forEach(([f, at]) => this.tone(f, 0.22, { type: 'square', vol: 0.1, at }));
      [523, 659, 784, 1047].forEach((f) => this.tone(f, 0.9, { type: 'triangle', vol: 0.12, at: 0.8 }));
    },
  };

  // ---------------------------------------------------------------- 主角 SVG(分層)
  const OUT = '#4a3226';
  function characterMarkup() {
    return `
<defs>
  <radialGradient id="irisG" cx="50%" cy="65%" r="60%"><stop offset="0" stop-color="#b07440"/><stop offset=".6" stop-color="#7a4624"/><stop offset="1" stop-color="#3e2113"/></radialGradient>
  <linearGradient id="hairG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a3527"/><stop offset="1" stop-color="#3a221a"/></linearGradient>
  <linearGradient id="shortsG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d4d8de"/><stop offset="1" stop-color="#bfc4cc"/></linearGradient>
  <clipPath id="clipTop" clipPathUnits="userSpaceOnUse"><rect x="-400" y="-300" width="800" height="300"/></clipPath>
  <clipPath id="clipBottom" clipPathUnits="userSpaceOnUse"><rect x="-400" y="0" width="800" height="300"/></clipPath>
</defs>
<ellipse cx="200" cy="570" rx="96" ry="12" fill="rgba(60,30,40,.22)"/>
<g data-part="hoopsBack"></g>
<g data-part="legs">
  <!-- 腿 -->
  <path d="M156 452 L194 452 L184 536 L158 536 Z" fill="#ffdcc4" stroke="${OUT}" stroke-width="2.4" stroke-linejoin="round"/>
  <path d="M206 452 L244 452 L242 536 L216 536 Z" fill="#ffdcc4" stroke="${OUT}" stroke-width="2.4" stroke-linejoin="round"/>
  <path d="M168 500 q6 3 12 0 M224 500 q6 3 12 0" stroke="#e0a58a" stroke-width="1.8" fill="none" stroke-linecap="round"/>
  <!-- 帆布鞋 -->
  <g stroke="${OUT}" stroke-width="2.4" stroke-linejoin="round">
    <path d="M136 556 Q138 532 160 530 Q186 530 190 550 L192 560 Q164 566 136 562 Z" fill="#2b2b31"/>
    <path d="M133 558 Q164 568 194 558 L194 566 Q164 576 133 567 Z" fill="#f4f4f4"/>
    <path d="M136 557 Q140 544 152 543 Q160 548 156 560 Q146 562 136 560 Z" fill="#f4f4f4"/>
    <path d="M264 556 Q262 532 240 530 Q214 530 210 550 L208 560 Q236 566 264 562 Z" fill="#2b2b31"/>
    <path d="M267 558 Q236 568 206 558 L206 566 Q236 576 267 567 Z" fill="#f4f4f4"/>
    <path d="M264 557 Q260 544 248 543 Q240 548 244 560 Q254 562 264 560 Z" fill="#f4f4f4"/>
  </g>
  <path d="M164 538 l14 6 M162 545 l16 5 M236 538 l-14 6 M238 545 l-16 5" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/>
  <!-- 短褲 -->
  <path d="M158 376 L242 376 L258 456 Q232 463 205 456 L200 418 L195 456 Q168 463 142 456 Z" fill="url(#shortsG)" stroke="${OUT}" stroke-width="2.4" stroke-linejoin="round"/>
  <path d="M159 388 L241 388" stroke="#9fa5ae" stroke-width="2" fill="none"/>
  <path d="M146 444 Q168 450 194 445 M206 445 Q232 450 254 444" stroke="#9fa5ae" stroke-width="2" fill="none"/>
  <path d="M200 390 L200 416" stroke="#9fa5ae" stroke-width="1.6"/>
  <path d="M232 396 q8 10 4 26" stroke="#9fa5ae" stroke-width="1.6" fill="none"/>
</g>
<g data-part="upper">
  <!-- 手臂(左右) -->
  <g data-part="armL">
    <path d="M148 268 Q114 284 100 300 Q90 284 84 254" stroke="${OUT}" stroke-width="31" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M148 268 Q114 284 100 300 Q90 284 84 254" stroke="#ffffff" stroke-width="26" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M110 292 q-6 -6 -6 -16 M126 280 q-4 6 -2 12" stroke="#d7dae3" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M72 252 L96 248" stroke="${OUT}" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="82" cy="236" r="15" fill="#ffdcc4" stroke="${OUT}" stroke-width="2.4"/>
    <path d="M71 232 q5 -4 10 0 M76 240 q5 -4 10 0 M88 226 q4 4 2 10" stroke="#c98a6e" stroke-width="1.8" fill="none" stroke-linecap="round"/>
  </g>
  <g data-part="armR">
    <path d="M252 268 Q286 284 300 300 Q310 284 316 254" stroke="${OUT}" stroke-width="31" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M252 268 Q286 284 300 300 Q310 284 316 254" stroke="#ffffff" stroke-width="26" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M290 292 q6 -6 6 -16 M274 280 q4 6 2 12" stroke="#d7dae3" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M328 252 L304 248" stroke="${OUT}" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="318" cy="236" r="15" fill="#ffdcc4" stroke="${OUT}" stroke-width="2.4"/>
    <path d="M329 232 q-5 -4 -10 0 M324 240 q-5 -4 -10 0 M312 226 q-4 4 -2 10" stroke="#c98a6e" stroke-width="1.8" fill="none" stroke-linecap="round"/>
  </g>
  <!-- 軀幹:黑 T + 敞開白襯衫 -->
  <g data-part="torso" stroke-linejoin="round">
    <path d="M160 256 Q200 266 240 256 L247 300 L243 388 L157 388 L153 300 Z" fill="#232328" stroke="${OUT}" stroke-width="2.4"/>
    <path d="M186 257 Q200 272 214 257" fill="#ffdcc4" stroke="${OUT}" stroke-width="2"/>
    <path d="M186 252 L150 258 Q136 262 134 282 L137 392 Q160 398 183 393 L179 334 L171 292 Z" fill="#fff" stroke="${OUT}" stroke-width="2.4"/>
    <path d="M214 252 L250 258 Q264 262 266 282 L263 392 Q240 398 217 393 L221 334 L229 292 Z" fill="#fff" stroke="${OUT}" stroke-width="2.4"/>
    <path d="M187 249 L166 262 L178 290 L192 258 Z" fill="#fff" stroke="${OUT}" stroke-width="2.2"/>
    <path d="M213 249 L234 262 L222 290 L208 258 Z" fill="#fff" stroke="${OUT}" stroke-width="2.2"/>
    <rect x="234" y="304" width="20" height="22" rx="2" fill="#fff" stroke="#9aa0ab" stroke-width="1.8"/>
    <path d="M234 310 L254 310" stroke="#9aa0ab" stroke-width="1.6"/>
    <circle cx="176" cy="312" r="2.4" fill="#c5c9d2"/><circle cx="178" cy="342" r="2.4" fill="#c5c9d2"/><circle cx="180" cy="372" r="2.4" fill="#c5c9d2"/>
    <path d="M146 300 q4 30 0 70 M256 340 q-4 20 0 40" stroke="#dfe2ea" stroke-width="2.4" fill="none" stroke-linecap="round"/>
  </g>
  <!-- 脖子 -->
  <g data-part="neck">
    <path d="M188 216 L212 216 L213 258 Q200 266 187 258 Z" fill="#ffdcc4" stroke="${OUT}" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M189 226 Q200 234 211 226" fill="none" stroke="#e8b598" stroke-width="3"/>
  </g>
  <!-- 頭 -->
  <g data-part="head">
    <path d="M124 160 C118 92 160 62 200 62 C246 62 286 94 278 162 C280 204 270 230 256 240 Q248 230 242 222 L158 222 Q152 230 144 240 C130 228 120 200 124 160 Z" fill="url(#hairG)" stroke="${OUT}" stroke-width="2.4"/>
    <g data-part="pony">
      <path d="M262 118 C300 104 324 138 316 178 C311 206 322 236 302 266 C296 244 284 234 280 214 C274 190 284 160 260 146 Z" fill="url(#hairG)" stroke="${OUT}" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M288 136 C302 156 298 190 300 224" stroke="#6e4535" stroke-width="2.2" fill="none" stroke-linecap="round"/>
      <ellipse cx="268" cy="128" rx="8" ry="10" fill="#2a2a33" stroke="${OUT}" stroke-width="2"/>
    </g>
    <ellipse cx="139" cy="174" rx="9" ry="13" fill="#ffdcc4" stroke="${OUT}" stroke-width="2.2"/>
    <ellipse cx="261" cy="174" rx="9" ry="13" fill="#ffdcc4" stroke="${OUT}" stroke-width="2.2"/>
    <path d="M140 150 C140 106 170 90 200 90 C232 90 262 106 262 150 C262 202 236 234 200 234 C164 234 140 202 140 150 Z" fill="#ffe2cf" stroke="${OUT}" stroke-width="2.4"/>
    <!-- 腮紅 -->
    <ellipse cx="158" cy="203" rx="13" ry="7" fill="#ff8ea0" opacity=".55"/>
    <ellipse cx="242" cy="203" rx="13" ry="7" fill="#ff8ea0" opacity=".55"/>
    <path d="M152 202 l3 -4 M158 203 l3 -4 M164 202 l3 -4 M236 202 l3 -4 M242 203 l3 -4 M248 202 l3 -4" stroke="#f06a84" stroke-width="1.4" stroke-linecap="round"/>
    <!-- 眉毛 -->
    <path d="M160 143 Q171 137 182 142 M218 142 Q229 137 240 143" stroke="#4a2b20" stroke-width="2.6" fill="none" stroke-linecap="round"/>
    <!-- 眼睛 -->
    <g data-part="eyes">
      <g transform="translate(172 174)">
        <ellipse rx="15.5" ry="18" fill="#fff"/>
        <ellipse cy="1.5" rx="13" ry="16" fill="url(#irisG)"/>
        <ellipse cy="3" rx="6.5" ry="8.5" fill="#2a160e"/>
        <circle cx="-5" cy="-6" r="5" fill="#fff"/><circle cx="5" cy="7" r="2.3" fill="#fff"/>
        <path d="M-17 -9 Q0 -24 17 -11 L20 -14" stroke="#2a1a14" stroke-width="3.6" fill="none" stroke-linecap="round"/>
      </g>
      <g transform="translate(228 174)">
        <ellipse rx="15.5" ry="18" fill="#fff"/>
        <ellipse cy="1.5" rx="13" ry="16" fill="url(#irisG)"/>
        <ellipse cy="3" rx="6.5" ry="8.5" fill="#2a160e"/>
        <circle cx="-5" cy="-6" r="5" fill="#fff"/><circle cx="5" cy="7" r="2.3" fill="#fff"/>
        <path d="M17 -9 Q0 -24 -17 -11 L-20 -14" stroke="#2a1a14" stroke-width="3.6" fill="none" stroke-linecap="round"/>
      </g>
    </g>
    <!-- 大圓框眼鏡 -->
    <g fill="rgba(255,255,255,.1)" stroke="#5b4032" stroke-width="3.4">
      <circle cx="172" cy="174" r="27"/>
      <circle cx="228" cy="174" r="27"/>
      <path d="M196 168 Q200 162 204 168" fill="none"/>
      <path d="M145 170 L136 166 M255 170 L264 166" fill="none" stroke-linecap="round"/>
    </g>
    <path d="M156 158 q6 -6 12 -6 M212 158 q6 -6 12 -6" stroke="#fff" stroke-width="2.4" opacity=".7" fill="none" stroke-linecap="round"/>
    <!-- 鼻子與嘴 -->
    <path d="M198 196 q2 2 4 0" stroke="#d69680" stroke-width="2" fill="none" stroke-linecap="round"/>
    <g data-part="mouth">
      <path d="M183 206 Q200 203 217 206 Q215 229 200 231 Q185 229 183 206 Z" fill="#8e2b2f" stroke="${OUT}" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M189 221 Q200 214 211 221 Q207 230 200 230 Q193 230 189 221 Z" fill="#ff8d8d"/>
      <path d="M186 207 Q200 205 214 207 L213 211 Q200 210 187 211 Z" fill="#fff"/>
    </g>
    <!-- 瀏海與側髮 -->
    <path d="M126 170 C116 100 160 66 202 66 C248 66 286 100 274 170 C268 152 262 140 256 130 L250 150 C244 130 236 120 226 113 L222 138 C214 122 204 113 194 109 L186 136 C180 120 172 113 164 111 L160 140 C152 132 147 129 142 125 C138 142 133 154 126 170 Z" fill="url(#hairG)" stroke="${OUT}" stroke-width="2.4" stroke-linejoin="round"/>
    <path d="M141 148 C131 180 133 212 147 240 C151 216 150 190 152 164 Z" fill="url(#hairG)" stroke="${OUT}" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M259 148 C269 180 267 212 253 240 C249 216 250 190 248 164 Z" fill="url(#hairG)" stroke="${OUT}" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M176 82 Q196 74 220 82" stroke="#8a5a45" stroke-width="3" fill="none" stroke-linecap="round" opacity=".8"/>
  </g>
</g>
<g data-part="hoopsFront"></g>
<g data-part="sparkles"></g>`;
  }

  function mountCharacter(svg, prefix) {
    // 每個 SVG 的 id 加前綴,避免兩份主角互相引用到隱藏畫面的漸層
    svg.innerHTML = characterMarkup()
      .replace(/id="(\w+)"/g, `id="${prefix}$1"`)
      .replace(/url\(#(\w+)\)/g, `url(#${prefix}$1)`);
    const q = (n) => svg.querySelector(`[data-part="${n}"]`);
    return {
      svg, prefix,
      hoopsBack: q('hoopsBack'), hoopsFront: q('hoopsFront'), sparkles: q('sparkles'),
      legs: q('legs'), upper: q('upper'), armL: q('armL'), armR: q('armR'),
      neck: q('neck'), head: q('head'), pony: q('pony'), mouth: q('mouth'),
    };
  }

  // ---------------------------------------------------------------- 呼拉圈(後半圈+前半圈)
  function ellipsePath(rx, ry) {
    return `M ${-rx} 0 A ${rx} ${ry} 0 1 0 ${rx} 0 A ${rx} ${ry} 0 1 0 ${-rx} 0`;
  }
  function arcPath(rx, ry, a0, a1) {
    const x0 = rx * Math.cos(a0 * DEG), y0 = ry * Math.sin(a0 * DEG);
    const x1 = rx * Math.cos(a1 * DEG), y1 = ry * Math.sin(a1 * DEG);
    return `M ${f2(x0)} ${f2(y0)} A ${rx} ${ry} 0 0 1 ${f2(x1)} ${f2(y1)}`;
  }
  function el(tag, attrs, parent) {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  function buildHoopHalf(slot, front, prefix) {
    const g = el('g', {});
    const inner = el('g', { 'clip-path': front ? `url(#${prefix}clipBottom)` : `url(#${prefix}clipTop)`, opacity: front ? '1' : '.9' }, g);
    const d = ellipsePath(slot.rx, slot.ry);
    const warn = el('path', { d, fill: 'none', stroke: '#ff2340', 'stroke-width': 17, opacity: 0, 'stroke-linecap': 'round' }, inner);
    el('path', { d, fill: 'none', stroke: '#3b1f45', 'stroke-width': 10.5 }, inner);
    const colors = RAINBOW.map((c, i) => el('path', {
      d, fill: 'none', stroke: c, 'stroke-width': 7.5, pathLength: 100,
      'stroke-dasharray': '4.15 15.85', 'stroke-dashoffset': -i * 4,
    }, inner));
    el('path', { d, fill: 'none', stroke: '#fff', 'stroke-width': 2, opacity: '.6', transform: 'translate(0 -2)' }, inner);
    const lines = [];
    if (front) {
      // 速度線:圈的左右兩端外側
      const mk = (a0, a1, grow, col) => el('path', {
        d: arcPath(slot.rx + grow, slot.ry + grow * 0.5, a0, a1), fill: 'none', stroke: col,
        'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-dasharray': '16 12', opacity: 0,
      }, g);
      lines.push(mk(150, 196, 16, '#5ec8ff'), mk(158, 188, 30, '#7dffb0'), mk(-16, 30, 16, '#ff7eb6'), mk(-8, 22, 30, '#ffe066'));
    }
    return { g, warn, colors, lines };
  }

  function createHoop(index, char, instant) {
    const slot = SLOTS[index];
    const back = buildHoopHalf(slot, false, char.prefix);
    const front = buildHoopHalf(slot, true, char.prefix);
    char.hoopsBack.appendChild(back.g);
    char.hoopsFront.appendChild(front.g);
    return {
      index, slot, back, front,
      energy: 0.85, shown: 0.85,
      phase: rand(0, Math.PI * 2), spin: 0, lineOff: 0,
      dropT: instant ? 1 : 0,
      x: 200, y: slot.y,
    };
  }

  // ---------------------------------------------------------------- DOM
  const dom = {
    app: $('#app'),
    screens: { start: $('#start'), game: $('#game'), result: $('#result') },
    muteBtn: $('#muteBtn'), startBtn: $('#startBtn'), shakeBtn: $('#shakeBtn'), againBtn: $('#againBtn'),
    timeFill: $('#timeFill'), timeText: $('#timeText'), timebar: $('.timebar'),
    scoreText: $('#scoreText'), comboText: $('#comboText'),
    stage: $('#stage'), fx: $('#fx'), countdown: $('#countdown'), vignette: $('#vignette'), hud: $('.hud'),
    crownArea: $('#crownArea'), crownBox: $('#crownBox'), crownImg: $('#crownImg'),
    ribbonSvg: $('#ribbonSvg'), ribbonText: $('#ribbonText'), ribbonPath: $('#ribbonPath'),
    belowTitle: $('#belowTitle'), stats: $('#stats'), twinkles: $('#twinkles'), confetti: $('#confetti'),
    debug: $('#debug'),
  };

  // 進度條刻度:對齊每次加圈的時間點(剩餘時間條由右往左縮)
  HOOP_TIMES.slice(1).forEach((s) => {
    const tick = document.createElement('i');
    tick.style.left = ((1 - s / GAME_LEN) * 100).toFixed(3) + '%';
    dom.timebar.insertBefore(tick, dom.timeText);
  });

  // #app 內有超出邊界的元素(模糊背景、呼拉圈),禁止被程式捲動
  dom.app.addEventListener("scroll", () => { dom.app.scrollLeft = 0; dom.app.scrollTop = 0; });

  const startChar = mountCharacter($("#startSvg"), "s-");
  const char = mountCharacter($("#stageSvg"), "g-");

  // 開始畫面:靜態的主角 + 一個靜止的呼拉圈
  (function decorateStart() {
    const h = createHoop(0, startChar, true);
    const tf = 'translate(200 362) rotate(-5)';
    h.back.g.setAttribute('transform', tf);
    h.front.g.setAttribute('transform', tf);
  })();

  // ---------------------------------------------------------------- 遊戲狀態
  let state = 'loading';     // loading | start | playing | result
  let paused = false;
  const G = {};

  function resetGame() {
    G.t = 0;
    G.score = 0;
    G.taps = 0;
    G.combo = 0;
    G.lastTapT = -9;
    G.hoops = [];
    G.nextHoop = 0;
    G.lastCd = 0;
    G.nextCheer = rand(3, 6);
    G.cheerHold = 0;
    G.twist = 0; G.twistV = 0; G.tapDir = 1;
    G.armB = 0; G.armBV = 0;
    G.headB = 0; G.headBV = 0;
    G.sparkleT = 0;
    G.ended = false;
    char.hoopsBack.textContent = '';
    char.hoopsFront.textContent = '';
    char.sparkles.textContent = '';
    dom.fx.textContent = '';
    dom.countdown.textContent = '';
    dom.timebar.classList.remove("hurry");
    dom.screens.game.classList.remove("final");
    dom.comboText.textContent = '';
  }

  function addHoop(i, instant) {
    const h = createHoop(i, char, instant);
    G.hoops.push(h);
    if (instant) return;
    if (i === 0) return;
    if (SLOTS[i].neck) {
      showBanner('連脖子都上場了!!', true);
      Sound.neck();
    } else {
      showBanner('再來一個!', false);
      Sound.addHoop();
    }
    G.cheerHold = 1.7;
    G.nextCheer = Math.max(G.nextCheer, G.t + 2.0);
  }

  // ---------------------------------------------------------------- 輸入
  function bindPress(btn, fn) {
    btn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const n = e.changedTouches ? e.changedTouches.length : 1;
      for (let k = 0; k < n; k++) fn(e);
    }, { passive: false });
    btn.addEventListener('mousedown', (e) => { if (e.button === 0) fn(e); });
    btn.addEventListener('keydown', (e) => {
      if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); fn(e); }
    });
    btn.addEventListener('click', (e) => e.preventDefault());
  }
  function popClass(elm, cls) {
    elm.classList.remove(cls);
    void elm.offsetWidth; // 重新觸發動畫
    elm.classList.add(cls);
  }

  function onShake() {
    if (state !== 'playing' || paused) return;
    popClass(dom.shakeBtn, 'press');
    const ua = navigator.userActivation;
    if (navigator.vibrate && (!ua || ua.hasBeenActive)) { try { navigator.vibrate(15); } catch (e) { /* 忽略 */ } }
    G.taps++;
    G.combo = G.t - G.lastTapT < 0.45 ? G.combo + 1 : 1;
    G.lastTapT = G.t;
    let avg = 0;
    for (const h of G.hoops) { h.energy = Math.min(1, h.energy + 0.085); avg += h.energy; }
    avg /= Math.max(1, G.hoops.length);
    G.score += 10;
    // 扭腰一次(左右交替)
    G.tapDir = -G.tapDir;
    G.twistV += 95 * G.tapDir;
    G.armBV += 160;
    G.headBV += 120 * G.tapDir;
    Sound.tap(avg);
    if (G.combo > 0 && G.combo % 30 === 0) spawnCheer(true);
  }

  bindPress(dom.shakeBtn, onShake);
  bindPress(dom.startBtn, () => {
    if (state !== 'start') return;
    popClass(dom.startBtn, 'press');
    Sound.init(); Sound.resume();
    setTimeout(startGame, 120);
  });
  bindPress(dom.againBtn, () => {
    if (state !== 'result') return;
    popClass(dom.againBtn, 'press');
    Sound.init(); Sound.resume();
    setTimeout(startGame, 120);
  });
  bindPress(dom.muteBtn, () => {
    Sound.init();
    Sound.setMuted(!Sound.muted);
    dom.muteBtn.classList.toggle('muted', Sound.muted);
  });
  dom.muteBtn.classList.toggle('muted', Sound.muted);

  document.addEventListener('keydown', (e) => {
    if (state === 'playing' && (e.key === ' ' || e.key === 'ArrowUp') && !e.repeat && e.target === document.body) {
      e.preventDefault();
      onShake();
    }
  });
  // 禁止捲動、雙擊縮放、捏合縮放
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 || e.cancelable) e.preventDefault(); }, { passive: false });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('dblclick', (e) => e.preventDefault());
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------------------------------------------------------------- 畫面切換
  function showScreen(name) {
    for (const k in dom.screens) dom.screens[k].classList.toggle('active', k === name);
  }

  function startGame() {
    stopConfetti();
    dom.screens.result.classList.remove('show');
    resetGame();
    state = 'playing';
    paused = false;
    showScreen('game');
    addHoop(0, false);
    G.nextHoop = 1;
    lastTs = null;
    render();
  }

  // ---------------------------------------------------------------- 鼓勵字 / 橫幅 / 倒數
  function zoneRect() {
    const app = dom.app.getBoundingClientRect();
    const hud = dom.hud.getBoundingClientRect();
    const btn = dom.shakeBtn.getBoundingClientRect();
    let top = hud.bottom - app.top + 30;
    if (G.t >= COUNTDOWN_FROM - 0.5) {
      const cd = dom.countdown.getBoundingClientRect();
      top = Math.max(top, cd.bottom - app.top + 8);
    }
    const bottom = btn.top - app.top - 18;
    return { top, bottom, width: app.width };
  }
  function overlaps(a, b) {
    return !(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y);
  }
  function spawnCheer(force) {
    if (state !== 'playing') return;
    const live = dom.fx.querySelectorAll('.cheer');
    if (live.length >= 2) return;
    if (!force && G.cheerHold > 0) return;
    const text = pick(WORDS);
    const e = document.createElement('div');
    e.className = 'cheer';
    e.textContent = text;
    e.style.color = pick(CHEER_COLORS);
    e.style.visibility = 'hidden';
    e.style.animation = 'none';
    dom.fx.appendChild(e);
    const w = e.offsetWidth, h = e.offsetHeight;
    const z = zoneRect();
    const taken = [];
    live.forEach((c) => taken.push(c._box));
    const banner = dom.fx.querySelector('.banner');
    if (banner) {
      const br = banner.getBoundingClientRect(), ar = dom.app.getBoundingClientRect();
      taken.push({ x: 0, y: br.top - ar.top - 10, w: z.width, h: br.height + 20 });
    }
    let box = null;
    const pad = 16; // 縮放時的餘裕
    for (let k = 0; k < 24; k++) {
      const maxX = Math.max(8, z.width - w - 8);
      const cand = {
        x: rand(Math.min(8, maxX), maxX),
        y: rand(z.top + pad, Math.max(z.top + pad, z.bottom - h - pad)),
        w, h,
      };
      if (!taken.some((t) => overlaps(cand, t))) { box = cand; break; }
    }
    if (!box) { e.remove(); return; }
    e._box = box;
    e.style.setProperty('--x', box.x + 'px');
    e.style.setProperty('--y', box.y + 'px');
    e.style.setProperty('--r', rand(-10, 10).toFixed(1) + 'deg');
    e.style.visibility = '';
    e.style.animation = '';
    e.addEventListener('animationend', () => e.remove(), { once: true });
  }
  function showBanner(text, neck) {
    dom.fx.querySelectorAll('.banner').forEach((b) => b.remove());
    const b = document.createElement('div');
    b.className = 'banner' + (neck ? ' neck' : '');
    b.textContent = text;
    dom.fx.appendChild(b);
    b.addEventListener('animationend', () => b.remove(), { once: true });
  }
  function showCountdown(n) {
    dom.countdown.textContent = '';
    const s = document.createElement('span');
    s.textContent = String(n);
    dom.countdown.appendChild(s);
    Sound.beep(n === 1);
  }

  // ---------------------------------------------------------------- 更新
  function update(dt) {
    G.t += dt;
    const t = G.t;

    while (G.nextHoop < HOOP_TIMES.length && t >= HOOP_TIMES[G.nextHoop]) {
      addHoop(G.nextHoop, false);
      G.nextHoop++;
    }

    // 倒數前 0.6 秒先讓人物往下縮,數字出現時已經讓出空間
    if (t >= COUNTDOWN_FROM - 0.6) dom.screens.game.classList.add("final");
    if (t >= COUNTDOWN_FROM) {
      const n = clamp(Math.ceil(GAME_LEN - t), 1, 5);
      if (n !== G.lastCd) { G.lastCd = n; showCountdown(n); }
      dom.timebar.classList.add("hurry");
      dom.screens.game.classList.add("final");
    }

    if (t >= GAME_LEN) { G.t = GAME_LEN; endGame(); return; }

    // 能量衰減:圈數越多,衰減越快
    const n = G.hoops.length;
    const decay = 0.1 + 0.048 * (n - 1);
    let gain = 0;
    for (const h of G.hoops) {
      const mul = h.slot.neck ? 1.15 : 1 + h.index * 0.03;
      h.energy = Math.max(0, h.energy - decay * mul * dt);
      h.shown = lerp(h.shown, h.energy, 1 - Math.exp(-dt * 6));
      const e = h.shown;
      const omega = Math.PI * 2 * (0.45 + 1.9 * e);
      h.phase += omega * dt;
      h.spin += (25 + 230 * e) * dt;
      h.lineOff -= (80 + 400 * e) * dt;
      if (h.dropT < 1) h.dropT = Math.min(1, h.dropT + dt / 0.95);
      // 高位(能量足)得分快,能量低時累積變慢
      gain += e >= 0.6 ? 36 : 36 * e * 0.45;
    }
    G.score += gain * dt;

    // 扭腰彈簧
    const spring = (x, v, k, c) => { const a = -k * x - c * v; v += a * dt; x += v * dt; return [x, v]; };
    [G.twist, G.twistV] = spring(G.twist, G.twistV, 190, 13);
    [G.armB, G.armBV] = spring(G.armB, G.armBV, 260, 16);
    [G.headB, G.headBV] = spring(G.headB, G.headBV, 150, 9);

    // 鼓勵字
    if (G.cheerHold > 0) G.cheerHold -= dt;
    if (t >= G.nextCheer) {
      spawnCheer(false);
      G.nextCheer = t + rand(3, 6);
    }
    if (G.combo > 0 && t - G.lastTapT > 0.6) G.combo = 0;

    // 星星
    G.sparkleT -= dt;
    updateSparkles(dt);
  }

  // ---------------------------------------------------------------- 星星特效
  const sparkles = [];
  const STAR = 'M0 -10 L2.6 -2.6 L10 0 L2.6 2.6 L0 10 L-2.6 2.6 L-10 0 L-2.6 -2.6 Z';
  function updateSparkles(dt) {
    if (G.sparkleT <= 0 && G.hoops.length) {
      const h = pick(G.hoops);
      if (h.shown > 0.4 && h.dropT >= 1) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const node = el('path', { d: STAR, fill: Math.random() < 0.7 ? '#ffe45c' : '#fff' }, char.sparkles);
        sparkles.push({
          node, life: 0, max: rand(0.45, 0.8), s: rand(0.6, 1.25),
          x: h.x + side * h.slot.rx * rand(0.75, 1.15), y: h.y + rand(-1.6, 1.6) * h.slot.ry,
        });
      }
      G.sparkleT = rand(0.06, 0.18) / Math.max(0.3, avgEnergy());
    }
    for (let k = sparkles.length - 1; k >= 0; k--) {
      const p = sparkles[k];
      p.life += dt;
      const u = p.life / p.max;
      if (u >= 1) { p.node.remove(); sparkles.splice(k, 1); continue; }
      const sc = p.s * Math.sin(u * Math.PI);
      p.node.setAttribute('transform', `translate(${f2(p.x)} ${f2(p.y - u * 8)}) rotate(${f2(u * 90)}) scale(${f2(sc)})`);
    }
  }
  function clearSparkles() { sparkles.forEach((p) => p.node.remove()); sparkles.length = 0; }
  function avgEnergy() {
    if (!G.hoops || !G.hoops.length) return 1;
    let s = 0; for (const h of G.hoops) s += h.shown; return s / G.hoops.length;
  }

  // ---------------------------------------------------------------- 繪製
  function render() {
    const t = G.t;
    const avg = avgEnergy();
    const main = G.hoops[0];
    const phase = main ? main.phase : 0;

    // 身體擺動:髖部繞腳轉,上半身反向扭
    const swayAmp = 3.2 * (0.35 + 0.65 * avg);
    const phi = swayAmp * Math.sin(phase) + G.twist;            // 度
    const theta = -phi * 1.35;
    const phiR = phi * DEG, thetaR = theta * DEG;
    const hx = 180 * Math.sin(phiR), hy = 180 * (1 - Math.cos(phiR));
    char.legs.setAttribute('transform', `rotate(${f2(phi)} 200 560)`);
    char.upper.setAttribute('transform', `translate(${f2(hx)} ${f2(hy)}) rotate(${f2(theta)} 200 380)`);

    const aw = 7 * Math.sin(phase * 2) * (0.4 + 0.6 * avg);
    char.armL.setAttribute('transform', `rotate(${f2(-aw - G.armB * 0.12)} 148 268)`);
    char.armR.setAttribute('transform', `rotate(${f2(aw + G.armB * 0.12)} 252 268)`);

    // 脖子與頭:第 5 圈(脖子)上場後,誇張扭動
    const neckHoop = G.hoops.find((h) => h.slot.neck);
    let psiN = 0, psiH = -theta * 0.5 + 2.5 * Math.sin(t * 2.6) + G.headB * 0.05, stretch = 1;
    if (neckHoop) {
      const k = Math.min(1, neckHoop.dropT * 1.3) * (0.55 + 0.45 * neckHoop.shown);
      const np = neckHoop.phase;
      psiN = 16 * Math.sin(np) * k;
      psiH += 24 * Math.sin(np + 0.9) * k;
      stretch = 1 + 0.5 * k * (0.5 + 0.5 * Math.sin(np * 2));
    }
    char.neck.setAttribute('transform', `translate(200 258) rotate(${f2(psiN)}) scale(1 ${f2(stretch)}) translate(-200 -258)`);
    const nr = psiN * DEG, nl = 42 * stretch;
    const ndx = nl * Math.sin(nr), ndy = 42 - nl * Math.cos(nr);
    char.head.setAttribute('transform', `translate(${f2(ndx)} ${f2(ndy)}) rotate(${f2(psiH)} 200 220)`);
    char.pony.setAttribute('transform', `rotate(${f2(-psiH * 0.8 + 6 * Math.sin(t * 5))} 266 128)`);
    const mouthS = neckHoop ? 1.15 + 0.15 * Math.sin(t * 9) : 1 + 0.06 * Math.sin(t * 6);
    char.mouth.setAttribute('transform', `translate(200 206) scale(1 ${f2(mouthS)}) translate(-200 -206)`);

    // 呼拉圈
    const bodyX = (y) => (y >= 380
      ? 200 + (560 - y) * Math.sin(phiR)
      : 200 + hx + (380 - y) * Math.sin(thetaR));
    const warnPulse = 0.5 + 0.5 * Math.sin(t * 16);
    for (const h of G.hoops) {
      const s = h.slot, e = h.shown;
      const settledY = s.y + s.drop * Math.pow(1 - e, 2);
      let y = settledY;
      let scale = 1;
      if (h.dropT < 1) {
        const u = easeOutBounce(h.dropT);
        y = lerp(-140, settledY, u);
        scale = lerp(0.85, 1, u);
      }
      const amp = (s.rx - 48) * 0.42 * (0.35 + 0.65 * e);
      let x = bodyX(Math.min(y, 560)) + amp * Math.cos(h.phase);
      if (s.neck) x += 14 * stretch * Math.sin(psiN * DEG);
      const tilt = s.tilt + 7 * Math.sin(h.phase + 1.2) * (0.4 + 0.6 * e) + (y < 380 ? theta : phi) * 0.6;
      h.x = x; h.y = y;
      const tf = `translate(${f2(x)} ${f2(y)}) rotate(${f2(tilt)}) scale(${f2(scale)})`;
      h.back.g.setAttribute('transform', tf);
      h.front.g.setAttribute('transform', tf);
      const off = h.spin % 20;
      for (let i = 0; i < 5; i++) {
        const v = f2(-i * 4 - off);
        h.back.colors[i].setAttribute('stroke-dashoffset', v);
        h.front.colors[i].setAttribute("stroke-dashoffset", v);
      }
      // 能量低:閃紅光警告
      const warn = e < 0.35 ? (0.35 - e) / 0.35 : 0;
      const wo = f2(warn * (0.25 + 0.75 * warnPulse));
      h.back.warn.setAttribute('opacity', wo);
      h.front.warn.setAttribute('opacity', wo);
      // 速度線
      const lo = f2(clamp((e - 0.3) * 1.6, 0, 1) * (h.dropT >= 1 ? 1 : 0));
      for (const L of h.front.lines) {
        L.setAttribute('opacity', lo);
        L.setAttribute('stroke-dashoffset', f2(h.lineOff % 28));
      }
    }

    // HUD
    const remain = Math.max(0, GAME_LEN - t);
    dom.timeFill.style.transform = `scaleX(${(remain / GAME_LEN).toFixed(4)})`;
    dom.timeText.textContent = `${Math.ceil(remain - 1e-6)} 秒`;
    dom.scoreText.textContent = String(Math.floor(G.score));
    dom.comboText.textContent = G.combo >= 5 ? `連擊 ×${G.combo}` : '';
    const lowWarn = avg < 0.3 ? (0.3 - avg) / 0.3 : 0;
    dom.vignette.style.opacity = (lowWarn * (0.4 + 0.6 * warnPulse)).toFixed(3);
  }

  // ---------------------------------------------------------------- 主迴圈(delta time)
  let lastTs = null;
  function frame(ts) {
    requestAnimationFrame(frame);
    if (lastTs === null) { lastTs = ts; return; }
    let dt = (ts - lastTs) / 1000;
    lastTs = ts;
    if (!(dt > 0)) return;
    if (dt > 0.1) dt = 0.1;
    if (state === 'playing' && !paused) {
      update(dt);
      if (state === 'playing') render();
    } else if (state === 'result') {
      updateConfetti(dt);
    }
    if (DEBUG) debugTick();
  }
  requestAnimationFrame(frame);

  // 切到背景:暫停(計時一併暫停),回來時繼續
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      paused = true;
      Sound.suspend();
    } else {
      paused = false;
      lastTs = null;
      Sound.resume();
    }
  });

  // ---------------------------------------------------------------- 結算
  function endGame() {
    if (G.ended) return;
    G.ended = true;
    state = 'result';
    clearSparkles();
    dom.countdown.textContent = '';
    Sound.end();
    const score = Math.floor(G.score);
    let best = parseInt(storage.get('hula-best') || '0', 10) || 0;
    const isNew = score > best;
    if (isNew) { best = score; storage.set('hula-best', String(best)); }
    dom.stats.innerHTML =
      `本次分數 <b>${score}</b>  ·  按壓 <b>${G.taps}</b> 次<br>` +
      `最佳分數 <b>${best}</b>${isNew && score > 0 ? '<span class="best-new">新紀錄!</span>' : ''}`;
    const r = dom.screens.result;
    r.classList.remove('show');
    showScreen('result');
    layoutTitle();
    buildTwinkles();
    void r.offsetWidth;
    r.classList.add('show');
    startConfetti();
  }

  // 標題放在緞帶上;手機上若字級 < 18px,改放到皇冠下方
  const CROP_W = 1600;
  let titleMode = 'ribbon';
  function layoutTitle() {
    const r = dom.screens.result;
    const boxW = dom.crownArea.offsetWidth;
    if (!boxW) return;
    const scale = boxW / CROP_W;           // 原圖 px → 螢幕 px
    const text = dom.ribbonText;
    text.setAttribute('font-size', '100');
    text.setAttribute('stroke-width', '14');
    const pathLen = dom.ribbonPath.getTotalLength();
    let len = 0;
    try { len = text.getComputedTextLength(); } catch (e) { len = 0; }
    if (!len) len = 100 * 9.4;
    const fitW = (pathLen * 0.9) / len * 100;  // 以長度限制
    const fitH = 62;                           // 緞帶帶寬約 90(原圖 px)
    const fsOrig = Math.min(fitW, fitH);
    const fsScreen = fsOrig * scale;
    titleMode = fsScreen >= 18 ? 'ribbon' : 'below';
    r.classList.toggle('ribbon-mode-below', titleMode === 'below');
    r.dataset.titlePx = fsScreen.toFixed(1);
    if (titleMode === 'ribbon') {
      text.setAttribute('font-size', fsOrig.toFixed(1));
      text.setAttribute('stroke-width', (fsOrig * 0.16).toFixed(1));
    } else {
      // 大字金色漸層,寬度貼合畫面
      const bt = dom.belowTitle;
      const avail = Math.min(dom.screens.result.clientWidth * 0.92, 560);
      bt.style.fontSize = '100px';
      const w = bt.scrollWidth || 940;
      bt.style.fontSize = Math.min(48, Math.floor(100 * avail / w)) + 'px';
    }
  }
  window.addEventListener('resize', () => { if (state === 'result') layoutTitle(); });

  function buildTwinkles() {
    dom.twinkles.textContent = '';
    const place = (s) => {
      let x, y;
      do { x = rand(2, 98); y = rand(2, 98); } while (x > 30 && x < 70 && y > 30 && y < 75 && Math.random() < 0.7);
      s.style.left = x + '%'; s.style.top = y + '%';
      s.style.setProperty('--s', rand(0.6, 1.6).toFixed(2));
    };
    for (let i = 0; i < 16; i++) {
      const s = document.createElement('span');
      s.className = 'twinkle';
      place(s);
      s.style.animationDelay = rand(0, 2).toFixed(2) + 's';
      s.style.animationDuration = rand(1.2, 2.4).toFixed(2) + 's';
      s.addEventListener('animationiteration', () => place(s));
      dom.twinkles.appendChild(s);
    }
  }

  // ---------------------------------------------------------------- 彩帶紙屑
  const conf = { parts: [], ctx: null, w: 0, h: 0, dpr: 1, on: false };
  function startConfetti() {
    const c = dom.confetti;
    conf.dpr = Math.min(2, window.devicePixelRatio || 1);
    conf.w = c.clientWidth; conf.h = c.clientHeight;
    c.width = Math.round(conf.w * conf.dpr); c.height = Math.round(conf.h * conf.dpr);
    conf.ctx = c.getContext('2d');
    conf.parts = [];
    const cols = ['#ff4256', '#ffd02e', '#33d16a', '#3ba4ff', '#a457ff', '#ff8ad8', '#ffffff'];
    const N = Math.round(clamp(conf.w * conf.h / 2600, 90, 180));
    for (let i = 0; i < N; i++) {
      conf.parts.push({
        x: rand(0, conf.w), y: rand(-conf.h, 0), w: rand(6, 11), h: rand(9, 16),
        vy: rand(70, 160), vx: rand(-25, 25), rot: rand(0, Math.PI * 2), vr: rand(-6, 6),
        sw: rand(0.8, 2.2), sp: rand(0, Math.PI * 2), col: pick(cols),
      });
    }
    conf.on = true;
  }
  function stopConfetti() {
    conf.on = false;
    if (conf.ctx) conf.ctx.clearRect(0, 0, dom.confetti.width, dom.confetti.height);
  }
  function updateConfetti(dt) {
    if (!conf.on) return;
    const { ctx, w, h, dpr } = conf;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    for (const p of conf.parts) {
      p.sp += p.sw * dt;
      p.x += (p.vx + Math.sin(p.sp) * 40) * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.y > h + 20) { p.y = -20; p.x = rand(0, w); }
      if (p.x < -20) p.x = w + 10; else if (p.x > w + 20) p.x = -10;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.scale(1, Math.cos(p.sp * 2.2));
      ctx.fillStyle = p.col;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
  }
  window.addEventListener('resize', () => { if (conf.on) startConfetti(); });

  // ---------------------------------------------------------------- 預先載入圖片
  function preload(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const p = img.decode ? img.decode().catch(() => {}) : Promise.resolve();
        p.then(() => resolve(img));
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }
  const keep = [];
  Promise.all([
    preload('assets/crown.png'),
    preload('assets/reference.png'),
    dom.crownImg.decode ? dom.crownImg.decode().catch(() => {}) : Promise.resolve(),
  ]).then((imgs) => {
    keep.push(...imgs);
    state = 'start';
    dom.startBtn.disabled = false;
    dom.startBtn.textContent = '開始';
  });

  // ---------------------------------------------------------------- 除錯(?debug=1)
  let debugTick = () => {};
  if (DEBUG) {
    dom.debug.hidden = false;
    dom.debug.innerHTML =
      '<span id="dbgInfo">-</span>' +
      `<button data-j="${HOOP_STAGE - 1}">→ ${HOOP_STAGE - 1} 秒</button>` +
      `<button data-j="${COUNTDOWN_FROM - 1}">→ ${COUNTDOWN_FROM - 1} 秒</button>` +
      `<button data-j="${COUNTDOWN_FROM}">→ ${COUNTDOWN_FROM} 秒(第 5 圈)</button>` +
      '<button data-j="end">→ 結算</button>';
    const info = $('#dbgInfo');
    const jump = (target) => {
      if (state !== 'playing') { Sound.init(); startGame(); }
      if (target === 'end') { G.t = GAME_LEN; endGame(); return; }
      const tt = Number(target);
      G.t = tt;
      while (G.nextHoop < HOOP_TIMES.length && tt >= HOOP_TIMES[G.nextHoop]) {
        addHoop(G.nextHoop, tt > HOOP_TIMES[G.nextHoop] + 0.001);
        G.nextHoop++;
      }
      G.lastCd = 0;
      G.nextCheer = tt + 1.5;
      render();
    };
    dom.debug.addEventListener('click', (e) => {
      const j = e.target && e.target.dataset && e.target.dataset.j;
      if (j) jump(j);
    });
    debugTick = () => {
      info.textContent = `${state}${paused ? ' (暫停)' : ''} t=${(G.t || 0).toFixed(2)} 圈=${G.hoops ? G.hoops.length : 0} E=${avgEnergy().toFixed(2)}`;
    };
    window.__hula = { G, jump, get state() { return state; }, tap: onShake, layoutTitle, get titleMode() { return titleMode; } };
  }
})();
