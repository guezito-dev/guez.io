/**
 * Admin memo: idée $GUEZ / Robinhood Chain / rewards joueurs guez.io
 * Page lecture seule — pas d’actions on-chain ici.
 */

const WEB3_ADMIN_CSS = `
  .admin-web3-hero {
    margin: 0 0 1.25rem;
    padding: 1rem 1.1rem;
    border: 1px solid #27272a;
    background: linear-gradient(135deg, rgba(16,185,129,0.08), rgba(24,24,27,0.9) 45%, rgba(99,102,241,0.06));
  }
  .admin-web3-hero h1 {
    margin: 0 0 0.35rem;
    font-size: 1.35rem;
    font-weight: 700;
    color: #f4f4f5;
  }
  .admin-web3-hero p {
    margin: 0;
    color: #a1a1aa;
    font-size: 0.875rem;
    line-height: 1.55;
    max-width: 52rem;
  }
  .admin-web3-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 0.4rem;
    margin-top: 0.85rem;
  }
  .admin-web3-pill {
    display: inline-flex;
    align-items: center;
    font-size: 0.65rem;
    font-weight: 700;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    padding: 0.2rem 0.5rem;
    border: 1px solid #3f3f46;
    color: #d4d4d8;
  }
  .admin-web3-pill--ok { border-color: rgba(52,211,153,0.45); color: #6ee7b7; }
  .admin-web3-pill--warn { border-color: rgba(245,158,11,0.5); color: #fbbf24; }
  .admin-web3-pill--hot { border-color: rgba(239,68,68,0.5); color: #fca5a5; }
  .admin-web3-pill--info { border-color: rgba(129,140,248,0.5); color: #a5b4fc; }
  .admin-web3-prose {
    color: #d4d4d8;
    font-size: 0.875rem;
    line-height: 1.6;
  }
  .admin-web3-prose p { margin: 0 0 0.75rem; }
  .admin-web3-prose ul, .admin-web3-prose ol {
    margin: 0 0 0.85rem;
    padding-left: 1.15rem;
  }
  .admin-web3-prose li { margin: 0.25rem 0; }
  .admin-web3-prose strong { color: #f4f4f5; font-weight: 650; }
  .admin-web3-prose code {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.78em;
    color: #6ee7b7;
    background: #09090b;
    border: 1px solid #27272a;
    padding: 0.05rem 0.3rem;
  }
  .admin-web3-grid {
    display: grid;
    gap: 0.75rem;
    grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
    margin: 0.5rem 0 1rem;
  }
  .admin-web3-card {
    border: 1px solid #27272a;
    background: #09090b;
    padding: 0.75rem 0.85rem;
  }
  .admin-web3-card__k {
    font-size: 0.65rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #71717a;
    font-weight: 650;
  }
  .admin-web3-card__v {
    margin-top: 0.25rem;
    font-size: 1.15rem;
    font-weight: 700;
    color: #f4f4f5;
  }
  .admin-web3-card__h {
    margin-top: 0.2rem;
    font-size: 0.75rem;
    color: #a1a1aa;
    line-height: 1.4;
  }
  .admin-web3-table {
    width: 100%;
    font-size: 0.8125rem;
    margin: 0.5rem 0 1rem;
  }
  .admin-web3-table th {
    font-size: 0.65rem;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #a1a1aa;
    font-weight: 650;
    text-align: left;
    padding: 0.45rem 0.5rem;
    border-bottom: 1px solid #27272a;
  }
  .admin-web3-table td {
    padding: 0.55rem 0.5rem;
    border-bottom: 1px solid #18181b;
    vertical-align: top;
    color: #d4d4d8;
  }
  .admin-web3-table tr:last-child td { border-bottom: 0; }
  .admin-web3-callout {
    border: 1px solid #3f3f46;
    border-left: 3px solid #f59e0b;
    background: rgba(245,158,11,0.06);
    padding: 0.75rem 0.9rem;
    margin: 0.75rem 0 1rem;
    font-size: 0.8125rem;
    color: #e4e4e7;
    line-height: 1.55;
  }
  .admin-web3-callout--hot {
    border-left-color: #ef4444;
    background: rgba(239,68,68,0.06);
  }
  .admin-web3-callout--ok {
    border-left-color: #10b981;
    background: rgba(16,185,129,0.06);
  }
  .admin-web3-callout--info {
    border-left-color: #818cf8;
    background: rgba(129,140,248,0.06);
  }
  .admin-web3-steps {
    counter-reset: w3step;
    list-style: none;
    margin: 0.5rem 0 0;
    padding: 0;
  }
  .admin-web3-steps li {
    counter-increment: w3step;
    position: relative;
    padding: 0.65rem 0.75rem 0.65rem 2.6rem;
    border: 1px solid #27272a;
    background: #09090b;
    margin-bottom: 0.45rem;
    font-size: 0.8125rem;
    color: #d4d4d8;
    line-height: 1.5;
  }
  .admin-web3-steps li::before {
    content: counter(w3step);
    position: absolute;
    left: 0.65rem;
    top: 0.65rem;
    width: 1.35rem;
    height: 1.35rem;
    border: 1px solid rgba(52,211,153,0.45);
    color: #6ee7b7;
    font-size: 0.7rem;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .admin-web3-flow {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.72rem;
    line-height: 1.55;
    color: #a1a1aa;
    background: #09090b;
    border: 1px solid #27272a;
    padding: 0.85rem 1rem;
    overflow-x: auto;
    white-space: pre;
    margin: 0.5rem 0 0;
  }
`;

