const { escapeHtml, FAVICON_LINK } = require('./nav');
const { playerAvatarPublicPath } = require('../lib/player-avatar-cache');
const { featureGate } = require('../lib/site-access');
const { inlineScript } = require('../lib/csp');
const { SEASON: LOADING_SEASON } = require('../config/seasons');

const DEMO_NAME = 'Guezio';
const DEMO_REALM = 'voljin';

/** Production /player — compact card + dual rings (unchanged behaviour). */
const PLAYER_LOADING_BASE_CSS = `
  @import url('/assets/fonts/fonts.css?v=20261024b');
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
    max-width: 100%;
  }
  html.player-is-loading,
  html.player-is-loading body {
    overflow: hidden;
    height: 100%;
    overscroll-behavior: none;
    max-width: 100vw;
  }
  .player-loading-screen {
    min-height: 100vh;
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 1.5rem;
    background: #0a0a0a;
    position: relative;
    overflow: hidden;
    width: 100%;
    max-width: 100vw;
    transition: opacity 0.28s ease, transform 0.28s ease;
  }

  .player-loading-screen--out {
    opacity: 0;
    transform: scale(0.985);
    pointer-events: none;
  }
  .player-loading-brand {
    position: absolute;
    top: 1.5rem;
    left: 1.5rem;
    font-size: 1.875rem;
    font-weight: 700;
    letter-spacing: -0.05em;
    color: #fff;
    text-decoration: none;
    opacity: 0.92;
    z-index: 1;
  }
  .player-loading-brand:hover { opacity: 1; }
  .player-loading-card {
    position: relative;
    z-index: 1;
    width: 100%;
    max-width: 24rem;
    text-align: center;
    padding: 2rem 1.75rem 1.75rem;
    border: 1px solid #27272a;
    background: rgba(24, 24, 27, 0.94);
    box-shadow: 0 0 0 1px rgba(16, 185, 129, 0.04), 0 24px 48px -24px rgba(0, 0, 0, 0.75);
    animation: player-loading-card-in 0.45s ease-out both;
  }
  @keyframes player-loading-card-in {
    from { opacity: 0; transform: translateY(10px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .player-loading-visual {
    position: relative;
    width: 4rem;
    height: 4rem;
    margin: 0 auto 1.5rem;
  }
  .player-loading-ring {
    position: absolute;
    inset: 0;
    border: 2px solid transparent;
    border-top-color: #34d399;
    border-right-color: rgba(52, 211, 153, 0.35);
    border-radius: 50%;
    animation: player-loading-spin 1.1s cubic-bezier(0.45, 0.05, 0.55, 0.95) infinite;
  }
  .player-loading-ring--delayed {
    inset: 0.45rem;
    border-top-color: rgba(52, 211, 153, 0.55);
    border-right-color: transparent;
    animation-duration: 1.6s;
    animation-direction: reverse;
  }
  .player-loading-core {
    position: absolute;
    inset: 1.15rem;
    border-radius: 50%;
    background: rgba(16, 185, 129, 0.12);
    animation: player-loading-pulse 1.8s ease-in-out infinite;
  }
  @keyframes player-loading-spin { to { transform: rotate(360deg); } }
  @keyframes player-loading-pulse {
    0%, 100% { transform: scale(0.92); opacity: 0.55; }
    50% { transform: scale(1.08); opacity: 1; }
  }
  .player-loading-status {
    color: #a1a1aa;
    font-size: 0.8125rem;
    font-weight: 500;
    letter-spacing: 0.01em;
    margin: 0 0 1rem;
    min-height: 1.25rem;
    transition: opacity 0.25s ease;
  }
  .player-loading-status.is-changing { opacity: 0.35; }
  .player-loading-name {
    color: #fff;
    font-size: 1.75rem;
    font-weight: 700;
    letter-spacing: -0.03em;
    line-height: 1.15;
    margin: 0;
  }
  .player-loading-realm {
    color: #71717a;
    font-size: 0.875rem;
    font-weight: 500;
    margin: 0.4rem 0 0;
    text-transform: capitalize;
  }
  .player-loading-progress {
    margin-top: 0.25rem;
    padding-top: 1.15rem;
    border-top: 1px solid #27272a;
  }
  .player-loading-progress__track {
    height: 0.4rem;
    background: #18181b;
    border: 1px solid #27272a;
    overflow: hidden;
  }
  .player-loading-progress__fill {
    display: block;
    height: 100%;
    width: 0%;
    background: linear-gradient(90deg, #059669, #34d399);
    transition: width 0.4s ease;
  }
  .player-loading-progress__meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    margin-top: 0.55rem;
    font-size: 0.75rem;
    line-height: 1.35;
  }
  .player-loading-progress__label {
    color: #a1a1aa;
    min-width: 0;
  }
  .player-loading-progress__pct {
    color: #34d399;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    flex-shrink: 0;
  }
  .player-page-content { display: none; }
  .player-page-content.is-ready {
    display: block;
    /* backwards (not both): once the animation is finished, no more stacking context,
       otherwise the Twitch ticker (z 48) goes under the fixed rail (z 45). 2026-10-07 */
    animation: player-page-in 0.35s ease-out backwards;
  }
  /* Opacity only. A transform here would make the fixed rail and Twitch ticker
     stick to this box instead of the viewport. */
  @keyframes player-page-in {
    from { opacity: 0; }
    to { opacity: 1; }
  }
`;

const SHIMMER_KEYFRAMES = `
  @keyframes player-loading-shimmer {
    from { background-position: 100% 0; }
    to { background-position: -100% 0; }
  }
`;

const VARIANT_CSS = `
  @import url('/assets/fonts/fonts.css?v=20261024b');
  ${SHIMMER_KEYFRAMES}
  .player-loading-screen--shimmer {
    padding: 2rem 1.25rem;
    padding-top: max(4.75rem, calc(env(safe-area-inset-top, 0px) + 3.5rem));
    padding-left: max(1rem, env(safe-area-inset-left, 0px));
    padding-right: max(1rem, env(safe-area-inset-right, 0px));
    padding-bottom: max(1.25rem, env(safe-area-inset-bottom, 0px));
  }
  .player-loading-shimmer-card {
    position: relative;
    z-index: 1;
    width: 100%;
    max-width: 28rem;
    min-width: 0;
    border: 1px solid #27272a;
    background: rgba(9, 9, 11, 0.85);
    padding: 1.75rem 1.5rem;
    animation: player-loading-card-in 0.45s ease-out both;
  }
  .player-loading-shimmer-head {
    display: flex;
    align-items: flex-start;
    gap: 1rem;
    margin-bottom: 1.5rem;
    padding-bottom: 1.25rem;
    border-bottom: 1px solid #27272a;
  }
  .player-loading-avatar-wrap {
    width: 3.5rem;
    height: 3.5rem;
    flex-shrink: 0;
    position: relative;
    overflow: hidden;
    border: 1px solid #3f3f46;
    background: #18181b;
  }
  .player-loading-avatar-shimmer {
    position: absolute;
    inset: 0;
    background: linear-gradient(110deg, #18181b 8%, #27272a 18%, #18181b 33%);
    background-size: 200% 100%;
    animation: player-loading-shimmer 1.6s ease-in-out infinite;
  }
  .player-loading-avatar-img {
    position: relative;
    z-index: 1;
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .player-loading-shimmer-meta { flex: 1; min-width: 0; overflow: hidden; }
  .player-loading-shimmer-name {
    font-size: 1.5rem;
    font-weight: 700;
    letter-spacing: -0.03em;
    margin: 0;
    line-height: 1.15;
    color: #fff;
    overflow-wrap: anywhere;
    word-break: break-word;
  }
  .player-loading-shimmer-realm {
    margin: 0.25rem 0 0;
    font-size: 0.75rem;
    color: #71717a;
    text-transform: capitalize;
    overflow-wrap: anywhere;
    word-break: break-word;
  }
  .player-loading-script-log {
    min-height: 6.5rem;
    width: 100%;
    min-width: 0;
    overflow-x: hidden;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 0.75rem;
    line-height: 1.7;
    color: #a1a1aa;
  }
  .player-loading-script-line {
    margin: 0;
    opacity: 0;
    overflow-wrap: anywhere;
    word-break: break-word;
    animation: player-loading-script-in 0.35s ease forwards;
  }
  .player-loading-script-cmd--short { display: none; }
  .player-loading-script-line--d1 { animation-delay: 0.15s; }
  .player-loading-script-line--d2 { animation-delay: 0.85s; }
  .player-loading-script-line--d3 { animation-delay: 1.55s; }
  .player-loading-script-line--d4 { animation-delay: 2.25s; }
  @keyframes player-loading-script-in { to { opacity: 1; } }
  .player-loading-script-prompt { color: #34d399; }
  .player-loading-script-ok { color: #6ee7b7; }
  .player-loading-script-dim { color: #52525b; }
  .player-loading-script-cursor {
    display: inline-block;
    width: 0.5rem;
    height: 1em;
    background: #34d399;
    vertical-align: text-bottom;
    margin-left: 2px;
    animation: player-loading-script-blink 1s step-end infinite;
  }
  @keyframes player-loading-script-blink { 50% { opacity: 0; } }
  @media (max-width: 640px) {
    .player-loading-brand {
      top: max(1rem, env(safe-area-inset-top, 0px));
      left: max(1rem, env(safe-area-inset-left, 0px));
      font-size: 1.375rem;
    }
    .player-loading-screen--shimmer {
      justify-content: flex-start;
      padding-top: max(4.25rem, calc(env(safe-area-inset-top, 0px) + 3.25rem));
    }
    .player-loading-shimmer-card {
      padding: 1.25rem 1rem;
    }
    .player-loading-shimmer-head {
      gap: 0.75rem;
      margin-bottom: 1.25rem;
      padding-bottom: 1rem;
    }
    .player-loading-avatar-wrap {
      width: 3rem;
      height: 3rem;
    }
    .player-loading-shimmer-name {
      font-size: 1.2rem;
    }
    .player-loading-shimmer-realm {
      font-size: 0.6875rem;
      letter-spacing: 0.08em;
    }
    .player-loading-script-log {
      min-height: 5.75rem;
      font-size: 0.6875rem;
      line-height: 1.65;
    }
    .player-loading-script-cmd--full { display: none; }
    .player-loading-script-cmd--short { display: inline; }
  }
  @media (max-width: 380px) {
    .player-loading-shimmer-name { font-size: 1.0625rem; }
    .player-loading-script-log { font-size: 0.625rem; }
  }
`;

function renderShimmerAvatarHtml(avatarUrl) {
  const src = escapeHtml(avatarUrl);
  return `<div class="player-loading-avatar-wrap">
      <div class="player-loading-avatar-shimmer" aria-hidden="true"></div>
      <img src="${src}" alt="" class="player-loading-avatar-img" loading="eager" decoding="async" onerror="this.remove()">
    </div>`;
}

const DEMO_SHARED_CSS = `
  @import url('/assets/fonts/fonts.css?v=20261024b');
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    min-height: 100%;
    font-family: 'Inter', system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
    background: #050505;
    color: #fff;
  }
  .demo-screen {
    min-height: 100vh;
    position: relative;
    overflow: hidden;
  }
  .demo-brand {
    position: fixed;
    top: 1.25rem;
    left: 1.25rem;
    z-index: 30;
    font-size: 1.25rem;
    font-weight: 700;
    letter-spacing: -0.05em;
    color: #fff;
    text-decoration: none;
    opacity: 0.85;
  }
  .demo-brand:hover { opacity: 1; }
  .player-loading-demo-nav {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    z-index: 40;
    padding: 0.85rem 1rem 1.1rem;
    background: linear-gradient(to top, rgba(5, 5, 5, 0.98), rgba(5, 5, 5, 0.9));
    border-top: 1px solid #27272a;
    backdrop-filter: blur(10px);
  }
  .player-loading-demo-nav-inner {
    max-width: 52rem;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    gap: 0.65rem;
    align-items: center;
  }
  .player-loading-demo-label {
    font-size: 0.6875rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #71717a;
    text-align: center;
    line-height: 1.5;
  }
  .player-loading-demo-label strong { color: #34d399; font-weight: 600; }
  .player-loading-demo-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    justify-content: center;
  }
  .player-loading-demo-tab {
    font-size: 0.75rem;
    font-weight: 500;
    padding: 0.4rem 0.75rem;
    border: 1px solid #3f3f46;
    color: #a1a1aa;
    text-decoration: none;
    transition: border-color 0.15s, color 0.15s, background 0.15s;
  }
  .player-loading-demo-tab:hover { border-color: #52525b; color: #fff; }
  .player-loading-demo-tab.is-active {
    border-color: rgb(var(--guez-accent-rgb) / 0.55);
    color: var(--guez-accent);
    background: rgb(var(--guez-accent-rgb) / 0.08);
  }
`;

