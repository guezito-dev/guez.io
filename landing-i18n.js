(function () {
  const I18N = {
    en: {
      'meta.title': 'guez.io | French Mythic+ tools for competitive players',
      'meta.description': 'French Mythic+ leaderboards on EU realms, private watchlist, favorites tracking, player profiles, and since-last-visit summaries. Free account.',
      'nav.features': 'Features',
      'nav.demos': 'Demos',
      'nav.leaderboard': 'Leaderboard',
      'nav.login': 'Log in',
      'nav.signup': 'Sign up',
      'hero.eyebrow': 'French Mythic+ • Season MN-1',
      'hero.title': 'Track FR rankings.<br><span class="text-zinc-400">Watch your roster.</span><br><span class="text-emerald-400/90">Never miss a rank up.</span>',
      'hero.desc': 'guez.io combines hourly French leaderboards for 13 meta specs, a live Twitch panel (marquee or list), EU cutoff tracking, a private character watchlist, favorite-player tracking, and rich player profile pages, built for the competitive M+ community.',
      'hero.cta.leaderboards': 'Open leaderboards',
      'hero.cta.account': 'Create free account',
      'hero.stat.boards': 'spec boards',
      'hero.stat.refresh': 'refresh cycle',
      'hero.stat.free': 'watchlist & favorites',
      'hero.demo.url': 'guez.io / French Mythic+ leaderboards',
      'hero.demo.cols': 'Regional Rank • EU Rank • Score • Daily gain',
      'hero.demo.since': 'Since your last visit',
      'hero.demo.since.rank': 'Rank ups: Player +2 ranks (#18 to #16)',
      'hero.demo.since.fav': 'Favorites: Player Two +12.4 pts',
      'hero.demo.chip.fav': 'Favorites bar',
      'hero.demo.chip.filter': 'Show favorites only',
      'hero.demo.keys.title': 'Recent Keys, Watchlist',
      'hero.demo.keys.footer': 'Private • Refreshed every 15 min • Raider.io links',
      'marquee.specs': '<span>Druid Guardian</span><span class="marquee-sep">/</span><span>Monk Mistweaver</span><span class="marquee-sep">/</span><span>DH Devourer</span><span class="marquee-sep">/</span><span>DK Unholy</span><span class="marquee-sep">/</span><span>Evoker Aug</span><span class="marquee-sep">/</span><span>Monk Brewmaster</span><span class="marquee-sep">/</span><span>Shaman Resto</span><span class="marquee-sep">/</span><span>Warrior</span><span class="marquee-sep">/</span><span>Druid Feral</span><span class="marquee-sep">/</span><span>Rogue</span><span class="marquee-sep">/</span><span>Hunter</span><span class="marquee-sep">/</span><span>Paladin Ret</span><span class="marquee-sep">/</span><span>Warlock Demo</span><span class="marquee-sep">/</span><span>Druid Guardian</span><span class="marquee-sep">/</span><span>Monk Mistweaver</span><span class="marquee-sep">/</span><span>DH Devourer</span><span class="marquee-sep">/</span><span>DK Unholy</span><span class="marquee-sep">/</span><span>Evoker Aug</span><span class="marquee-sep">/</span><span>Monk Brewmaster</span><span class="marquee-sep">/</span><span>Shaman Resto</span><span class="marquee-sep">/</span><span>Warrior</span><span class="marquee-sep">/</span><span>Druid Feral</span><span class="marquee-sep">/</span><span>Rogue</span><span class="marquee-sep">/</span><span>Hunter</span><span class="marquee-sep">/</span><span>Paladin Ret</span><span class="marquee-sep">/</span><span>Warlock Demo</span><span class="marquee-sep">/</span>',
      'features.title': 'Everything in one place',
      'features.subtitle': 'Public leaderboards for the community. Private tools when you sign up.',
      'features.1.title': 'FR leaderboards',
      'features.1.desc': 'Up to top 100 players across 13 specs on French servers. Regional & EU rank, Rio score colors, live Twitch marquee/list, daily score gains, rank-up badges.',
      'features.1b.title': 'Player lookup',
      'features.1b.desc': 'Search any tracked FR player, even outside the top 100, and see their full guez.io rank, gap to #100, and distance to the top 1% and 0.1% EU cutoffs.',
      'features.2.title': 'Progress tab',
      'features.2.desc': "Top Rank Gains and Top Point Gains since the 8am reset. Spot who's climbing fast.",
      'features.3.title': 'Favorites',
      'features.3.desc': 'Star up to 20 players per account. Filter the board to favorites only. Per-board favorite buttons on player pages.',
      'features.4.title': 'Since your last visit',
      'features.4.desc': 'Summary of favorite score/rank changes and new watchlist keys since your previous session. Dismissible until the next rank up.',
      'features.5.title': 'Private watchlist',
      'features.5.desc': "Track any EU character's timed keys (last 20 days). Filter by character. Rio & WCL links per run. Refreshed every 15 minutes.",
      'features.6.title': 'Player profiles',
      'features.6.desc': 'Dedicated <code class="text-emerald-400/80">/player</code> pages with M+ score, guez.io board ranks, recent keys, Rio & WCL, linked from every leaderboard name.',
      'features.roadmap': 'New features are coming soon',
      'demo1.tag': 'Public',
      'demo1.title': 'Hourly FR leaderboards',
      'demo1.desc': 'Switch between 13 spec boards with a single click. Search players, compare regional vs EU rank, and open player profiles from every row.',
      'demo1.li1': 'Rank-up badge (+N) and row highlight',
      'demo1.li2': 'Rio score tier colors',
      'demo1.li3': 'Mobile-friendly card layout',
      'demo1.preview': 'Top Point Gains',
      'demo1.live': 'Preview',
      'demo2.tag': 'Account',
      'demo2.title': 'Your private watchlist',
      'demo2.desc': 'Add any Raider.io character (name + realm slug). See recent timed keys in the same format as the public boards. Onboarding guides you through profile setup after your first character.',
      'demo2.cta': 'Start your watchlist',
      'demo2.watchlist': 'Watchlist',
      'demo2.filter.all': 'All',
      'demo3.tag': 'Profiles',
      'demo3.title': 'Player pages & your account',
      'demo3.desc': 'Every leaderboard name links to a rich player page. Your account gets an avatar in the header, optional social links (X, Discord, Twitch), and password recovery email.',
      'demo3.score': 'M+ SCORE',
      'demo3.recent': 'Recent timed keys',
      'demo.table.dungeon': 'Dungeon',
      'demo.table.time': 'Time',
      'demo.table.left': 'Left',
      'cta.eyebrow': 'Get started',
      'cta.title': 'Ready to track your scene?',
      'cta.desc': 'Free account, username and password only. Build your watchlist, star your rivals, and get a summary every time you return.',
      'cta.register': 'Create account',
      'cta.browse': 'Browse leaderboards',
      'footer.tagline': 'French Mythic+ leaderboards for 13 specs • Hourly updates',
      'footer.leaderboard': 'Leaderboard',
      'footer.watchlist': 'Watchlist',
      'footer.signup': 'Sign up'
    },
    fr: {
      'meta.title': 'guez.io | Outils Mythic+ français pour joueurs compétitifs',
      'meta.description': 'Classements Mythic+ français, watchlist privée, suivi des favoris, pages joueur et résumé depuis ta dernière visite. Compte gratuit.',
      'nav.features': 'Fonctionnalités',
      'nav.demos': 'Aperçus',
      'nav.leaderboard': 'Classements',
      'nav.login': 'Connexion',
      'nav.signup': 'Inscription gratuite',
      'hero.eyebrow': 'Mythic+ français • Saison MN-1',
      'hero.title': 'Suis les classements FR.<br><span class="text-zinc-400">Surveille ton roster.</span><br><span class="text-emerald-400/90">Ne rate aucune montée.</span>',
      'hero.desc': 'guez.io combine des classements français horaires pour 13 spés meta, une watchlist privée, le suivi de tes favoris et des pages joueur détaillées, pensés pour la scène M+ compétitive.',
      'hero.cta.leaderboards': 'Voir les classements',
      'hero.cta.account': 'Créer un compte gratuit',
      'hero.stat.boards': 'classements par spé',
      'hero.stat.refresh': 'cycle de refresh',
      'hero.stat.free': 'watchlist & favoris',
      'hero.demo.url': 'guez.io / Classements Mythic+ français',
      'hero.demo.cols': 'Rang FR • Rang EU • Score • Gain 24h',
      'hero.demo.since': 'Depuis ta dernière visite',
      'hero.demo.since.rank': 'Montées : Joueur +2 rangs (#18 → #16)',
      'hero.demo.since.fav': 'Favoris : Joueur Two +12,4 pts',
      'hero.demo.chip.fav': 'Barre favoris',
      'hero.demo.chip.filter': 'Favoris uniquement',
      'hero.demo.keys.title': 'Clés récentes, Watchlist',
      'hero.demo.keys.footer': 'Privé • Refresh toutes les 15 min • Liens Raider.io',
      'marquee.specs': '<span>Gardien druidique</span><span class="marquee-sep">/</span><span>Moine MW</span><span class="marquee-sep">/</span><span>DH Dévoreur</span><span class="marquee-sep">/</span><span>DK Impie</span><span class="marquee-sep">/</span><span>Évocateur Aug</span><span class="marquee-sep">/</span><span>Moine Brasseur</span><span class="marquee-sep">/</span><span>Chaman Resto</span><span class="marquee-sep">/</span><span>Guerrier</span><span class="marquee-sep">/</span><span>Druide Féral</span><span class="marquee-sep">/</span><span>Voleur</span><span class="marquee-sep">/</span><span>Chasseur</span><span class="marquee-sep">/</span><span>Paladin Rét</span><span class="marquee-sep">/</span><span>Gardien druidique</span><span class="marquee-sep">/</span><span>Moine MW</span><span class="marquee-sep">/</span><span>DH Dévoreur</span><span class="marquee-sep">/</span><span>DK Impie</span><span class="marquee-sep">/</span><span>Évocateur Aug</span><span class="marquee-sep">/</span><span>Moine Brasseur</span><span class="marquee-sep">/</span><span>Chaman Resto</span><span class="marquee-sep">/</span><span>Guerrier</span><span class="marquee-sep">/</span><span>Druide Féral</span><span class="marquee-sep">/</span><span>Voleur</span><span class="marquee-sep">/</span><span>Chasseur</span><span class="marquee-sep">/</span><span>Paladin Rét</span><span class="marquee-sep">/</span>',
      'features.title': 'Tout au même endroit',
      'features.subtitle': 'Classements publics pour la communauté. Outils privés une fois connecté.',
      'features.1.title': 'Classements FR',
      'features.1.desc': 'Jusqu\'au top 100 joueurs français sur 13 spés. Cinq boards sont complets ; les autres listent chaque joueur FR découvert via les rosters Raider.io. Rang FR & EU, couleurs de score Rio, gains 24h, mise en avant des montées.',
      'features.2.title': 'Onglet Progression',
      'features.2.desc': 'Top gains de rang et de points depuis le reset de 8h. Repère qui grimpe vite.',
      'features.3.title': 'Favoris',
      'features.3.desc': "Jusqu'à 20 favoris par compte. Filtre le classement sur tes favoris. Bouton favori par board sur les pages joueur.",
      'features.4.title': 'Depuis ta dernière visite',
      'features.4.desc': 'Résumé des changements de score/rang de tes favoris et des nouvelles clés watchlist. Fermable jusqu\'à la prochaine montée.',
      'features.5.title': 'Watchlist privée',
      'features.5.desc': 'Suis les clés timed de n\'importe quel perso EU (20 derniers jours). Filtre par personnage. Liens Rio & WCL par run. Refresh toutes les 15 min.',
      'features.6.title': 'Pages joueur',
      'features.6.desc': 'Pages <code class="text-emerald-400/80">/player</code> avec score M+, rangs guez.io, clés récentes, Rio & WCL, liées depuis chaque nom du classement.',
      'features.roadmap': 'De nouvelles fonctionnalités arrivent bientôt',
      'demo1.tag': 'Public',
      'demo1.title': 'Classements français horaires',
      'demo1.desc': 'Bascule entre 12 boards en un clic. Cherche un joueur, compare rang FR vs EU, ouvre Raider.io ou Warcraft Logs avec liens WCL par spé.',
      'demo1.li1': 'Badge de montée (+N) et ligne mise en avant',
      'demo1.li2': 'Couleurs de paliers de score Rio',
      'demo1.li3': 'Cartes adaptées au mobile',
      'demo1.preview': 'Top gains de points',
      'demo1.live': 'Aperçu',
      'demo2.tag': 'Compte',
      'demo2.title': 'Ta watchlist privée',
      'demo2.desc': 'Ajoute n\'importe quel perso Raider.io (nom + slug royaume). Vois les clés timed récentes comme sur les boards publics. Onboarding après ton premier perso.',
      'demo2.cta': 'Démarrer ta watchlist',
      'demo2.watchlist': 'Watchlist',
      'demo2.filter.all': 'Tous',
      'demo3.tag': 'Profils',
      'demo3.title': 'Pages joueur & ton compte',
      'demo3.desc': 'Chaque nom du classement mène à une page joueur complète. Avatar dans le header, liens sociaux (X, Discord, Twitch) et récupération de mot de passe.',
      'demo3.score': 'SCORE M+',
      'demo3.recent': 'Clés timed récentes',
      'demo.table.dungeon': 'Donjon',
      'demo.table.time': 'Temps',
      'demo.table.left': 'Restant',
      'cta.eyebrow': 'Commencer',
      'cta.title': 'Prêt à suivre ta scène ?',
      'cta.desc': 'Compte gratuit, identifiant et mot de passe seulement. Construis ta watchlist, suis tes rivaux et reçois un résumé à chaque retour.',
      'cta.register': 'Créer un compte',
      'cta.browse': 'Parcourir les classements',
      'footer.tagline': 'Classements Mythic+ français pour 13 spés • Mise à jour horaire',
      'footer.leaderboard': 'Classements',
      'footer.watchlist': 'Watchlist',
      'footer.signup': 'Inscription'
    }
  };

  function detectLandingLang() {
    return 'en';
  }

  function applyLandingI18n(lang) {
    const t = I18N[lang] || I18N.en;
    document.documentElement.lang = lang;

    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc && t['meta.description']) metaDesc.setAttribute('content', t['meta.description']);
    if (t['meta.title']) document.title = t['meta.title'];

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.dataset.i18n;
      if (t[key] != null) el.textContent = t[key];
    });

    document.querySelectorAll('[data-i18n-html]').forEach((el) => {
      const key = el.dataset.i18nHtml;
      if (t[key] != null) el.innerHTML = t[key];
    });

    document.documentElement.classList.add('i18n-ready');
  }

  window.guezLandingLang = detectLandingLang();
  applyLandingI18n(window.guezLandingLang);
})();