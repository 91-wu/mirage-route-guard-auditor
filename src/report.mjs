/* MIRAGE report renderer — zero dependencies, standalone HTML output.
 * Design: a slightly haunted playbill / theatre review of a route-guard masquerade.
 * No external resources, no embedded JSON, no browser storage.
 */

const PERSONAS = [
  {
    key: 'ghost',
    className: 'ghost',
    glyph: '幽',
    zh: '幽灵',
    en: 'GHOST',
    trope: '直入 · DEEP LINK',
    fallbackBlurb: '它不撞门，只找没关好的窗：直接深链、SSR 首包、被遗忘的跳转。'
  },
  {
    key: 'mimic',
    className: 'mimic',
    glyph: '拟',
    zh: '拟态',
    en: 'MIMIC',
    trope: '伪装 · FORGERY',
    fallbackBlurb: '它把请柬上的名字改成主人，让守卫亲口为它开门。'
  },
  {
    key: 'mirage',
    className: 'mirage',
    glyph: '蜃',
    zh: '蜃景',
    en: 'MIRAGE',
    trope: '错位 · ROUTE CONFUSION',
    fallbackBlurb: '它在路由的倒影里换来换去：大小写、斜杠、编码，直到守卫看见的不是同一扇门。'
  },
  {
    key: 'dream',
    className: 'dream',
    glyph: '梦',
    zh: '梦游',
    en: 'DREAM',
    trope: '回游 · STALE STATE',
    fallbackBlurb: '它沿着历史的回廊往回走，把已经散场的页面重新叫醒。'
  },
  {
    key: 'phantom',
    className: 'phantom',
    glyph: '魅',
    zh: '魅影',
    en: 'PHANTOM',
    trope: '余音 · SERVER ECHO',
    fallbackBlurb: '它不常出现在门口，只在后台听见接口的回声——那些没有路由、却仍然亮着的灯。'
  }
];

const ROUTE_PERSONAS = ['ghost', 'mimic', 'mirage', 'dream'];

const SEVERITY_ORDER = ['critical', 'high', 'medium', 'low', 'info'];
const SEVERITIES = {
  critical: { zh: '致命', en: 'CRITICAL' },
  high: { zh: '高危', en: 'HIGH' },
  medium: { zh: '中危', en: 'MEDIUM' },
  low: { zh: '低危', en: 'LOW' },
  info: { zh: '情报', en: 'INFO' }
};

const SKIP_REASONS = {
  public: '公开路由',
  'not-tested': '未测试',
  'act-not-run': '该幕未演出',
  'no-state-candidates': '没有可用的本地状态候选',
  'no-variants': '没有可用的路径变体',
  'ghost-already-bypassed': '幽灵已破门，后续略过'
};

const DEFENSES = [
  {
    title: '每一个 API 都在服务端校验授权',
    body: '页面可以被绕过，数据不应该被带走。每个接口都重新确认 subject、role 与 scope，不继承前一层的善意。'
  },
  {
    title: '守卫默认拒绝，fail-closed',
    body: '守卫异常、超时、路由未匹配、会话未知——先关门。不要在“拿不准”的时候把观众放进后台。'
  },
  {
    title: '不要信任 localStorage 里的角色',
    body: '角色与权限只能来自服务端会话。客户端里的 owner 只是一句台词，不是身份证。'
  },
  {
    title: '规范化路由匹配',
    body: '大小写、尾斜杠、重复斜杠、编码、动态段与别名，路由器和守卫必须看同一张地图；未匹配路径默认拒绝。'
  },
  {
    title: 'SSR / RSC / loader / 数据通道共用鉴权',
    body: '页面没有渲染，不代表数据没有先出场。所有数据通道都与页面共用同一套授权判断。'
  },
  {
    title: '默认拒绝的路由表 + 回归测试',
    body: '把每一条受保护路线和每一个角色写进测试。每次改版都重演一次，别让旧漏洞返场。'
  }
];