const DEMO_VARIANT_CSS = `
  /* V1 — Editorial split */
  .demo-v1 { display: grid; grid-template-columns: 1fr; min-height: 100vh; }
  @media (min-width: 768px) { .demo-v1 { grid-template-columns: 1.1fr 0.9fr; } }
  .demo-v1-left {
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    padding: 2rem 1.5rem 6.5rem;
    position: relative;
    z-index: 2;
  }
  @media (min-width: 768px) { .demo-v1-left { padding: 3rem 3.5rem 6.5rem; } }
  .demo-v1-realm {
    font-size: 0.6875rem;
    font-weight: 600;
    letter-spacing: 0.22em;
    text-transform: uppercase;
    color: #34d399;
    margin: 0 0 0.75rem;
  }
  .demo-v1-name {
    font-size: clamp(2.75rem, 11vw, 6.5rem);
    font-weight: 700;
    letter-spacing: -0.045em;
    line-height: 0.92;
    margin: 0;
  }
  .demo-v1-status {
    margin-top: 1.5rem;
    font-size: 0.8125rem;
    color: #71717a;
    max-width: 20rem;
    transition: opacity 0.3s;
  }
  .demo-v1-status.is-changing { opacity: 0.3; }
  .demo-v1-right {
    position: relative;
    min-height: 14rem;
    background: #0a0a0a;
    overflow: hidden;
  }
  @media (min-width: 768px) { .demo-v1-right { min-height: auto; } }
  .demo-v1-aurora {
    position: absolute;
    inset: -30%;
    background:
      radial-gradient(ellipse 55% 45% at 30% 40%, rgba(16, 185, 129, 0.55), transparent 65%),
      radial-gradient(ellipse 40% 50% at 70% 60%, rgba(6, 95, 70, 0.4), transparent 60%),
      radial-gradient(ellipse 30% 30% at 50% 80%, rgba(52, 211, 153, 0.25), transparent 55%);
    filter: blur(40px);
    animation: demo-v1-aurora 8s ease-in-out infinite alternate;
  }
  @keyframes demo-v1-aurora {
    from { transform: translate(0, 0) scale(1); }
    to { transform: translate(-4%, 6%) scale(1.08); }
  }
  .demo-v1-scan {
    position: absolute;
    inset: 0;
    background: repeating-linear-gradient(0deg, transparent, transparent 3px, rgba(255,255,255,0.018) 3px, rgba(255,255,255,0.018) 4px);
    pointer-events: none;
  }
  .demo-v1-index {
    position: absolute;
    top: 2rem;
    right: 1.5rem;
    font-size: 0.625rem;
    letter-spacing: 0.15em;
    color: #52525b;
    text-transform: uppercase;
    z-index: 2;
  }
  @media (min-width: 768px) { .demo-v1-index { right: 2.5rem; top: 2.5rem; } }

  /* V2 — Terminal */
  .demo-v2 {
    min-height: 100vh;
    padding: 5rem 1.25rem 6.5rem;
    display: flex;
    flex-direction: column;
  }
  @media (min-width: 768px) { .demo-v2 { padding: 4rem 3rem 6.5rem; } }
  .demo-v2-window {
    flex: 1;
    max-width: 42rem;
    margin: 0 auto;
    width: 100%;
    border: 1px solid #27272a;
    background: rgba(9, 9, 11, 0.92);
    display: flex;
    flex-direction: column;
    min-height: 18rem;
  }
  .demo-v2-titlebar {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.65rem 0.85rem;
    border-bottom: 1px solid #27272a;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.6875rem;
    color: #52525b;
  }
  .demo-v2-dot { width: 0.5rem; height: 0.5rem; border-radius: 50%; background: #3f3f46; }
  .demo-v2-body {
    flex: 1;
    padding: 1.25rem 1rem 1.5rem;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.75rem;
    line-height: 1.7;
    color: #a1a1aa;
  }
  @media (min-width: 768px) { .demo-v2-body { padding: 1.5rem 1.35rem; font-size: 0.8125rem; } }
  .demo-v2-line { margin: 0; opacity: 0; animation: demo-v2-line-in 0.35s ease forwards; }
  .demo-v2-line--d1 { animation-delay: 0.2s; }
  .demo-v2-line--d2 { animation-delay: 0.9s; }
  .demo-v2-line--d3 { animation-delay: 1.6s; }
  .demo-v2-line--d4 { animation-delay: 2.3s; }
  .demo-v2-line--d5 { animation-delay: 3s; }
  .demo-v2-prompt { color: #34d399; }
  .demo-v2-ok { color: #6ee7b7; }
  .demo-v2-dim { color: #52525b; }
  .demo-v2-cursor {
    display: inline-block;
    width: 0.5rem;
    height: 1em;
    background: #34d399;
    vertical-align: text-bottom;
    margin-left: 2px;
    animation: demo-v2-blink 1s step-end infinite;
  }
  @keyframes demo-v2-line-in { to { opacity: 1; } }
  @keyframes demo-v2-blink { 50% { opacity: 0; } }
  .demo-v2-hero {
    margin-top: 2rem;
    text-align: center;
  }
  .demo-v2-hero-name {
    font-size: clamp(2rem, 8vw, 3.5rem);
    font-weight: 700;
    letter-spacing: -0.04em;
    margin: 0;
    color: #fafafa;
  }
  .demo-v2-hero-realm {
    margin: 0.35rem 0 0;
    font-size: 0.75rem;
    color: #52525b;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  /* V3 — Zen circle */
  .demo-v3 {
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2rem 1.5rem 6.5rem;
  }
  .demo-v3-stage { position: relative; width: min(18rem, 72vw); aspect-ratio: 1; }
  .demo-v3-svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    transform: rotate(-90deg);
  }
  .demo-v3-ring {
    fill: none;
    stroke: rgba(52, 211, 153, 0.45);
    stroke-width: 1;
    stroke-dasharray: 283;
    stroke-dashoffset: 283;
    animation: demo-v3-draw 2.8s ease-in-out infinite alternate;
  }
  @keyframes demo-v3-draw {
    from { stroke-dashoffset: 283; opacity: 0.35; }
    to { stroke-dashoffset: 40; opacity: 1; }
  }
  .demo-v3-inner {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 1.5rem;
  }
  .demo-v3-name {
    font-size: clamp(1.75rem, 7vw, 2.5rem);
    font-weight: 300;
    letter-spacing: -0.02em;
    margin: 0;
    line-height: 1.1;
  }
  .demo-v3-realm {
    margin: 0.5rem 0 0;
    font-size: 0.6875rem;
    color: #71717a;
    letter-spacing: 0.18em;
    text-transform: uppercase;
  }
  .demo-v3-word {
    position: absolute;
    left: 50%;
    bottom: -2.5rem;
    transform: translateX(-50%);
    font-size: 0.6875rem;
    font-weight: 500;
    letter-spacing: 0.2em;
    text-transform: uppercase;
    color: #52525b;
    white-space: nowrap;
    transition: opacity 0.4s ease, transform 0.4s ease;
  }
  .demo-v3-word.is-changing { opacity: 0; transform: translateX(-50%) translateY(6px); }

  /* V4 — Horizon split */
  .demo-v4 { min-height: 100vh; position: relative; }
  .demo-v4-watermark {
    position: absolute;
    inset: 0;
    bottom: 50%;
    overflow: hidden;
    opacity: 0.04;
    font-size: clamp(4rem, 18vw, 11rem);
    font-weight: 800;
    letter-spacing: -0.06em;
    white-space: nowrap;
    display: flex;
    align-items: flex-end;
    padding-bottom: 0.15em;
    animation: demo-v4-drift 18s linear infinite;
  }
  @keyframes demo-v4-drift {
    from { transform: translateX(0); }
    to { transform: translateX(-25%); }
  }
  .demo-v4-horizon {
    position: absolute;
    left: 0;
    right: 0;
    top: 50%;
    height: 1px;
    background: linear-gradient(90deg, transparent, rgba(52, 211, 153, 0.7) 20%, rgba(52, 211, 153, 0.9) 50%, rgba(52, 211, 153, 0.7) 80%, transparent);
    box-shadow: 0 0 40px rgba(16, 185, 129, 0.35);
    animation: demo-v4-glow 3s ease-in-out infinite alternate;
  }
  @keyframes demo-v4-glow {
    from { opacity: 0.55; transform: scaleY(1); }
    to { opacity: 1; transform: scaleY(2); }
  }
  .demo-v4-glow-blob {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 28rem;
    height: 10rem;
    margin: -5rem 0 0 -14rem;
    background: radial-gradient(ellipse, rgba(16, 185, 129, 0.18), transparent 70%);
    animation: demo-v4-blob 4s ease-in-out infinite alternate;
    pointer-events: none;
  }
  @keyframes demo-v4-blob {
    from { transform: scale(0.9); opacity: 0.6; }
    to { transform: scale(1.15); opacity: 1; }
  }
  .demo-v4-center {
    position: absolute;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    text-align: center;
    z-index: 2;
    padding: 0 1rem;
  }
  .demo-v4-name {
    font-size: clamp(2.25rem, 9vw, 4.5rem);
    font-weight: 700;
    letter-spacing: -0.04em;
    margin: 0;
    text-shadow: 0 0 60px rgba(0,0,0,0.8);
  }
  .demo-v4-realm {
    margin: 0.4rem 0 0;
    font-size: 0.75rem;
    color: #a1a1aa;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }
  .demo-v4-status {
    position: absolute;
    left: 1.25rem;
    bottom: 6.5rem;
    font-size: 0.75rem;
    color: #52525b;
    max-width: 14rem;
    transition: opacity 0.3s;
  }
  @media (min-width: 768px) { .demo-v4-status { left: 2.5rem; bottom: 7rem; } }
  .demo-v4-status.is-changing { opacity: 0.25; }

  /* V5 — Viewfinder frame */
  .demo-v5 {
    min-height: 100vh;
    padding: 2.5rem 1.25rem 6.5rem;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .demo-v5-frame {
    position: relative;
    width: min(22rem, 88vw);
    aspect-ratio: 3/4;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .demo-v5-corner {
    position: absolute;
    width: 2.5rem;
    height: 2.5rem;
    border-color: rgba(52, 211, 153, 0.65);
    border-style: solid;
    animation: demo-v5-lock 2.4s ease-in-out infinite alternate;
  }
  .demo-v5-corner--tl { top: 0; left: 0; border-width: 1px 0 0 1px; }
  .demo-v5-corner--tr { top: 0; right: 0; border-width: 1px 1px 0 0; }
  .demo-v5-corner--bl { bottom: 0; left: 0; border-width: 0 0 1px 1px; }
  .demo-v5-corner--br { bottom: 0; right: 0; border-width: 0 1px 1px 0; }
  @keyframes demo-v5-lock {
    from { width: 2.5rem; height: 2.5rem; opacity: 0.45; }
    to { width: 1.25rem; height: 1.25rem; opacity: 1; }
  }
  .demo-v5-crosshair-h, .demo-v5-crosshair-v {
    position: absolute;
    background: rgba(52, 211, 153, 0.12);
    pointer-events: none;
  }
  .demo-v5-crosshair-h { left: 10%; right: 10%; top: 50%; height: 1px; }
  .demo-v5-crosshair-v { top: 10%; bottom: 10%; left: 50%; width: 1px; }
  .demo-v5-content { text-align: center; z-index: 1; padding: 1rem; }
  .demo-v5-name {
    font-size: clamp(1.75rem, 7vw, 2.75rem);
    font-weight: 600;
    letter-spacing: -0.03em;
    margin: 0;
    opacity: 0;
    animation: demo-v5-fade-name 2.4s ease-in-out infinite alternate;
  }
  @keyframes demo-v5-fade-name {
    0%, 35% { opacity: 0; transform: scale(0.96); }
    65%, 100% { opacity: 1; transform: scale(1); }
  }
  .demo-v5-realm {
    margin: 0.5rem 0 0;
    font-size: 0.6875rem;
    color: #71717a;
    letter-spacing: 0.16em;
    text-transform: uppercase;
  }
  .demo-v5-meta {
    position: absolute;
    right: -0.25rem;
    top: 50%;
    transform: translateY(-50%) rotate(90deg);
    font-size: 0.5625rem;
    letter-spacing: 0.2em;
    color: #3f3f46;
    text-transform: uppercase;
    white-space: nowrap;
  }
  .demo-v5-step {
    position: absolute;
    left: 0;
    bottom: -1.75rem;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.6875rem;
    color: #34d399;
    letter-spacing: 0.08em;
  }
  .demo-v5-step.is-changing { opacity: 0.35; }

  /* V6 — Timeline */
  .demo-v6 {
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2rem 1.5rem 6.5rem;
  }
  .demo-v6-panel {
    width: 100%;
    max-width: 26rem;
    display: grid;
    grid-template-columns: 2.5rem 1fr;
    gap: 0 1.25rem;
  }
  .demo-v6-header {
    grid-column: 1 / -1;
    margin-bottom: 2.5rem;
    text-align: center;
  }
  .demo-v6-name {
    font-size: clamp(2rem, 8vw, 3rem);
    font-weight: 700;
    letter-spacing: -0.04em;
    margin: 0;
    line-height: 1.05;
  }
  .demo-v6-realm {
    margin: 0.4rem 0 0;
    font-size: 0.6875rem;
    color: #52525b;
    letter-spacing: 0.16em;
    text-transform: uppercase;
  }
  .demo-v6-rail {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding-top: 0.35rem;
  }
  .demo-v6-rail::after {
    content: '';
    position: absolute;
    top: 1.1rem;
    bottom: 1.1rem;
    width: 1px;
    background: linear-gradient(to bottom, #27272a, rgba(52, 211, 153, 0.35), #27272a);
  }
  .demo-v6-dot {
    width: 0.55rem;
    height: 0.55rem;
    border-radius: 50%;
    border: 1px solid #3f3f46;
    background: #09090b;
    margin: 1.35rem 0;
    position: relative;
    z-index: 1;
    transition: border-color 0.35s, background 0.35s, box-shadow 0.35s;
  }
  .demo-v6-dot.is-active {
    border-color: var(--guez-accent);
    background: rgb(var(--guez-accent-rgb) / 0.2);
    box-shadow: 0 0 12px rgb(var(--guez-accent-rgb) / 0.35);
  }
  .demo-v6-dot.is-done {
    border-color: rgba(52, 211, 153, 0.5);
    background: #34d399;
  }
  .demo-v6-step {
    padding: 1.1rem 0;
    border-bottom: 1px solid rgba(39, 39, 42, 0.6);
  }
  .demo-v6-step:last-child { border-bottom: none; }
  .demo-v6-step-label {
    font-size: 0.6875rem;
    font-weight: 600;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: #52525b;
    margin: 0 0 0.25rem;
    transition: color 0.35s;
  }
  .demo-v6-step.is-active .demo-v6-step-label,
  .demo-v6-step.is-done .demo-v6-step-label { color: #a1a1aa; }
  .demo-v6-step.is-active .demo-v6-step-label { color: var(--guez-accent); }
  .demo-v6-step-text {
    font-size: 0.8125rem;
    color: #71717a;
    margin: 0;
    transition: color 0.35s, opacity 0.35s;
  }
  .demo-v6-step.is-pending .demo-v6-step-text { opacity: 0.45; }
  .demo-v6-step.is-active .demo-v6-step-text { color: #d4d4d8; }
  .demo-v6-step.is-done .demo-v6-step-text { color: #71717a; }

  /* V7 — Typewriter */
  .demo-v7 {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 2rem 1.5rem 6.5rem;
    text-align: center;
  }
  .demo-v7-name {
    font-size: clamp(2.5rem, 10vw, 4.5rem);
    font-weight: 700;
    letter-spacing: -0.045em;
    margin: 0;
    line-height: 0.95;
  }
  .demo-v7-realm {
    margin: 0.75rem 0 2.5rem;
    font-size: 0.75rem;
    color: #52525b;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }
  .demo-v7-line {
    font-family: 'JetBrains Mono', monospace;
    font-size: clamp(0.75rem, 2.8vw, 0.875rem);
    color: #71717a;
    max-width: 28rem;
    min-height: 1.5rem;
    margin: 0;
    padding: 0 0.5rem;
  }
  .demo-v7-prompt { color: #34d399; }
  .demo-v7-cursor {
    display: inline-block;
    width: 0.45rem;
    height: 1em;
    background: #34d399;
    vertical-align: text-bottom;
    margin-left: 1px;
    animation: demo-v7-blink 1s step-end infinite;
  }
  @keyframes demo-v7-blink { 50% { opacity: 0; } }

  /* V8 — Shimmer */
  .demo-v8 {
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2rem 1.25rem 6.5rem;
  }
  .demo-v8-card {
    width: 100%;
    max-width: 28rem;
    border: 1px solid #27272a;
    background: rgba(9, 9, 11, 0.85);
    padding: 1.75rem 1.5rem;
  }
  .demo-v8-head {
    display: flex;
    align-items: flex-start;
    gap: 1rem;
    margin-bottom: 1.5rem;
    padding-bottom: 1.25rem;
    border-bottom: 1px solid #27272a;
  }
  .demo-v8-avatar {
    width: 3.5rem;
    height: 3.5rem;
    flex-shrink: 0;
    position: relative;
    overflow: hidden;
    border: 1px solid #3f3f46;
    background: #18181b;
  }
  .demo-v8-avatar-shimmer {
    position: absolute;
    inset: 0;
    background: linear-gradient(110deg, #18181b 8%, #27272a 18%, #18181b 33%);
    background-size: 200% 100%;
    animation: demo-v8-shimmer 1.6s ease-in-out infinite;
  }
  .demo-v8-avatar-img {
    position: relative;
    z-index: 1;
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .demo-v8-meta { flex: 1; min-width: 0; }
  .demo-v8-name {
    font-size: 1.5rem;
    font-weight: 700;
    letter-spacing: -0.03em;
    margin: 0;
    line-height: 1.15;
  }
  .demo-v8-realm {
    margin: 0.25rem 0 0;
    font-size: 0.75rem;
    color: #71717a;
    text-transform: capitalize;
  }
  .demo-v8-bars { display: flex; flex-direction: column; gap: 0.65rem; }
  .demo-v8-bar {
    height: 0.625rem;
    background: linear-gradient(110deg, #18181b 8%, #27272a 18%, #18181b 33%);
    background-size: 200% 100%;
    animation: demo-v8-shimmer 1.6s ease-in-out infinite;
  }
  .demo-v8-bar--w90 { width: 90%; animation-delay: 0.1s; }
  .demo-v8-bar--w70 { width: 70%; animation-delay: 0.2s; }
  .demo-v8-bar--w55 { width: 55%; animation-delay: 0.3s; }
  .demo-v8-bar--w80 { width: 80%; animation-delay: 0.15s; margin-top: 0.5rem; }
  @keyframes demo-v8-shimmer {
    from { background-position: 100% 0; }
    to { background-position: -100% 0; }
  }
  .demo-v8-status {
    margin-top: 1.25rem;
    font-size: 0.75rem;
    color: #52525b;
    text-align: center;
    transition: opacity 0.3s;
  }
  .demo-v8-status.is-changing { opacity: 0.3; }

  /* V9 — Beacon */
  .demo-v9 {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 2rem 1.5rem 6.5rem;
    text-align: center;
  }
  .demo-v9-name {
    font-size: clamp(2.25rem, 9vw, 4rem);
    font-weight: 600;
    letter-spacing: -0.04em;
    margin: 0;
    font-weight: 300;
  }
  .demo-v9-realm {
    margin: 0.5rem 0 2rem;
    font-size: 0.6875rem;
    color: #52525b;
    letter-spacing: 0.2em;
    text-transform: uppercase;
  }
  .demo-v9-track {
    width: min(14rem, 60vw);
    height: 2px;
    background: #27272a;
    position: relative;
    overflow: hidden;
    margin-bottom: 1.5rem;
  }
  .demo-v9-pulse {
    position: absolute;
    top: 0;
    left: -30%;
    width: 30%;
    height: 100%;
    background: linear-gradient(90deg, transparent, #34d399, transparent);
    animation: demo-v9-sweep 2.2s ease-in-out infinite;
  }
  @keyframes demo-v9-sweep {
    0% { left: -30%; opacity: 0; }
    15% { opacity: 1; }
    85% { opacity: 1; }
    100% { left: 100%; opacity: 0; }
  }
  .demo-v9-status {
    font-size: 0.8125rem;
    color: #71717a;
    margin: 0;
    max-width: 18rem;
    transition: opacity 0.3s;
  }
  .demo-v9-status.is-changing { opacity: 0.3; }

  /* V10 — Orbit */
  .demo-v10 {
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 2rem 1.5rem 6.5rem;
  }
  .demo-v10-stage {
    position: relative;
    width: min(16rem, 70vw);
    aspect-ratio: 1;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .demo-v10-orbit {
    position: absolute;
    inset: 0;
    animation: demo-v10-spin 4s linear infinite;
  }
  .demo-v10-orbit--slow { animation-duration: 6s; animation-direction: reverse; }
  .demo-v10-orbit--mid { animation-duration: 5s; }
  @keyframes demo-v10-spin { to { transform: rotate(360deg); } }
  .demo-v10-sat {
    position: absolute;
    width: 0.4rem;
    height: 0.4rem;
    border-radius: 50%;
    background: #34d399;
    box-shadow: 0 0 10px rgba(52, 211, 153, 0.5);
  }
  .demo-v10-sat--a { top: 4%; left: 50%; margin-left: -0.2rem; opacity: 0.9; }
  .demo-v10-sat--b { bottom: 12%; right: 8%; opacity: 0.55; width: 0.3rem; height: 0.3rem; }
  .demo-v10-sat--c { bottom: 18%; left: 6%; opacity: 0.35; width: 0.25rem; height: 0.25rem; }
  .demo-v10-core {
    text-align: center;
    z-index: 1;
    padding: 0 0.5rem;
  }
  .demo-v10-name {
    font-size: clamp(1.75rem, 7vw, 2.5rem);
    font-weight: 700;
    letter-spacing: -0.03em;
    margin: 0;
    line-height: 1.1;
  }
  .demo-v10-realm {
    margin: 0.4rem 0 0;
    font-size: 0.6875rem;
    color: #71717a;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }
  .demo-v10-status {
    position: absolute;
    left: 50%;
    bottom: -2.25rem;
    transform: translateX(-50%);
    font-size: 0.6875rem;
    color: #52525b;
    white-space: nowrap;
    transition: opacity 0.3s;
  }
  .demo-v10-status.is-changing { opacity: 0.3; }

  /* V11 — Key rush mini-game */
  .demo-v11 {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 2rem 1.5rem 6.5rem;
    text-align: center;
  }
  .demo-v11-name {
    font-size: clamp(1.5rem, 6vw, 2.25rem);
    font-weight: 700;
    letter-spacing: -0.03em;
    margin: 0;
  }
  .demo-v11-realm {
    margin: 0.35rem 0 2rem;
    font-size: 0.6875rem;
    color: #52525b;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }
  .demo-v11-key {
    width: 5.5rem;
    height: 5.5rem;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 2.25rem;
    font-weight: 700;
    border: 2px solid rgba(52, 211, 153, 0.55);
    background: rgba(16, 185, 129, 0.08);
    color: #34d399;
    margin-bottom: 1rem;
    transition: transform 0.12s ease, border-color 0.12s ease, background 0.12s ease;
  }
  .demo-v11-key.is-hit {
    transform: scale(1.08);
    border-color: #6ee7b7;
    background: rgba(16, 185, 129, 0.22);
  }
  .demo-v11-key.is-miss {
    border-color: #f87171;
    background: rgba(248, 113, 113, 0.1);
    color: #f87171;
  }
  .demo-v11-key.is-idle {
    animation: demo-v11-pulse 1.5s ease-in-out infinite;
  }
  @keyframes demo-v11-pulse {
    0%, 100% {
      box-shadow: 0 0 0 0 rgba(52, 211, 153, 0.25);
      transform: scale(1);
    }
    50% {
      box-shadow: 0 0 18px 2px rgba(52, 211, 153, 0.18);
      transform: scale(1.04);
    }
  }
  .demo-v11-hint {
    font-size: 0.8125rem;
    color: #71717a;
    margin: 0 0 1.25rem;
  }
  .demo-v11-score {
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.875rem;
    color: #a1a1aa;
    margin: 0;
  }
  .demo-v11-score strong { color: #34d399; font-weight: 600; }
  .demo-v11-status {
    margin-top: 1.5rem;
    font-size: 0.75rem;
    color: #52525b;
  }

  /* V12 — M+ tips carousel */
  .demo-v12 {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 2rem 1.5rem 6.5rem;
    text-align: center;
  }
  .demo-v12-name {
    font-size: clamp(1.75rem, 7vw, 2.75rem);
    font-weight: 600;
    letter-spacing: -0.03em;
    margin: 0 0 0.35rem;
  }
  .demo-v12-realm {
    font-size: 0.6875rem;
    color: #52525b;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    margin: 0 0 2.5rem;
  }
  .demo-v12-card {
    width: min(24rem, 90vw);
    border: 1px solid #27272a;
    background: rgba(9, 9, 11, 0.9);
    padding: 1.75rem 1.5rem;
    min-height: 8rem;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .demo-v12-label {
    font-size: 0.625rem;
    font-weight: 600;
    letter-spacing: 0.18em;
    text-transform: uppercase;
    color: #34d399;
    margin: 0 0 0.75rem;
  }
  .demo-v12-tip {
    font-size: 0.9375rem;
    line-height: 1.55;
    color: #d4d4d8;
    margin: 0;
    transition: opacity 0.35s ease;
  }
  .demo-v12-tip.is-changing { opacity: 0; }
  .demo-v12-dots {
    display: flex;
    gap: 0.35rem;
    justify-content: center;
    margin-top: 1.25rem;
  }
  .demo-v12-dot {
    width: 0.35rem;
    height: 0.35rem;
    border-radius: 50%;
    background: #3f3f46;
    transition: background 0.3s, transform 0.3s;
  }
  .demo-v12-dot.is-active { background: var(--guez-accent); transform: scale(1.2); }
  .demo-v12-status {
    margin-top: 2rem;
    font-size: 0.75rem;
    color: #52525b;
  }

  /* V13 — Loot dice */
  .demo-v13 {
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 2rem 1.5rem 6.5rem;
    text-align: center;
  }
  .demo-v13-name {
    font-size: clamp(1.5rem, 6vw, 2.25rem);
    font-weight: 700;
    margin: 0;
  }
  .demo-v13-realm {
    margin: 0.35rem 0 2rem;
    font-size: 0.6875rem;
    color: #52525b;
    letter-spacing: 0.14em;
    text-transform: uppercase;
  }
  .demo-v13-dice {
    width: 4.5rem;
    height: 4.5rem;
    border: 1px solid #3f3f46;
    background: #18181b;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 2rem;
    margin-bottom: 1.25rem;
    transition: transform 0.15s ease;
  }
  .demo-v13-dice.is-idle {
    animation: demo-v13-idle 2.2s ease-in-out infinite;
  }
  .demo-v13-dice.is-rolling {
    animation: demo-v13-roll 0.45s ease-in-out infinite;
  }
  @keyframes demo-v13-idle {
    0%, 100% { transform: translateY(0) rotate(0deg); }
    50% { transform: translateY(-5px) rotate(3deg); }
  }
  @keyframes demo-v13-roll {
    0% { transform: rotate(0deg) scale(1); }
    25% { transform: rotate(-14deg) scale(0.9); }
    50% { transform: rotate(10deg) scale(1.08); }
    75% { transform: rotate(-8deg) scale(0.95); }
    100% { transform: rotate(6deg) scale(1); }
  }
  .demo-v13-result {
    font-size: 1.125rem;
    font-weight: 600;
    color: #fafafa;
    margin: 0 0 0.35rem;
    min-height: 1.5rem;
  }
  .demo-v13-sub {
    font-size: 0.8125rem;
    color: #71717a;
    margin: 0 0 1.5rem;
    min-height: 1.25rem;
  }
  .demo-v13-btn {
    font: inherit;
    font-size: 0.8125rem;
    font-weight: 500;
    padding: 0.55rem 1.1rem;
    border: 1px solid #3f3f46;
    background: transparent;
    color: #d4d4d8;
    cursor: pointer;
    transition: border-color 0.15s, color 0.15s;
  }
  .demo-v13-btn:hover { border-color: var(--guez-accent); color: var(--guez-accent); }
  .demo-v13-status {
    margin-top: 1.75rem;
    font-size: 0.75rem;
    color: #52525b;
  }
`;