function section(id, title, bodyHtml, opts = {}) {
  const { subtitle = '', defaultOpen = true } = opts;
  const openVal = defaultOpen ? '1' : '0';
  const expanded = defaultOpen ? 'true' : 'false';
  const bodyHiddenAttr = defaultOpen ? '' : ' hidden';
  return `<section class="admin-section" id="${id}" data-admin-section="${id}" data-open="${openVal}">
    <div class="admin-section__head flex flex-wrap items-center justify-between gap-3">
      <button type="button" class="admin-section__toggle flex items-center gap-2.5 text-left min-w-0 flex-1" data-admin-section-toggle aria-expanded="${expanded}">
        <span class="admin-section__chevron text-zinc-500 text-[0.65rem] leading-none" aria-hidden="true">▼</span>
        <span class="min-w-0">
          <span class="admin-section__title text-lg font-semibold text-zinc-100">${title}</span>
          ${subtitle ? `<span class="admin-section__subtitle block text-sm text-zinc-500 mt-0.5 font-normal">${subtitle}</span>` : ''}
        </span>
      </button>
    </div>
    <div class="admin-section__body"${bodyHiddenAttr}>
      <div class="admin-web3-prose">${bodyHtml}</div>
    </div>
  </section>`;
}

function renderAdminWeb3Body() {
  return `
    <div class="admin-web3-hero">
      <h1>$GUEZ · memo Web3</h1>
      <p>
        Synthèse de l’idée « token sur Robinhood Chain + taxe trading → airdrop stablecoins
        aux joueurs FR guez.io selon la perf », avec Privy pour l’UX. Memo interne admin —
        <strong>pas un feu vert juridique</strong>, pas un whitepaper public.
      </p>
      <div class="admin-web3-meta">
        <span class="admin-web3-pill admin-web3-pill--info">Statut · idée / exploration</span>
        <span class="admin-web3-pill admin-web3-pill--ok">Tech · faisable</span>
        <span class="admin-web3-pill admin-web3-pill--warn">Légal UE · à valider</span>
        <span class="admin-web3-pill admin-web3-pill--hot">Éco token · fragile</span>
        <span class="admin-web3-pill">Maj · session Grok</span>
      </div>
    </div>

    ${section('web3-concept', '1. Concept', `
      <p>
        Aujourd’hui sur guez.io, les joueurs FR pushent en Mythic+ pour le classement / la gloire,
        paient un abo mensuel, et n’ont quasiment aucune entrée d’argent en contrepartie du temps
        investi (hors MDI / gains compétitifs rares).
      </p>
      <p>
        L’idée : créer un token <code>$GUEZ</code> sur <strong>Robinhood Chain</strong> (L2 EVM,
        hype retail / memecoins), avec une <strong>taxe à l’achat et à la vente</strong>. Une part
        de cette taxe finance des <strong>airdrops en stablecoin</strong> vers les joueurs guez.io
        selon la performance (hors client WoW). Les comptes non-crypto passent par
        <strong>Privy</strong> (wallet embarqué lié au compte guez.io).
      </p>
      <div class="admin-web3-grid">
        <div class="admin-web3-card">
          <div class="admin-web3-card__k">Chaîne</div>
          <div class="admin-web3-card__v">Robinhood Chain</div>
          <div class="admin-web3-card__h">L2 Ethereum (Arbitrum Orbit), permissionless</div>
        </div>
        <div class="admin-web3-card">
          <div class="admin-web3-card__k">Token</div>
          <div class="admin-web3-card__v">$GUEZ</div>
          <div class="admin-web3-card__h">Tax token + communauté guez.io</div>
        </div>
        <div class="admin-web3-card">
          <div class="admin-web3-card__k">UX joueurs</div>
          <div class="admin-web3-card__v">Privy</div>
          <div class="admin-web3-card__h">Login simple, wallet lié au compte</div>
        </div>
        <div class="admin-web3-card">
          <div class="admin-web3-card__k">Reward</div>
          <div class="admin-web3-card__v">Stablecoin</div>
          <div class="admin-web3-card__h">Airdrop hors jeu, critère = perf guez.io</div>
        </div>
      </div>
    `)}

    ${section('web3-tax', '2. Split de taxe proposé', `
      <p>
        Hypothèse actuelle : <strong>5&nbsp;%</strong> de taxe sur les trades (à confirmer si
        5&nbsp;% buy <em>et</em> 5&nbsp;% sell = 10&nbsp;% round-trip, ou 5&nbsp;% total).
        Répartition cible des 5 points :
      </p>
      <table class="admin-web3-table">
        <thead>
          <tr>
            <th>Part</th>
            <th>%</th>
            <th>Usage</th>
            <th>Commentaire</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><strong>Fondateur / ops</strong></td>
            <td>1&nbsp;%</td>
            <td>Rémunération + run du projet</td>
            <td>OK si société / fiscalité propres</td>
          </tr>
          <tr>
            <td><strong>Holders $GUEZ</strong></td>
            <td>2&nbsp;%</td>
            <td>Reward / reflection holders</td>
            <td class="text-amber-300">Point le plus sensible MiCA / « investissement »</td>
          </tr>
          <tr>
            <td><strong>Joueurs guez.io</strong></td>
            <td>2&nbsp;%</td>
            <td>Airdrop stables selon perf</td>
            <td>Cœur de la promesse produit</td>
          </tr>
        </tbody>
      </table>
      <div class="admin-web3-callout">
        <strong>Friction :</strong> 5&nbsp;% de chaque côté (si buy+sell) = ~10&nbsp;% round-trip.
        C’est lourd pour un marché sain ; ça attire surtout le flip court terme.
        Préconisation : viser plutôt <strong>2–3&nbsp;% total</strong> si un jour on lance.
      </div>
      <p><strong>Flux argent (stables) :</strong></p>
      <pre class="admin-web3-flow">Trade $GUEZ
  → taxe prélevée (souvent en $GUEZ)
  → conversion / vente → USDC·USDG (pression vendeuse)
  → pool joueurs (2%) + ops (1%) + holders (2%)
  → airdrop stables → wallets Privy liés aux comptes guez.io</pre>
      <div class="admin-web3-callout admin-web3-callout--hot">
        <strong>Nœud économique :</strong> payer les joueurs en <em>stablecoin</em> implique de
        <strong>vendre du $GUEZ</strong> en continu. Plus tu « réussis » à récompenser, plus tu
        mets de pression vendeuse sur le token — sauf volume d’achat externe massif et durable
        (rare hors hype courte).
      </div>
    `, { defaultOpen: true })}

    ${section('web3-pros', '3. Points forts', `
      <ul>
        <li><strong>Problème réel</strong> : asymétrie effort M+ / zéro cash-out pour la majorité.</li>
        <li><strong>Ancrage communauté</strong> : perf mesurable sur guez.io (pas un meme 100&nbsp;% vide).</li>
        <li><strong>Privy</strong> : bon fit pour une audience FR peu crypto (wallet invisible).</li>
        <li><strong>Reward hors client</strong> : pas du RMT or/items in-game — plus propre que du gold selling.</li>
        <li><strong>Tech</strong> : token taxé + claims merkle / signatures off-chain = standard DeFi, faisable.</li>
        <li><strong>Robinhood Chain</strong> : distribution retail + activité DEX actuelle (fenêtre de hype).</li>
      </ul>
    `, { defaultOpen: true })}

    ${section('web3-risks', '4. Risques', `
      <h3 class="text-base font-semibold text-zinc-100 mb-2 mt-1">4.1 Légal (France / UE) — critique</h3>
      <p>
        Disclaimer : <strong>pas un avis d’avocat</strong>. Avant toute émission / promesse publique,
        consulter un avocat crypto (MiCA / AMF).
      </p>
      <ul>
        <li><strong>Yield holders (2&nbsp;%)</strong> : narrative « hold → touche une part des frais »
          rapproche le token d’un produit d’investissement / crypto-actif sous obligations MiCA.</li>
        <li><strong>Collecte de taxe (1&nbsp;% ops)</strong> : activité commerciale ; société, fiscalité,
          éventuel cadre CASP selon le rôle (custody Privy, distribution, etc.).</li>
        <li><strong>Rewards joueurs</strong> : imposables côté bénéficiaires ; KYC/AML possibles
          au-delà de seuils ; attention concours / conso si mal présenté.</li>
        <li><strong>Com non-initiés</strong> : Privy « simplifie » → responsabilité accrue si pertes
          (pub trompeuse, devoir d’info).</li>
      </ul>

      <h3 class="text-base font-semibold text-zinc-100 mb-2 mt-4">4.2 Blizzard / ToS — réduit, pas zéro</h3>
      <p>
        Ce n’est <strong>pas</strong> du RMT in-game. Blizzard n’a pas de prise directe sur les
        stables airdroppés. En revanche, lier une rémunération réelle à la <strong>performance
        WoW</strong> (keys / rank) peut encore être vu comme usage commercial du jeu
        (ToS / contests). Risque principal : bans / pression / image, pas saisie des fonds.
        Dire « Blizzard n’a rien à voir » = <strong>pari</strong>, pas garantie.
      </p>

      <h3 class="text-base font-semibold text-zinc-100 mb-2 mt-4">4.3 Économie &amp; produit</h3>
      <ul>
        <li>Historique play-to-earn : quand le token chute, la « paye » s’effondre → rage communauté.</li>
        <li>guez.io peut être perçu comme <em>farm à liquidité</em> plutôt que leaderboard FR.</li>
        <li>Hype Robinhood Chain memecoin = volatilité + association rugs / casino.</li>
        <li>Alignement fragile : ops + holders gagnent si ça trade ; joueurs « gagnent » si le prix / la conversion tient.</li>
      </ul>
    `, { defaultOpen: true })}

    ${section('web3-reco', '5. Préconisations', `
      <div class="admin-web3-callout admin-web3-callout--ok">
        <strong>Position actuelle :</strong> garder l’idée en <em>exploration</em>. Ne pas lancer
        de token public tant que légal + Blizzard + économie stables ne sont pas cadrés.
        Ne pas mixer le hype memecoin avec la marque guez.io sans garde-fous.
      </div>

      <h3 class="text-base font-semibold text-zinc-100 mb-2">Si l’objectif = vraiment récompenser les joueurs</h3>
      <ol>
        <li><strong>Priorité fiat / stables hors token spéculatif</strong> : prize pools de saison en €
          (sponsors, abo, cagnotte), règles claires, opt-in, plafonds, KYC au-delà d’un seuil.</li>
        <li><strong>Points de fidélité non tradables</strong> → mois d’abo, merch, places tournoi
          (zéro spéculation forcée pour les non-crypto).</li>
        <li>Si crypto un jour : token <strong>utilitaire strict</strong> (badge, vote cosmétique, accès outils)
          <strong>sans</strong> yield automatique holders, avec avis MiCA écrit.</li>
      </ol>

      <h3 class="text-base font-semibold text-zinc-100 mb-2 mt-4">Si on insiste sur $GUEZ + taxe</h3>
      <ul>
        <li><strong>Retirer ou fortement cadrer le 2&nbsp;% holders</strong> (c’est le plus toxique réglementairement).</li>
        <li>Baisser la taxe (ex. 2–3&nbsp;% total) ; documenter buy vs sell.</li>
        <li>Rewards joueurs = <strong>prize pool de saison</strong> (pas un salaire perpétuel indexé au volume).</li>
        <li>Treasury / multisig ; rémunération fondateur via société, pas « 1&nbsp;% magique » vendu comme revenu passif.</li>
        <li>Opt-in explicite ; guez.io jouable <strong>sans</strong> toucher au token.</li>
        <li>Audit contrat + liquidité réelle + plan de communication FR (risques, pas « on te paye pour push »).</li>
        <li>Memo avocat + relecture ToS Blizzard <strong>avant</strong> tout tweet / Discord public.</li>
      </ul>

      <h3 class="text-base font-semibold text-zinc-100 mb-2 mt-4">Privy / guez.io (si phase 2)</h3>
      <ul>
        <li>Lier wallet embedded ↔ <code>user_id</code> ; claims signés depuis le backend (perf leaderboard).</li>
        <li>Ne jamais exposer de seed aux joueurs « pour faire simple » sans éducation minimale.</li>
        <li>Séparer clairement UI : Leaderboard ≠ Casino token.</li>
      </ul>
    `, { defaultOpen: true })}

    ${section('web3-next', '6. Prochaines étapes suggérées', `
      <ol class="admin-web3-steps">
        <li><strong>Trancher l’objectif</strong> : hype / trésorerie / rewards joueurs durables — un seul Nord.</li>
        <li><strong>RDV avocat crypto FR</strong> avec ce memo + le split 1/2/2 + airdrop stables.</li>
        <li><strong>Lire ToS Blizzard</strong> sous l’angle « real-money rewards tied to game performance ».</li>
        <li><strong>Schéma de trésorerie</strong> : d’où vient la liquidité stables les 6 premiers mois (sans compter sur le volume taxé).</li>
        <li><strong>Prototype hors prod</strong> (testnet / paper) : Privy + faux claims perf — sans token public.</li>
        <li><strong>Alternative no-token</strong> : designer une season prize pool € sur guez.io (plus simple, plus aligné FR).</li>
      </ol>
    `, { defaultOpen: true })}

    ${section('web3-verdict', '7. Verdict en une phrase', `
      <div class="admin-web3-callout admin-web3-callout--info">
        L’intuition « rémunérer l’effort M+ FR » est bonne ; le véhicule
        « <code>$GUEZ</code> taxé 5&nbsp;% sur Robinhood Chain + 2&nbsp;% holders + airdrop stables via Privy »
        est <strong>techniquement jouable</strong>, <strong>juridiquement risqué en UE</strong>,
        <strong>économiquement fragile</strong> (vente permanente du token pour payer en stables),
        et <strong>non garanti face à Blizzard</strong> tant que la perf WoW reste le critère de paiement.
      </div>
      <p class="text-zinc-500 text-xs mb-0">
        Page interne <code>/admin/web3</code> · ne pas publier telle quelle · mettre à jour après avis legal.
      </p>
    `, { defaultOpen: true, subtitle: 'Synthèse' })}
  `;
}

module.exports = {
  WEB3_ADMIN_CSS,
  renderAdminWeb3Body
};
