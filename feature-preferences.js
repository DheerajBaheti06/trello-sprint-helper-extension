/* Local display preferences. Trello cards and board data are never changed here. */
var s4tPreferences = (function () {
    var key = 's4t-feature-preferences-v1', values = {}, modal, style;
    var featureIcons = {
        members: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/><circle cx="9" cy="7" r="4"/></svg>',
        attention: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="currentColor" fill-opacity="0.18"/><circle cx="16" cy="12" r="2" fill="currentColor" fill-opacity="0.18"/><circle cx="8" cy="18" r="2" fill="currentColor" fill-opacity="0.18"/></svg>',
        cardsList: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M9 8h7M9 12h7M9 16h7M7 8h.01M7 12h.01M7 16h.01"/></svg>',
        eow: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18M8 16l2 2 5-5"/></svg>',
        titlePoints: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4a6 6 0 0 0 0 16"/><path d="M9 4a6 6 0 0 1 0 16"/><path d="M15 4h2v16h-2"/><path d="M20 4h-2v16h2"/></svg>',
        cardPeek: '<i class="fi fi-tr-registration-paper" aria-hidden="true"><svg viewBox="0 0 512 512" width="14" height="14" fill="currentColor" stroke="currentColor" stroke-width="24" stroke-linejoin="round" stroke-linecap="round" fill-rule="evenodd" aria-hidden="true"><path d="M56 0 L227 0 L233 4 L235 9 L233 17 L228 21 L112 21 L123 38 L128 56 L128 454 L131 465 L137 475 L150 486 L168 491 L184 489 L196 483 L206 473 L210 466 L213 456 L215 431 L223 413 L239 396 L256 387 L269 384 L405 384 L405 329 L409 322 L419 320 L425 324 L427 329 L427 384 L456 384 L472 388 L489 398 L501 411 L508 424 L512 440 L512 456 L510 466 L503 482 L489 498 L472 508 L456 512 L163 512 L147 508 L137 503 L120 488 L112 475 L107 458 L107 128 L56 128 L40 124 L30 119 L11 101 L4 88 L0 72 L0 56 L2 46 L14 23 L32 8 L40 4 Z M362 0 L385 0 L409 4 L441 17 L464 33 L479 48 L495 71 L507 100 L512 127 L512 150 L506 181 L494 208 L481 227 L462 246 L440 261 L410 273 L389 277 L358 277 L337 273 L317 266 L291 251 L270 232 L252 207 L240 179 L235 154 L235 123 L239 102 L251 72 L266 50 L285 31 L302 19 L331 6 Z M62 21 L54 22 L40 28 L28 40 L24 48 L21 61 L22 74 L28 88 L40 100 L54 106 L106 107 L107 61 L106 54 L100 40 L86 27 L74 22 Z M368 21 L346 24 L323 32 L303 44 L283 63 L270 82 L261 103 L256 128 L256 149 L260 171 L272 199 L287 219 L300 231 L315 241 L341 252 L363 256 L383 256 L409 251 L430 242 L449 229 L464 214 L474 200 L484 179 L490 155 L491 133 L489 116 L482 93 L467 67 L451 50 L433 37 L414 28 L390 22 Z M436 106 L442 107 L447 112 L448 120 L446 124 L384 184 L370 191 L353 192 L340 188 L334 184 L311 160 L309 160 L299 148 L299 140 L303 135 L314 134 L347 167 L357 171 L365 170 L371 167 L425 113 Z M275 405 L264 407 L255 411 L242 423 L235 440 L234 460 L231 471 L219 491 L451 491 L464 488 L476 481 L484 472 L490 458 L490 438 L484 424 L472 412 L458 406 Z"/></svg></i>',
        charts: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M10 3a9 9 0 1 0 11 11H10V3Z"/><path d="M14 2v8h8a9 9 0 0 0-8-8Z"/></svg>',
        hideNativeFilter: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/><line x1="3" y1="3" x2="21" y2="21"/></svg>',
        checkAll: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="m8 12 3 3 5-6"/></svg>',
        commentScroll: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18M7 7l5-4 5 4M7 17l5 4 5-4"/></svg>',
        leftNav: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="5" cy="5" r="2" fill="currentColor"/><circle cx="5" cy="12" r="2"/><circle cx="5" cy="19" r="2"/><path d="M11 5h9M11 12h9M11 19h9"/></svg>',
        cardCopy: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/></svg>',
        commentCopy: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>',
        cardShare: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V3m-4 4 4-4 4 4M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8"/></svg>',
        commentSearch: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.35-4.35"/></svg>',
        reviewMode: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M14 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6M7 7h4M7 11h3M7 15h3"/><circle cx="16" cy="7" r="4"/><path d="m19 10 3 3"/></svg>',
        laserPointer: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m5 14 9-9 5 5-9 9-5-5Zm-1 1-2 6 6-2M13 6l5 5"/><path d="M13 21h8" stroke="#ef3340" stroke-width="2.5"/></svg>',
        exportCards: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/></svg>'
    };
    // Third value: the tooltip. A list of [name, text] shows one row for each, with a divider between them.
    var groups = [
        ['Board features', [
            // ['members', 'Members Burndown', 'Team and member points, progress and card counts.', '#membersBurndownLink, #s4t-modal-overlay'],
            ['attention', 'Attention filters', 'Find cards that need updates, such as missing points or labels.', '#s4t-attention-controls, #s4t-attention-panel'],
            ['cardsList', 'Cards List', 'Select cards and create Slack messages.', '#s4t-cards-launch, #s4t-cards-overlay'],
            ['eow', 'EOW Update', 'Create a member’s weekly Slack update.', '#s4t-eow-launch, #s4t-eow-overlay'],
            ['exportCards', 'Export Cards', [['Download', 'Pick your columns and save the cards as Excel or CSV.'], ['Google Sheets', 'Copy the same sheet and paste it into Google Sheets.']], '#s4t-export-launch, #s4t-export-overlay, #s4t-burndown-export-btn, .js-export-excel, #s4t-excel-export-menu-item, .s4t-menu-excel-item, .s4t-menu-excel-export, li:has(> .js-export-excel), li:has(> #s4t-excel-export-menu-item)']
        ]],
        ['Charts', [
            ['charts', 'Sprint charts', [['Points by developer', 'See how the points are shared in the team.'], ['Cards by label', 'See how many cards each label has.'], ['Pop-out', 'Open a chart in its own window.']], '#s4t-charts-action, .s4t-chart-overlay']
        ]],
        ['Special', [
            ['hideNativeFilter', 'Hide Trello built-in filter', 'Hide Trello’s own filter button and clear its filters. Attention filters keep working.']
        ]],
        ['Card tools', [
            ['commentSearch', 'Comment search', 'Find text inside card comments.', '.s4t-comment-navigator'],
            ['cardShare', 'Share card link', 'Copy the card link from the button after comment search.', '.s4t-card-copy-share'],
            ['reviewMode', 'Review mode', 'Hide the left side of a card so comments get the full width.', '.s4t-comment-layout-toggle:not(.s4t-review-marker)'],
            ['laserPointer', 'Laser pointer', 'Draw temporary red marks on the title, description and comments.', '.s4t-review-marker'],
            ['checkAll', 'Checklist tools', [['Check All', 'Tick every item of a checklist in one click.'], ['Expand', 'Open a checklist in a wide view to read long items.']], '.s4t-checklist-actions'],
            ['cardCopy', 'Copy title and description', [['Title', 'Copy the card title without its points.'], ['Description', 'Copy the full description with its formatting.']], '.s4t-card-copy-title, .s4t-card-copy-description'],
            ['leftNav', 'Quick navigation', [['Arrows', 'Go to the top or bottom of the card details.'], ['Dots', 'One dot for each section. Click a dot to jump there.'], ['⇄ Switch', 'Only one of the two is used at a time.']]],
            ['commentScroll', 'Comment scroll arrows', 'Move to the top or bottom of comments.', '.s4t-comment-jumps[aria-label="Scroll comments"]'],
            ['commentCopy', 'Copy comments', 'Copy a comment with formatting in one click.', '.s4t-card-copy-comment']
        ]],
        ['Card listing', [
            ['titlePoints', 'View points (Quick editing)', [['( ) Assigned', 'Highlight the assigned points in the card title.'], ['[ ] Completed', 'Highlight the completed points in the card title.'], ['Quick editing', 'Click the title to change either number.']]],
            ['cardPeek', 'Quick View (Peek Out)', 'Hover the icon on a card to see its description, checklists and comment status without opening it.', '.s4t-card-peek-btn, .s4t-card-peek-popover, .s4t-card-peek-backdrop']
        ]]
    ];
    var ids = new Set(groups.flatMap(function (group) { return group[1].map(function (entry) { return entry[0]; }); }));
    function clean(saved) {
        var next = {};
        if (saved && typeof saved === 'object' && !Array.isArray(saved)) ids.forEach(function (id) { if (typeof saved[id] === 'boolean') next[id] = saved[id]; });
        if (saved && ['native', 'times', 'georgia'].includes(saved.fontFamily)) next.fontFamily = saved.fontFamily;
        if (saved && saved.leftNavStyle === 'dots') next.leftNavStyle = 'dots';
        if (saved && typeof saved.sheetsDeploymentId === 'string') next.sheetsDeploymentId = saved.sheetsDeploymentId.trim();
        if (saved && typeof saved.sheetsVerified === 'boolean') next.sheetsVerified = saved.sheetsVerified;
        else if (next.sheetsDeploymentId && typeof localStorage !== 'undefined' && localStorage.getItem('s4t_sheets_verified') === 'true') next.sheetsVerified = true;
        return next;
    }
    try { values = clean(JSON.parse(localStorage.getItem(key) || '{}')); } catch (_) {}
    // All features start checked; only an explicit saved opt-out disables one.
    function enabled(id) { return id === 'hideNativeFilter' ? values[id] === true : values[id] !== false; }
    function fontFamily() {
        if (values.fontFamily === 'times') return '"Times New Roman", Times, serif';
        if (values.fontFamily === 'georgia') return 'Georgia, "Times New Roman", serif';
        return document.body ? getComputedStyle(document.body).fontFamily : 'system-ui, sans-serif';
    }
    function apply() {
        document.documentElement.style.setProperty('--s4t-font-family', fontFamily());
        if (!style) { style = document.createElement('style'); style.id = 's4t-preference-styles'; (document.head || document.documentElement).appendChild(style); }
        var rules = [];
        groups.forEach(function (group) { group[1].forEach(function (entry) { if (!enabled(entry[0]) && entry[3]) rules.push(entry[3] + '{display:none!important}'); }); });
        if (enabled('hideNativeFilter')) rules.push('html:not([data-s4t-native-filter-recovery]) [data-testid="filter-popover-button"], html:not([data-s4t-native-filter-recovery]) [data-testid="board-filter-button"]{display:none!important}');
        if (enabled('members')) rules.push('#s4t-preferences-launch{display:none!important}');
        style.textContent = rules.join('\n');
        document.dispatchEvent(new Event('s4t-preferences-changed'));
        document.dispatchEvent(new Event('s4t-dismiss-tooltip'));
    }
    function save(next) {
        try { localStorage.setItem(key, JSON.stringify(next)); values = clean(next); apply(); return true; } catch (_) { return false; }
    }
    function open() {
        if (modal) { modal.querySelector('button').focus(); return; }
        var previous = document.activeElement;
        modal = document.createElement('div'); modal.id = 's4t-preferences-overlay';
        var dialog = document.createElement('section'); dialog.id = 's4t-preferences-dialog'; dialog.setAttribute('role','dialog'); dialog.setAttribute('aria-modal','true'); dialog.setAttribute('aria-labelledby','s4t-preferences-title');
        dialog.innerHTML =
            '<header>' +
                '<div class="s4t-pref-title-wrap">' +
                    '<span class="s4t-pref-brand-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10.17 4.93L10.44 2.12L13.56 2.12L13.83 4.93L15.71 5.71L17.88 3.91L20.09 6.12L18.29 8.29L19.07 10.17L21.88 10.44L21.88 13.56L19.07 13.83L18.29 15.71L20.09 17.88L17.88 20.09L15.71 18.29L13.83 19.07L13.56 21.88L10.44 21.88L10.17 19.07L8.29 18.29L6.12 20.09L3.91 17.88L5.71 15.71L4.93 13.83L2.12 13.56L2.12 10.44L4.93 10.17L5.71 8.29L3.91 6.12L6.12 3.91L8.29 5.71Z"/><circle cx="12" cy="12" r="3"/></svg></span>' +
                    '<div class="s4t-pref-title-stack"><h2 id="s4t-preferences-title">Settings</h2><span class="s4t-pref-count" aria-live="polite"></span></div>' +
                '</div>' +
                '<label class="s4t-pref-search-wrap">' +
                    '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.35-4.35"/></svg>' +
                    '<input type="search" class="s4t-pref-search-input" placeholder="Filter settings…" aria-label="Filter settings">' +
                '</label>' +
                '<button type="button" class="s4t-pref-close-btn" aria-label="Close settings">✕</button>' +
            '</header>' +
            '<div class="s4t-preferences-groups"></div>' +
            '<div class="s4t-pref-empty" hidden>No settings match your filter.</div>' +
            '<footer><span role="status"></span><span class="s4t-pref-hint">Hover a setting to see what it does. Saved in this browser for all Trello boards.</span><button type="button" class="s4t-pref-reset-btn"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg><span>Reset to defaults</span></button></footer>';
        var rules = document.createElement('button'); rules.type = 'button'; rules.id = 's4t-preferences-rules'; rules.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/></svg><span>Sprint Helper · Workflow rules</span>'; rules.onclick = function () { s4tWorkflowRules.open(rules); }; dialog.querySelector('footer').append(rules);
        var container = dialog.querySelector('.s4t-preferences-groups'), status = dialog.querySelector('[role="status"]'), countBadge = dialog.querySelector('.s4t-pref-count'), searchInput = dialog.querySelector('.s4t-pref-search-input'), emptyState = dialog.querySelector('.s4t-pref-empty');
        var statusTimer, statusClearTimer;
        function setStatus(message, isError) {
            clearTimeout(statusTimer);
            clearTimeout(statusClearTimer);
            status.textContent = message;
            status.classList.toggle('is-error', !!isError);
            status.classList.remove('is-pop', 'is-hiding');
            void status.offsetWidth;
            if (message) {
                status.classList.add('is-pop');
                statusTimer = setTimeout(function () {
                    status.classList.remove('is-pop');
                    status.classList.add('is-hiding');
                    statusClearTimer = setTimeout(function () {
                        status.textContent = '';
                        status.classList.remove('is-error', 'is-hiding');
                    }, 260);
                }, 3500);
            }
        }
        function updateActiveCount() {
            var total = 0, active = 0;
            groups.forEach(function (group) {
                group[1].forEach(function (entry) {
                    total++;
                    if (enabled(entry[0])) active++;
                });
            });
            countBadge.textContent = active + ' / ' + total + ' active';
            countBadge.classList.remove('is-pulse');
            void countBadge.offsetWidth;
            countBadge.classList.add('is-pulse');
        }
        // Splits text into lowercase words, so "ch" finds "Check" but not "unchanged".
        function filterWords(text) { return (text || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean); }
        function textOf(root, selector) { return Array.from(root.querySelectorAll(selector)).map(function (el) { return el.textContent; }).join(' '); }
        // What a filter item can match on, best first: its name, then its section heading.
        // Tooltip descriptions are left out on purpose: a match must be visible on the card.
        function filterTexts(item) {
            if (!item.matches('label')) return [textOf(item, 'legend, .s4t-pref-font-title, .s4t-preferences-sheets-title'), ''];
            var section = item.closest('.s4t-preferences-card-grid section');
            return [textOf(item, '.s4t-preference-title, .s4t-pref-swap'), textOf(item.closest('fieldset'), 'legend') + ' ' + (section ? textOf(section, 'h3') : '')];
        }
        // Headings only count when no name matches.
        function filterMatches(items, query) {
            if (!query) return items;
            var wanted = filterWords(query), matches = [];
            if (!wanted.length) return matches;
            for (var level = 0; level < 2 && !matches.length; level++) {
                matches = items.filter(function (item) {
                    var words = filterWords(filterTexts(item)[level]);
                    return wanted.every(function (part) { return words.some(function (word) { return word.indexOf(part) === 0; }); });
                });
            }
            return matches;
        }
        // Unmatched settings stay readable but locked: disabled here, no hover or tooltip in sprint-helper.css.
        function applyFilter() {
            var visibleAny = false;
            var matches = filterMatches(Array.from(container.querySelectorAll('label.s4t-preference-label, .s4t-preferences-font, .s4t-preferences-sheets')), (searchInput.value || '').trim());
            Array.from(container.querySelectorAll('fieldset')).forEach(function (field) {
                var items = Array.from(field.querySelectorAll('label.s4t-preference-label'));
                if (!items.length) {
                    var match = matches.indexOf(field) !== -1;
                    field.classList.toggle('is-filtered-out', !match);
                    field.disabled = !match;
                    if (match) visibleAny = true;
                    return;
                }
                var fieldHasVisible = false;
                items.forEach(function (label) {
                    var match = matches.indexOf(label) !== -1;
                    label.classList.toggle('is-filtered-out', !match);
                    label.querySelector('input').disabled = !match;
                    var swap = label.querySelector('.s4t-pref-swap');
                    if (swap) swap.disabled = !match || !enabled('leftNav');
                    if (match) fieldHasVisible = true;
                });
                Array.from(field.querySelectorAll('.s4t-preferences-card-grid section')).forEach(function (sec) {
                    var hasItem = !!sec.querySelector('label.s4t-preference-label:not(.is-filtered-out)');
                    sec.classList.toggle('is-filtered-out', !hasItem);
                });
                field.classList.toggle('is-filtered-out', !fieldHasVisible);
                if (fieldHasVisible) visibleAny = true;
            });
            Array.from(container.querySelectorAll('.s4t-preferences-compact')).forEach(function (wrap) {
                var hasField = !!wrap.querySelector('fieldset:not(.is-filtered-out)');
                wrap.classList.toggle('is-filtered-out', !hasField);
            });
            emptyState.hidden = visibleAny;
        }
        searchInput.addEventListener('input', function () {
            applyFilter();
            // Cards keep their place while filtering, so bring the first match into view if it is scrolled away.
            var first = searchInput.value.trim() && container.querySelector('label.s4t-preference-label:not(.is-filtered-out), fieldset:is(.s4t-preferences-font, .s4t-preferences-sheets):not(.is-filtered-out)');
            if (first) first.scrollIntoView({ block: 'nearest' });
        });
        // Click feedback only. Opening and hover motion live in sprint-helper.css.
        function playIcon(icon, frames, duration) {
            if (!icon || !icon.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
            icon.animate(frames, { duration: duration, easing: 'cubic-bezier(0.34, 1.4, 0.64, 1)' });
        }
        // One shared tooltip shows each setting's description and glides between tiles.
        // The description stays in the label, so the filter and screen readers still use it.
        var tip = document.createElement('div'), tipHost = null, tipTimer;
        tip.className = 's4t-pref-tip'; tip.setAttribute('aria-hidden', 'true');
        function fillNote(note, text) {
            if (!Array.isArray(text)) { note.textContent = text; return; }
            text.forEach(function (row) {
                var line = document.createElement('span'), name = document.createElement('strong');
                name.textContent = row[0]; line.append(name, ' ' + row[1]); note.append(line, ' ');
            });
        }
        function hideTip() { clearTimeout(tipTimer); tipHost = null; tip.classList.remove('is-visible'); }
        function placeTip() {
            var note = tipHost && tipHost.isConnected && tipHost.querySelector('small');
            if (!note) { hideTip(); return; }
            tip.replaceChildren.apply(tip, Array.from(note.cloneNode(true).childNodes));
            tip.classList.toggle('has-rows', !!note.firstElementChild);
            var box = tipHost.getBoundingClientRect(), width = tip.offsetWidth, height = tip.offsetHeight, center = box.left + box.width / 2;
            var left = Math.max(8, Math.min(center - width / 2, window.innerWidth - width - 8)), below = box.top - height - 10 < 8;
            tip.style.left = Math.round(left) + 'px';
            tip.style.top = Math.round(below ? box.bottom + 10 : box.top - height - 10) + 'px';
            tip.style.setProperty('--s4t-pref-tip-arrow', (center - left) + 'px');
            tip.classList.toggle('is-below', below);
            tip.classList.add('is-visible');
        }
        function pointTipAt(target) {
            var host = target && target.closest ? target.closest('.s4t-preference-label, .s4t-pref-font-meta') : null;
            if (host === tipHost && host) { clearTimeout(tipTimer); if (!tip.classList.contains('is-visible')) tipTimer = setTimeout(placeTip, 220); return; }
            clearTimeout(tipTimer);
            if (!host) { tipTimer = setTimeout(hideTip, 140); return; }
            tipHost = host;
            tipTimer = setTimeout(placeTip, tip.classList.contains('is-visible') ? 0 : 220);
        }
        container.addEventListener('mouseover', function (event) { pointTipAt(event.target); });
        container.addEventListener('mouseleave', function () { pointTipAt(null); });
        container.addEventListener('focusin', function (event) { if (event.target.matches(':focus-visible')) pointTipAt(event.target); });
        container.addEventListener('focusout', function () { pointTipAt(null); });
        container.addEventListener('scroll', hideTip);
        function close() { hideTip(); clearTimeout(statusTimer); clearTimeout(statusClearTimer); modal.remove(); modal = null; if (previous && previous.isConnected) previous.focus(); }
        dialog.querySelector('[aria-label="Close settings"]').onclick = close;
        // Arrows ⇄ Dots: both names are shown, only the lit one is used in cards.
        function makeSwap() {
            var swap = document.createElement('button'); swap.type = 'button'; swap.className = 's4t-pref-swap';
            swap.innerHTML = '<span>Arrows</span> <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h16M16 4l4 4-4 4M20 16H4M8 12l-4 4 4 4"/></svg> <span>Dots</span>';
            function show() {
                var dots = values.leftNavStyle === 'dots';
                swap.firstChild.classList.toggle('is-active', !dots); swap.lastChild.classList.toggle('is-active', dots);
                swap.setAttribute('aria-label', dots ? 'Dots in use. Switch to arrows' : 'Arrows in use. Switch to dots');
            }
            swap.onclick = function () {
                var dots = values.leftNavStyle !== 'dots';
                if (!save(Object.assign({}, values, { leftNavStyle: dots ? 'dots' : 'arrows' }))) { setStatus('Could not save preferences. Try again.', true); return; }
                show(); playIcon(swap.querySelector('svg'), [{ transform: 'none' }, { transform: 'rotate(180deg)' }], 360);
                setStatus('Quick navigation now uses ' + (dots ? 'dots.' : 'arrows.'));
            };
            show();
            return swap;
        }
        function render() {
            hideTip();
            container.textContent = '';
            var cardIndex = 0;
            function tagCard(el) {
                el.style.setProperty('--s4t-pref-delay', (cardIndex * 36) + 'ms');
                cardIndex++;
            }
            var appearance = document.createElement('fieldset'), legend = document.createElement('legend');
            appearance.className = 's4t-preferences-font'; legend.textContent = 'Appearance'; appearance.append(legend);
            tagCard(appearance);
            var fontLabel = document.createElement('label'), fontMeta = document.createElement('span'), fontTitle = document.createElement('span'), fontSub = document.createElement('small'), fontControls = document.createElement('span'), fontPreview = document.createElement('span'), fontSelect = document.createElement('select');
            fontMeta.className = 's4t-pref-font-meta';
            fontTitle.className = 's4t-pref-font-title';
            fontTitle.textContent = 'Font family';
            fontSub.textContent = 'Applies across Sprint Helper panels and badges.';
            fontMeta.append(fontTitle, fontSub);
            fontControls.className = 's4t-pref-font-controls';
            fontPreview.className = 's4t-pref-font-preview';
            fontPreview.setAttribute('aria-hidden', 'true');
            fontPreview.textContent = 'Aa';
            fontSelect.setAttribute('aria-label', 'Extension font family');
            [['native','Match Trello Native'],['times','Times New Roman'],['georgia','Georgia']].forEach(function (entry) {
                var option = document.createElement('option'); option.value = entry[0]; option.textContent = entry[1]; fontSelect.append(option);
            });
            fontSelect.value = values.fontFamily || 'native';
            fontSelect.onchange = function () {
                var next = Object.assign({}, values, {fontFamily: fontSelect.value});
                if (save(next)) setStatus('Font saved.');
                else { fontSelect.value = values.fontFamily || 'native'; setStatus('Could not save font. Try again.', true); }
            };
            fontControls.append(fontPreview, fontSelect);
            fontLabel.append(fontMeta, fontControls); appearance.append(fontLabel); container.append(appearance);
            var sheetsField = document.createElement('fieldset'), sheetsLegend = document.createElement('legend');
            sheetsField.className = 's4t-preferences-sheets'; sheetsLegend.textContent = 'Google Sheets Integration'; sheetsField.append(sheetsLegend);
            tagCard(sheetsField);

            var sheetsLabel = document.createElement('label');
            sheetsLabel.className = 's4t-preferences-sheets-label';

            var sheetsHeader = document.createElement('span');
            sheetsHeader.className = 's4t-pref-sheets-header';

            var sheetsTitle = document.createElement('span');
            sheetsTitle.className = 's4t-preferences-sheets-title';
            sheetsTitle.innerHTML = '<span class="s4t-pref-sheets-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/></svg></span><span>Apps Script Deployment ID / Webhook URL</span>';

            var sheetsBadge = document.createElement('span');
            sheetsBadge.className = 's4t-pref-sheets-badge';

            sheetsHeader.append(sheetsTitle, sheetsBadge);

            var sheetsRow = document.createElement('div');
            sheetsRow.className = 's4t-preferences-sheets-row';

            var sheetsInput = document.createElement('input');
            sheetsInput.type = 'text';
            sheetsInput.className = 's4t-preferences-sheets-input';
            sheetsInput.placeholder = 'e.g. AKfycbx... or full Webhook URL';
            sheetsInput.value = values.sheetsDeploymentId || '';
            sheetsInput.setAttribute('aria-label', 'Google Apps Script Deployment ID or Webhook URL');

            var sheetsBtn = document.createElement('button');
            sheetsBtn.type = 'button';
            sheetsBtn.className = 's4t-preferences-sheets-btn';
            sheetsBtn.innerHTML = '<span class="s4t-preferences-sheets-spinner" aria-hidden="true"></span><span class="s4t-preferences-sheets-btn-text">Verify & Save</span>';

            function sheetsAction(text, title, run) {
                var button = document.createElement('button');
                button.type = 'button'; button.textContent = text; button.title = title; button.onclick = run;
                return button;
            }
            // Once verified, the URL itself is not shown: it can only be replaced (Update) or removed (Revoke).
            var updating = false;
            var updateBtn = sheetsAction('Update', 'Replace the saved URL with a new one.', function () { updating = true; sheetsInput.value = ''; updateButtonState(); sheetsInput.focus(); });
            var revokeBtn = sheetsAction('Revoke', 'Remove the saved URL and turn off Push to Sheets.', function (event) {
                if (event.detail > 1) return; // Second click of a double click on the button that was here before.
                clearSheetsUrl(); sheetsInput.focus();
            });
            var cancelBtn = sheetsAction('Cancel', 'Keep the saved URL.', function () { updating = false; updateButtonState(); updateBtn.focus(); });
            revokeBtn.className = 's4t-pref-sheets-revoke';
            sheetsRow.append(sheetsInput, sheetsBtn, cancelBtn, updateBtn, revokeBtn);

            var sheetsStatus = document.createElement('div');
            sheetsStatus.className = 's4t-preferences-sheets-status';
            sheetsStatus.setAttribute('role', 'status');

            var savedDeploymentId = (values.sheetsDeploymentId || '').trim();
            var isSavedVerified = !!(savedDeploymentId && (values.sheetsVerified || (typeof localStorage !== 'undefined' && localStorage.getItem('s4t_sheets_verified') === 'true')));

            var sheetsVerifyCache = (typeof window !== 'undefined' && window.__s4tVerifyCache) ? window.__s4tVerifyCache : {};
            if (typeof window !== 'undefined') window.__s4tVerifyCache = sheetsVerifyCache;

            function normalizeWebhookUrl(raw) {
                if (typeof s4tNormalizeSheetsWebhookUrl === 'function') {
                    return s4tNormalizeSheetsWebhookUrl(raw);
                }
                var str = String(raw || '').trim();
                if (!str) return '';
                if (str.startsWith('https://script.google.com/macros/s/') && str.endsWith('/exec')) return str;
                if (str.startsWith('https://script.google.com/macros/s/')) return str.replace(/\/+$/, '') + '/exec';
                var idm = str.match(/^([A-Za-z0-9_\-]+)$/);
                if (idm) return 'https://script.google.com/macros/s/' + idm[1] + '/exec';
                return str;
            }

            function updateButtonState() {
                var curVal = sheetsInput.value.trim(), busy = sheetsBtn.classList.contains('is-busy'), verified = isSavedVerified && !updating;
                sheetsLabel.classList.toggle('is-verified', verified);
                sheetsInput.hidden = sheetsBtn.hidden = verified; updateBtn.hidden = revokeBtn.hidden = !verified;
                cancelBtn.hidden = !updating;
                if (busy) return;
                if (verified) {
                    sheetsBadge.className = 's4t-pref-sheets-badge is-verified';
                    sheetsBadge.textContent = 'Verified';
                    sheetsStatus.className = 's4t-preferences-sheets-status s4t-pref-status-success';
                    sheetsStatus.innerHTML = '<span>✓</span> Webhook URL is verified and active. Push to Sheets is enabled in Members Burndown.';
                    sheetsStatus.style.display = 'flex';
                    return;
                }
                if (updating) {
                    sheetsBtn.disabled = !curVal;
                    sheetsBtn.title = '';
                    sheetsBadge.className = 's4t-pref-sheets-badge ' + (curVal ? 'is-pending' : 'is-verified');
                    sheetsBadge.textContent = curVal ? 'Unsaved' : 'Verified';
                    sheetsStatus.className = 's4t-preferences-sheets-status s4t-pref-status-neutral';
                    sheetsStatus.innerHTML = '<span>ℹ️</span> The saved URL stays active until the new one is verified.';
                    sheetsStatus.style.display = 'flex';
                    return;
                }
                if (!curVal && !savedDeploymentId) {
                    sheetsBtn.disabled = true;
                    sheetsBtn.title = 'Enter a Deployment ID or Webhook URL to verify.';
                    sheetsBadge.className = 's4t-pref-sheets-badge';
                    sheetsBadge.textContent = 'Not set';
                    sheetsStatus.style.display = 'none';
                    return;
                }
                if (!curVal && savedDeploymentId) {
                    sheetsBtn.disabled = false;
                    sheetsBtn.title = 'Click to clear Webhook URL.';
                    sheetsBadge.className = 's4t-pref-sheets-badge is-pending';
                    sheetsBadge.textContent = 'Will clear';
                    sheetsStatus.className = 's4t-preferences-sheets-status s4t-pref-status-neutral';
                    sheetsStatus.innerHTML = '<span>ℹ️</span> Click Verify & Save to clear Webhook URL and disable Push to Sheets.';
                    sheetsStatus.style.display = 'flex';
                    return;
                }
                sheetsBtn.disabled = false;
                sheetsBtn.title = '';
                sheetsBadge.className = 's4t-pref-sheets-badge is-pending';
                sheetsBadge.textContent = 'Unsaved';
            }

            var sheetsHelp = document.createElement('small');
            sheetsHelp.textContent = 'Enter your Google Apps Script Deployment ID or Webhook URL. It is verified before saving to enable Push to Sheets.';

            function clearSheetsUrl() {
                save(Object.assign({}, values, { sheetsDeploymentId: '', sheetsVerified: false }));
                s4tSaveSheetsDeploymentId(''); // Also forgets the URL the push popup keeps in memory.
                savedDeploymentId = ''; isSavedVerified = false; sheetsInput.value = '';
                setStatus('Google Sheets URL removed.');
                document.dispatchEvent(new Event('s4t-sheets-verified-changed'));
                updateButtonState();
            }

            function runVerification() {
                if (sheetsBtn.disabled) return;
                var val = sheetsInput.value.trim();
                if (!val) {
                    if (!updating) clearSheetsUrl();
                    return;
                }

                if (isSavedVerified && val === savedDeploymentId) {
                    updating = false;
                    updateButtonState();
                    updateBtn.focus();
                    return;
                }

                var normalizedKey = normalizeWebhookUrl(val);

                function applyVerifiedResult(res, fromCache) {
                    sheetsBtn.disabled = cancelBtn.disabled = false;
                    sheetsBtn.classList.remove('is-busy');
                    sheetsBtn.querySelector('.s4t-preferences-sheets-btn-text').textContent = 'Verify & Save';

                    if (res && res.success) {
                        var next = Object.assign({}, values, { sheetsDeploymentId: val, sheetsVerified: true });
                        save(next);
                        savedDeploymentId = val;
                        isSavedVerified = true;
                        updating = false;
                        try {
                            localStorage.setItem('s4t_sheets_deployment_id', val);
                            localStorage.setItem('s4t_sheets_verified', 'true');
                        } catch (_) {}
                        if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
                            chrome.storage.sync.set({
                                s4t_sheets_deployment_id: val,
                                sheetsDeploymentId: val,
                                s4t_sheets_verified: true
                            });
                        }
                        sheetsStatus.className = 's4t-preferences-sheets-status s4t-pref-status-success';
                        sheetsStatus.innerHTML = '<span>✓</span> <strong>' + (fromCache ? 'Verified (cached) and saved!' : 'Verified and saved!') + '</strong> Push to Sheets is enabled in Members Burndown.';
                        sheetsStatus.style.display = 'flex';
                        setStatus('Google Sheets Webhook verified & saved.');
                        document.dispatchEvent(new Event('s4t-sheets-verified-changed'));
                        var hadFocus = sheetsRow.contains(document.activeElement) || document.activeElement === document.body;
                        updateButtonState();
                        if (hadFocus) updateBtn.focus(); // The field and its button are hidden now; keep the keyboard inside Settings.
                    } else {
                        var errReason = (res && res.message) || 'Could not reach webhook endpoint.';
                        sheetsBadge.className = 's4t-pref-sheets-badge is-error';
                        sheetsBadge.textContent = 'Failed';
                        sheetsStatus.className = 's4t-preferences-sheets-status s4t-pref-status-error';
                        sheetsStatus.innerHTML = '<span>❌</span> <div><strong>Verification failed:</strong> ' + errReason + '</div>';
                        sheetsStatus.style.display = 'flex';
                        setStatus('Webhook verification failed.', true);
                    }
                }

                if (normalizedKey && sheetsVerifyCache[normalizedKey]) {
                    var cached = sheetsVerifyCache[normalizedKey];
                    if (Date.now() - cached.timestamp < 600000) {
                        applyVerifiedResult(cached.res, true);
                        return;
                    }
                }

                sheetsBtn.disabled = cancelBtn.disabled = true;
                sheetsBtn.classList.add('is-busy');
                sheetsBtn.querySelector('.s4t-preferences-sheets-btn-text').textContent = 'Verifying…';
                sheetsStatus.className = 's4t-preferences-sheets-status s4t-pref-status-loading';
                sheetsStatus.innerHTML = '<span>⏳</span> Verifying webhook connection…';
                sheetsStatus.style.display = 'flex';

                function onVerified(res) {
                    if (res && normalizedKey) {
                        sheetsVerifyCache[normalizedKey] = { res: res, timestamp: Date.now() };
                    }
                    applyVerifiedResult(res, false);
                }

                if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
                    chrome.runtime.sendMessage({
                        action: 's4t-verify-webhook',
                        webhookUrl: val
                    }, function (response) {
                        var lastErr = chrome.runtime.lastError;
                        if (lastErr) {
                            onVerified({ success: false, message: lastErr.message });
                        } else if (response) {
                            onVerified(response);
                        } else {
                            onVerified({ success: false, message: 'Empty response from background worker.' });
                        }
                    });
                } else if (typeof fetch === 'function') {
                    fetch(normalizedKey, { method: 'GET', redirect: 'follow' })
                        .then(function (r) { return r.text(); })
                        .then(function (text) {
                            if (text.startsWith('SUCCESS:') || text.toLowerCase().includes('success')) {
                                onVerified({ success: true, message: text });
                            } else {
                                onVerified({ success: false, message: text });
                            }
                        })
                        .catch(function (err) {
                            onVerified({ success: false, message: err && err.message ? err.message : String(err) });
                        });
                } else {
                    onVerified({ success: false, message: 'Extension runtime communication not available.' });
                }
            }

            sheetsBtn.onclick = function () {
                if (!sheetsBtn.disabled) runVerification();
            };
            sheetsInput.onkeydown = function (e) {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    if (!sheetsBtn.disabled) runVerification();
                }
            };
            sheetsInput.addEventListener('input', updateButtonState);

            updateButtonState();

            sheetsLabel.append(sheetsHeader, sheetsRow, sheetsStatus, sheetsHelp);
            sheetsField.append(sheetsLabel);
            container.append(sheetsField);
            var compact=document.createElement('div');compact.className='s4t-preferences-compact';
            groups.forEach(function (group) {
                var field = document.createElement('fieldset'), legend = document.createElement('legend'); legend.textContent = group[0]; field.appendChild(legend);
                tagCard(field);
                var sections={};
                var listingGrid;
                if(group[0]==='Board features'){
                    field.className='s4t-preferences-board';
                } else if(group[0]==='Card tools'){
                    field.className='s4t-preferences-card-tools';
                    var grid=document.createElement('div');grid.className='s4t-preferences-card-grid';field.append(grid);
                    ['Topbar','Left container','Right container'].forEach(function(name){
                        var section=document.createElement('section'),heading=document.createElement('h3');
                        heading.textContent=name;section.append(heading);grid.append(section);sections[name]=section;
                    });
                } else if(group[0]==='Card listing'){
                    field.className='s4t-preferences-card-listing';
                    listingGrid=document.createElement('div');listingGrid.className='s4t-preferences-listing-grid';field.append(listingGrid);
                }
                group[1].forEach(function (entry) {
                    var label = document.createElement('label'), input = document.createElement('input'), text = document.createElement('span');
                    label.className = 's4t-preference-label';
                    input.type = 'checkbox'; input.checked = enabled(entry[0]); input.dataset.featurePreference = entry[0];
                    label.classList.toggle('is-enabled', input.checked);
                    var heading = document.createElement('span'); heading.className = 's4t-preference-heading';
                    var title = document.createElement('span'); title.className = 's4t-preference-title'; title.textContent = entry[1];
                    heading.appendChild(title);
                    if (featureIcons[entry[0]]) {
                        var icon = document.createElement('span'); icon.className = 's4t-preference-icon'; icon.setAttribute('aria-hidden', 'true');
                        icon.innerHTML = featureIcons[entry[0]];
                        heading.appendChild(icon);
                    }
                    text.appendChild(heading);
                    if (entry[2]) { var note = document.createElement('small'); fillNote(note, entry[2]); text.appendChild(note); }
                    input.onchange = function () {
                        var next = Object.assign({}, values); next[entry[0]] = input.checked;
                        if (save(next)) {
                            label.classList.toggle('is-enabled', input.checked);
                            playIcon(label.querySelector('.s4t-preference-icon'), input.checked
                                ? [{ transform: 'scale(0.6) rotate(-25deg)' }, { transform: 'scale(1.25) rotate(8deg)' }, { transform: 'none' }]
                                : [{ transform: 'scale(1)' }, { transform: 'scale(0.72)' }, { transform: 'scale(1)' }], 420);
                            if (entry[0] === 'leftNav') label.querySelector('.s4t-pref-swap').disabled = !input.checked;
                            updateActiveCount();
                            setStatus(input.checked ? entry[1] + ' enabled.' : entry[1] + ' hidden.');
                        } else {
                            input.checked = enabled(entry[0]);
                            label.classList.toggle('is-enabled', input.checked);
                            setStatus('Could not save preferences. Try again.', true);
                        }
                    };
                    label.append(input,text);
                    if (entry[0] === 'leftNav') label.append(makeSwap());
                    var area=['commentSearch','cardShare','reviewMode','laserPointer'].includes(entry[0])?'Topbar':entry[0]==='leftNav'||['checkAll','cardCopy'].includes(entry[0])?'Left container':'Right container';
                    (listingGrid||sections[area]||field).appendChild(label);
                });
                if(group[0]==='Charts'||group[0]==='Special'){
                    compact.appendChild(field);if(!compact.isConnected)container.appendChild(compact);
                }else if(group[0]==='Card listing'){
                    // Shown beside Charts and Special, where it fills the row.
                    container.insertBefore(field,container.querySelector('.s4t-preferences-card-tools'));
                }else container.appendChild(field);
            });
            updateActiveCount();
            applyFilter();
        }
        dialog.querySelector('footer button').onclick = function () { if (save({})) { render(); setStatus('Defaults restored. Font matches Trello.'); } else setStatus('Could not save preferences. Try again.', true); };
        dialog.querySelector('.s4t-pref-reset-btn').addEventListener('click', function () {
            playIcon(this.querySelector('svg'), [{ transform: 'rotate(0deg)' }, { transform: 'rotate(-720deg)' }], 900);
        });
        modal.append(dialog, tip); document.body.appendChild(modal); render(); dialog.querySelector('button').focus();
        modal.onmousedown = function (event) { if (event.target === modal) close(); };
        modal.onkeydown = function (event) {
            if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
            if (event.key === 'Tab') {
                var controls = Array.from(dialog.querySelectorAll('button,input,select')), first = controls[0], last = controls[controls.length-1];
                if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
                if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
            }
        };
    }
    window.addEventListener('storage', function (event) {
        if (event.key !== key && event.key !== null) return;
        try { var next = JSON.parse(localStorage.getItem(key) || '{}'); if (!next || typeof next !== 'object' || Array.isArray(next)) return; values = clean(next); apply(); } catch (_) {}
    });
    apply();
    return {
        enabled: enabled,
        leftNav: function () { return !enabled('leftNav') ? '' : values.leftNavStyle || 'arrows'; },
        open: open,
        fontFamily: fontFamily,
        icon: function (id) { return featureIcons[id] || ''; },
        sheetsDeploymentId: function () { return values.sheetsDeploymentId || ''; },
        isSheetsVerified: function () {
            return !!(values.sheetsDeploymentId && (values.sheetsVerified || (typeof localStorage !== 'undefined' && localStorage.getItem('s4t_sheets_verified') === 'true')));
        }
    };
})();