const HUB_CSS = `
  .cloche-page {
    min-height: 100vh;
    padding: 5rem 1.5rem 3rem;
    max-width: 56rem;
    margin: 0 auto;
  }
  .cloche-eyebrow {
    font-size: 0.6875rem;
    font-weight: 600;
    letter-spacing: 0.2em;
    text-transform: uppercase;
    color: #34d399;
    margin: 0 0 0.75rem;
  }
  .cloche-title {
    font-size: clamp(1.75rem, 5vw, 2.5rem);
    font-weight: 700;
    letter-spacing: -0.04em;
    margin: 0 0 0.75rem;
    line-height: 1.1;
  }
  .cloche-lead {
    font-size: 0.9375rem;
    line-height: 1.65;
    color: #a1a1aa;
    margin: 0 0 2.5rem;
    max-width: 38rem;
  }
  .cloche-lead strong { color: #d4d4d8; font-weight: 500; }
  .cloche-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(15.5rem, 1fr));
    gap: 0.85rem;
  }
  .cloche-card {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 1.15rem 1.1rem;
    border: 1px solid #27272a;
    background: rgba(9, 9, 11, 0.65);
    text-decoration: none;
    color: inherit;
    transition: border-color 0.15s, background 0.15s;
  }
  .cloche-card:hover {
    border-color: rgb(var(--guez-accent-rgb) / 0.45);
    background: rgb(var(--guez-accent-rgb) / 0.05);
  }
  .cloche-card.is-prod {
    border-color: rgba(52, 211, 153, 0.35);
    background: rgba(16, 185, 129, 0.06);
  }
  .cloche-card__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .cloche-card__num {
    font-size: 0.6875rem;
    font-weight: 600;
    color: #52525b;
    font-variant-numeric: tabular-nums;
  }
  .cloche-card__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 0.3rem;
    justify-content: flex-end;
  }
  .cloche-tag {
    font-size: 0.5625rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    padding: 0.15rem 0.4rem;
    border: 1px solid #3f3f46;
    color: #71717a;
  }
  .cloche-tag--prod { border-color: rgba(52, 211, 153, 0.4); color: #34d399; }
  .cloche-tag--jeu { border-color: rgba(96, 165, 250, 0.35); color: #93c5fd; }
  .cloche-card__title {
    font-size: 1rem;
    font-weight: 600;
    margin: 0;
    color: #fafafa;
  }
  .cloche-card__desc {
    font-size: 0.8125rem;
    line-height: 1.5;
    color: #71717a;
    margin: 0;
    flex: 1;
  }
  .cloche-foot {
    margin-top: 2.5rem;
    padding-top: 1.25rem;
    border-top: 1px solid #27272a;
    font-size: 0.75rem;
    color: #52525b;
    line-height: 1.55;
  }
  .cloche-section {
    margin-top: 3.5rem;
    padding-top: 2.5rem;
    border-top: 1px solid #27272a;
  }
  .cloche-section__title {
    font-size: 1.25rem;
    font-weight: 600;
    margin: 0 0 0.5rem;
    letter-spacing: -0.02em;
  }
  .cloche-section__lead {
    font-size: 0.875rem;
    line-height: 1.6;
    color: #a1a1aa;
    margin: 0 0 1.25rem;
    max-width: 40rem;
  }
  .cloche-section__cta {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.8125rem;
    font-weight: 500;
    color: #34d399;
    text-decoration: none;
    border: 1px solid rgba(52, 211, 153, 0.35);
    padding: 0.45rem 0.85rem;
    margin-bottom: 0.5rem;
    transition: background 0.15s, border-color 0.15s;
  }
  .cloche-section__cta:hover {
    background: rgb(var(--guez-accent-rgb) / 0.08);
    border-color: rgb(var(--guez-accent-rgb) / 0.55);
  }
`;