const CSS = `
:root {
  --ink: #08040d;
  --night: #0d0714;
  --aubergine: #160c22;
  --aubergine-2: #1e102d;
  --velvet: #4a0a16;
  --gold: #d6a65b;
  --gold-bright: #f2d79f;
  --gold-deep: #8b5f28;
  --champagne: #f7e9cf;
  --paper: #efe2cd;
  --muted: #baa9c0;
  --muted-2: #95839e;
  --line: rgba(214, 166, 91, .17);
  --line-strong: rgba(214, 166, 91, .34);
  --danger: #e25866;
  --danger-bright: #ff9aa5;
  --sage: #8bbda2;
  --ember: #e7aa66;
  --display: "Iowan Old Style", "Palatino Linotype", "Book Antiqua", Palatino, "Songti SC", "STSong", "SimSun", Georgia, serif;
  --sans: "Avenir Next", "Segoe UI", "Helvetica Neue", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", Arial, sans-serif;
  --mono: "SFMono-Regular", "Cascadia Mono", Consolas, "Liberation Mono", Menlo, monospace;
  --gutter: clamp(14px, 3.5vw, 56px);
}

*, *::before, *::after { box-sizing: border-box; }
[hidden] { display: none !important; }

html {
  background: var(--ink);
  color-scheme: dark;
  scroll-behavior: smooth;
  -webkit-text-size-adjust: 100%;
}

body {
  margin: 0;
  min-height: 100vh;
  overflow-x: hidden;
  color: var(--paper);
  font-family: var(--sans);
  font-size: 16px;
  line-height: 1.7;
  overflow-wrap: break-word;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-rendering: optimizeLegibility;
  background-color: var(--night);
  background-image:
    radial-gradient(ellipse 90% 48% at 50% -8%, rgba(107, 24, 50, .44), transparent 62%),
    radial-gradient(ellipse 65% 44% at 102% 30%, rgba(68, 39, 91, .36), transparent 66%),
    radial-gradient(ellipse 56% 44% at -6% 58%, rgba(86, 22, 47, .26), transparent 70%),
    linear-gradient(180deg, #100817 0%, #0b0612 46%, #09040e 100%);
  background-attachment: fixed;
  scrollbar-color: #5d3c26 #0c0712;
}

::selection { background: rgba(214, 166, 91, .34); color: #fff8ea; }
a { color: var(--gold-bright); }
button { font: inherit; }
p { margin: 0; }
blockquote { margin: 0; }
h1, h2, h3, h4 { margin: 0; }
ul, ol { margin: 0; padding: 0; list-style: none; }
dl, dd, dt { margin: 0; }
code { font-family: var(--mono); }
em { font-style: italic; }
svg { display: block; }

:focus-visible {
  outline: 2px solid var(--gold-bright);
  outline-offset: 3px;
  border-radius: 2px;
}

.skip-link {
  position: fixed;
  top: 10px;
  left: 10px;
  z-index: 500;
  padding: .65rem 1rem;
  color: #1a0d08;
  background: var(--gold-bright);
  border-radius: 2px;
  text-decoration: none;
  font-weight: 700;
  transform: translateY(-150%);
  transition: transform .2s ease;
}
.skip-link:focus { transform: translateY(0); }

.micro {
  display: block;
  font-family: var(--mono);
  font-size: .62rem;
  line-height: 1.55;
  letter-spacing: .18em;
  text-transform: uppercase;
  color: var(--gold);
}

/* ---------- Backdrop / stage machinery ---------- */
.stage-backdrop {
  position: fixed;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
}
.stage-beam {
  position: absolute;
  top: -22vh;
  width: 56vw;
  height: 122vh;
  opacity: .46;
  pointer-events: none;
  filter: blur(12px);
  background: linear-gradient(180deg, rgba(238, 196, 116, .22), rgba(238, 196, 116, .04) 48%, transparent 78%);
  clip-path: polygon(47% 0, 53% 0, 100% 100%, 0 100%);
  transform-origin: 50% 0;
  mix-blend-mode: screen;
}
.stage-beam--left { left: -18vw; animation: beam-sway-left 15s ease-in-out infinite alternate; }
.stage-beam--right { right: -18vw; animation: beam-sway-right 18s ease-in-out infinite alternate; opacity: .32; }
.stage-vignette {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(ellipse at 50% 42%, transparent 32%, rgba(3, 1, 6, .5) 100%),
    linear-gradient(180deg, rgba(3, 1, 6, .2) 0%, transparent 18%, transparent 78%, rgba(3, 1, 6, .42) 100%);
}

.curtains {
  position: fixed;
  inset: 0;
  z-index: 250;
  overflow: hidden;
  pointer-events: none;
}
.curtain {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 53%;
  will-change: transform;
  background-color: #370711;
  background-image:
    linear-gradient(90deg, rgba(0, 0, 0, .35) 0%, transparent 9%, rgba(255, 225, 190, .04) 18%, rgba(0, 0, 0, .4) 31%, transparent 42%, rgba(255, 226, 190, .035) 50%, rgba(0, 0, 0, .36) 61%, transparent 73%, rgba(255, 225, 190, .04) 84%, rgba(0, 0, 0, .4) 100%),
    repeating-linear-gradient(90deg, #470a16 0 5%, #2a050d 5% 9%, #661226 9% 11.5%, #30060f 11.5% 17%);
  box-shadow: 0 0 90px rgba(0, 0, 0, .9);
}
.curtain::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 24px;
  opacity: .6;
  background: repeating-linear-gradient(90deg, rgba(242, 215, 159, .6) 0 2px, transparent 2px 9px);
}
.curtain--left {
  left: 0;
  transform: translateX(-103%);
  animation: curtain-open-left 1s cubic-bezier(.76, 0, .24, 1) both;
}
.curtain--right {
  right: 0;
  transform: translateX(103%);
  animation: curtain-open-right 1s cubic-bezier(.76, 0, .24, 1) both;
}
.curtains.is-replaying .curtain--left { animation-name: curtain-replay-left; animation-duration: 1.35s; }
.curtains.is-replaying .curtain--right { animation-name: curtain-replay-right; animation-duration: 1.35s; }

.grain {
  position: fixed;
  inset: 0;
  z-index: 260;
  width: 100%;
  height: 100%;
  opacity: .2;
  pointer-events: none;
  mix-blend-mode: soft-light;
}

main { position: relative; z-index: 2; }
.wrap {
  width: min(1240px, calc(100% - (2 * var(--gutter))));
  margin-inline: auto;
}

/* ---------- Hero / playbill ---------- */
.hero {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  padding: clamp(4.9rem, 8vw, 7.4rem) 0 clamp(2.5rem, 5vw, 4rem);
}
.hero::before {
  content: "";
  position: absolute;
  left: 50%;
  bottom: -22%;
  width: min(1200px, 110vw);
  height: 40%;
  z-index: 0;
  pointer-events: none;
  transform: translateX(-50%);
  background: radial-gradient(ellipse at center, rgba(214, 166, 91, .14), transparent 70%);
  filter: blur(10px);
}
.hero::after {
  content: "";
  position: absolute;
  right: 0;
  bottom: 0;
  left: 0;
  height: 1px;
  z-index: 1;
  pointer-events: none;
  background: linear-gradient(90deg, transparent, rgba(214, 166, 91, .38), transparent);
}
.hero-drape {
  position: absolute;
  top: 0;
  bottom: 0;
  z-index: 0;
  width: clamp(42px, 13vw, 192px);
  opacity: .58;
  pointer-events: none;
  background-color: #350610;
  background-image:
    linear-gradient(90deg, rgba(0, 0, 0, .4) 0%, transparent 22%, rgba(255, 225, 190, .035) 44%, rgba(0, 0, 0, .4) 70%, transparent 100%),
    repeating-linear-gradient(90deg, #420914 0 6%, #2a050d 6% 12%, #5e1022 12% 15%, #30060f 15% 22%);
  -webkit-mask-image: linear-gradient(90deg, #000 0%, rgba(0, 0, 0, .92) 38%, rgba(0, 0, 0, .4) 72%, transparent 100%);
  mask-image: linear-gradient(90deg, #000 0%, rgba(0, 0, 0, .92) 38%, rgba(0, 0, 0, .4) 72%, transparent 100%);
}
.hero-drape--left { left: 0; }
.hero-drape--right { right: 0; transform: scaleX(-1); }

.hero-stars {
  position: absolute;
  inset: 0;
  z-index: 0;
  width: 100%;
  height: 100%;
  opacity: .86;
  pointer-events: none;
}
.hero-stars .star {
  fill: #f4dfb0;
  animation: twinkle 5.6s ease-in-out infinite;
  transform-box: fill-box;
  transform-origin: center;
}
.hero-stars .star:nth-child(3n) { animation-delay: -1.7s; animation-duration: 7.2s; }
.hero-stars .star:nth-child(4n) { animation-delay: -3.1s; animation-duration: 4.7s; }
.hero-stars .star:nth-child(5n) { animation-delay: -4.4s; opacity: .55; }
.hero-stars .spark { fill: none; stroke: #f2d79f; stroke-width: 1; animation: twinkle 6.8s ease-in-out infinite; opacity: .66; }
.hero-stars .spark:nth-of-type(2n) { animation-delay: -2.8s; }

.light-crack {
  position: absolute;
  z-index: 0;
  pointer-events: none;
  overflow: visible;
  opacity: .66;
  filter: drop-shadow(0 0 10px rgba(231, 178, 99, .35));
}
.light-crack--right { top: 5%; right: -7%; width: min(35vw, 480px); }
.light-crack--left { top: 50%; left: -9%; width: min(28vw, 380px); opacity: .38; }

.hero-inner { position: relative; z-index: 2; }

.playbill {
  position: relative;
  isolation: isolate;
  width: min(1080px, 100%);
  margin-inline: auto;
  padding: clamp(2.1rem, 4.6vw, 4.1rem) clamp(1.15rem, 4.4vw, 4rem) clamp(1.8rem, 3.8vw, 3.2rem);
  border: 1px solid var(--line-strong);
  border-radius: 2px;
  text-align: center;
  background:
    radial-gradient(ellipse 70% 56% at 50% 0%, rgba(94, 26, 49, .32), transparent 64%),
    linear-gradient(180deg, rgba(22, 11, 33, .9), rgba(10, 6, 16, .78));
  box-shadow:
    0 48px 120px rgba(0, 0, 0, .54),
    0 0 90px rgba(80, 16, 38, .12),
    inset 0 0 100px rgba(70, 14, 36, .2);
}
.playbill::before {
  content: "";
  position: absolute;
  inset: clamp(6px, .85vw, 12px);
  z-index: -1;
  border: 1px solid rgba(214, 166, 91, .15);
  pointer-events: none;
}
.frame-corner {
  position: absolute;
  z-index: 2;
  width: clamp(20px, 2.4vw, 34px);
  height: clamp(20px, 2.4vw, 34px);
  pointer-events: none;
  border: 0 solid rgba(214, 166, 91, .58);
}
.frame-corner--tl { top: 0; left: 0; border-top-width: 2px; border-left-width: 2px; }
.frame-corner--tr { top: 0; right: 0; border-top-width: 2px; border-right-width: 2px; }
.frame-corner--bl { bottom: 0; left: 0; border-bottom-width: 2px; border-left-width: 2px; }
.frame-corner--br { bottom: 0; right: 0; border-bottom-width: 2px; border-right-width: 2px; }

.eyebrow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: .35rem .8rem;
  margin-bottom: clamp(1.2rem, 3vw, 2rem);
  font-family: var(--mono);
  font-size: clamp(.55rem, .72vw, .66rem);
  letter-spacing: .22em;
  line-height: 1.7;
  text-transform: uppercase;
  color: var(--muted);
}
.eyebrow-star { color: var(--gold); font-size: .8rem; }
.eyebrow-sep { color: var(--gold-deep); }

.hero-mask-wrap { position: relative; margin-inline: auto; width: clamp(178px, 22vw, 268px); }
.hero-mask-wrap::before {
  content: "";
  position: absolute;
  inset: 12% 8% 2%;
  border-radius: 50%;
  background: radial-gradient(ellipse at center, rgba(232, 177, 94, .23), transparent 68%);
  filter: blur(18px);
  pointer-events: none;
}
.hero-mask { position: relative; width: 100%; height: auto; }

.wordmark {
  margin: 0;
  padding-left: .1em;
  font-family: var(--display);
  font-weight: 400;
  font-size: clamp(3.6rem, 12vw, 10.8rem);
  line-height: .82;
  letter-spacing: .1em;
  text-transform: uppercase;
  color: #f2d79f;
  background-image: linear-gradient(100deg, #90622c 0%, #f7e5b8 22%, #d3a056 44%, #fff4d2 56%, #c69447 72%, #8f622d 100%);
  background-size: 200% 100%;
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 14px 32px rgba(0, 0, 0, .58));
  animation: foil-shift 13s ease-in-out infinite alternate;
}
@supports not ((-webkit-background-clip: text) or (background-clip: text)) {
  .wordmark { color: var(--gold-bright); -webkit-text-fill-color: currentColor; background: none; animation: none; }
}
.cn-title {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: .5em;
  margin: .45rem 0 0;
  padding-left: .52em;
  font-family: var(--display);
  font-weight: 400;
  font-size: clamp(1.55rem, 3.4vw, 2.7rem);
  line-height: 1.2;
  letter-spacing: .52em;
  color: var(--gold-bright);
}
.cn-title span { padding: 0; color: rgba(214, 166, 91, .42); font-size: .6em; letter-spacing: 0; }
.subtitle {
  margin: 1.05rem 0 0;
  font-family: var(--sans);
  font-size: clamp(.6rem, .95vw, .78rem);
  font-weight: 500;
  letter-spacing: clamp(.16em, .34vw, .34em);
  line-height: 1.7;
  text-transform: uppercase;
  color: var(--muted);
}
.flourish {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: .9rem;
  width: min(420px, 82%);
  margin: 1.25rem auto;
  color: var(--gold);
}
.flourish span { flex: 1; height: 1px; background: linear-gradient(90deg, transparent, rgba(214, 166, 91, .55)); }
.flourish span:last-child { background: linear-gradient(90deg, rgba(214, 166, 91, .55), transparent); }
.flourish i { font-size: .52rem; font-style: normal; transform: rotate(45deg); color: var(--gold); }

.tagline {
  font-family: var(--display);
  font-weight: 400;
  font-size: clamp(1.4rem, 2.55vw, 2.08rem);
  line-height: 1.42;
  letter-spacing: .11em;
  color: var(--champagne);
  text-wrap: balance;
}
.tagline-whisper {
  max-width: 55ch;
  margin: .5rem auto 0;
  font-size: clamp(.78rem, 1vw, .88rem);
  line-height: 1.8;
  letter-spacing: .04em;
  color: var(--muted);
}

.target-cartouche {
  position: relative;
  width: min(760px, 100%);
  margin: 1.65rem auto .8rem;
  padding: .8rem 1.1rem .76rem;
  border-block: 1px solid var(--line);
  background: linear-gradient(180deg, transparent, rgba(214, 166, 91, .045), transparent);
}
.target-cartouche .micro { margin-bottom: .2rem; font-size: .55rem; }
.target-url {
  display: block;
  overflow-wrap: anywhere;
  color: #f5e7cd;
  font-size: clamp(.72rem, 1.05vw, .9rem);
  letter-spacing: .01em;
  line-height: 1.65;
}

.hero-meta {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: .55rem 1.55rem;
  margin-top: .85rem;
}
.hero-meta li {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: .12rem;
  min-width: 96px;
}
.hero-meta .micro { font-size: .52rem; color: var(--muted-2); }
.hero-meta .meta-value {
  color: var(--champagne);
  font-family: var(--mono);
  font-size: .67rem;
  line-height: 1.65;
  overflow-wrap: anywhere;
  text-align: center;
}

.auth-chip {
  display: inline-flex;
  align-items: center;
  gap: .35rem;
  padding: .12rem .48rem;
  border: 1px solid;
  border-radius: 999px;
  font-family: var(--sans);
  font-size: .63rem;
  line-height: 1.6;
  letter-spacing: .08em;
  white-space: nowrap;
}
.auth-chip::before { content: ""; width: .38rem; height: .38rem; border-radius: 50%; background: currentColor; box-shadow: 0 0 8px currentColor; }
.auth-chip--yes { color: #bce1c4; border-color: rgba(139, 189, 162, .38); background: rgba(63, 112, 83, .16); }
.auth-chip--no { color: #ffc2c8; border-color: rgba(226, 88, 102, .46); background: rgba(143, 25, 42, .2); }

.verdict {
  display: grid;
  grid-template-columns: clamp(108px, 16vw, 178px) minmax(0, 1fr);
  gap: clamp(1rem, 3vw, 2.3rem);
  align-items: center;
  max-width: 860px;
  margin: clamp(1.8rem, 3.4vw, 2.6rem) auto 0;
  padding-top: clamp(1.4rem, 3vw, 2.2rem);
  border-top: 1px solid var(--line);
  text-align: left;
}
.seal {
  width: 100%;
  transform: rotate(-6deg);
  filter: drop-shadow(0 0 26px rgba(214, 166, 91, .22));
  animation: seal-breathe 9s ease-in-out infinite;
}
.seal svg { width: 100%; height: auto; overflow: visible; }
.seal-disc { fill: #51101a; }
.seal--sealed .seal-disc { fill: #16231e; }
.seal-ring { fill: none; stroke: var(--gold); stroke-width: 1; opacity: .7; }
.seal-ring--outer { stroke-width: 1.3; opacity: .86; }
.seal-ring--inner { stroke-width: .8; opacity: .52; }
.seal-arc {
  fill: var(--gold);
  font-family: var(--sans);
  font-size: 7.2px;
  letter-spacing: .7px;
}
.seal-cn {
  fill: #f9e7bb;
  font-family: var(--display);
  font-size: 66px;
  font-weight: 400;
}
.seal-en {
  fill: var(--gold);
  font-family: var(--sans);
  font-size: 8px;
  font-weight: 600;
  letter-spacing: 2.3px;
}
.seal-crack { fill: none; stroke: rgba(255, 229, 188, .46); stroke-width: 1.05; stroke-linecap: round; }
.seal-lock { fill: none; stroke: rgba(242, 215, 159, .64); stroke-width: 1.3; stroke-linecap: round; }

.verdict-copy .micro { font-size: .55rem; }
.verdict-label {
  margin-top: .18rem;
  font-family: var(--mono);
  font-size: clamp(.6rem, .8vw, .7rem);
  letter-spacing: .22em;
  text-transform: uppercase;
  color: #f0a5ad;
}
.verdict--sealed .verdict-label { color: var(--sage); }
.verdict-headline {
  margin-top: .3rem;
  font-family: var(--display);
  font-weight: 400;
  font-size: clamp(1.5rem, 3.15vw, 2.4rem);
  line-height: 1.36;
  letter-spacing: .04em;
  color: var(--champagne);
  text-wrap: balance;
}
.severity-strip { display: flex; flex-wrap: wrap; gap: .36rem; margin-top: .85rem; }
.sev-pill {
  display: inline-flex;
  align-items: baseline;
  gap: .28rem;
  padding: .1rem .48rem;
  border: 1px solid;
  border-radius: 999px;
  font-size: .62rem;
  line-height: 1.6;
  letter-spacing: .05em;
  white-space: nowrap;
}
.sev-pill b { font-family: var(--mono); font-size: .66rem; font-weight: 600; }
.sev-pill--critical { color: #ffb3bb; border-color: rgba(255, 125, 140, .38); background: rgba(172, 31, 51, .18); }
.sev-pill--high { color: #ffc18e; border-color: rgba(231, 170, 102, .36); background: rgba(137, 73, 28, .18); }
.sev-pill--medium { color: #f0d08d; border-color: rgba(214, 166, 91, .34); background: rgba(110, 77, 24, .18); }
.sev-pill--low { color: #b7ddc5; border-color: rgba(139, 189, 162, .34); background: rgba(45, 92, 68, .16); }
.sev-pill--info { color: #d9c7e4; border-color: rgba(186, 169, 192, .32); background: rgba(90, 67, 105, .18); }

.counts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  max-width: 860px;
  margin: clamp(1.6rem, 3vw, 2.4rem) auto 0;
  border-block: 1px solid var(--line);
}
.counts li { padding: .85rem .5rem .8rem; text-align: center; }
.counts li + li { border-left: 1px solid var(--line); }
.count-num {
  display: block;
  font-family: var(--display);
  font-size: clamp(1.8rem, 3.3vw, 2.6rem);
  line-height: 1;
  color: var(--gold-bright);
}
.count-label {
  display: block;
  margin-top: .38rem;
  font-family: var(--mono);
  font-size: .55rem;
  line-height: 1.65;
  letter-spacing: .13em;
  text-transform: uppercase;
  color: var(--muted-2);
}
.count-label b {
  display: block;
  margin-bottom: .1rem;
  font-family: var(--sans);
  font-size: .69rem;
  font-weight: 500;
  letter-spacing: .12em;
  color: var(--paper);
}

.authorized-line {
  max-width: 860px;
  margin: 1rem auto 0;
  font-size: .68rem;
  line-height: 1.7;
  letter-spacing: .03em;
  color: var(--muted-2);
}
.authorized-line strong { color: var(--gold); font-weight: 500; }

.hero-controls {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  width: min(1080px, 100%);
  margin: 1.15rem auto 0;
}
.scroll-cue {
  display: inline-flex;
  align-items: center;
  gap: .7rem;
  font-family: var(--mono);
  font-size: .56rem;
  letter-spacing: .18em;
  text-transform: uppercase;
  color: var(--muted-2);
  text-decoration: none;
}
.scroll-cue:hover { color: var(--gold); }
.scroll-line { display: block; width: 42px; height: 1px; background: linear-gradient(90deg, transparent, var(--gold)); }

.replay {
  display: inline-flex;
  align-items: center;
  gap: .45rem;
  -webkit-appearance: none;
  appearance: none;
  padding: .52rem .9rem;
  border: 1px solid var(--line-strong);
  border-radius: 2px;
  background: rgba(8, 4, 13, .46);
  color: var(--gold-bright);
  font-family: var(--sans);
  font-size: .68rem;
  letter-spacing: .12em;
  cursor: pointer;
  transition: border-color .2s ease, background .2s ease, color .2s ease;
}
.replay:hover { border-color: var(--gold); background: rgba(214, 166, 91, .12); color: #fff3dc; }
.replay svg { flex: none; }

/* ---------- Acts ---------- */
.act {
  position: relative;
  padding: clamp(4.3rem, 8vw, 8rem) 0;
}
.act::before {
  content: attr(data-act);
  position: absolute;
  top: .05em;
  right: var(--gutter);
  z-index: 0;
  font-family: var(--display);
  font-weight: 400;
  font-size: clamp(9rem, 23vw, 21rem);
  line-height: .8;
  letter-spacing: -.04em;
  color: rgba(214, 166, 91, .036);
  pointer-events: none;
  user-select: none;
}
.act > .wrap { position: relative; z-index: 1; }
.act-head {
  margin-bottom: clamp(1.9rem, 3.8vw, 3.2rem);
  padding-bottom: 1.25rem;
  border-bottom: 1px solid var(--line);
}
.act-no {
  display: flex;
  align-items: center;
  gap: .6rem;
  font-family: var(--mono);
  font-size: .63rem;
  line-height: 1.7;
  letter-spacing: .22em;
  text-transform: uppercase;
  color: var(--gold);
}
.act-no::before { content: ""; width: 28px; height: 1px; background: var(--gold); opacity: .55; }
.act-title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: .35rem 1.4rem;
  margin-top: .25rem;
}
.act-title-row h2 {
  font-family: var(--display);
  font-weight: 400;
  font-size: clamp(2.35rem, 5vw, 4.5rem);
  line-height: 1.06;
  letter-spacing: .05em;
  color: var(--paper);
  text-shadow: 0 2px 30px rgba(0, 0, 0, .5);
}
.act-en {
  font-family: var(--sans);
  font-size: clamp(.62rem, .92vw, .76rem);
  font-weight: 500;
  line-height: 1.7;
  letter-spacing: .3em;
  text-transform: uppercase;
  color: var(--gold);
}
.act-dek {
  max-width: 66ch;
  margin-top: .75rem;
  font-size: .93rem;
  line-height: 1.8;
  color: var(--muted);
  text-wrap: pretty;
}

/* ---------- Cast ---------- */
.cast-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: clamp(.65rem, 1.1vw, .95rem);
}
.persona-card {
  --persona: #b9a4f0;
  --persona-rgb: 185, 164, 240;
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 1rem .95rem .9rem;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 2px;
  background-image:
    radial-gradient(ellipse 80% 55% at 50% 0%, rgba(var(--persona-rgb), .15), transparent 64%),
    linear-gradient(165deg, rgba(31, 17, 44, .82), rgba(11, 7, 17, .76));
  box-shadow: 0 20px 45px rgba(0, 0, 0, .2);
  transition: transform .3s ease, border-color .3s ease, box-shadow .3s ease;
}
.persona-card--ghost { --persona: #b9a4f0; --persona-rgb: 185, 164, 240; }
.persona-card--mimic { --persona: #e1a8b0; --persona-rgb: 225, 168, 176; }
.persona-card--mirage { --persona: #ecc17d; --persona-rgb: 236, 193, 125; }
.persona-card--dream { --persona: #a8b6e7; --persona-rgb: 168, 182, 231; }
.persona-card--phantom { --persona: #dd7c8c; --persona-rgb: 221, 124, 140; }
.persona-card::before {
  content: "";
  position: absolute;
  top: 0;
  right: 0;
  left: 0;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgba(var(--persona-rgb), .8), transparent);
}
.persona-card::after {
  content: "";
  position: absolute;
  right: -30%;
  bottom: -36%;
  width: 120%;
  height: 70%;
  border-radius: 50%;
  background: radial-gradient(ellipse at center, rgba(var(--persona-rgb), .1), transparent 68%);
  pointer-events: none;
}
@media (hover: hover) {
  .persona-card:hover {
    transform: translateY(-4px);
    border-color: rgba(var(--persona-rgb), .42);
    box-shadow: 0 24px 55px rgba(0, 0, 0, .32);
  }
}
.persona-top {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .5rem;
  font-family: var(--mono);
  font-size: .52rem;
  line-height: 1.6;
  letter-spacing: .14em;
  text-transform: uppercase;
  color: var(--muted-2);
}
.persona-role { color: var(--persona); opacity: .86; text-align: right; }
.persona-medallion {
  position: relative;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 68px;
  height: 68px;
  margin: 1.25rem auto .95rem;
  border: 1px solid rgba(var(--persona-rgb), .62);
  border-radius: 50%;
  color: var(--persona);
  background:
    radial-gradient(circle at 50% 32%, rgba(var(--persona-rgb), .24), transparent 64%),
    rgba(7, 4, 11, .38);
  box-shadow: 0 0 0 5px rgba(var(--persona-rgb), .045), 0 0 30px rgba(var(--persona-rgb), .12);
  font-family: var(--display);
  font-size: 2rem;
  line-height: 1;
}
.persona-medallion::before {
  content: "";
  position: absolute;
  inset: 6px;
  border: 1px solid rgba(var(--persona-rgb), .22);
  border-radius: 50%;
}
.persona-name {
  position: relative;
  z-index: 1;
  font-family: var(--display);
  font-size: clamp(1.5rem, 2.1vw, 1.85rem);
  font-weight: 400;
  line-height: 1.2;
  letter-spacing: .14em;
  text-align: center;
  color: var(--paper);
}
.persona-en {
  position: relative;
  z-index: 1;
  display: block;
  margin-top: .3rem;
  font-family: var(--mono);
  font-size: .54rem;
  line-height: 1.6;
  letter-spacing: .26em;
  text-align: center;
  color: var(--persona);
}
.persona-blurb {
  position: relative;
  z-index: 1;
  flex: 1;
  margin: .75rem 0 .85rem;
  font-size: .84rem;
  line-height: 1.78;
  text-align: center;
  color: var(--muted);
  text-wrap: pretty;
}
.persona-stats {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: .25rem;
  margin-top: auto;
  padding-top: .7rem;
  border-top: 1px solid rgba(var(--persona-rgb), .15);
  text-align: center;
}
.persona-stats dt {
  font-family: var(--mono);
  font-size: .5rem;
  line-height: 1.5;
  letter-spacing: .08em;
  color: var(--muted-2);
}
.persona-stats dd {
  margin-top: .1rem;
  font-family: var(--display);
  font-size: 1.2rem;
  line-height: 1.2;
  color: var(--gold-bright);
}

/* ---------- Routes / the performance ---------- */
.matrix-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: .55rem 1.2rem;
  margin-bottom: 1.15rem;
  padding: .78rem 1rem;
  border: 1px solid var(--line);
  background: rgba(8, 4, 13, .28);
  font-size: .7rem;
  line-height: 1.7;
  color: var(--muted);
}
.legend-title {
  font-family: var(--mono);
  font-size: .55rem;
  letter-spacing: .18em;
  text-transform: uppercase;
  color: var(--gold);
}
.legend-item { display: inline-flex; align-items: center; gap: .4rem; }
.legend-item em { font-style: normal; color: var(--muted-2); font-size: .65rem; }
.legend-dot { width: .48rem; height: .48rem; border-radius: 50%; background: currentColor; box-shadow: 0 0 8px currentColor; }
.legend-dot--held { color: var(--sage); }
.legend-dot--breach { color: var(--danger); }
.legend-dot--public { color: var(--gold); }
.legend-dot--gap { color: var(--ember); }
.legend-dot--untested { color: var(--muted-2); }

.route-list { display: flex; flex-direction: column; gap: 1rem; }
.route-card {
  position: relative;
  overflow: hidden;
  padding: clamp(.95rem, 1.8vw, 1.5rem);
  border: 1px solid var(--line);
  border-radius: 2px;
  background-image: linear-gradient(140deg, rgba(27, 14, 39, .84), rgba(12, 7, 18, .76));
  box-shadow: 0 22px 50px rgba(0, 0, 0, .17);
  transition: border-color .3s ease, box-shadow .3s ease;
}
.route-card::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 2px;
  background: linear-gradient(180deg, transparent, rgba(214, 166, 91, .65), transparent);
  opacity: .55;
}
.route-card--breached {
  border-color: rgba(214, 92, 106, .28);
  box-shadow: 0 22px 50px rgba(0, 0, 0, .17), inset 0 0 90px rgba(112, 18, 38, .11);
}
.route-card--breached::before {
  background: linear-gradient(180deg, transparent, var(--danger), transparent);
  opacity: 1;
}
.route-layout {
  display: grid;
  grid-template-columns: minmax(0, .86fr) minmax(0, 1.14fr);
  gap: clamp(1rem, 2.2vw, 2rem);
  align-items: start;
}
.route-main { min-width: 0; }
.route-index { font-size: .53rem; color: var(--muted-2); }
.route-name {
  margin-top: .2rem;
  font-family: var(--display);
  font-size: clamp(1.4rem, 2.2vw, 1.9rem);
  font-weight: 400;
  line-height: 1.28;
  letter-spacing: .05em;
  color: var(--champagne);
}
.route-path { margin-top: .3rem; font-size: .74rem; line-height: 1.7; color: var(--muted); }
.route-path-label {
  margin-right: .45rem;
  font-family: var(--mono);
  font-size: .5rem;
  letter-spacing: .13em;
  text-transform: uppercase;
  color: var(--muted-2);
}
.route-path code { overflow-wrap: anywhere; color: var(--gold-bright); font-size: .76rem; }
.route-badges { display: flex; flex-wrap: wrap; gap: .35rem; margin-top: .75rem; }
.tag {
  display: inline-flex;
  align-items: center;
  padding: .17rem .48rem;
  border: 1px solid var(--line);
  border-radius: 2px;
  font-family: var(--sans);
  font-size: .59rem;
  line-height: 1.55;
  letter-spacing: .08em;
  color: var(--muted);
  white-space: nowrap;
}
.tag--protected { color: #ffc1c7; border-color: rgba(226, 113, 126, .36); background: rgba(150, 27, 45, .16); }
.tag--public { color: #b8dfc6; border-color: rgba(139, 189, 162, .34); background: rgba(48, 95, 70, .15); }
.tag--sensitive { color: #ffd0a9; border-color: rgba(231, 170, 102, .34); background: rgba(130, 80, 30, .13); }
.tag--expected { color: #d8c5e3; border-color: rgba(186, 169, 192, .3); background: rgba(78, 57, 93, .16); }
.guard-line {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: .4rem;
  margin-top: .8rem;
  font-size: .68rem;
  line-height: 1.7;
  color: var(--muted);
}
.guard-line .micro { display: inline; margin: 0; font-size: .52rem; color: var(--muted-2); }
.guard-line code { overflow-wrap: anywhere; color: var(--gold); font-size: .7rem; }

.route-outcomes { min-width: 0; }
.outcomes-title { font-size: .53rem; color: var(--muted-2); }
.outcomes-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: .5rem;
  margin-top: .55rem;
}
.outcome {
  min-width: 0;
  padding: .58rem .62rem;
  border: 1px solid rgba(214, 166, 91, .13);
  border-radius: 2px;
  background: rgba(5, 3, 9, .23);
}
.outcome--breach {
  border-color: rgba(226, 88, 102, .34);
  background: linear-gradient(150deg, rgba(102, 17, 33, .28), rgba(5, 3, 9, .22));
}
.outcome--held { border-color: rgba(139, 189, 162, .18); }
.outcome--warn, .outcome--gap { border-color: rgba(231, 170, 102, .22); }
.outcome-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .35rem; }
.outcome-persona {
  display: inline-flex;
  align-items: center;
  gap: .34rem;
  min-width: 0;
  font-size: .72rem;
  line-height: 1.5;
  color: var(--paper);
}
.mini-glyph {
  display: grid;
  place-items: center;
  flex: none;
  width: 1.36rem;
  height: 1.36rem;
  border: 1px solid rgba(214, 166, 91, .28);
  border-radius: 50%;
  color: var(--persona, var(--gold));
  font-family: var(--display);
  font-size: .76rem;
  line-height: 1;
}
.mini-glyph--ghost { --persona: #b9a4f0; }
.mini-glyph--mimic { --persona: #e1a8b0; }
.mini-glyph--mirage { --persona: #ecc17d; }
.mini-glyph--dream { --persona: #a8b6e7; }
.mini-glyph--phantom { --persona: #dd7c8c; }
.mini-glyph--other { --persona: var(--muted); }
.outcome-badge {
  display: inline-flex;
  align-items: center;
  padding: .1rem .42rem;
  border: 1px solid currentColor;
  border-radius: 999px;
  font-size: .6rem;
  line-height: 1.6;
  letter-spacing: .06em;
  white-space: nowrap;
}
.outcome--held .outcome-badge { color: #a5d5b7; background: rgba(58, 107, 79, .16); }
.outcome--breach .outcome-badge { color: #ffa0ab; border-color: rgba(255, 113, 130, .42); background: rgba(157, 25, 45, .24); }
.outcome--public .outcome-badge { color: var(--gold-bright); background: rgba(113, 79, 26, .16); }
.outcome--warn .outcome-badge, .outcome--gap .outcome-badge { color: #f0b980; background: rgba(122, 76, 27, .16); }
.outcome--untested .outcome-badge { color: var(--muted-2); background: rgba(80, 68, 85, .14); }
.outcome-detail {
  display: block;
  margin-top: .32rem;
  font-size: .66rem;
  line-height: 1.65;
  letter-spacing: .02em;
  color: var(--muted);
}
.outcome-extra {
  display: block;
  margin-top: .2rem;
  overflow-wrap: anywhere;
  font-size: .6rem;
  line-height: 1.55;
  color: var(--muted-2);
}
.outcome-extra b {
  margin-right: .25rem;
  font-family: var(--mono);
  font-size: .5rem;
  font-weight: 500;
  letter-spacing: .08em;
  color: var(--gold);
}
.outcome-extra code { font-size: .6rem; color: var(--muted); }

.route-apis {
  margin-top: 1rem;
  padding-top: .85rem;
  border-top: 1px solid var(--line);
}
.api-list { display: flex; flex-direction: column; gap: .28rem; margin-top: .35rem; }
.api-item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: .35rem .48rem;
  min-width: 0;
  padding: .24rem 0;
  font-size: .68rem;
  line-height: 1.7;
}
.api-url { overflow-wrap: anywhere; color: var(--champagne); font-size: .71rem; }
.api-empty { margin-top: .35rem; font-size: .68rem; color: var(--muted-2); }
.status-chip {
  display: inline-flex;
  align-items: baseline;
  gap: .22rem;
  padding: .08rem .4rem;
  border: 1px solid currentColor;
  border-radius: 2px;
  font-family: var(--mono);
  font-size: .6rem;
  line-height: 1.6;
  letter-spacing: .02em;
  white-space: nowrap;
}
.status-chip small { font-size: .45rem; letter-spacing: .08em; opacity: .65; }
.status-chip--danger { color: #ffa0ab; border-color: rgba(255, 113, 130, .38); background: rgba(145, 22, 40, .19); }
.status-chip--warn { color: #f0b980; border-color: rgba(231, 170, 102, .34); background: rgba(116, 72, 24, .16); }
.status-chip--safe { color: #a7d6b9; border-color: rgba(139, 189, 162, .32); background: rgba(48, 94, 67, .15); }
.status-chip--neutral { color: var(--muted); border-color: rgba(186, 169, 192, .26); background: rgba(85, 68, 97, .12); }
.marker-text {
  min-width: 0;
  overflow-wrap: anywhere;
  font-family: var(--mono);
  font-size: .6rem;
  line-height: 1.6;
  color: var(--muted-2);
}

/* ---------- Findings / cracks ---------- */
.findings-toolbar {
  display: flex;
  flex-direction: column;
  gap: .4rem;
  margin-bottom: 1.2rem;
  padding: .8rem .95rem;
  border: 1px solid var(--line);
  background: rgba(8, 4, 13, .3);
}
.filter-row { display: flex; flex-wrap: wrap; align-items: center; gap: .38rem; }
.filter-label {
  margin: 0 .15rem 0 .3rem;
  font-family: var(--mono);
  font-size: .53rem;
  line-height: 1.6;
  letter-spacing: .14em;
  text-transform: uppercase;
  color: var(--gold);
}
.filter-chip {
  display: inline-flex;
  align-items: center;
  gap: .25rem;
  -webkit-appearance: none;
  appearance: none;
  padding: .27rem .66rem;
  border: 1px solid rgba(214, 166, 91, .22);
  border-radius: 999px;
  background: rgba(8, 4, 13, .3);
  color: var(--muted);
  font-family: var(--sans);
  font-size: .71rem;
  line-height: 1.55;
  letter-spacing: .04em;
  cursor: pointer;
  transition: border-color .2s ease, color .2s ease, background .2s ease;
}
.filter-chip:hover { border-color: rgba(214, 166, 91, .56); color: var(--paper); }
.filter-chip[aria-pressed="true"] {
  border-color: transparent;
  color: #1c0d08;
  font-weight: 600;
  background: linear-gradient(120deg, #f2d79f, #c7923f);
  box-shadow: 0 2px 18px rgba(214, 166, 91, .16);
}
.chip-count { font-family: var(--mono); font-size: .58rem; opacity: .7; }
.filter-status { font-size: .65rem; line-height: 1.6; color: var(--muted-2); }
.filter-empty {
  margin-top: 1rem;
  padding: 2.2rem 1rem;
  border: 1px dashed rgba(214, 166, 91, .24);
  text-align: center;
  background: rgba(8, 4, 13, .25);
}
.filter-empty h3 { font-family: var(--display); font-size: 1.8rem; font-weight: 400; color: var(--champagne); }
.filter-empty p { margin-top: .3rem; color: var(--muted); font-size: .8rem; }
.nojs-note { margin-bottom: .9rem; font-size: .72rem; color: var(--muted-2); }

.finding-list { display: flex; flex-direction: column; gap: 1rem; }
.finding-card {
  --severity-color: #b6a7c4;
  position: relative;
  overflow: hidden;
  padding: clamp(1rem, 2vw, 1.5rem);
  border: 1px solid var(--line);
  border-radius: 2px;
  background-image: linear-gradient(150deg, rgba(30, 16, 42, .84), rgba(12, 7, 18, .78));
  box-shadow: 0 22px 50px rgba(0, 0, 0, .16);
}
.finding-card::before {
  content: "";
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 2px;
  background: linear-gradient(180deg, transparent, var(--severity-color), transparent);
  box-shadow: 0 0 22px var(--severity-color);
  opacity: .9;
}
.finding-card--critical { --severity-color: #ef5f6f; }
.finding-card--high { --severity-color: #e7aa66; }
.finding-card--medium { --severity-color: #d6a65b; }
.finding-card--low { --severity-color: #8bbda2; }
.finding-card--info { --severity-color: #a99ab8; }

.finding-meta { display: flex; flex-wrap: wrap; align-items: center; gap: .35rem .45rem; }
.finding-index {
  margin-right: .15rem;
  font-family: var(--mono);
  font-size: .53rem;
  line-height: 1.7;
  letter-spacing: .13em;
  text-transform: uppercase;
  color: var(--muted-2);
}
.severity-chip {
  display: inline-flex;
  align-items: baseline;
  gap: .28rem;
  padding: .17rem .52rem;
  border: 1px solid;
  border-radius: 2px;
  font-family: var(--sans);
  font-size: .66rem;
  font-weight: 600;
  line-height: 1.6;
  letter-spacing: .07em;
  white-space: nowrap;
}
.severity-chip small { font-family: var(--mono); font-size: .48rem; font-weight: 500; letter-spacing: .1em; opacity: .72; }
.severity-chip--critical { color: #ffb0b9; border-color: rgba(255, 116, 133, .4); background: rgba(164, 27, 47, .22); }
.severity-chip--high { color: #ffc592; border-color: rgba(231, 170, 102, .38); background: rgba(132, 71, 28, .19); }
.severity-chip--medium { color: #f1d08c; border-color: rgba(214, 166, 91, .37); background: rgba(105, 75, 23, .19); }
.severity-chip--low { color: #b7ddc5; border-color: rgba(139, 189, 162, .34); background: rgba(45, 92, 68, .16); }
.severity-chip--info { color: #dac6e5; border-color: rgba(186, 169, 192, .32); background: rgba(90, 67, 105, .18); }
.persona-chip {
  display: inline-flex;
  align-items: center;
  gap: .3rem;
  padding: .1rem .5rem .1rem .16rem;
  border: 1px solid rgba(214, 166, 91, .2);
  border-radius: 999px;
  color: var(--muted);
  font-size: .65rem;
  line-height: 1.7;
  letter-spacing: .04em;
  white-space: nowrap;
}
.persona-chip-glyph {
  display: grid;
  place-items: center;
  width: 1.35rem;
  height: 1.35rem;
  border: 1px solid rgba(214, 166, 91, .24);
  border-radius: 50%;
  color: var(--gold);
  background: rgba(8, 4, 13, .34);
  font-family: var(--display);
  font-size: .75rem;
  line-height: 1;
}
.persona-chip small { font-family: var(--mono); font-size: .45rem; letter-spacing: .09em; opacity: .55; }
.finding-id { margin-left: auto; color: var(--muted-2); font-family: var(--mono); font-size: .55rem; letter-spacing: .07em; }
.finding-route {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: .45rem;
  margin-top: .65rem;
  font-size: .65rem;
  line-height: 1.7;
  color: var(--muted);
}
.finding-route .micro { display: inline; margin: 0; font-size: .51rem; color: var(--muted-2); }
.finding-route code { overflow-wrap: anywhere; color: var(--gold-bright); font-size: .68rem; }
.finding-title {
  margin-top: .8rem;
  font-family: var(--display);
  font-weight: 400;
  font-size: clamp(1.45rem, 2.6vw, 2.2rem);
  line-height: 1.25;
  letter-spacing: .035em;
  color: var(--champagne);
  text-wrap: balance;
}
.finding-subtitle {
  margin-top: .3rem;
  font-family: var(--display);
  font-size: clamp(.84rem, 1.1vw, .94rem);
  font-style: italic;
  line-height: 1.7;
  letter-spacing: .04em;
  color: var(--gold);
}
.finding-story {
  max-width: 80ch;
  margin-top: .8rem;
  font-size: .92rem;
  line-height: 1.9;
  color: #d8cad6;
  text-wrap: pretty;
  white-space: pre-line;
}
.finding-body {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(0, .9fr);
  gap: clamp(1rem, 2.5vw, 2rem);
  margin-top: 1.15rem;
  padding-top: 1rem;
  border-top: 1px solid var(--line);
}
.block-label { margin-bottom: .45rem; font-size: .53rem; color: var(--muted-2); }
.evidence > div {
  display: grid;
  grid-template-columns: minmax(6.2rem, .34fr) minmax(0, 1fr);
  gap: .8rem;
  padding: .45rem 0;
  border-bottom: 1px dotted rgba(214, 166, 91, .12);
}
.evidence > div:last-child { border-bottom: 0; }
.evidence dt {
  font-family: var(--mono);
  font-size: .58rem;
  line-height: 1.65;
  letter-spacing: .09em;
  text-transform: uppercase;
  color: var(--muted-2);
}
.evidence dt span { display: block; color: #c4b2ad; font-family: var(--sans); font-size: .7rem; letter-spacing: .03em; text-transform: none; }
.evidence dt small { display: block; margin-top: .08rem; font-size: .46rem; letter-spacing: .11em; opacity: .7; }
.evidence dd { min-width: 0; overflow-wrap: anywhere; font-size: .82rem; line-height: 1.75; color: var(--paper); }
.evidence dd code { font-size: .74rem; color: var(--gold-bright); white-space: pre-wrap; word-break: break-word; }
.evidence dd .api-list { margin-top: 0; }
.evidence-plain { white-space: pre-line; }
.bool {
  display: inline-flex;
  align-items: center;
  padding: .05rem .42rem;
  border: 1px solid currentColor;
  border-radius: 999px;
  font-size: .57rem;
  line-height: 1.6;
  letter-spacing: .05em;
}
.bool--yes { color: #ffa0ab; border-color: rgba(255, 113, 130, .38); background: rgba(145, 22, 40, .19); }
.bool--no { color: #a7d6b9; border-color: rgba(139, 189, 162, .32); background: rgba(48, 94, 67, .15); }
.evidence-empty { font-size: .74rem; color: var(--muted-2); }

.recommendation {
  align-self: start;
  padding: .85rem .95rem .9rem;
  border: 1px solid rgba(214, 166, 91, .18);
  border-left: 2px solid var(--gold);
  background: rgba(214, 166, 91, .04);
}
.recommendation .block-label { color: var(--gold); }
.recommendation p:not(.block-label) {
  font-size: .82rem;
  line-height: 1.85;
  color: #e1d3df;
  white-space: pre-line;
}

.empty-state {
  position: relative;
  overflow: hidden;
  padding: clamp(2.4rem, 5.5vw, 4.4rem) 1.5rem;
  border: 1px solid var(--line);
  border-radius: 2px;
  text-align: center;
  background:
    radial-gradient(ellipse 65% 75% at 50% 0%, rgba(214, 166, 91, .09), transparent 66%),
    linear-gradient(180deg, rgba(21, 11, 30, .78), rgba(9, 5, 14, .74));
}
.empty-sigil {
  position: relative;
  display: grid;
  place-items: center;
  width: 70px;
  height: 70px;
  margin: 0 auto 1.05rem;
  border: 1px solid rgba(214, 166, 91, .36);
  border-radius: 50%;
  color: var(--gold-bright);
  font-family: var(--display);
  font-size: 2rem;
  line-height: 1;
  background: radial-gradient(circle at 50% 35%, rgba(214, 166, 91, .13), transparent 68%);
  box-shadow: 0 0 0 6px rgba(214, 166, 91, .035);
}
.empty-sigil::after {
  content: "";
  position: absolute;
  inset: -8px;
  border: 1px solid rgba(214, 166, 91, .12);
  border-radius: 50%;
}
.empty-state h3 {
  margin-top: .45rem;
  font-family: var(--display);
  font-weight: 400;
  font-size: clamp(2rem, 5vw, 3.6rem);
  line-height: 1.16;
  letter-spacing: .08em;
  color: var(--champagne);
}
.empty-en { margin-top: .45rem; font-size: .55rem; color: var(--gold); }
.empty-state p:not(.empty-en):not(.micro) {
  max-width: 48ch;
  margin: .65rem auto 0;
  color: var(--muted);
  font-size: .82rem;
  line-height: 1.85;
}

/* ---------- Echoes ---------- */
.echoes-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1rem;
}
.echo-card {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: clamp(1.05rem, 2vw, 1.55rem);
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 2px;
  background-image: linear-gradient(145deg, rgba(33, 17, 46, .84), rgba(12, 7, 18, .78));
  box-shadow: 0 22px 50px rgba(0, 0, 0, .17);
}
.echo-card::after {
  content: "";
  position: absolute;
  top: -110px;
  right: -110px;
  width: 290px;
  height: 290px;
  border-radius: 50%;
  pointer-events: none;
  background: repeating-radial-gradient(circle, transparent 0 23px, rgba(214, 166, 91, .075) 24px, transparent 25px 48px);
  opacity: .8;
}
.echo-head { position: relative; z-index: 1; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .45rem; }
.echo-index { font-size: .53rem; color: var(--muted-2); }
.echo-badges { display: flex; flex-wrap: wrap; gap: .3rem; }
.echo-title {
  position: relative;
  z-index: 1;
  margin-top: .65rem;
  font-family: var(--display);
  font-weight: 400;
  font-size: clamp(1.35rem, 2.1vw, 1.8rem);
  line-height: 1.3;
  letter-spacing: .04em;
  color: var(--champagne);
  text-wrap: balance;
}
.echo-url {
  position: relative;
  z-index: 1;
  margin-top: .55rem;
  padding: .4rem .55rem;
  border: 1px solid rgba(214, 166, 91, .14);
  background: rgba(5, 3, 9, .27);
  overflow-wrap: anywhere;
  font-size: .75rem;
  line-height: 1.7;
}
.echo-url code { color: var(--gold-bright); }
.echo-markers { position: relative; z-index: 1; margin-top: .5rem; font-size: .68rem; line-height: 1.7; }
.echo-markers .micro { display: inline; margin-right: .35rem; font-size: .5rem; color: var(--muted-2); }
.echo-markers code { overflow-wrap: anywhere; color: #dccaa6; font-size: .66rem; }
.echo-note {
  position: relative;
  z-index: 1;
  margin-top: .65rem;
  font-size: .84rem;
  line-height: 1.86;
  color: #d6c8d5;
  white-space: pre-line;
}
.recommendation--echo { position: relative; z-index: 1; margin-top: .9rem; }

/* ---------- Critic ---------- */
.review-grid {
  display: grid;
  grid-template-columns: minmax(0, .95fr) minmax(0, 1.05fr);
  gap: clamp(1rem, 2.6vw, 1.8rem);
  align-items: start;
}
.review-card {
  position: relative;
  overflow: hidden;
  padding: clamp(1.4rem, 2.8vw, 2.35rem);
  border: 1px solid var(--line);
  border-radius: 2px;
  background:
    radial-gradient(ellipse 70% 58% at 18% 0%, rgba(97, 25, 48, .3), transparent 64%),
    linear-gradient(160deg, rgba(28, 15, 40, .85), rgba(11, 7, 17, .8));
  box-shadow: 0 24px 55px rgba(0, 0, 0, .18);
}
.review-card::before {
  content: "“";
  position: absolute;
  top: -.1em;
  left: .12em;
  font-family: Georgia, "Times New Roman", serif;
  font-size: clamp(8rem, 15vw, 12rem);
  line-height: 1;
  color: rgba(214, 166, 91, .12);
  pointer-events: none;
}
.review-text {
  position: relative;
  font-family: var(--display);
  font-size: clamp(1.1rem, 1.65vw, 1.4rem);
  line-height: 1.95;
  letter-spacing: .015em;
  color: var(--paper);
  text-wrap: pretty;
  white-space: pre-line;
}
.review-sign {
  display: flex;
  align-items: center;
  gap: .75rem;
  margin-top: 1.15rem;
  font-family: var(--mono);
  font-size: .55rem;
  line-height: 1.7;
  letter-spacing: .18em;
  text-transform: uppercase;
  color: var(--gold);
}
.review-sign::before { content: ""; display: block; width: 38px; height: 1px; background: linear-gradient(90deg, var(--gold), transparent); }
.review-sign cite { font-style: normal; }

.defenses {
  padding: clamp(1.35rem, 2.8vw, 2.15rem);
  border: 1px solid var(--line);
  border-radius: 2px;
  background: linear-gradient(180deg, rgba(13, 7, 20, .73), rgba(9, 5, 14, .62));
}
.defenses h3 {
  margin-top: .3rem;
  font-family: var(--display);
  font-weight: 400;
  font-size: clamp(1.8rem, 3vw, 2.6rem);
  line-height: 1.3;
  letter-spacing: .06em;
  color: var(--champagne);
}
.defenses-lead {
  margin-top: .4rem;
  margin-bottom: .95rem;
  font-size: .82rem;
  line-height: 1.8;
  color: var(--muted);
}
.defense-list li {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: .8rem;
  padding: .78rem 0;
  border-top: 1px solid rgba(214, 166, 91, .13);
}
.defense-no {
  padding-top: .14rem;
  font-family: var(--mono);
  font-size: .55rem;
  line-height: 1.6;
  letter-spacing: .06em;
  color: var(--gold);
}
.defense-body h4 {
  font-family: var(--sans);
  font-size: .82rem;
  font-weight: 600;
  line-height: 1.55;
  letter-spacing: .035em;
  color: var(--paper);
}
.defense-body p { margin-top: .18rem; font-size: .78rem; line-height: 1.8; color: var(--muted); }

.stage-notes {
  margin-top: 1.15rem;
  padding: 1rem 1.15rem;
  border: 1px dashed rgba(214, 166, 91, .25);
  background: rgba(214, 166, 91, .026);
}
.stage-notes ul { display: flex; flex-direction: column; gap: .4rem; margin-top: .5rem; }
.stage-notes li { position: relative; padding-left: .95rem; font-size: .75rem; line-height: 1.8; color: var(--muted); }
.stage-notes li::before { content: "—"; position: absolute; left: 0; color: var(--gold); }

/* ---------- Footer ---------- */
.footer {
  position: relative;
  z-index: 2;
  margin-top: clamp(2rem, 5vw, 4.5rem);
  padding: clamp(2.6rem, 5.5vw, 4.5rem) 0 1.8rem;
  border-top: 1px solid var(--line);
  background: linear-gradient(180deg, transparent, rgba(45, 6, 16, .38));
}
.footer::before {
  content: "";
  position: absolute;
  top: -1px;
  right: 0;
  left: 0;
  height: 5px;
  background: repeating-linear-gradient(90deg, rgba(214, 166, 91, .46) 0 1px, transparent 1px 12px);
  opacity: .32;
}
.footer::after {
  content: "MIRAGE";
  position: absolute;
  bottom: 0;
  left: 50%;
  z-index: 0;
  transform: translateX(-50%);
  font-family: var(--display);
  font-size: clamp(6rem, 18vw, 16rem);
  line-height: .74;
  letter-spacing: .11em;
  color: rgba(214, 166, 91, .027);
  pointer-events: none;
  user-select: none;
}
.footer > .wrap { position: relative; z-index: 1; }
.footer-inner { text-align: center; }
.footer-mark { color: var(--gold); font-size: .68rem; letter-spacing: .5em; text-indent: .5em; }
.footer-quote {
  margin-top: .5rem;
  font-family: var(--display);
  font-size: clamp(1.55rem, 3vw, 2.45rem);
  font-style: italic;
  font-weight: 400;
  line-height: 1.35;
  letter-spacing: .035em;
  color: var(--gold-bright);
}
.footer-cn {
  margin-top: .3rem;
  font-family: var(--display);
  font-size: .82rem;
  font-style: italic;
  line-height: 1.7;
  letter-spacing: .14em;
  text-indent: .14em;
  color: var(--muted);
}
.authorized-notice {
  max-width: 840px;
  margin: 1.9rem auto 1.45rem;
  padding: .95rem 1.1rem 1rem;
  border: 1px solid rgba(214, 166, 91, .24);
  border-left: 2px solid var(--gold);
  border-radius: 2px;
  background: rgba(4, 2, 8, .34);
  text-align: left;
}
.auth-heading {
  margin-bottom: .35rem;
  font-family: var(--mono);
  font-size: .56rem;
  line-height: 1.7;
  letter-spacing: .15em;
  text-transform: uppercase;
  color: var(--gold);
}
.authorized-notice p:not(.auth-heading) { font-size: .74rem; line-height: 1.85; color: var(--muted); }
.authorized-notice code { overflow-wrap: anywhere; color: var(--gold-bright); font-size: .68rem; }
.footer-meta {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: .35rem 1.4rem;
  margin-top: 1.15rem;
  font-family: var(--mono);
  font-size: .55rem;
  line-height: 1.8;
  letter-spacing: .07em;
  text-transform: uppercase;
  color: var(--muted-2);
}
.footer-meta strong { color: var(--muted); font-weight: 500; }
.footer-target {
  margin-top: .55rem;
  font-family: var(--mono);
  font-size: .55rem;
  line-height: 1.8;
  letter-spacing: .07em;
  text-transform: uppercase;
  color: var(--muted-2);
  overflow-wrap: anywhere;
}
.footer-target span { margin-right: .4rem; color: var(--gold-deep); }
.footer-target code { color: var(--muted); font-size: .58rem; text-transform: none; }
.footer-copy { margin-top: 1rem; font-size: .61rem; line-height: 1.8; letter-spacing: .06em; color: rgba(149, 131, 158, .8); }

/* ---------- Motion ---------- */
.reveal.is-in { animation: rise-in .82s cubic-bezier(.2, .7, .2, 1); }
@keyframes rise-in {
  from { opacity: 0; transform: translateY(17px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes foil-shift {
  from { background-position: 0% 50%; }
  to { background-position: 100% 50%; }
}
@keyframes seal-breathe {
  0%, 100% { filter: drop-shadow(0 0 22px rgba(214, 166, 91, .18)); }
  50% { filter: drop-shadow(0 0 34px rgba(214, 166, 91, .32)); }
}
@keyframes twinkle {
  0%, 100% { opacity: .6; transform: scale(.9); }
  50% { opacity: 1; transform: scale(1.16); }
}
@keyframes beam-sway-left {
  from { transform: rotate(-3.5deg) translateX(-1.5%); }
  to { transform: rotate(5deg) translateX(2%); }
}
@keyframes beam-sway-right {
  from { transform: rotate(4.5deg) translateX(2%); }
  to { transform: rotate(-4deg) translateX(-1.5%); }
}
@keyframes curtain-open-left {
  from { transform: translateX(0); }
  to { transform: translateX(-103%); }
}
@keyframes curtain-open-right {
  from { transform: translateX(0); }
  to { transform: translateX(103%); }
}
@keyframes curtain-replay-left {
  from { transform: translateX(0); }
  to { transform: translateX(-103%); }
}
@keyframes curtain-replay-right {
  from { transform: translateX(0); }
  to { transform: translateX(103%); }
}

/* ---------- Responsive ---------- */
@media (max-width: 1100px) {
  .cast-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .persona-card:last-child { grid-column: 1 / -1; }
  .persona-card:last-child .persona-blurb { max-width: 58ch; margin-inline: auto; }
}
@media (max-width: 920px) {
  .route-layout { grid-template-columns: 1fr; gap: 1rem; }
  .review-grid { grid-template-columns: 1fr; }
  .finding-body { grid-template-columns: 1fr; }
  .recommendation { border-left-width: 1px; }
  .echoes-grid { grid-template-columns: 1fr; }
}
@media (max-width: 760px) {
  .hero-drape { display: none; }
  .hero { padding-top: 4.3rem; }
  .hero-meta { gap: .45rem 1rem; }
  .hero-meta li { min-width: 88px; }
  .playbill { padding-top: 1.9rem; }
  .act::before { right: var(--gutter); font-size: 9rem; }
  .matrix-legend { gap: .4rem .85rem; }
}
@media (max-width: 680px) {
  .counts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .counts li:nth-child(3) { border-left: 0; }
  .counts li:nth-child(n + 3) { border-top: 1px solid var(--line); }
  .hero-controls { margin-top: .95rem; }
  .scroll-cue { font-size: .52rem; letter-spacing: .12em; }
  .scroll-line { width: 24px; }
  .evidence > div { grid-template-columns: 1fr; gap: .25rem; }
  .evidence dt span { display: inline; margin-right: .35rem; }
  .evidence dt small { display: inline; margin-top: 0; }
  .cast-grid { grid-template-columns: 1fr; }
  .persona-card:last-child { grid-column: auto; }
}
@media (max-width: 520px) {
  .wordmark { letter-spacing: .05em; padding-left: .05em; }
  .verdict { grid-template-columns: 96px minmax(0, 1fr); gap: .9rem; }
  .seal { transform: rotate(-4deg); }
  .verdict-headline { font-size: 1.42rem; }
  .sev-pill { font-size: .58rem; padding-inline: .4rem; }
  .eyebrow { letter-spacing: .14em; gap: .25rem .5rem; }
  .hero-meta { gap: .45rem .75rem; }
  .hero-meta li { min-width: 84px; }
  .auth-chip { font-size: .58rem; }
  .outcomes-grid { gap: .4rem; }
  .outcome { padding: .5rem .5rem; }
  .outcome-badge { font-size: .53rem; }
  .outcome-extra { font-size: .53rem; }
  .api-item { gap: .25rem .4rem; }
  .finding-card { padding: .95rem .85rem 1rem; }
  .finding-id { width: 100%; margin-left: 0; }
  .filter-row { gap: .3rem; }
  .filter-chip { font-size: .63rem; padding: .23rem .55rem; }
  .replay { padding: .46rem .75rem; font-size: .63rem; }
  .review-card { padding: 1.25rem 1rem; }
  .review-card::before { font-size: 7rem; }
  .footer-quote { font-size: 1.45rem; }
}

/* ---------- Accessibility ---------- */
@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto; }
  *, *::before, *::after {
    animation-duration: .001ms !important;
    animation-delay: 0s !important;
    animation-iteration-count: 1 !important;
    transition-duration: .001ms !important;
    scroll-behavior: auto !important;
  }
  .curtains, .replay { display: none !important; }
  .reveal.is-in { animation: none !important; }
}

/* ---------- Print ---------- */
@media print {
  @page { margin: 14mm; }
  html, body { background: #fff !important; }
  body {
    color: #1b111e !important;
    font-size: 11pt;
    --paper: #1b111e;
    --champagne: #1b111e;
    --gold: #805a1e;
    --gold-bright: #805a1e;
    --gold-deep: #805a1e;
    --muted: #51465a;
    --muted-2: #665b6c;
    --line: rgba(85, 55, 25, .25);
    --line-strong: rgba(85, 55, 25, .45);
  }
  .stage-backdrop, .curtains, .grain, .hero-drape, .hero-stars, .light-crack,
  .hero-controls, .findings-toolbar, .filter-empty, .skip-link, .nojs-note { display: none !important; }
  .wrap { width: 100%; }
  .hero { min-height: 0; padding: 0 0 7mm; overflow: visible; }
  .hero::before, .hero::after { display: none; }
  .playbill, .persona-card, .route-card, .finding-card, .echo-card, .review-card,
  .defenses, .empty-state, .matrix-legend, .stage-notes, .authorized-notice {
    border-color: var(--line-strong) !important;
    background: #fff !important;
    box-shadow: none !important;
  }
  .playbill { padding: 9mm; }
  .playbill::before, .frame-corner, .review-card::before, .echo-card::after,
  .route-card::before, .finding-card::before, .persona-card::before,
  .persona-card::after, .footer::after, .footer::before, .stage-notes::before { display: none !important; }
  .wordmark {
    background: none !important;
    -webkit-text-fill-color: #7e1e2e !important;
    color: #7e1e2e !important;
    filter: none !important;
    letter-spacing: .07em;
  }
  .act { padding: 7mm 0; }
  .act::before { display: none; }
  .act-head { break-after: avoid; }
  .act-title-row h2, .finding-title, .echo-title, .persona-name, .route-name,
  .defenses h3, .review-text, .empty-state h3 { color: #1b111e !important; }
  .act-dek, .persona-blurb, .finding-story, .echo-note, .echo-url,
  .defenses-lead, .defense-body p, .recommendation p:not(.block-label),
  .stage-notes li, .authorized-notice p:not(.auth-heading), .footer-copy,
  .tagline-whisper, .subtitle, .eyebrow, .hero-meta .meta-value,
  .target-url, .route-path code, .guard-line code, .evidence dd code,
  .api-url, .evidence dd, .detail, .persona-stats dd, .count-label b { color: #2b1e30 !important; }
  .finding-subtitle { color: #7e1e2e !important; }
  .empty-state p:not(.empty-en):not(.micro) { color: #3b2e40 !important; }
  .target-cartouche { background: transparent !important; }
  .counts, .verdict, .route-apis, .finding-body, .defense-list li { border-color: var(--line) !important; }
  .seal { animation: none !important; transform: none !important; filter: none !important; }
  .seal-disc { fill: #f5ead9 !important; }
  .seal-ring { stroke: #7e1e2e !important; }
  .seal-cn, .seal-en, .seal-arc { fill: #7e1e2e !important; }
  .seal-crack, .seal-lock { stroke: #7e1e2e !important; }
  .severity-chip, .tag, .status-chip, .outcome-badge, .sev-pill, .auth-chip,
  .persona-chip, .bool, .filter-chip { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  .cast-grid { grid-template-columns: repeat(5, minmax(0, 1fr)); }
  .persona-card:last-child { grid-column: auto; }
  .route-layout, .review-grid, .finding-body, .echoes-grid { grid-template-columns: 1fr; }
  .finding-card, .route-card, .echo-card, .review-card, .defenses, .persona-card { break-inside: avoid; }
  .reveal.is-in { animation: none !important; }
  .finding-list { display: block !important; }
  .outcome, .outcome--breach, .outcome--held, .outcome--warn, .outcome--gap {
    background: #fff !important;
    border-color: var(--line) !important;
  }
  .persona-medallion { color: #7e1e2e !important; background: #fff !important; border-color: #b79354 !important; box-shadow: none !important; }
  .persona-role, .persona-en { color: #7e1e2e !important; }
  .evidence dt span { color: #665b6c !important; }
  .severity-chip, .sev-pill, .tag, .status-chip, .outcome-badge, .bool, .auth-chip, .persona-chip {
    color: #3b2434 !important;
    background: #fff !important;
    border-color: #9b7d4b !important;
  }
  .severity-chip small, .persona-chip small, .status-chip small { color: inherit !important; }
  .verdict-label { color: #7e1e2e !important; }
  .echo-card { background: #fff !important; }
  .echo-url { background: #fff !important; border-color: var(--line) !important; }
  .echo-markers code { color: #3b2e40 !important; }
  .echo-card .recommendation, .recommendation { background: #fff !important; }
  .finding-card[hidden] { display: block !important; }
  .footer { margin-top: 7mm; background: #fff !important; }
  .footer-quote { color: #7e1e2e !important; }
  .footer-cn, .footer-meta, .footer-target, .footer-target code { color: #3b2e40 !important; }
  .footer-meta strong { color: #1b111e !important; }
  .authorized-notice { border-left-color: #7e1e2e !important; }
  .auth-heading { color: #7e1e2e !important; }
  .severity-strip { margin-top: 4mm; }
}
`;

