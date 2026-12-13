(function () {
  var PM_MAX_LEN = 500;
  var PM_ASSET_VER = '20260728vaultlock2';
  var PM_EPHEMERAL_SECONDS = 10;
  var PM_HOLD_MIN_MS = 450;
  var PM_SLIDE_CANCEL_PX = 72;
  var PM_THREAD_POLL_MS = 3500;
  var PM_PRESENCE_MS = 25000;
  var PM_TYPING_PING_MS = 1800;
  var PM_SCROLLBAR_CSS = '.pm-modal__thread,.pm-modal__input{color-scheme:dark;scrollbar-width:thin;scrollbar-color:#27272a #09090b}'
    + '.pm-modal__thread::-webkit-scrollbar,.pm-modal__input::-webkit-scrollbar{width:10px}'
    + '.pm-modal__thread::-webkit-scrollbar-track,.pm-modal__input::-webkit-scrollbar-track{background:#09090b!important;border-radius:0!important}'
    + '.pm-modal__thread::-webkit-scrollbar-thumb,.pm-modal__input::-webkit-scrollbar-thumb{background-color:#18181b!important;background-image:none!important;border-radius:0!important;border:1px solid #3f3f46;transition:border-color .15s ease,background-color .15s ease,box-shadow .15s ease}'
    + '.pm-modal__thread::-webkit-scrollbar-thumb:hover,.pm-modal__input::-webkit-scrollbar-thumb:hover{background-color:#0a0a0a!important;border-color:rgb(var(--guez-accent-rgb) / .85)!important;box-shadow:0 0 0 1px rgb(var(--guez-accent-rgb) / .3),0 0 14px rgb(var(--guez-accent-rgb) / .35)!important}'
    + '.pm-modal__thread::-webkit-scrollbar-corner,.pm-modal__input::-webkit-scrollbar-corner{background:#09090b}';

  var PM_FORMAT_MARKERS = {
    bold: { prefix: '**', suffix: '**', placeholder: 'bold' },
    italic: { prefix: '*', suffix: '*', placeholder: 'italic' }
  };

  function splitEmojis(str) {
    var s = String(str || '');
    try {
      if (typeof Intl !== 'undefined' && Intl.Segmenter) {
        return Array.from(new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(s))
          .map(function (x) { return x.segment; })
          .filter(function (c) { return c && !/\s/.test(c); });
      }
    } catch (_) {}
    try {
      return s.match(/\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/gu) || [];
    } catch (__) {
      return Array.from(s);
    }
  }

  // Discord / iOS-style emoji categories (grapheme-safe via splitEmojis).
  var PM_EMOJI_CATEGORIES = [
    { id: 'people', icon: '😀', emojis: splitEmojis('😀😃😄😁😆😅🤣😂🙂🙃😉😊😇🥰😍🤩😘😗☺️😚😙🥲😋😛😜🤪😝🤑🤗🤭🤫🤔🤐🤨😐😑😶😏😒🙄😬🤥😌😔😪🤤😴😷🤒🤕🤢🤮🤧🥵🥶🥴😵🤯🤠🥳🥸😎🤓🧐😕😟🙁☹️😮😯😲😳🥺😦😧😨😰😥😢😭😱😖😣😞😓😩😫🥱😤😡😠🤬😈👿💀☠️💩🤡👹👺👻👽👾🤖🙈🙉🙊😺😸😹😻😼😽🙀😿😾') },
    { id: 'gestures', icon: '👍', emojis: splitEmojis('👋🤚🖐️✋🖖👌🤌🤏✌️🤞🤟🤘🤙👈👉👆🖕👇☝️👍👎✊👊🤛🤜👏🙌👐🤲🤝🙏💅💪🦾🦿🦵🦶👂🦻👃🧠👀👁️👅👄🫦🦷🦴👶👧🧒👦👩🧑👨👵🧓👴👱‍♀️👱‍♂️🧔👲👳‍♀️👳‍♂️🧕👮‍♀️👮‍♂️👷‍♀️👷‍♂️💂‍♀️💂‍♂️🕵️‍♀️🕵️‍♂️🥷🦸‍♀️🦸‍♂️🦹‍♀️🦹‍♂️🧙‍♀️🧙‍♂️🧚‍♀️🧚‍♂️🧛‍♀️🧛‍♂️🧜‍♀️🧜‍♂️🧝‍♀️🧝‍♂️🧞‍♀️🧞‍♂️🧟‍♀️🧟‍♂️💆‍♀️💆‍♂️💇‍♀️💇‍♂️🚶‍♀️🚶‍♂️🧍‍♀️🧍‍♂️🧎‍♀️🧎‍♂️🏃‍♀️🏃‍♂️💃🕺🕴️👯‍♀️👯‍♂️🧖‍♀️🧖‍♂️🧗‍♀️🧗‍♂️🧘‍♀️🧘‍♂️🛀🛌🧑‍🤝‍🧑👭👫👬💏💑👪🗣️👤👥🫂') },
    { id: 'nature', icon: '🐱', emojis: splitEmojis('🐶🐱🐭🐹🐰🦊🐻🐼🐻‍❄️🐨🐯🦁🐮🐷🐸🐵🐒🐔🐧🐦🐤🐣🐥🦆🦅🦉🦇🐺🐗🐴🦄🐝🪱🐛🦋🐌🐞🐜🪰🪲🪳🦟🦗🕷️🕸️🐢🐍🦎🦖🦕🐙🦑🦐🦞🦀🐡🐠🐟🐬🐳🐋🦈🦭🐊🐅🐆🦓🦍🦧🦣🐘🦛🦏🐪🐫🦒🦘🦬🐃🐂🐄🐎🐖🐏🐑🦙🐐🦌🐕🐩🦮🐕‍🦺🐈🐈‍⬛🪶🐓🦃🦤🦚🦜🦢🦩🕊️🐇🦝🦨🦡🦫🦦🦥🐁🐀🐿️🦔🐾🌵🎄🌲🌳🌴🪵🌱🌿☘️🍀🎍🪴🍃🍂🍁🍄🐚🪨🌾💐🌷🌹🥀🌺🌸🌼🌻🌞🌝🌛🌜🌚🌕🌖🌗🌘🌑🌒🌓🌔🌙⭐🌟✨⚡☄️💥🔥🌪️🌈☀️🌤️⛅🌦️☁️🌨️⛈️🌩️☔💧💦🌊🌫️🌬️🌀') },
    { id: 'food', icon: '🍕', emojis: splitEmojis('🍏🍎🍐🍊🍋🍌🍉🍇🍓🫐🍈🍒🍑🥭🍍🥥🥝🍅🍆🥑🥦🥬🥒🌶️🫑🌽🥕🫒🧄🧅🥔🍠🥐🥯🍞🥖🥨🧀🥚🍳🧈🥞🧇🥓🥩🍗🍖🌭🍔🍟🍕🫓🥪🥙🧆🌮🌯🫔🥗🥘🫕🥫🍝🍜🍲🍛🍣🍱🥟🦪🍤🍙🍚🍘🍥🥠🥮🍢🍡🍧🍨🍦🥧🧁🍰🎂🍮🍭🍬🍫🍿🍩🍪🌰🥜🍯🥛🍼🫖☕🍵🧃🥤🧋🍶🍺🍻🥂🍷🥃🍸🍹🧉🍾🧊🥄🍴🍽️🥣🥡🥢🧂') },
    { id: 'travel', icon: '✈️', emojis: splitEmojis('🚗🚕🚙🚌🚎🏎️🚓🚑🚒🚐🛻🚚🚛🚜🦯🦽🦼🛵🏍️🛺🚲🛴🛹🛼🚏🛣️🛤️🛢️⛽🚨🚥🚦🛑🚧⚓⛵🛶🚤🛳️⛴️🛥️🚢✈️🛩️🛫🛬🪂💺🚁🚟🚠🚡🛰️🚀🛸🛎️🧳⌛⏳⌚⏰⏱️⏲️🕰️🌍🌎🌏🌐🗺️🧭🏔️⛰️🌋🗻🏕️🏖️🏜️🏝️🏞️🏟️🏛️🏗️🧱🏘️🏠🏡🏢🏣🏤🏥🏦🏨🏩🏪🏫🏬🏭🏯🏰💒🗼🗽⛪🕌🛕🕍⛩️🕋⛲⛺🌁🌃🏙️🌄🌅🌆🌇🌉♨️🎠🎡🎢') },
    { id: 'activities', icon: '⚽', emojis: splitEmojis('⚽🏀🏈⚾🥎🎾🏐🏉🥏🎱🪀🏓🏸🏒🏑🥍🏏🪃⛳🪁🏹🎣🤿🥊🥋🎽🛹🛼sled?'.replace('sled?', '🛷') + '⛸️🥌🎿⛷️🏂🪂🏋️🤼🤸⛹️🤺🤾🏌️🏇🧘🏄🏊🤽🚣🧗🚵🚴🏆🥇🥈🥉🏅🎖️🏵️🎗️🎫🎟️🎪🤹🎭🩰🎨🎬🎤🎧🎼🎹🥁🪘🎷🎺🪗🎸🪕🎻🎲♟️🎯🎳🎮🎰🧩') },
    { id: 'objects', icon: '💡', emojis: splitEmojis('⌚📱📲💻⌨️🖥️🖨️🖱️🖲️🕹️🗜️💽💾💿dvd?'.replace('dvd?', '📀') + '📼📷📸📹🎥📽️🎞️📞☎️📟📠📺📻🎙️🎚️🎛️🧭⏱️⏲️⏰🕰️⌛⏳📡🔋🔌💡🔦🕯️🪔🧯🛢️💸💵💴💶💷🪙💰💳💎⚖️🪜🧰🪛🔧🔨⚒️🛠️⛏️🪚🔩⚙️🪤🧱⛓️🧲🔫💣🧨🪓🔪🗡️⚔️🛡️🚬⚰️🪦⚱️🏺🔮📿🧿💈⚗️🔭🔬🕳️🩹🩺💊💉🩸🧬🦠🧫🧪🌡️🧹🪠🧺🧻🚽🚰🚿🛁🛀🧼🪥🪒🧽🪣🧴🛎️🔑🗝️🚪🪑🛋️🛏️🛌🧸🪆🖼️🪞🪟🛍️🛒🎁🎈🎏🎀🪄🪅🎊🎉🎎🏮🎐🧧✉️📧📨📩📤📥📦🏷️🪧📪📫📬📭📮📯📜📃📄📑🧾📊📈📉🗒️🗓️📆📅🗑️📇🗃️🗳️🗄️📋📁📂🗂️🗞️📰📓📔📒📕📗📘📙📚📖🔖🧷🔗📎🖇️📐📏🧮📌📍✂️🖊️🖋️✒️🖌️🖍️📝✏️🔍🔎🔏🔐🔒🔓') },
    { id: 'symbols', icon: '❤️', emojis: splitEmojis('❤️🧡💛💚💙💜🖤🤍🤎💔❣️💕💞💓💗💖💘💝💟❤️‍🔥❤️‍🩹💯💢💥💫💦💤💮♨️💈🛑✅❌⭕❗❓❕❔‼️⁉️💠🔷🔶🔹🔸🔺🔻🔴🟠🟡🟢🔵🟣⚫⚪🟤🟥🟧🟨🟩🟦🟪⬛⬜🟫🔈🔉🔊🔇📢📣🔔🔕🎵🎶💹🏧🚮🚰♿🚹🚺🚻🚼🚾🛂🛃🛄🛅⚠️🚸⛔🚫🚳🚭🚯🚱🚷📵🔞☢️☣️⬆️↗️➡️↘️⬇️↙️⬅️↖️↕️↔️↩️↪️⤴️⤵️🔃🔄🔙🔚🔛🔜🔝🛐⚛️🕉️✡️☸️☯️✝️☦️☪️☮️🕎🔯♈♉♊♋♌♍♎♏♐♑♒♓⛎🔀🔁🔂▶️⏩⏭️⏯️◀️⏪⏮️🔼⏫🔽⏬⏸️⏹️⏺️⏏️🎦🔅🔆📶📳📴♀️♂️⚧️✖️➕➖➗♾️〰️💱💲⚕️♻️⚜️🔱📛🔰⭕✅☑️✔️❌❎➰➿〽️✳️✴️❇️©️®️™️') },
    { id: 'flags', icon: '🏳️', emojis: splitEmojis('🏳️🏴🏁🚩🏳️‍🌈🏳️‍⚧️🇺🇳🇪🇺🇫🇷🇬🇧🇺🇸🇩🇪🇪🇸🇮🇹🇨🇦🇧🇪🇨🇭🇳🇱🇵🇹🇧🇷🇯🇵🇰🇷🇨🇳🇷🇺🇺🇦🇵🇱🇸🇪🇳🇴🇩🇰🇫🇮🇬🇷🇹🇷🇲🇦🇩🇿🇹🇳🇸🇳🇨🇮🇨🇲🇲🇬🇭🇹🇲🇽🇦🇷🇨🇱🇨🇴') }
  ];

  var modal = null;
  var backdrop = null;
  var closeBtn = null;
  var blockBtn = null;
  var unblockBtn = null;
  var clearBtn = null;
  var archiveBtn = null;
  var titleEl = null;
  var titlePrefixEl = null;
  var titleNameEl = null;
  var threadEl = null;
  var form = null;
  var input = null;
  var counterEl = null;
  var sendBtn = null;
  var errorEl = null;
  var maxLen = PM_MAX_LEN;
  var activeUserId = null;
  var activeLabel = '';
  var activeLabelColor = '';
  var activeFromVault = false;
  var activeOnline = false;
  var activeTyping = false;
  var lastThreadMsgId = 0;
  var threadPollTimer = null;
  var presenceTimer = null;
  var typingTimer = null;
  var lastTypingSent = 0;
  var blockedByMe = false;
  var activeArchived = false;
  var eventsBound = false;
  var pendingMediaFile = null;
  var pendingMediaUrl = null;
  var pendingMediaKind = null;
  var pendingEphemeral = false;
  var attachInput = null;
  var attachBtn = null;
  var attachPreview = null;
  var voiceBtn = null;
  var ephemeralBtn = null;
  var emojiBtn = null;
  var pickerEl = null;
  var recordHudEl = null;
  var imageMaxBytes = 50 * 1024 * 1024;
  var videoMaxBytes = 100 * 1024 * 1024;
  var audioMaxBytes = 5 * 1024 * 1024;
  var mediaRecorder = null;
  var mediaStream = null;
  var recordChunks = [];
  var recording = false;
  var recordStartedAt = 0;
  var recordTimer = null;
  var recordHoldActive = false;
  var recordPointerId = null;
  var recordStartX = 0;
  var recordStartY = 0;
  var recordCancelArmed = false;
  var recordAutoSend = false;
  var recordDiscardOnStop = false;
  var keyboardBound = false;
  var scrollLockBound = false;
  var bodyScrollY = 0;
  var ephemeralTimers = {};
  var activePicker = null; // 'emoji' | null

  function csrfToken() {
    return window.__GUEZ_AUTH__ && window.__GUEZ_AUTH__.csrfToken ? window.__GUEZ_AUTH__.csrfToken : '';
  }

  function t(key, vars) {
    if (window.guezI18n && window.guezI18n.t) return window.guezI18n.t(key, vars);
    return key;
  }

  /**
   * guez.io styled dialogs (replace browser confirm / alert / prompt).
   * Returns Promises so callers stay async-friendly.
   */
  function ensureDialogRoot() {
    var root = document.getElementById('pm-dialog');
    if (root) return root;
    root = document.createElement('div');
    root.id = 'pm-dialog';
    root.className = 'pm-dialog';
    root.hidden = true;
    root.innerHTML = ''
      + '<div class="pm-dialog__backdrop" data-pm-dialog-backdrop></div>'
      + '<div class="pm-dialog__panel" role="dialog" aria-modal="true" aria-labelledby="pm-dialog-title">'
      + '<h3 class="pm-dialog__title" id="pm-dialog-title" data-pm-dialog-title></h3>'
      + '<p class="pm-dialog__message" data-pm-dialog-message></p>'
      + '<div class="pm-dialog__field" data-pm-dialog-field hidden>'
      + '<input class="pm-dialog__input" data-pm-dialog-input type="text" autocomplete="off" spellcheck="false">'
      + '<p class="pm-dialog__hint" data-pm-dialog-hint hidden></p>'
      + '</div>'
      + '<div class="pm-dialog__actions">'
      + '<button type="button" class="pm-dialog__btn pm-dialog__btn--ghost" data-pm-dialog-cancel></button>'
      + '<button type="button" class="pm-dialog__btn pm-dialog__btn--primary" data-pm-dialog-ok></button>'
      + '</div></div>';
    document.body.appendChild(root);
    return root;
  }

  function openPmDialog(opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var root = ensureDialogRoot();
      var titleEl = root.querySelector('[data-pm-dialog-title]');
      var msgEl = root.querySelector('[data-pm-dialog-message]');
      var fieldEl = root.querySelector('[data-pm-dialog-field]');
      var inputEl = root.querySelector('[data-pm-dialog-input]');
      var hintEl = root.querySelector('[data-pm-dialog-hint]');
      var cancelBtn = root.querySelector('[data-pm-dialog-cancel]');
      var okBtn = root.querySelector('[data-pm-dialog-ok]');
      var backdrop = root.querySelector('[data-pm-dialog-backdrop]');
      var mode = opts.mode || 'confirm'; // confirm | alert | prompt
      var settled = false;

      titleEl.textContent = opts.title || 'guez.io';
      msgEl.textContent = opts.message || '';
      msgEl.hidden = !opts.message;

      if (mode === 'prompt') {
        fieldEl.hidden = false;
        inputEl.value = opts.value != null ? String(opts.value) : '';
        inputEl.placeholder = opts.placeholder || '';
        inputEl.type = opts.password ? 'password' : 'text';
        if (opts.hint) {
          hintEl.hidden = false;
          hintEl.textContent = opts.hint;
        } else {
          hintEl.hidden = true;
          hintEl.textContent = '';
        }
      } else {
        fieldEl.hidden = true;
        inputEl.value = '';
        hintEl.hidden = true;
      }

      cancelBtn.hidden = mode === 'alert';
      cancelBtn.textContent = opts.cancelLabel || t('pm.dialog.cancel') || 'Cancel';
      okBtn.textContent = opts.okLabel || (mode === 'alert' ? (t('pm.dialog.ok') || 'OK') : (t('pm.dialog.confirm') || 'Confirm'));
      okBtn.classList.toggle('pm-dialog__btn--danger', Boolean(opts.danger));

      function cleanup(result) {
        if (settled) return;
        settled = true;
        root.hidden = true;
        document.removeEventListener('keydown', onKey, true);
        cancelBtn.onclick = null;
        okBtn.onclick = null;
        if (backdrop) backdrop.onclick = null;
        resolve(result);
      }

      function onKey(e) {
        if (root.hidden) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          cleanup(mode === 'prompt' ? null : (mode === 'alert' ? true : false));
        } else if (e.key === 'Enter' && mode !== 'alert') {
          if (e.target === inputEl || e.target === okBtn) {
            e.preventDefault();
            okBtn.click();
          }
        }
      }

      cancelBtn.onclick = function () {
        cleanup(mode === 'prompt' ? null : false);
      };
      okBtn.onclick = function () {
        if (mode === 'prompt') {
          cleanup(inputEl.value);
          return;
        }
        cleanup(true);
      };
      if (backdrop) {
        backdrop.onclick = function () {
          cleanup(mode === 'prompt' ? null : (mode === 'alert' ? true : false));
        };
      }

      root.hidden = false;
      document.addEventListener('keydown', onKey, true);
      window.setTimeout(function () {
        try {
          if (mode === 'prompt') inputEl.focus();
          else okBtn.focus();
        } catch (_) {}
      }, 0);
    });
  }

  function pmConfirm(message, opts) {
    opts = opts || {};
    return openPmDialog({
      mode: 'confirm',
      title: opts.title || t('pm.dialog.confirmTitle') || 'Confirm',
      message: message,
      okLabel: opts.okLabel || t('pm.dialog.confirm') || 'Confirm',
      cancelLabel: opts.cancelLabel || t('pm.dialog.cancel') || 'Cancel',
      danger: opts.danger !== false
    });
  }

  function pmAlert(message, opts) {
    opts = opts || {};
    return openPmDialog({
      mode: 'alert',
      title: opts.title || 'guez.io',
      message: message,
      okLabel: opts.okLabel || t('pm.dialog.ok') || 'OK'
    }).then(function () { return true; });
  }

  function pmPrompt(message, opts) {
    opts = opts || {};
    return openPmDialog({
      mode: 'prompt',
      title: opts.title || t('pm.dialog.promptTitle') || 'Input',
      message: message,
      placeholder: opts.placeholder || '',
      value: opts.value || '',
      password: Boolean(opts.password),
      hint: opts.hint || '',
      okLabel: opts.okLabel || t('pm.dialog.confirm') || 'OK',
      cancelLabel: opts.cancelLabel || t('pm.dialog.cancel') || 'Cancel',
      danger: false
    });
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function isMobilePm() {
    try {
      return window.matchMedia('(max-width: 639px)').matches;
    } catch (_) {
      return window.innerWidth <= 639;
    }
  }

  function toolbarTemplate() {
    return '<div class="pm-modal__toolbar" data-pm-toolbar role="toolbar" data-i18n-aria-label="pm.format.toolbar" aria-label="Formatting">'
      + '<button type="button" class="pm-modal__tool" data-pm-format="bold" data-i18n-title="pm.format.bold" data-i18n-aria-label="pm.format.bold" title="Bold" aria-label="Bold"><i class="fa-solid fa-bold" aria-hidden="true"></i></button>'
      + '<button type="button" class="pm-modal__tool" data-pm-format="italic" data-i18n-title="pm.format.italic" data-i18n-aria-label="pm.format.italic" title="Italic" aria-label="Italic"><i class="fa-solid fa-italic" aria-hidden="true"></i></button>'
      + '<span class="pm-modal__toolbar-sep" aria-hidden="true"></span>'
      + '<button type="button" class="pm-modal__tool" data-pm-emoji-btn data-i18n-title="pm.emoji" data-i18n-aria-label="pm.emoji" title="Emoji" aria-label="Emoji" aria-pressed="false"><i class="fa-regular fa-face-smile" aria-hidden="true"></i></button>'
      + '<button type="button" class="pm-modal__tool" data-pm-attach data-i18n-title="pm.attach" data-i18n-aria-label="pm.attach" title="Attach photo or video" aria-label="Attach photo or video"><i class="fa-solid fa-paperclip" aria-hidden="true"></i></button>'
      + '<button type="button" class="pm-modal__tool" data-pm-ephemeral data-i18n-title="pm.ephemeral" data-i18n-aria-label="pm.ephemeral" title="View once (10s)" aria-label="View once (10s)" aria-pressed="false" hidden><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i></button>'
      + '<button type="button" class="pm-modal__tool pm-modal__tool--voice" data-pm-voice data-i18n-title="pm.voiceHold" data-i18n-aria-label="pm.voiceHold" title="Hold to record" aria-label="Hold to record"><i class="fa-solid fa-microphone" aria-hidden="true"></i></button>'
      + '<input type="file" class="pm-modal__file" data-pm-attach-input accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,audio/*,image/*" hidden>'
      + '</div>'
      + '<div class="pm-modal__picker" data-pm-picker hidden></div>'
      + '<div class="pm-modal__record-hud" data-pm-record-hud hidden>'
      + '<span class="pm-modal__record-dot" aria-hidden="true"></span>'
      + '<span class="pm-modal__record-time" data-pm-record-time>0:00</span>'
      + '<span class="pm-modal__record-hint" data-pm-record-hint data-i18n="pm.voiceSlideCancel">Slide left to cancel</span>'
      + '</div>';
  }

  function formatMessageHtml(body) {
    var chunks = [];
    var text = String(body || '');
    var re = /(`+)([^`\n]+?)\1|\*\*([^*\n]+?)\*\*|\*([^*\n]+?)\*|~~([^~\n]+?)~~/g;
    var last = 0;
    var match;
    while ((match = re.exec(text)) !== null) {
      if (match.index > last) {
        chunks.push(escapeHtml(text.slice(last, match.index)));
      }
      if (match[2] != null) {
        chunks.push('<code class="pm-bubble__code">' + escapeHtml(match[2]) + '</code>');
      } else if (match[3] != null) {
        chunks.push('<strong>' + escapeHtml(match[3]) + '</strong>');
      } else if (match[4] != null) {
        chunks.push('<em>' + escapeHtml(match[4]) + '</em>');
      } else if (match[5] != null) {
        chunks.push('<s>' + escapeHtml(match[5]) + '</s>');
      }
      last = match.index + match[0].length;
    }
    if (last < text.length) {
      chunks.push(escapeHtml(text.slice(last)));
    }
    return chunks.join('').replace(/\n/g, '<br>');
  }

  function applyTextFormat(kind) {
    if (!input || input.disabled) return;
    var marker = PM_FORMAT_MARKERS[kind];
    if (!marker) return;
    var start = input.selectionStart;
    var end = input.selectionEnd;
    var value = input.value;
    var selected = value.slice(start, end) || marker.placeholder;
    var next = value.slice(0, start) + marker.prefix + selected + marker.suffix + value.slice(end);
    if (next.length > maxLen) return;
    input.value = next;
    var selStart = start + marker.prefix.length;
    var selEnd = selStart + selected.length;
    input.setSelectionRange(selStart, selEnd);
    input.focus();
    updateCounter();
  }

  function ensureScrollbarStyle() {
    var style = document.getElementById('pm-scrollbar-inline');
    if (!style) {
      style = document.createElement('style');
      style.id = 'pm-scrollbar-inline';
      document.head.appendChild(style);
    }
    style.textContent = PM_SCROLLBAR_CSS;
  }

  function ensureStyles() {
    ensureScrollbarStyle();
    var link = document.querySelector('link[href*="private-messages.css"]');
    if (link) {
      var wanted = '/assets/private-messages.css?v=' + PM_ASSET_VER;
      if (link.getAttribute('href') !== wanted) link.setAttribute('href', wanted);
      return;
    }
    link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/assets/private-messages.css?v=' + PM_ASSET_VER;
    document.head.appendChild(link);
  }

  function modalTemplate() {
    return '<div id="pm-modal" class="pm-modal" hidden data-pm-max-len="' + PM_MAX_LEN + '" aria-labelledby="pm-modal-title" role="dialog" aria-modal="true">'
      + '<div class="pm-modal__backdrop" data-pm-backdrop></div>'
      + '<div class="pm-modal__panel">'
      + '<div class="pm-modal__head">'
      + '<h2 id="pm-modal-title" class="pm-modal__title" data-pm-title>'
      + '<span data-pm-title-prefix data-i18n="pm.titlePrefix">Message</span> '
      + '<span class="pm-modal__title-name" data-pm-title-name>…</span>'
      + '</h2>'
      + '<div class="pm-modal__head-actions">'
      + '<div class="pm-modal__more" data-pm-more>'
      + '<button type="button" class="pm-modal__icon-btn" data-pm-more-toggle data-i18n-title="pm.more" data-i18n-aria-label="pm.more" title="More" aria-label="More" aria-haspopup="true" aria-expanded="false"><i class="fa-solid fa-ellipsis" aria-hidden="true"></i></button>'
      + '<div class="pm-modal__more-menu" data-pm-more-menu hidden role="menu">'
      + '<button type="button" class="pm-modal__more-item pm-modal__more-item--danger" data-pm-block role="menuitem" hidden data-i18n="blocks.blockBtn">Block</button>'
      + '<button type="button" class="pm-modal__more-item" data-pm-unblock role="menuitem" hidden data-i18n="blocks.unblock">Unblock</button>'
      + '</div></div>'
      + '<button type="button" class="pm-modal__icon-btn" data-pm-archive data-i18n-title="pm.archive" data-i18n-aria-label="pm.archive" title="Archive" aria-label="Archive"><i class="fa-solid fa-box-archive" aria-hidden="true"></i></button>'
      + '<button type="button" class="pm-modal__icon-btn" data-pm-clear data-i18n-title="pm.clear" data-i18n-aria-label="pm.clear" title="Clear conversation" aria-label="Clear conversation"><i class="fa-regular fa-trash-can" aria-hidden="true"></i></button>'
      + '<button type="button" class="pm-modal__icon-btn pm-modal__close" data-pm-close data-i18n-aria-label="pm.close" aria-label="Close"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>'
      + '</div></div>'
      + '<div class="pm-modal__thread" data-pm-thread></div>'
      + '<form class="pm-modal__compose" data-pm-form>'
      + toolbarTemplate()
      + '<div class="pm-modal__attach-preview" data-pm-attach-preview hidden></div>'
      + '<textarea class="pm-modal__input" data-pm-input data-i18n-placeholder="pm.placeholder" placeholder="Write your message…" rows="3" maxlength="' + PM_MAX_LEN + '"></textarea>'
      + '<p class="pm-modal__error" data-pm-error hidden></p>'
      + '<div class="pm-modal__foot">'
      + '<span class="pm-modal__counter" data-pm-counter>0/' + PM_MAX_LEN + '</span>'
      + '<button type="submit" class="pm-modal__send" data-pm-send data-i18n="pm.send">Send</button>'
      + '</div></form></div></div>';
  }

  function cacheElements() {
    modal = document.getElementById('pm-modal');
    if (!modal) return false;
    backdrop = modal.querySelector('[data-pm-backdrop]');
    closeBtn = modal.querySelector('[data-pm-close]');
    blockBtn = modal.querySelector('[data-pm-block]');
    unblockBtn = modal.querySelector('[data-pm-unblock]');
    clearBtn = modal.querySelector('[data-pm-clear]');
    archiveBtn = modal.querySelector('[data-pm-archive]');
    titleEl = modal.querySelector('[data-pm-title]');
    titlePrefixEl = modal.querySelector('[data-pm-title-prefix]');
    titleNameEl = modal.querySelector('[data-pm-title-name]');
    threadEl = modal.querySelector('[data-pm-thread]');
    form = modal.querySelector('[data-pm-form]');
    input = modal.querySelector('[data-pm-input]');
    counterEl = modal.querySelector('[data-pm-counter]');
    sendBtn = modal.querySelector('[data-pm-send]');
    errorEl = modal.querySelector('[data-pm-error]');
    attachBtn = modal.querySelector('[data-pm-attach]');
    attachInput = modal.querySelector('[data-pm-attach-input]');
    attachPreview = modal.querySelector('[data-pm-attach-preview]');
    voiceBtn = modal.querySelector('[data-pm-voice]');
    ephemeralBtn = modal.querySelector('[data-pm-ephemeral]');
    emojiBtn = modal.querySelector('[data-pm-emoji-btn]');
    pickerEl = modal.querySelector('[data-pm-picker]');
    recordHudEl = modal.querySelector('[data-pm-record-hud]');
    maxLen = Number(modal.dataset.pmMaxLen) || PM_MAX_LEN;
    return true;
  }

  function ensureToolbar() {
    if (!form) return;
    if (!form.querySelector('[data-pm-toolbar]')) {
      form.insertAdjacentHTML('afterbegin', toolbarTemplate());
    }
    // Remove retired format buttons (code / strikethrough) and GIF picker.
    form.querySelectorAll('[data-pm-format="code"],[data-pm-format="strike"],[data-pm-gif]').forEach(function (el) {
      el.remove();
    });
    if (!form.querySelector('[data-pm-attach-preview]')) {
      var ta = form.querySelector('[data-pm-input]');
      if (ta) {
        ta.insertAdjacentHTML('beforebegin', '<div class="pm-modal__attach-preview" data-pm-attach-preview hidden></div>');
      }
    }
    var toolbar = form.querySelector('[data-pm-toolbar]');
    if (toolbar) {
      // Migrate legacy toolbar emoji attribute
      toolbar.querySelectorAll('button[data-pm-emoji]').forEach(function (el) {
        el.setAttribute('data-pm-emoji-btn', el.getAttribute('data-pm-emoji') || '');
        el.removeAttribute('data-pm-emoji');
      });
      if (!toolbar.querySelector('[data-pm-emoji-btn]')) {
        var italicBtn = toolbar.querySelector('[data-pm-format="italic"]');
        var injectAfter = italicBtn || toolbar.firstChild;
        var extra = document.createElement('span');
        extra.innerHTML = '<span class="pm-modal__toolbar-sep" aria-hidden="true"></span>'
          + '<button type="button" class="pm-modal__tool" data-pm-emoji-btn data-i18n-title="pm.emoji" data-i18n-aria-label="pm.emoji" title="Emoji" aria-label="Emoji" aria-pressed="false"><i class="fa-regular fa-face-smile" aria-hidden="true"></i></button>';
        while (extra.firstChild) {
          if (injectAfter && injectAfter.nextSibling) toolbar.insertBefore(extra.firstChild, injectAfter.nextSibling);
          else toolbar.appendChild(extra.firstChild);
          injectAfter = injectAfter ? injectAfter.nextSibling : toolbar.lastChild;
        }
      }
      if (!toolbar.querySelector('[data-pm-attach]')) {
        toolbar.insertAdjacentHTML('beforeend',
          '<button type="button" class="pm-modal__tool" data-pm-attach data-i18n-title="pm.attach" data-i18n-aria-label="pm.attach" title="Attach photo or video" aria-label="Attach photo or video"><i class="fa-solid fa-paperclip" aria-hidden="true"></i></button>'
          + '<input type="file" class="pm-modal__file" data-pm-attach-input accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,audio/*" hidden>'
        );
      }
      if (!toolbar.querySelector('[data-pm-voice]')) {
        toolbar.insertAdjacentHTML('beforeend',
          '<button type="button" class="pm-modal__tool pm-modal__tool--voice" data-pm-voice data-i18n-title="pm.voiceHold" data-i18n-aria-label="pm.voiceHold" title="Hold to record" aria-label="Hold to record"><i class="fa-solid fa-microphone" aria-hidden="true"></i></button>'
        );
      } else {
        var vb = toolbar.querySelector('[data-pm-voice]');
        vb.classList.add('pm-modal__tool--voice');
        vb.setAttribute('data-i18n-title', 'pm.voiceHold');
        vb.setAttribute('data-i18n-aria-label', 'pm.voiceHold');
        vb.setAttribute('title', t('pm.voiceHold'));
        vb.setAttribute('aria-label', t('pm.voiceHold'));
      }
      if (!toolbar.querySelector('[data-pm-ephemeral]')) {
        var attachBtnEl = toolbar.querySelector('[data-pm-attach]');
        var onceHtml = '<button type="button" class="pm-modal__tool" data-pm-ephemeral data-i18n-title="pm.ephemeral" data-i18n-aria-label="pm.ephemeral" title="View once (10s)" aria-label="View once (10s)" aria-pressed="false" hidden><i class="fa-solid fa-clock-rotate-left" aria-hidden="true"></i></button>';
        if (attachBtnEl) attachBtnEl.insertAdjacentHTML('afterend', onceHtml);
        else toolbar.insertAdjacentHTML('beforeend', onceHtml);
      } else {
        // Keep next to paperclip if misplaced from older template.
        var onceBtn = toolbar.querySelector('[data-pm-ephemeral]');
        var clip = toolbar.querySelector('[data-pm-attach]');
        if (onceBtn && clip && onceBtn.previousElementSibling !== clip) {
          clip.insertAdjacentElement('afterend', onceBtn);
        }
      }
    }
    if (!form.querySelector('[data-pm-picker]')) {
      form.insertAdjacentHTML('beforeend', '<div class="pm-modal__picker" data-pm-picker hidden></div>');
    }
    if (!form.querySelector('[data-pm-record-hud]')) {
      form.insertAdjacentHTML('beforeend',
        '<div class="pm-modal__record-hud" data-pm-record-hud hidden>'
        + '<span class="pm-modal__record-dot" aria-hidden="true"></span>'
        + '<span class="pm-modal__record-time" data-pm-record-time>0:00</span>'
        + '<span class="pm-modal__record-hint" data-pm-record-hint data-i18n="pm.voiceSlideCancel">Slide left to cancel</span>'
        + '</div>'
      );
    }
    attachBtn = form.querySelector('[data-pm-attach]');
    attachInput = form.querySelector('[data-pm-attach-input]');
    attachPreview = form.querySelector('[data-pm-attach-preview]');
    voiceBtn = form.querySelector('[data-pm-voice]');
    ephemeralBtn = form.querySelector('[data-pm-ephemeral]');
    emojiBtn = form.querySelector('[data-pm-emoji-btn]');
    pickerEl = form.querySelector('[data-pm-picker]');
    bindEmojiPickerEvents();
    recordHudEl = form.querySelector('[data-pm-record-hud]');
    if (attachInput) {
      attachInput.setAttribute('accept', 'image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,audio/*');
    }
    syncEphemeralButton();
    syncPickerButtons();
    if (window.guezI18n && window.guezI18n.apply) window.guezI18n.apply(form);
  }

  function syncPickerButtons() {
    if (emojiBtn) {
      emojiBtn.classList.toggle('pm-modal__tool--active', activePicker === 'emoji');
      emojiBtn.setAttribute('aria-pressed', activePicker === 'emoji' ? 'true' : 'false');
    }
  }

  function closePicker() {
    activePicker = null;
    if (pickerEl) {
      pickerEl.hidden = true;
      pickerEl.innerHTML = '';
    }
    syncPickerButtons();
  }

  function syncEphemeralButton() {
    if (!ephemeralBtn) return;
    // View once only makes sense for a pending image/video (not voice / empty).
    var show = Boolean(pendingMediaFile && pendingMediaKind !== 'audio');
    ephemeralBtn.hidden = !show;
    ephemeralBtn.disabled = !show;
    ephemeralBtn.classList.toggle('pm-modal__tool--active', show && pendingEphemeral);
    ephemeralBtn.setAttribute('aria-pressed', show && pendingEphemeral ? 'true' : 'false');
    if (!show) pendingEphemeral = false;
  }

  function clearEphemeralTimers() {
    Object.keys(ephemeralTimers).forEach(function (key) {
      try { clearInterval(ephemeralTimers[key]); } catch (_) {}
    });
    ephemeralTimers = {};
  }

  function ensureHeadActions() {
    if (!modal) return;
    var actions = modal.querySelector('.pm-modal__head-actions');
    if (!actions) return;
    if (!actions.querySelector('[data-pm-clear]')) {
      actions.insertAdjacentHTML('afterbegin',
        '<button type="button" class="pm-modal__icon-btn" data-pm-archive data-i18n-title="pm.archive" data-i18n-aria-label="pm.archive" title="Archive" aria-label="Archive"><i class="fa-solid fa-box-archive" aria-hidden="true"></i></button>'
        + '<button type="button" class="pm-modal__icon-btn" data-pm-clear data-i18n-title="pm.clear" data-i18n-aria-label="pm.clear" title="Clear conversation" aria-label="Clear conversation"><i class="fa-regular fa-trash-can" aria-hidden="true"></i></button>'
      );
    }
    // Migrate old always-visible Block buttons into the overflow menu.
    if (!actions.querySelector('[data-pm-more]')) {
      var closeEl = actions.querySelector('[data-pm-close]');
      var moreHtml = '<div class="pm-modal__more" data-pm-more>'
        + '<button type="button" class="pm-modal__icon-btn" data-pm-more-toggle data-i18n-title="pm.more" data-i18n-aria-label="pm.more" title="More" aria-label="More" aria-haspopup="true" aria-expanded="false"><i class="fa-solid fa-ellipsis" aria-hidden="true"></i></button>'
        + '<div class="pm-modal__more-menu" data-pm-more-menu hidden role="menu">'
        + '<button type="button" class="pm-modal__more-item pm-modal__more-item--danger" data-pm-block role="menuitem" hidden data-i18n="blocks.blockBtn">Block</button>'
        + '<button type="button" class="pm-modal__more-item" data-pm-unblock role="menuitem" hidden data-i18n="blocks.unblock">Unblock</button>'
        + '</div></div>';
      if (closeEl) closeEl.insertAdjacentHTML('beforebegin', moreHtml);
      else actions.insertAdjacentHTML('beforeend', moreHtml);
    }
    // Remove legacy full-width Block labels if present outside the menu.
    actions.querySelectorAll('.pm-modal__block').forEach(function (el) {
      if (!el.closest('[data-pm-more-menu]')) el.remove();
    });
    // Canonical order: More · Archive · Clear · Close
    var moreEl = actions.querySelector('[data-pm-more]');
    var archiveEl = actions.querySelector('[data-pm-archive]');
    var clearEl = actions.querySelector('[data-pm-clear]');
    var closeEl2 = actions.querySelector('[data-pm-close]');
    if (moreEl) actions.appendChild(moreEl);
    if (archiveEl) actions.appendChild(archiveEl);
    if (clearEl) actions.appendChild(clearEl);
    if (closeEl2) {
      // Prefer FA xmark for perfect optical centering (same as other icons)
      if (!closeEl2.querySelector('i.fa-xmark')) {
        closeEl2.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
      }
      closeEl2.classList.add('pm-modal__icon-btn', 'pm-modal__close');
      actions.appendChild(closeEl2);
    }
    clearBtn = modal.querySelector('[data-pm-clear]');
    archiveBtn = modal.querySelector('[data-pm-archive]');
    blockBtn = modal.querySelector('[data-pm-block]');
    unblockBtn = modal.querySelector('[data-pm-unblock]');
    closeBtn = modal.querySelector('[data-pm-close]');
  }

  function ensureModal() {
    ensureStyles();
    if (!document.getElementById('pm-modal')) {
      document.body.insertAdjacentHTML('beforeend', modalTemplate());
    }
    if (!cacheElements()) return false;
    ensureToolbar();
    ensureHeadActions();
    if (!eventsBound) bindEvents();
    if (window.guezI18n && window.guezI18n.apply) window.guezI18n.apply(modal);
    updateCounter();
    return true;
  }

  function ensurePresenceLine() {
    if (!modal) return null;
    var line = modal.querySelector('[data-pm-presence]');
    if (line) return line;
    line = document.createElement('div');
    line.className = 'pm-modal__presence';
    line.setAttribute('data-pm-presence', '');
    line.hidden = true;
    var head = modal.querySelector('.pm-modal__head');
    if (head && head.parentNode) {
      head.insertAdjacentElement('afterend', line);
    } else if (threadEl && threadEl.parentNode) {
      threadEl.insertAdjacentElement('beforebegin', line);
    }
    return line;
  }

  function setModalTitle(label, labelColor) {
    if (!titlePrefixEl || !titleNameEl) return;
    titlePrefixEl.textContent = t('pm.titlePrefix');
    var name = label || '…';
    titleNameEl.textContent = name;
    titleNameEl.style.color = labelColor || '';
    if (titleEl) titleEl.setAttribute('aria-label', t('pm.titlePrefix') + ' ' + name);
    updatePresenceUi();
  }

  function updatePresenceUi() {
    var line = ensurePresenceLine();
    if (!line) return;
    if (!activeUserId) {
      line.hidden = true;
      line.textContent = '';
      return;
    }
    line.hidden = false;
    if (activeTyping) {
      line.className = 'pm-modal__presence pm-modal__presence--typing';
      line.textContent = t('pm.typing');
      return;
    }
    if (activeOnline) {
      line.className = 'pm-modal__presence pm-modal__presence--online';
      line.textContent = t('pm.online');
      return;
    }
    line.className = 'pm-modal__presence pm-modal__presence--offline';
    line.textContent = t('pm.offline');
  }

  function stopThreadPolling() {
    if (threadPollTimer) {
      clearInterval(threadPollTimer);
      threadPollTimer = null;
    }
    if (presenceTimer) {
      clearInterval(presenceTimer);
      presenceTimer = null;
    }
  }

  function startThreadPolling() {
    stopThreadPolling();
    threadPollTimer = window.setInterval(function () {
      if (!activeUserId || !modal || modal.hidden) return;
      pollThreadQuiet();
    }, PM_THREAD_POLL_MS);
    presenceTimer = window.setInterval(function () {
      if (!activeUserId || !modal || modal.hidden) return;
      pingPresence();
    }, PM_PRESENCE_MS);
  }

  function pingPresence() {
    if (!activeUserId) return;
    fetch('/api/messages/presence', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ otherUserId: activeUserId, _csrf: csrfToken() })
    })
      .then(function (res) { return res.json().then(function (data) { return { ok: res.ok, data: data }; }); })
      .then(function (result) {
        if (!result.ok || !result.data) return;
        if (typeof result.data.otherOnline === 'boolean') activeOnline = result.data.otherOnline;
        if (typeof result.data.otherTyping === 'boolean') activeTyping = result.data.otherTyping;
        updatePresenceUi();
      })
      .catch(function () { /* ignore */ });
  }

  function sendTypingSignal(isTyping) {
    if (!activeUserId) return;
    var now = Date.now();
    if (isTyping && now - lastTypingSent < PM_TYPING_PING_MS) return;
    lastTypingSent = now;
    fetch('/api/messages/typing', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ otherUserId: activeUserId, typing: Boolean(isTyping), _csrf: csrfToken() })
    }).catch(function () { /* ignore */ });
  }

  function scheduleTypingSignal() {
    sendTypingSignal(true);
    if (typingTimer) clearTimeout(typingTimer);
    typingTimer = window.setTimeout(function () {
      typingTimer = null;
      sendTypingSignal(false);
    }, 2500);
  }

  function messageListSignature(messages) {
    if (!messages || !messages.length) return '0';
    var last = messages[messages.length - 1];
    return String(messages.length) + ':' + (last && last.id != null ? last.id : '') + ':' + (last && last.readAt ? '1' : '0');
  }

  function pollThreadQuiet() {
    if (!activeUserId || !threadEl) return;
    fetch('/api/messages/thread/' + encodeURIComponent(activeUserId) + '?poll=1', {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    })
      .then(function (res) { return res.json().then(function (data) { return { ok: res.ok, data: data }; }); })
      .then(function (result) {
        if (!result.ok || !result.data || !activeUserId) return;
        if (result.data.otherUser) {
          if (typeof result.data.otherUser.online === 'boolean') activeOnline = result.data.otherUser.online;
          if (typeof result.data.otherUser.typing === 'boolean') activeTyping = result.data.otherUser.typing;
          updatePresenceUi();
        } else {
          if (typeof result.data.online === 'boolean') activeOnline = result.data.online;
          if (typeof result.data.typing === 'boolean') activeTyping = result.data.typing;
          updatePresenceUi();
        }
        var messages = result.data.messages || [];
        var nextId = messages.length ? Number(messages[messages.length - 1].id) || 0 : 0;
        var sig = messageListSignature(messages);
        if (sig !== threadEl.getAttribute('data-pm-thread-sig')) {
          var nearBottom = threadEl.scrollHeight - threadEl.scrollTop - threadEl.clientHeight < 80;
          renderThread(messages, { preserveScroll: !nearBottom });
          if (nearBottom) scrollThreadToBottom();
          if (nextId > lastThreadMsgId) {
            lastThreadMsgId = nextId;
            refreshInboxLists();
            // Mark newly arrived as read (quiet poll skipped mark-read)
            fetch('/api/messages/thread/' + encodeURIComponent(activeUserId), {
              credentials: 'same-origin',
              headers: { Accept: 'application/json' }
            }).catch(function () {});
          }
        }
      })
      .catch(function () { /* ignore poll errors */ });
  }

  function formatTime(iso) {
    if (!iso) return '';
    try {
      var d = new Date(iso);
      if (Number.isNaN(d.getTime())) return '';
      return new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' }).format(d);
    } catch (_) {
      return '';
    }
  }

  function setError(msg) {
    if (!errorEl) return;
    errorEl.textContent = msg || '';
    errorEl.hidden = !msg;
  }

  function setComposeEnabled(enabled) {
    if (form) form.hidden = !enabled;
    if (input) input.disabled = !enabled;
    if (attachInput) attachInput.disabled = !enabled;
    if (attachBtn) attachBtn.disabled = !enabled;
    if (voiceBtn) voiceBtn.disabled = !enabled;
    if (ephemeralBtn) ephemeralBtn.disabled = !enabled;
    if (emojiBtn) emojiBtn.disabled = !enabled;
    if (modal) {
      modal.querySelectorAll('[data-pm-format]').forEach(function (btn) {
        btn.disabled = !enabled;
      });
    }
    if (!enabled) closePicker();
    if (sendBtn) {
      var hasText = input && input.value.trim();
      sendBtn.disabled = !enabled || (!hasText && !pendingMediaFile);
    }
  }

  function updateBlockButtons(byMe) {
    blockedByMe = Boolean(byMe);
    if (blockBtn) blockBtn.hidden = blockedByMe;
    if (unblockBtn) unblockBtn.hidden = !blockedByMe;
    // Keep the more-menu closed after state changes to avoid mis-taps.
    closeMoreMenu();
  }

  function updateArchiveButton(archived) {
    activeArchived = Boolean(archived);
    if (!archiveBtn) return;
    var key = activeArchived ? 'pm.unarchive' : 'pm.archive';
    var icon = activeArchived ? 'fa-box-open' : 'fa-box-archive';
    var label = t(key);
    archiveBtn.setAttribute('data-i18n-title', key);
    archiveBtn.setAttribute('data-i18n-aria-label', key);
    archiveBtn.setAttribute('title', label);
    archiveBtn.setAttribute('aria-label', label);
    archiveBtn.innerHTML = '<i class="fa-solid ' + icon + '" aria-hidden="true"></i>';
  }

  function refreshInboxLists() {
    if (window.GuezPrivateMessageNotifications && window.GuezPrivateMessageNotifications.refresh) {
      window.GuezPrivateMessageNotifications.refresh();
    }
  }

  function updateCounter() {
    if (!input || !counterEl) return;
    counterEl.textContent = String(input.value.length) + '/' + String(maxLen);
    var hasText = Boolean(input.value.trim());
    var hasMedia = Boolean(pendingMediaFile);
    if (sendBtn) sendBtn.disabled = input.disabled || (!hasText && !hasMedia);
  }

  function clearPendingMedia() {
    pendingMediaFile = null;
    pendingMediaKind = null;
    if (pendingMediaUrl) {
      try { URL.revokeObjectURL(pendingMediaUrl); } catch (_) {}
      pendingMediaUrl = null;
    }
    if (attachInput) attachInput.value = '';
    pendingEphemeral = false;
    renderAttachPreview();
    syncEphemeralButton();
    updateCounter();
  }

  function guessMediaKind(file) {
    var type = String(file && file.type || '').toLowerCase();
    var name = String(file && file.name || '').toLowerCase();
    if (type.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/i.test(name)) return 'video';
    if (type.startsWith('audio/') || /\.(webm|ogg|mp3|m4a|aac|wav)$/i.test(name)) {
      // .webm can be audio or video — prefer type
      if (type.startsWith('video/')) return 'video';
      if (type.startsWith('audio/') || /\.(ogg|mp3|m4a|aac|wav)$/i.test(name)) return 'audio';
    }
    if (type.startsWith('image/') || /\.(jpe?g|png|webp|gif|heic|heif|bmp)$/i.test(name)) return 'image';
    if (type) return null;
    // Empty MIME (some mobile pickers): assume image if no extension, else reject
    if (/\.(mp4|webm|mov)$/i.test(name)) return 'video';
    if (name && !/\./.test(name)) return 'image';
    return null;
  }

  function renderAttachPreview() {
    if (!attachPreview) return;
    if (!pendingMediaFile) {
      attachPreview.hidden = true;
      attachPreview.innerHTML = '';
      return;
    }
    var name = escapeHtml(pendingMediaFile.name || (pendingMediaKind === 'audio' ? 'voice' : 'media'));
    var isVideo = pendingMediaKind === 'video';
    var isAudio = pendingMediaKind === 'audio';
    var sizeKb = pendingMediaFile.size ? Math.max(1, Math.round(pendingMediaFile.size / 1024)) : 0;
    var sizeLabel = sizeKb >= 1024 ? ((sizeKb / 1024).toFixed(1) + ' MB') : (sizeKb + ' KB');
    var thumb = '';
    if (pendingMediaUrl) {
      if (isAudio) {
        thumb = '<audio class="pm-modal__attach-audio" src="' + escapeHtml(pendingMediaUrl) + '" controls preload="metadata" playsinline></audio>';
      } else if (isVideo) {
        thumb = '<video class="pm-modal__attach-thumb" src="' + escapeHtml(pendingMediaUrl) + '" muted playsinline preload="metadata"></video>';
      } else {
        thumb = '<img class="pm-modal__attach-thumb" src="' + escapeHtml(pendingMediaUrl) + '" alt="" decoding="async">';
      }
    } else {
      thumb = '<div class="pm-modal__attach-thumb pm-modal__attach-thumb--fallback"><i class="fa-solid fa-file" aria-hidden="true"></i></div>';
    }
    var onceToggle = !isAudio
      ? '<label class="pm-modal__attach-once-toggle">'
        + '<input type="checkbox" data-pm-once-toggle' + (pendingEphemeral ? ' checked' : '') + '>'
        + '<span data-i18n="pm.ephemeralBadge">' + escapeHtml(t('pm.ephemeralBadge')) + '</span>'
        + '</label>'
      : '';
    attachPreview.hidden = false;
    attachPreview.innerHTML = '<div class="pm-modal__attach-card">'
      + thumb
      + '<div class="pm-modal__attach-meta">'
      + '<span class="pm-modal__attach-name">' + name + '</span>'
      + '<span class="pm-modal__attach-size">' + escapeHtml(sizeLabel) + '</span>'
      + onceToggle
      + '<button type="button" class="pm-modal__attach-remove" data-pm-attach-clear data-i18n="pm.attachRemove">' + escapeHtml(t('pm.attachRemove')) + '</button>'
      + '</div></div>';
    if (window.guezI18n) window.guezI18n.apply(attachPreview);
    // Compose grew — keep the last conversation message in view.
    scrollThreadToBottom();
  }

  function onAttachSelected() {
    if (!attachInput || !attachInput.files || !attachInput.files.length) return;
    var file = attachInput.files[0];
    var kind = guessMediaKind(file);
    if (!kind) {
      setError(t('pm.errorMediaType'));
      attachInput.value = '';
      return;
    }
    var max = kind === 'video' ? videoMaxBytes : (kind === 'audio' ? audioMaxBytes : imageMaxBytes);
    if (file.size > max) {
      setError(t('pm.errorMediaSize'));
      attachInput.value = '';
      return;
    }
    stopRecording(true);
    // Revoke previous preview URL without wiping the newly chosen file reference.
    if (pendingMediaUrl) {
      try { URL.revokeObjectURL(pendingMediaUrl); } catch (_) {}
      pendingMediaUrl = null;
    }
    pendingMediaFile = file;
    pendingMediaKind = kind;
    if (kind === 'audio') pendingEphemeral = false;
    try {
      pendingMediaUrl = URL.createObjectURL(file);
    } catch (_) {
      pendingMediaUrl = null;
    }
    setError('');
    syncEphemeralButton();
    renderAttachPreview();
    updateCounter();
    // Preview grows the compose area — keep the last message visible.
    scrollThreadToBottom();
  }

  function pickRecorderMime() {
    if (typeof MediaRecorder === 'undefined') return '';
    var candidates = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/ogg;codecs=opus',
      'audio/mp4',
      'audio/aac'
    ];
    for (var i = 0; i < candidates.length; i++) {
      try {
        if (MediaRecorder.isTypeSupported(candidates[i])) return candidates[i];
      } catch (_) {}
    }
    return '';
  }

  function formatRecordTime(ms) {
    var total = Math.max(0, Math.floor(ms / 1000));
    var m = Math.floor(total / 60);
    var s = total % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function updateRecordHud() {
    if (!recordHudEl) return;
    if (!recording) {
      recordHudEl.hidden = true;
      recordHudEl.classList.remove('pm-modal__record-hud--cancel');
      return;
    }
    recordHudEl.hidden = false;
    recordHudEl.classList.toggle('pm-modal__record-hud--cancel', recordCancelArmed);
    var timeEl = recordHudEl.querySelector('[data-pm-record-time]');
    var hintEl = recordHudEl.querySelector('[data-pm-record-hint]');
    if (timeEl) timeEl.textContent = formatRecordTime(Date.now() - recordStartedAt);
    if (hintEl) {
      hintEl.textContent = recordCancelArmed ? t('pm.voiceReleaseCancel') : t('pm.voiceSlideCancel');
    }
  }

  function updateVoiceButton() {
    if (!voiceBtn) return;
    voiceBtn.classList.toggle('pm-modal__tool--recording', recording);
    voiceBtn.classList.toggle('pm-modal__tool--cancel', recording && recordCancelArmed);
    if (recording) {
      voiceBtn.setAttribute('title', t('pm.voiceRecording'));
      voiceBtn.setAttribute('aria-label', t('pm.voiceRecording'));
      voiceBtn.innerHTML = '<i class="fa-solid fa-microphone" aria-hidden="true"></i>';
    } else {
      voiceBtn.setAttribute('title', t('pm.voiceHold'));
      voiceBtn.setAttribute('aria-label', t('pm.voiceHold'));
      voiceBtn.innerHTML = '<i class="fa-solid fa-microphone" aria-hidden="true"></i>';
    }
    updateRecordHud();
  }

  function stopMediaStream() {
    if (!mediaStream) return;
    try {
      mediaStream.getTracks().forEach(function (track) { track.stop(); });
    } catch (_) {}
    mediaStream = null;
  }

  function stopRecording(discard) {
    recordDiscardOnStop = Boolean(discard);
    if (recordTimer) {
      clearInterval(recordTimer);
      recordTimer = null;
    }
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
      try {
        if (discard) {
          mediaRecorder.ondataavailable = null;
          recordChunks = [];
        }
        mediaRecorder.stop();
      } catch (_) {}
    } else {
      mediaRecorder = null;
      recording = false;
      stopMediaStream();
      updateVoiceButton();
    }
  }

  function finalizeVoiceBlob(blob, blobType) {
    if (recordDiscardOnStop || recordCancelArmed) {
      recording = false;
      recordDiscardOnStop = false;
      recordCancelArmed = false;
      updateVoiceButton();
      return;
    }
    var elapsed = Date.now() - recordStartedAt;
    if (elapsed < PM_HOLD_MIN_MS || !blob || blob.size < 12) {
      setError(t('pm.errorVoiceEmpty'));
      recording = false;
      updateVoiceButton();
      return;
    }
    if (blob.size > audioMaxBytes) {
      setError(t('pm.errorMediaSize'));
      recording = false;
      updateVoiceButton();
      return;
    }
    var ext = blobType.indexOf('ogg') >= 0 ? 'ogg' : (blobType.indexOf('mp4') >= 0 || blobType.indexOf('aac') >= 0 ? 'm4a' : 'webm');
    var file;
    try {
      file = new File([blob], 'voice-' + Date.now() + '.' + ext, { type: blobType.split(';')[0] || 'audio/webm' });
    } catch (_) {
      file = blob;
      file.name = 'voice-' + Date.now() + '.' + ext;
    }
    clearPendingMedia();
    pendingMediaFile = file;
    pendingMediaKind = 'audio';
    pendingEphemeral = false;
    try { pendingMediaUrl = URL.createObjectURL(blob); } catch (_) { pendingMediaUrl = null; }
    syncEphemeralButton();
    renderAttachPreview();
    updateCounter();
    recording = false;
    updateVoiceButton();
    // Leave as pending attachment — user confirms with Send (no auto-send on release).
    recordAutoSend = false;
    scrollThreadToBottom();
  }

  function startRecording() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError(t('pm.errorVoiceUnsupported'));
      return Promise.reject(new Error('unsupported'));
    }
    if (typeof MediaRecorder === 'undefined') {
      setError(t('pm.errorVoiceUnsupported'));
      return Promise.reject(new Error('unsupported'));
    }
    setError('');
    closePicker();
    recordDiscardOnStop = false;
    recordCancelArmed = false;
    recordAutoSend = false;
    if (mediaRecorder) {
      try { stopRecording(true); } catch (_) {}
    }
    return navigator.mediaDevices.getUserMedia({ audio: true, video: false })
      .then(function (stream) {
        if (!recordHoldActive) {
          // Finger already released before mic permission resolved.
          try { stream.getTracks().forEach(function (tr) { tr.stop(); }); } catch (_) {}
          return;
        }
        mediaStream = stream;
        recordChunks = [];
        var mime = pickRecorderMime();
        var localMime = mime;
        try {
          mediaRecorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
        } catch (_) {
          mediaRecorder = new MediaRecorder(stream);
        }
        mediaRecorder.ondataavailable = function (ev) {
          if (ev.data && ev.data.size > 0) recordChunks.push(ev.data);
        };
        mediaRecorder.onstop = function () {
          var blobType = (mediaRecorder && mediaRecorder.mimeType) || localMime || 'audio/webm';
          var chunks = recordChunks.slice();
          recordChunks = [];
          mediaRecorder = null;
          stopMediaStream();
          recording = false;
          if (recordDiscardOnStop || recordCancelArmed) {
            recordDiscardOnStop = false;
            recordCancelArmed = false;
            updateVoiceButton();
            return;
          }
          var blob = new Blob(chunks, { type: blobType });
          finalizeVoiceBlob(blob, blobType);
        };
        mediaRecorder.start(200);
        recording = true;
        recordStartedAt = Date.now();
        updateVoiceButton();
        recordTimer = setInterval(updateVoiceButton, 200);
      })
      .catch(function () {
        setError(t('pm.errorVoicePermission'));
        recordHoldActive = false;
        stopRecording(true);
      });
  }

  function onVoicePointerDown(e) {
    if (!voiceBtn || voiceBtn.disabled || !activeUserId) return;
    if (e.button != null && e.button !== 0) return;
    // Prevent iOS text selection loupe / callout and input focus steal.
    e.preventDefault();
    e.stopPropagation();
    if (input && document.activeElement === input) {
      try { input.blur(); } catch (_) {}
    }
    closePicker();
    closeMoreMenu();
    recordHoldActive = true;
    recordPointerId = e.pointerId != null ? e.pointerId : 'touch';
    recordStartX = e.clientX != null ? e.clientX : (e.touches && e.touches[0] ? e.touches[0].clientX : 0);
    recordStartY = e.clientY != null ? e.clientY : (e.touches && e.touches[0] ? e.touches[0].clientY : 0);
    recordCancelArmed = false;
    recordAutoSend = false;
    try {
      if (e.pointerId != null) voiceBtn.setPointerCapture(e.pointerId);
    } catch (_) {}
    startRecording();
  }

  function onVoicePointerMove(e) {
    if (!recordHoldActive) return;
    if (e.pointerId != null && recordPointerId != null && e.pointerId !== recordPointerId && recordPointerId !== 'touch') return;
    var cx = e.clientX != null ? e.clientX : (e.touches && e.touches[0] ? e.touches[0].clientX : recordStartX);
    var dx = cx - recordStartX;
    // Slide left to cancel (WhatsApp gesture).
    var nextCancel = dx < -PM_SLIDE_CANCEL_PX;
    if (nextCancel !== recordCancelArmed) {
      recordCancelArmed = nextCancel;
      updateVoiceButton();
    }
  }

  function onVoicePointerUp(e) {
    if (!recordHoldActive) return;
    if (e.pointerId != null && recordPointerId != null && e.pointerId !== recordPointerId && recordPointerId !== 'touch') return;
    if (e && e.preventDefault) e.preventDefault();
    recordHoldActive = false;
    try {
      if (e && e.pointerId != null) voiceBtn.releasePointerCapture(e.pointerId);
    } catch (_) {}
    recordPointerId = null;
    if (recordCancelArmed) {
      recordAutoSend = false;
      stopRecording(true);
      recordCancelArmed = false;
      updateVoiceButton();
      return;
    }
    var elapsed = recording ? (Date.now() - recordStartedAt) : 0;
    if (!recording || elapsed < PM_HOLD_MIN_MS) {
      // Too short / mic not ready yet.
      recordAutoSend = false;
      stopRecording(true);
      if (elapsed > 0 && elapsed < PM_HOLD_MIN_MS) setError(t('pm.errorVoiceEmpty'));
      return;
    }
    // Keep as draft voice note; user taps Send to confirm.
    recordAutoSend = false;
    stopRecording(false);
  }

  function onVoicePointerCancel() {
    if (!recordHoldActive && !recording) return;
    recordHoldActive = false;
    recordPointerId = null;
    recordAutoSend = false;
    recordCancelArmed = true;
    stopRecording(true);
    recordCancelArmed = false;
    updateVoiceButton();
  }

  // Caret saved while the composer is focused — picking an emoji steals focus on some
  // browsers unless we preventDefault on pointerdown; this is the safety net.
  var composeSel = { start: 0, end: 0, valid: false };

  function getComposeInput() {
    // Always resolve live from DOM — cached `input` can be stale after modal rebuilds.
    var el = null;
    if (modal) el = modal.querySelector('textarea[data-pm-input]');
    if (!el && modal) el = modal.querySelector('textarea.pm-modal__input, .pm-modal__input');
    if (!el) el = document.querySelector('#pm-modal textarea[data-pm-input], #pm-modal textarea.pm-modal__input');
    if (!el) el = document.querySelector('#pm-modal textarea');
    if (el) input = el;
    return el;
  }

  function rememberComposeSelection() {
    var ta = getComposeInput();
    if (!ta || ta.disabled) return;
    try {
      if (typeof ta.selectionStart === 'number' && typeof ta.selectionEnd === 'number') {
        composeSel.start = ta.selectionStart;
        composeSel.end = ta.selectionEnd;
        composeSel.valid = true;
      }
    } catch (_) {}
  }

  function insertEmojiAtCursor(emoji) {
    emoji = String(emoji == null ? '' : emoji);
    // Only strip outer ASCII whitespace (keep ZWJ / VS16 intact).
    emoji = emoji.replace(/^[ \t\r\n\u00a0]+|[ \t\r\n\u00a0]+$/g, '');
    if (!emoji) return false;

    var ta = getComposeInput();
    if (!ta) return false;
    // If disabled (e.g. blocked), refuse quietly.
    if (ta.disabled || ta.readOnly) return false;

    var value = String(ta.value || '');
    var start;
    var end;
    var active = false;
    try {
      active = document.activeElement === ta;
    } catch (_) {
      active = false;
    }

    if (active && typeof ta.selectionStart === 'number') {
      start = ta.selectionStart;
      end = ta.selectionEnd;
    } else if (composeSel.valid) {
      start = composeSel.start;
      end = composeSel.end;
    } else if (typeof ta.selectionStart === 'number') {
      start = ta.selectionStart;
      end = ta.selectionEnd;
    } else {
      start = value.length;
      end = value.length;
    }
    if (typeof start !== 'number' || !Number.isFinite(start) || start < 0) start = value.length;
    if (typeof end !== 'number' || !Number.isFinite(end) || end < start) end = start;
    if (start > value.length) start = value.length;
    if (end > value.length) end = value.length;

    var next = value.slice(0, start) + emoji + value.slice(end);
    if (next.length > maxLen) {
      if (value.length + emoji.length <= maxLen) {
        next = value + emoji;
        start = value.length;
        end = value.length;
      } else {
        return false;
      }
    }

    var pos = start + emoji.length;
    var wrote = false;

    // Preferred: setRangeText keeps undo stack / selection sane in modern browsers.
    try {
      if (typeof ta.setRangeText === 'function') {
        ta.setRangeText(emoji, start, end, 'end');
        wrote = true;
        pos = ta.selectionStart;
        // If setRangeText was a no-op (rare), fall through.
        if (String(ta.value || '') === value && emoji) wrote = false;
      }
    } catch (_) {
      wrote = false;
    }

    if (!wrote) {
      ta.value = next;
    }

    // Ensure the value actually changed; last resort append.
    if (String(ta.value || '') === value && emoji && value.length + emoji.length <= maxLen) {
      ta.value = value + emoji;
      pos = ta.value.length;
    }

    try { ta.focus({ preventScroll: true }); } catch (_) { try { ta.focus(); } catch (__) {} }
    try { ta.setSelectionRange(pos, pos); } catch (_) {}
    composeSel.start = pos;
    composeSel.end = pos;
    composeSel.valid = true;

    try {
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    } catch (_) {
      try {
        var ie = document.createEvent('Event');
        ie.initEvent('input', true, false);
        ta.dispatchEvent(ie);
      } catch (__) {}
    }

    input = ta;
    updateCounter();
    // Brief visual feedback so a successful insert is obvious even with a soft keyboard.
    try {
      ta.classList.add('pm-modal__input--emoji-flash');
      window.setTimeout(function () {
        try { ta.classList.remove('pm-modal__input--emoji-flash'); } catch (__) {}
      }, 180);
    } catch (_) {}
    return true;
  }

  var emojiPickLastAt = 0;

  function emojiFromItem(item, picker) {
    if (!item) return '';
    var idx = Number(item.getAttribute('data-pm-em-idx'));
    var list = (picker && picker._pmEmojiList) || null;
    if (list && Number.isFinite(idx) && idx >= 0 && list[idx]) return String(list[idx]);
    var attr = item.getAttribute('data-pm-pick-emoji') || item.getAttribute('data-pm-emoji-insert') || '';
    if (attr) return String(attr);
    return String(item.textContent || '').replace(/^\s+|\s+$/g, '');
  }

  function resolvePickerEventTarget(e) {
    var tEl = e && e.target;
    // Text / SVG nodes: walk up to an Element with closest().
    if (tEl && !tEl.closest && tEl.parentElement) tEl = tEl.parentElement;
    if (!tEl || !tEl.closest) return null;
    return tEl;
  }

  function handleEmojiPickerEvent(e) {
    var tEl = resolvePickerEventTarget(e);
    if (!tEl) return false;

    // Prefer simple attribute selector (complex combinators in closest() are flaky).
    var picker = tEl.closest('[data-pm-picker]');
    if (!picker) return false;
    // Treat HTML hidden attribute / property — also allow if still in DOM with content.
    if (picker.hidden && !picker.querySelector('.pm-modal__emoji-item')) return false;

    var closeBtn = tEl.closest('[data-pm-picker-close]');
    if (closeBtn && closeBtn !== picker && picker.contains(closeBtn)) {
      if (e.cancelable) e.preventDefault();
      if (e.stopPropagation) e.stopPropagation();
      closePicker();
      return true;
    }

    // IMPORTANT: the picker root also stores data-pm-emoji-cat as state.
    // Only real tab buttons count — never the picker container itself.
    var catBtn = tEl.closest('button[data-pm-emoji-cat], .pm-modal__emoji-tab');
    if (catBtn && catBtn !== picker && picker.contains(catBtn)) {
      if (e.cancelable) e.preventDefault();
      if (e.stopPropagation) e.stopPropagation();
      picker.setAttribute('data-pm-emoji-cat', catBtn.getAttribute('data-pm-emoji-cat') || '');
      pickerEl = picker;
      renderEmojiPicker();
      return true;
    }

    var item = tEl.closest('button[data-pm-em-idx], button[data-pm-pick-emoji], .pm-modal__emoji-item');
    if (item && item !== picker && picker.contains(item)) {
      // preventDefault on pointerdown/mousedown keeps focus in the textarea (critical).
      if (e.cancelable) e.preventDefault();
      if (e.stopPropagation) e.stopPropagation();
      var now = Date.now();
      if (now - emojiPickLastAt < 120) return true;
      emojiPickLastAt = now;
      var em = emojiFromItem(item, picker);
      if (em) insertEmojiAtCursor(em);
      return true;
    }
    return false;
  }

  function bindEmojiPickerEvents() {
    // no-op — binding is done inside renderEmojiPicker + document capture
  }

  function renderEmojiPicker() {
    var picker = (form && form.querySelector('[data-pm-picker]'))
      || (modal && modal.querySelector('[data-pm-picker]'))
      || document.querySelector('#pm-modal [data-pm-picker]')
      || pickerEl;
    if (!picker) return;
    pickerEl = picker;

    var cats = PM_EMOJI_CATEGORIES;
    var activeCat = picker.getAttribute('data-pm-emoji-cat') || (cats[0] && cats[0].id) || 'people';
    var cat = null;
    for (var i = 0; i < cats.length; i++) {
      if (cats[i].id === activeCat) { cat = cats[i]; break; }
    }
    if (!cat) cat = cats[0];
    if (!cat || !cat.emojis || !cat.emojis.length) {
      for (var j = 0; j < cats.length; j++) {
        if (cats[j].emojis && cats[j].emojis.length) { cat = cats[j]; break; }
      }
    }

    var tabs = '';
    for (var ti = 0; ti < cats.length; ti++) {
      var c = cats[ti];
      tabs += '<button type="button" class="pm-modal__emoji-tab' + (c.id === cat.id ? ' is-active' : '') + '" data-pm-emoji-cat="' + escapeHtml(c.id) + '" aria-label="' + escapeHtml(c.id) + '">' + c.icon + '</button>';
    }

    var grid = '';
    var list = (cat && cat.emojis) ? cat.emojis : [];
    for (var gi = 0; gi < list.length; gi++) {
      // Index-only attribute: never put multi-codepoint emoji in HTML attributes
      // (some engines corrupt them). Glyph is text content only.
      grid += '<button type="button" class="pm-modal__emoji-item" data-pm-em-idx="' + gi + '" aria-label="emoji">' + list[gi] + '</button>';
    }
    picker._pmEmojiList = list;

    picker.innerHTML = ''
      + '<div class="pm-modal__picker-head">'
      + '<span class="pm-modal__picker-title">' + escapeHtml(t('pm.emoji') || 'Emoji') + '</span>'
      + '<button type="button" class="pm-modal__picker-close" data-pm-picker-close aria-label="Close">×</button>'
      + '</div>'
      + '<div class="pm-modal__emoji-tabs">' + tabs + '</div>'
      + '<div class="pm-modal__emoji-grid">' + grid + '</div>';
    picker.setAttribute('data-pm-emoji-cat', cat ? cat.id : 'people');
    picker.hidden = false;
    try { picker.removeAttribute('hidden'); } catch (_) {}

    // Bind once on the picker element (innerHTML swaps do not remove these).
    // pointerdown FIRST + preventDefault keeps focus/caret in the compose field.
    if (!picker._pmEmojiDelegated) {
      picker._pmEmojiDelegated = true;
      picker.addEventListener('pointerdown', function (ev) {
        if (ev.button != null && ev.button !== 0) return;
        handleEmojiPickerEvent(ev);
      });
      picker.addEventListener('mousedown', function (ev) {
        if (ev.button != null && ev.button !== 0) return;
        handleEmojiPickerEvent(ev);
      });
      picker.addEventListener('click', function (ev) {
        handleEmojiPickerEvent(ev);
      });
      picker.addEventListener('touchend', function (ev) {
        if (window.PointerEvent) return;
        var tEl = resolvePickerEventTarget(ev);
        if (!tEl) return;
        if (!tEl.closest('[data-pm-em-idx], .pm-modal__emoji-item, [data-pm-emoji-cat], [data-pm-picker-close]')) return;
        handleEmojiPickerEvent(ev);
      }, { passive: false });
    }
  }

  function openPicker(kind) {
    if (kind !== 'emoji') return;
    if (!form && modal) form = modal.querySelector('[data-pm-form]');
    if (!form) return;
    pickerEl = form.querySelector('[data-pm-picker]');
    if (!pickerEl) {
      form.insertAdjacentHTML('beforeend', '<div class="pm-modal__picker" data-pm-picker hidden></div>');
      pickerEl = form.querySelector('[data-pm-picker]');
    }
    if (!pickerEl) return;
    if (activePicker === kind && !pickerEl.hidden) {
      closePicker();
      return;
    }
    activePicker = kind;
    syncPickerButtons();
    renderEmojiPicker();
  }

  function mediaHtml(msg) {
    if (!msg || !msg.media) return '';
    var media = msg.media;
    var kind = media.kind || '';
    var msgId = escapeHtml(String(msg.id || ''));

    if (media.ephemeral || media.viewOnce) {
      if (media.expired) {
        return '<div class="pm-bubble__media pm-bubble__media--expired" data-pm-ephemeral-expired="' + msgId + '">'
          + '<span class="pm-bubble__once-label"><i class="fa-solid fa-eye-slash" aria-hidden="true"></i> '
          + escapeHtml(t('pm.ephemeralExpired')) + '</span></div>';
      }
      if (!media.viewed) {
        return '<div class="pm-bubble__media pm-bubble__media--once">'
          + '<button type="button" class="pm-bubble__once-btn" data-pm-open-once="' + msgId + '" data-pm-once-kind="' + escapeHtml(kind) + '">'
          + '<i class="fa-solid fa-eye" aria-hidden="true"></i> '
          + '<span data-i18n="pm.ephemeralView">' + escapeHtml(t('pm.ephemeralView')) + '</span>'
          + '<span class="pm-bubble__once-hint" data-i18n="pm.ephemeralHint">' + escapeHtml(t('pm.ephemeralHint')) + '</span>'
          + '</button></div>';
      }
      // Already opened within the window: show with countdown, media still loadable
      if (media.url) {
        var url = escapeHtml(media.url);
        var remain = Number(media.remainingSeconds);
        if (!Number.isFinite(remain)) remain = PM_EPHEMERAL_SECONDS;
        var inner = kind === 'video'
          ? '<video class="pm-bubble__video" src="' + url + '" controls playsinline autoplay preload="auto"></video>'
          : '<img class="pm-bubble__image" src="' + url + '" alt="" decoding="async">';
        return '<div class="pm-bubble__media pm-bubble__media--viewing" data-pm-ephemeral-view="' + msgId + '" data-pm-remain="' + remain + '">'
          + '<span class="pm-bubble__once-timer" data-pm-once-timer>' + remain + 's</span>'
          + inner
          + '</div>';
      }
      return '<div class="pm-bubble__media pm-bubble__media--expired">'
        + '<span class="pm-bubble__once-label"><i class="fa-solid fa-eye-slash" aria-hidden="true"></i> '
        + escapeHtml(t('pm.ephemeralExpired')) + '</span></div>';
    }

    if (!media.url) return '';
    var mediaUrl = escapeHtml(media.url);
    if (kind === 'audio') {
      return '<div class="pm-bubble__media pm-bubble__media--audio">'
        + '<audio class="pm-bubble__audio" src="' + mediaUrl + '" controls preload="metadata" playsinline></audio>'
        + '</div>';
    }
    if (kind === 'video') {
      return '<div class="pm-bubble__media"><video class="pm-bubble__video" src="' + mediaUrl + '" controls playsinline preload="metadata"></video></div>';
    }
    return '<div class="pm-bubble__media"><a class="pm-bubble__image-link" href="' + mediaUrl + '" target="_blank" rel="noopener noreferrer">'
      + '<img class="pm-bubble__image" src="' + mediaUrl + '" alt="" loading="lazy" decoding="async">'
      + '</a></div>';
  }

  function armEphemeralTimers() {
    if (!threadEl) return;
    clearEphemeralTimers();
    threadEl.querySelectorAll('[data-pm-ephemeral-view]').forEach(function (el) {
      var id = el.getAttribute('data-pm-ephemeral-view');
      var remain = Number(el.getAttribute('data-pm-remain')) || PM_EPHEMERAL_SECONDS;
      var timerEl = el.querySelector('[data-pm-once-timer]');
      ephemeralTimers[id] = setInterval(function () {
        remain -= 1;
        if (timerEl) timerEl.textContent = Math.max(0, remain) + 's';
        if (remain <= 0) {
          clearInterval(ephemeralTimers[id]);
          delete ephemeralTimers[id];
          el.className = 'pm-bubble__media pm-bubble__media--expired';
          el.removeAttribute('data-pm-ephemeral-view');
          el.innerHTML = '<span class="pm-bubble__once-label"><i class="fa-solid fa-eye-slash" aria-hidden="true"></i> '
            + escapeHtml(t('pm.ephemeralExpired')) + '</span>';
        }
      }, 1000);
    });
  }

  function markBubbleExpired(host) {
    if (!host) return;
    host.className = 'pm-bubble__media pm-bubble__media--expired';
    host.removeAttribute('data-pm-ephemeral-view');
    host.innerHTML = '<span class="pm-bubble__once-label"><i class="fa-solid fa-eye-slash" aria-hidden="true"></i> '
      + escapeHtml(t('pm.ephemeralExpired')) + '</span>';
  }

  function closeEphemeralOverlay(overlay) {
    if (!overlay || !overlay.parentNode) return;
    try {
      var media = overlay.querySelector('img, video');
      if (media) {
        media.removeAttribute('src');
        if (media.pause) media.pause();
      }
    } catch (_) {}
    overlay.parentNode.removeChild(overlay);
  }

  function openEphemeralOnce(messageId, kind, btn) {
    if (!messageId) return;
    var host = btn && btn.closest('.pm-bubble__media');
    // Direct URL (img-src/media-src 'self') — blob: was blocked by CSP for images.
    var mediaUrl = '/api/messages/media/' + encodeURIComponent(messageId) + '?_=' + Date.now();
    var remain = PM_EPHEMERAL_SECONDS;

    // Loading state in the bubble
    if (host) {
      host.className = 'pm-bubble__media pm-bubble__media--viewing';
      host.setAttribute('data-pm-ephemeral-view', String(messageId));
      host.innerHTML = '<span class="pm-bubble__once-timer" data-pm-once-timer>' + remain + 's</span>'
        + '<span class="pm-bubble__once-loading">' + escapeHtml(t('pm.loading')) + '</span>';
    }

    // Fullscreen viewer (WhatsApp-like) so the media is always visible.
    var existing = document.getElementById('pm-ephemeral-overlay');
    if (existing) closeEphemeralOverlay(existing);

    var overlay = document.createElement('div');
    overlay.id = 'pm-ephemeral-overlay';
    overlay.className = 'pm-ephemeral-overlay';
    overlay.innerHTML = '<div class="pm-ephemeral-overlay__bar">'
      + '<span class="pm-ephemeral-overlay__timer" data-pm-overlay-timer>' + remain + 's</span>'
      + '<button type="button" class="pm-ephemeral-overlay__close" data-pm-overlay-close aria-label="Close">×</button>'
      + '</div>'
      + '<div class="pm-ephemeral-overlay__stage" data-pm-overlay-stage>'
      + '<p class="pm-ephemeral-overlay__loading">' + escapeHtml(t('pm.loading')) + '</p>'
      + '</div>';
    document.body.appendChild(overlay);

    var stage = overlay.querySelector('[data-pm-overlay-stage]');
    var timerStarted = false;
    var closed = false;

    function startCountdown() {
      if (timerStarted || closed) return;
      timerStarted = true;
      if (ephemeralTimers[messageId]) clearInterval(ephemeralTimers[messageId]);
      ephemeralTimers[messageId] = setInterval(function () {
        remain -= 1;
        var t1 = host && host.querySelector('[data-pm-once-timer]');
        var t2 = overlay.querySelector('[data-pm-overlay-timer]');
        if (t1) t1.textContent = Math.max(0, remain) + 's';
        if (t2) t2.textContent = Math.max(0, remain) + 's';
        if (remain <= 0) {
          clearInterval(ephemeralTimers[messageId]);
          delete ephemeralTimers[messageId];
          closed = true;
          closeEphemeralOverlay(overlay);
          markBubbleExpired(host);
        }
      }, 1000);
    }

    function onFail() {
      if (closed) return;
      closed = true;
      if (ephemeralTimers[messageId]) {
        clearInterval(ephemeralTimers[messageId]);
        delete ephemeralTimers[messageId];
      }
      closeEphemeralOverlay(overlay);
      setError(t('pm.errorEphemeral'));
      // Keep bubble openable if load failed before timer started; if already started, show expired.
      if (timerStarted) markBubbleExpired(host);
      else if (host) {
        host.className = 'pm-bubble__media pm-bubble__media--once';
        host.innerHTML = '<button type="button" class="pm-bubble__once-btn" data-pm-open-once="' + escapeHtml(String(messageId)) + '" data-pm-once-kind="' + escapeHtml(kind || 'image') + '">'
          + '<i class="fa-solid fa-eye" aria-hidden="true"></i> '
          + '<span>' + escapeHtml(t('pm.ephemeralView')) + '</span>'
          + '<span class="pm-bubble__once-hint">' + escapeHtml(t('pm.errorEphemeral')) + '</span>'
          + '</button>';
      }
    }

    function onReady() {
      startCountdown();
      // Mirror media in bubble for after overlay close mid-view.
      if (host && !host.querySelector('.pm-bubble__image, .pm-bubble__video')) {
        var bubbleInner = kind === 'video'
          ? '<video class="pm-bubble__video" src="' + mediaUrl + '" controls playsinline preload="metadata"></video>'
          : '<img class="pm-bubble__image" src="' + mediaUrl + '" alt="" decoding="async">';
        host.innerHTML = '<span class="pm-bubble__once-timer" data-pm-once-timer>' + remain + 's</span>' + bubbleInner;
      }
    }

    if (kind === 'video') {
      var video = document.createElement('video');
      video.className = 'pm-ephemeral-overlay__media';
      video.controls = true;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.preload = 'auto';
      video.autoplay = true;
      video.src = mediaUrl;
      video.addEventListener('loadeddata', onReady, { once: true });
      video.addEventListener('error', onFail, { once: true });
      stage.innerHTML = '';
      stage.appendChild(video);
      try { video.play().catch(function () {}); } catch (_) {}
    } else {
      var img = document.createElement('img');
      img.className = 'pm-ephemeral-overlay__media';
      img.alt = '';
      img.decoding = 'async';
      img.src = mediaUrl;
      img.addEventListener('load', onReady, { once: true });
      img.addEventListener('error', onFail, { once: true });
      stage.innerHTML = '';
      stage.appendChild(img);
    }

    overlay.addEventListener('click', function (e) {
      if (e.target.closest('[data-pm-overlay-close]') || e.target === overlay) {
        // Closing early still burns remaining view window server-side.
        // Keep bubble countdown if timer started.
        if (!timerStarted) {
          closeEphemeralOverlay(overlay);
        } else {
          closeEphemeralOverlay(overlay);
        }
      }
    });
  }

  function renderThread(messages, opts) {
    opts = opts || {};
    if (!threadEl) return;
    var prevScrollTop = threadEl.scrollTop;
    var prevScrollHeight = threadEl.scrollHeight;
    if (!messages || !messages.length) {
      threadEl.innerHTML = '<p class="pm-modal__empty" data-i18n="pm.empty">' + escapeHtml(t('pm.empty')) + '</p>';
      threadEl.setAttribute('data-pm-thread-sig', '0');
      lastThreadMsgId = 0;
      return;
    }
    threadEl.setAttribute('data-pm-thread-sig', messageListSignature(messages));
    lastThreadMsgId = Number(messages[messages.length - 1].id) || 0;
    threadEl.innerHTML = messages.map(function (msg) {
      var mine = Boolean(msg.mine);
      var isUnread = !mine && !msg.readAt;
      var cls = mine ? 'pm-bubble pm-bubble--mine' : 'pm-bubble pm-bubble--theirs';
      if (isUnread) cls += ' pm-bubble--unread';
      var meta = formatTime(msg.createdAt);
      var canMarkUnread = !mine && msg.readAt && msg.id;
      var markUnreadBtn = canMarkUnread
        ? '<button type="button" class="pm-bubble__action" data-pm-mark-unread="' + escapeHtml(String(msg.id)) + '" data-i18n-title="pm.markUnread" data-i18n-aria-label="pm.markUnread" title="Mark as unread" aria-label="Mark as unread"><i class="fa-regular fa-envelope" aria-hidden="true"></i></button>'
        : '';
      var deleteBtn = msg.id
        ? '<button type="button" class="pm-bubble__action pm-bubble__action--danger" data-pm-delete-msg="' + escapeHtml(String(msg.id)) + '" data-i18n-title="pm.deleteMessage" data-i18n-aria-label="pm.deleteMessage" title="Delete for you" aria-label="Delete for you"><i class="fa-regular fa-trash-can" aria-hidden="true"></i></button>'
        : '';
      var unreadTag = isUnread
        ? ' · <span class="pm-bubble__unread-tag" data-i18n="pm.unreadLabel">' + escapeHtml(t('pm.unreadLabel')) + '</span>'
        : '';
      var actions = (markUnreadBtn || deleteBtn)
        ? '<span class="pm-bubble__actions">' + markUnreadBtn + deleteBtn + '</span>'
        : '';
      var foot = (meta || markUnreadBtn || deleteBtn || isUnread)
        ? '<div class="pm-bubble__foot"><span class="pm-bubble__meta">' + escapeHtml(meta) + unreadTag + '</span>' + actions + '</div>'
        : '';
      var bodyHtml = msg.body ? ('<span class="pm-bubble__body">' + formatMessageHtml(msg.body) + '</span>') : '';
      var mediaBlock = mediaHtml(msg);
      return '<div class="' + cls + '" data-pm-message-id="' + escapeHtml(String(msg.id || '')) + '">'
        + mediaBlock
        + bodyHtml
        + foot
        + '</div>';
    }).join('');
    if (window.guezI18n) window.guezI18n.apply(threadEl);
    if (opts.preserveScroll) {
      try {
        var delta = threadEl.scrollHeight - prevScrollHeight;
        threadEl.scrollTop = prevScrollTop + Math.max(0, delta);
      } catch (_) {}
    } else {
      scrollThreadToBottom({ force: true });
    }
    armEphemeralTimers();
  }

  /** Keep the latest message visible (keyboard open, media, resize, etc.). */
  function scrollThreadToBottom() {
    if (!threadEl) return;
    var run = function () {
      if (!threadEl) return;
      try {
        threadEl.scrollTop = threadEl.scrollHeight + 9999;
        var last = threadEl.lastElementChild;
        if (last && last.scrollIntoView) {
          last.scrollIntoView({ block: 'end', inline: 'nearest', behavior: 'auto' });
        }
        threadEl.scrollTop = threadEl.scrollHeight + 9999;
      } catch (_) {
        try { threadEl.scrollTop = threadEl.scrollHeight; } catch (__) {}
      }
    };
    run();
    requestAnimationFrame(function () {
      run();
      requestAnimationFrame(run);
    });
    // After keyboard / layout reflow on iOS
    window.setTimeout(run, 50);
    window.setTimeout(run, 180);
    window.setTimeout(run, 350);
  }

  function markMessageUnread(messageId, bubbleEl) {
    if (!messageId) return;
    fetch('/api/messages/' + encodeURIComponent(messageId) + '/mark-unread', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ _csrf: csrfToken() })
    })
      .then(function (res) { return res.json().then(function (data) { return { ok: res.ok, data: data }; }); })
      .then(function (result) {
        if (!result.ok) throw new Error(result.data && result.data.error ? result.data.error : 'Request failed.');
        if (bubbleEl) {
          bubbleEl.classList.add('pm-bubble--unread');
          var btn = bubbleEl.querySelector('[data-pm-mark-unread]');
          if (btn) btn.remove();
          var meta = bubbleEl.querySelector('.pm-bubble__meta');
          if (meta && !meta.querySelector('.pm-bubble__unread-tag')) {
            var tag = document.createElement('span');
            tag.className = 'pm-bubble__unread-tag';
            tag.setAttribute('data-i18n', 'pm.unreadLabel');
            tag.textContent = t('pm.unreadLabel');
            meta.appendChild(document.createTextNode(' · '));
            meta.appendChild(tag);
          }
        }
        refreshInboxLists();
      })
      .catch(function (err) {
        setError(err.message || t('pm.errorMarkUnread'));
      });
  }

  function deleteMessageForMe(messageId, bubbleEl) {
    if (!messageId) return;
    var confirmMsg = t('pm.deleteMessageConfirm');
    pmConfirm(confirmMsg, { title: t('pm.deleteMessage'), danger: true })
      .then(function (ok) {
        if (!ok) return null;
        setError('');
        return fetch('/api/messages/' + encodeURIComponent(messageId) + '/delete', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ _csrf: csrfToken() })
        });
      })
      .then(function (res) {
        if (!res) return null;
        return res.json().then(function (data) { return { ok: res.ok, data: data }; });
      })
      .then(function (result) {
        if (!result) return;
        if (!result.ok) throw new Error(result.data && result.data.error ? result.data.error : 'Request failed.');
        if (bubbleEl && bubbleEl.parentNode) bubbleEl.remove();
        if (threadEl && !threadEl.querySelector('[data-pm-message-id]')) {
          threadEl.innerHTML = '<p class="pm-modal__empty" data-i18n="pm.empty">' + escapeHtml(t('pm.empty')) + '</p>';
          if (window.guezI18n) window.guezI18n.apply(threadEl);
        }
        refreshInboxLists();
      })
      .catch(function (err) {
        setError(err.message || t('pm.errorDeleteMessage'));
      });
  }

  function isScrollablePmTarget(target) {
    if (!target || !target.closest) return false;
    var el = target.closest(
      '.pm-modal__thread, .pm-modal__picker, .pm-modal__emoji-grid, .pm-modal__input, [data-pm-picker]'
    );
    if (!el) return false;
    // Only allow native scroll when the element can actually scroll.
    return el.scrollHeight > el.clientHeight + 1 || el === input || el.classList.contains('pm-modal__input');
  }

  function onPmTouchMoveLock(e) {
    if (!modal || modal.hidden) return;
    if (!document.documentElement.classList.contains('pm-chat-open')) return;
    if (isScrollablePmTarget(e.target)) return;
    // Block background page scroll / rubber-band revealing the leaderboard.
    if (e.cancelable) e.preventDefault();
  }

  function onPmWheelLock(e) {
    if (!modal || modal.hidden) return;
    if (!document.documentElement.classList.contains('pm-chat-open')) return;
    if (isScrollablePmTarget(e.target)) return;
    if (e.cancelable) e.preventDefault();
  }

  function lockBodyScroll() {
    if (document.documentElement.classList.contains('pm-chat-open')) return;
    bodyScrollY = window.scrollY || window.pageYOffset || 0;
    document.documentElement.classList.add('pm-chat-open');
    document.body.classList.add('pm-chat-open');
    document.body.style.position = 'fixed';
    document.body.style.top = '-' + bodyScrollY + 'px';
    document.body.style.left = '0';
    document.body.style.right = '0';
    document.body.style.width = '100%';
    document.body.style.overflow = 'hidden';
    if (!scrollLockBound) {
      scrollLockBound = true;
      document.addEventListener('touchmove', onPmTouchMoveLock, { passive: false, capture: true });
      document.addEventListener('wheel', onPmWheelLock, { passive: false, capture: true });
    }
  }

  function unlockBodyScroll() {
    document.documentElement.classList.remove('pm-chat-open');
    document.body.classList.remove('pm-chat-open');
    document.body.style.position = '';
    document.body.style.top = '';
    document.body.style.left = '';
    document.body.style.right = '';
    document.body.style.width = '';
    document.body.style.overflow = '';
    try { window.scrollTo(0, bodyScrollY || 0); } catch (_) {}
  }

  function resetMobileModalGeometry() {
    if (!modal) return;
    modal.style.top = '';
    modal.style.left = '';
    modal.style.width = '';
    modal.style.height = '';
    modal.style.right = '';
    modal.style.bottom = '';
    modal.style.setProperty('--pm-keyboard-inset', '0px');
    modal.style.removeProperty('--pm-vv-height');
  }

  function applyKeyboardInset() {
    if (!modal || modal.hidden) return;
    if (!isMobilePm()) {
      resetMobileModalGeometry();
      return;
    }
    // Pin the entire chat shell to the visual viewport so nothing from the
    // leaderboard peeks through above/below the keyboard.
    var vv = window.visualViewport;
    var top = 0;
    var left = 0;
    var width = window.innerWidth;
    var height = window.innerHeight;
    if (vv) {
      top = Math.round(vv.offsetTop);
      left = Math.round(vv.offsetLeft);
      width = Math.round(vv.width);
      height = Math.round(vv.height);
    }
    modal.style.top = top + 'px';
    modal.style.left = left + 'px';
    modal.style.width = width + 'px';
    modal.style.height = height + 'px';
    modal.style.right = 'auto';
    modal.style.bottom = 'auto';
    modal.style.setProperty('--pm-vv-height', height + 'px');
    modal.style.setProperty('--pm-keyboard-inset', '0px');
    // After viewport shrinks for the keyboard, pin the thread to the last message.
    scrollThreadToBottom();
  }

  function bindKeyboardHandlers() {
    if (keyboardBound) return;
    keyboardBound = true;
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', applyKeyboardInset);
      window.visualViewport.addEventListener('scroll', applyKeyboardInset);
    }
    window.addEventListener('resize', applyKeyboardInset);
    window.addEventListener('orientationchange', function () {
      window.setTimeout(applyKeyboardInset, 50);
      window.setTimeout(applyKeyboardInset, 250);
    });
  }

  function setMoreMenuOpen(open) {
    if (!modal) return;
    var menu = modal.querySelector('[data-pm-more-menu]');
    var toggle = modal.querySelector('[data-pm-more-toggle]');
    if (!menu || !toggle) return;
    menu.hidden = !open;
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  function closeMoreMenu() {
    setMoreMenuOpen(false);
  }

  function openModal(userId, label, labelColor, opts) {
    opts = opts || {};
    if (!ensureModal()) return;
    activeUserId = userId;
    activeLabel = label || '';
    activeLabelColor = labelColor || '';
    activeFromVault = Boolean(opts.fromVault);
    activeOnline = false;
    activeTyping = false;
    lastThreadMsgId = 0;
    blockedByMe = false;
    activeArchived = false;
    setModalTitle(activeLabel, activeLabelColor);
    if (input) input.value = '';
    stopRecording(true);
    clearPendingMedia();
    pendingEphemeral = false;
    syncEphemeralButton();
    closePicker();
    setError('');
    updateBlockButtons(false);
    updateArchiveButton(false);
    setComposeEnabled(true);
    updateCounter();
    modal.hidden = false;
    modal.classList.toggle('pm-modal--mobile', isMobilePm());
    lockBodyScroll();
    bindKeyboardHandlers();
    applyKeyboardInset();
    // Do not autofocus the composer on mobile (avoids keyboard + zoom).
    if (input && !isMobilePm()) {
      try { input.focus({ preventScroll: true }); } catch (_) { try { input.focus(); } catch (__) {} }
    }
    loadThread();
    startThreadPolling();
    pingPresence();
  }

  function shouldLockVaultOnClose() {
    if (activeFromVault || activeArchived) return true;
    try {
      if (window.GuezPrivateMessageNotifications
        && typeof window.GuezPrivateMessageNotifications.isVaultOpen === 'function'
        && window.GuezPrivateMessageNotifications.isVaultOpen()) {
        return true;
      }
    } catch (_) { /* ignore */ }
    return false;
  }

  function lockVaultAfterClose() {
    try {
      if (window.GuezPrivateMessageNotifications
        && typeof window.GuezPrivateMessageNotifications.lockVault === 'function') {
        window.GuezPrivateMessageNotifications.lockVault();
        return;
      }
    } catch (_) { /* ignore */ }
  }

  function closeModal() {
    if (!modal) return;
    // Private / vault threads: always re-lock on close (desktop + mobile),
    // including when the X is used. Detect via fromVault, archived flag, or
    // vault still open in the background (preserveVault while chatting).
    var lockVault = shouldLockVaultOnClose();
    stopThreadPolling();
    if (typingTimer) {
      clearTimeout(typingTimer);
      typingTimer = null;
    }
    if (activeUserId) sendTypingSignal(false);
    stopRecording(true);
    clearEphemeralTimers();
    closePicker();
    closeMoreMenu();
    recordHoldActive = false;
    modal.hidden = true;
    modal.classList.remove('pm-modal--mobile');
    resetMobileModalGeometry();
    unlockBodyScroll();
    activeUserId = null;
    activeLabel = '';
    activeLabelColor = '';
    activeFromVault = false;
    activeOnline = false;
    activeTyping = false;
    lastThreadMsgId = 0;
    blockedByMe = false;
    activeArchived = false;
    pendingEphemeral = false;
    clearPendingMedia();
    setError('');
    updateBlockButtons(false);
    updateArchiveButton(false);
    setComposeEnabled(true);
    updatePresenceUi();
    // Closing a secret conversation locks the vault immediately (sync).
    // User must re-enter their personal code to open private chats again.
    if (lockVault) {
      lockVaultAfterClose();
    }
  }

  function loadThread() {
    if (!activeUserId || !threadEl) return;
    threadEl.innerHTML = '<p class="pm-modal__empty">' + escapeHtml(t('pm.loading')) + '</p>';
    fetch('/api/messages/thread/' + encodeURIComponent(activeUserId), { credentials: 'same-origin' })
      .then(function (res) { return res.json().then(function (data) { return { ok: res.ok, status: res.status, data: data }; }); })
      .then(function (result) {
        if (!result.ok) {
          if (result.data && result.data.blocked) {
            updateBlockButtons(Boolean(result.data.blockedByMe));
            setComposeEnabled(false);
            threadEl.innerHTML = '<p class="pm-modal__empty">' + escapeHtml(result.data.error || t('blocks.unavailable')) + '</p>';
            return;
          }
          throw new Error(result.data && result.data.error ? result.data.error : 'Failed to load messages.');
        }
        if (result.data.otherUser) {
          if (result.data.otherUser.characterName) activeLabel = result.data.otherUser.characterName;
          if (result.data.otherUser.characterColor) activeLabelColor = result.data.otherUser.characterColor;
          if (typeof result.data.otherUser.online === 'boolean') activeOnline = result.data.otherUser.online;
          if (typeof result.data.otherUser.typing === 'boolean') activeTyping = result.data.otherUser.typing;
          setModalTitle(activeLabel, activeLabelColor);
        } else {
          if (typeof result.data.online === 'boolean') activeOnline = result.data.online;
          if (typeof result.data.typing === 'boolean') activeTyping = result.data.typing;
          updatePresenceUi();
        }
        updateBlockButtons(Boolean(result.data.blockedByMe));
        updateArchiveButton(Boolean(result.data.archived));
        if (result.data.mediaLimits) {
          if (result.data.mediaLimits.imageMaxBytes) imageMaxBytes = Number(result.data.mediaLimits.imageMaxBytes) || imageMaxBytes;
          if (result.data.mediaLimits.videoMaxBytes) videoMaxBytes = Number(result.data.mediaLimits.videoMaxBytes) || videoMaxBytes;
          if (result.data.mediaLimits.audioMaxBytes) audioMaxBytes = Number(result.data.mediaLimits.audioMaxBytes) || audioMaxBytes;
          if (result.data.mediaLimits.ephemeralViewSeconds) {
            var eps = Number(result.data.mediaLimits.ephemeralViewSeconds);
            if (eps > 0) PM_EPHEMERAL_SECONDS = eps;
          }
        }
        setComposeEnabled(true);
        renderThread(result.data.messages || []);
        refreshInboxLists();
      })
      .catch(function (err) {
        threadEl.innerHTML = '<p class="pm-modal__empty">' + escapeHtml(err.message || t('pm.errorLoad')) + '</p>';
      });
  }

  function clearConversation() {
    if (!activeUserId) return;
    var confirmMsg = t('pm.clearConfirm');
    pmConfirm(confirmMsg, { title: t('pm.clear'), danger: true })
      .then(function (ok) {
        if (!ok) return null;
        setError('');
        return fetch('/api/messages/thread/' + encodeURIComponent(activeUserId) + '/clear', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ _csrf: csrfToken() })
        });
      })
      .then(function (res) {
        if (!res) return null;
        return res.json().then(function (data) { return { ok: res.ok, data: data }; });
      })
      .then(function (result) {
        if (!result) return;
        if (!result.ok) throw new Error(result.data && result.data.error ? result.data.error : 'Request failed.');
        renderThread([]);
        refreshInboxLists();
      })
      .catch(function (err) {
        setError(err.message || t('pm.errorClear'));
      });
  }

  /** @returns {Promise<string|null>} */
  function promptArchivePinSetup() {
    var intro = t('pm.archivePinSetupIntro');
    var chain = intro ? pmAlert(intro, { title: t('pm.archive') }) : Promise.resolve();
    return chain
      .then(function () {
        return pmPrompt(t('pm.archivePinSetup'), {
          title: t('pm.archive'),
          password: true,
          placeholder: '••••',
          hint: t('pm.archivePinTooShort')
        });
      })
      .then(function (pin) {
        if (pin == null) return null;
        pin = String(pin).trim();
        if (pin.length < 4) {
          setError(t('pm.archivePinTooShort'));
          return null;
        }
        return pmPrompt(t('pm.archivePinConfirm'), {
          title: t('pm.archive'),
          password: true,
          placeholder: '••••'
        }).then(function (confirmPin) {
          if (confirmPin == null) return null;
          if (String(confirmPin).trim() !== pin) {
            setError(t('pm.archivePinMismatch'));
            return null;
          }
          return pin;
        });
      });
  }

  function setupArchivePin(pin) {
    return fetch('/api/messages/archive-pin', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ pin: pin, confirm: pin, _csrf: csrfToken() })
    }).then(function (res) {
      return res.json().then(function (data) { return { ok: res.ok, data: data }; });
    }).then(function (result) {
      if (!result.ok) throw new Error(result.data && result.data.error ? result.data.error : 'Could not save code.');
      return result.data;
    });
  }

  function fetchArchivePinStatus() {
    return fetch('/api/messages/archive-pin', {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    }).then(function (res) {
      return res.json().then(function (data) { return { ok: res.ok, data: data }; });
    }).then(function (result) {
      if (!result.ok) return { hasPin: false };
      return result.data || { hasPin: false };
    }).catch(function () { return { hasPin: false }; });
  }

  function postArchive(nextArchived) {
    return fetch('/api/messages/thread/' + encodeURIComponent(activeUserId) + '/archive', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ archived: nextArchived, _csrf: csrfToken() })
    }).then(function (res) {
      return res.json().then(function (data) { return { ok: res.ok, status: res.status, data: data }; });
    });
  }

  function archiveConversation() {
    if (!activeUserId) return;
    var nextArchived = !activeArchived;
    var confirmKey = nextArchived ? 'pm.archiveConfirm' : 'pm.unarchiveConfirm';
    var confirmMsg = t(confirmKey);
    setError('');

    pmConfirm(confirmMsg, {
      title: t(nextArchived ? 'pm.archive' : 'pm.unarchive'),
      danger: false
    })
      .then(function (ok) {
        if (!ok) throw new Error('cancelled');
        if (!nextArchived) return null;
        return fetchArchivePinStatus().then(function (status) {
          if (status && status.hasPin) return null;
          return promptArchivePinSetup().then(function (pin) {
            if (!pin) throw new Error('cancelled');
            return setupArchivePin(pin);
          });
        });
      })
      .then(function () { return postArchive(nextArchived); })
      .then(function (result) {
        if (!result.ok) {
          if (result.data && result.data.needsPinSetup) {
            return promptArchivePinSetup().then(function (pin) {
              if (!pin) throw new Error('cancelled');
              return setupArchivePin(pin).then(function () { return postArchive(true); });
            });
          }
          throw new Error(result.data && result.data.error ? result.data.error : 'Request failed.');
        }
        return result;
      })
      .then(function (result) {
        if (!result || !result.ok) {
          if (result && result.data && result.data.error) throw new Error(result.data.error);
          return;
        }
        updateArchiveButton(Boolean(result.data.archived));
        refreshInboxLists();
        if (result.data.archived) {
          closeModal();
        }
      })
      .catch(function (err) {
        if (err && err.message === 'cancelled') return;
        setError((err && err.message) || t('pm.errorArchive'));
      });
  }

  function blockUser(unblock) {
    if (!activeUserId) return;
    var method = unblock ? 'DELETE' : 'POST';
    var confirmMsg = unblock ? t('blocks.unblockConfirm') : t('blocks.blockConfirm');
    pmConfirm(confirmMsg, {
      title: t(unblock ? 'blocks.unblock' : 'blocks.blockBtn'),
      danger: !unblock
    })
      .then(function (ok) {
        if (!ok) return null;
        return fetch('/api/blocks/' + encodeURIComponent(activeUserId), {
          method: method,
          credentials: 'same-origin',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({ _csrf: csrfToken() })
        });
      })
      .then(function (res) {
        if (!res) return null;
        return res.json().then(function (data) { return { ok: res.ok, data: data }; });
      })
      .then(function (result) {
        if (!result) return;
        if (!result.ok) throw new Error(result.data && result.data.error ? result.data.error : 'Request failed.');
        if (unblock) {
          updateBlockButtons(false);
          setComposeEnabled(true);
          loadThread();
        } else {
          updateBlockButtons(true);
          setComposeEnabled(false);
          if (threadEl) {
            threadEl.innerHTML = '<p class="pm-modal__empty">' + escapeHtml(t('blocks.blockedNotice')) + '</p>';
          }
        }
      })
      .catch(function (err) {
        setError(err.message || t('blocks.error'));
      });
  }

  function sendMessage(evt) {
    if (evt && evt.preventDefault) evt.preventDefault();
    if (!activeUserId || !input || input.disabled) return;
    if (recording) stopRecording(false);
    var body = input.value.trim();
    if (!body && !pendingMediaFile) return;
    setError('');
    if (sendBtn) sendBtn.disabled = true;

    var req;
    if (pendingMediaFile) {
      var fd = new FormData();
      fd.append('recipientId', String(activeUserId));
      fd.append('body', body);
      fd.append('_csrf', csrfToken());
      if (pendingMediaKind === 'audio') fd.append('mediaKind', 'audio');
      if (pendingEphemeral && pendingMediaKind !== 'audio') fd.append('ephemeral', '1');
      var fileName = pendingMediaFile.name || (pendingMediaKind === 'audio' ? 'voice.webm' : 'media');
      fd.append('media', pendingMediaFile, fileName);
      req = fetch('/api/messages/send-media', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
        body: fd
      });
    } else {
      req = fetch('/api/messages/send', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ recipientId: activeUserId, body: body, _csrf: csrfToken() })
      });
    }

    req
      .then(function (res) { return res.json().then(function (data) { return { ok: res.ok, data: data }; }); })
      .then(function (result) {
        if (!result.ok) throw new Error(result.data && result.data.error ? result.data.error : 'Send failed.');
        input.value = '';
        clearPendingMedia();
        // Keep view-once toggle as user left it for multi-sends of photos.
        syncEphemeralButton();
        updateCounter();
        loadThread();
      })
      .catch(function (err) {
        setError(err.message || t('pm.errorSend'));
      })
      .finally(function () {
        updateCounter();
      });
  }

  function bindEvents() {
    if (eventsBound) return;
    eventsBound = true;

    // Keep caret while typing / selecting in the compose box.
    document.addEventListener('selectionchange', function () {
      try {
        if (!modal || modal.hidden) return;
        if (document.activeElement && document.activeElement.getAttribute
          && document.activeElement.getAttribute('data-pm-input') != null) {
          rememberComposeSelection();
        }
      } catch (_) {}
    });
    document.addEventListener('keyup', function (e) {
      if (e.target && e.target.getAttribute && e.target.getAttribute('data-pm-input') != null) {
        rememberComposeSelection();
      }
    }, true);
    document.addEventListener('mouseup', function (e) {
      if (e.target && e.target.getAttribute && e.target.getAttribute('data-pm-input') != null) {
        rememberComposeSelection();
      }
    }, true);
    document.addEventListener('blur', function (e) {
      if (e.target && e.target.getAttribute && e.target.getAttribute('data-pm-input') != null) {
        rememberComposeSelection();
      }
    }, true);

    // Document capture: pointerdown FIRST (before focus moves to the button).
    document.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button !== 0) return;
      var tEl = resolvePickerEventTarget(e);
      if (!tEl) return;
      if (!tEl.closest('[data-pm-picker]')) return;
      if (!tEl.closest('[data-pm-em-idx], .pm-modal__emoji-item, [data-pm-emoji-cat], [data-pm-picker-close]')) return;
      handleEmojiPickerEvent(e);
    }, true);
    document.addEventListener('mousedown', function (e) {
      if (e.button != null && e.button !== 0) return;
      var tEl = resolvePickerEventTarget(e);
      if (!tEl) return;
      if (!tEl.closest('[data-pm-picker]')) return;
      if (!tEl.closest('[data-pm-em-idx], .pm-modal__emoji-item, [data-pm-emoji-cat], [data-pm-picker-close]')) return;
      handleEmojiPickerEvent(e);
    }, true);
    document.addEventListener('click', function (e) {
      var tEl = resolvePickerEventTarget(e);
      if (!tEl || !tEl.closest('[data-pm-picker]')) return;
      handleEmojiPickerEvent(e);
    }, true);

    document.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-pm-open]');
      if (!btn) return;
      var userId = Number(btn.dataset.pmUserId);
      if (!Number.isFinite(userId)) return;
      e.preventDefault();
      window.guezPmOpen(userId, btn.dataset.pmLabel || btn.dataset.pmUsername || '', btn.dataset.pmLabelColor || '');
    });

    document.addEventListener('click', function (e) {
      if (!modal || modal.hidden) return;
      if (e.target === backdrop) closeModal();
    });

    document.addEventListener('click', function (e) {
      var markUnreadBtn = e.target.closest('[data-pm-mark-unread]');
      if (markUnreadBtn && modal && !modal.hidden) {
        e.preventDefault();
        e.stopPropagation();
        var messageId = Number(markUnreadBtn.getAttribute('data-pm-mark-unread'));
        var bubbleEl = markUnreadBtn.closest('[data-pm-message-id]');
        markMessageUnread(messageId, bubbleEl);
        return;
      }
      var deleteMsgBtn = e.target.closest('[data-pm-delete-msg]');
      if (deleteMsgBtn && modal && !modal.hidden) {
        e.preventDefault();
        e.stopPropagation();
        var delId = Number(deleteMsgBtn.getAttribute('data-pm-delete-msg'));
        var delBubble = deleteMsgBtn.closest('[data-pm-message-id]');
        deleteMessageForMe(delId, delBubble);
        return;
      }
      var formatBtn = e.target.closest('[data-pm-format]');
      if (formatBtn && modal && !modal.hidden) {
        e.preventDefault();
        applyTextFormat(formatBtn.getAttribute('data-pm-format'));
        return;
      }
      if (e.target.closest('[data-pm-attach-clear]')) {
        e.preventDefault();
        clearPendingMedia();
        return;
      }
      if (e.target.closest('[data-pm-attach]')) {
        e.preventDefault();
        closePicker();
        if (attachInput && !attachInput.disabled) attachInput.click();
        return;
      }
      if (e.target.closest('[data-pm-emoji-btn]')) {
        // Toolbar emoji toggle only (not picker items / tabs).
        if (e.target.closest('[data-pm-picker], [data-pm-em-idx], .pm-modal__emoji-item, [data-pm-emoji-cat]')) {
          return;
        }
        e.preventDefault();
        rememberComposeSelection();
        if (emojiBtn && !emojiBtn.disabled) openPicker('emoji');
        return;
      }
      if (e.target.closest('[data-pm-ephemeral]')) {
        e.preventDefault();
        if (ephemeralBtn && !ephemeralBtn.disabled && !ephemeralBtn.hidden) {
          if (pendingMediaKind === 'audio' || !pendingMediaFile) {
            pendingEphemeral = false;
          } else {
            pendingEphemeral = !pendingEphemeral;
          }
          syncEphemeralButton();
          renderAttachPreview();
        }
        return;
      }
      var onceBtn = e.target.closest('[data-pm-open-once]');
      if (onceBtn && modal && !modal.hidden) {
        e.preventDefault();
        e.stopPropagation();
        openEphemeralOnce(
          Number(onceBtn.getAttribute('data-pm-open-once')),
          onceBtn.getAttribute('data-pm-once-kind') || 'image',
          onceBtn
        );
        return;
      }
      var closeHit = e.target.closest('[data-pm-close]');
      if (closeHit && modal && modal.contains(closeHit) && !modal.hidden) {
        e.preventDefault();
        e.stopPropagation();
        closeModal();
        return;
      }
      if (e.target.closest('[data-pm-clear]')) {
        e.preventDefault();
        clearConversation();
        return;
      }
      if (e.target.closest('[data-pm-archive]')) {
        e.preventDefault();
        archiveConversation();
        return;
      }
      if (e.target.closest('[data-pm-more-toggle]')) {
        e.preventDefault();
        e.stopPropagation();
        var menu = modal && modal.querySelector('[data-pm-more-menu]');
        setMoreMenuOpen(Boolean(menu && menu.hidden));
        return;
      }
      if (e.target.closest('[data-pm-block]') && !e.target.closest('[data-pm-unblock]')) {
        closeMoreMenu();
        blockUser(false);
        return;
      }
      if (e.target.closest('[data-pm-unblock]')) {
        closeMoreMenu();
        blockUser(true);
        return;
      }
      // Close overflow menu on any other click inside the modal chrome.
      if (modal && !modal.hidden && !e.target.closest('[data-pm-more]')) {
        closeMoreMenu();
      }
    });

    document.addEventListener('submit', function (e) {
      if (!form || e.target !== form) return;
      sendMessage(e);
    });

    document.addEventListener('input', function (e) {
      if (!e.target || e.target.getAttribute('data-pm-input') == null) return;
      if (e.target !== input) input = e.target;
      rememberComposeSelection();
      updateCounter();
      if (modal && !modal.hidden) {
        scrollThreadToBottom();
        if (String(e.target.value || '').trim()) scheduleTypingSignal();
      }
    });

    document.addEventListener('change', function (e) {
      if (e.target && e.target.getAttribute && e.target.getAttribute('data-pm-once-toggle') != null) {
        pendingEphemeral = Boolean(e.target.checked);
        if (pendingMediaKind === 'audio') pendingEphemeral = false;
        syncEphemeralButton();
        return;
      }
      if (!attachInput || e.target !== attachInput) return;
      onAttachSelected();
    });

    // Hold-to-record (WhatsApp style): pointer + touch (iOS needs touchstart preventDefault to kill loupe).
    document.addEventListener('pointerdown', function (e) {
      var btn = e.target.closest('[data-pm-voice]');
      if (!btn || !modal || modal.hidden) return;
      if (btn.disabled) return;
      onVoicePointerDown(e);
    }, { passive: false });
    document.addEventListener('pointermove', function (e) {
      if (!recordHoldActive) return;
      onVoicePointerMove(e);
    }, { passive: true });
    document.addEventListener('pointerup', function (e) {
      if (!recordHoldActive) return;
      onVoicePointerUp(e);
    }, { passive: false });
    document.addEventListener('pointercancel', function () {
      onVoicePointerCancel();
    });
    // iOS Safari: preventDefault on touchstart kills the text magnifier / callout.
    // When Pointer Events exist, recording is driven by pointer* only (avoid double-start).
    document.addEventListener('touchstart', function (e) {
      var btn = e.target.closest('[data-pm-voice]');
      if (!btn || !modal || modal.hidden || btn.disabled) return;
      if (e.cancelable) e.preventDefault();
      if (window.PointerEvent) return;
      if (recordHoldActive) return;
      var t = e.touches && e.touches[0];
      onVoicePointerDown({
        button: 0,
        pointerId: 'touch',
        clientX: t ? t.clientX : 0,
        clientY: t ? t.clientY : 0,
        preventDefault: function () {},
        stopPropagation: function () {},
        touches: e.touches
      });
    }, { passive: false, capture: true });
    document.addEventListener('touchmove', function (e) {
      var onVoice = e.target.closest('[data-pm-voice]') || recordHoldActive;
      if (!onVoice) return;
      if (recordHoldActive && e.cancelable) e.preventDefault();
      if (window.PointerEvent) return;
      if (!recordHoldActive) return;
      var t = e.touches && e.touches[0];
      onVoicePointerMove({
        pointerId: 'touch',
        clientX: t ? t.clientX : recordStartX,
        clientY: t ? t.clientY : recordStartY,
        touches: e.touches
      });
    }, { passive: false, capture: true });
    document.addEventListener('touchend', function (e) {
      if (!recordHoldActive) return;
      if (e.cancelable) e.preventDefault();
      if (window.PointerEvent) return;
      onVoicePointerUp({ pointerId: 'touch', preventDefault: function () {} });
    }, { passive: false, capture: true });
    document.addEventListener('touchcancel', function () {
      if (window.PointerEvent) return;
      onVoicePointerCancel();
    }, { capture: true });
    // Prevent long-press context menu / text selection on mic.
    document.addEventListener('contextmenu', function (e) {
      if (e.target.closest('[data-pm-voice]') || e.target.closest('.pm-modal__toolbar')) e.preventDefault();
    });
    document.addEventListener('selectstart', function (e) {
      if (e.target.closest('[data-pm-voice]') || recordHoldActive) e.preventDefault();
    });

    document.addEventListener('keydown', function (e) {
      if (!input || e.target !== input || input.disabled) return;
      if (e.ctrlKey || e.metaKey) {
        if (e.key === 'b' || e.key === 'B') {
          e.preventDefault();
          applyTextFormat('bold');
          return;
        }
        if (e.key === 'i' || e.key === 'I') {
          e.preventDefault();
          applyTextFormat('italic');
          return;
        }
      }
      if (e.key !== 'Enter' || e.shiftKey) return;
      e.preventDefault();
      if (!input.value.trim() && !pendingMediaFile) return;
      sendMessage(e);
    });

    document.addEventListener('keydown', function (evt) {
      if (evt.key !== 'Escape' || !modal || modal.hidden) return;
      if (activePicker) {
        evt.preventDefault();
        closePicker();
        return;
      }
      closeModal();
    });

    // Keyboard open/close: reflow shell and keep last message in view.
    document.addEventListener('focusin', function (e) {
      if (!modal || modal.hidden) return;
      if (!modal.contains(e.target)) return;
      applyKeyboardInset();
      scrollThreadToBottom();
    });
    document.addEventListener('focusout', function (e) {
      if (!modal || modal.hidden) return;
      window.setTimeout(function () {
        applyKeyboardInset();
        scrollThreadToBottom();
      }, 80);
    });
    window.addEventListener('guez:langchange', function () {
      if (!modal || modal.hidden) return;
      setModalTitle(activeLabel, activeLabelColor);
      updateVoiceButton();
      syncEphemeralButton();
    });
  }

  window.guezPmOpen = function (userId, label, labelColor, opts) {
    var id = Number(userId);
    if (!Number.isFinite(id) || id <= 0) return;
    openModal(id, label || '', labelColor || '', opts || {});
  };

  // Debug / external helpers (safe to call from the console).
  window.guezPmInsertEmoji = insertEmojiAtCursor;
  window.guezPmAssetVer = PM_ASSET_VER;

  function handleOpenPmQuery() {
    // Never auto-open a conversation from the URL — only surface the inbox panel
    // so the user can choose when to open a chat.
    var params = new URLSearchParams(window.location.search);
    var openPmParam = Number(params.get('openPm'));
    if (!Number.isFinite(openPmParam) || openPmParam <= 0) return;
    params.delete('openPm');
    var qs = params.toString();
    history.replaceState(null, '', window.location.pathname + (qs ? '?' + qs : '') + window.location.hash);
    if (window.GuezPrivateMessageNotifications && window.GuezPrivateMessageNotifications.openPanel) {
      window.GuezPrivateMessageNotifications.openPanel();
    }
  }

  if (document.getElementById('pm-modal')) {
    ensureModal();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', handleOpenPmQuery);
  } else {
    handleOpenPmQuery();
  }
})();