const NO_LOG_PROPOSALS = [
  {
    id: 'plain',
    title: 'Discret',
    subtitle: 'Petit gris zinc — peu d’emphase, fond neutre.',
    tags: []
  },
  {
    id: 'readable',
    title: 'Lisible',
    subtitle: 'Zinc clair, taille normale — visible sans décoration.',
    tags: []
  },
  {
    id: 'emerald',
    title: 'Accent emerald',
    subtitle: 'Teinte alignée sur le site (scores, remaining).',
    tags: []
  },
  {
    id: 'italic',
    title: 'Italique',
    subtitle: 'Ton informatif, comme une note secondaire.',
    tags: []
  },
  {
    id: 'rails',
    title: 'Filets latéraux',
    subtitle: 'Traits zinc de chaque côté — cadre la cellule fusionnée.',
    tags: []
  },
  {
    id: 'capsule',
    title: 'Capsule',
    subtitle: 'Pill zinc-800, bordure pleine — compact et net.',
    tags: []
  },
  {
    id: 'badge',
    title: 'Badge pointillé',
    subtitle: 'Variante actuelle en prod (bordure dashed + tiret).',
    tags: ['actuel']
  },
  {
    id: 'stack',
    title: 'Deux lignes',
    subtitle: '« Pas de log » puis le +N en dessous — hiérarchie claire.',
    tags: []
  },
  {
    id: 'split',
    title: 'Séparateur ·',
    subtitle: 'Libellé neutre + niveau en emerald, séparés par un point médian.',
    tags: []
  },
  {
    id: 'dashband',
    title: 'Bande zinc + WCL',
    subtitle: 'Fond zinc sur la cellule + favicon WCL grisé — retenu pour /player.',
    tags: ['choisi']
  },
  {
    id: 'bar-left',
    title: 'Barre latérale',
    subtitle: 'Trait vertical zinc à gauche — repère visuel minimal.',
    tags: []
  },
  {
    id: 'mono',
    title: 'Mono uppercase',
    subtitle: 'Style technique (JetBrains Mono) — proche des en-têtes de colonnes.',
    tags: []
  },
  {
    id: 'wcl-muted',
    title: 'Icône WCL grisée',
    subtitle: 'Favicon WCL en transparence + libellé — lien mental avec la colonne Links.',
    tags: []
  },
  {
    id: 'na-style',
    title: 'Comme les n/a',
    subtitle: 'Même ton zinc-600 que les métriques vides — cohérence tableau.',
    tags: []
  },
  {
    id: 'ghost',
    title: 'Fantôme',
    subtitle: 'Texte très atténué (zinc-600) — présent sans distraire des lignes avec log.',
    tags: []
  },
  {
    id: 'outline',
    title: 'Contour seul',
    subtitle: 'Bordure zinc pleine fine, fond transparent — plus net que le pointillé.',
    tags: []
  }
];