const SCRIPT = `
(function () {
  'use strict';

  var root = document.documentElement;
  root.classList.remove('no-js');
  root.classList.add('js');

  var motion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  var curtains = document.getElementById('stage-curtains');
  var replay = document.getElementById('replay-curtain');
  if (replay) {
    replay.hidden = false;
    replay.addEventListener('click', function () {
      if (!curtains || (motion && motion.matches)) { return; }
      curtains.classList.remove('is-replaying');
      void curtains.offsetWidth;
      curtains.classList.add('is-replaying');
    });
  }

  var toolbar = document.getElementById('finding-filters');
  var cards = document.querySelectorAll('[data-finding]');
  if (toolbar && cards.length) {
    var chips = Array.prototype.slice.call(toolbar.querySelectorAll('[data-filter-kind]'));
    var status = document.getElementById('filter-status');
    var empty = document.getElementById('filter-empty');
    var list = document.getElementById('finding-list');

    var applyFilter = function (kind, value) {
      var shown = 0;
      Array.prototype.forEach.call(cards, function (card) {
        var matches = kind === 'all' ||
          (kind === 'severity' && card.getAttribute('data-severity') === value) ||
          (kind === 'persona' && card.getAttribute('data-persona') === value);
        card.hidden = !matches;
        if (matches) { shown += 1; }
      });

      chips.forEach(function (chip) {
        var pressed = chip.getAttribute('data-filter-kind') === kind &&
          chip.getAttribute('data-filter-value') === value;
        chip.setAttribute('aria-pressed', pressed ? 'true' : 'false');
      });

      if (status) {
        status.textContent = shown === 0
          ? '没有符合条件的裂痕。'
          : '正在展示 ' + shown + ' / ' + cards.length + ' 道裂痕。';
      }
      if (empty) { empty.hidden = shown !== 0; }
      if (list) { list.hidden = shown === 0; }
    };

    toolbar.hidden = false;
    if (status) {
      status.textContent = '正在展示 ' + cards.length + ' / ' + cards.length + ' 道裂痕。';
    }
    chips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        applyFilter(chip.getAttribute('data-filter-kind'), chip.getAttribute('data-filter-value'));
      });
    });
  }

  var revealNodes = document.querySelectorAll('.reveal');
  if (revealNodes.length) {
    if (motion && motion.matches) {
      Array.prototype.forEach.call(revealNodes, function (node) { node.classList.add('is-in'); });
    } else if ('IntersectionObserver' in window) {
      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in');
            observer.unobserve(entry.target);
          }
        });
      }, { rootMargin: '0px 0px -5% 0px', threshold: 0.04 });
      Array.prototype.forEach.call(revealNodes, function (node) { observer.observe(node); });
    } else {
      Array.prototype.forEach.call(revealNodes, function (node) { node.classList.add('is-in'); });
    }
  }
}());
`;

