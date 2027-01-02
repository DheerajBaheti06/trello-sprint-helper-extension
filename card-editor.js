/* Card Studio: the shared bulk editor (member totals, filters, table and bulk changes).
 * It draws only itself. The tab (bulk-page.js), or later a popup, adds the header and loads the board:
 *   var editor = s4tCardEditor.mount(element, { middle: node, end: node, onChange: function (changedCards) {} });
 *   The search (or the bulk changes while cards are selected) goes into middle, the card count into end: both are places in that header.
 *   editor.setBoard(boardData);
 * Nothing here is sent to Trello. Edits stay in memory until the page is closed.
 */
var s4tCardEditor = (function () {
    // Trello's own label colours, so a label looks the same here as on the board:
    // light theme (light, normal and dark label), then dark theme (light, normal and dark label).
    var LABEL_COLORS = {
        green: ['#baf3db', '#4bce97', '#1f845a', '#164b35', '#216e4e', '#4bce97'],
        yellow: ['#f5e989', '#eed12b', '#946f00', '#533f04', '#7f5f01', '#ddb30e'],
        orange: ['#fce4a6', '#fca700', '#bd5b00', '#693200', '#9e4c00', '#fca700'],
        red: ['#ffd5d2', '#f87168', '#c9372c', '#5d1f1a', '#ae2e24', '#f87168'],
        purple: ['#eed7fc', '#c97cf4', '#964ac0', '#48245d', '#803fa5', '#c97cf4'],
        blue: ['#cfe1fd', '#669df1', '#1868db', '#123263', '#1558bc', '#669df1'],
        sky: ['#c6edfb', '#6cc3e0', '#227d9b', '#164555', '#206a83', '#6cc3e0'],
        lime: ['#d3f1a7', '#94c748', '#5b7f24', '#37471f', '#4c6b1f', '#94c748'],
        pink: ['#fdd0ec', '#e774bb', '#ae4787', '#50253f', '#943d73', '#e774bb'],
        black: ['#dddee1', '#8c8f97', '#6b6e76', '#4b4d51', '#63666b', '#96999e']
    };
    // "green", "green_light" or "green_dark"; a label without a colour is plain grey.
    function labelColor(name) {
        var dark = document.documentElement.getAttribute('data-color-mode') === 'dark', parts = String(name || '').split('_'), set = LABEL_COLORS[parts[0]];
        if (!set) return { color: dark ? '#32363b' : '#eff0f2', ink: dark ? '#cecfd2' : '#292a2e' };
        var ink = parts[0] === 'black' ? (dark ? '#e2e3e4' : '#1e1f21') : set[dark ? 0 : 3];
        return { color: set[(dark ? 3 : 0) + (parts[1] === 'light' ? 0 : parts[1] === 'dark' ? 2 : 1)], ink: parts[1] === 'dark' ? (dark ? '#1f1f21' : '#ffffff') : ink };
    }
    var GREY = '#8590a2';
    var FIELDS = ['points', 'done', 'title', 'idMembers', 'idList', 'idLabels'];

    function icon(size, paths) { return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>'; }
    var ICONS = {
        search: icon(17, '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.350-4.350"/>'),
        left: icon(18, '<path d="m15 6-6 6 6 6"/>'),
        right: icon(18, '<path d="m9 6 6 6-6 6"/>'),
        chevron: icon(16, '<path d="m6 9 6 6 6-6"/>'),
        filter: icon(16, '<path d="M3 5h18l-7 8.500V19l-4 2v-7.500z"/>'),
        open: icon(16, '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><g class="s4t-studio-arrow"><path d="M15 3h6v6M10 14 21 3"/></g>'),
        person: icon(16, '<circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/>'),
        list: icon(16, '<rect x="3" y="4" width="5" height="16" rx="1.500"/><rect x="10" y="4" width="5" height="11" rx="1.500"/><rect x="17" y="4" width="4" height="7" rx="1.500"/>'),
        label: icon(16, '<path d="M3 12V5a2 2 0 0 1 2-2h7l9 9-9 9z"/><path d="M7.500 7.500h.01"/>'),
        plus: icon(15, '<path d="M12 5v14M5 12h14"/>'),
        close: icon(16, '<path d="M6 6l12 12M18 6 6 18"/>'),
        points: icon(16, '<path d="M8 4a12 12 0 0 0 0 16M16 4a12 12 0 0 1 0 16M12 9v6"/>'),
        columns: icon(18, '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>'),
        grip: icon(14, '<circle cx="9" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="1.2" fill="currentColor" stroke="none"/><circle cx="15" cy="18" r="1.2" fill="currentColor" stroke="none"/>')
    };

    // Takes the first assigned and the first completed points out of a card name, and nothing else:
    // in "(5) Report (2024) [2]" the year is part of the title.
    function splitName(name) {
        var points = '', done = '';
        var title = String(name || '').replace(/\([^()]*\)|\[[^\[\]]*\]|\{[^{}]*\}/g, function (token) {
            var found = parsePoints(token), used = false;
            var assigned = found.assigned !== null ? String(found.assigned) : /^\(\s*\?\s*\)$/.test(token) ? '?' : '';
            var completed = found.completed !== null ? String(found.completed) : /^[\[{]\s*\?\s*[\]}]$/.test(token) ? '?' : '';
            if (assigned && !points) { points = assigned; used = true; }
            if (completed && !done) { done = completed; used = true; }
            return used ? ' ' : token;
        }).replace(/\s+/g, ' ').trim();
        return { points: points, title: title, done: done };
    }
    function joinName(points, title, done) { return [points && '(' + points + ')', title, done && '[' + done + ']'].filter(Boolean).join(' '); }
    // What was typed as points: '' (none), '?' or a number; null when it is none of these.
    function readPoints(text) {
        text = String(text).trim();
        if (text === '' || text === '?') return text;
        return /^(?:\d+\.?\d*|\.\d+)$/.test(text) ? String(parseFloat(text)) : null;
    }
    // Returns a match score (higher is better), or -1 if no match.
    // Supports substrings, short forms ("ctcl" -> "Critical", "arnse" -> "Arman Not Sure"), and multi-word queries.
    function fuzzyScore(text, query) {
        var q = String(query || '').trim().toLowerCase();
        if (!q) return 0;
        var t = String(text || '').toLowerCase();
        if (t === q) return 1000;
        var direct = t.indexOf(q);
        if (direct !== -1) return 500 - Math.min(direct, 200);
        var tokens = q.split(/\s+/), total = 0;
        for (var i = 0; i < tokens.length; i++) {
            var tok = tokens[i], idx = t.indexOf(tok);
            if (idx !== -1) { total += 200 - Math.min(idx, 100); continue; }
            var ti = 0, last = -1, gaps = 0;
            for (var qi = 0; qi < tok.length; qi++) {
                var found = t.indexOf(tok.charAt(qi), ti);
                if (found === -1) return -1;
                if (last !== -1) gaps += found - last - 1;
                else if (found === 0) total += 25;
                if (found === 0 || /[\s\-_\/]/.test(t.charAt(found - 1))) total += 18;
                last = found; ti = found + 1;
            }
            total += Math.max(10, 120 - gaps * 4);
        }
        return total;
    }
    // jQuery 2 cannot set a CSS variable.
    function paintColor(node, color) { node[0].style.setProperty('--dot', color); return node; }
    function same(a, b) { return Array.isArray(a) ? a.length === b.length && a.every(function (id) { return b.indexOf(id) !== -1; }) : a === b; }

    function mount(root, options) {
        options = options || {};
        var board = null, rows = [], members = [], lists = [], labels = [];
        var filters = { search: '', idMembers: new Set(), idList: new Set(), idLabels: new Set() };
        var lastTicked = null, menu = null, allMembers = false, teamTiles = '', leaveOutNotSure = false, lively = false;
        var stillness = matchMedia('(prefers-reduced-motion: reduce)');

        var ui = $(root).addClass('s4t-studio').html(
            '<div class="s4t-studio-team-row"><button type="button" class="s4t-studio-slide" data-slide="-1" aria-label="Previous members">' + ICONS.left + '</button>' +
                '<div class="s4t-studio-members" role="group" aria-label="Filter by member"></div>' +
                '<button type="button" class="s4t-studio-slide" data-slide="1" aria-label="More members">' + ICONS.right + '</button></div>' +
            '<div class="s4t-studio-panel">' +
            '<div class="s4t-studio-table-wrap"><table role="table"><thead role="rowgroup"><tr role="row"></tr></thead><tbody role="rowgroup"></tbody></table><div class="s4t-studio-message" hidden></div></div></div>'
        );
        var search = $('<label class="s4t-studio-search">' + ICONS.search + '<input type="search" placeholder="Search by title or label…" aria-label="Search by title or label"></label>');
        // Floating bulk dock: sits at bottom-center above the footer so Search stays usable.
        var bulk = $('<div class="s4t-studio-bulk" role="group" aria-label="Change selected cards" hidden>' +
            '<button type="button" class="s4t-studio-unpick" aria-label="Clear selection" data-tooltip="Clear selection">' + ICONS.close + '</button>' +
            '<strong class="s4t-studio-picked" role="status"></strong>' +
            '<span class="s4t-studio-bulk-hidden" hidden><span class="s4t-studio-bulk-hidden-text"></span><button type="button" data-bulk-drop="hidden" data-tooltip="Deselect cards hidden by filters">Drop hidden</button></span>' +
            '<span class="s4t-studio-bulk-sep" aria-hidden="true"></span>' +
            '<button type="button" data-bulk="points" aria-haspopup="dialog">' + ICONS.points + '<span>Points</span></button>' +
            '<button type="button" data-bulk="idMembers" aria-haspopup="listbox">' + ICONS.person + '<span>Members</span></button>' +
            '<button type="button" data-bulk="idList" aria-haspopup="listbox">' + ICONS.list + '<span>List</span></button>' +
            '<button type="button" data-bulk="idLabels" aria-haspopup="listbox">' + ICONS.label + '<span>Labels</span></button>' +
        '</div>');
        var clearAll = $('<button type="button" class="s4t-studio-clear" hidden><b></b>Clear Filters</button>'), cardCount = $('<span class="s4t-studio-count" role="status"></span>');
        $(options.middle).append(search);
        if (options.start) $(options.start).append(cardCount);
        $(options.end).prepend(options.start ? clearAll : [clearAll, cardCount]);
        ui.find('.s4t-studio-panel').append(bulk);
        var wrap = ui.find('.s4t-studio-table-wrap'), body = ui.find('tbody'), message = ui.find('.s4t-studio-message');

        /* ---------- People, lists and labels ---------- */
        function byId(items, id) { return items.find(function (item) { return item.id === id; }); }
        function face(member) {
            var node = $('<span class="s4t-studio-face" aria-hidden="true">').text(member.initials);
            if (member.photo) node.append($('<img alt="">').on('error', function () { $(this).remove(); }).attr('src', member.photo));
            return node;
        }
        // A round dot for lists, a square for labels, as in the other popups.
        function dot(color) { return paintColor($('<i class="s4t-studio-dot" aria-hidden="true">'), color); }
        function readBoard(data) {
            members = data.members.map(function (member) {
                var name = member.fullName || member.username || 'Member';
                return {
                    id: member.id, name: name,
                    initials: member.initials || name.charAt(0).toUpperCase(),
                    photo: s4tSafeAvatarUrl(member.avatarUrl ? member.avatarUrl + '/50.png' : '')
                };
            }).sort(function (a, b) { return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }); });
            // Same colours as in Members Burndown: red is to do, yellow is being worked on, green is done. Not Sure lists are violet.
            lists = data.lists.filter(function (list) { return !list.closed; }).map(function (list) {
                var notSure = /\bnot[\s_-]*sure\b/i.test(list.name);
                var done = /done|closed|complete|shipped|released|live|production|prod\b|deployed|verified|finished|resolved/i.test(list.name);
                return { id: list.id, name: list.name, notSure: notSure, color: notSure ? 'var(--s4t-st-unsure)' : /\bto[\s_-]*do\b/i.test(list.name) ? 'var(--s4t-st-todo)' : done ? 'var(--s4t-st-done)' : /\b(?:doing|in[\s_-]*progress|wip)\b/i.test(list.name) ? 'var(--s4t-st-doing)' : GREY };
            });
            labels = (data.labels || []).map(function (label) {
                return $.extend({ id: label.id, name: label.name || (label.color || 'No name').replace('_', ' '), square: true }, labelColor(label.color));
            });
        }

        /* ---------- Edits ---------- */
        function isChanged(row, field) { return !same(row.base[field], row.now[field]); }
        function isRowChanged(row) { return FIELDS.some(function (field) { return isChanged(row, field); }); }
        function changedRows() { return rows.filter(isRowChanged); }
        // The card as it would be after saving. Untouched names keep their exact text.
        function editedCard(row) {
            var renamed = ['points', 'done', 'title'].some(function (field) { return isChanged(row, field); });
            return $.extend({}, row.card, {
                idMembers: row.now.idMembers, idList: row.now.idList, idLabels: row.now.idLabels,
                name: renamed ? joinName(row.now.points, row.now.title, row.now.done) : row.card.name
            });
        }
        function change(targets, field, value) { // value: the new value, or a function of the row
            lively = targets.length <= 12 && !stillness.matches; // Motion on many cards at once would only slow them down.
            targets.forEach(function (row) {
                row.now[field] = typeof value === 'function' ? value(row) : value;
                paintCell(row, field);
            });
            lively = false;
            afterChange();
        }
        function afterChange() {
            paintMembers();
            if (options.onChange) options.onChange(changedRows().length);
            repositionBulkMenu();
        }
        function toggleId(ids, id, on) { return on ? (ids.indexOf(id) === -1 ? ids.concat(id) : ids) : ids.filter(function (value) { return value !== id; }); }

        /* ---------- Member totals ---------- */
        // The same cards and the same sums as Members Burndown, also for cards that have no row here (archived lists).
        function totals(read) {
            var result = {}, edited = {}, left = {};
            lists.forEach(function (list) { left[list.id] = leaveOutNotSure && list.notSure; });
            rows.forEach(function (row) { edited[row.card.id] = row; });
            var cards = board.cards.map(function (card) { return edited[card.id] ? read(edited[card.id]) : card; }).filter(function (card) { return !left[card.idList]; });
            computeBurndownFromBoardData($.extend({}, board, { cards: cards })).members.forEach(function (member) { result[member.key] = member; });
            return result;
        }
        // Photo, cards, (assigned) [completed] {remaining}; each says what it is on hover.
        var TOTALS = [
            { key: 'cardsTotal', name: 'Cards', show: function (value) { return String(value); } },
            { key: 'assigned', name: 'Assigned points', show: function (value) { return '(' + value + ')'; } },
            { key: 'completed', name: 'Completed points', show: function (value) { return '[' + value + ']'; } },
            { key: 'remaining', name: 'Remaining points', show: function (value) { return '{' + value + '}'; } }
        ];
        function paintMembers() {
            var now = totals(editedCard), strip = ui.find('.s4t-studio-members');
            if (!strip.children().length) strip.append(members.map(function (member) {
                return $('<button type="button" class="s4t-studio-member">').data('member', member).append(
                    face(member).attr('data-tooltip', member.name), TOTALS.map(function (total) { return $('<b>').attr('data-total', total.key); })
                );
            }), $('<button type="button" class="s4t-studio-more">').on('click', function () { allMembers = !allMembers; paintMembers(); }));
            var idle = 0;
            strip.children('.s4t-studio-member').each(function () {
                var member = $(this).data('member'), current = now[member.id] || {}, before = board.s4tTotals[member.id] || {}, on = filters.idMembers.has(member.id);
                // People without cards stay out of the way until they are asked for.
                var quiet = !current.cardsTotal && !before.cardsTotal && !on;
                if (quiet) idle++;
                this.hidden = quiet && !allMembers;
                var parts = $(this).children('[data-total]').toArray().map(function (node, index) {
                    var total = TOTALS[index], value = current[total.key] || 0, old = before[total.key] || 0, text = total.show(value), about = total.name + ': ' + value;
                    if (node.textContent !== text) node.textContent = text;
                    $(node).toggleClass('is-changed', value !== old).attr('data-tooltip', about + (value !== old ? ' (' + old + ' before your edits)' : ''));
                    return about;
                });
                this.firstChild.style.setProperty('--s4t-completed', (current.assigned ? Math.min(100, 100 * (current.completed || 0) / current.assigned) : 0) + '%');
                $(this).attr({ 'aria-pressed': String(on), 'aria-label': member.name + '. ' + parts.join(', '), 'data-tooltip': on ? 'Show the cards of everyone again' : 'Show only the cards of ' + member.name });
            });
            strip.toggleClass('is-filtered', filters.idMembers.size > 0);
            strip.children('.s4t-studio-more').text(allMembers ? 'Show less' : '+' + idle + ' without cards').prop('hidden', !idle);
            // Measuring the row makes the browser lay out the page, so only when its width can have changed.
            var tiles = strip.text() + idle + allMembers;
            if (tiles !== teamTiles) { teamTiles = tiles; requestAnimationFrame(paintSlides); }
        }
        // The team row moves sideways with its arrows, the mouse wheel or a touchpad.
        var team = ui.find('.s4t-studio-members')[0];
        function paintSlides() {
            var end = team.scrollWidth - team.clientWidth;
            ui.find('[data-slide="-1"]').prop('disabled', team.scrollLeft < 1);
            ui.find('[data-slide="1"]').prop('disabled', team.scrollLeft > end - 1);
        }
        ui.on('click', '[data-slide]', function () { team.scrollBy({ left: this.getAttribute('data-slide') * team.clientWidth * 0.7, behavior: stillness.matches ? 'auto' : 'smooth' }); });
        team.addEventListener('scroll', paintSlides);
        team.addEventListener('wheel', function (event) {
            if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX) || team.scrollWidth <= team.clientWidth) return;
            event.preventDefault();
            team.scrollLeft += event.deltaMode ? event.deltaY * 40 : event.deltaY;
        }, { passive: false });
        function setTeam(show) { ui.find('.s4t-studio-team-row').prop('hidden', !show); paintSlides(); }

        /* ---------- Table ---------- */
        // Everything stands in the middle of its column, except titles.
        var baseColumns = [
            { key: 'open', name: '', menuName: 'Open link', label: 'Open card', width: '44px', cell: openCell, paint: $.noop },
            { key: 'points', name: 'Points', menuName: 'Points', width: '128px', cell: pointsCell, paint: paintPoints },
            { key: 'title', name: 'Card Title', menuName: 'Card Title', required: true, cell: titleCell, paint: function (row, cell) { paintInput(cell.find('input'), row.now.title); } },
            { key: 'idMembers', name: 'Members', menuName: 'Members', width: '150px', filter: true, cell: peopleCell, paint: paintPeople },
            { key: 'idList', name: 'List', menuName: 'List', width: '14%', filter: true, cell: pickerCell, paint: paintListCell },
            { key: 'idLabels', name: 'Labels', menuName: 'Labels', width: '29%', filter: true, cell: labelsCell, paint: paintLabels }
        ];
        var COL_STORE_KEY = 's4t-studio-columns';
        var defaultOrder = baseColumns.map(function (col) { return col.key; });
        var columns = baseColumns.slice(), colHidden = {};
        function loadColumnPrefs() {
            try {
                var raw = localStorage.getItem(COL_STORE_KEY);
                if (!raw) return;
                var prefs = JSON.parse(raw);
                if (prefs && Array.isArray(prefs.order)) {
                    var ordered = [], seen = {};
                    prefs.order.forEach(function (key) {
                        var found = baseColumns.find(function (col) { return col.key === key; });
                        if (found && !seen[key]) { ordered.push(found); seen[key] = true; }
                    });
                    baseColumns.forEach(function (col) { if (!seen[col.key]) ordered.push(col); });
                    columns = ordered;
                }
                colHidden = {};
                if (prefs && Array.isArray(prefs.hidden)) {
                    prefs.hidden.forEach(function (key) {
                        var found = baseColumns.find(function (col) { return col.key === key; });
                        if (found && !found.required) colHidden[key] = true;
                    });
                }
            } catch (_) { /* Use default column order and visibility. */ }
        }
        function saveColumnPrefs() {
            try {
                localStorage.setItem(COL_STORE_KEY, JSON.stringify({
                    order: columns.map(function (col) { return col.key; }),
                    hidden: Object.keys(colHidden).filter(function (key) { return colHidden[key]; })
                }));
            } catch (_) { /* Works until the page is closed. */ }
        }
        function visibleColumns() { return columns.filter(function (col) { return !colHidden[col.key]; }); }
        function syncColumnLayout() {
            var shown = visibleColumns();
            ui[0].style.setProperty('--s4t-st-columns', '57px ' + shown.map(function (col) { return col.width || 'minmax(0, 1fr)'; }).join(' '));
            ui.find('thead th[data-column]').each(function () { this.hidden = !!colHidden[this.getAttribute('data-column')]; });
            rows.forEach(function (row) {
                var tr = row.node[0];
                columns.forEach(function (col) {
                    var cell = row.cells[col.key][0];
                    cell.hidden = !!colHidden[col.key];
                    tr.appendChild(cell);
                });
            });
            ui.find('thead tr').each(function () {
                var tr = this;
                columns.forEach(function (col) {
                    var th = tr.querySelector('th[data-column="' + col.key + '"]');
                    if (th) tr.appendChild(th);
                });
            });
        }
        function moveColumn(fromKey, toKey, after) {
            if (!fromKey || !toKey || fromKey === toKey) return;
            var fromIdx = columns.findIndex(function (c) { return c.key === fromKey; });
            var toIdx = columns.findIndex(function (c) { return c.key === toKey; });
            if (fromIdx === -1 || toIdx === -1) return;
            var moved = columns.splice(fromIdx, 1)[0];
            var insertAt = columns.findIndex(function (c) { return c.key === toKey; });
            if (after) insertAt++;
            columns.splice(insertAt, 0, moved);
            saveColumnPrefs();
            syncColumnLayout();
        }
        loadColumnPrefs();
        function paintInput(input, value) { if (input.val() !== value && input[0] !== document.activeElement) input.val(value); setInvalid(input[0], false); }
        function setInvalid(input, invalid) { $(input).closest('.s4t-studio-slot, .s4t-studio-field').toggleClass('is-invalid', invalid); }
        function paintCell(row, field) {
            var column = columns.find(function (item) { return item.key === (field === 'done' ? 'points' : field); });
            column.paint(row, row.cells[column.key]);
            var changed = field === 'points' || field === 'done' ? isChanged(row, 'points') || isChanged(row, 'done') : isChanged(row, field);
            row.cells[column.key].toggleClass('is-changed', changed);
            if (row.node) row.node.toggleClass('is-changed', isRowChanged(row));
        }
        // (assigned) or [completed], in the colours that card titles have on Trello. A click anywhere on it types between the brackets.
        function slot(field, about, tooltip) {
            var ends = field === 'done' ? '[]' : '()';
            return $('<label class="s4t-studio-slot">').attr({ 'data-slot': field, 'data-tooltip': tooltip })
                .append(ends[0], $('<input type="text" inputmode="decimal" autocomplete="off">').attr({ 'aria-label': about, 'data-field': field }), ends[1]);
        }
        function pointsCell(row) {
            return $('<div class="s4t-studio-points">').append(slot('points', 'Assigned points of ' + row.now.title, 'Assigned points'), slot('done', 'Completed points of ' + row.now.title, 'Completed points'))
                .on('input', 'input', function () {
                    var value = readPoints(this.value);
                    if (value !== null) change([row], this.getAttribute('data-field'), value);
                    setInvalid(this, value === null);
                })
                .on('blur', 'input', function () { $(this).val(row.now[this.getAttribute('data-field')]); setInvalid(this, false); });
        }
        function paintPoints(row, cell) {
            cell.find('input').each(function () {
                var field = this.getAttribute('data-field');
                paintInput($(this), row.now[field]);
                $(this).parent().toggleClass('is-changed', isChanged(row, field)).toggleClass('is-empty', row.now[field] === '');
            });
        }
        function openCell(row) {
            return $('<a class="s4t-studio-open" target="_blank" rel="noopener noreferrer" aria-label="Open card in new tab" data-tooltip="Open card in new tab">').attr('href', 'https://trello.com/c/' + row.link).html(ICONS.open);
        }
        function titleCell(row) {
            return $('<input type="text" class="s4t-studio-field">').attr({ 'aria-label': 'Card title', 'data-field': 'title' })
                .on('input', function () {
                    var value = this.value.trim();
                    if (value) change([row], 'title', value);
                    setInvalid(this, !value);
                })
                .on('blur', function () { $(this).val(row.now.title); setInvalid(this, false); })
                .on('focus', function () { this.removeAttribute('data-tooltip'); document.dispatchEvent(new Event('s4t-dismiss-tooltip')); })
                .on('mouseenter', function () { // Only a title that does not fit needs its tooltip, and not while it is being edited.
                    if (this.scrollWidth > this.clientWidth && this !== document.activeElement) this.setAttribute('data-tooltip', this.value); else this.removeAttribute('data-tooltip');
                });
        }
        function pickerCell(row, column) {
            return $('<button type="button" class="s4t-studio-field s4t-studio-picker" aria-haspopup="listbox">').append('<span>', ICONS.chevron)
                .on('click', function () { openPicker(this, column.key, [row]); });
        }
        function nobody() { return $('<span class="s4t-studio-face is-nobody" aria-hidden="true">').append(ICONS.person); }
        function paintListCell(row, cell) {
            var list = byId(lists, row.now.idList) || { name: 'Archived list', color: GREY };
            paintColor(cell.find('button'), list.color).attr('aria-label', 'List: ' + list.name).data('full', list.name).children('span').empty().append(dot(list.color), $('<em>').text(list.name));
        }
        // Members and labels work the same way: the cross on one removes it, + opens the list of all.
        function chipsCell(row, column, type, word) {
            return $('<div>').addClass(type).append($('<button type="button" class="s4t-studio-add" aria-haspopup="listbox">').attr({ 'aria-label': 'Add or remove ' + word + 's', 'data-tooltip': 'Add ' + word }).append(ICONS.plus).on('click', function () { openPicker(this, column.key, [row]); }))
                .on('click', '.s4t-studio-remove', function () {
                    var id = $(this).data('id');
                    change([row], column.key, function () { return toggleId(row.now[column.key], id, false); });
                })
                .on('click', '.s4t-studio-rest', function () { $(this).siblings('.s4t-studio-add').click(); });
        }
        function peopleCell(row, column) { return chipsCell(row, column, 's4t-studio-people', 'member'); }
        function labelsCell(row, column) { return chipsCell(row, column, 's4t-studio-labels', 'label'); }
        // Members and labels that stay are left alone; new ones pop in and removed ones shrink away.
        function paintChips(cell, chips) {
            var box = cell[0].firstChild, old = {}, wanted = {};
            chips.forEach(function (chip) { wanted[chip.attr('data-key')] = true; });
            $(box).children('[data-key]:not(.is-leaving)').each(function () {
                var key = this.getAttribute('data-key');
                if (wanted[key]) old[key] = this; else leave(this);
            });
            function staying(node) { while (node.classList.contains('is-leaving')) node = node.nextSibling; return node; }
            var next = staying(box.firstChild); // The + is always the last one, and it never leaves.
            chips.forEach(function (chip) {
                var kept = old[chip.attr('data-key')], node = kept || chip[0];
                if (node === next) { next = staying(node.nextSibling); return; }
                box.insertBefore(node, next);
                if (lively && !kept) node.animate([{ opacity: 0, transform: 'scale(0.5)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' });
            });
        }
        function leave(node) {
            if (!lively) { node.remove(); return; }
            node.classList.add('is-leaving');
            node.animate([{ opacity: 1, transform: 'none', marginRight: 0 }, { opacity: 0, transform: 'scale(0.5)', marginRight: -node.offsetWidth - 4 + 'px' }], { duration: 170, easing: 'ease-in', fill: 'forwards' }).onfinish = function () { node.remove(); };
        }
        function cross(item, word) { return $('<button type="button" class="s4t-studio-remove" tabindex="-1">').attr('aria-label', 'Remove ' + word + ' ' + item.name).data('id', item.id).append(ICONS.close); }
        // One photo, and how many more; the names show on hover. Without members there is only the +.
        function paintPeople(row, cell) {
            var people = row.now.idMembers.map(function (id) { return byId(members, id); }).filter(Boolean), rest = people.slice(1).map(function (member) { return member.name; }).join(', ');
            paintChips(cell, [
                people.length && $('<span class="s4t-studio-person">').attr({ 'data-key': people[0].id, 'data-tooltip': people[0].name }).append(face(people[0]), cross(people[0], 'member')),
                rest && $('<button type="button" class="s4t-studio-rest">').attr({ 'data-key': 'rest ' + rest, 'aria-label': 'Also assigned: ' + rest, 'data-tooltip': rest }).text('+' + (people.length - 1))
            ].filter(Boolean));
        }
        // Every label of the card is always shown; the row grows when they need a second line.
        function paintLabels(row, cell) {
            paintChips(cell, row.now.idLabels.map(function (id) { return byId(labels, id); }).filter(Boolean).sort(function (a, b) { return a.name.localeCompare(b.name); }).map(function (label) {
                return paintColor($('<span class="s4t-studio-badge">').attr('data-key', label.id).css('color', label.ink).append($('<span>').text(label.name), cross(label, 'label')), label.color);
            }));
        }
        function buildRow(row) {
            row.node = $('<tr role="row">');
            row.tick = $('<input type="checkbox" class="s4t-studio-tick">').attr('aria-label', 'Select ' + row.now.title).on('click', function (event) {
                // Shift ticks everything between the last ticked card and this one.
                var shown = rows.filter(isShown), from = shown.indexOf(lastTicked), to = shown.indexOf(row), on = this.checked;
                if (event.shiftKey && from !== -1) shown.slice(Math.min(from, to), Math.max(from, to) + 1).forEach(function (item) { item.tick.prop('checked', on); });
                lastTicked = row; paintTicks();
            });
            row.node.append($('<td role="cell" class="s4t-studio-tick-cell">').append(row.tick));
            row.cells = {};
            columns.forEach(function (column) {
                row.cells[column.key] = $('<td role="cell">').attr('data-column', column.key).prop('hidden', !!colHidden[column.key]).append(column.cell(row, column)).appendTo(row.node);
                paintCell(row, column.key);
            });
            return row.node[0];
        }
        var dragColKey = null;
        function clearHeaderDrop() { ui.find('thead th').removeClass('is-dragging is-drop-before is-drop-after'); }
        function buildHead() {
            var shown = visibleColumns();
            ui[0].style.setProperty('--s4t-st-columns', '57px ' + shown.map(function (column) { return column.width || 'minmax(0, 1fr)'; }).join(' '));
            var all = $('<input type="checkbox" class="s4t-studio-tick" aria-label="Select all shown cards">').on('change', function () {
                var on = this.checked;
                rows.filter(isShown).forEach(function (row) { row.tick.prop('checked', on); });
                paintTicks();
            });
            ui.find('thead tr').empty().append($('<th role="columnheader" class="s4t-studio-tick-cell">').append(all), columns.map(function (column) {
                var head = $('<div>').append(
                    $('<span class="s4t-studio-col-grip" aria-hidden="true">').html(ICONS.grip),
                    $('<span>').text(column.name)
                );
                if (column.filter) head.append($('<span class="s4t-studio-filter-box">').append(
                    $('<button type="button" class="s4t-studio-filter">').attr({ 'data-filter': column.key, 'aria-label': 'Filter by ' + column.name.toLowerCase(), 'data-tooltip': 'Filter by ' + column.name.toLowerCase() }).append(ICONS.filter, '<b hidden></b>').on('click', function () { openFilter(this, column.key); }),
                    // As on labels and members: the cross shows on hover, here only while the filter is used.
                    $('<button type="button" class="s4t-studio-remove" tabindex="-1" hidden>').attr({ 'data-clear': column.key, 'aria-label': 'Clear the ' + column.name.toLowerCase() + ' filter', 'data-tooltip': 'Clear this filter' }).append(ICONS.close)
                        .on('click', function () { closeMenu(); filters[column.key].clear(); applyFilters(); })
                ));
                return $('<th role="columnheader" draggable="true">').attr({ 'data-column': column.key, 'aria-label': column.label || null, 'data-tooltip': null })
                    .prop('hidden', !!colHidden[column.key])
                    .append(head)
                    .on('dragstart', function (event) {
                        if (event.target.closest('button, input')) { event.preventDefault(); return; }
                        closeMenu();
                        dragColKey = column.key;
                        this.classList.add('is-dragging');
                        event.originalEvent.dataTransfer.effectAllowed = 'move';
                        try { event.originalEvent.dataTransfer.setData('text/plain', column.key); } catch (_) { }
                    })
                    .on('dragover', function (event) {
                        if (!dragColKey || dragColKey === column.key) return;
                        event.preventDefault();
                        event.originalEvent.dataTransfer.dropEffect = 'move';
                        var rect = this.getBoundingClientRect(), after = (event.originalEvent.clientX - rect.left) > rect.width / 2;
                        ui.find('thead th').removeClass('is-drop-before is-drop-after');
                        this.classList.add(after ? 'is-drop-after' : 'is-drop-before');
                    })
                    .on('dragleave', function (event) {
                        if (!this.contains(event.relatedTarget)) this.classList.remove('is-drop-before', 'is-drop-after');
                    })
                    .on('drop', function (event) {
                        if (!dragColKey || dragColKey === column.key) return;
                        event.preventDefault();
                        var rect = this.getBoundingClientRect(), after = (event.originalEvent.clientX - rect.left) > rect.width / 2;
                        moveColumn(dragColKey, column.key, after);
                        dragColKey = null; clearHeaderDrop();
                    })
                    .on('dragend', function () { dragColKey = null; clearHeaderDrop(); });
            }));
        }
        // Popover to toggle columns on/off and drag-reorder them.
        function openColumns(anchor) {
            var again = menu && menu.anchor === anchor;
            closeMenu();
            if (again) return;
            document.dispatchEvent(new Event('s4t-dismiss-tooltip'));
            var node = $('<div class="s4t-studio-menu s4t-studio-cols-menu" role="dialog" aria-label="Show, hide and reorder columns">');
            var actions = $('<div class="s4t-studio-cols-actions">').append(
                $('<button type="button">Hide all</button>').on('click', function () {
                    columns.forEach(function (col) { if (!col.required) colHidden[col.key] = true; });
                    saveColumnPrefs(); syncColumnLayout(); renderItems();
                }),
                $('<button type="button">Reset</button>').on('click', function () {
                    columns = defaultOrder.map(function (key) { return baseColumns.find(function (col) { return col.key === key; }); });
                    colHidden = {};
                    saveColumnPrefs(); syncColumnLayout(); renderItems();
                }),
                $('<button type="button">Show all</button>').on('click', function () {
                    colHidden = {};
                    saveColumnPrefs(); syncColumnLayout(); renderItems();
                })
            );
            var list = $('<div class="s4t-studio-cols-list">'), dragItemKey = null;
            function clearItemDrop() { list.children().removeClass('is-dragging is-drop-before is-drop-after'); }
            function renderItems() {
                list.empty();
                columns.forEach(function (col) {
                    var on = !colHidden[col.key];
                    var toggle = $('<input type="checkbox" role="switch">').prop({ checked: on, disabled: !!col.required })
                        .attr('aria-label', (on ? 'Hide ' : 'Show ') + col.menuName)
                        .on('change', function () {
                            if (col.required) return;
                            if (this.checked) delete colHidden[col.key]; else colHidden[col.key] = true;
                            saveColumnPrefs(); syncColumnLayout();
                            this.setAttribute('aria-label', (this.checked ? 'Hide ' : 'Show ') + col.menuName);
                        });
                    $('<div class="s4t-studio-cols-item" draggable="true">').attr('data-col-key', col.key).append(
                        $('<span class="s4t-studio-cols-grip" aria-hidden="true">').html(ICONS.grip),
                        $('<span class="s4t-studio-cols-name">').text(col.menuName),
                        col.required ? $('<span class="s4t-studio-cols-req">Always on</span>') : null,
                        $('<label class="s4t-studio-cols-switch">').attr('data-tooltip', col.required ? 'Title column stays visible' : null).append(toggle)
                    )
                    .on('dragstart', function (event) {
                        if (event.target.closest('input, label')) { event.preventDefault(); return; }
                        dragItemKey = col.key;
                        this.classList.add('is-dragging');
                        event.originalEvent.dataTransfer.effectAllowed = 'move';
                        try { event.originalEvent.dataTransfer.setData('text/plain', col.key); } catch (_) { }
                    })
                    .on('dragover', function (event) {
                        if (!dragItemKey || dragItemKey === col.key) return;
                        event.preventDefault();
                        event.originalEvent.dataTransfer.dropEffect = 'move';
                        var rect = this.getBoundingClientRect(), after = (event.originalEvent.clientY - rect.top) > rect.height / 2;
                        clearItemDrop();
                        this.classList.add(after ? 'is-drop-after' : 'is-drop-before');
                    })
                    .on('dragleave', function (event) {
                        if (!this.contains(event.relatedTarget)) this.classList.remove('is-drop-before', 'is-drop-after');
                    })
                    .on('drop', function (event) {
                        if (!dragItemKey || dragItemKey === col.key) return;
                        event.preventDefault();
                        var rect = this.getBoundingClientRect(), after = (event.originalEvent.clientY - rect.top) > rect.height / 2;
                        moveColumn(dragItemKey, col.key, after);
                        dragItemKey = null; renderItems();
                    })
                    .on('dragend', function () { dragItemKey = null; clearItemDrop(); })
                    .appendTo(list);
                });
            }
            renderItems();
            node.append($('<div class="s4t-studio-menu-head">').append($('<strong>').text('Columns'), $('<span>').text('Drag to reorder')), actions, list);
            node.on('keydown', function (event) { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeMenu(true); } });
            menu = { node: node, anchor: anchor, width: 268, maxHeight: 380 };
            $(anchor).attr('aria-expanded', 'true');
            ui.append(node);
            placeMenu(node, anchor, 268, 380);
            node.find('button').first().focus();
        }

        /* ---------- Ticks and bulk changes ---------- */
        function ticked() { return rows.filter(function (row) { return row.tick[0].checked; }); }
        function visibleTicked() { return rows.filter(function (row) { return row.tick[0].checked && isShown(row); }); }
        function paintTicks() {
            var picked = ticked(), shown = rows.filter(isShown), visiblePicked = picked.filter(isShown), on = visiblePicked.length, hidden = picked.length - on;
            rows.forEach(function (row) { row.node.toggleClass('is-ticked', row.tick[0].checked); });
            ui.find('thead .s4t-studio-tick').prop({ checked: !!shown.length && on === shown.length, indeterminate: on > 0 && on < shown.length, disabled: !shown.length });
            if (picked.length) bulk.find('.s4t-studio-picked').text(on + ' selected' + (hidden && !on ? ' (hidden)' : ''));
            var hiddenBadge = bulk.find('.s4t-studio-bulk-hidden').prop('hidden', !hidden);
            if (hidden) hiddenBadge.find('.s4t-studio-bulk-hidden-text').text(hidden + ' hidden');
            bulk.find('[data-bulk]').prop('disabled', !on).attr('data-tooltip', on ? null : 'All selected cards are hidden by filters');
            if (!on && menu && bulk[0].contains(menu.anchor)) closeMenu();
            bulk.prop('hidden', !picked.length);
            ui.toggleClass('has-bulk', !!picked.length);
            repositionBulkMenu();
        }
        bulk.find('.s4t-studio-unpick').on('click', function () {
            closeMenu();
            rows.forEach(function (row) { row.tick.prop('checked', false); });
            paintTicks();
        });
        bulk.find('[data-bulk-drop="hidden"]').on('click', function () {
            rows.forEach(function (row) { if (row.tick[0].checked && !isShown(row)) row.tick.prop('checked', false); });
            paintTicks();
        });
        bulk.on('click', '[data-bulk]', function () {
            var targets = visibleTicked(), field = this.getAttribute('data-bulk');
            if (!targets.length) return;
            if (field === 'points') openBulkPoints(this, targets);
            else openBulkPicker(this, field, targets);
        });
        function placeMenu(node, anchor, width, maxHeight) {
            var box = ($(anchor).closest('th')[0] || anchor).getBoundingClientRect();
            var limit = maxHeight || 320;
            var below = window.innerHeight - box.bottom - 14, over = box.top - 14;
            var preferAbove = bulk[0].contains(anchor);
            var above = preferAbove ? over >= Math.min(node[0].offsetHeight, limit) || over > below : below < Math.min(node[0].offsetHeight, limit) && over > below;
            node.css({ width: width, maxHeight: Math.min(limit, above ? over : below), left: Math.max(8, Math.min(box.left + box.width / 2 - width / 2, window.innerWidth - width - 8)) })
                .css(above ? { bottom: window.innerHeight - box.top + 8, top: '' } : { top: box.bottom + 8, bottom: '' }).toggleClass('is-above', above);
        }
        // Keeps an open bulk popover aligned when the Save footer appears/disappears and shifts the floating dock.
        function repositionBulkMenu() {
            if (!menu || !bulk[0].contains(menu.anchor)) return;
            var current = menu;
            requestAnimationFrame(function () {
                if (menu !== current || !document.body.contains(current.anchor)) return;
                placeMenu(current.node, current.anchor, current.width, current.maxHeight);
            });
        }
        // Dedicated bulk points popover: explicit Set / Clear per slot + Apply button with preview.
        function openBulkPoints(anchor, targets) {
            var again = menu && menu.anchor === anchor;
            closeMenu();
            if (again) return;
            document.dispatchEvent(new Event('s4t-dismiss-tooltip'));
            var cleared = { points: false, done: false };
            var node = $('<div class="s4t-studio-menu s4t-studio-bulk-pop" role="dialog" aria-label="Bulk edit points">');
            var countLabel = targets.length + (targets.length === 1 ? ' card' : ' cards');
            node.append($('<div class="s4t-studio-menu-head">').append($('<strong>').text('Points'), $('<span>').text(countLabel)));
            function rowUi(field, label, ends) {
                var input = $('<input type="text" inputmode="decimal" autocomplete="off" placeholder="Leave unchanged">').attr({ 'aria-label': label, 'data-field': field });
                var clearBtn = $('<button type="button" class="s4t-studio-mini-toggle" aria-pressed="false">Clear</button>').on('click', function () {
                    cleared[field] = !cleared[field];
                    $(this).attr('aria-pressed', String(cleared[field]));
                    input.prop('disabled', cleared[field]).toggleClass('is-invalid', false);
                    if (cleared[field]) input.val('');
                    error.prop('hidden', true);
                });
                return $('<div class="s4t-studio-bulk-row">').append(
                    $('<label class="s4t-studio-bulk-slot-label">').attr('data-slot', field).text(ends[0] + ' ' + label + ' ' + ends[1]),
                    $('<div class="s4t-studio-bulk-input-row">').append(input, clearBtn)
                );
            }
            var error = $('<p class="s4t-studio-bulk-error" role="alert" hidden>');
            var pointsRow = rowUi('points', 'Assigned', '()'), doneRow = rowUi('done', 'Completed', '[]');
            function apply() {
                var updates = [], invalid = null;
                ['points', 'done'].forEach(function (field) {
                    var input = node.find('input[data-field="' + field + '"]')[0];
                    if (cleared[field]) { updates.push([field, '']); return; }
                    var raw = input.value.trim();
                    if (!raw) return;
                    var parsed = readPoints(raw);
                    if (parsed === null) { invalid = input; input.classList.add('is-invalid'); }
                    else updates.push([field, parsed]);
                });
                if (invalid) {
                    error.text('Enter a number, ?, or click Clear.').prop('hidden', false);
                    invalid.focus();
                    return;
                }
                if (!updates.length) {
                    error.text('Enter a value or click Clear on at least one field.').prop('hidden', false);
                    return;
                }
                updates.forEach(function (pair) { change(targets, pair[0], pair[1]); });
                closeMenu(true);
            }
            var applyBtn = $('<button type="button" class="s4t-studio-bulk-apply">').text('Apply to ' + countLabel).on('click', apply);
            node.append(pointsRow, doneRow, error, $('<div class="s4t-studio-bulk-actions">').append(
                $('<button type="button" class="s4t-studio-bulk-cancel">Cancel</button>').on('click', function () { closeMenu(true); }),
                applyBtn
            ));
            node.on('input', 'input', function () {
                var raw = this.value.trim();
                $(this).toggleClass('is-invalid', raw !== '' && readPoints(raw) === null);
                error.prop('hidden', true);
            }).on('keydown', 'input', function (event) {
                if (event.key === 'Enter') { event.preventDefault(); apply(); }
            }).on('keydown', function (event) {
                if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeMenu(true); }
            });
            menu = { node: node, anchor: anchor, width: 276, maxHeight: 360 };
            $(anchor).attr('aria-expanded', 'true');
            ui.append(node);
            placeMenu(node, anchor, 276, 360);
            pointsRow.find('input').focus();
        }
        // Bulk picker: single toggle view for Members & Labels (click to add, click again to remove); List stays open until dismissed.
        function openBulkPicker(anchor, field, targets) {
            var single = field === 'idList', countLabel = targets.length + (targets.length === 1 ? ' card' : ' cards');
            var title = single ? 'Move to list' : field === 'idMembers' ? 'Members' : 'Labels';
            openMenu(anchor, {
                items: choices(field), single: single, keepOpen: true, faces: field === 'idMembers',
                title: title, subtitle: countLabel,
                state: function (id) {
                    var count = targets.filter(function (row) { return single ? row.now.idList === id : row.now[field].indexOf(id) !== -1; }).length;
                    return !count ? 'false' : count === targets.length ? 'true' : 'mixed';
                },
                pick: function (id, state) {
                    if (single) change(targets, field, id);
                    else change(targets, field, function (row) { return toggleId(row.now[field], id, state !== 'true'); });
                }
            });
        }

        /* ---------- Filters ---------- */
        function isShown(row) { return !row.node[0].hidden; }
        function isLeftOut(row) { return leaveOutNotSure && (byId(lists, row.now.idList) || {}).notSure; }
        function setExcludeNotSure(on) {
            leaveOutNotSure = on; closeMenu();
            if (!board) return;
            if (on) lists.forEach(function (list) { if (list.notSure) filters.idList.delete(list.id); });
            board.s4tTotals = totals(function (row) { return row.card; });
            applyFilters();
        }
        function matches(row) {
            if (isLeftOut(row)) return false;
            function has(ids, chosen) { return !chosen.size || (ids.length ? ids.some(function (id) { return chosen.has(id); }) : chosen.has('')); }
            if (!has(row.now.idMembers, filters.idMembers) || !has([row.now.idList], filters.idList) || !has(row.now.idLabels, filters.idLabels)) return false;
            if (!filters.search) return true;
            var list = byId(lists, row.now.idList);
            var fields = [row.now.title, list ? list.name : ''].concat(row.now.idLabels.map(function (id) { var label = byId(labels, id); return label ? label.name : ''; }));
            return fields.some(function (text) { return text && fuzzyScore(text, filters.search) >= 0; });
        }
        // Runs only when a filter changes, so a card never disappears while it is being edited.
        function applyFilters() {
            rows.forEach(function (row) { row.node[0].hidden = !matches(row); });
            var shown = rows.filter(isShown).length, all = rows.filter(function (row) { return !isLeftOut(row); }).length;
            var active = (filters.search ? 1 : 0) + filters.idMembers.size + filters.idList.size + filters.idLabels.size;
            cardCount.text(shown === all ? shown + (shown === 1 ? ' card' : ' cards') : shown + ' of ' + all + ' cards');
            clearAll.prop('hidden', !active).children('b').text(active);
            ui.find('[data-filter]').each(function () {
                var count = filters[this.getAttribute('data-filter')].size;
                $(this).toggleClass('is-on', !!count).find('b').text(count).prop('hidden', !count);
                $(this).siblings('.s4t-studio-remove').prop('hidden', !count);
            });
            if (board) paintMembers();
            if (shown || !board) message.prop('hidden', true);
            else setMessage(rows.length ? 'No cards match these filters.' : 'This board has no cards.', '', active ? 'Clear Filters' : '', clearFilters);
            paintTicks();
        }
        function clearFilters() {
            filters.search = ''; filters.idMembers.clear(); filters.idList.clear(); filters.idLabels.clear();
            search.find('input').val('');
            applyFilters();
        }
        search.find('input').on('input', function () { filters.search = this.value.trim().toLowerCase(); applyFilters(); });
        clearAll.on('click', clearFilters);
        ui.on('click', '.s4t-studio-member', function () {
            var id = $(this).data('member').id;
            if (!filters.idMembers.delete(id)) filters.idMembers.add(id);
            applyFilters();
        });

        /* ---------- One menu for cells, filters and bulk changes ---------- */
        function choices(field) { return field === 'idMembers' ? members : field === 'idList' ? lists : labels; }
        function openPicker(anchor, field, targets) {
            var single = field === 'idList';
            openMenu(anchor, {
                items: choices(field), single: single, faces: field === 'idMembers',
                state: function (id) {
                    var count = targets.filter(function (row) { return single ? row.now.idList === id : row.now[field].indexOf(id) !== -1; }).length;
                    return !count ? 'false' : count === targets.length ? 'true' : 'mixed';
                },
                pick: function (id, state) {
                    if (single) change(targets, field, id);
                    else change(targets, field, function (row) { return toggleId(row.now[field], id, state !== 'true'); });
                }
            });
        }
        function openFilter(anchor, field) {
            var none = field === 'idMembers' ? [{ id: '', name: 'Unassigned', color: GREY }] : field === 'idLabels' ? [{ id: '', name: 'No labels', color: GREY, square: true }] : [];
            openMenu(anchor, {
                items: choices(field).filter(function (item) { return !(leaveOutNotSure && item.notSure); }).concat(none), faces: field === 'idMembers',
                state: function (id) { return String(filters[field].has(id)); },
                pick: function (id, state) { if (state === 'true') filters[field].delete(id); else filters[field].add(id); applyFilters(); },
                active: function () { return filters[field].size > 0; },
                clear: function () { filters[field].clear(); applyFilters(); }
            });
        }
        function closeMenu(focus) {
            if (!menu) return;
            var old = menu; menu = null;
            old.node.remove(); $(old.anchor).attr('aria-expanded', 'false');
            if (focus) old.anchor.focus();
        }
        function openMenu(anchor, config) {
            var again = menu && menu.anchor === anchor;
            closeMenu();
            if (again) return;
            document.dispatchEvent(new Event('s4t-dismiss-tooltip'));
            var node = $('<div class="s4t-studio-menu">'), list = $('<div role="listbox">').attr('aria-multiselectable', String(!config.single));
            var clear = $('<button type="button" class="s4t-studio-menu-clear">Clear this filter</button>').on('click', function () { config.clear(); closeMenu(true); });
            function paint() {
                clear.prop('hidden', !config.clear || !config.active());
                list.children().each(function () { this.setAttribute('aria-selected', config.state($(this).data('id'))); });
            }
            if (config.title) {
                node.append($('<div class="s4t-studio-menu-head">').append($('<strong>').text(config.title), config.subtitle ? $('<span>').text(config.subtitle) : null));
            }
            var noMatch = $('<p class="s4t-studio-no-match" hidden>No matches found.</p>');
            var orderedItems = [];
            config.items.forEach(function (item, index) {
                var option = $('<button type="button" role="option" tabindex="-1">').data({ id: item.id, order: index, name: item.name });
                // People are photos only, here too; the name shows on hover.
                if (config.faces) option.attr({ 'aria-label': item.name, 'data-tooltip': item.name }).append(item.id ? face(item) : nobody());
                else option.append(dot(item.color).toggleClass('is-square', !!item.square), $('<span>').text(item.name), '<i class="s4t-studio-check" aria-hidden="true"></i>');
                option
                    .on('click', function () { config.pick(item.id, config.state(item.id)); if (config.single && !config.keepOpen) closeMenu(true); else paint(); }).appendTo(list);
                orderedItems.push(option[0]);
            });
            var search = $('<input type="search" placeholder="Search…" aria-label="Search options">').on('input', function () {
                var text = this.value.trim().toLowerCase(), shown = 0;
                var ranked = orderedItems.map(function (el) {
                    var score = fuzzyScore($(el).data('name'), text);
                    el.hidden = score < 0;
                    if (!el.hidden) shown++;
                    return { el: el, score: score, order: $(el).data('order') };
                }).sort(function (a, b) { return text ? (b.score - a.score) || (a.order - b.order) : a.order - b.order; });
                ranked.forEach(function (item) { list[0].appendChild(item.el); });
                list[0].appendChild(noMatch[0]);
                noMatch.prop('hidden', shown > 0 || !config.items.length);
            });
            node.append(search.prop('hidden', config.faces || config.items.length < 8), list.toggleClass('is-faces', !!config.faces));
            if (!config.items.length) list.append('<p>Nothing to choose on this board.</p>');
            else list.append(noMatch);
            node.append(clear);
            node.on('keydown', function (event) {
                if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeMenu(true); }
                if (event.key === 'Tab') closeMenu(true);
                var line = config.faces ? 6 : 1, shown = list.children('button:not([hidden])');
                var step = { ArrowDown: line, ArrowUp: -line, ArrowRight: config.faces ? 1 : 0, ArrowLeft: config.faces ? -1 : 0 }[event.key];
                if (step) { event.preventDefault(); shown.eq(Math.max(0, Math.min(shown.length - 1, shown.index(document.activeElement) + step))).focus(); }
                if (event.key === 'Enter' && event.target === search[0]) { event.preventDefault(); shown.first().click(); }
            });
            paint();
            var width = config.faces ? 276 : 254;
            menu = { node: node, anchor: anchor, width: width, maxHeight: 320 };
            $(anchor).attr('aria-expanded', 'true');
            ui.append(node);
            placeMenu(node, anchor, width, 320);
            var chosen = list.children('[aria-selected="true"]')[0];
            if (chosen) list[0].scrollTop = chosen.offsetTop - list[0].clientHeight / 2;
            (search[0].hidden ? $(chosen || list.children()[0]) : search).focus();
        }
        // As in card titles: a click on (assigned) or [completed] selects its number, so typing replaces it.
        ui.on('mousedown', '.s4t-studio-slot', function (event) {
            var input = $(this).find('input')[0];
            if (input === document.activeElement) return;
            event.preventDefault(); input.focus(); input.select();
        });
        // While typing, its tooltip would cover the next card.
        document.addEventListener('focusin', function (event) { if (event.target.closest('.s4t-studio-slot')) document.dispatchEvent(new Event('s4t-dismiss-tooltip')); });
        function outside(event) { if (menu && !menu.node[0].contains(event.target) && !menu.anchor.contains(event.target)) closeMenu(); }
        document.addEventListener('mousedown', outside);
        window.addEventListener('resize', function () { closeMenu(); paintSlides(); });
        wrap.on('scroll', function () { if (menu && body[0].contains(menu.anchor)) closeMenu(); }); // Only a menu of a cell would be left behind.

        // The name over a photo leans and moves a little with the mouse.
        ui.on('mousemove mouseleave', '.s4t-studio-person, .s4t-studio-rest, .s4t-studio-member > .s4t-studio-face', function (event) {
            var tip = document.getElementById('s4t-icon-tooltip'), box = this.getBoundingClientRect();
            if (!tip || stillness.matches) return;
            var side = event.type === 'mouseleave' ? 0 : Math.max(-1, Math.min(1, (event.clientX - box.left) / box.width * 2 - 1));
            tip.style.rotate = side * 9 + 'deg'; tip.style.translate = side * 8 + 'px 0';
        });

        // A list name that does not fit shows in full on hover.
        body.on('mouseenter', '.s4t-studio-picker', function () {
            var cut = $(this).find('em').toArray().some(function (name) { return name.scrollWidth > name.clientWidth; });
            if (cut) this.setAttribute('data-tooltip', $(this).data('full')); else this.removeAttribute('data-tooltip');
        });

        // Enter and the up/down arrows move through a column, so estimates can be typed card after card.
        body.on('keydown', 'input[data-field]', function (event) {
            var step = event.key === 'ArrowUp' || event.key === 'Enter' && event.shiftKey ? -1 : event.key === 'ArrowDown' || event.key === 'Enter' ? 1 : 0;
            if (!step || event.originalEvent.isComposing) return;
            event.preventDefault();
            var fields = body.find('tr:not([hidden]) input[data-field="' + this.getAttribute('data-field') + '"]');
            fields.eq(Math.max(0, fields.index(this) + step)).focus().select();
        });

        /* ---------- What the page or popup around it uses ---------- */
        function setBoard(data) {
            closeMenu();
            var old = {}, wereTicked = {};
            rows.forEach(function (row) { old[row.card.id] = row; wereTicked[row.card.id] = row.tick[0].checked; });
            board = $.extend({}, data);
            readBoard(data);
            var order = {};
            lists.forEach(function (list, index) { order[list.id] = index; });
            rows = data.cards.filter(function (card) { return !card.closed && order[card.idList] !== undefined; }).map(function (card) {
                var name = splitName(card.name), before = old[card.id];
                var base = { points: name.points, done: name.done, title: name.title, idMembers: card.idMembers || [], idList: card.idList, idLabels: card.idLabels || [] };
                var now = $.extend({}, base);
                // A refresh keeps what was edited here and updates the rest.
                if (before) FIELDS.forEach(function (field) { if (isChanged(before, field)) now[field] = before.now[field]; });
                return { card: card, base: base, now: now, link: card.shortLink || (card.shortUrl || '').split('/c/')[1] || card.id };
            }).sort(function (a, b) { return order[a.base.idList] - order[b.base.idList]; });
            board.s4tTotals = totals(function (row) { return row.card; });
            lastTicked = null;
            ui.find('.s4t-studio-members').empty(); teamTiles = '';
            body[0].replaceChildren.apply(body[0], rows.map(buildRow));
            rows.forEach(function (row) { if (wereTicked[row.card.id]) row.tick.prop('checked', true); });
            applyFilters();
            if (options.onChange) options.onChange(changedRows().length);
        }
        // Grey shapes in the exact places of the team tiles and the cards, on the first load and on a refresh.
        function setLoading(loading) {
            var strip = ui.find('.s4t-studio-members');
            ui.toggleClass('is-loading', loading).attr('aria-busy', String(loading)).find('.s4t-studio-skeleton, .is-blank').remove();
            if (!loading) return;
            closeMenu(); message.prop('hidden', true);
            if (!strip.children().length) strip.html('<div class="s4t-studio-member is-blank"><i></i><i></i></div>'.repeat(8));
            ui.find('.s4t-studio-panel').append('<div class="s4t-studio-skeleton" aria-hidden="true">' + ('<div>' + '<i></i>'.repeat(visibleColumns().length + 1) + '</div>').repeat(20) + '</div>');
        }
        function setMessage(title, text, action, run) {
            message.empty().prop('hidden', false).append($('<strong>').text(title), text ? $('<p>').text(text) : null, action ? $('<button type="button">').text(action).on('click', run) : null);
        }
        function discard() {
            changedRows().forEach(function (row) { FIELDS.forEach(function (field) { row.now[field] = row.base[field]; paintCell(row, field); }); });
            applyFilters(); afterChange();
        }
        buildHead(); paintTicks();
        return { setBoard: setBoard, setTeam: setTeam, setExcludeNotSure: setExcludeNotSure, setLoading: setLoading, setMessage: setMessage, discard: discard, openColumns: openColumns, changeCount: function () { return changedRows().length; } };
    }

    return { mount: mount, splitName: splitName, joinName: joinName, readPoints: readPoints, fuzzyScore: fuzzyScore };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = s4tCardEditor;