const NO_LOG_PREVIEW_CSS = `
  .no-log-cloche-page {
    min-height: 100vh;
    padding: 5rem 1.25rem 3rem;
    max-width: 52rem;
    margin: 0 auto;
  }
  .no-log-cloche-back {
    display: inline-block;
    font-size: 0.8125rem;
    color: #71717a;
    text-decoration: none;
    margin-bottom: 1.5rem;
  }
  .no-log-cloche-back:hover { color: #a1a1aa; }
  .no-log-proposal {
    margin-bottom: 2.75rem;
    padding-bottom: 2.75rem;
    border-bottom: 1px solid #27272a;
  }
  .no-log-proposal:last-child {
    margin-bottom: 0;
    padding-bottom: 0;
    border-bottom: none;
  }
  .no-log-proposal__head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.5rem 0.75rem;
    margin-bottom: 0.35rem;
  }
  .no-log-proposal__id {
    font-size: 0.6875rem;
    font-weight: 600;
    color: #52525b;
    font-variant-numeric: tabular-nums;
  }
  .no-log-proposal__title {
    font-size: 1.0625rem;
    font-weight: 600;
    margin: 0;
    color: #fafafa;
  }
  .no-log-proposal__tag {
    font-size: 0.5625rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    padding: 0.15rem 0.4rem;
    border: 1px solid rgba(251, 191, 36, 0.35);
    color: #fbbf24;
  }
  .no-log-proposal__desc {
    font-size: 0.8125rem;
    line-height: 1.5;
    color: #71717a;
    margin: 0 0 1rem;
    max-width: 36rem;
  }
  .no-log-mock-panel {
    background: #18181b;
    border: 1px solid #27272a;
    overflow-x: auto;
  }
  .no-log-mock-table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.875rem;
  }
  .no-log-mock-table thead {
    border-bottom: 1px solid #27272a;
  }
  .no-log-mock-table th {
    font-size: 0.625rem;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #71717a;
    padding: 0.75rem 0.5rem;
    text-align: center;
  }
  .no-log-mock-table td {
    padding: 0.75rem 0.5rem;
    text-align: center;
    vertical-align: middle;
    border-bottom: 1px solid #27272a;
  }
  .no-log-mock-table tbody tr:last-child td { border-bottom: none; }
  .no-log-mock-dungeon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.5rem;
    font-weight: 500;
  }
  .no-log-mock-dungeon img {
    width: 1.5rem;
    height: 1.5rem;
    border-radius: 0.25rem;
    background: #27272a;
  }
  .no-log-mock-level { font-weight: 600; color: #34d399; }
  .no-log-mock-remaining { font-size: 0.875rem; color: rgba(52, 211, 153, 0.9); }
  .no-log-mock-dps { font-weight: 500; color: #0070ff; }
  .no-log-mock-deaths--0 { color: #34d399; }
  .no-log-mock-deaths--1 { color: #f87171; }
  .no-log-mock-links { color: #52525b; font-size: 0.75rem; }
  .no-log-mock-no-wcl {
    white-space: nowrap;
    line-height: 1.3;
  }
  .no-log-v-plain {
    font-size: 0.75rem;
    color: #71717a;
  }
  .no-log-v-readable {
    font-size: 0.8125rem;
    font-weight: 500;
    color: #d4d4d8;
  }
  .no-log-v-emerald {
    font-size: 0.8125rem;
    font-weight: 500;
    color: rgba(52, 211, 153, 0.88);
  }
  .no-log-v-italic {
    font-size: 0.8125rem;
    font-style: italic;
    color: #a1a1aa;
  }
  .no-log-v-rails {
    display: inline-flex;
    align-items: center;
    gap: 0.65rem;
    font-size: 0.8125rem;
    font-weight: 500;
    color: #a1a1aa;
  }
  .no-log-v-rails::before,
  .no-log-v-rails::after {
    content: '';
    width: 1.75rem;
    height: 1px;
    background: #3f3f46;
    flex-shrink: 0;
  }
  .no-log-v-capsule {
    display: inline-block;
    font-size: 0.75rem;
    font-weight: 500;
    color: #d4d4d8;
    padding: 0.28rem 0.6rem;
    border-radius: 9999px;
    border: 1px solid #3f3f46;
    background: #27272a;
  }
  .no-log-v-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.3rem 0.65rem;
    font-size: 0.8125rem;
    font-weight: 500;
    color: #d4d4d8;
    border: 1px dashed #52525b;
    border-radius: 0.375rem;
    background: rgba(9, 9, 11, 0.45);
  }
  .no-log-v-badge::before {
    content: '—';
    color: #71717a;
    font-weight: 400;
  }
  .no-log-v-stack {
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    gap: 0.15rem;
    line-height: 1.2;
  }
  .no-log-v-stack__main {
    font-size: 0.8125rem;
    font-weight: 500;
    color: #a1a1aa;
  }
  .no-log-v-stack__level {
    font-size: 0.75rem;
    font-weight: 600;
    color: rgba(52, 211, 153, 0.85);
    font-variant-numeric: tabular-nums;
  }
  .no-log-v-split {
    display: inline-flex;
    align-items: baseline;
    gap: 0.4rem;
    font-size: 0.8125rem;
    color: #a1a1aa;
  }
  .no-log-v-split__sep {
    color: #52525b;
    font-weight: 500;
  }
  .no-log-v-split__level {
    font-weight: 600;
    color: rgba(52, 211, 153, 0.9);
    font-variant-numeric: tabular-nums;
  }
  .no-log-mock-no-wcl--dashband {
    background: rgba(39, 39, 42, 0.55);
  }
  .no-log-v-dashband {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.8125rem;
    font-weight: 500;
    color: #d4d4d8;
  }
  .no-log-v-wcl-icon {
    opacity: 0.35;
    filter: grayscale(1);
    flex-shrink: 0;
  }
  .no-log-v-bar-left {
    display: inline-flex;
    align-items: center;
    gap: 0.55rem;
    padding: 0.2rem 0 0.2rem 0.65rem;
    border-left: 2px solid #52525b;
    font-size: 0.8125rem;
    font-weight: 500;
    color: #d4d4d8;
    text-align: left;
  }
  .no-log-v-mono {
    display: inline-flex;
    align-items: baseline;
    gap: 0.45rem;
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 0.6875rem;
    font-weight: 500;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #71717a;
  }
  .no-log-v-mono__level {
    color: #a1a1aa;
    font-weight: 600;
    letter-spacing: 0.02em;
  }
  .no-log-v-wcl {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.8125rem;
    font-weight: 500;
    color: #a1a1aa;
  }
  .no-log-v-wcl img {
    opacity: 0.35;
    filter: grayscale(1);
  }
  .no-log-v-na-style {
    font-size: 0.875rem;
    color: #52525b;
  }
  .no-log-v-ghost {
    font-size: 0.8125rem;
    color: #52525b;
    opacity: 0.72;
  }
  .no-log-v-outline {
    display: inline-block;
    font-size: 0.8125rem;
    font-weight: 500;
    color: #d4d4d8;
    padding: 0.3rem 0.7rem;
    border: 1px solid #3f3f46;
    border-radius: 0.25rem;
    background: transparent;
  }
`;

function renderNoLogLabel(variantId, level = 22) {
  const text = `Pas de log · +${level}`;
  const main = 'Pas de log';
  const levelText = `+${level}`;
  const wclIcon = 'https://assets.rpglogs.com/img/warcraft/favicon.png?v=4';
  const labels = {
    plain: `<span class="no-log-v-plain">${escapeHtml(text)}</span>`,
    readable: `<span class="no-log-v-readable">${escapeHtml(text)}</span>`,
    emerald: `<span class="no-log-v-emerald">${escapeHtml(text)}</span>`,
    italic: `<span class="no-log-v-italic">${escapeHtml(text)}</span>`,
    rails: `<span class="no-log-v-rails">${escapeHtml(text)}</span>`,
    capsule: `<span class="no-log-v-capsule">${escapeHtml(text)}</span>`,
    badge: `<span class="no-log-v-badge">${escapeHtml(text)}</span>`,
    stack: `<span class="no-log-v-stack"><span class="no-log-v-stack__main">${escapeHtml(main)}</span><span class="no-log-v-stack__level">${escapeHtml(levelText)}</span></span>`,
    split: `<span class="no-log-v-split"><span>${escapeHtml(main)}</span><span class="no-log-v-split__sep" aria-hidden="true">·</span><span class="no-log-v-split__level">${escapeHtml(levelText)}</span></span>`,
    dashband: `<span class="no-log-v-dashband"><img class="no-log-v-wcl-icon" src="${wclIcon}" width="14" height="14" alt=""><span>${escapeHtml(text)}</span></span>`,
    'bar-left': `<span class="no-log-v-bar-left">${escapeHtml(text)}</span>`,
    mono: `<span class="no-log-v-mono"><span>No log</span><span class="no-log-v-mono__level">${escapeHtml(levelText)}</span></span>`,
    'wcl-muted': `<span class="no-log-v-wcl"><img src="${wclIcon}" width="14" height="14" alt=""><span>${escapeHtml(text)}</span></span>`,
    'na-style': `<span class="no-log-v-na-style">${escapeHtml(text)}</span>`,
    ghost: `<span class="no-log-v-ghost">${escapeHtml(text)}</span>`,
    outline: `<span class="no-log-v-outline">${escapeHtml(text)}</span>`
  };
  return labels[variantId] || labels.readable;
}

function renderNoLogMockTableRow(dungeon, abbr, level, remaining, cellsHtml, links = 'Rio') {
  return `<tr>
    <td>
      <div class="no-log-mock-dungeon">
        <img src="https://cdn.raiderio.net/images/wow/icons/large/inv_misc_questionmark.jpg" alt="">
        <span>${escapeHtml(abbr)}</span>
        <span class="no-log-mock-level">+${level}</span>
      </div>
    </td>
    <td><span class="no-log-mock-remaining">${escapeHtml(remaining)}</span></td>
    ${cellsHtml}
    <td><span class="no-log-mock-links">${escapeHtml(links)}</span></td>
  </tr>`;
}

function renderNoLogMockTable(variantId) {
  const bandClass = variantId === 'dashband' ? ' no-log-mock-no-wcl--dashband' : '';
  const noLogCell = `<td colspan="3" class="no-log-mock-no-wcl${bandClass}">${renderNoLogLabel(variantId)}</td>`;
  const fullMetrics = `
    <td><span class="no-log-mock-dps">228K DPS</span></td>
    <td><span class="no-log-mock-deaths--1">1</span></td>
    <td><span style="color:#a1a1aa;font-size:0.75rem;">18%</span></td>`;
  const rows = [
    renderNoLogMockTableRow('Magisters\' Terrace', 'MT', 22, '+0:12', fullMetrics, 'Rio · WCL'),
    renderNoLogMockTableRow('Seat of the Triumvirate', 'SEAT', 22, '+0:15', noLogCell, 'Rio'),
    renderNoLogMockTableRow('Ara-Kara', 'ARAK', 21, '+0:08', `
    <td><span class="no-log-mock-dps" style="color:#a335ee">195K DPS</span></td>
    <td><span class="no-log-mock-deaths--0">0</span></td>
    <td><span style="color:#a1a1aa;font-size:0.75rem;">22%</span></td>`, 'Rio · WCL')
  ].join('');

  return `<div class="no-log-mock-panel">
    <table class="no-log-mock-table">
      <thead>
        <tr>
          <th>Donjon</th>
          <th>Remaining</th>
          <th>DPS</th>
          <th>Deaths</th>
          <th>Def %</th>
          <th>Links</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  </div>`;
}

function renderClocheNoLogPage() {
  const blocks = NO_LOG_PROPOSALS.map((p, index) => {
    const tag = (p.tags || []).includes('choisi')
      ? '<span class="no-log-proposal__tag" style="border-color:rgba(52,211,153,0.4);color:#34d399">choisi /player</span>'
      : (p.tags || []).includes('actuel')
        ? '<span class="no-log-proposal__tag">actuel prod</span>'
        : '';
    return `<section class="no-log-proposal" id="no-log-${escapeHtml(p.id)}">
      <div class="no-log-proposal__head">
        <span class="no-log-proposal__id">#${index + 1}</span>
        <h2 class="no-log-proposal__title">${escapeHtml(p.title)}</h2>
        ${tag}
      </div>
      <p class="no-log-proposal__desc">${escapeHtml(p.subtitle)}</p>
      ${renderNoLogMockTable(p.id)}
    </section>`;
  }).join('');

  return `<!doctype html>
<html lang="fr" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${FAVICON_LINK}
  <title>Pas de log · timed keys · guez.io</title>
  <style>${DEMO_SHARED_CSS}${HUB_CSS}${NO_LOG_PREVIEW_CSS}</style>
</head>
<body>
  <a href="/" class="demo-brand">guez.io</a>
  <main class="no-log-cloche-page">
    <a href="/cloche" class="no-log-cloche-back">← Hub /cloche</a>
    <p class="cloche-eyebrow">Preview interne · guezio only</p>
    <h1 class="cloche-title">Pas de log · timed keys</h1>
    <p class="cloche-lead">
      ${NO_LOG_PROPOSALS.length} propositions pour la ligne <strong>SEAT +22</strong> sans log WCL (cellule DPS / Deaths / Def fusionnée).
      Chaque bloc reprend un mini tableau fictif : une clé avec log, la clé sans log, une autre clé avec log.
    </p>
    ${blocks}
    <p class="cloche-foot">
      Données fictives · choisis un numéro (#1–#${NO_LOG_PROPOSALS.length}) pour l’appliquer sur <code>/player</code>.
    </p>
  </main>
</body>
</html>`;
}