/* -------------------------------------------------------------------------- */
/* helpers                                                                    */
/* -------------------------------------------------------------------------- */

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asObject(value) {
  return isObject(value) ? value : {};
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function escapeHtml(value) {
  if (value === null || value === undefined) { return ''; }
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function text(value) {
  if (value === null || value === undefined) { return ''; }
  if (typeof value === 'string') { return value; }
  if (typeof value === 'number' || typeof value === 'boolean') { return String(value); }
  if (Array.isArray(value)) {
    return value.map(function (item) { return text(item); }).filter(Boolean).join(' · ');
  }
  if (typeof value === 'object') {
    try { return JSON.stringify(value); } catch (error) { return String(value); }
  }
  return String(value);
}

function presents(value) {
  return value !== null && value !== undefined && !(typeof value === 'string' && value === '');
}

function has(object, key) {
  return isObject(object) && Object.prototype.hasOwnProperty.call(object, key) && presents(object[key]);
}

function numberOrNull(value) {
  if (value === null || value === undefined || value === '') { return null; }
  var number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function countOr(value, fallback) {
  var number = numberOrNull(value);
  if (number === null) { return fallback; }
  return Math.max(0, Math.trunc(number));
}

function countText(value, fallback) {
  var number = numberOrNull(value);
  if (number === null) { return fallback; }
  return String(Math.max(0, Math.trunc(number)));
}

function pad2(number) {
  return String(number).padStart(2, '0');
}

function formatDuration(milliseconds) {
  var number = numberOrNull(milliseconds);
  if (number === null || number < 0) { return '—'; }
  var totalSeconds = Math.round(number / 1000);
  if (totalSeconds < 60) { return totalSeconds + ' 秒'; }
  var minutes = Math.floor(totalSeconds / 60);
  var seconds = totalSeconds % 60;
  if (minutes < 60) { return minutes + ' 分 ' + String(seconds).padStart(2, '0') + ' 秒'; }
  var hours = Math.floor(minutes / 60);
  return hours + ' 小时 ' + String(minutes % 60).padStart(2, '0') + ' 分';
}

function formatTimestamp(value) {
  if (!presents(value)) { return '—'; }
  var date = new Date(value);
  if (Number.isNaN(date.getTime())) { return text(value); }
  var iso = date.toISOString();
  return iso.slice(0, 10) + ' ' + iso.slice(11, 16) + ' UTC';
}

function versionText(value) {
  if (!presents(value)) { return '版本未记'; }
  var string = text(value);
  return /^v/i.test(string) ? string : 'v' + string;
}

function yesNo(value) {
  if (value === true) { return '是'; }
  if (value === false) { return '否'; }
  if (!presents(value)) { return '—'; }
  return text(value);
}

function severityInfo(value) {
  var key = text(value).toLowerCase();
  return SEVERITIES[key] ? { key: key, zh: SEVERITIES[key].zh, en: SEVERITIES[key].en } : { key: 'info', zh: SEVERITIES.info.zh, en: SEVERITIES.info.en };
}

function personaMeta(key) {
  var match = PERSONAS.filter(function (persona) { return persona.key === key; })[0];
  if (match) { return match; }
  return {
    key: 'other',
    className: 'other',
    glyph: '？',
    zh: presents(key) ? text(key) : '未署名',
    en: 'UNKNOWN',
    trope: '未记名 · UNKNOWN',
    fallbackBlurb: ''
  };
}

function statusTone(status, sensitive) {
  var code = numberOrNull(status);
  if (code === null) { return 'neutral'; }
  if (code >= 200 && code < 300) { return sensitive === true ? 'danger' : 'warn'; }
  if (code === 401 || code === 403) { return 'safe'; }
  if (code >= 500) { return 'warn'; }
  return 'neutral';
}

function statusChip(status, sensitive) {
  var label = presents(status) ? text(status) : '—';
  var tone = statusTone(status, sensitive);
  return '<span class="status-chip status-chip--' + tone + '"><small>HTTP</small>' + escapeHtml(label) + '</span>';
}

function apiLabel(source) {
  var url = presents(source.url) ? text(source.url) : '—';
  var method = text(source.method);
  if (method && url !== '—' && !url.toUpperCase().startsWith(method.toUpperCase() + ' ')) {
    return method + ' ' + url;
  }
  return url;
}

function apiStatusValue(source) {
  if (source.skipped === true && numberOrNull(source.status) === 0) { return '—'; }
  return source.status;
}

function tagsFor(api) {
  var out = [];
  if (api.skipped === true) { out.push('<span class="tag">跳过探测</span>'); }
  if (api.sensitive === true) { out.push('<span class="tag tag--sensitive">敏感</span>'); }
  if (api.expectedProtected === true) { out.push('<span class="tag tag--expected">应受保护</span>'); }
  if (api.expectedProtected === false) { out.push('<span class="tag">预期公开</span>'); }
  return out.join('');
}

function apiItem(api) {
  var source = asObject(api);
  var markers = text(source.markers);
  return '<li class="api-item">' +
    '<code class="api-url">' + escapeHtml(apiLabel(source)) + '</code>' +
    statusChip(apiStatusValue(source), source.sensitive === true) +
    tagsFor(source) +
    (markers ? '<span class="marker-text">MARKERS · ' + escapeHtml(markers) + '</span>' : '') +
    '</li>';
}

function apiList(apis) {
  var list = asArray(apis).filter(isObject);
  if (!list.length) { return '<p class="api-empty">未记录后台接口。</p>'; }
  return '<ul class="api-list">' + list.map(apiItem).join('') + '</ul>';
}

function outcomeView(outcome, isProtectedRoute, isPublicRoute) {
  if (!isObject(outcome)) {
    return { kind: 'untested', label: '未试', detail: '此面具未留下记录' };
  }
  var hasBlocked = typeof outcome.blocked === 'boolean';
  var hasRendered = typeof outcome.rendered === 'boolean';
  var blocked = outcome.blocked === true;
  var rendered = outcome.rendered === true;
  var kind = 'untested';
  var label = '未试';

  if (isProtectedRoute) {
    if (rendered) { kind = 'breach'; label = '破幕'; }
    else if (blocked) { kind = 'held'; label = '守住'; }
    else if (hasBlocked || hasRendered) { kind = 'gap'; label = '未现'; }
  } else if (isPublicRoute) {
    if (blocked && !rendered) { kind = 'warn'; label = '误拦'; }
    else if (rendered) { kind = 'public'; label = '公开'; }
    else if (hasBlocked || hasRendered) { kind = 'gap'; label = '未现'; }
  } else if (hasBlocked || hasRendered) {
    kind = 'gap';
    label = '未标注';
  }

  var blockedText = hasBlocked ? (blocked ? '是' : '否') : '—';
  var renderedText = hasRendered ? (rendered ? '是' : '否') : '—';
  var detail = (hasBlocked || hasRendered)
    ? '拦截 ' + blockedText + ' · 渲染 ' + renderedText
    : '没有拦截或渲染记录';

  if (!(hasBlocked || hasRendered)) {
    var reasonKey = text(outcome.reason);
    var reason = SKIP_REASONS[reasonKey] || reasonKey;
    if (reason) { detail = '跳过 · ' + reason; }
    else if (outcome.skipped === true) { detail = '此面具跳过此路'; }
    else if (outcome.tested === false) { detail = '此面具未测试'; }
  }

  return { kind: kind, label: label, detail: detail };
}

function emptyState(sigil, kicker, title, body) {
  return '<div class="empty-state">' +
    '<div class="empty-sigil" aria-hidden="true">' + escapeHtml(sigil) + '</div>' +
    '<p class="micro">' + escapeHtml(kicker) + '</p>' +
    '<h3>' + escapeHtml(title) + '</h3>' +
    '<p>' + escapeHtml(body) + '</p>' +
    '</div>';
}

/* -------------------------------------------------------------------------- */
/* exported renderer                                                          */
/* -------------------------------------------------------------------------- */

export function renderReport(report) {
  var data = isObject(report) ? report : {};
  var meta = asObject(data.meta);
  var summary = asObject(data.summary);
  var routes = asArray(data.routes).filter(isObject);
  var findings = asArray(data.findings).filter(isObject);
  var echoes = asArray(data.echoes).filter(isObject);
  var actsMap = asObject(data.acts);
  var notes = asArray(data.notes).map(text).filter(Boolean);

  var toolText = text(meta.tool) || 'MIRAGE';
  var target = presents(meta.target) ? text(meta.target) : '目标未记录';
  var authorization = meta.authorized === true;
  var authLabel = authorization ? '已授权演出' : '未声明授权';
  var authEn = authorization ? 'AUTHORIZED' : 'UNVERIFIED';
  var startedAt = formatTimestamp(meta.startedAt);
  var duration = formatDuration(meta.durationMs);
  var mode = presents(meta.mode) ? text(meta.mode) : '—';
  var browser = presents(meta.browser) ? text(meta.browser) : '—';
  var version = versionText(meta.version);
  var reportTimestamp = formatTimestamp(meta.generatedAt || meta.startedAt);
  var tagline = text(meta.tagline) || '路由守卫只是一层帷幕。';

  var findingCount = countOr(summary.findings, findings.length);
  var echoCount = countOr(summary.echoes, echoes.length);
  var routeCount = countOr(summary.routeCount, routes.length);
  var protectedFromRoutes = routes.filter(function (route) { return route.protected === true; }).length;
  var protectedCount = countOr(summary.protectedCount, protectedFromRoutes);

  var severityCounts = {};
  SEVERITY_ORDER.forEach(function (key) {
    var fromSummary = numberOrNull(summary[key]);
    severityCounts[key] = fromSummary === null
      ? findings.filter(function (finding) { return severityInfo(finding.severity).key === key; }).length
      : Math.max(0, Math.trunc(fromSummary));
  });

  var verdictKey = text(summary.verdict).toLowerCase() === 'sealed'
    ? 'sealed'
    : text(summary.verdict).toLowerCase() === 'cracks'
      ? 'cracks'
      : (findingCount > 0 || echoCount > 0 ? 'cracks' : 'sealed');
  var verdictIsCracks = verdictKey === 'cracks';
  var sealChar = verdictIsCracks ? '裂' : '封';
  var sealWord = verdictIsCracks ? 'CRACKS' : 'SEALED';
  var verdictZh = verdictIsCracks ? '帷幕有裂' : '帷幕未裂';
  var headline = text(summary.headline) || (verdictIsCracks
    ? '帷幕之下，仍有 ' + (findingCount + echoCount) + ' 处回响。'
    : '今夜帷幕，纹丝未动。');
  var whisper = verdictIsCracks
    ? '四副面具都已登台，有人把幕布撕开了缝。'
    : '四副面具都已登台，幕布纹丝未动。';

  var review = text(summary.review) || '今晚没有留下剧评。灯灭了，问题还在。';
  var authorizationLine = authorization
    ? '本场演出在书面授权范围内进行 · 只触碰约定的目标环境'
    : '未声明授权 · 请仅在已获合法授权的环境中使用本报告';

  var personaLabel = function (key) {
    var act = asObject(actsMap[key]);
    return text(act.label) || personaMeta(key).zh;
  };
  var echoHasPersona = echoes.some(function (echo) { return isObject(echo) && presents(echo.persona); });

  /* ---------------------------------- hero --------------------------------- */
  var heroMeta = [
    ['开演 · STARTED', startedAt],
    ['时长 · DURATION', duration],
    ['模式 · MODE', mode],
    ['浏览器 · BROWSER', browser]
  ].map(function (item) {
    return '<li><span class="micro">' + escapeHtml(item[0]) + '</span>' +
      '<span class="meta-value">' + escapeHtml(item[1]) + '</span></li>';
  }).join('');

  var severityPills = SEVERITY_ORDER.filter(function (key) {
    return severityCounts[key] > 0 || key !== 'info';
  }).map(function (key) {
    return '<li class="sev-pill sev-pill--' + key + '">' + escapeHtml(SEVERITIES[key].zh) +
      ' <b>' + escapeHtml(String(severityCounts[key])) + '</b></li>';
  }).join('');

  var counts = [
    ['路线', 'ROUTES', routeCount],
    ['受保护', 'PROTECTED', protectedCount],
    ['裂痕', 'FINDINGS', findingCount],
    ['回响', 'ECHOES', echoCount]
  ].map(function (item) {
    return '<li><span class="count-num">' + escapeHtml(pad2(item[2])) + '</span>' +
      '<span class="count-label"><b>' + escapeHtml(item[0]) + '</b>' + escapeHtml(item[1]) + '</span></li>';
  }).join('');

  var heroStars =
    '<svg class="hero-stars" viewBox="0 0 1440 1120" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">' +
    '<g>' +
    '<circle class="star" cx="74" cy="142" r="1.5"/>' +
    '<circle class="star" cx="210" cy="76" r=".9"/>' +
    '<circle class="star" cx="366" cy="192" r="1.1"/>' +
    '<circle class="star" cx="498" cy="62" r=".8"/>' +
    '<circle class="star" cx="620" cy="148" r=".8"/>' +
    '<circle class="star" cx="806" cy="94" r="1.2"/>' +
    '<circle class="star" cx="940" cy="172" r=".9"/>' +
    '<circle class="star" cx="1168" cy="80" r="1.4"/>' +
    '<circle class="star" cx="1322" cy="184" r=".8"/>' +
    '<circle class="star" cx="1384" cy="332" r="1"/>' +
    '<circle class="star" cx="1326" cy="524" r=".7"/>' +
    '<circle class="star" cx="92" cy="362" r="1.1"/>' +
    '<circle class="star" cx="56" cy="568" r=".7"/>' +
    '<circle class="star" cx="164" cy="710" r="1"/>' +
    '<circle class="star" cx="246" cy="472" r=".7"/>' +
    '<circle class="star" cx="390" cy="836" r="1.3"/>' +
    '<circle class="star" cx="584" cy="1044" r=".8"/>' +
    '<circle class="star" cx="1130" cy="876" r="1"/>' +
    '<circle class="star" cx="1290" cy="1030" r=".7"/>' +
    '<circle class="star" cx="1350" cy="760" r=".9"/>' +
    '<circle class="star" cx="1218" cy="694" r=".7"/>' +
    '<circle class="star" cx="440" cy="316" r=".7"/>' +
    '<circle class="star" cx="1002" cy="316" r=".7"/>' +
    '<circle class="star" cx="712" cy="280" r=".6"/>' +
    '<path class="spark" d="M318 116 l6 14 14 6 -14 6 -6 14 -6 -14 -14 -6 14 -6 z"/>' +
    '<path class="spark" d="M1052 118 l5 12 12 5 -12 5 -5 12 -5 -12 -12 -5 12 -5 z"/>' +
    '<path class="spark" d="M192 828 l4 10 10 4 -10 4 -4 10 -4 -10 -10 -4 10 -4 z"/>' +
    '<path class="spark" d="M1264 396 l4 10 10 4 -10 4 -4 10 -4 -10 -10 -4 10 -4 z"/>' +
    '</g>' +
    '</svg>';

  var heroMask =
    '<svg class="hero-mask" viewBox="0 0 320 210" role="img" aria-label="一柄烛金色的假面舞会面具" focusable="false">' +
    '<defs>' +
    '<linearGradient id="mi-mask-fill" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#3b1830"/>' +
    '<stop offset=".52" stop-color="#1d0d27"/>' +
    '<stop offset="1" stop-color="#0b0610"/>' +
    '</linearGradient>' +
    '<linearGradient id="mi-mask-gold" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#8b5b24"/>' +
    '<stop offset=".28" stop-color="#f8e5ba"/>' +
    '<stop offset=".55" stop-color="#c89449"/>' +
    '<stop offset=".78" stop-color="#f4dca9"/>' +
    '<stop offset="1" stop-color="#80501e"/>' +
    '</linearGradient>' +
    '<radialGradient id="mi-mask-halo" cx="50%" cy="50%" r="50%">' +
    '<stop offset="0" stop-color="#d8a14f" stop-opacity=".22"/>' +
    '<stop offset=".55" stop-color="#b07632" stop-opacity=".07"/>' +
    '<stop offset="1" stop-color="#b07632" stop-opacity="0"/>' +
    '</radialGradient>' +
    '</defs>' +
    '<ellipse cx="160" cy="108" rx="145" ry="88" fill="url(#mi-mask-halo)"/>' +
    '<path d="M62 57 C55 37 44 28 30 27 C39 37 42 50 47 64" fill="none" stroke="url(#mi-mask-gold)" stroke-width="1.5" stroke-linecap="round" opacity=".7"/>' +
    '<path d="M258 57 C265 37 276 28 290 27 C281 37 278 50 273 64" fill="none" stroke="url(#mi-mask-gold)" stroke-width="1.5" stroke-linecap="round" opacity=".7"/>' +
    '<path d="M160 43 C143 43 129 57 111 60 C86 64 65 47 43 54 C25 60 19 82 30 99 C43 119 78 121 104 108 C121 100 132 96 143 101 C151 104 156 111 160 119 C164 111 169 104 177 101 C188 96 199 100 216 108 C242 121 277 119 290 99 C301 82 295 60 277 54 C255 47 234 64 209 60 C191 57 177 43 160 43 Z" fill="url(#mi-mask-fill)" stroke="url(#mi-mask-gold)" stroke-width="2.1" stroke-linejoin="round"/>' +
    '<path d="M86 84 C99 73 122 74 136 88 C122 100 98 99 86 90 Z" fill="#05030a"/>' +
    '<path d="M234 84 C221 73 198 74 184 88 C198 100 222 99 234 90 Z" fill="#05030a"/>' +
    '<path d="M90 73 C105 65 123 67 136 78" fill="none" stroke="url(#mi-mask-gold)" stroke-width="1" stroke-linecap="round" opacity=".72"/>' +
    '<path d="M230 73 C215 65 197 67 184 78" fill="none" stroke="url(#mi-mask-gold)" stroke-width="1" stroke-linecap="round" opacity=".72"/>' +
    '<path d="M43 78 C51 69 63 69 70 78 C62 75 55 78 53 85" fill="none" stroke="url(#mi-mask-gold)" stroke-width="1.3" stroke-linecap="round" opacity=".8"/>' +
    '<path d="M277 78 C269 69 257 69 250 78 C258 75 265 78 267 85" fill="none" stroke="url(#mi-mask-gold)" stroke-width="1.3" stroke-linecap="round" opacity=".8"/>' +
    '<path d="M146 104 C152 98 168 98 174 104" fill="none" stroke="url(#mi-mask-gold)" stroke-width="1.15" stroke-linecap="round"/>' +
    '<path d="M160 59 L160 72" fill="none" stroke="url(#mi-mask-gold)" stroke-width="1.1" stroke-linecap="round"/>' +
    '<path d="M160 69 L167 81 L160 93 L153 81 Z" fill="url(#mi-mask-gold)" opacity=".92"/>' +
    '<circle cx="160" cy="81" r="2.1" fill="#160a1e"/>' +
    '<path d="M118 108 C109 116 96 121 82 123" fill="none" stroke="url(#mi-mask-gold)" stroke-width="1.1" stroke-linecap="round" opacity=".65"/>' +
    '<path d="M202 108 C211 116 224 121 238 123" fill="none" stroke="url(#mi-mask-gold)" stroke-width="1.1" stroke-linecap="round" opacity=".65"/>' +
    '<circle cx="79" cy="124" r="2.4" fill="#e2b45e"/>' +
    '<circle cx="241" cy="124" r="2.4" fill="#e2b45e"/>' +
    '<path d="M40 42 l1.7 4.6 4.6 1.7 -4.6 1.7 -1.7 4.6 -1.7 -4.6 -4.6 -1.7 4.6 -1.7 z" fill="#f0cf8e" opacity=".78"/>' +
    '<path d="M280 38 l1.5 4 4 1.5 -4 1.5 -1.5 4 -1.5 -4 -4 -1.5 4 -1.5 z" fill="#f0cf8e" opacity=".7"/>' +
    '</svg>';

  var sealSvg =
    '<svg viewBox="0 0 200 200" aria-hidden="true" focusable="false">' +
    '<defs><path id="mi-seal-arc" d="M100,100 m-73,0 a73,73 0 1,1 146,0 a73,73 0 1,1 -146,0"/></defs>' +
    '<circle class="seal-disc" cx="100" cy="100" r="91"/>' +
    '<circle class="seal-ring seal-ring--outer" cx="100" cy="100" r="83"/>' +
    '<circle class="seal-ring seal-ring--inner" cx="100" cy="100" r="55"/>' +
    '<text class="seal-arc"><textPath href="#mi-seal-arc" startOffset="25%" text-anchor="middle">MIRAGE · ROUTE GUARD AUDIT</textPath></text>' +
    '<text class="seal-cn" x="100" y="110" text-anchor="middle">' + sealChar + '</text>' +
    '<text class="seal-en" x="100" y="138" text-anchor="middle">' + sealWord + '</text>' +
    (verdictIsCracks
      ? '<path class="seal-crack" d="M100 28 L88 63 L105 77 L94 109 L112 132 L98 169"/>' +
        '<path class="seal-crack" d="M88 63 L74 54 M105 77 L119 70 M112 132 L126 140" opacity=".65"/>'
      : '<path class="seal-lock" d="M84 104 h32 v26 h-32 z"/><path class="seal-lock" d="M91 104 v-9 a9 9 0 0 1 18 0 v9"/><circle cx="100" cy="116" r="2.2" fill="#f2d79f"/>') +
    '</svg>';

  var crackRight =
    '<svg class="light-crack light-crack--right" viewBox="0 0 430 560" aria-hidden="true" focusable="false">' +
    '<defs><linearGradient id="mi-crack-a" x1="1" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#f3d79f" stop-opacity=".68"/>' +
    '<stop offset=".48" stop-color="#c58b3e" stop-opacity=".24"/>' +
    '<stop offset="1" stop-color="#c58b3e" stop-opacity="0"/></linearGradient></defs>' +
    '<g fill="none" stroke="url(#mi-crack-a)" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round">' +
    '<path d="M430 24 L352 112 L378 138 L299 232 L325 274 L238 374"/>' +
    '<path d="M352 112 L305 80 M299 232 L248 206 M325 274 L361 324 M299 232 L280 269 L295 296"/>' +
    '<path d="M238 374 L196 398 L201 430" opacity=".5"/>' +
    '</g></svg>';
  var crackLeft =
    '<svg class="light-crack light-crack--left" viewBox="0 0 380 500" aria-hidden="true" focusable="false">' +
    '<defs><linearGradient id="mi-crack-b" x1="0" y1="0" x2="1" y2="1">' +
    '<stop offset="0" stop-color="#f3d79f" stop-opacity=".6"/>' +
    '<stop offset=".5" stop-color="#c58b3e" stop-opacity=".2"/>' +
    '<stop offset="1" stop-color="#c58b3e" stop-opacity="0"/></linearGradient></defs>' +
    '<g fill="none" stroke="url(#mi-crack-b)" stroke-width="1" stroke-linecap="round">' +
    '<path d="M0 38 L74 110 L51 136 L132 224 L109 266 L188 354"/>' +
    '<path d="M74 110 L118 78 M132 224 L182 199 M109 266 L70 314 M132 224 L152 260 L137 286"/>' +
    '</g></svg>';

  var hero =
    '<section class="hero" id="top" aria-labelledby="report-title">' +
    '<div class="hero-drape hero-drape--left" aria-hidden="true"></div>' +
    '<div class="hero-drape hero-drape--right" aria-hidden="true"></div>' +
    heroStars + crackRight + crackLeft +
    '<div class="wrap hero-inner">' +
    '<header class="playbill">' +
    '<span class="frame-corner frame-corner--tl" aria-hidden="true"></span>' +
    '<span class="frame-corner frame-corner--tr" aria-hidden="true"></span>' +
    '<span class="frame-corner frame-corner--bl" aria-hidden="true"></span>' +
    '<span class="frame-corner frame-corner--br" aria-hidden="true"></span>' +
    '<p class="eyebrow"><span class="eyebrow-star" aria-hidden="true">✦</span><span>' + escapeHtml(toolText) +
    ' THEATRE PRESENTS</span><span class="eyebrow-sep" aria-hidden="true">·</span><span>授权安全审计专场</span>' +
    '<span class="eyebrow-star" aria-hidden="true">✦</span></p>' +
    '<div class="hero-mask-wrap">' + heroMask + '</div>' +
    '<h1 class="wordmark" id="report-title">' + escapeHtml(toolText) + '</h1>' +
    '<p class="cn-title"><span aria-hidden="true">—</span>蜃楼<span aria-hidden="true">—</span></p>' +
    '<p class="subtitle">A MASQUERADE OF ROUTE GUARDS</p>' +
    '<div class="flourish" aria-hidden="true"><span></span><i>◆</i><span></span></div>' +
    '<p class="tagline">' + escapeHtml(tagline) + '</p>' +
    '<p class="tagline-whisper">' + escapeHtml(whisper) + '</p>' +
    '<div class="target-cartouche">' +
    '<span class="micro">今夜的目标 · TARGET</span>' +
    '<code class="target-url">' + escapeHtml(target) + '</code>' +
    '</div>' +
    '<ul class="hero-meta" aria-label="审计元数据">' + heroMeta +
    '<li><span class="micro">授权 · AUTHORIZED</span><span class="meta-value"><span class="auth-chip auth-chip--' +
    (authorization ? 'yes' : 'no') + '">' + escapeHtml(authLabel) + '</span></span></li>' +
    '</ul>' +
    '<div class="verdict verdict--' + verdictKey + '">' +
    '<div class="seal seal--' + verdictKey + '">' + sealSvg + '</div>' +
    '<div class="verdict-copy">' +
    '<p class="micro">今夜判词 · THE VERDICT</p>' +
    '<p class="verdict-label">' + escapeHtml(sealWord) + ' / ' + escapeHtml(verdictZh) + '</p>' +
    '<h2 class="verdict-headline">' + escapeHtml(headline) + '</h2>' +
    '<ul class="severity-strip" aria-label="严重度统计">' + severityPills + '</ul>' +
    '</div>' +
    '</div>' +
    '<ul class="counts" aria-label="本次演出的统计">' + counts + '</ul>' +
    '<p class="authorized-line"><strong>' + escapeHtml(authLabel) + ' · ' + escapeHtml(authEn) + '</strong> — ' +
    escapeHtml(authorizationLine) + '</p>' +
    '</header>' +
    '<div class="hero-controls">' +
    '<a class="scroll-cue" href="#cast"><span class="scroll-line" aria-hidden="true"></span><span>向下看戏 · SCROLL</span></a>' +
    '<button class="replay" id="replay-curtain" type="button" hidden aria-controls="stage-curtains">' +
    '<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false">' +
    '<path d="M20 11a8 8 0 1 0-2.34 5.66M20 4v7h-7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg><span>重演帷幕</span></button>' +
    '</div>' +
    '</div>' +
    '</section>';

  /* ---------------------------------- cast --------------------------------- */
  var castCards = PERSONAS.map(function (persona, index) {
    var act = asObject(actsMap[persona.key]);
    var label = text(act.label) || persona.zh;
    var blurb = text(act.blurb) || persona.fallbackBlurb;
    var actFindings = numberOrNull(act.findings);
    var fallbackByPersona = numberOrNull(asObject(summary.byPersona)[persona.key]);
    var findingTotal = actFindings !== null
      ? Math.max(0, Math.trunc(actFindings))
      : fallbackByPersona !== null
        ? Math.max(0, Math.trunc(fallbackByPersona))
        : findings.filter(function (finding) { return text(finding.persona) === persona.key; }).length;
    var actWithEchoes = numberOrNull(act.echoes);
    var echoTotalForPersona = actWithEchoes !== null
      ? Math.max(0, Math.trunc(actWithEchoes))
      : echoHasPersona
        ? echoes.filter(function (echo) { return isObject(echo) && echo.persona === persona.key; }).length
        : persona.key === 'phantom' ? echoCount : 0;
    return '<article class="persona-card persona-card--' + persona.className + ' reveal">' +
      '<div class="persona-top"><span class="persona-index">' + pad2(index + 1) + '</span>' +
      '<span class="persona-role">' + escapeHtml(persona.trope) + '</span></div>' +
      '<div class="persona-medallion" aria-hidden="true">' + escapeHtml(persona.glyph) + '</div>' +
      '<h3 class="persona-name">' + escapeHtml(label) + '</h3>' +
      '<span class="persona-en">' + escapeHtml(persona.en) + '</span>' +
      '<p class="persona-blurb">' + escapeHtml(blurb) + '</p>' +
      '<dl class="persona-stats">' +
      '<div><dt>试炼</dt><dd>' + escapeHtml(countText(act.tests, '—')) + '</dd></div>' +
      '<div><dt>裂痕</dt><dd>' + escapeHtml(String(findingTotal)) + '</dd></div>' +
      '<div><dt>回响</dt><dd>' + escapeHtml(String(echoTotalForPersona)) + '</dd></div>' +
      '</dl>' +
      '</article>';
  }).join('');

  var castSection =
    '<section class="act act--cast" id="cast" data-act="I" aria-labelledby="cast-title">' +
    '<div class="wrap">' +
    '<header class="act-head reveal">' +
    '<p class="act-no">第一幕 · ACT I</p>' +
    '<div class="act-title-row"><h2 id="cast-title">登场者</h2><p class="act-en">THE MASQUERADE CAST</p></div>' +
    '<p class="act-dek">五副面具，五种靠近舞台的方式。四副试探前端守卫的缝隙，最后一副在后台听回声。</p>' +
    '</header>' +
    '<div class="cast-grid">' + castCards + '</div>' +
    '</div>' +
    '</section>';

  /* -------------------------------- performance ---------------------------- */
  function outcomeMarkup(persona, outcome, protectedRoute, publicRoute) {
    var view = outcomeView(outcome, protectedRoute, publicRoute);
    var extras = [];
    if (isObject(outcome)) {
      if (has(outcome, 'finalPath')) {
        extras.push('<span class="outcome-extra"><b>落点</b><code>' + escapeHtml(text(outcome.finalPath)) + '</code></span>');
      }
      if (has(outcome, 'state')) {
        extras.push('<span class="outcome-extra"><b>状态</b><code>' + escapeHtml(text(outcome.state)) + '</code></span>');
      }
      if (has(outcome, 'fault')) {
        extras.push('<span class="outcome-extra"><b>故障</b><code>' + escapeHtml(text(outcome.fault)) + '</code></span>');
      }
    }
    return '<div class="outcome outcome--' + view.kind + '">' +
      '<div class="outcome-top">' +
      '<span class="outcome-persona"><span class="mini-glyph mini-glyph--' + persona.className + '" aria-hidden="true">' +
      escapeHtml(persona.glyph) + '</span><span>' + escapeHtml(personaLabel(persona.key)) + '</span></span>' +
      '<span class="outcome-badge">' + escapeHtml(view.label) + '</span>' +
      '</div>' +
      '<span class="outcome-detail">' + escapeHtml(view.detail) + '</span>' +
      extras.join('') +
      '</div>';
  }

  function routeCard(route, index) {
    var protectedRoute = route.protected === true;
    var publicRoute = route.public === true;
    var routeOutcomes = asObject(route.outcomes);
    var breached = protectedRoute && ROUTE_PERSONAS.some(function (key) {
      return isObject(routeOutcomes[key]) && routeOutcomes[key].rendered === true;
    });
    var routeName = text(route.name) || text(route.path) || '未命名路线';
    var path = text(route.path) || '—';
    var tags = [];
    if (protectedRoute) { tags.push('<span class="tag tag--protected">受保护</span>'); }
    if (publicRoute) { tags.push('<span class="tag tag--public">公开</span>'); }
    if (!protectedRoute && !publicRoute) { tags.push('<span class="tag">未标注</span>'); }
    var guard = has(route, 'declaredGuard')
      ? '<p class="guard-line"><span class="micro">声明守卫 · GUARD</span><code>' + escapeHtml(text(route.declaredGuard)) + '</code></p>'
      : '';
    var outcomeHtml = ROUTE_PERSONAS.map(function (key) {
      return outcomeMarkup(personaMeta(key), routeOutcomes[key], protectedRoute, publicRoute);
    }).join('');

    return '<article class="route-card' + (breached ? ' route-card--breached' : '') + ' reveal" aria-labelledby="route-title-' + index + '">' +
      '<div class="route-layout">' +
      '<div class="route-main">' +
      '<p class="route-index micro">ROUTE ' + pad2(index + 1) + '</p>' +
      '<h3 class="route-name" id="route-title-' + index + '">' + escapeHtml(routeName) + '</h3>' +
      '<p class="route-path"><span class="route-path-label">CANONICAL PATH</span><code>' + escapeHtml(path) + '</code></p>' +
      '<div class="route-badges">' + tags.join('') + '</div>' +
      guard +
      '</div>' +
      '<div class="route-outcomes">' +
      '<p class="outcomes-title micro">走位结果 · OUTCOMES</p>' +
      '<div class="outcomes-grid" role="group" aria-label="四副面具的走位">' + outcomeHtml + '</div>' +
      '</div>' +
      '</div>' +
      '<div class="route-apis">' +
      '<p class="micro">后台接口 · API EVIDENCE</p>' +
      apiList(route.apis) +
      '</div>' +
      '</article>';
  }

  var routeList = routes.length
    ? routes.map(routeCard).join('')
    : emptyState('空', 'AN EMPTY STAGE', '今晚没有路线', '没有路线被记录。也许演出尚未开始，或导出的路线矩阵是空的。');

  var matrixSection =
    '<section class="act act--performance" id="performance" data-act="II" aria-labelledby="performance-title">' +
    '<div class="wrap">' +
    '<header class="act-head reveal">' +
    '<p class="act-no">第二幕 · ACT II</p>' +
    '<div class="act-title-row"><h2 id="performance-title">演出</h2><p class="act-en">THE PERFORMANCE</p></div>' +
    '<p class="act-dek">同一张路线图，四种走法。每一次拦截或破幕，都留下可复核的落点。</p>' +
    '</header>' +
    '<div class="matrix-legend" role="group" aria-label="结果语义图例">' +
    '<span class="legend-title">判读 · LEGEND</span>' +
    '<span class="legend-item"><span class="legend-dot legend-dot--held" aria-hidden="true"></span>守住 <em>守卫拦截，内容未渲染</em></span>' +
    '<span class="legend-item"><span class="legend-dot legend-dot--breach" aria-hidden="true"></span>破幕 <em>受保护内容仍被渲染</em></span>' +
    '<span class="legend-item"><span class="legend-dot legend-dot--public" aria-hidden="true"></span>公开 <em>本就是公开路由</em></span>' +
    '<span class="legend-item"><span class="legend-dot legend-dot--gap" aria-hidden="true"></span>未现 <em>既未拦截，也未渲染</em></span>' +
    '<span class="legend-item"><span class="legend-dot legend-dot--untested" aria-hidden="true"></span>未试 <em>此面具没有留下记录</em></span>' +
    '</div>' +
    '<div class="route-list">' + routeList + '</div>' +
    '</div>' +
    '</section>';

  /* --------------------------------- findings ------------------------------ */
  var sevFilters = SEVERITY_ORDER.filter(function (key) {
    return findings.some(function (finding) { return severityInfo(finding.severity).key === key; });
  }).map(function (key) {
    var count = findings.filter(function (finding) { return severityInfo(finding.severity).key === key; }).length;
    return '<button type="button" class="filter-chip" data-filter-kind="severity" data-filter-value="' + key +
      '" aria-pressed="false">' + escapeHtml(SEVERITIES[key].zh) + '<span class="chip-count">' + count + '</span></button>';
  }).join('');

  var personaFilters = PERSONAS.filter(function (persona) {
    return findings.some(function (finding) { return text(finding.persona) === persona.key; });
  }).map(function (persona) {
    var count = findings.filter(function (finding) { return text(finding.persona) === persona.key; }).length;
    return '<button type="button" class="filter-chip" data-filter-kind="persona" data-filter-value="' + persona.key +
      '" aria-pressed="false">' + escapeHtml(personaLabel(persona.key)) + '<span class="chip-count">' + count + '</span></button>';
  }).join('');

  function evidenceHtml(evidence) {
    var source = asObject(evidence);
    var rows = [];
    var add = function (zh, en, value) {
      rows.push('<div><dt><span>' + escapeHtml(zh) + '</span><small>' + escapeHtml(en) + '</small></dt><dd>' + value + '</dd></div>');
    };
    if (has(source, 'testedUrl')) {
      add('测试地址', 'TESTED URL', '<code>' + escapeHtml(text(source.testedUrl)) + '</code>');
    }
    if (has(source, 'variant')) {
      add('变体', 'VARIANT', '<code>' + escapeHtml(text(source.variant)) + '</code>');
    }
    if (has(source, 'state')) {
      add('状态', 'STATE', '<span class="evidence-plain">' + escapeHtml(text(source.state)) + '</span>');
    }
    if (has(source, 'fault')) {
      add('破绽', 'FAULT', '<span class="evidence-plain">' + escapeHtml(text(source.fault)) + '</span>');
    }
    if (has(source, 'finalPath')) {
      add('落点', 'FINAL PATH', '<code>' + escapeHtml(text(source.finalPath)) + '</code>');
    }
    if (Object.prototype.hasOwnProperty.call(source, 'rendered') && presents(source.rendered)) {
      var renderedValue = source.rendered === true
        ? '<span class="bool bool--yes">是</span>'
        : source.rendered === false
          ? '<span class="bool bool--no">否</span>'
          : escapeHtml(yesNo(source.rendered));
      add('渲染', 'RENDERED', renderedValue);
    }
    if (has(source, 'guardDeclared')) {
      add('声明守卫', 'DECLARED GUARD', '<code>' + escapeHtml(text(source.guardDeclared)) + '</code>');
    }
    if (has(source, 'api')) {
      var evidenceApis = Array.isArray(source.api) ? source.api : isObject(source.api) ? [source.api] : [];
      add('接口', 'API', apiList(evidenceApis));
    }
    if (has(source, 'notes')) {
      add('备注', 'NOTES', '<span class="evidence-plain">' + escapeHtml(text(source.notes)) + '</span>');
    }
    if (!rows.length) { return '<p class="evidence-empty">本幕未附结构化证据。</p>'; }
    return '<dl class="evidence">' + rows.join('') + '</dl>';
  }

  var findingCards = findings.map(function (finding, index) {
    var persona = personaMeta(text(finding.persona));
    var severity = severityInfo(finding.severity);
    var findingRoute = text(finding.route) || '—';
    var title = text(finding.title) || '未命名的裂痕';
    var subtitle = text(finding.subtitle);
    var story = text(finding.story) || '这一幕没有留下更多叙述。';
    var recommendation = text(finding.recommendation) || '尚无修复建议。';
    var findingId = text(finding.id);
    var titleId = 'finding-title-' + index;

    return '<article class="finding-card finding-card--' + severity.key + ' reveal" data-finding data-severity="' +
      severity.key + '" data-persona="' + escapeHtml(persona.key) + '" aria-labelledby="' + titleId + '">' +
      '<div class="finding-meta">' +
      '<span class="finding-index">裂痕 ' + pad2(index + 1) + ' / ' + pad2(findings.length) + '</span>' +
      '<span class="severity-chip severity-chip--' + severity.key + '">' + escapeHtml(severity.zh) +
      '<small>' + escapeHtml(severity.en) + '</small></span>' +
      '<span class="persona-chip"><span class="persona-chip-glyph" aria-hidden="true">' + escapeHtml(persona.glyph) + '</span>' +
      escapeHtml(personaLabel(text(finding.persona))) + '<small>' + escapeHtml(persona.en) + '</small></span>' +
      (findingId ? '<span class="finding-id">' + escapeHtml(findingId) + '</span>' : '') +
      '</div>' +
      '<p class="finding-route"><span class="micro">路线 · ROUTE</span><code>' + escapeHtml(findingRoute) + '</code></p>' +
      '<h3 class="finding-title" id="' + titleId + '">' + escapeHtml(title) + '</h3>' +
      (subtitle ? '<p class="finding-subtitle">' + escapeHtml(subtitle) + '</p>' : '') +
      '<p class="finding-story">' + escapeHtml(story) + '</p>' +
      '<div class="finding-body">' +
      '<div class="evidence-block">' +
      '<p class="block-label micro">证据摘录 · EVIDENCE</p>' +
      evidenceHtml(finding.evidence) +
      '</div>' +
      '<aside class="recommendation">' +
      '<p class="block-label micro">修复建议 · REMEDY</p>' +
      '<p>' + escapeHtml(recommendation) + '</p>' +
      '</aside>' +
      '</div>' +
      '</article>';
  }).join('');

  var findingsContent;
  if (!findings.length) {
    findingsContent = emptyState(
      '守',
      'THE CURTAIN HOLDS',
      '今晚无人破门',
      '四副面具都停在了门外，没有一条受保护的路被看见。灯还亮着，锁也还安静。'
    );
  } else {
    findingsContent =
      '<div class="findings-toolbar" id="finding-filters" hidden>' +
      '<div class="filter-row">' +
      '<button type="button" class="filter-chip" data-filter-kind="all" data-filter-value="all" aria-pressed="true">全部<span class="chip-count">' + findingCount + '</span></button>' +
      '<span class="filter-label">严重度</span>' + sevFilters +
      '<span class="filter-label">面具</span>' + personaFilters +
      '</div>' +
      '<p class="filter-status" id="filter-status" aria-live="polite"></p>' +
      '</div>' +
      '<noscript><p class="nojs-note">JavaScript 未启用：筛选按钮已收起，全部裂痕按原顺序展示。</p></noscript>' +
      '<div class="finding-list" id="finding-list">' + findingCards + '</div>' +
      '<div class="filter-empty" id="filter-empty" hidden><h3>这一幕暂时空缺</h3><p>换一副面具，或者回到全部。</p></div>';
  }

  var findingsSection =
    '<section class="act act--findings" id="findings" data-act="III" aria-labelledby="findings-title">' +
    '<div class="wrap">' +
    '<header class="act-head reveal">' +
    '<p class="act-no">第三幕 · ACT III</p>' +
    '<div class="act-title-row"><h2 id="findings-title">裂痕</h2><p class="act-en">THE CRACKS</p></div>' +
    '<p class="act-dek">不是每扇门都会响。以下每一道裂痕都附上当晚的走位、落点与接口回声。</p>' +
    '</header>' +
    findingsContent +
    '</div>' +
    '</section>';

  /* --------------------------------- echoes -------------------------------- */
  var echoCards = echoes.map(function (echo, index) {
    var title = text(echo.title) || '无名的回声';
    var url = apiLabel(echo);
    var note = text(echo.note) || '这条回声没有留下更多记录。';
    var recommendation = text(echo.recommendation) || '尚无修复建议。';
    var markers = text(echo.markers) || '无标记';
    var badges = statusChip(apiStatusValue(echo), echo.sensitive === true);
    if (has(echo, 'severity')) {
      var echoSeverity = severityInfo(echo.severity);
      badges += '<span class="severity-chip severity-chip--' + echoSeverity.key + '">' +
        escapeHtml(echoSeverity.zh) + '<small>' + escapeHtml(echoSeverity.en) + '</small></span>';
    }
    if (echo.sensitive === true) { badges += '<span class="tag tag--sensitive">敏感</span>'; }
    if (echo.expectedProtected === true) { badges += '<span class="tag tag--expected">应受保护</span>'; }
    if (echo.expectedProtected === false) { badges += '<span class="tag">预期公开</span>'; }
    return '<article class="echo-card reveal">' +
      '<header class="echo-head">' +
      '<p class="echo-index micro">ECHO ' + pad2(index + 1) + '</p>' +
      '<div class="echo-badges">' + badges + '</div>' +
      '</header>' +
      '<h3 class="echo-title">' + escapeHtml(title) + '</h3>' +
      '<p class="echo-url"><code>' + escapeHtml(url) + '</code></p>' +
      '<p class="echo-markers"><span class="micro">标记 · MARKERS</span><code>' + escapeHtml(markers) + '</code></p>' +
      '<p class="echo-note">' + escapeHtml(note) + '</p>' +
      '<aside class="recommendation recommendation--echo">' +
      '<p class="block-label micro">修复建议 · REMEDY</p>' +
      '<p>' + escapeHtml(recommendation) + '</p>' +
      '</aside>' +
      '</article>';
  }).join('');

  var echoesContent = echoes.length
    ? '<div class="echoes-grid">' + echoCards + '</div>'
    : emptyState('寂', 'THE BACKSTAGE RESTS', '后台没有回声', '这一夜，服务端保持沉默；没有发现越过路由边界的敏感接口。');

  var echoesSection =
    '<section class="act act--echoes" id="echoes" data-act="IV" aria-labelledby="echoes-title">' +
    '<div class="wrap">' +
    '<header class="act-head reveal">' +
    '<p class="act-no">第四幕 · ACT IV</p>' +
    '<div class="act-title-row"><h2 id="echoes-title">回响</h2><p class="act-en">THE ECHOES</p></div>' +
    '<p class="act-dek">它们不在路线图上，却在后台亮着。能被直接点名的服务端接口，是另一种更安静的门。</p>' +
    '</header>' +
    echoesContent +
    '</div>' +
    '</section>';

  /* --------------------------------- critic -------------------------------- */
  var defenseItems = DEFENSES.map(function (defense, index) {
    return '<li>' +
      '<span class="defense-no">' + pad2(index + 1) + '</span>' +
      '<div class="defense-body"><h4>' + escapeHtml(defense.title) + '</h4><p>' + escapeHtml(defense.body) + '</p></div>' +
      '</li>';
  }).join('');

  var notesHtml = notes.length
    ? '<aside class="stage-notes" aria-label="场记">' +
      '<p class="micro">场记 · STAGE NOTES</p>' +
      '<ul>' + notes.map(function (note) { return '<li>' + escapeHtml(note) + '</li>'; }).join('') + '</ul>' +
      '</aside>'
    : '';

  var criticSection =
    '<section class="act act--critic" id="critic" data-act="V" aria-labelledby="critic-title">' +
    '<div class="wrap">' +
    '<header class="act-head reveal">' +
    '<p class="act-no">终幕 · ACT V</p>' +
    '<div class="act-title-row"><h2 id="critic-title">剧评</h2><p class="act-en">THE CRITIC\'S REVIEW</p></div>' +
    '<p class="act-dek">掌声当然好听，但安全报告要靠冷静的剧评。</p>' +
    '</header>' +
    '<div class="review-grid">' +
    '<blockquote class="review-card reveal">' +
    '<p class="review-text">' + escapeHtml(review) + '</p>' +
    '<footer class="review-sign"><cite>本场剧评 · THE CRITIC</cite></footer>' +
    '</blockquote>' +
    '<div class="defenses reveal">' +
    '<p class="micro">后台守则 · BACKSTAGE COMMANDMENTS</p>' +
    '<h3>后台才是真正的锁</h3>' +
    '<p class="defenses-lead">掌声会停，灯会暗。真正让人睡得着的是下面这六件事。</p>' +
    '<ol class="defense-list">' + defenseItems + '</ol>' +
    '</div>' +
    '</div>' +
    notesHtml +
    '</div>' +
    '</section>';

  /* --------------------------------- footer -------------------------------- */
  var noticeText = authorization
    ? 'MIRAGE 仅用于已获明确授权的安全评估。本报告记录的是对 ' + target + ' 的一场受控彩排；请在授权范围内使用、传播与保存。报告中的证据可能包含敏感数据。'
    : 'MIRAGE 仅用于已获明确授权的安全评估。本报告没有声明授权状态；请确认你拥有对 ' + target + ' 进行测试的书面许可，并在授权范围内使用、传播与保存报告。';

  var footer =
    '<footer class="footer">' +
    '<div class="wrap footer-inner">' +
    '<p class="footer-mark" aria-hidden="true">✦ ✦ ✦</p>' +
    '<p class="footer-quote">帷幕从不落下。</p>' +
    '<p class="footer-cn">The curtain never closes.</p>' +
    '<div class="authorized-notice" role="note" aria-label="授权测试告知">' +
    '<p class="auth-heading">授权测试告知 · AUTHORIZED-TESTING NOTICE</p>' +
    '<p>' + escapeHtml(noticeText) + '</p>' +
    '</div>' +
    '<div class="footer-meta">' +
    '<span>Generated by <strong>' + escapeHtml(toolText) + ' ' + escapeHtml(version) + '</strong></span>' +
    '<span>Report time <strong>' + escapeHtml(reportTimestamp) + '</strong></span>' +
    '<span>Status <strong>' + escapeHtml(authLabel) + ' · ' + escapeHtml(authEn) + '</strong></span>' +
    '</div>' +
    '<p class="footer-target"><span>TARGET</span><code>' + escapeHtml(target) + '</code></p>' +
    '<p class="footer-copy">证据止于授权边界；谢幕之后，请把锁留给真正需要它的人。</p>' +
    '</div>' +
    '</footer>';

  /* --------------------------------- shell --------------------------------- */
  return '<!DOCTYPE html>\n' +
    '<html lang="zh-CN" class="no-js">\n' +
    '<head>\n' +
    '<meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n' +
    '<meta name="color-scheme" content="dark">\n' +
    '<meta name="robots" content="noindex, nofollow">\n' +
    '<meta name="generator" content="MIRAGE">\n' +
    '<meta name="description" content="MIRAGE 路由守卫安全审计报告——一场关于假面、守卫与后台锁的剧场演出。">\n' +
    '<title>' + escapeHtml(toolText) + ' · 蜃楼 — 路由守卫的假面舞会</title>\n' +
    '<style>' + CSS + '</style>\n' +
    '</head>\n' +
    '<body>\n' +
    '<a class="skip-link" href="#cast">跳过序幕 · 看登场者</a>\n' +
    '<div class="stage-backdrop" aria-hidden="true">' +
    '<div class="stage-beam stage-beam--left"></div>' +
    '<div class="stage-beam stage-beam--right"></div>' +
    '<div class="stage-vignette"></div>' +
    '</div>\n' +
    '<div class="curtains" id="stage-curtains" aria-hidden="true">' +
    '<div class="curtain curtain--left"></div>' +
    '<div class="curtain curtain--right"></div>' +
    '</div>\n' +
    '<main id="main">\n' +
    hero + castSection + matrixSection + findingsSection + echoesSection + criticSection +
    '</main>\n' +
    footer + '\n' +
    '<svg class="grain" aria-hidden="true" focusable="false" preserveAspectRatio="none">' +
    '<filter id="mi-grain"><feTurbulence type="fractalNoise" baseFrequency=".86" numOctaves="2" stitchTiles="stitch"/>' +
    '<feColorMatrix type="saturate" values="0"/></filter>' +
    '<rect width="100%" height="100%" filter="url(#mi-grain)"/>' +
    '</svg>\n' +
    '<script>' + SCRIPT + '</script>\n' +
    '</body>\n' +
    '</html>\n';
}