function renderPlayerLoadingScriptLog(name, realmSlug) {
  const n = escapeHtml(name);
  const r = escapeHtml(realmSlug);
  const cmdName = escapeHtml(String(name).toLowerCase());
  return `
      <div class="player-loading-script-log" aria-live="polite">
        <p class="player-loading-script-line player-loading-script-line--d1"><span class="player-loading-script-prompt">$</span> <span class="player-loading-script-cmd player-loading-script-cmd--full">fetch rio --char=${cmdName} --realm=${r}</span><span class="player-loading-script-cmd player-loading-script-cmd--short">fetch rio profile…</span></p>
        <p class="player-loading-script-line player-loading-script-line--d2"><span class="player-loading-script-ok">✓</span> profile <span class="player-loading-script-dim">${escapeHtml(LOADING_SEASON)}</span> · ${n}</p>
        <p class="player-loading-script-line player-loading-script-line--d3"><span class="player-loading-script-dim">→</span> loading guez.io board ranks…</p>
        <p class="player-loading-script-line player-loading-script-line--d4"><span class="player-loading-script-dim">→</span> matching warcraft logs…<span class="player-loading-script-cursor"></span></p>
      </div>`;
}

const DEMO_STATUS_SCRIPT = `
  (function () {
    var el = document.getElementById('demo-status');
    if (!el) return;
    var steps = el.dataset.steps ? el.dataset.steps.split('|') : [
      'Fetching Raider.io profile…',
      'Loading guez.io rankings…',
      'Matching Warcraft Logs…'
    ];
    var index = 0;
    function showStep(nextIndex) {
      if (nextIndex >= steps.length) return;
      el.classList.add('is-changing');
      setTimeout(function () {
        index = nextIndex;
        el.textContent = steps[index];
        el.classList.remove('is-changing');
        if (index < steps.length - 1) {
          setTimeout(function () { showStep(index + 1); }, 1600);
        }
      }, 200);
    }
    setTimeout(function () { showStep(1); }, 1600);
  })();
`;

const DEMO_TIMELINE_SCRIPT = `
  (function () {
    var steps = document.querySelectorAll('.demo-v6-step');
    var dots = document.querySelectorAll('.demo-v6-dot');
    if (!steps.length) return;
    var index = 0;
    function setActive(nextIndex) {
      steps.forEach(function (step, i) {
        step.classList.remove('is-active', 'is-done', 'is-pending');
        if (i < nextIndex) step.classList.add('is-done');
        else if (i === nextIndex) step.classList.add('is-active');
        else step.classList.add('is-pending');
      });
      dots.forEach(function (dot, i) {
        dot.classList.remove('is-active', 'is-done');
        if (i < nextIndex) dot.classList.add('is-done');
        else if (i === nextIndex) dot.classList.add('is-active');
      });
    }
    setActive(0);
    function advance() {
      if (index >= steps.length - 1) return;
      index += 1;
      setActive(index);
      if (index < steps.length - 1) {
        setTimeout(advance, 1800);
      }
    }
    setTimeout(advance, 1800);
  })();
`;

const DEMO_KEY_RUSH_SCRIPT = `
  (function () {
    var keyEl = document.getElementById('demo-key');
    var scoreEl = document.getElementById('demo-score');
    if (!keyEl) return;
    var keys = ['Q', 'W', 'E', 'R', 'SPACE'];
    var score = 0;
    var current = keys[Math.floor(Math.random() * keys.length)];
    function showKey(next) {
      current = next;
      keyEl.textContent = current === 'SPACE' ? '␣' : current;
      keyEl.classList.remove('is-hit', 'is-miss');
      keyEl.classList.add('is-idle');
    }
    showKey(current);
    document.addEventListener('keydown', function (e) {
      var pressed = e.code === 'Space' ? 'SPACE' : String(e.key || '').toUpperCase();
      if (pressed === current) {
        score += 1;
        if (scoreEl) scoreEl.textContent = String(score);
        keyEl.classList.remove('is-idle');
        keyEl.classList.add('is-hit');
        setTimeout(function () {
          showKey(keys[Math.floor(Math.random() * keys.length)]);
        }, 120);
      } else if (['Q', 'W', 'E', 'R', 'SPACE'].indexOf(pressed) !== -1) {
        score = 0;
        if (scoreEl) scoreEl.textContent = '0';
        keyEl.classList.remove('is-idle');
        keyEl.classList.add('is-miss');
        setTimeout(function () { keyEl.classList.remove('is-miss'); showKey(current); }, 280);
      }
    });
  })();
`;

const DEMO_TIPS_SCRIPT = `
  (function () {
    var tipEl = document.getElementById('demo-tip');
    var dots = document.querySelectorAll('.demo-v12-dot');
    if (!tipEl) return;
    var tips = [
      'Interrupt every dangerous cast — your healer will thank you.',
      'Check guez.io board rank before joining a pug.',
      'Use defensives before the mechanic, not after you are dead.',
      'Route with your tank — don’t pull extra packs while they are kiting.',
      'Compare your last key on the log panel: DPS, deaths, def %.',
      'A +2 with zero deaths beats a timed +3 with three wipes.',
      'Watch the tank’s cooldowns before asking for a bigger pull.',
      'Affix week changes your prio — read the calendar on guez.io.'
    ];
    var index = 0;
    function setTip(next) {
      tipEl.classList.add('is-changing');
      setTimeout(function () {
        index = next;
        tipEl.textContent = tips[index];
        tipEl.classList.remove('is-changing');
        dots.forEach(function (dot, i) {
          dot.classList.toggle('is-active', i === index % dots.length);
        });
      }, 220);
    }
    setInterval(function () {
      setTip((index + 1) % tips.length);
    }, 3200);
  })();
`;

const DEMO_DICE_SCRIPT = `
  (function () {
    var dice = document.getElementById('demo-dice');
    var result = document.getElementById('demo-result');
    var sub = document.getElementById('demo-sub');
    var btn = document.getElementById('demo-roll');
    if (!dice || !btn) return;
    var dungeons = ['Eco-Dome', 'Halls', 'Ara-Kara', 'Dawnbreaker', 'Floodgate', 'Priory', 'Gambit', 'Streets'];
    var faces = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
    function roll() {
      dice.classList.remove('is-idle');
      dice.classList.add('is-rolling');
      var ticks = 0;
      var timer = setInterval(function () {
        dice.textContent = faces[Math.floor(Math.random() * faces.length)];
        ticks += 1;
        if (ticks > 12) {
          clearInterval(timer);
          dice.classList.remove('is-rolling');
          dice.classList.add('is-idle');
          var level = 2 + Math.floor(Math.random() * 13);
          var dungeon = dungeons[Math.floor(Math.random() * dungeons.length)];
          if (result) result.textContent = '+' + level + ' ' + dungeon;
          if (sub) sub.textContent = 'Your next key while the profile loads…';
        }
      }, 70);
    }
    btn.addEventListener('click', roll);
    roll();
  })();
`;

const DEMO_TYPEWRITER_SCRIPT = `
  (function () {
    var el = document.getElementById('demo-typewriter');
    if (!el) return;
    var lines = [
      'fetch rio profile…',
      'load guez.io rankings…',
      'match warcraft logs…'
    ];
    var lineIndex = 0;
    var charIndex = 0;
    var prefix = '<span class="demo-v7-prompt">›</span> ';
    function typeNext() {
      if (lineIndex >= lines.length) {
        el.innerHTML = prefix + lines[lines.length - 1] + '<span class="demo-v7-cursor"></span>';
        return;
      }
      var current = lines[lineIndex];
      if (charIndex <= current.length) {
        el.innerHTML = prefix + current.slice(0, charIndex) + '<span class="demo-v7-cursor"></span>';
        charIndex += 1;
        setTimeout(typeNext, charIndex === 1 ? 400 : 38);
        return;
      }
      setTimeout(function () {
        lineIndex += 1;
        charIndex = 0;
        typeNext();
      }, 1200);
    }
    typeNext();
  })();
`;

function renderDemoAvatarBlock(name, realm) {
  const avatarUrl = playerAvatarPublicPath(name, realm);
  return `<div class="demo-v8-avatar">
        <div class="demo-v8-avatar-shimmer" aria-hidden="true"></div>
        <img src="${escapeHtml(avatarUrl)}" alt="" class="demo-v8-avatar-img" loading="eager" decoding="async" onerror="this.remove()">
      </div>`;
}

function renderDemoScreen(variant, name, realm) {
  const n = escapeHtml(name);
  const r = escapeHtml(realm);

  switch (variant) {
    case 1:
      return `
  <div class="demo-screen demo-v1" role="status" aria-live="polite" aria-busy="true">
    <a href="/" class="demo-brand">guez.io</a>
    <div class="demo-v1-left">
      <p class="demo-v1-realm">${r}</p>
      <h1 class="demo-v1-name">${n}</h1>
      <p class="demo-v1-status" id="demo-status">Fetching Raider.io profile…</p>
    </div>
    <div class="demo-v1-right" aria-hidden="true">
      <div class="demo-v1-aurora"></div>
      <div class="demo-v1-scan"></div>
      <span class="demo-v1-index">Player profile</span>
    </div>
  </div>`;

    case 2:
      return `
  <div class="demo-screen demo-v2" role="status" aria-live="polite" aria-busy="true">
    <a href="/" class="demo-brand">guez.io</a>
    <div class="demo-v2-window">
      <div class="demo-v2-titlebar">
        <span class="demo-v2-dot"></span><span class="demo-v2-dot"></span><span class="demo-v2-dot"></span>
        <span>guez.io/player</span>
      </div>
      <div class="demo-v2-body">
        <p class="demo-v2-line demo-v2-line--d1"><span class="demo-v2-prompt">$</span> fetch rio --char=${n.toLowerCase()} --realm=${r}</p>
        <p class="demo-v2-line demo-v2-line--d2"><span class="demo-v2-ok">✓</span> profile <span class="demo-v2-dim">${escapeHtml(LOADING_SEASON)}</span></p>
        <p class="demo-v2-line demo-v2-line--d3" id="demo-status">→ loading guez.io board ranks…</p>
        <p class="demo-v2-line demo-v2-line--d4"><span class="demo-v2-dim">→ matching warcraft logs…</span></p>
        <p class="demo-v2-line demo-v2-line--d5"><span class="demo-v2-prompt">$</span><span class="demo-v2-cursor"></span></p>
      </div>
    </div>
    <div class="demo-v2-hero">
      <h1 class="demo-v2-hero-name">${n}</h1>
      <p class="demo-v2-hero-realm">${r}</p>
    </div>
  </div>`;

    case 3:
      return `
  <div class="demo-screen demo-v3" role="status" aria-live="polite" aria-busy="true">
    <a href="/" class="demo-brand">guez.io</a>
    <div class="demo-v3-stage">
      <svg class="demo-v3-svg" viewBox="0 0 100 100" aria-hidden="true">
        <circle class="demo-v3-ring" cx="50" cy="50" r="45"></circle>
      </svg>
      <div class="demo-v3-inner">
        <h1 class="demo-v3-name">${n}</h1>
        <p class="demo-v3-realm">${r}</p>
      </div>
      <p class="demo-v3-word" id="demo-status" data-steps="Profile|Rankings|Logs">Profile</p>
    </div>
  </div>`;

    case 4:
      return `
  <div class="demo-screen demo-v4" role="status" aria-live="polite" aria-busy="true">
    <a href="/" class="demo-brand">guez.io</a>
    <div class="demo-v4-watermark" aria-hidden="true">${n}&nbsp;${n}&nbsp;${n}&nbsp;${n}&nbsp;</div>
    <div class="demo-v4-glow-blob" aria-hidden="true"></div>
    <div class="demo-v4-horizon" aria-hidden="true"></div>
    <div class="demo-v4-center">
      <h1 class="demo-v4-name">${n}</h1>
      <p class="demo-v4-realm">${r}</p>
    </div>
    <p class="demo-v4-status" id="demo-status">Fetching Raider.io profile…</p>
  </div>`;

    case 5:
      return `
  <div class="demo-screen demo-v5" role="status" aria-live="polite" aria-busy="true">
    <a href="/" class="demo-brand">guez.io</a>
    <div class="demo-v5-frame">
      <span class="demo-v5-corner demo-v5-corner--tl" aria-hidden="true"></span>
      <span class="demo-v5-corner demo-v5-corner--tr" aria-hidden="true"></span>
      <span class="demo-v5-corner demo-v5-corner--bl" aria-hidden="true"></span>
      <span class="demo-v5-corner demo-v5-corner--br" aria-hidden="true"></span>
      <span class="demo-v5-crosshair-h" aria-hidden="true"></span>
      <span class="demo-v5-crosshair-v" aria-hidden="true"></span>
      <span class="demo-v5-meta" aria-hidden="true">${r}</span>
      <div class="demo-v5-content">
        <h1 class="demo-v5-name">${n}</h1>
        <p class="demo-v5-realm">${r}</p>
      </div>
      <p class="demo-v5-step" id="demo-status" data-steps="01 profile|02 rankings|03 logs">01 profile</p>
    </div>
  </div>`;

    case 6:
      return `
  <div class="demo-screen demo-v6" role="status" aria-live="polite" aria-busy="true">
    <a href="/" class="demo-brand">guez.io</a>
    <div class="demo-v6-panel">
      <header class="demo-v6-header">
        <h1 class="demo-v6-name">${n}</h1>
        <p class="demo-v6-realm">${r}</p>
      </header>
      <div class="demo-v6-rail" aria-hidden="true">
        <span class="demo-v6-dot is-active"></span>
        <span class="demo-v6-dot"></span>
        <span class="demo-v6-dot"></span>
      </div>
      <div class="demo-v6-steps">
        <div class="demo-v6-step is-active">
          <p class="demo-v6-step-label">Profile</p>
          <p class="demo-v6-step-text">Fetching Raider.io data</p>
        </div>
        <div class="demo-v6-step is-pending">
          <p class="demo-v6-step-label">Rankings</p>
          <p class="demo-v6-step-text">Matching guez.io boards</p>
        </div>
        <div class="demo-v6-step is-pending">
          <p class="demo-v6-step-label">Logs</p>
          <p class="demo-v6-step-text">Linking Warcraft Logs</p>
        </div>
      </div>
    </div>
  </div>`;

    case 7:
      return `
  <div class="demo-screen demo-v7" role="status" aria-live="polite" aria-busy="true">
    <a href="/" class="demo-brand">guez.io</a>
    <h1 class="demo-v7-name">${n}</h1>
    <p class="demo-v7-realm">${r}</p>
    <p class="demo-v7-line" id="demo-typewriter"><span class="demo-v7-prompt">›</span> <span class="demo-v7-cursor"></span></p>
  </div>`;

    case 8:
      return `
  <div class="demo-screen demo-v8" role="status" aria-live="polite" aria-busy="true">
    <a href="/" class="demo-brand">guez.io</a>
    <div class="demo-v8-card">
      <div class="demo-v8-head">
        ${renderDemoAvatarBlock(name, realm)}
        <div class="demo-v8-meta">
          <h1 class="demo-v8-name">${n}</h1>
          <p class="demo-v8-realm">${r}</p>
        </div>
      </div>
      ${renderPlayerLoadingScriptLog(name, realm)}
    </div>
  </div>`;

    case 9:
      return `
  <div class="demo-screen demo-v9" role="status" aria-live="polite" aria-busy="true">
    <a href="/" class="demo-brand">guez.io</a>
    <h1 class="demo-v9-name">${n}</h1>
    <p class="demo-v9-realm">${r}</p>
    <div class="demo-v9-track" aria-hidden="true"><span class="demo-v9-pulse"></span></div>
    <p class="demo-v9-status" id="demo-status">Fetching Raider.io profile…</p>
  </div>`;

    case 10:
      return `
  <div class="demo-screen demo-v10" role="status" aria-live="polite" aria-busy="true">
    <a href="/" class="demo-brand">guez.io</a>
    <div class="demo-v10-stage">
      <div class="demo-v10-orbit demo-v10-orbit--slow" aria-hidden="true"><span class="demo-v10-sat demo-v10-sat--a"></span></div>
      <div class="demo-v10-orbit demo-v10-orbit--mid" aria-hidden="true"><span class="demo-v10-sat demo-v10-sat--b"></span></div>
      <div class="demo-v10-orbit" aria-hidden="true"><span class="demo-v10-sat demo-v10-sat--c"></span></div>
      <div class="demo-v10-core">
        <h1 class="demo-v10-name">${n}</h1>
        <p class="demo-v10-realm">${r}</p>
      </div>
      <p class="demo-v10-status" id="demo-status">Fetching Raider.io profile…</p>
    </div>
  </div>`;

    case 11:
      return `
  <div class="demo-screen demo-v11" role="status" aria-live="polite" aria-busy="true">
    <a href="/" class="demo-brand">guez.io</a>
    <h1 class="demo-v11-name">${n}</h1>
    <p class="demo-v11-realm">${r}</p>
    <div class="demo-v11-key is-idle" id="demo-key" aria-live="polite">W</div>
    <p class="demo-v11-hint">Press the highlighted key while the profile loads</p>
    <p class="demo-v11-score">Combo: <strong id="demo-score">0</strong></p>
    <p class="demo-v11-status" id="demo-status">Fetching Raider.io profile…</p>
  </div>`;

    case 12:
      return `
  <div class="demo-screen demo-v12" role="status" aria-live="polite" aria-busy="true">
    <a href="/" class="demo-brand">guez.io</a>
    <h1 class="demo-v12-name">${n}</h1>
    <p class="demo-v12-realm">${r}</p>
    <div class="demo-v12-card">
      <p class="demo-v12-label">M+ tip</p>
      <p class="demo-v12-tip" id="demo-tip">Loading tips…</p>
    </div>
    <div class="demo-v12-dots" aria-hidden="true">
      <span class="demo-v12-dot is-active"></span>
      <span class="demo-v12-dot"></span>
      <span class="demo-v12-dot"></span>
    </div>
    <p class="demo-v12-status" id="demo-status">Matching Warcraft Logs…</p>
  </div>`;

    case 13:
      return `
  <div class="demo-screen demo-v13" role="status" aria-live="polite" aria-busy="true">
    <a href="/" class="demo-brand">guez.io</a>
    <h1 class="demo-v13-name">${n}</h1>
    <p class="demo-v13-realm">${r}</p>
    <div class="demo-v13-dice is-idle" id="demo-dice" aria-hidden="true">⚀</div>
    <p class="demo-v13-result" id="demo-result"></p>
    <p class="demo-v13-sub" id="demo-sub"></p>
    <button type="button" class="demo-v13-btn" id="demo-roll">Roll another key</button>
    <p class="demo-v13-status" id="demo-status">Loading guez.io rankings…</p>
  </div>`;

    default:
      return renderDemoScreen(1, name, realm);
  }
}

const VARIANTS = {
  1: {
    slug: 'player-1',
    title: 'Editorial split',
    subtitle: 'Typo géante + panneau aurora, mise en page magazine'
  },
  2: {
    slug: 'player-2',
    title: 'Terminal',
    subtitle: 'Fenêtre CLI monospace, logs qui s\'écrivent, hero en dessous'
  },
  3: {
    slug: 'player-3',
    title: 'Zen circle',
    subtitle: 'Cercle SVG minimal, nom léger au centre, un mot en bas'
  },
  4: {
    slug: 'player-4',
    title: 'Horizon',
    subtitle: 'Watermark géant, ligne lumineuse horizontale, nom sur l\'horizon'
  },
  5: {
    slug: 'player-5',
    title: 'Viewfinder',
    subtitle: 'Cadre type viseur photo, coins qui se resserrent, crosshair'
  },
  6: {
    slug: 'player-6',
    title: 'Timeline',
    subtitle: 'Stepper vertical, points qui s\'activent, très onboarding SaaS'
  },
  7: {
    slug: 'player-7',
    title: 'Typewriter',
    subtitle: 'Terminal épuré. Une ligne monospace qui tape, sans fenêtre'
  },
  8: {
    slug: 'player-8',
    title: 'Shimmer',
    subtitle: 'Carte profil + avatar cache, log script des étapes de chargement'
  },
  9: {
    slug: 'player-9',
    title: 'Beacon',
    subtitle: 'Typo légère, barre lumineuse qui balaie, ultra minimal'
  },
  10: {
    slug: 'player-10',
    title: 'Orbit',
    subtitle: 'Trois satellites emerald autour du nom, orbites décalées',
    tags: ['animation']
  },
  11: {
    slug: 'player-11',
    title: 'Key rush',
    subtitle: 'Mini-jeu clavier Q/W/E/R — combo pendant le chargement',
    tags: ['jeu']
  },
  12: {
    slug: 'player-12',
    title: 'M+ tips',
    subtitle: 'Carrousel de conseils M+ qui tournent pendant l\'attente',
    tags: ['contenu']
  },
  13: {
    slug: 'player-13',
    title: 'Loot dice',
    subtitle: 'Dé cliquable qui tire un donjon + niveau de clé au hasard',
    tags: ['jeu']
  }
};

const VARIANT_TAGS = {
  1: ['immersif'],
  2: ['terminal'],
  3: ['minimal'],
  4: ['immersif'],
  5: ['animation'],
  6: ['stepper'],
  7: ['terminal'],
  8: ['prod', 'terminal'],
  9: ['minimal'],
  10: ['animation']
};
Object.keys(VARIANTS).forEach((id) => {
  if (!VARIANTS[id].tags) VARIANTS[id].tags = VARIANT_TAGS[id] || ['animation'];
});

function renderPlayerLoadingProgressBar() {
  return `
      <div class="player-loading-progress" id="player-loading-progress">
        <div class="player-loading-progress__track" aria-hidden="true">
          <span class="player-loading-progress__fill" id="player-loading-progress-fill" style="width:6%"></span>
        </div>
        <div class="player-loading-progress__meta">
          <span class="player-loading-progress__label" id="player-loading-progress-label" data-i18n="player.loading.connecting">Connecting…</span>
          <span class="player-loading-progress__pct" id="player-loading-progress-pct" aria-live="polite">6%</span>
        </div>
      </div>`;
}

function renderPlayerLoadingEarlyProgressScript(cspNonce = '') {
  const { inlineScript } = require('../lib/csp');
  return inlineScript(cspNonce, `(function () {
      var fill = document.getElementById('player-loading-progress-fill');
      var pctEl = document.getElementById('player-loading-progress-pct');
      var label = document.getElementById('player-loading-progress-label');
      if (!fill) return;
      var pct = 6;
      var stopped = false;
      var startedAt = Date.now();
      var timer = null;

      function setVisual(next, labelText, labelKey) {
        pct = Math.max(0, Math.min(52, Number(next) || 0));
        fill.style.width = pct + '%';
        if (pctEl) pctEl.textContent = Math.round(pct) + '%';
        if (label && labelText) {
          label.textContent = labelText;
          if (labelKey) label.setAttribute('data-i18n', labelKey);
        }
        if (window.guezPlayerLoadProgressEarly) {
          window.guezPlayerLoadProgressEarly.pct = pct;
        }
      }

      function stop() {
        stopped = true;
        if (timer) window.clearInterval(timer);
      }

      window.guezPlayerLoadProgressEarly = { pct: pct, stop: stop };
      setVisual(6, 'Connecting…', 'player.loading.connecting');

      timer = window.setInterval(function () {
        if (stopped || window.guezPlayerLoadProgress) {
          stop();
          return;
        }
        var elapsed = Date.now() - startedAt;
        if (elapsed < 4500) {
          setVisual(6 + Math.min(30, (elapsed / 4500) * 30), 'Connecting…', 'player.loading.connecting');
          return;
        }
        if (elapsed < 9000) {
          setVisual(36 + Math.min(10, ((elapsed - 4500) / 4500) * 10), 'Loading profile…', 'player.loading.profile');
          return;
        }
        var creep = 46 + Math.min(6, ((elapsed - 9000) / 6000) * 6);
        setVisual(creep, 'Loading profile…', 'player.loading.profile');
      }, 100);
    })();`);
}

function renderPlayerLoadingCard(name, realmSlug, { showProgress = false, mascot = false } = {}) {
  const avatarUrl = playerAvatarPublicPath(name, realmSlug);
  return `
    <div class="player-loading-shimmer-card">
      <div class="player-loading-shimmer-head">
        ${renderShimmerAvatarHtml(avatarUrl)}
        <div class="player-loading-shimmer-meta">
          <p class="player-loading-shimmer-name">${escapeHtml(name)}</p>
          <p class="player-loading-shimmer-realm">${escapeHtml(realmSlug)}</p>
        </div>
        ${mascot ? '<piix-sprite class="player-loading-mascot" name="wizard" size="40" look="wander" aria-hidden="true"></piix-sprite>' : ''}
      </div>
      ${renderPlayerLoadingScriptLog(name, realmSlug)}
      ${showProgress ? renderPlayerLoadingProgressBar() : ''}
    </div>`;
}

const WATCHLIST_ADD_LOADING_OVERLAY_CSS = `
  #watchlist-add-loading {
    position: fixed;
    inset: 0;
    z-index: 9999;
    background: #0a0a0a;
  }
  #watchlist-add-loading[hidden] { display: none !important; }
`;

const WATCHLIST_ADD_LOADING_CSS = `${PLAYER_LOADING_BASE_CSS}${VARIANT_CSS}${WATCHLIST_ADD_LOADING_OVERLAY_CSS}`;

function renderWatchlistLoadingScriptLog(name, realmSlug) {
  const n = escapeHtml(name);
  const r = escapeHtml(realmSlug);
  const cmdName = escapeHtml(String(name).toLowerCase());
  return `
      <div class="player-loading-script-log" aria-live="polite">
        <p class="player-loading-script-line player-loading-script-line--d1"><span class="player-loading-script-prompt">$</span> <span class="player-loading-script-cmd player-loading-script-cmd--full">fetch rio --char=${cmdName} --realm=${r}</span><span class="player-loading-script-cmd player-loading-script-cmd--short">fetch rio profile…</span></p>
        <p class="player-loading-script-line player-loading-script-line--d2"><span class="player-loading-script-ok">✓</span> profile <span class="player-loading-script-dim">${escapeHtml(LOADING_SEASON)}</span> · ${n}</p>
        <p class="player-loading-script-line player-loading-script-line--d3"><span class="player-loading-script-dim">→</span> adding to your watchlist…</p>
        <p class="player-loading-script-line player-loading-script-line--d4"><span class="player-loading-script-dim">→</span> fetching recent keys…<span class="player-loading-script-cursor"></span></p>
      </div>`;
}

function renderWatchlistAddLoadingOverlay() {
  return `
  <div id="watchlist-add-loading" class="player-loading-screen player-loading-screen--shimmer" role="status" aria-live="polite" aria-busy="true" hidden>
    <div class="player-loading-shimmer-card">
      <div class="player-loading-shimmer-head">
        <div id="watchlist-loading-avatar"></div>
        <div class="player-loading-shimmer-meta">
          <p id="watchlist-loading-name" class="player-loading-shimmer-name"></p>
          <p id="watchlist-loading-realm" class="player-loading-shimmer-realm"></p>
        </div>
      </div>
      <div id="watchlist-loading-log"></div>
    </div>
  </div>`;
}

function renderDemoNav(activeVariant) {
  const tabs = Object.entries(VARIANTS).map(([id, v]) => {
    const active = Number(id) === activeVariant ? ' is-active' : '';
    return `<a href="/${v.slug}" class="player-loading-demo-tab${active}">${id}. ${escapeHtml(v.title)}</a>`;
  }).join('');
  const current = VARIANTS[activeVariant] || VARIANTS[1];
  return `
    <nav class="player-loading-demo-nav" aria-label="Loading visual demos">
      <div class="player-loading-demo-nav-inner">
        <p class="player-loading-demo-label"><a href="/cloche" style="color:#71717a;text-decoration:none;margin-right:0.5rem;">← Hub</a> · Concept <strong>${escapeHtml(current.title)}</strong> · ${escapeHtml(current.subtitle)}</p>
        <div class="player-loading-demo-tabs">${tabs}</div>
      </div>
    </nav>`;
}

function renderDemoScript(variant, cspNonce = '') {
  if (variant === 2 || variant === 8) return '';
  if (variant === 6) return inlineScript(cspNonce, DEMO_TIMELINE_SCRIPT);
  if (variant === 7) return inlineScript(cspNonce, DEMO_TYPEWRITER_SCRIPT);
  if (variant === 11) return inlineScript(cspNonce, DEMO_KEY_RUSH_SCRIPT);
  if (variant === 12) {
    return inlineScript(cspNonce, DEMO_TIPS_SCRIPT) + inlineScript(cspNonce, DEMO_STATUS_SCRIPT);
  }
  if (variant === 13) return inlineScript(cspNonce, DEMO_DICE_SCRIPT);
  return inlineScript(cspNonce, DEMO_STATUS_SCRIPT);
}

function renderClocheTag(tag) {
  const cls = tag === 'prod' ? ' cloche-tag--prod' : tag === 'jeu' ? ' cloche-tag--jeu' : '';
  return `<span class="cloche-tag${cls}">${escapeHtml(tag)}</span>`;
}

function renderClocheHubPage() {
  const cards = Object.entries(VARIANTS).map(([id, v]) => {
    const prod = (v.tags || []).includes('prod') ? ' is-prod' : '';
    const tags = (v.tags || []).map(renderClocheTag).join('');
    return `<a href="/${v.slug}" class="cloche-card${prod}">
      <div class="cloche-card__top">
        <span class="cloche-card__num">#${id}</span>
        <span class="cloche-card__tags">${tags}</span>
      </div>
      <h2 class="cloche-card__title">${escapeHtml(v.title)}</h2>
      <p class="cloche-card__desc">${escapeHtml(v.subtitle)}</p>
    </a>`;
  }).join('');

  return `<!doctype html>
<html lang="fr" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${FAVICON_LINK}
  <title>Écrans de chargement /player · guez.io</title>
  <style>${DEMO_SHARED_CSS}${HUB_CSS}</style>
</head>
<body>
  <a href="/" class="demo-brand">guez.io</a>
  <main class="cloche-page">
    <p class="cloche-eyebrow">Preview interne · guezio only</p>
    <h1 class="cloche-title">Écrans d'attente /player</h1>
    <p class="cloche-lead">
      13 concepts pour occuper l'utilisateur pendant le chargement du profil
      (<strong>Raider.io → guez.io → Warcraft Logs</strong>).
      La prod utilise aujourd'hui <strong>Shimmer (#8)</strong> avec barre de progression.
      Clique une carte pour voir la démo animée — barre de navigation en bas pour comparer.
    </p>
    <div class="cloche-grid">${cards}</div>
    <section class="cloche-section">
      <h2 class="cloche-section__title">Pas de log · colonnes timed keys</h2>
      <p class="cloche-section__lead">
        Comparatif de styles pour «&nbsp;Pas de log · +N&nbsp;» quand il n’y a pas de report WCL sur une clé.
        Tableaux fictifs (MT / SEAT / ARAK) — la ligne SEAT +22 est celle sans log.
      </p>
      <a href="/cloche-no-log" class="cloche-section__cta">Voir les ${NO_LOG_PROPOSALS.length} propositions →</a>
    </section>
    <section class="cloche-section">
      <h2 class="cloche-section__title">Twitch · Marquee / List</h2>
      <p class="cloche-section__lead">
        20 propositions de toggle rectangulaire pour le mode d’affichage live (bandeau vs liste).
        Interactive — clique pour tester l’état actif.
      </p>
      <a href="/cloche/twitch-view" class="cloche-section__cta">Voir les 20 propositions →</a>
    </section>
    <section class="cloche-section">
      <h2 class="cloche-section__title">Twitch · VIP au-dessus du marquee</h2>
      <p class="cloche-section__lead">
        10 propositions pour mettre en avant des contributeurs VIP dans l’espace
        vide entre les specs et le marquee, uniquement quand ils streament. Ils restent aussi dans le bandeau.
      </p>
      <a href="/cloche/vip-streamers" class="cloche-section__cta">Voir les 10 propositions →</a>
    </section>
    <section class="cloche-section">
      <h2 class="cloche-section__title">Twitch · extension pub guez.io</h2>
      <p class="cloche-section__lead">
        Encadrés simples (318 px, taille d’un panel Twitch) pour faire de la pub au site.
        Pas d’API, le widget ranks n’est pas modifié.
      </p>
      <a href="/cloche/twitch-promo" class="cloche-section__cta">Voir les propositions →</a>
      <a href="/cloche/twitch-ext" class="cloche-section__cta">Push Twitch →</a>
    </section>
    <section class="cloche-section">
      <h2 class="cloche-section__title">News · couleurs Pinned News</h2>
      <p class="cloche-section__lead">
        10 teintes pour le bandeau d’articles épinglés en haut de /news, à comparer
        à côté des onglets violets Toutes / Live / PTR.
      </p>
      <a href="/cloche/news-pinned" class="cloche-section__cta">Voir les 10 propositions →</a>
    </section>
    <section class="cloche-section">
      <h2 class="cloche-section__title">LFG · couleur badge I AM RESI</h2>
      <p class="cloche-section__lead">
        10 teintes pour le badge de résilience actuelle sur /lfg, à comparer à côté
        des étiquettes PUSH / Boost (zinc).
      </p>
      <a href="/cloche/lfg-resi" class="cloche-section__cta">Voir les 10 propositions →</a>
    </section>

    <p class="cloche-foot">
      Ces pages simulent l'attente avec le perso démo <strong>${escapeHtml(DEMO_NAME)}</strong> (${escapeHtml(DEMO_REALM)}).
      Aucune route réelle /player n'est appelée.
    </p>
  </main>
</body>
</html>`;
}

function renderPlayerLoadingDemoPage(variant, cspNonce = '') {
  const v = VARIANTS[variant] || VARIANTS[1];
  return `<!doctype html>
<html lang="en" class="dark">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  ${FAVICON_LINK}
  <title>${escapeHtml(v.title)} loading demo guez.io</title>
  <style>${DEMO_SHARED_CSS}${DEMO_VARIANT_CSS}${variant === 8 ? VARIANT_CSS : ''}</style>
</head>
<body style="padding-bottom:5.5rem;">
  ${renderDemoScreen(variant, DEMO_NAME, DEMO_REALM)}
  ${renderDemoNav(variant)}
  ${renderDemoScript(variant, cspNonce)}
</body>
</html>`;
}

function registerPlayerLoadingDemos(app, { requireAuth, db } = {}) {
  const previewGate = [featureGate('internal_demos')];

  app.get('/cloche', ...previewGate, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.send(renderClocheHubPage());
  });

  app.get('/cloche-no-log', ...previewGate, (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.send(renderClocheNoLogPage());
  });

  Object.keys(VARIANTS).forEach((id) => {
    const variant = Number(id);
    const { slug } = VARIANTS[variant];
    app.get(`/${slug}`, ...previewGate, (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.send(renderPlayerLoadingDemoPage(variant, res.locals.cspNonce));
    });
  });
}

module.exports = {
  PLAYER_LOADING_BASE_CSS,
  VARIANT_CSS,
  VARIANTS,
  WATCHLIST_ADD_LOADING_CSS,
  renderPlayerLoadingCard,
  renderPlayerLoadingProgressBar,
  renderPlayerLoadingEarlyProgressScript,
  renderWatchlistLoadingScriptLog,
  renderWatchlistAddLoadingOverlay,
  registerPlayerLoadingDemos
};