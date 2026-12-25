/* Interactive Sheet Column Designer & Board Card Export for Sprint Helper */

(function (root, factory) {
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = factory();
    } else {
        var api = factory();
        root.s4tOpenCardExport = api.s4tOpenCardExport;
        root.s4tCloseCardExport = api.s4tCloseCardExport;
        root.s4tExportCardFields = api.s4tExportCardFields;
        root.s4tExtractFieldValue = api.s4tExtractFieldValue;
        root.s4tGetEffectiveCellValue = api.s4tGetEffectiveCellValue;
        root.s4tBuildExportCsv = api.s4tBuildExportCsv;
        root.s4tBuildExportExcel = api.s4tBuildExportExcel;
        root.s4tBuildExportXlsx = api.s4tBuildExportXlsx;
        root.s4tBuildExportTsv = api.s4tBuildExportTsv;
        root.s4tFilterAndSortCards = api.s4tFilterAndSortCards;
        root.s4tParseCustomOptions = api.s4tParseCustomOptions;
    }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {

    var FIELD_DEFINITIONS = [
        { key: 'list', label: 'List Name', desc: 'Trello List name (e.g. "Screening", "In Progress").' },
        { key: 'title', label: 'Title (Clean)', desc: 'Clean card title (without point badges).' },
        { key: 'title_raw', label: 'Title (Raw)', desc: 'Full card title (including any points or tags).' },
        { key: 'points', label: 'Story Points', desc: 'Story points (estimated/assigned).' },
        { key: 'completed_points', label: 'Completed Points', desc: 'Completed points (from [ ] or { }).' },
        { key: 'remaining_points', label: 'Remaining Points', desc: 'Remaining points.' },
        { key: 'members', label: 'Developers', desc: 'Developer / member names (or usernames).' },
        { key: 'product_owner', label: 'Product Owner', desc: 'Product Owner extracted from card labels ending with a dot "." (e.g. "Kashvi." -> "Kashvi").' },
        { key: 'labels', label: 'Labels', desc: 'Label names (excluding developer and product member labels).' },
        { key: 'due', label: 'Due Date', desc: 'Due date formatted (e.g. "2026-09-15").' },
        { key: 'status', label: 'Status', desc: 'Completion status ("Done" if in done list or dueComplete, otherwise "In Progress").' },
        { key: 'desc', label: 'Description', desc: 'Card description.' },
        { key: 'url', label: 'Card URL', desc: 'Direct link to Trello card (https://trello.com/c/...).' },
        { key: 'checklists', label: 'Checklists', desc: 'Checklist completion summary (e.g. "3/5").' },
        { key: 'blank', label: 'Blank Column', desc: 'Empty cell (for manual spreadsheet notes/remarks).' }
    ];

    var FIELD_MAP = {};
    FIELD_DEFINITIONS.forEach(function (f) { FIELD_MAP[f.key] = f; });

    var DEFAULT_COLUMNS = [
        { id: 'c_list', header: 'List Name', source: 'list', cellType: 'text' },
        { id: 'c_title', header: 'Title', source: 'title', cellType: 'text' },
        { id: 'c_labels', header: 'Labels', source: 'labels', cellType: 'text' },
        { id: 'c_status', header: 'Status', source: 'blank', cellType: 'custom_select', customOptions: 'Going Live, Not Going Live' },
        { id: 'c_dev_owner', header: 'Dev Owner', source: 'members', cellType: 'dev_select' },
        { id: 'c_dev_conf', header: 'Dev Confidence', source: 'blank', cellType: 'custom_select', customOptions: 'High, Medium, Low, NA' },
        { id: 'c_mgr_conf', header: 'Mgr Confidence', source: 'blank', cellType: 'custom_select', customOptions: 'High, Medium, Low, NA' },
        { id: 'c_po_owner', header: 'Product Owner', source: 'product_owner', cellType: 'custom_select', customOptions: '' },
        { id: 'c_po_conf', header: 'Product Confidence', source: 'blank', cellType: 'custom_select', customOptions: 'High, Medium, Low, NA' },
        { id: 'c_cs_owner', header: 'CS Owner', source: 'blank', cellType: 'custom_select', customOptions: '' },
        { id: 'c_cs_conf', header: 'CS Confidence', source: 'blank', cellType: 'custom_select', customOptions: 'High, Medium, Low, NA' },
        { id: 'c_risk', header: 'Risk (Comments)', source: 'blank', cellType: 'text' },
        { id: 'c_resolution', header: 'Resolution (Comments)', source: 'blank', cellType: 'text' }
    ];

    function s4tParseCustomOptions(rawOptions, fallback) {
        var raw = (rawOptions == null || String(rawOptions).trim() === '') ? (fallback || '') : rawOptions;
        var list = String(raw)
            .split(',')
            .map(function (s) { return s.trim(); })
            .filter(Boolean);
        var seen = new Set();
        var deduplicated = [];
        list.forEach(function (opt) {
            var lower = opt.toLowerCase();
            if (!seen.has(lower)) {
                seen.add(lower);
                deduplicated.push(opt);
            }
        });
        return deduplicated;
    }

    function s4tHasCustomDtypeColumns(columns) {
        return (columns || []).some(function (c) {
            return !c.hidden && c.cellType === 'custom_select';
        });
    }

    function s4tIsCsOwnerCol(col) {
        if (!col) return false;
        return col.id === 'c_cs_owner' || (col.header && col.header.trim().toLowerCase() === 'cs owner');
    }

    function s4tCleanLegacyCsOwner(col) {
        if (!col || !s4tIsCsOwnerCol(col)) return;
        if (col.customOptions && col.customOptions.includes('Product Owner, CS Member, QA, Tech Lead')) {
            col.customOptions = '';
        }
    }

    function s4tGetDotLabels(boardData) {
        var seen = new Set();
        var list = [];
        function addLabel(name) {
            var trimmed = String(name || '').trim();
            if (/[.．…]$/.test(trimmed)) {
                if (trimmed.length <= 80 && !/[\r\n]/.test(trimmed)) {
                    var clean = trimmed.replace(/[.．…]+$/, '').trim();
                    if (clean && !seen.has(clean.toLowerCase())) {
                        seen.add(clean.toLowerCase());
                        list.push(clean);
                    }
                }
            }
        }
        if (boardData) {
            if (Array.isArray(boardData.labels)) {
                boardData.labels.forEach(function (lb) { if (lb && lb.name) addLabel(lb.name); });
            }
            if (Array.isArray(boardData.cards)) {
                boardData.cards.forEach(function (c) {
                    if (c && Array.isArray(c.labels)) {
                        c.labels.forEach(function (lb) { if (lb && lb.name) addLabel(lb.name); });
                    }
                });
            }
            if (boardData.labelNames && typeof boardData.labelNames === 'object') {
                Object.values(boardData.labelNames).forEach(function (val) {
                    if (typeof val === 'string') addLabel(val);
                });
            }
        }
        if (typeof document !== 'undefined') {
            try {
                var domLabels = document.querySelectorAll(
                    '[data-testid*="card-label"], [data-testid*="compact-card-label"], [data-testid*="labels-popover"], [data-testid*="label-suggestion"], .card-label, .js-card-label, .edit-labels-list li, .js-select-label, input[data-testid*="label-name"], input.js-label-name, span[class*="label"], div[class*="label"], [data-color]'
                );
                for (var i = 0; i < domLabels.length; i++) {
                    var el = domLabels[i];
                    if (!el) continue;
                    var text = (el.textContent || '').trim();
                    if (text) addLabel(text);
                    var titleAttr = (el.getAttribute('title') || '').trim();
                    if (titleAttr) addLabel(titleAttr);
                    var ariaAttr = (el.getAttribute('aria-label') || '').trim();
                    if (ariaAttr) addLabel(ariaAttr);
                    if (el.tagName === 'INPUT' && el.value) {
                        addLabel(el.value);
                    }
                }
            } catch (_) { }
        }
        return list;
    }

    function s4tEscapeHtml(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function s4tNeutralizeFormula(text) {
        var str = String(text == null ? '' : text);
        if (/^[\s\u0000-\u001f]*[=+@-]/.test(str)) {
            return "'" + str;
        }
        return str;
    }

    function s4tSpreadsheetText(value) {
        return s4tEscapeHtml(s4tNeutralizeFormula(value));
    }

    function parsePoints(str) {
        if (typeof globalThis !== 'undefined' && typeof globalThis.parsePoints === 'function') {
            return globalThis.parsePoints(str);
        }
        var pAssigned = null, pCompleted = null;
        if (!str || typeof str !== 'string') return { assigned: null, completed: null };
        var slashM = str.match(/[(\[{\[]\s*((?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+))\s*\/\s*((?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+))\s*[)\]}]/);
        if (slashM) {
            pCompleted = parseFloat(slashM[1]);
            pAssigned = parseFloat(slashM[2]);
            return { assigned: pAssigned, completed: pCompleted };
        }
        var pM = str.match(/\(\s*(?:est|estimate|points?|pts?|sp)?\s*[:=]?\s*((?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+))\s*(?:pts?|points?|sp)?\s*\)/i);
        if (pM) {
            var v = parseFloat(pM[1]);
            if (!isNaN(v) && v >= 0) pAssigned = v;
        }
        var cM = str.match(/[\[\{]\s*(?:done|completed|spent|consumed)?\s*[:=]?\s*((?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+))\s*(?:pts?|points?|sp)?\s*[\]\}]/i);
        if (cM) {
            var cv = parseFloat(cM[1]);
            if (!isNaN(cv) && cv >= 0) pCompleted = cv;
        }
        return { assigned: pAssigned, completed: pCompleted };
    }

    function cleanTitle(title) {
        return String(title || '')
            .replace(/[([{]\s*(?:\?|\d+(?:\.\d+)?)(?:\s*\/\s*\d+(?:\.\d+)?)?\s*(?:pts?|points?)?\s*[)\]}]/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim() || title;
    }

    function isDoneList(listName) {
        var name = String(listName || '').toLowerCase();
        return /\b(done|finished|completed|shipped|released|closed|resolved|deploy(ed)?)\b/i.test(name);
    }

    function s4tExtractFieldValue(card, sourceKey, lookup) {
        if (!card || !sourceKey) return '';
        var listsById = (lookup && lookup.listsById) || new Map();
        var membersById = (lookup && lookup.membersById) || new Map();
        var labelsById = (lookup && lookup.labelsById) || new Map();

        switch (sourceKey) {
            case 'list': {
                if (card.list && card.list.name) return card.list.name;
                if (card.listName) return card.listName;
                if (listsById && typeof listsById.get === 'function') {
                    var l = listsById.get(card.idList);
                    if (l) return typeof l === 'string' ? l : (l.name || '');
                }
                if (lookup && lookup.lists && card.idList) {
                    var l2 = lookup.lists[card.idList] || (typeof lookup.lists.get === 'function' && lookup.lists.get(card.idList));
                    if (l2) return typeof l2 === 'string' ? l2 : (l2.name || '');
                }
                return '';
            }
            case 'title': {
                return cleanTitle(card.name);
            }
            case 'title_raw': {
                return card.name || '';
            }
            case 'points': {
                var pts = parsePoints(card.name);
                return pts.assigned !== null ? String(pts.assigned) : '';
            }
            case 'completed_points': {
                var pts2 = parsePoints(card.name);
                return pts2.completed !== null ? String(pts2.completed) : '';
            }
            case 'remaining_points': {
                var pts3 = parsePoints(card.name);
                if (pts3.assigned !== null) {
                    var comp = pts3.completed || 0;
                    return String(Math.max(0, Math.round((pts3.assigned - comp) * 100) / 100));
                } else if (pts3.completed !== null) {
                    return '0';
                }
                return '';
            }
            case 'members': {
                if (Array.isArray(card.members) && card.members.length) {
                    var mList = card.members.map(function (m) {
                        return m ? (m.fullName || m.username || m.name || (typeof m === 'string' ? m : '')) : '';
                    }).filter(Boolean);
                    if (mList.length) return mList.join(', ');
                }
                var memberIds = card.idMembers || [];
                return memberIds.map(function (id) {
                    if (membersById && typeof membersById.get === 'function') {
                        var m = membersById.get(id);
                        if (m) return typeof m === 'string' ? m : (m.fullName || m.username || m.name || '');
                    }
                    if (lookup && lookup.members) {
                        var m2 = lookup.members[id] || (typeof lookup.members.get === 'function' && lookup.members.get(id));
                        if (m2) return typeof m2 === 'string' ? m2 : (m2.fullName || m2.username || m2.name || '');
                    }
                    return '';
                }).filter(Boolean).join(', ');
            }
            case 'product_owner': {
                var poLabels = Array.isArray(card.labels) && card.labels.length ? card.labels : [];
                if (!poLabels.length && Array.isArray(card.idLabels)) {
                    poLabels = card.idLabels.map(function (id) { return labelsById.get(id); }).filter(Boolean);
                }
                for (var pi = 0; pi < poLabels.length; pi++) {
                    var lName = (poLabels[pi].name || '').trim();
                    if (/[.．…]$/.test(lName)) {
                        return lName.replace(/[.．…]+$/, '').trim();
                    }
                }
                return '';
            }
            case 'labels': {
                var labels = Array.isArray(card.labels) && card.labels.length ? card.labels : [];
                if (!labels.length && Array.isArray(card.idLabels)) {
                    labels = card.idLabels.map(function (id) { return labelsById.get(id); }).filter(Boolean);
                }
                var memberNamesSet = new Set();
                membersById.forEach(function (m) {
                    if (m && m.fullName) memberNamesSet.add(m.fullName.trim().toLowerCase());
                    if (m && m.username) memberNamesSet.add(m.username.trim().toLowerCase());
                });
                return labels.map(function (lb) {
                    return (lb.name || lb.color || '').trim();
                }).filter(function (name) {
                    if (!name) return false;
                    if (name.endsWith('.')) return false;
                    if (memberNamesSet.has(name.toLowerCase())) return false;
                    return true;
                }).join(', ');
            }
            case 'due': {
                if (!card.due) return '';
                try {
                    return String(card.due).slice(0, 10);
                } catch (_) {
                    return String(card.due);
                }
            }
            case 'status': {
                var targetList = listsById.get(card.idList);
                var isDone = card.dueComplete || (targetList && isDoneList(targetList.name));
                return isDone ? 'Done' : 'In Progress';
            }
            case 'desc': {
                return card.desc || '';
            }
            case 'url': {
                if (card.shortUrl) return card.shortUrl;
                if (card.shortLink) return 'https://trello.com/c/' + card.shortLink;
                if (card.url) return card.url;
                return card.id ? 'https://trello.com/c/' + card.id : '';
            }
            case 'checklists': {
                if (card.badges && card.badges.checkItems) {
                    return (card.badges.checkItemsChecked || 0) + '/' + card.badges.checkItems;
                }
                if (Array.isArray(card.checklists) && card.checklists.length) {
                    var total = 0, checked = 0;
                    card.checklists.forEach(function (cl) {
                        if (Array.isArray(cl.checkItems)) {
                            total += cl.checkItems.length;
                            cl.checkItems.forEach(function (ci) {
                                if (ci.state === 'complete') checked++;
                            });
                        }
                    });
                    return total > 0 ? (checked + '/' + total) : '';
                }
                return '';
            }
            case 'blank':
            default:
                return '';
        }
    }

    function s4tFilterAndSortCards(cards, boardData, options) {
        if (!Array.isArray(cards)) return [];
        var opts = options || {};
        var excludedLists = new Set(opts.excludedListIds || []);
        var excludedMembers = new Set(opts.excludedMemberIds || []);
        var excludedLabels = new Set(opts.excludedLabelIds || []);
        var excludeNotSure = !!opts.excludeNotSure;
        var notSureListIds = new Set();

        if (boardData && Array.isArray(boardData.lists)) {
            boardData.lists.forEach(function (l) {
                if (excludeNotSure && /\bnot[\s_-]*sure\b/i.test(l.name)) {
                    notSureListIds.add(l.id);
                }
            });
        }

        var isCommonCardFn = (typeof globalThis !== 'undefined' && typeof globalThis.s4tIsCommonCard === 'function')
            ? globalThis.s4tIsCommonCard
            : function (c) { return /\b(release|template)\b/i.test(c.name || ''); };

        var filtered = cards.filter(function (card) {
            if (!card || card.closed) return false;
            if (isCommonCardFn(card)) return false;
            if (excludedLists.has(card.idList)) return false;
            if (notSureListIds.has(card.idList)) return false;

            if (excludedMembers.size > 0) {
                var members = card.idMembers || [];
                if (members.length === 0 && excludedMembers.has('__unassigned__')) return false;
                if (members.length > 0 && members.every(function (id) { return excludedMembers.has(id); })) return false;
            }

            if (excludedLabels.size > 0) {
                var cardLabels = Array.isArray(card.labels) ? card.labels.map(function (l) { return l.id || l.name; }) : [];
                if (!cardLabels.length && Array.isArray(card.idLabels)) cardLabels = card.idLabels;
                if (cardLabels.length === 0 && excludedLabels.has('__unlabeled__')) return false;
                if (cardLabels.some(function (lbl) { return excludedLabels.has(lbl); })) return false;
            }

            return true;
        });

        var sortBy = opts.sortBy || 'list';
        var listIndexMap = new Map();
        if (boardData && Array.isArray(boardData.lists)) {
            boardData.lists.forEach(function (l, idx) { listIndexMap.set(l.id, idx); });
        }
        var memberNameMap = new Map();
        if (boardData && Array.isArray(boardData.members)) {
            boardData.members.forEach(function (m) { memberNameMap.set(m.id, (m.fullName || m.username || '').toLowerCase()); });
        }

        filtered.sort(function (a, b) {
            switch (sortBy) {
                case 'dev': {
                    var devA = (a.idMembers && a.idMembers[0] && memberNameMap.get(a.idMembers[0])) || 'zzz';
                    var devB = (b.idMembers && b.idMembers[0] && memberNameMap.get(b.idMembers[0])) || 'zzz';
                    return devA.localeCompare(devB);
                }
                case 'title': {
                    var titleA = cleanTitle(a.name).toLowerCase();
                    var titleB = cleanTitle(b.name).toLowerCase();
                    return titleA.localeCompare(titleB);
                }
                case 'points_desc': {
                    var pa = parsePoints(a.name).assigned || 0;
                    var pb = parsePoints(b.name).assigned || 0;
                    return pb - pa;
                }
                case 'points_asc': {
                    var pa2 = parsePoints(a.name).assigned || 0;
                    var pb2 = parsePoints(b.name).assigned || 0;
                    return pa2 - pb2;
                }
                case 'due': {
                    var dueA = a.due || '9999-99-99';
                    var dueB = b.due || '9999-99-99';
                    return dueA.localeCompare(dueB);
                }
                case 'list':
                default: {
                    var idxA = listIndexMap.has(a.idList) ? listIndexMap.get(a.idList) : 999;
                    var idxB = listIndexMap.has(b.idList) ? listIndexMap.get(b.idList) : 999;
                    if (idxA !== idxB) return idxA - idxB;
                    return (a.pos || 0) - (b.pos || 0);
                }
            }
        });

        return filtered;
    }

    function getCardGroupKey(card, sortBy, lookup) {
        if (!card) return '';
        var listsById = (lookup && lookup.listsById) || new Map();
        var membersById = (lookup && lookup.membersById) || new Map();
        switch (sortBy) {
            case 'dev': {
                var mId = card.idMembers && card.idMembers[0];
                var m = mId ? membersById.get(mId) : null;
                return m ? (m.fullName || m.username || 'Unassigned') : 'Unassigned';
            }
            case 'due': {
                return card.due ? String(card.due).slice(0, 10) : 'No Due Date';
            }
            case 'points_desc':
            case 'points_asc': {
                var pts = parsePoints(card.name).assigned;
                return pts !== null ? (pts + ' Points') : '0 Points';
            }
            case 'title': {
                var t = cleanTitle(card.name).trim();
                return t ? t.charAt(0).toUpperCase() : '#';
            }
            case 'list':
            default: {
                var l = listsById.get(card.idList);
                return l ? (l.name || 'Unknown List') : 'Unknown List';
            }
        }
    }

    function s4tGetEffectiveCellValue(card, col, lookup, options) {
        if (!card || !col) return '';
        var opts = options || {};
        var cellKey1 = card.id + '_' + col.id;
        var cellKey2 = card.id + ':' + col.id;

        // 1. Manual edit in preview table takes precedence
        if (opts.editedCells) {
            if (opts.editedCells[cellKey1] !== undefined) return opts.editedCells[cellKey1];
            if (opts.editedCells[cellKey2] !== undefined) return opts.editedCells[cellKey2];
        }

        var colId = String(col.id || '').toLowerCase();
        var colSource = String(col.source || '').toLowerCase();
        var hNorm = String(col.header || '').toLowerCase();

        // 2. Direct extraction if column has an active data source (not blank)
        if (colSource && colSource !== 'blank') {
            var extracted = s4tExtractFieldValue(card, col.source, lookup);
            if (extracted !== '') return extracted;
        }

        // 3. Fallbacks and defaults
        // Risk (Comments) (c_risk)
        if (colId === 'c_risk' || hNorm.includes('risk')) {
            var desc = card.desc || '';
            var riskMatch = desc.match(/risk\s*[:=]\s*([^\r\n]+)/i);
            if (riskMatch && riskMatch[1].trim()) return riskMatch[1].trim();
            return 'None';
        }

        // Resolution (Comments) (c_resolution)
        if (colId === 'c_resolution' || hNorm.includes('resolution')) {
            var desc2 = card.desc || '';
            var resMatch = desc2.match(/resolution\s*[:=]\s*([^\r\n]+)/i);
            if (resMatch && resMatch[1].trim()) return resMatch[1].trim();
            return 'None';
        }

        // Product Owner (c_po_owner) - check card.labels directly if not extracted in step 2
        if (colId === 'c_po_owner' || hNorm === 'product owner' || colSource === 'product_owner') {
            var poLabels = Array.isArray(card.labels) ? card.labels : [];
            for (var pi = 0; pi < poLabels.length; pi++) {
                var pName = (poLabels[pi] && (poLabels[pi].name || (typeof poLabels[pi] === 'string' ? poLabels[pi] : '')) || '').trim();
                if (/[.．…]$/.test(pName)) {
                    return pName.replace(/[.．…]+$/, '').trim();
                }
            }
            return '';
        }

        // Blank columns, custom select dropdowns, confidence columns, status, etc.
        // By default, none of the default values should be selected.
        return '';
    }

    function s4tIsHighZoomOrResolution(win, diag) {
        var w = win || (typeof window !== 'undefined' ? window : null);
        var d = diag;
        var dpr = (w && typeof w.devicePixelRatio === 'number') ? w.devicePixelRatio : 1;
        var winW = (w && typeof w.innerWidth === 'number') ? w.innerWidth : 1920;
        var winH = (w && typeof w.innerHeight === 'number') ? w.innerHeight : 1080;
        var dW = (d && d.length && d[0]) ? (d[0].clientWidth || (typeof d.outerWidth === 'function' ? d.outerWidth() : winW)) : winW;
        var dH = (d && d.length && d[0]) ? (d[0].clientHeight || (typeof d.outerHeight === 'function' ? d.outerHeight() : winH)) : winH;

        // High resolution display scaling / zoomed in (devicePixelRatio > 1.15, or constrained viewport/dialog)
        return (dpr > 1.15 || winH <= 760 || winW <= 1180 || dH <= 680 || dW <= 1020);
    }

    function s4tBuildExportCsv(columns, cards, lookup, options) {
        var opts = options || {};
        var insertSeparator = !!opts.insertSeparatorRow;
        var sortBy = opts.sortBy || 'list';
        var activeCols = (columns || []).filter(function (c) { return !c.hidden; });
        var lines = [];
        var headers = activeCols.map(function (c) {
            var h = String(c.header || '').replace(/"/g, '""');
            return '"' + s4tNeutralizeFormula(h) + '"';
        });
        lines.push(headers.join(','));

        var prevGroup = null;
        cards.forEach(function (card) {
            if (insertSeparator) {
                var grp = getCardGroupKey(card, sortBy, lookup);
                if (prevGroup !== null && grp !== prevGroup) {
                    lines.push(activeCols.map(function () { return '""'; }).join(','));
                }
                prevGroup = grp;
            }
            var row = activeCols.map(function (c) {
                var val = s4tGetEffectiveCellValue(card, c, lookup, opts);
                var safeVal = s4tNeutralizeFormula(val);
                return '"' + String(safeVal).replace(/"/g, '""') + '"';
            });
            lines.push(row.join(','));
        });

        return '\uFEFF' + lines.join('\r\n');
    }

    function s4tBuildExportExcel(columns, cards, lookup, title, options) {
        var opts = options;
        if (typeof title === 'object' && title !== null && !options) {
            opts = title;
            title = 'Sprint Cards';
        }
        opts = opts || {};
        var insertSeparator = !!opts.insertSeparatorRow;
        var sortBy = opts.sortBy || 'list';
        var activeCols = (columns || []).filter(function (c) { return !c.hidden; });

        var sheetTitle = s4tEscapeHtml(title || 'Sprint Cards');
        var s = [
            '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">',
            '<head>',
            '<meta http-equiv="Content-Type" content="text/html; charset=UTF-8">',
            '<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet>',
            '<x:Name>' + sheetTitle + '</x:Name>',
            '<x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>',
            '</x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->',
            '<style>',
            'table { border-collapse: collapse; width: 100%; font-family: \'Times New Roman\', Times, serif; font-size: 11pt; }',
            'th { border: 1px solid #7cb594; padding: 8px 12px; text-align: left; background-color: #b7e1cd; color: #000000; font-weight: bold; font-family: \'Times New Roman\', Times, serif; }',
            'td { border: 1px solid #dfe1e6; padding: 6px 10px; vertical-align: top; mso-number-format:"\\@"; font-family: \'Times New Roman\', Times, serif; color: #000000; }',
            'tr.s4t-even td { background-color: #f4f5f7; }',
            'tr.s4t-sep td { height: 12px; background-color: #ebecf0; border: 1px solid #dfe1e6; }',
            '</style>',
            '</head>',
            '<body>',
            '<table border="1">',
            '<thead><tr>'
        ];

        activeCols.forEach(function (c) {
            s.push('<th>' + s4tSpreadsheetText(c.header || '') + '</th>');
        });
        s.push('</tr></thead><tbody>');

        var prevGroup = null;
        cards.forEach(function (card, rIdx) {
            var grp = getCardGroupKey(card, sortBy, lookup);
            if (prevGroup !== null && grp !== prevGroup) {
                if (insertSeparator) {
                    s.push('<tr class="s4t-sep"><td colspan="' + activeCols.length + '">&nbsp;</td></tr>');
                }
            }
            prevGroup = grp;

            var trClass = (rIdx % 2 === 1) ? ' class="s4t-even"' : '';

            s.push('<tr' + trClass + '>');
            activeCols.forEach(function (c) {
                var val = s4tGetEffectiveCellValue(card, c, lookup, opts);
                var extraStyle = '';
                var valNorm = String(val || '').trim().toLowerCase();
                if (valNorm === 'going live' || valNorm === 'high') {
                    extraStyle = ' color: #059669; font-weight: bold;';
                } else if (valNorm === 'low' || valNorm === 'not going live') {
                    extraStyle = ' color: #dc2626; font-weight: bold;';
                } else if (valNorm === 'medium') {
                    extraStyle = ' color: #d97706;';
                } else if (valNorm === 'na') {
                    extraStyle = ' color: #6b7280;';
                }
                s.push('<td' + (extraStyle ? ' style="' + extraStyle + '"' : '') + '>' + s4tSpreadsheetText(val) + '</td>');
            });
            s.push('</tr>');
        });

        s.push('</tbody></table></body></html>');
        return s.join('\n');
    }

    function s4tBuildExportTsv(columns, cards, lookup, options) {
        var opts = options || {};
        var insertSeparator = !!opts.insertSeparatorRow;
        var sortBy = opts.sortBy || 'list';
        var activeCols = (columns || []).filter(function (c) { return !c.hidden; });
        var lines = [];
        lines.push(activeCols.map(function (c) { return s4tNeutralizeFormula(c.header || '').replace(/\t/g, ' '); }).join('\t'));

        var prevGroup = null;
        cards.forEach(function (card) {
            if (insertSeparator) {
                var grp = getCardGroupKey(card, sortBy, lookup);
                if (prevGroup !== null && grp !== prevGroup) {
                    lines.push(activeCols.map(function () { return ''; }).join('\t'));
                }
                prevGroup = grp;
            }
            var row = activeCols.map(function (c) {
                var val = s4tGetEffectiveCellValue(card, c, lookup, opts);
                return s4tNeutralizeFormula(val).replace(/[\t\r\n]+/g, ' ');
            });
            lines.push(row.join('\t'));
        });

        return lines.join('\n');
    }

    function s4tEscapeXml(str) {
        if (str == null) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&apos;')
            .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
    }

    function s4tColToLetter(colIndex) {
        var temp = colIndex + 1;
        var letter = '';
        while (temp > 0) {
            var mod = (temp - 1) % 26;
            letter = String.fromCharCode(65 + mod) + letter;
            temp = Math.floor((temp - mod) / 26);
        }
        return letter;
    }

    function s4tStringToUtf8(str) {
        if (typeof TextEncoder !== 'undefined') {
            return new TextEncoder().encode(str);
        }
        if (typeof Buffer !== 'undefined') {
            return new Uint8Array(Buffer.from(str, 'utf8'));
        }
        var utf8 = [];
        for (var i = 0; i < str.length; i++) {
            var charcode = str.charCodeAt(i);
            if (charcode < 0x80) utf8.push(charcode);
            else if (charcode < 0x800) {
                utf8.push(0xc0 | (charcode >> 6), 0x80 | (charcode & 0x3f));
            } else if (charcode < 0xd800 || charcode >= 0xe000) {
                utf8.push(0xe0 | (charcode >> 12), 0x80 | ((charcode >> 6) & 0x3f), 0x80 | (charcode & 0x3f));
            } else {
                i++;
                charcode = 0x10000 + (((charcode & 0x3ff) << 10) | (str.charCodeAt(i) & 0x3ff));
                utf8.push(0xf0 | (charcode >> 18), 0x80 | ((charcode >> 12) & 0x3f), 0x80 | ((charcode >> 6) & 0x3f), 0x80 | (charcode & 0x3f));
            }
        }
        return new Uint8Array(utf8);
    }

    function s4tCrc32(bytes) {
        var table = s4tCrc32.table;
        if (!table) {
            table = new Uint32Array(256);
            for (var i = 0; i < 256; i++) {
                var c = i;
                for (var k = 0; k < 8; k++) {
                    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
                }
                table[i] = c;
            }
            s4tCrc32.table = table;
        }
        var crc = 0 ^ (-1);
        for (var j = 0; j < bytes.length; j++) {
            crc = (crc >>> 8) ^ table[(crc ^ bytes[j]) & 0xff];
        }
        return (crc ^ (-1)) >>> 0;
    }

    function s4tCreateZip(files) {
        var prepared = files.map(function (f) {
            var nameBytes = s4tStringToUtf8(f.name);
            var dataBytes = (typeof f.data === 'string')
                ? s4tStringToUtf8(f.data)
                : (f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data));
            return {
                nameBytes: nameBytes,
                dataBytes: dataBytes,
                crc: s4tCrc32(dataBytes),
                size: dataBytes.length
            };
        });

        var totalLocalSize = 0;
        var totalCdSize = 0;
        prepared.forEach(function (p) {
            totalLocalSize += 30 + p.nameBytes.length + p.size;
            totalCdSize += 46 + p.nameBytes.length;
        });
        var totalSize = totalLocalSize + totalCdSize + 22;

        var out = new Uint8Array(totalSize);
        var view = new DataView(out.buffer);
        var localOffset = 0;
        var cdOffset = totalLocalSize;

        prepared.forEach(function (p) {
            var startLocal = localOffset;

            // Local file header (30 bytes)
            view.setUint32(localOffset, 0x04034b50, true);
            view.setUint16(localOffset + 4, 20, true);
            view.setUint16(localOffset + 6, 0x0800, true);
            view.setUint16(localOffset + 8, 0, true);
            view.setUint16(localOffset + 10, 0, true);
            view.setUint16(localOffset + 12, 0, true);
            view.setUint32(localOffset + 14, p.crc, true);
            view.setUint32(localOffset + 18, p.size, true);
            view.setUint32(localOffset + 22, p.size, true);
            view.setUint16(localOffset + 26, p.nameBytes.length, true);
            view.setUint16(localOffset + 28, 0, true);
            out.set(p.nameBytes, localOffset + 30);
            localOffset += 30 + p.nameBytes.length;

            out.set(p.dataBytes, localOffset);
            localOffset += p.size;

            // Central directory file header (46 bytes)
            view.setUint32(cdOffset, 0x02014b50, true);
            view.setUint16(cdOffset + 4, 20, true);
            view.setUint16(cdOffset + 6, 20, true);
            view.setUint16(cdOffset + 8, 0x0800, true);
            view.setUint16(cdOffset + 10, 0, true);
            view.setUint16(cdOffset + 12, 0, true);
            view.setUint16(cdOffset + 14, 0, true);
            view.setUint32(cdOffset + 16, p.crc, true);
            view.setUint32(cdOffset + 20, p.size, true);
            view.setUint32(cdOffset + 24, p.size, true);
            view.setUint16(cdOffset + 28, p.nameBytes.length, true);
            view.setUint16(cdOffset + 30, 0, true);
            view.setUint16(cdOffset + 32, 0, true);
            view.setUint16(cdOffset + 34, 0, true);
            view.setUint16(cdOffset + 36, 0, true);
            view.setUint32(cdOffset + 38, 0, true);
            view.setUint32(cdOffset + 42, startLocal, true);
            out.set(p.nameBytes, cdOffset + 46);
            cdOffset += 46 + p.nameBytes.length;
        });

        // End of central directory record (22 bytes)
        view.setUint32(cdOffset, 0x06054b50, true);
        view.setUint16(cdOffset + 4, 0, true);
        view.setUint16(cdOffset + 6, 0, true);
        view.setUint16(cdOffset + 8, prepared.length, true);
        view.setUint16(cdOffset + 10, prepared.length, true);
        view.setUint32(cdOffset + 12, totalCdSize, true);
        view.setUint32(cdOffset + 16, totalLocalSize, true);
        view.setUint16(cdOffset + 20, 0, true);

        return out;
    }

    function s4tBuildExportXlsx(columns, cards, lookup, title, options) {
        // Support flexible argument order: (cards, columns, ...) vs (columns, cards, ...)
        if (Array.isArray(columns) && Array.isArray(cards)) {
            var firstCol = columns[0];
            var firstCard = cards[0];
            if ((firstCol && (firstCol.idList || firstCol.name !== undefined) && !firstCol.cellType && !firstCol.header) ||
                (firstCard && (firstCard.cellType !== undefined || firstCard.header !== undefined))) {
                var temp = columns;
                columns = cards;
                cards = temp;
            }
        }

        var opts = options;
        if (typeof title === 'object' && title !== null && !options) {
            opts = title;
            title = 'Sprint Cards';
        }
        opts = opts || {};
        title = title || 'Sprint Cards';
        var insertSeparator = !!opts.insertSeparatorRow;
        var sortBy = opts.sortBy || 'list';
        var activeCols = (columns || []).filter(function (c) { return !c.hidden; });
        var sheetTitle = s4tEscapeXml(String(title).substring(0, 31).replace(/[\[\]*?:/\\]/g, ' '));

        var colsXml = '<cols>' + activeCols.map(function (c, idx) {
            var w = 16;
            var h = String(c.header || '').toLowerCase();
            if (h.includes('title')) w = 45;
            else if (h.includes('list')) w = 22;
            else if (h.includes('label')) w = 24;
            else if (h.includes('owner') || h.includes('dev')) w = 20;
            else if (h.includes('conf')) w = 16;
            else if (h.includes('status')) w = 16;
            else if (h.includes('risk') || h.includes('resolution')) w = 28;
            return '<col min="' + (idx + 1) + '" max="' + (idx + 1) + '" width="' + w + '" customWidth="1"/>';
        }).join('') + '</cols>';

        var rowsXml = '';
        rowsXml += '<row r="1" ht="26" customHeight="1">';
        activeCols.forEach(function (c, idx) {
            var colLet = s4tColToLetter(idx);
            rowsXml += '<c r="' + colLet + '1" s="1" t="inlineStr"><is><t>' + s4tEscapeXml(c.header || '') + '</t></is></c>';
        });
        rowsXml += '</row>';

        var prevGroup = null;
        var currentRowNum = 2;

        (cards || []).forEach(function (card) {
            if (insertSeparator) {
                var grp = getCardGroupKey(card, sortBy, lookup);
                if (prevGroup !== null && grp !== prevGroup) {
                    rowsXml += '<row r="' + currentRowNum + '" ht="10" customHeight="1">';
                    activeCols.forEach(function (c, idx) {
                        var colLet = s4tColToLetter(idx);
                        rowsXml += '<c r="' + colLet + currentRowNum + '" s="3"/>';
                    });
                    rowsXml += '</row>';
                    currentRowNum++;
                }
                prevGroup = grp;
            }

            var sIdx = (currentRowNum % 2 === 1) ? 2 : 0;
            rowsXml += '<row r="' + currentRowNum + '" ht="20" customHeight="1">';
            activeCols.forEach(function (c, idx) {
                var colLet = s4tColToLetter(idx);
                var val = s4tGetEffectiveCellValue(card, c, lookup, opts);
                rowsXml += '<c r="' + colLet + currentRowNum + '" s="' + sIdx + '" t="inlineStr"><is><t>' + s4tEscapeXml(val) + '</t></is></c>';
            });
            rowsXml += '</row>';
            currentRowNum++;
        });

        var valEntries = [];
        var maxRow = Math.max(1000, currentRowNum + 100);

        activeCols.forEach(function (c, idx) {
            var colLet = s4tColToLetter(idx);
            var colId = String(c.id || '').toLowerCase();
            var hNorm = String(c.header || '').toLowerCase();
            var optionsList = [];

            if (c.cellType === 'dev_select' || colId === 'c_dev_owner' || hNorm === 'dev owner') {
                if (lookup && Array.isArray(lookup.developers) && lookup.developers.length) {
                    optionsList = lookup.developers.slice();
                } else {
                    var devMembers = [];
                    if (lookup && lookup.boardData && Array.isArray(lookup.boardData.members)) {
                        devMembers = lookup.boardData.members;
                    } else if (lookup && lookup.membersById) {
                        devMembers = Array.from(lookup.membersById.values());
                    } else if (lookup && lookup.members) {
                        devMembers = Object.values(lookup.members);
                    }
                    var devSeen = new Set();
                    devMembers.forEach(function (m) {
                        var mName = typeof m === 'string' ? m : (m ? (m.fullName || m.username || m.name || '') : '');
                        if (mName && !devSeen.has(mName.toLowerCase())) {
                            devSeen.add(mName.toLowerCase());
                            optionsList.push(mName);
                        }
                    });
                }
            } else if (colId === 'c_po_owner' || hNorm === 'product owner' || c.source === 'product_owner') {
                optionsList = s4tParseCustomOptions(c.customOptions);
                if (!optionsList.length && lookup && Array.isArray(lookup.productOwners)) {
                    optionsList = lookup.productOwners.slice();
                }
                if (!optionsList.length) {
                    var boardData = (lookup && lookup.boardData) || (opts && opts.boardData);
                    optionsList = (opts && opts.dotLabels) || (boardData ? s4tGetDotLabels(boardData) : []);
                }
            } else if (colId === 'c_cs_owner' || hNorm === 'cs owner') {
                optionsList = s4tParseCustomOptions(c.customOptions);
                if (!optionsList.length && lookup && Array.isArray(lookup.csOwners)) {
                    optionsList = lookup.csOwners.slice();
                }
            } else if (c.cellType === 'custom_select') {
                optionsList = s4tParseCustomOptions(c.customOptions);
            }

            if (!optionsList.length) {
                if (colId === 'c_status' || hNorm === 'status') {
                    optionsList = ['Going Live', 'Not Going Live'];
                } else if (colId === 'c_dev_conf' || colId === 'c_mgr_conf' || colId === 'c_po_conf' || colId === 'c_cs_conf' || hNorm.includes('confidence')) {
                    optionsList = ['High', 'Medium', 'Low', 'NA'];
                }
            }

            if (optionsList && optionsList.length > 0) {
                var cleanOptions = optionsList.map(function (o) {
                    return String(o).replace(/[,"]/g, ' ').trim();
                }).filter(Boolean);
                if (cleanOptions.length > 0) {
                    valEntries.push({
                        sqref: colLet + '2:' + colLet + maxRow,
                        formula: '&quot;' + cleanOptions.join(',') + '&quot;'
                    });
                }
            }
        });

        var validationsXml = '';
        if (valEntries.length > 0) {
            validationsXml = '<dataValidations count="' + valEntries.length + '">' +
                valEntries.map(function (v) {
                    return '<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" sqref="' + v.sqref + '"><formula1>' + v.formula + '</formula1></dataValidation>';
                }).join('') +
                '</dataValidations>';
        }

        var contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n' +
            '  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n' +
            '  <Default Extension="xml" ContentType="application/xml"/>\n' +
            '  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>\n' +
            '  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>\n' +
            '  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>\n' +
            '</Types>';

        var rels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n' +
            '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>\n' +
            '</Relationships>';

        var wb = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
            '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">\n' +
            '  <sheets>\n' +
            '    <sheet name="' + sheetTitle + '" sheetId="1" r:id="rId1"/>\n' +
            '  </sheets>\n' +
            '</workbook>';

        var wbRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n' +
            '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>\n' +
            '  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>\n' +
            '</Relationships>';

        var styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
            '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">\n' +
            '  <fonts count="2">\n' +
            '    <font><sz val="11"/><name val="Times New Roman"/></font>\n' +
            '    <font><b/><sz val="11"/><name val="Times New Roman"/></font>\n' +
            '  </fonts>\n' +
            '  <fills count="5">\n' +
            '    <fill><patternFill patternType="none"/></fill>\n' +
            '    <fill><patternFill patternType="gray125"/></fill>\n' +
            '    <fill><patternFill patternType="solid"><fgColor rgb="FFB7E1CD"/></patternFill></fill>\n' +
            '    <fill><patternFill patternType="solid"><fgColor rgb="FFF4F5F7"/></patternFill></fill>\n' +
            '    <fill><patternFill patternType="solid"><fgColor rgb="FFEBECF0"/></patternFill></fill>\n' +
            '  </fills>\n' +
            '  <borders count="2">\n' +
            '    <border><left/><right/><top/><bottom/></border>\n' +
            '    <border>\n' +
            '      <left style="thin"><color rgb="FFDFE1E6"/></left>\n' +
            '      <right style="thin"><color rgb="FFDFE1E6"/></right>\n' +
            '      <top style="thin"><color rgb="FFDFE1E6"/></top>\n' +
            '      <bottom style="thin"><color rgb="FFDFE1E6"/></bottom>\n' +
            '    </border>\n' +
            '  </borders>\n' +
            '  <cellStyleXfs count="1">\n' +
            '    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>\n' +
            '  </cellStyleXfs>\n' +
            '  <cellXfs count="4">\n' +
            '    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0"><alignment vertical="center"/></xf>\n' +
            '    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center"/></xf>\n' +
            '    <xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center"/></xf>\n' +
            '    <xf numFmtId="0" fontId="0" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="center"/></xf>\n' +
            '  </cellXfs>\n' +
            '</styleSheet>';

        var sheet1 = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
            '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">\n' +
            '  ' + colsXml + '\n' +
            '  <sheetData>' + rowsXml + '</sheetData>\n' +
            '  ' + validationsXml + '\n' +
            '</worksheet>';

        return s4tCreateZip([
            { name: '[Content_Types].xml', data: contentTypes },
            { name: '_rels/.rels', data: rels },
            { name: 'xl/workbook.xml', data: wb },
            { name: 'xl/_rels/workbook.xml.rels', data: wbRels },
            { name: 'xl/styles.xml', data: styles },
            { name: 'xl/worksheets/sheet1.xml', data: sheet1 }
        ]);
    }

    var activeOverlay = null;

    // Icons of the header, the preview cards and the Settings screen, drawn in one line style.
    function s4tExportIcon(paths, size) {
        return '<svg viewBox="0 0 24 24" width="' + (size || 16) + '" height="' + (size || 16) + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
    }
    var EXPORT_ICONS = {
        brand: s4tExportIcon('<path d="M21 10V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h6M3 9h18M9 9v12"/><path class="s4t-export-arrow" d="M17.5 13.5V21M14.5 18l3 3 3-3"/>', 20),
        reset: s4tExportIcon('<path d="M4 4v5h5"/><path d="M5 9a8 8 0 1 1-1 5"/>'),
        close: s4tExportIcon('<path d="M6 6l12 12M18 6 6 18"/>', 18),
        sheet: s4tExportIcon('<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 9.500h18M3 14.500h18M9.500 9.500V20"/>', 26),
        changed: s4tExportIcon('<path d="M20 11a8 8 0 0 0-14.300-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14.300 4L20 15M20 20v-5h-5"/>', 26),
        eye: s4tExportIcon('<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12Z"/><circle cx="12" cy="12" r="3"/>', 18),
        gap: s4tExportIcon('<path d="M4 5h16M4 9h16M4 19h16M4 14h.01M8 14h.01M12 14h.01M16 14h.01M20 14h.01"/>')
    };
    var SORT_OPTIONS = [
        ['list', 'Board List Order', s4tExportIcon('<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>')],
        ['dev', 'Developer / Assignee Name', s4tExportIcon('<circle cx="12" cy="8" r="4"/><path d="M5 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1"/>')],
        ['title', 'Card Title (A-Z)', s4tExportIcon('<path d="M3 18 7 6l4 12M4.500 14h5M14 6h7l-7 12h7"/>')],
        ['points_desc', 'Story Points (High to Low)', s4tExportIcon('<path d="M4 6h16M4 12h10M4 18h5"/>')],
        ['points_asc', 'Story Points (Low to High)', s4tExportIcon('<path d="M4 6h5M4 12h10M4 18h16"/>')],
        ['due', 'Due Date', s4tExportIcon('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 11h18"/>')]
    ];
    var LABEL_COLORS = {
        green: '#4bce97',
        yellow: '#f5cd47',
        orange: '#fea362',
        red: '#f87168',
        purple: '#9f8fef',
        blue: '#579dff',
        sky: '#6cc3e0',
        lime: '#94c748',
        pink: '#e774bb',
        black: '#8590a2'
    };
    function labelColor(lb) { return LABEL_COLORS[((lb && lb.color) || '').split('_')[0].toLowerCase()] || '#8590a2'; }
    // The person's Trello photo, or their initials.
    function memberFace(m) {
        var name = m ? (m.fullName || m.username || '') : '';
        var face = $('<span class="s4t-export-att-avatar" aria-hidden="true">').text(m ? (m.initials || name.split(/\s+/).map(function (part) { return part.charAt(0); }).join('').slice(0, 2).toUpperCase()) : '');
        if (!m) return face.html(s4tExportIcon('<circle cx="10" cy="8" r="4"/><path d="M3 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 4 1.5M17 18h5"/>'));
        var photo = typeof s4tSafeAvatarUrl === 'function' ? s4tSafeAvatarUrl(m.avatarUrl ? m.avatarUrl + '/50.png' : m.avatarHash ? 'https://trello-members.s3.amazonaws.com/' + m.id + '/' + m.avatarHash + '/50.png' : '') : '';
        if (photo) $('<img alt="" draggable="false">').attr('src', photo).on('error', function () { $(this).remove(); }).appendTo(face);
        return face;
    }

    function s4tCloseCardExport() {
        if (activeOverlay) {
            activeOverlay.remove();
            activeOverlay = null;
        }
    }

    function s4tOpenCardExport(options) {
        if (typeof document === 'undefined') return;
        if (typeof s4tPreferences !== 'undefined' && !s4tPreferences.enabled('exportCards')) {
            return;
        }
        var opts = options || {};

        if (activeOverlay) {
            activeOverlay.remove();
            activeOverlay = null;
        }
        $('#s4t-modal-overlay, #s4t-cards-overlay, #s4t-eow-overlay, #s4t-sheets-overlay').remove();

        var boardShortLink = opts.boardShortLink || (typeof getBoardShortLink === 'function' ? getBoardShortLink() : '');
        var boardName = opts.boardName || $('.board-name span.text, [data-testid="board-name-display"]').text().trim() || 'Board Cards';

        var storageKey = 's4t_card_export_cfg_v2_' + (boardShortLink || 'default');
        var savedColumns = null;
        var savedInsertSeparator = false;
        var savedColorByGroup = false;
        try {
            var rawSaved = localStorage.getItem(storageKey) || localStorage.getItem('s4t_card_export_cfg_v2_default');
            if (rawSaved) {
                var parsed = JSON.parse(rawSaved);
                if (Array.isArray(parsed) && parsed.length) {
                    savedColumns = parsed;
                } else if (parsed && Array.isArray(parsed.columns)) {
                    savedColumns = parsed.columns;
                    savedInsertSeparator = !!parsed.insertSeparatorRow;
                }
            }
        } catch (_) { }

        var state = {
            currentTab: 'sheet',
            columns: savedColumns || JSON.parse(JSON.stringify(DEFAULT_COLUMNS)),
            insertSeparatorRow: savedInsertSeparator,
            editedCells: {},
            excludedListIds: new Set(),
            excludeNotSure: true,
            excludedMemberIds: new Set(),
            excludedLabelIds: new Set(),
            sortBy: 'list',
            previewVisible: false,
            previewDirty: false,
            boardData: opts.boardData || (typeof cachedBoardData !== 'undefined' ? cachedBoardData : null),
            lookup: null,
            filteredCards: [],
            selectedFormat: 'excel' // 'excel' or 'csv'
        };

        var dotLabels = s4tGetDotLabels(state.boardData);
        var dotLabelsStr = dotLabels.join(', ');

        // All columns ON by default when opening export dialog
        (state.columns || []).forEach(function (c) {
            c.hidden = false;
            // Prevent Status column or custom dropdown from erroneously inheriting/pulling title
            if ((c.id === 'c_status' || (c.header && c.header.trim().toLowerCase() === 'status') || c.cellType === 'custom_select') && (c.source === 'title' || c.source === 'title_raw')) {
                c.source = 'blank';
            }
            // Product Owner dropdown values must only come from dot-terminated labels
            if (c.source === 'product_owner' || (c.header && c.header.trim().toLowerCase() === 'product owner') || c.id === 'c_po_owner') {
                if (c.customOptions && c.customOptions.includes('Product Owner, CS Member, QA, Tech Lead')) {
                    c.customOptions = dotLabelsStr;
                } else if (!c.customOptions) {
                    c.customOptions = dotLabelsStr;
                }
            }
            // CS Owner column starts unfilled just like Product Owner until filled once by user
            if (s4tIsCsOwnerCol(c)) {
                s4tCleanLegacyCsOwner(c);
            }
        });

        var overlay = $('<div id="s4t-export-overlay" class="s4t-modal-backdrop" role="presentation">');
        var dialog = $('<section id="s4t-export-dialog" class="s4t-export-dialog" role="dialog" aria-modal="true" aria-labelledby="s4t-export-title">');
        overlay.append(dialog);
        $('body').append(overlay);
        activeOverlay = overlay;

        function close() {
            if (isGuideActive) {
                toggleGuideMode();
            }
            dialog.find('.s4t-guide-stepper-pill').remove();
            overlay.find('.s4t-guide-stepper-pill').remove();
            $('.s4t-guide-stepper-pill').remove();
            $(document).off('mousemove.s4tPillDrag touchmove.s4tPillDrag mouseup.s4tPillDrag touchend.s4tPillDrag touchcancel.s4tPillDrag');
            stepperPillPos = null;
            if (activeOverlay === overlay) activeOverlay = null;
            overlay.remove();
            $(document).off('keydown.s4tExportClose');
            $(document).off('click.s4tFormatMenuClose');
            if (typeof document !== 'undefined') {
                document.dispatchEvent(new CustomEvent('s4t-dismiss-tooltip'));
            }
        }

        $(document).on('keydown.s4tExportClose', function (e) {
            if (e.key === 'Escape' || e.keyCode === 27) {
                if (isGuideActive) {
                    toggleGuideMode();
                    return;
                }
                close();
            } else if (isGuideActive) {
                if ((e.key === 'ArrowRight' || e.keyCode === 39) && currentGuideStep !== 'all' && currentGuideStep < 3) {
                    currentGuideStep++;
                    renderCloudyTooltips();
                } else if ((e.key === 'ArrowLeft' || e.keyCode === 37) && currentGuideStep !== 'all' && currentGuideStep > 1) {
                    currentGuideStep--;
                    renderCloudyTooltips();
                }
            }
        });

        overlay.on('click', function (e) {
            if (e.target === overlay[0]) {
                if (isGuideActive) {
                    showGuideToast('Not allowed, click on Guide button again to exit guide mode', 'warning');
                    return;
                }
                close();
            }
        });

        dialog.html([
            '<header class="s4t-export-header s4t-modal-header">',
            '  <div class="s4t-export-title-row s4t-modal-title-area">',
            '    <span class="s4t-export-brand" aria-hidden="true">' + EXPORT_ICONS.brand + '</span>',
            '    <div class="s4t-feature-title">',
            '      <h2 id="s4t-export-title" class="s4t-modal-title">Export Board Cards</h2>',
            '    </div>',
            '    <span class="s4t-export-board-tag s4t-board-badge">' + s4tEscapeHtml(boardName) + '</span>',
            '    <span class="s4t-export-match-count s4t-metric-badge" id="s4t-export-count-badge" role="button" tabindex="0" data-tooltip="Double-click to copy matching card count" data-copy-value="0">0 cards matching</span>',
            '  </div>',
            '  <div class="s4t-export-header-actions" role="tablist">',
            '    <button type="button" class="s4t-btn s4t-btn-subtle s4t-sheet-guide-btn" id="s4t-export-guide-btn" aria-pressed="false" aria-label="Interactive Guide Tour"><svg class="s4t-guide-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg><span>Guide</span></button>',
            '    <button type="button" class="s4t-btn s4t-btn-subtle s4t-sheet-reset-btn" id="s4t-header-reset-btn" data-tooltip="Reset to default columns">' + EXPORT_ICONS.reset + '<span>Reset Template</span></button>',
            '    <button type="button" class="s4t-btn s4t-btn-subtle s4t-export-tab s4t-sheet-settings-btn" id="s4t-tab-btn-exclusions" data-tab="exclusions" role="tab" aria-selected="false" data-tooltip="Exclusions &amp; Ordering Settings" aria-label="Exclusions &amp; Ordering Settings"><svg class="s4t-settings-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 3-.5 2-2 1.2-2-.6-2 3.4 1.5 1.4v2.4L2.5 14l2 3.4 2-.6 2 1.2.5 3h6l.5-3 2-1.2 2 .6 2-3.4-1.5-1.2v-2.4L21.5 9l-2-3.4-2 .6-2-1.2-.5-2z"/><circle cx="12" cy="12" r="3"/></svg><span>Settings</span></button>',
            '    <button type="button" class="s4t-export-close-btn s4t-close-btn" aria-label="Close" data-tooltip="Close">' + EXPORT_ICONS.close + '</button>',
            '  </div>',
            '</header>',
            '<div class="s4t-export-body">',
            '  <div class="s4t-export-loading"><div class="s4t-export-spinner"></div> Loading board cards...</div>',
            '</div>'
        ].join(''));

        if (typeof s4tFeatureHelp === 'function') {
            dialog.find('.s4t-feature-title').append(s4tFeatureHelp("Export Cards",
                "Export board cards to Excel, CSV or Google Sheets.",
                "• Dynamic column builder with 14 card fields\n• Drag-and-drop column reordering\n• List, member and label exclusions\n• Custom row sort ordering\n• Line breaks between groups\n• Live 20-card preview\n• Direct Google Sheets clipboard paste",
                "Exports cards matching current exclusions. Formula characters (=, +, -, @) are automatically neutralized.",
                "Customize headers and source fields, set exclusions, preview rows, then copy for Google Sheets or download Excel/CSV."
            ));
        } else if (typeof globalThis !== 'undefined' && typeof globalThis.s4tFeatureHelp === 'function') {
            dialog.find('.s4t-feature-title').append(globalThis.s4tFeatureHelp("Export Cards",
                "Export board cards to Excel, CSV or Google Sheets.",
                "• Dynamic column builder with 14 card fields\n• Drag-and-drop column reordering\n• List, member and label exclusions\n• Custom row sort ordering\n• Line breaks between groups\n• Live 20-card preview\n• Direct Google Sheets clipboard paste",
                "Exports cards matching current exclusions. Formula characters (=, +, -, @) are automatically neutralized.",
                "Customize headers and source fields, set exclusions, preview rows, then copy for Google Sheets or download Excel/CSV."
            ));
        }

        dialog.find('.s4t-export-close-btn').on('click', close);
        if (typeof s4tBindMetricCopy === 'function') {
            s4tBindMetricCopy(dialog);
        } else if (typeof globalThis !== 'undefined' && typeof globalThis.s4tBindMetricCopy === 'function') {
            globalThis.s4tBindMetricCopy(dialog);
        }

        var isGuideActive = false;
        var currentGuideStep = 1;
        var stepperPillPos = null;
        var guideToastTimer = null;

        function showGuideToast(msg, type) {
            if (guideToastTimer) {
                clearTimeout(guideToastTimer);
                guideToastTimer = null;
            }
            dialog.find('.s4t-guide-toast').remove();

            var icon = (type === 'warning') ? '⚠️' : '🧭';
            var $toast = $('<div class="s4t-guide-toast' + (type === 'warning' ? ' s4t-toast-warning' : '') + '">')
                .html('<span>' + icon + '</span><span>' + s4tEscapeHtml(msg) + '</span>');

            dialog.append($toast);

            guideToastTimer = setTimeout(function () {
                $toast.addClass('s4t-toast-fade-out');
                setTimeout(function () {
                    $toast.remove();
                }, 240);
            }, 2600);
        }

        function spawnGuideBubble(x, y) {
            var $bubble = $('<div class="s4t-guide-click-bubble"></div>');
            $bubble.css({
                left: Math.round(x) + 'px',
                top: Math.round(y) + 'px'
            });
            dialog.append($bubble);
            setTimeout(function () {
                $bubble.remove();
            }, 750);
        }

        dialog.find('#s4t-export-guide-btn').on('click', function (e) {
            e.stopPropagation();
            toggleGuideMode();
        });

        function toggleGuideMode() {
            isGuideActive = !isGuideActive;
            var guideBtn = dialog.find('#s4t-export-guide-btn');

            if (!isGuideActive) {
                dialog.removeClass('s4t-guide-active-mode');
                guideBtn.removeClass('s4t-guide-active').attr('aria-pressed', 'false');
                dialog.find('#s4t-guide-freeze-overlay').remove();
                dialog.find('.s4t-cloud-tooltip').remove();
                dialog.find('.s4t-guide-stepper-pill').remove();
                overlay.find('.s4t-guide-stepper-pill').remove();
                $('.s4t-guide-stepper-pill').remove();
                dialog.find('.s4t-guide-spotlight-active').removeClass('s4t-guide-spotlight-active');
                $(window).off('resize.s4tGuide');
                dialog.off('wheel.s4tGuideFreeze touchmove.s4tGuideFreeze scroll.s4tGuideFreeze');
                dialog.find('.s4t-sheet-grid-wrapper').off('scroll.s4tGuide scroll.s4tGuideFreeze');
                $(document).off('mousemove.s4tPillDrag touchmove.s4tPillDrag mouseup.s4tPillDrag touchend.s4tPillDrag touchcancel.s4tPillDrag');
                stepperPillPos = null;
                showGuideToast('Exited Guide Mode');
                return;
            }

            // By default, always keep guide tour in step view (step 1), especially if screen resolution is high / zoomed
            if (s4tIsHighZoomOrResolution(null, dialog) || currentGuideStep === 'all') {
                currentGuideStep = 1;
            }

            showGuideToast('Entered Guide Mode');

            if (state.currentTab !== 'sheet') {
                var sw = dialog.data('switchView');
                if (typeof sw === 'function') {
                    sw('sheet');
                } else {
                    dialog.find('#s4t-tab-btn-exclusions').trigger('click');
                }
            }

            // Preview area must scroll to the leftmost (scrollLeft = 0) and top (scrollTop = 0) before showing tooltips
            var gridWrapper = dialog.find('.s4t-sheet-grid-wrapper');
            if (gridWrapper.length && gridWrapper[0]) {
                gridWrapper[0].scrollLeft = 0;
                gridWrapper[0].scrollTop = 0;
            }

            // Prevent any wheel, touchmove, or scroll gestures so rows cannot move during guide mode
            dialog.off('wheel.s4tGuideFreeze touchmove.s4tGuideFreeze scroll.s4tGuideFreeze');
            dialog.on('wheel.s4tGuideFreeze touchmove.s4tGuideFreeze scroll.s4tGuideFreeze', function (e) {
                if ($(e.target).closest('.s4t-guide-stepper-pill').length) {
                    return;
                }
                e.preventDefault();
                e.stopPropagation();
                return false;
            });

            dialog.addClass('s4t-guide-active-mode');
            guideBtn.addClass('s4t-guide-active').attr('aria-pressed', 'true');

            renderCloudyTooltips();

            $(window).off('resize.s4tGuide').on('resize.s4tGuide', function () {
                if (isGuideActive) {
                    renderCloudyTooltips();
                }
            });

            if (gridWrapper.length) {
                gridWrapper.off('scroll.s4tGuideFreeze').on('scroll.s4tGuideFreeze', function () {
                    if (isGuideActive) {
                        if (this.scrollLeft !== 0) this.scrollLeft = 0;
                        if (this.scrollTop !== 0) this.scrollTop = 0;
                    }
                });
            }
        }

        function renderCloudyTooltips(step) {
            if (!isGuideActive) {
                dialog.find('#s4t-guide-freeze-overlay').remove();
                dialog.find('.s4t-cloud-tooltip').remove();
                dialog.find('.s4t-guide-stepper-pill').remove();
                overlay.find('.s4t-guide-stepper-pill').remove();
                $('.s4t-guide-stepper-pill').remove();
                dialog.find('.s4t-guide-spotlight-active').removeClass('s4t-guide-spotlight-active');
                return;
            }
            if (typeof step !== 'undefined') {
                currentGuideStep = step;
            }
            var isHighZoom = s4tIsHighZoomOrResolution(null, dialog);
            if (isHighZoom && currentGuideStep === 'all') {
                currentGuideStep = 1;
            }
            dialog.find('#s4t-guide-freeze-overlay').remove();
            dialog.find('.s4t-cloud-tooltip').remove();
            dialog.find('.s4t-guide-stepper-pill').remove();
            overlay.find('.s4t-guide-stepper-pill').remove();
            $('.s4t-guide-stepper-pill').remove();
            dialog.find('.s4t-guide-spotlight-active').removeClass('s4t-guide-spotlight-active');

            var dRect = dialog[0].getBoundingClientRect();
            var originX = dRect.left + (dialog[0].clientLeft || 0);
            var originY = dRect.top + (dialog[0].clientTop || 0);
            var dialogWidth = dialog[0].clientWidth || dialog.outerWidth();
            var dialogHeight = dialog[0].clientHeight || dialog.outerHeight();

            var isDirtyBanner = dialog.find('.s4t-dirty-dark-card').length > 0;
            var isPreviewGenerated = !isDirtyBanner && state.previewVisible && dialog.find('#s4t-sheet-table tbody tr.s4t-sheet-row').length > 0;

            var previewTarget = '.s4t-sheet-preview-cta-card';
            var previewFallback = '.s4t-btn-generate-preview';
            var previewSecond = null;
            var previewTitle = 'Live 20-Card Preview';
            var previewDesc = 'Preview formatted rows with your rules before exporting.';

            if (isDirtyBanner) {
                previewTarget = '.s4t-dirty-dark-card';
                previewFallback = '.s4t-dirty-refresh-btn';
                previewTitle = 'Refresh Preview';
                previewDesc = 'Click to regenerate the 20-card preview with your updated columns.';
            } else if (isPreviewGenerated) {
                previewTarget = (currentGuideStep === 'all' && dialog.find('#s4t-sheet-table tbody tr.s4t-sheet-row').length > 2)
                    ? '#s4t-sheet-table tbody tr.s4t-sheet-row:eq(2) td.s4t-sheet-cell:eq(2)'
                    : '#s4t-sheet-table tbody tr.s4t-sheet-row:first td.s4t-sheet-cell:eq(3)';
                previewFallback = '#s4t-sheet-table tbody tr.s4t-sheet-row:first td.s4t-sheet-cell:eq(1)';
                previewSecond = '#s4t-sheet-table tbody tr:first td:first';
                previewTitle = 'Live 20-Card Preview';
                previewDesc = 'Preview formatted rows with your rules before exporting.';
            }

            // Dynamically detect visible columns within dialog horizontal bounds
            var visibleThIndices = [];
            var thElements = dialog.find('.s4t-sheet-th');
            thElements.each(function (idx) {
                if (this.getBoundingClientRect) {
                    var r = this.getBoundingClientRect();
                    if (r.left >= originX - 5 && r.right <= originX + dialogWidth + 5) {
                        visibleThIndices.push(idx);
                    }
                }
            });
            if (!visibleThIndices.length) {
                visibleThIndices = [0, 1, 2, 3, 4, 5];
            }

            // Find a visible column that has custom options input
            var visibleCustomCol = -1;
            for (var vi = visibleThIndices.length - 1; vi >= 0; vi--) {
                var cIdx = visibleThIndices[vi];
                if (dialog.find('.s4t-sheet-th:eq(' + cIdx + ') .s4t-sheet-custom-options-input:visible').length) {
                    visibleCustomCol = cIdx;
                    break;
                }
            }
            if (visibleCustomCol === -1) {
                visibleCustomCol = visibleThIndices.indexOf(5) !== -1 ? 5 : (visibleThIndices.indexOf(3) !== -1 ? 3 : visibleThIndices[visibleThIndices.length - 1]);
            }

            // Guide items covering each distinct feature across the modal organized into 3 tour steps
            var guideItems = [
                {
                    id: 'match-count',
                    target: '#s4t-export-count-badge',
                    fallbackTarget: '.s4t-export-match-count',
                    title: 'Matching Cards Count',
                    desc: 'Total cards matching active filters. Double-click to copy.',
                    placement: 'bottom',
                    step: 1
                },
                {
                    id: 'exclusions',
                    target: '#s4t-tab-btn-exclusions',
                    fallbackTarget: '.s4t-sheet-settings-btn',
                    title: 'Exclusions & Sorting',
                    desc: 'Exclude specific lists, members, or labels, and set custom row sort order.',
                    placement: 'bottom',
                    step: 1
                },
                {
                    id: 'col-number',
                    target: '.s4t-sheet-th:eq(0) .s4t-sheet-col-badge',
                    fallbackTarget: '.s4t-sheet-col-badge:first',
                    title: 'Column Number',
                    desc: 'Left-to-right column position in your exported sheet.',
                    colIdx: 0,
                    tier: 1,
                    step: 2
                },
                {
                    id: 'col-hide',
                    target: '.s4t-sheet-th:eq(1) .s4t-sheet-col-hide',
                    fallbackTarget: '.s4t-sheet-col-hide:first',
                    title: 'Hide / Show Column',
                    desc: 'Toggle column visibility in export without losing its setup.',
                    colIdx: 1,
                    tier: 2,
                    step: 2
                },
                {
                    id: 'col-drag',
                    target: '.s4t-sheet-th:eq(2) .s4t-sheet-drag-handle',
                    fallbackTarget: '.s4t-sheet-drag-handle:first',
                    secondFallback: '.s4t-sheet-th:eq(2)',
                    title: 'Reorder Columns',
                    desc: 'Drag the 6-dot handle to change column order.',
                    colIdx: 2,
                    tier: 1,
                    step: 2
                },
                {
                    id: 'col-rename',
                    target: '.s4t-sheet-th:eq(3) .s4t-sheet-header-input',
                    fallbackTarget: '.s4t-sheet-header-input:first',
                    secondFallback: '.s4t-sheet-th:eq(3)',
                    title: 'Column Title',
                    desc: 'Edit the header name exported to your spreadsheet.',
                    colIdx: 3,
                    tier: 2,
                    step: 2,
                    gutterRoute: true
                },
                {
                    id: 'col-mapping',
                    target: '.s4t-sheet-th:eq(4) .s4t-sheet-source-row',
                    fallbackTarget: '.s4t-sheet-source-row:first',
                    secondFallback: '.s4t-sheet-source-select:first',
                    title: 'Trello Field Mapping',
                    desc: 'Map to 14 Trello fields. Hover ℹ️ to view field details.',
                    colIdx: 4,
                    tier: 1,
                    step: 2
                },
                {
                    id: 'col-dtype',
                    target: '.s4t-sheet-th:eq(5) .s4t-sheet-type-row',
                    fallbackTarget: '.s4t-sheet-type-select:first',
                    secondFallback: '.s4t-sheet-type-row:first',
                    title: 'Data Type Format',
                    desc: 'Format cells as String text, Dev member select, or Custom dropdown.',
                    colIdx: 5,
                    tier: 2,
                    step: 2
                },
                {
                    id: 'col-custom',
                    target: '.s4t-sheet-th:eq(6) .s4t-sheet-custom-options-input',
                    fallbackTarget: '.s4t-sheet-th:eq(' + visibleCustomCol + ') .s4t-sheet-custom-options-input',
                    secondFallback: '.s4t-sheet-custom-options-input:visible:first',
                    title: 'Custom Dropdown Options',
                    desc: 'Enter comma-separated options to create cell dropdowns.',
                    colIdx: 6,
                    tier: 3,
                    step: 2
                },
                {
                    id: 'preview-card',
                    target: previewTarget,
                    fallbackTarget: previewFallback,
                    secondFallback: previewSecond,
                    title: previewTitle,
                    desc: previewDesc,
                    placement: 'bottom',
                    step: 3
                },
                {
                    id: 'col-count',
                    target: '#s4t-sheet-col-count',
                    fallbackTarget: '.s4t-export-footer-left',
                    title: 'Active Column Count',
                    desc: 'Total visible columns included in the export.',
                    placement: 'top',
                    step: 1
                },
                {
                    id: 'download-file',
                    target: '.s4t-split-download-group',
                    fallbackTarget: '#s4t-btn-main-download',
                    title: 'Download Spreadsheet',
                    desc: 'Export as Excel (.xlsx), or click ▼ for .xls and CSV formats.',
                    placement: 'top',
                    step: 1
                }
            ];

            var activeItems = (currentGuideStep === 'all')
                ? guideItems
                : guideItems.filter(function (it) { return it.step === currentGuideStep; });

            var maskCutouts = [];
            var spotlightRings = [];
            var svgStemLines = [];
            var validElements = [];

            // Find physical bottom of column card headers to ensure NO tooltips ever cover column cards
            var maxCardBottom = 185;
            if (thElements.length) {
                thElements.each(function () {
                    if (this.getBoundingClientRect) {
                        var b = this.getBoundingClientRect().bottom - originY;
                        if (b > maxCardBottom) maxCardBottom = b;
                    }
                });
            }

            activeItems.forEach(function (item) {
                var $el = dialog.find(item.target);
                var isOffScreen = false;
                if ($el.length && $el[0].getBoundingClientRect) {
                    var er = $el[0].getBoundingClientRect();
                    if (er.right > dRect.right - 10 || er.left < dRect.left) {
                        isOffScreen = true;
                    }
                }
                if ((!$el.length || !$el.is(':visible') || isOffScreen) && item.fallbackTarget) {
                    var $fb = dialog.find(item.fallbackTarget);
                    if ($fb.length && $fb.is(':visible')) {
                        $el = $fb;
                        isOffScreen = false;
                    }
                }
                if ((!$el.length || !$el.is(':visible') || isOffScreen) && item.secondFallback) {
                    var $sf = dialog.find(item.secondFallback);
                    if ($sf.length && $sf.is(':visible')) {
                        $el = $sf;
                    }
                }
                if (!$el.length || !$el.is(':visible')) return;

                $el.addClass('s4t-guide-spotlight-active');

                var elRect = $el[0].getBoundingClientRect();
                var targetLeft = elRect.left - originX;
                var targetTop = elRect.top - originY;
                var elW = elRect.width;
                var elH = elRect.height;

                // If element was redirected to a fallback column (e.g. at 150% zoom), update colIdx
                var parentTh = $el.closest('.s4t-sheet-th');
                var actualColIdx = parentTh.length ? parentTh.index() : item.colIdx;

                // Precision bounding cutout with 4px padding hugging target
                var pad = 4;
                var minW = (item.id === 'col-hide' || item.id === 'col-drag') ? 26 : Math.round(elW + (pad * 2));
                var minH = (item.id === 'col-hide' || item.id === 'col-drag') ? 26 : Math.round(elH + (pad * 2));
                var w = Math.max(minW, Math.round(elW + (pad * 2)));
                var h = Math.max(minH, Math.round(elH + (pad * 2)));
                var x = Math.round(targetLeft + (elW / 2) - (w / 2));
                var y = Math.round(targetTop + (elH / 2) - (h / 2));
                var rx = 6;

                maskCutouts.push('<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + rx + '" ry="' + rx + '" fill="#000000" />');
                spotlightRings.push('<rect class="s4t-spotlight-ring" x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + rx + '" ry="' + rx + '" fill="none" stroke="#10b981" stroke-width="2" />');

                validElements.push({
                    item: item,
                    $el: $el,
                    actualColIdx: actualColIdx,
                    targetLeft: targetLeft,
                    targetTop: targetTop,
                    elW: elW,
                    elH: elH,
                    ringX: x,
                    ringY: y,
                    ringW: w,
                    ringH: h
                });
            });

            var placedTooltips = [];

            validElements.forEach(function (v) {
                var item = v.item;
                var $tooltip = $('<div class="s4t-cloud-tooltip">');
                $tooltip.html([
                    '<div class="s4t-cloud-arrow"></div>',
                    '<div class="s4t-cloud-header">',
                    '  <strong class="s4t-cloud-title">' + s4tEscapeHtml(item.title) + '</strong>',
                    '</div>',
                    '<div class="s4t-cloud-desc">' + s4tEscapeHtml(item.desc) + '</div>'
                ].join(''));

                dialog.append($tooltip);

                var tipW = $tooltip.outerWidth() || 205;
                var tipH = $tooltip.outerHeight() || 76;

                var targetCenterX = v.targetLeft + (v.elW / 2);
                var targetTopY = v.targetTop;
                var targetBottomY = targetTopY + v.elH;

                var top, left;
                var arrowClass = 'arrow-top';
                var hasSvgStem = true;

                if (item.id === 'match-count') {
                    // Position cleanly below the matching count badge with an upward pointing arrow
                    left = Math.max(14, Math.round(v.targetLeft));
                    top = Math.round(targetBottomY + 12);
                    arrowClass = 'arrow-top';
                    // With every callout shown, fit it between the highlighted column controls instead of covering them.
                    if (currentGuideStep === 'all') {
                        var freeLeft = left, freeRight = left + tipW;
                        validElements.forEach(function (o) {
                            if (o === v || o.ringY > top + tipH || o.ringY + o.ringH < top) return;
                            if (o.ringX + o.ringW <= targetCenterX) freeLeft = Math.max(freeLeft, o.ringX + o.ringW + 6);
                            else if (o.ringX > targetCenterX) freeRight = Math.min(freeRight, o.ringX - 14);
                        });
                        if (freeRight - freeLeft >= 145 && freeRight - freeLeft < tipW) {
                            $tooltip[0].style.setProperty('min-width', '0', 'important');
                            tipW = freeRight - freeLeft;
                            left = freeLeft;
                            tipH = $tooltip.css('width', tipW + 'px').outerHeight() || tipH;
                        }
                    }
                } else if (item.id === 'exclusions') {
                    // Position directly centered below the Settings button with an SVG stem arrow
                    left = Math.round(targetCenterX - (tipW / 2));
                    left = Math.min(dialogWidth - tipW - 14, Math.max(14, left));
                    top = Math.round(targetBottomY + 16);
                    arrowClass = 'arrow-top';
                } else if (item.tier === 1) {
                    // Tier 1 column features (Cols 0, 2, 4): positioned just below column cards with glowing SVG stem
                    var colTh1 = dialog.find('.s4t-sheet-th:eq(' + v.actualColIdx + ')');
                    var cCenterX1 = colTh1.length ? (colTh1[0].getBoundingClientRect().left - originX + (colTh1[0].getBoundingClientRect().width / 2)) : targetCenterX;
                    left = Math.round(cCenterX1 - (tipW / 2));
                    top = Math.round(maxCardBottom + 16);
                    arrowClass = 'arrow-top';
                } else if (item.tier === 2) {
                    // Tier 2 column features (Cols 1, 3, 5): positioned in middle row with extended SVG stems
                    var colTh2 = dialog.find('.s4t-sheet-th:eq(' + v.actualColIdx + ')');
                    var cCenterX2 = colTh2.length ? (colTh2[0].getBoundingClientRect().left - originX + (colTh2[0].getBoundingClientRect().width / 2)) : targetCenterX;
                    left = Math.round(cCenterX2 - (tipW / 2));
                    top = Math.round(maxCardBottom + 115);
                    arrowClass = 'arrow-top';
                } else if (item.tier === 3) {
                    // Tier 3 column features (Custom options): positioned in third row below Dtype
                    var colTh3 = dialog.find('.s4t-sheet-th:eq(' + v.actualColIdx + ')');
                    var cCenterX3 = colTh3.length ? (colTh3[0].getBoundingClientRect().left - originX + (colTh3[0].getBoundingClientRect().width / 2)) : targetCenterX;
                    left = Math.round(cCenterX3 - (tipW / 2));
                    top = Math.round(maxCardBottom + 215);
                    arrowClass = 'arrow-top';
                } else if (item.id === 'preview-card') {
                    left = Math.round(targetCenterX - (tipW / 2));
                    // In 'all' mode, ensure preview tooltip is placed below Tier 2 column tooltips
                    var minPreviewTop = (currentGuideStep === 'all') ? (maxCardBottom + 195) : (targetBottomY + 14);
                    top = Math.max(minPreviewTop, Math.round(targetBottomY + 14));
                    arrowClass = 'arrow-top';
                } else if (item.id === 'col-count') {
                    left = 14;
                    top = Math.round(targetTopY - tipH - 18);
                    arrowClass = 'arrow-bottom';
                } else if (item.id === 'download-file') {
                    left = dialogWidth - tipW - 14;
                    top = Math.round(targetTopY - tipH - 12);
                    arrowClass = 'arrow-bottom';
                } else {
                    left = Math.round(targetCenterX - (tipW / 2));
                    top = Math.round(targetBottomY + 14);
                    arrowClass = 'arrow-top';
                }

                var padMargin = 14;
                left = Math.max(padMargin, Math.min(left, dialogWidth - tipW - padMargin));
                top = Math.max(padMargin, Math.min(top, dialogHeight - tipH - padMargin));

                placedTooltips.push({
                    $tooltip: $tooltip,
                    item: item,
                    vElem: v,
                    targetCenterX: targetCenterX,
                    arrowClass: arrowClass,
                    hasSvgStem: hasSvgStem,
                    left: left,
                    top: top,
                    width: tipW,
                    height: tipH
                });
            });

            // Automated AABB Collision Avoidance and Resolution:
            // Ensures zero overlaps between any tooltips, and between tooltips and the top Stepper Pill
            var minGapX = 14;
            var minGapY = 14;

            // 1. Resolve collisions with the top Stepper Pill (which sits at top: 8px)
            var pillLeft = Math.round((dialogWidth - (isHighZoom ? 240 : 320)) / 2);
            var pillRight = pillLeft + (isHighZoom ? 240 : 320);
            var pillBottom = 48;
            if (stepperPillPos && typeof stepperPillPos.left === 'number' && typeof stepperPillPos.top === 'number') {
                pillLeft = stepperPillPos.left;
                pillRight = pillLeft + (isHighZoom ? 240 : 320);
                pillBottom = stepperPillPos.top + 40;
            }

            placedTooltips.forEach(function (t) {
                if (t.left < pillRight + minGapX && t.left + t.width + minGapX > pillLeft &&
                    t.top < pillBottom + minGapY && t.top + t.height + minGapY > 8) {
                    t.top = Math.round(pillBottom + minGapY);
                }
            });

            // 2. Resolve pairwise tooltip collisions
            for (var pass = 0; pass < 8; pass++) {
                var hadCollision = false;
                for (var i = 0; i < placedTooltips.length; i++) {
                    for (var j = i + 1; j < placedTooltips.length; j++) {
                        var t1 = placedTooltips[i];
                        var t2 = placedTooltips[j];

                        var overlapX = (t1.left < t2.left + t2.width + minGapX) && (t1.left + t1.width + minGapX > t2.left);
                        var overlapY = (t1.top < t2.top + t2.height + minGapY) && (t1.top + t1.height + minGapY > t2.top);

                        if (overlapX && overlapY) {
                            hadCollision = true;
                            if (t2.top >= t1.top) {
                                t2.top = t1.top + t1.height + minGapY;
                            } else {
                                t1.top = t2.top + t2.height + minGapY;
                            }

                            var maxAllowedTop = dialogHeight - t2.height - 18;
                            if (t2.top > maxAllowedTop) {
                                t2.top = maxAllowedTop;
                                if (t1.left + t1.width + t2.width + minGapX <= dialogWidth - 14) {
                                    t2.left = t1.left + t1.width + minGapX;
                                } else if (t1.left - t2.width - minGapX >= 14) {
                                    t2.left = t1.left - t2.width - minGapX;
                                }
                            }

                            t2.left = Math.max(14, Math.min(t2.left, dialogWidth - t2.width - 14));
                            t2.top = Math.max(14, Math.min(t2.top, dialogHeight - t2.height - 14));
                        }
                    }
                }
                if (!hadCollision) break;
            }

            // Generate clean SVG stems connecting each target element to its finalized non-overlapping tooltip position
            placedTooltips.forEach(function (t) {
                var v = t.vElem;
                var item = t.item;
                if (!t.hasSvgStem || !v) return;

                var stemX = Math.round(t.targetCenterX);
                stemX = Math.max(14, Math.min(dialogWidth - 14, stemX));
                var left = t.left;
                var top = t.top;
                var tipW = t.width;
                var tipH = t.height;

                if (t.arrowClass === 'arrow-bottom') {
                    var stemY1 = Math.round(top + tipH + 2);
                    var stemY2 = Math.round(v.ringY - 2);
                    var lineStartX = Math.max(left + 16, Math.min(stemX, left + tipW - 16));
                    if (stemY2 <= stemY1) stemY2 = stemY1 + 10;
                    svgStemLines.push(
                        '<line class="s4t-guide-stem-line" x1="' + lineStartX + '" y1="' + stemY1 + '" x2="' + stemX + '" y2="' + stemY2 + '" stroke="#10b981" stroke-width="2" stroke-linecap="round" />' +
                        '<polygon class="s4t-guide-stem-arrow" points="' + (stemX - 5) + ',' + (stemY2 - 6) + ' ' + (stemX + 5) + ',' + (stemY2 - 6) + ' ' + stemX + ',' + stemY2 + '" fill="#10b981" />'
                    );
                } else if (item.gutterRoute) {
                    var colTh = dialog.find('.s4t-sheet-th:eq(' + item.colIdx + ')');
                    var colLeft = colTh.length ? (colTh[0].getBoundingClientRect().left - originX) : v.ringX;
                    var gutterX = Math.round(Math.min(v.ringX - 8, colLeft - 4));
                    gutterX = Math.max(14, Math.min(dialogWidth - 14, gutterX));
                    var targetCenterY = Math.round(v.targetTop + (v.elH / 2));
                    var lineStartX = Math.max(left + 16, Math.min(gutterX, left + tipW - 16));
                    var stemY2 = Math.round(top - 2);
                    var targetArrowX = Math.max(14, Math.min(dialogWidth - 14, Math.round(v.ringX - 2)));

                    svgStemLines.push(
                        '<path class="s4t-guide-stem-line" d="M ' + lineStartX + ' ' + stemY2 + ' L ' + gutterX + ' ' + stemY2 + ' L ' + gutterX + ' ' + targetCenterY + ' L ' + targetArrowX + ' ' + targetCenterY + '" fill="none" stroke="#10b981" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />' +
                        '<polygon class="s4t-guide-stem-arrow" points="' + targetArrowX + ',' + targetCenterY + ' ' + (targetArrowX - 6) + ',' + (targetCenterY - 5) + ' ' + (targetArrowX - 6) + ',' + (targetCenterY + 5) + '" fill="#10b981" />'
                    );
                } else if (t.arrowClass === 'arrow-left') {
                    var targetRightX = Math.max(14, Math.min(dialogWidth - 14, Math.round(v.ringX + v.ringW + 2)));
                    var targetCenterY = Math.round(v.targetTop + (v.elH / 2));
                    var lineEndX = Math.round(left - 2);
                    if (lineEndX <= targetRightX) lineEndX = targetRightX + 10;
                    svgStemLines.push(
                        '<line class="s4t-guide-stem-line" x1="' + lineEndX + '" y1="' + targetCenterY + '" x2="' + targetRightX + '" y2="' + targetCenterY + '" stroke="#10b981" stroke-width="2" stroke-linecap="round" />' +
                        '<polygon class="s4t-guide-stem-arrow" points="' + targetRightX + ',' + targetCenterY + ' ' + (targetRightX + 6) + ',' + (targetCenterY - 5) + ' ' + (targetRightX + 6) + ',' + (targetCenterY + 5) + '" fill="#10b981" />'
                    );
                } else {
                    var stemY1 = Math.round(v.ringY + v.ringH + 2);
                    var stemY2 = Math.round(top - 2);
                    var lineEndX = Math.max(left + 16, Math.min(stemX, left + tipW - 16));
                    if (stemY2 <= stemY1) stemY2 = stemY1 + 10;
                    svgStemLines.push(
                        '<line class="s4t-guide-stem-line" x1="' + stemX + '" y1="' + stemY1 + '" x2="' + lineEndX + '" y2="' + stemY2 + '" stroke="#10b981" stroke-width="2" stroke-linecap="round" />' +
                        '<polygon class="s4t-guide-stem-arrow" points="' + (stemX - 5) + ',' + (stemY1 + 6) + ' ' + (stemX + 5) + ',' + (stemY1 + 6) + ' ' + stemX + ',' + stemY1 + '" fill="#10b981" />'
                    );
                }
            });

            // Build SVG freeze overlay including mask cutouts, spotlight rings, and glowing stem lines
            var isDark = $('html').attr('data-color-mode') === 'dark' || $('body').hasClass('dark-theme') || $('body').hasClass('theme-dark') || $('html').attr('data-theme') === 'dark';
            var scrimColor = isDark ? 'rgba(3, 7, 18, 0.65)' : 'rgba(9, 30, 66, 0.45)';

            var svgHtml = [
                '<svg id="s4t-guide-freeze-overlay" class="s4t-guide-freeze-overlay" width="' + dialogWidth + '" height="' + dialogHeight + '" viewBox="0 0 ' + dialogWidth + ' ' + dialogHeight + '" xmlns="http://www.w3.org/2000/svg">',
                '  <defs>',
                '    <mask id="s4t-guide-cutout-mask">',
                '      <rect x="0" y="0" width="100%" height="100%" fill="#ffffff" />',
                '      ' + maskCutouts.join(''),
                '    </mask>',
                '  </defs>',
                '  <rect x="0" y="0" width="100%" height="100%" fill="' + scrimColor + '" mask="url(#s4t-guide-cutout-mask)" />',
                '  <rect class="s4t-guide-click-catcher" x="0" y="0" width="100%" height="100%" fill="transparent" pointer-events="all" />',
                '  ' + spotlightRings.join(''),
                '  ' + svgStemLines.join(''),
                '</svg>'
            ].join('');

            var $freezeOverlay = $(svgHtml);
            $freezeOverlay.on('click', function (e) {
                e.preventDefault();
                e.stopPropagation();
                var dRect = (dialog.length && dialog[0].getBoundingClientRect) ? dialog[0].getBoundingClientRect() : { left: 0, top: 0, width: dialogWidth, height: dialogHeight };
                var originX = dRect.left + ((dialog.length && dialog[0].clientLeft) || 0);
                var originY = dRect.top + ((dialog.length && dialog[0].clientTop) || 0);
                var clickX = (typeof e.clientX === 'number' && e.clientX > 0) ? (e.clientX - originX) : (dialogWidth / 2);
                var clickY = (typeof e.clientY === 'number' && e.clientY > 0) ? (e.clientY - originY) : (dialogHeight / 2);
                spawnGuideBubble(clickX, clickY);
                showGuideToast('Not allowed, click on Guide button again to exit guide mode', 'warning');
            });
            dialog.append($freezeOverlay);

            // Top floating 3-step navigation stepper pill bar
            var stepTitles = {
                1: 'Step 1 of 3: Top Controls & Export',
                2: 'Step 2 of 3: Column Configuration',
                3: 'Step 3 of 3: Live Preview',
                'all': 'All Features (12 Tooltips)'
            };
            var currentTitle = stepTitles[currentGuideStep] || stepTitles[1];
            var isAll = (currentGuideStep === 'all');

            var $stepperPill = $('<div class="s4t-guide-stepper-pill" role="navigation" aria-label="Interactive Guide Tour">');
            var $dragGrip = $('<span class="s4t-guide-pill-grip" aria-hidden="true" title="Drag to reposition">')
                .html('<svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor">' +
                      '<circle cx="2.5" cy="2.5" r="1.5"/>' +
                      '<circle cx="7.5" cy="2.5" r="1.5"/>' +
                      '<circle cx="2.5" cy="7" r="1.5"/>' +
                      '<circle cx="7.5" cy="7" r="1.5"/>' +
                      '<circle cx="2.5" cy="11.5" r="1.5"/>' +
                      '<circle cx="7.5" cy="11.5" r="1.5"/>' +
                      '</svg>');
            var $stepTitle = $('<span class="s4t-guide-step-title">').text(currentTitle);
            var $actions = $('<div class="s4t-guide-stepper-actions">');

            var $backBtn = $('<button type="button" class="s4t-guide-pill-btn s4t-guide-pill-back" aria-label="Previous step">◀ Back</button>')
                .prop('disabled', isAll || currentGuideStep <= 1)
                .on('click', function (e) {
                    e.stopPropagation();
                    if (!isAll && currentGuideStep > 1) {
                        currentGuideStep--;
                        renderCloudyTooltips();
                    }
                });

            var $nextBtn = $('<button type="button" class="s4t-guide-pill-btn s4t-guide-pill-next" aria-label="Next step">Next ▶</button>')
                .prop('disabled', isAll || currentGuideStep >= 3)
                .on('click', function (e) {
                    e.stopPropagation();
                    if (!isAll && currentGuideStep < 3) {
                        currentGuideStep++;
                        renderCloudyTooltips();
                    }
                });

            var $toggleAllBtn = $('<button type="button" class="s4t-guide-pill-btn s4t-guide-pill-toggle-all">')
                .text(isAll ? 'Step View' : 'Show All')
                .attr('aria-label', isAll ? 'Switch to Step View' : 'Show all tooltips at once')
                .on('click', function (e) {
                    e.stopPropagation();
                    if (s4tIsHighZoomOrResolution(null, dialog)) {
                        currentGuideStep = 1;
                        showGuideToast('Screen resolution is zoomed — keeping Step View for clear display', 'info');
                        renderCloudyTooltips();
                        return;
                    }
                    currentGuideStep = isAll ? 1 : 'all';
                    renderCloudyTooltips();
                });

            var $closeBtn = $('<button type="button" class="s4t-guide-pill-btn s4t-guide-pill-close" aria-label="Exit Guide Mode" title="Exit Guide Mode">✕</button>')
                .on('click', function (e) {
                    e.stopPropagation();
                    toggleGuideMode();
                });

            $actions.append($backBtn, $nextBtn, $toggleAllBtn, $closeBtn);
            if (isHighZoom) {
                $stepperPill.addClass('s4t-guide-step-only');
                $toggleAllBtn.hide();
            }
            $stepperPill.append($dragGrip, $stepTitle, $actions);

            // Re-apply preserved user-dragged coordinates if user repositioned the pill
            function applyPillPosition(left, top) {
                if (typeof left !== 'number' || typeof top !== 'number') return;
                var pEl = $stepperPill[0];
                if (!pEl) return;
                pEl.style.setProperty('top', Math.round(top) + 'px', 'important');
                pEl.style.setProperty('left', Math.round(left) + 'px', 'important');
                pEl.style.setProperty('transform', 'none', 'important');
                $stepperPill.addClass('s4t-pill-repositioned');
            }

            // Re-apply preserved user-dragged coordinates if user repositioned the pill
            if (stepperPillPos && typeof stepperPillPos.top === 'number' && typeof stepperPillPos.left === 'number') {
                var estW = isHighZoom ? 240 : 320;
                var estH = 40;
                var maxClampedL = Math.max(8, dialogWidth - estW - 8);
                var maxClampedT = Math.max(8, dialogHeight - estH - 8);
                var appliedLeft = Math.max(8, Math.min(stepperPillPos.left, maxClampedL));
                var appliedTop = Math.max(8, Math.min(stepperPillPos.top, maxClampedT));
                applyPillPosition(appliedLeft, appliedTop);
            }

            // Draggable repositioning handler so user can move pill away from any overlapping content
            $stepperPill.on('mousedown.s4tPillDrag touchstart.s4tPillDrag', function (e) {
                if ($(e.target).closest('.s4t-guide-stepper-actions, button, a').length) {
                    return;
                }
                if (e.type === 'mousedown' && e.button !== 0) {
                    return;
                }
                e.preventDefault();
                e.stopPropagation();

                var dElem = dialog[0];
                var pElem = $stepperPill[0];
                if (!dElem || !pElem) return;

                var dBox = dElem.getBoundingClientRect();
                var pBox = pElem.getBoundingClientRect();
                var curLeft = pBox.left - dBox.left;
                var curTop = pBox.top - dBox.top;

                applyPillPosition(curLeft, curTop);
                stepperPillPos = { top: curTop, left: curLeft };

                var orig = e.originalEvent || e;
                var startPointerX = (e.type.indexOf('touch') === 0)
                    ? (orig.touches && orig.touches[0] ? orig.touches[0].clientX : 0)
                    : e.clientX;
                var startPointerY = (e.type.indexOf('touch') === 0)
                    ? (orig.touches && orig.touches[0] ? orig.touches[0].clientY : 0)
                    : e.clientY;
                var startPillLeft = curLeft;
                var startPillTop = curTop;
                var isDragging = true;

                $stepperPill.addClass('s4t-is-dragging');
                $('body').addClass('s4t-stepper-dragging');

                $(document).off('mousemove.s4tPillDrag touchmove.s4tPillDrag mouseup.s4tPillDrag touchend.s4tPillDrag touchcancel.s4tPillDrag blur.s4tPillDrag');

                $(document).on('mousemove.s4tPillDrag touchmove.s4tPillDrag', function (moveEvt) {
                    if (!isDragging) return;
                    var moveOrig = moveEvt.originalEvent || moveEvt;
                    var moveX = (moveEvt.type.indexOf('touch') === 0)
                        ? (moveOrig.touches && moveOrig.touches[0] ? moveOrig.touches[0].clientX : 0)
                        : moveEvt.clientX;
                    var moveY = (moveEvt.type.indexOf('touch') === 0)
                        ? (moveOrig.touches && moveOrig.touches[0] ? moveOrig.touches[0].clientY : 0)
                        : moveEvt.clientY;
                    var deltaX = moveX - startPointerX;
                    var deltaY = moveY - startPointerY;

                    var dW = dialog.outerWidth() || dialogWidth || 1000;
                    var dH = dialog.outerHeight() || dialogHeight || 700;
                    var pW = $stepperPill.outerWidth() || 320;
                    var pH = $stepperPill.outerHeight() || 40;

                    var minX = 8;
                    var maxX = Math.max(minX, dW - pW - 8);
                    var minY = 8;
                    var maxY = Math.max(minY, dH - pH - 8);

                    var newLeft = Math.max(minX, Math.min(startPillLeft + deltaX, maxX));
                    var newTop = Math.max(minY, Math.min(startPillTop + deltaY, maxY));

                    stepperPillPos = { top: newTop, left: newLeft };
                    applyPillPosition(newLeft, newTop);

                    if (moveEvt.cancelable) {
                        moveEvt.preventDefault();
                    }
                });

                $(document).add(window).on('mouseup.s4tPillDrag touchend.s4tPillDrag touchcancel.s4tPillDrag blur.s4tPillDrag', function () {
                    if (isDragging) {
                        isDragging = false;
                        $('body').removeClass('s4t-stepper-dragging');
                        $stepperPill.removeClass('s4t-is-dragging');
                        $(document).add(window).off('mousemove.s4tPillDrag touchmove.s4tPillDrag mouseup.s4tPillDrag touchend.s4tPillDrag touchcancel.s4tPillDrag blur.s4tPillDrag');
                    }
                });
            });

            $stepperPill.on('dragstart', function (e) {
                e.preventDefault();
                return false;
            });

            dialog.append($stepperPill);

            // Finalize coordinates and arrow positions
            placedTooltips.forEach(function (t) {
                var $t = t.$tooltip;
                $t.addClass(t.arrowClass);
                if (t.hasSvgStem) {
                    $t.addClass('has-svg-stem');
                }

                if (t.arrowClass === 'arrow-left') {
                    $t.find('.s4t-cloud-arrow').css('top', '50%');
                } else {
                    var arrowOffset = Math.max(16, Math.min(t.targetCenterX - t.left, t.width - 16));
                    $t.find('.s4t-cloud-arrow').css('left', arrowOffset + 'px');
                }

                $t.css({
                    top: Math.round(t.top) + 'px',
                    left: Math.round(t.left) + 'px'
                });
            });
        }

        dialog.find('#s4t-header-reset-btn').on('click', function () {
            state.columns = JSON.parse(JSON.stringify(DEFAULT_COLUMNS));
            var dotLabels = s4tGetDotLabels(state.boardData);
            var dotLabelsStr = dotLabels.join(', ');
            state.columns.forEach(function (c) {
                c.hidden = false;
                if (c.source === 'product_owner' || (c.header && c.header.trim().toLowerCase() === 'product owner') || c.id === 'c_po_owner') {
                    c.customOptions = dotLabelsStr;
                }
            });
            state.insertSeparatorRow = false;
            state.editedCells = {};
            dialog.find('#s4t-toggle-separator').prop('checked', false);
            state.previewDirty = true;
            saveConfig();
            renderSheetTableContent();
            updateColumnsCountBadge();
            updateActionButtonsState();
            showToast('Reset to default column layout.');
        });

        function updateColumnsCountBadge() {
            var count = state.columns ? state.columns.length : 0;
            var activeCount = state.columns ? state.columns.filter(function (c) { return !c.hidden; }).length : 0;
            var text = (activeCount === count)
                ? (count + (count === 1 ? ' column' : ' columns'))
                : (activeCount + '/' + count + ' columns');
            dialog.find('#s4t-sheet-col-count').text(text);
        }

        function isCustomDtypeMissing(col) {
            if (!col || col.cellType !== 'custom_select') return false;
            var raw = (col.customOptions || '').trim();
            if (!raw) return true;
            var validItems = raw.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
            return validItems.length === 0;
        }

        function getFirstValidationError() {
            var activeCols = (state.columns || []).filter(function (c) { return !c.hidden; });
            if (activeCols.length === 0) {
                return { type: 'all_hidden', msg: 'At least one column must be visible to export.' };
            }
            for (var i = 0; i < state.columns.length; i++) {
                var c = state.columns[i];
                if (!c.hidden && isCustomDtypeMissing(c)) {
                    var isPo = c.source === 'product_owner' || (c.header && c.header.trim().toLowerCase() === 'product owner') || c.id === 'c_po_owner';
                    var isCs = (c.header && c.header.trim().toLowerCase() === 'cs owner') || c.id === 'c_cs_owner';
                    if (isPo) {
                        return { type: 'missing_po', col: c, msg: '⚠️ Required: Please fill in Product Owner options before exporting.' };
                    }
                    if (isCs) {
                        return { type: 'missing_cs', col: c, msg: '⚠️ Required: Please fill in CS Owner options before exporting.' };
                    }
                    return { type: 'missing_custom', col: c, msg: '⚠️ Required: Please fill in custom options before exporting.' };
                }
            }
            if (dialog.find('.s4t-input-required-error').length > 0) {
                return { type: 'input_error', msg: '⚠️ Required: Please fill in required options before exporting.' };
            }
            return null;
        }

        function hasValidationErrors() {
            return getFirstValidationError() !== null;
        }

        function updateActionButtonsState() {
            var valErr = getFirstValidationError();
            var hasErr = (valErr !== null);
            var downloadBtn = dialog.find('#s4t-btn-main-download');
            var formatToggle = dialog.find('#s4t-btn-format-toggle');
            var splitGroup = dialog.find('.s4t-split-download-group');
            var formatMenu = dialog.find('#s4t-format-menu');

            if (hasErr) {
                var downTip = valErr.msg.replace('exporting.', 'downloading file.').replace('export.', 'downloading file.');
                downloadBtn.addClass('s4t-btn-disabled').attr('aria-disabled', 'true').attr('data-tooltip', downTip);
                formatToggle.addClass('s4t-btn-disabled').attr('aria-disabled', 'true');
                splitGroup.addClass('s4t-group-disabled');
                formatMenu.prop('hidden', true);
            } else {
                downloadBtn.removeClass('s4t-btn-disabled').removeAttr('aria-disabled').removeAttr('data-tooltip');
                formatToggle.removeClass('s4t-btn-disabled').removeAttr('aria-disabled');
                splitGroup.removeClass('s4t-group-disabled');
            }
        }

        function attachDropdownHover(el) {
            var $select = $(el);
            if (!$select.length || $select.data('s4t-enhanced')) return;
            $select.data('s4t-enhanced', true);

            // Native showPicker capability check for environments that support it
            try {
                if (typeof el.showPicker === 'function') {
                    // showPicker is natively available
                }
            } catch (_) { }

            // Hide native select visually while keeping it fully synchronized in the DOM
            $select.addClass('s4t-select-replaced').prop('hidden', true);

            var $wrap = $('<div class="s4t-custom-dropdown" draggable="false">');
            if ($select.hasClass('s4t-sheet-source-select')) $wrap.addClass('s4t-custom-source-dropdown');
            if ($select.hasClass('s4t-sheet-type-select')) $wrap.addClass('s4t-custom-type-dropdown');
            if ($select.hasClass('s4t-sheet-cell-select')) $wrap.addClass('s4t-custom-cell-dropdown');

            var $trigger = $('<button type="button" class="s4t-custom-dropdown-trigger" aria-haspopup="listbox" aria-expanded="false" draggable="false">');
            var $label = $('<span class="s4t-custom-dropdown-label">');
            var $arrow = $('<span class="s4t-custom-dropdown-arrow" aria-hidden="true">▾</span>');
            $trigger.append($label, $arrow);

            var $menu = $('<div class="s4t-custom-dropdown-menu" role="listbox" hidden draggable="false">');

            function refreshOptions() {
                $menu.empty();
                var currentVal = $select.val();
                var selectedText = '';
                $select.find('option').each(function () {
                    var val = $(this).val();
                    var text = $(this).text();
                    var isSelected = val === currentVal || (!currentVal && !val && !selectedText);
                    if (isSelected && !selectedText) selectedText = text;

                    var $item = $('<div class="s4t-custom-dropdown-item" role="option" draggable="false">')
                        .attr('data-val', val)
                        .text(text);
                    if (isSelected) $item.addClass('s4t-selected');

                    $item.on('mousedown', function (e) {
                        e.preventDefault();
                    });

                    $item.on('click', function (e) {
                        e.stopPropagation();
                        e.preventDefault();
                        $select.val(val).trigger('change');
                        closeDropdown();
                    });

                    $menu.append($item);
                });

                if (!selectedText) {
                    var firstOpt = $select.find('option:first');
                    selectedText = firstOpt.length ? firstOpt.text() : '';
                }
                $label.text(selectedText);

                if ($select.prop('disabled')) {
                    $wrap.addClass('s4t-dropdown-disabled');
                    $trigger.prop('disabled', true).attr('aria-disabled', 'true');
                } else {
                    $wrap.removeClass('s4t-dropdown-disabled');
                    $trigger.prop('disabled', false).removeAttr('aria-disabled');
                }
            }

            refreshOptions();

            // Sync with select change events
            $select.on('change.s4tSync', function () {
                var currentVal = $select.val();
                var selectedOpt = $select.find('option').filter(function () { return $(this).val() === currentVal; });
                if (selectedOpt.length) {
                    $label.text(selectedOpt.text());
                    $menu.find('.s4t-custom-dropdown-item').removeClass('s4t-selected');
                    $menu.find('[data-val="' + currentVal + '"]').addClass('s4t-selected');
                }
            });

            var openedAt = 0;
            function openDropdown() {
                if ($select.prop('disabled')) return;
                openedAt = Date.now();
                dialog.find('.s4t-custom-dropdown-menu').not($menu).prop('hidden', true);
                dialog.find('.s4t-custom-dropdown-trigger').not($trigger).attr('aria-expanded', 'false');
                dialog.find('.s4t-custom-dropdown').not($wrap).removeClass('s4t-dropdown-open s4t-dropdown-up s4t-dropdown-align-right');
                dialog.find('.s4t-sheet-th').removeClass('s4t-th-dropdown-active');
                dialog.find('.s4t-sheet-cell').removeClass('s4t-cell-dropdown-active');
                dialog.find('.s4t-sheet-row').removeClass('s4t-row-dropdown-active');

                refreshOptions();
                $menu.prop('hidden', false);
                $trigger.attr('aria-expanded', 'true');
                $wrap.addClass('s4t-dropdown-open');
                $wrap.closest('.s4t-sheet-th').addClass('s4t-th-dropdown-active');
                $wrap.closest('.s4t-sheet-cell').addClass('s4t-cell-dropdown-active');
                $wrap.closest('.s4t-sheet-row').addClass('s4t-row-dropdown-active');

                try {
                    var wrapRect = $wrap[0].getBoundingClientRect();
                    var dialogRect = dialog[0].getBoundingClientRect();
                    var gridWrap = dialog.find('.s4t-sheet-grid-wrapper');
                    var bottomBoundary = gridWrap.length ? Math.min(dialogRect.bottom, gridWrap[0].getBoundingClientRect().bottom) : dialogRect.bottom;
                    var topBoundary = gridWrap.length ? Math.max(dialogRect.top, gridWrap[0].getBoundingClientRect().top) : dialogRect.top;
                    var rightBoundary = gridWrap.length ? Math.min(dialogRect.right, gridWrap[0].getBoundingClientRect().right) : dialogRect.right;
                    var leftBoundary = gridWrap.length ? Math.max(dialogRect.left, gridWrap[0].getBoundingClientRect().left) : dialogRect.left;

                    if (wrapRect.bottom + 180 > bottomBoundary && wrapRect.top - 180 > topBoundary) {
                        $wrap.addClass('s4t-dropdown-up');
                    } else {
                        $wrap.removeClass('s4t-dropdown-up');
                    }

                    var menuHalfWidth = 110;
                    var wrapCenter = wrapRect.left + wrapRect.width / 2;
                    if (wrapCenter + menuHalfWidth > rightBoundary) {
                        $wrap.addClass('s4t-dropdown-align-right');
                    } else {
                        $wrap.removeClass('s4t-dropdown-align-right');
                    }
                    if (wrapCenter - menuHalfWidth < leftBoundary) {
                        $wrap.addClass('s4t-dropdown-align-left');
                    } else {
                        $wrap.removeClass('s4t-dropdown-align-left');
                    }
                } catch (_) { }
            }

            function closeDropdown() {
                $menu.prop('hidden', true);
                $trigger.attr('aria-expanded', 'false');
                $wrap.removeClass('s4t-dropdown-open s4t-dropdown-up s4t-dropdown-align-right s4t-dropdown-align-left');
                $wrap.closest('.s4t-sheet-th').removeClass('s4t-th-dropdown-active');
                $wrap.closest('.s4t-sheet-cell').removeClass('s4t-cell-dropdown-active');
                $wrap.closest('.s4t-sheet-row').removeClass('s4t-row-dropdown-active');
            }

            // Open on hover (mouseover / mouseenter) & close on mouseleave
            var hoverTimer;
            $wrap.on('mouseenter', function () {
                if ($select.prop('disabled')) return;
                clearTimeout(hoverTimer);
                openDropdown();
            }).on('mouseleave', function () {
                hoverTimer = setTimeout(function () {
                    closeDropdown();
                }, 140);
            });

            // Prevent browser native button active white flash on mousedown
            $trigger.on('mousedown', function (e) {
                e.preventDefault();
            });

            // Single click toggles dropdown
            $trigger.on('click', function (e) {
                e.stopPropagation();
                e.preventDefault();
                if ($select.prop('disabled')) return;
                if ($menu.prop('hidden')) {
                    openDropdown();
                } else {
                    // If opened by hover within last 400ms, user click intended to open/focus, stay open
                    if (Date.now() - openedAt < 400) {
                        return;
                    }
                    closeDropdown();
                }
            });

            // Keyboard accessibility
            $wrap.on('keydown', function (e) {
                if (e.key === 'Escape') {
                    closeDropdown();
                    $trigger.focus();
                }
            });

            // Close on mousedown outside
            $(document).off('mousedown.s4tCustomDropClose').on('mousedown.s4tCustomDropClose', function (e) {
                if (!$(e.target).closest('.s4t-custom-dropdown').length) {
                    dialog.find('.s4t-custom-dropdown-menu').prop('hidden', true);
                    dialog.find('.s4t-custom-dropdown-trigger').attr('aria-expanded', 'false');
                    dialog.find('.s4t-custom-dropdown').removeClass('s4t-dropdown-open s4t-dropdown-up s4t-dropdown-align-right');
                    dialog.find('.s4t-sheet-th').removeClass('s4t-th-dropdown-active');
                    dialog.find('.s4t-sheet-cell').removeClass('s4t-cell-dropdown-active');
                    dialog.find('.s4t-sheet-row').removeClass('s4t-row-dropdown-active');
                }
            });

            $wrap.append($trigger, $menu);

            if ($select.parent().length) {
                $select.after($wrap);
            } else {
                setTimeout(function () {
                    $select.after($wrap);
                    refreshOptions();
                }, 0);
            }
        }


        function setupLookup(data) {
            state.boardData = data;
            var listsById = new Map();
            var membersById = new Map();
            var labelsById = new Map();
            (data.lists || []).forEach(function (l) { listsById.set(l.id, l); });
            (data.members || []).forEach(function (m) { membersById.set(m.id, m); });
            (data.labels || []).forEach(function (lb) { labelsById.set(lb.id || lb.name, lb); });
            state.lookup = { listsById: listsById, membersById: membersById, labelsById: labelsById };

            // Dynamically refresh Product Owner options from latest dot-terminated labels
            var latestDotLabels = s4tGetDotLabels(data);
            var latestDotStr = latestDotLabels.join(', ');
            state.columns.forEach(function (c) {
                if (c.source === 'product_owner' || (c.header && c.header.trim().toLowerCase() === 'product owner') || c.id === 'c_po_owner') {
                    if (latestDotStr) {
                        c.customOptions = latestDotStr;
                    } else if (!c.customOptions || c.customOptions.includes('Product Owner, CS Member, QA, Tech Lead')) {
                        c.customOptions = '';
                    }
                }
            });

            updateFilteredCards();
            renderLayout();
        }

        function updateFilteredCards() {
            if (!state.boardData) return;
            state.filteredCards = s4tFilterAndSortCards(state.boardData.cards || [], state.boardData, {
                excludedListIds: Array.from(state.excludedListIds),
                excludeNotSure: state.excludeNotSure,
                excludedMemberIds: Array.from(state.excludedMemberIds),
                excludedLabelIds: Array.from(state.excludedLabelIds),
                sortBy: state.sortBy
            });
            var count = state.filteredCards.length;
            dialog.find('#s4t-export-count-badge')
                .text(count + ' cards matching')
                .attr('data-copy-value', count);
        }

        function saveConfig() {
            try {
                var cfg = {
                    columns: state.columns,
                    insertSeparatorRow: state.insertSeparatorRow
                };
                localStorage.setItem(storageKey, JSON.stringify(cfg));
                localStorage.setItem('s4t_card_export_cfg_v2_default', JSON.stringify(cfg));
            } catch (_) { }
        }

        function renderLayout() {
            // Fresh board data rebuilds both screens, so remember the open one and how far it was scrolled.
            var openTab = state.currentTab;
            var scrollAreas = ['.s4t-sheet-grid-wrapper', '.s4t-export-att-sort-box', '.s4t-export-att-members', '.s4t-export-att-lists', '.s4t-export-att-labels'];
            dialog.find('.s4t-sheet-grid-wrapper').finish(); // A slide to a new column ends where it was going.
            var scrolled = scrollAreas.map(function (area) {
                var el = dialog.find(area)[0];
                return el ? [el.scrollLeft, el.scrollTop] : null;
            });
            var body = dialog.find('.s4t-export-body').empty();

            function switchView(tab) {
                if (isGuideActive && tab !== 'sheet') {
                    toggleGuideMode();
                }
                // A hidden sheet reports no scroll position, so keep it while the Settings screen is open.
                var grid = dialog.find('.s4t-sheet-grid-wrapper').finish()[0];
                if (grid && tab !== 'sheet' && state.currentTab === 'sheet') state.sheetScroll = [grid.scrollLeft, grid.scrollTop];
                var cameBack = tab === 'sheet' && state.currentTab !== 'sheet';
                state.currentTab = tab;
                if (tab === 'sheet') {
                    dialog.find('#s4t-tab-sheet-view').prop('hidden', false);
                    dialog.find('#s4t-tab-exclusions-view').prop('hidden', true);
                    if (cameBack && grid && state.sheetScroll) {
                        grid.scrollLeft = state.sheetScroll[0];
                        grid.scrollTop = state.sheetScroll[1];
                    }
                    dialog.find('#s4t-header-reset-btn').show();
                    dialog.find('#s4t-tab-btn-exclusions').removeClass('s4t-settings-active s4t-tab-active').attr('aria-pressed', 'false').attr('aria-selected', 'false');
                } else {
                    dialog.find('#s4t-tab-sheet-view').prop('hidden', true);
                    dialog.find('#s4t-tab-exclusions-view').prop('hidden', false);
                    dialog.find('#s4t-header-reset-btn').hide();
                    dialog.find('#s4t-tab-btn-exclusions').addClass('s4t-settings-active s4t-tab-active').attr('aria-pressed', 'true').attr('aria-selected', 'true'); /* aria-selected="true" */
                }
            }
            dialog.data('switchView', switchView);

            // Tab / Settings Navigation Handling
            dialog.find('#s4t-tab-btn-exclusions').off('click').on('click', function () {
                var tab = $(this).attr('data-tab');
                if (tab === 'exclusions' && state.currentTab === 'exclusions') {
                    // Clicking settings icon again while on exclusions switches back to sheet view
                    switchView('sheet');
                } else {
                    switchView(tab || 'sheet');
                }
            });

            // Container for Tab 1 (Sheet View)
            var sheetView = $('<div id="s4t-tab-sheet-view" class="s4t-tab-view" role="tabpanel">');
            body.append(sheetView);

            // Container for Tab 2 (Exclusions View)
            var exclusionsView = $('<div id="s4t-tab-exclusions-view" class="s4t-tab-view" role="tabpanel" aria-labelledby="s4t-tab-btn-exclusions" hidden>');
            body.append(exclusionsView);

            // Allow returning to sheet view from within exclusions view
            exclusionsView.on('click', '#s4t-btn-back-to-sheet', function () {
                switchView('sheet');
            });

            // Render Tab 1 (Sheet Designer & Preview Table)
            renderSheetTab(sheetView);

            // Render Tab 2 (Attention-like Exclusions)
            renderExclusionsTab(exclusionsView);

            // Render Footer with Actions
            renderFooter();

            if (openTab === 'exclusions') switchView(openTab);
            scrollAreas.forEach(function (area, i) {
                var el = dialog.find(area)[0];
                if (!el || !scrolled[i]) return;
                el.scrollLeft = scrolled[i][0];
                el.scrollTop = scrolled[i][1];
            });
        }

        function renderSheetTab(container) {
            container.empty();

            // Sheet Grid Container (viewport container that holds the scrollable grid & stationary overlay)
            var gridContainer = $('<div class="s4t-sheet-grid-container">');
            // Sheet Grid Wrapper with horizontal & vertical scroll
            var gridWrapper = $('<div class="s4t-sheet-grid-wrapper">');
            var table = $('<table class="s4t-sheet-grid-table" id="s4t-sheet-table">');
            gridWrapper.append(table);
            gridContainer.append(gridWrapper);
            container.append(gridContainer);

            renderSheetTableContent();
            updateColumnsCountBadge();
        }

        function renderSheetTableContent() {
            var table = dialog.find('#s4t-sheet-table').empty();

            // 1. THEAD - Column Headers Side by Side
            var thead = $('<thead>');
            var trHead = $('<tr>');

            state.columns.forEach(function (col, idx) {
                var isHidden = !!col.hidden;
                var th = $('<th class="s4t-sheet-th" draggable="' + (isHidden ? 'false' : 'true') + '" data-col-idx="' + idx + '">');
                if (isHidden) th.addClass('s4t-sheet-th-hidden');

                var card = $('<div class="s4t-sheet-th-card">');

                // Card Top Row: Drag handle, Col Badge, Hide button, Delete button
                var cardTop = $('<div class="s4t-sheet-card-top">');
                var dragHandle = $('<span class="s4t-sheet-drag-handle" data-tooltip="' + (isHidden ? 'Column is hidden from export (read-only)' : 'Drag to reorder column') + '" aria-label="' + (isHidden ? 'Column is hidden from export (read-only)' : 'Drag to reorder column') + '">' +
                    '<svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor" aria-hidden="true">' +
                    '<circle cx="5" cy="3.5" r="1.3"/><circle cx="11" cy="3.5" r="1.3"/>' +
                    '<circle cx="5" cy="8" r="1.3"/><circle cx="11" cy="8" r="1.3"/>' +
                    '<circle cx="5" cy="12.5" r="1.3"/><circle cx="11" cy="12.5" r="1.3"/>' +
                    '</svg></span>');
                var colBadge = $('<span class="s4t-sheet-col-badge">').text('Col ' + (idx + 1));

                var eyeOnSvg = '<svg class="s4t-col-eye-svg" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
                var eyeOffSvg = '<svg class="s4t-col-eye-svg" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

                var hideBtn = $('<button type="button" class="s4t-sheet-col-hide' + (isHidden ? ' s4t-is-hidden' : '') + '" data-tooltip="' + (isHidden ? 'Unhide column' : 'Hide column from export') + '" aria-label="' + (isHidden ? 'Unhide column' : 'Hide column') + '"></button>')
                    .html(isHidden ? eyeOffSvg : eyeOnSvg);

                if (isHidden) {
                    card.addClass('s4t-col-card-hidden');
                    colBadge.text('Col ' + (idx + 1) + ' (Hidden)');
                }

                hideBtn.on('click', function (e) {
                    e.stopPropagation();
                    col.hidden = !col.hidden;
                    state.previewDirty = true;
                    saveConfig();
                    renderSheetTableContent();
                    updateColumnsCountBadge();
                    updateActionButtonsState();
                });

                var delBtn = $('<button type="button" class="s4t-sheet-col-del" data-tooltip="Remove column" aria-label="Remove column">✕</button>')
                    .prop('disabled', isHidden || state.columns.length <= 1)
                    .on('click', function () {
                        if (isHidden) return;
                        if (state.columns.length > 1) {
                            state.columns.splice(idx, 1);
                            state.previewDirty = true;
                            saveConfig();
                            renderSheetTableContent();
                            updateColumnsCountBadge();
                            updateActionButtonsState();
                        }
                    });
                cardTop.append(dragHandle, colBadge, hideBtn, delBtn);

                // Card Input Row
                var cardInputRow = $('<div class="s4t-sheet-card-input-row">');
                var headerInput = $('<input type="text" class="s4t-sheet-header-input" placeholder="Column Header" aria-label="Header Name">')
                    .val(col.header || '')
                    .prop('readonly', isHidden);
                headerInput.attr('draggable', 'false');
                headerInput.on('dragstart', function (e) {
                    e.stopPropagation();
                    return false;
                });
                headerInput.on('mousedown focus', function () {
                    th.attr('draggable', 'false');
                });
                if (isHidden) {
                    headerInput.attr('tabindex', '-1').attr('title', 'Column is hidden from export (read-only)');
                }

                headerInput.on('input', function () {
                    if (isHidden) return;
                    col.header = $(this).val();
                    if (col.header && col.header.trim().toLowerCase() === 'status') {
                        if (col.source === 'title' || col.source === 'title_raw') {
                            col.source = 'blank';
                            sourceSelect.val('blank');
                            var updatedBlank = FIELD_MAP['blank'] || FIELD_DEFINITIONS[0];
                            infoIcon.attr('data-tooltip', updatedBlank.desc);
                        }
                    }
                    saveConfig();
                });
                headerInput.on('change', function () {
                    if (isHidden) return;
                    state.previewDirty = true;
                    saveConfig();
                    renderDirtyIndicator();
                });
                cardInputRow.append(headerInput);

                // Source Mapping: Header row with label + info icon next to it, and small centered select box
                var sourceRow = $('<div class="s4t-sheet-source-row">');
                var sourceHeader = $('<div class="s4t-sheet-source-header">');
                var sourceLabel = $('<span class="s4t-sheet-source-label">Shows:</span>');
                var currentField = FIELD_MAP[col.source] || FIELD_DEFINITIONS[0];
                var infoSvg = '<svg class="s4t-field-info-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>';
                var infoIcon = $('<span class="s4t-field-info-icon" tabindex="0" role="button" aria-label="Field details" data-tooltip="' + s4tEscapeHtml(currentField.desc) + '"></span>').append(infoSvg);
                sourceHeader.append(sourceLabel, infoIcon);

                var selectWrap = $('<div class="s4t-sheet-source-select-wrap">');
                var sourceSelect = $('<select class="s4t-sheet-source-select" aria-label="Field Mapping">')
                    .prop('disabled', isHidden);

                FIELD_DEFINITIONS.forEach(function (f) {
                    var opt = $('<option>').val(f.key).text(f.label);
                    if (f.key === col.source) opt.prop('selected', true);
                    sourceSelect.append(opt);
                });

                sourceSelect.on('change', function () {
                    col.source = $(this).val();
                    var updated = FIELD_MAP[col.source] || FIELD_DEFINITIONS[0];
                    infoIcon.attr('data-tooltip', updated.desc);
                    if (col.source === 'product_owner') {
                        var dotLabels = s4tGetDotLabels(state.boardData);
                        col.customOptions = dotLabels.join(', ');
                        customInput.val(col.customOptions);
                    }
                    validateCustomOptions();
                    state.previewDirty = true;
                    saveConfig();
                    if (state.previewVisible) renderSheetTableBody();
                });
                selectWrap.append(sourceSelect);
                sourceRow.append(sourceHeader, selectWrap);
                attachDropdownHover(sourceSelect);

                // Format / dtype Row
                var typeRow = $('<div class="s4t-sheet-type-row">');
                var typeHeader = $('<div class="s4t-sheet-type-header"><span class="s4t-sheet-type-label">dtype:</span></div>');
                var typeSelect = $('<select class="s4t-sheet-type-select" aria-label="Cell Data Type">')
                    .prop('disabled', isHidden);

                var currentType = col.cellType;
                if (!currentType || currentType === 'checkbox') currentType = 'text';
                [
                    { val: 'text', text: 'String' },
                    { val: 'dev_select', text: 'Devs' },
                    { val: 'custom_select', text: 'Custom' }
                ].forEach(function (t) {
                    var opt = $('<option>').val(t.val).text(t.text);
                    if (currentType === t.val) opt.prop('selected', true);
                    typeSelect.append(opt);
                });

                var isPoCol = col.source === 'product_owner' || (col.header && col.header.trim().toLowerCase() === 'product owner') || col.id === 'c_po_owner';
                var customPlaceholder = isPoCol ? 'e.g. Prapti, Kashvi' : 'e.g. In Progress, Blocked, Ready for QA';
                var customInput = $('<input type="text" class="s4t-sheet-custom-options-input" placeholder="' + customPlaceholder + '" data-tooltip="Comma-separated custom dropdown options" aria-label="Custom dropdown values" draggable="false">')
                    .val(col.customOptions || '')
                    .prop('hidden', currentType !== 'custom_select')
                    .prop('readonly', isHidden);
                customInput.on('dragstart', function (e) {
                    e.stopPropagation();
                    return false;
                });
                customInput.on('mousedown focus', function () {
                    th.attr('draggable', 'false');
                });
                if (isHidden) {
                    customInput.attr('tabindex', '-1');
                }

                function validateCustomOptions() {
                    var isMissing = !col.hidden && isCustomDtypeMissing(col);
                    if (col.cellType === 'custom_select' && isMissing) {
                        customInput.addClass('s4t-input-required-error');
                        var isPo = col.source === 'product_owner' || (col.header && col.header.trim().toLowerCase() === 'product owner') || col.id === 'c_po_owner';
                        var isCs = (col.header && col.header.trim().toLowerCase() === 'cs owner') || col.id === 'c_cs_owner';
                        var tip = isPo ? 'Required: Enter Product Owner options (board has no dot labels)' : (isCs ? 'Required: Enter CS Owner options' : 'Required: Enter comma-separated dropdown options');
                        customInput.attr('data-tooltip', tip);
                    } else {
                        customInput.removeClass('s4t-input-required-error');
                        customInput.attr('data-tooltip', 'Comma-separated custom dropdown options');
                    }
                    updateActionButtonsState();
                }
                validateCustomOptions();

                customInput.on('input', function () {
                    if (isHidden) return;
                    col.customOptions = $(this).val();
                    if (s4tIsCsOwnerCol(col)) {
                        col.userFilled = !!(col.customOptions && col.customOptions.trim());
                    }
                    validateCustomOptions();
                    updateActionButtonsState();
                    saveConfig();
                });

                customInput.on('change', function () {
                    if (isHidden) return;
                    col.customOptions = $(this).val();
                    if (s4tIsCsOwnerCol(col)) {
                        col.userFilled = !!(col.customOptions && col.customOptions.trim());
                    }
                    validateCustomOptions();
                    updateActionButtonsState();
                    saveConfig();
                    if (state.previewVisible) {
                        updatePreviewColumnDropdowns(idx, col.customOptions);
                    }
                });

                if (isPoCol) {
                    customInput.on('focus click', function () {
                        if (isHidden) return;
                        var latest = s4tGetDotLabels(state.boardData);
                        if (latest.length) {
                            var latestStr = latest.join(', ');
                            if (!col.customOptions || col.customOptions !== latestStr) {
                                col.customOptions = latestStr;
                                $(this).val(latestStr);
                                validateCustomOptions();
                                updateActionButtonsState();
                                saveConfig();
                                if (state.previewVisible) {
                                    updatePreviewColumnDropdowns(idx, latestStr);
                                }
                            }
                        }
                    });
                }

                typeSelect.on('change', function () {
                    col.cellType = $(this).val();
                    var isCustom = col.cellType === 'custom_select';
                    if (isCustom && (col.source === 'title' || col.source === 'title_raw')) {
                        col.source = 'blank';
                        sourceSelect.val('blank');
                        var updated = FIELD_MAP['blank'] || FIELD_DEFINITIONS[0];
                        infoIcon.attr('data-tooltip', updated.desc);
                    }
                    customInput.prop('hidden', !isCustom);
                    validateCustomOptions();
                    updateActionButtonsState();
                    if (isCustom) {
                        customInput.focus();
                    }
                    state.previewDirty = true;
                    saveConfig();
                    if (state.previewVisible) renderSheetTableBody();
                });
                typeRow.append(typeHeader, typeSelect, customInput);
                attachDropdownHover(typeSelect);

                card.append(cardTop, cardInputRow, sourceRow, typeRow);
                th.append(card);
                trHead.append(th);

                // HTML5 Drag and drop column shifting
                bindColumnDragEvents(th, idx);
            });

            // Last TH: "+ Add Column" horizontally aligned
            var addTh = $('<th class="s4t-sheet-th-add">');
            var addBtn = $('<button type="button" class="s4t-sheet-add-btn">' +
                '<span class="s4t-sheet-add-icon">+</span>' +
                '<span class="s4t-sheet-add-label">Add Column</span>' +
                '</button>');
            addBtn.on('click', function () {
                var newId = 'col_' + Date.now();
                state.columns.push({ id: newId, header: 'New Column', source: 'blank', cellType: 'text' });
                state.previewDirty = true;
                saveConfig();
                renderSheetTableContent();
                updateColumnsCountBadge();
                updateActionButtonsState();
                setTimeout(function () {
                    var wrapper = dialog.find('.s4t-sheet-grid-wrapper');
                    if (wrapper.length) {
                        wrapper.animate({ scrollLeft: wrapper[0].scrollWidth }, 250);
                    }
                }, 10);
            });
            addTh.append(addBtn);

            addTh.on('dragenter dragover', function (e) {
                e.preventDefault();
                if (draggedIdx === null) return false;
                if (e.originalEvent && e.originalEvent.dataTransfer) {
                    e.originalEvent.dataTransfer.dropEffect = 'move';
                }
                dialog.find('.s4t-sheet-th').removeClass('s4t-col-dragover s4t-col-drop-before s4t-col-drop-after');
                $(this).addClass('s4t-col-dragover s4t-col-drop-before');
                return false;
            });

            addTh.on('dragleave', function (e) {
                var rect = this.getBoundingClientRect();
                var oe = e.originalEvent;
                if (oe && (oe.clientX < rect.left || oe.clientX >= rect.right || oe.clientY < rect.top || oe.clientY >= rect.bottom)) {
                    $(this).removeClass('s4t-col-dragover s4t-col-drop-before');
                }
            });

            addTh.on('drop', function (e) {
                e.preventDefault();
                if (e.originalEvent && e.originalEvent.stopPropagation) {
                    e.originalEvent.stopPropagation();
                }
                dialog.removeClass('s4t-is-dragging-col');
                dialog.find('.s4t-sheet-th, .s4t-sheet-th-add').removeClass('s4t-col-dragover s4t-col-dragging s4t-col-drop-before s4t-col-drop-after');

                var fromIdx = draggedIdx;
                if ((fromIdx === null || isNaN(fromIdx)) && e.originalEvent && e.originalEvent.dataTransfer) {
                    var dt = e.originalEvent.dataTransfer.getData('text/col-idx') || e.originalEvent.dataTransfer.getData('text/plain');
                    if (dt !== '') fromIdx = parseInt(dt, 10);
                }
                if (fromIdx !== null && !isNaN(fromIdx) && fromIdx >= 0 && fromIdx < state.columns.length) {
                    var toIdx = state.columns.length - 1;
                    if (fromIdx !== toIdx) {
                        var movedCol = state.columns.splice(fromIdx, 1)[0];
                        state.columns.splice(toIdx, 0, movedCol);
                        state.previewDirty = true;
                        saveConfig();
                        renderSheetTableContent();
                        updateColumnsCountBadge();
                        updateActionButtonsState();
                    }
                }
                draggedIdx = null;
                return false;
            });

            trHead.append(addTh);

            thead.append(trHead);
            table.append(thead);

            // 2. TBODY - Preview Rows or Initial Placeholder
            var tbody = $('<tbody>');
            table.append(tbody);
            renderSheetTableBody();
            updateActionButtonsState();
        }

        function updatePreviewColumnDropdowns(colIdx, customOptions) {
            var optList = s4tParseCustomOptions(customOptions);
            var col = state.columns[colIdx];
            if (!col) return;
            var isPoCol = col.source === 'product_owner' || (col.header && col.header.trim().toLowerCase() === 'product owner') || col.id === 'c_po_owner';
            var placeholder = isPoCol ? '-- Select PO --' : '-- Select --';

            dialog.find('#s4t-sheet-table tbody tr.s4t-sheet-row').each(function () {
                var cell = $(this).children('td.s4t-sheet-cell').eq(colIdx);
                var sel = cell.find('select.s4t-sheet-cell-select');
                if (!sel.length) return;

                var curVal = sel.val() || '';
                sel.empty();
                sel.append($('<option value="">').text(placeholder));

                var hasMatched = false;
                optList.forEach(function (optVal) {
                    var opt = $('<option>').val(optVal).text(optVal);
                    if (curVal && curVal.toLowerCase() === optVal.toLowerCase()) {
                        opt.prop('selected', true);
                        hasMatched = true;
                    }
                    sel.append(opt);
                });

                if (curVal && !hasMatched) {
                    sel.val('');
                }
            });
        }

        function renderDirtyIndicator() {
            var banner = dialog.find('.s4t-dirty-blur-overlay');
            if (state.previewVisible && state.previewDirty && !banner.length) {
                renderSheetTableBody();
            }
        }

        function renderSheetTableBody() {
            var tbody = dialog.find('#s4t-sheet-table tbody').empty();
            var totalColSpan = state.columns.length + 1;
            dialog.find('.s4t-sheet-preview-blur-overlay').remove();

            if (!state.previewVisible) {
                // Render placeholder greyish rows so the entire spreadsheet grid spans full width and height
                for (var r = 0; r < 14; r++) {
                    var tr = $('<tr class="s4t-sheet-row s4t-sheet-placeholder-row">');
                    for (var c = 0; c < state.columns.length; c++) {
                        var td = $('<td class="s4t-sheet-cell s4t-sheet-placeholder-cell">&nbsp;</td>');
                        tr.append(td);
                    }
                    tr.append($('<td class="s4t-sheet-cell s4t-sheet-placeholder-cell s4t-sheet-placeholder-add">&nbsp;</td>'));
                    tbody.append(tr);
                }

                // Frosted glass overlay with crisp CTA button in center
                var blurOverlay = $('<div class="s4t-sheet-preview-blur-overlay">');
                var ctaCard = $('<div class="s4t-sheet-preview-cta-card">');
                ctaCard.html([
                    '<div class="s4t-sheet-preview-cta-icon" aria-hidden="true">' + EXPORT_ICONS.sheet + '</div>',
                    '<div class="s4t-sheet-preview-cta-title">Spreadsheet Preview</div>',
                    '<p class="s4t-sheet-preview-cta-text">Click below to view a 20-card preview using your customized columns and exclusions.</p>',
                    '<button type="button" class="s4t-btn s4t-btn-primary s4t-btn-generate-preview">' + EXPORT_ICONS.eye + '<span>Generate 20-Card Preview</span></button>'
                ].join(''));

                ctaCard.find('.s4t-btn-generate-preview').on('click', function () {
                    state.previewVisible = true;
                    state.previewDirty = false;
                    renderSheetTableBody();
                });

                blurOverlay.append(ctaCard);
                var mountContainer = dialog.find('.s4t-sheet-grid-container');
                if (!mountContainer.length) mountContainer = dialog.find('.s4t-sheet-grid-wrapper');
                mountContainer.append(blurOverlay);

                var syncOverlayWidth = function () {
                    var tableEl = dialog.find('#s4t-sheet-table');
                    var tw = tableEl.outerWidth() || (tableEl[0] ? tableEl[0].scrollWidth : 0);
                    var ww = dialog.find('.s4t-sheet-grid-wrapper').outerWidth() || 0;
                    var w = Math.max(tw, ww);
                    if (w > 0 && mountContainer.hasClass('s4t-sheet-grid-wrapper')) {
                        blurOverlay.css('min-width', w + 'px');
                    }
                };
                syncOverlayWidth();
                setTimeout(syncOverlayWidth, 50);
                return;
            }

            // Dirty banner if settings changed: consistent full-width gray blur overlay with dark theme card
            if (state.previewDirty) {
                var dirtyOverlay = $('<div class="s4t-sheet-preview-blur-overlay s4t-dirty-blur-overlay">');
                var dirtyCard = $('<div class="s4t-dirty-dark-card">');
                dirtyCard.html([
                    '<div class="s4t-dirty-icon" aria-hidden="true">' + EXPORT_ICONS.changed + '</div>',
                    '<div class="s4t-dirty-title">Column or exclusion settings changed.</div>',
                    '<button type="button" class="s4t-btn s4t-btn-primary s4t-dirty-refresh-btn">' + EXPORT_ICONS.eye + '<span>Generate Preview</span></button>'
                ].join(''));

                dirtyCard.find('.s4t-dirty-refresh-btn').on('click', function () {
                    state.previewDirty = false;
                    renderSheetTableBody();
                });

                dirtyOverlay.append(dirtyCard);
                var mountContainer = dialog.find('.s4t-sheet-grid-container');
                if (!mountContainer.length) mountContainer = dialog.find('.s4t-sheet-grid-wrapper');
                mountContainer.append(dirtyOverlay);

                var syncDirtyWidth = function () {
                    var tableEl = dialog.find('#s4t-sheet-table');
                    var tw = tableEl.outerWidth() || (tableEl[0] ? tableEl[0].scrollWidth : 0);
                    var ww = dialog.find('.s4t-sheet-grid-wrapper').outerWidth() || 0;
                    var w = Math.max(tw, ww);
                    if (w > 0 && mountContainer.hasClass('s4t-sheet-grid-wrapper')) {
                        dirtyOverlay.css('min-width', w + 'px');
                    }
                };
                syncDirtyWidth();
                setTimeout(syncDirtyWidth, 50);
                return;
            }

            var sampleCards = state.filteredCards.slice(0, 20);
            if (!sampleCards.length) {
                var emptyTr = $('<tr>');
                var emptyTd = $('<td colspan="' + totalColSpan + '" class="s4t-sheet-empty-td">No cards match the current exclusions. Adjust settings in Exclusions tab.</td>');
                emptyTr.append(emptyTd);
                tbody.append(emptyTr);
                return;
            }

            var prevGroupKey = null;
            var groupIndex = 0;
            sampleCards.forEach(function (card, rIdx) {
                var grpKey = getCardGroupKey(card, state.sortBy, state.lookup);
                if (prevGroupKey !== null && grpKey !== prevGroupKey) {
                    groupIndex++;
                    if (state.insertSeparatorRow) {
                        var sepTr = $('<tr class="s4t-sheet-separator-row">');
                        sepTr.append($('<td colspan="' + totalColSpan + '" class="s4t-sheet-separator-cell">'));
                        tbody.append(sepTr);
                    }
                }
                prevGroupKey = grpKey;

                var tr = $('<tr class="s4t-sheet-row">');

                state.columns.forEach(function (col) {
                    var td = $('<td class="s4t-sheet-cell">');
                    var cellKey = card.id + '_' + col.id;
                    var baseVal = s4tGetEffectiveCellValue(card, col, state.lookup, {
                        editedCells: state.editedCells,
                        dotLabels: state.dotLabels,
                        boardData: state.boardData
                    });
                    var val = (state.editedCells && state.editedCells[cellKey] !== undefined)
                        ? state.editedCells[cellKey]
                        : baseVal;
                    var cellType = col.cellType || 'text';

                    if (col.hidden) {
                        td.addClass('s4t-sheet-cell-hidden');
                        var displayVal = val || '';
                        var hiddenSpan = $('<span class="s4t-sheet-hidden-placeholder">');
                        if (displayVal) {
                            hiddenSpan.text(displayVal).attr('title', displayVal + ' (Hidden from export - read-only)');
                        } else {
                            hiddenSpan.text('— Hidden —').attr('title', 'Hidden from export');
                        }
                        td.append(hiddenSpan);
                        tr.append(td);
                        return;
                    }

                    if (cellType === 'checkbox') {
                        var chkWid = $('<label class="s4t-sheet-cell-checkbox-wrap">');
                        var isChecked = val === 'Done' || val === '3/5' || val === 'true';
                        var inp = $('<input type="checkbox" class="s4t-sheet-cell-checkbox">').prop('checked', isChecked);
                        var chkTxt = $('<span class="s4t-sheet-cell-checkbox-label">').text(val ? val : (isChecked ? 'Done' : 'Pending'));
                        inp.on('change', function () {
                            var checkedVal = this.checked ? 'Done' : 'Pending';
                            chkTxt.text(checkedVal);
                            state.editedCells = state.editedCells || {};
                            state.editedCells[cellKey] = checkedVal;
                        });
                        chkWid.append(inp, chkTxt);
                        td.append(chkWid);
                    } else if (cellType === 'dev_select') {
                        td.addClass('s4t-sheet-cell-has-dropdown');
                        var devSel = $('<select class="s4t-sheet-cell-select" aria-label="Assignee">');
                        devSel.append($('<option value="">').text('-- Select Dev --'));
                        var isDevCellEdited = !!(state.editedCells && state.editedCells[cellKey] !== undefined);
                        var isDevTitleLeak = (col.source === 'title' || col.source === 'title_raw') && !isDevCellEdited;
                        var effectiveDevVal = isDevTitleLeak ? '' : (val || '');
                        var matchedDev = false;
                        (state.boardData.members || []).forEach(function (m) {
                            var mName = m.fullName || m.username || '';
                            if (!mName) return;
                            var opt = $('<option>').val(mName).text(mName);
                            if (effectiveDevVal && (effectiveDevVal.toLowerCase() === mName.toLowerCase() || effectiveDevVal.toLowerCase().includes(mName.toLowerCase()))) {
                                opt.prop('selected', true);
                                matchedDev = true;
                            }
                            devSel.append(opt);
                        });
                        if (effectiveDevVal && !matchedDev && (isDevCellEdited || col.source === 'members' || col.source === 'member_names')) {
                            var customDevOpt = $('<option>').val(effectiveDevVal).text(effectiveDevVal).prop('selected', true);
                            devSel.append(customDevOpt);
                        }
                        devSel.on('change', function () {
                            state.editedCells = state.editedCells || {};
                            state.editedCells[cellKey] = $(this).val();
                        });
                        td.append(devSel);
                        attachDropdownHover(devSel);
                    } else if (cellType === 'custom_select') {
                        td.addClass('s4t-sheet-cell-has-dropdown');
                        var custSel = $('<select class="s4t-sheet-cell-select" aria-label="Role / Value">');
                        var optList = s4tParseCustomOptions(col.customOptions);
                        if ((col.id === 'c_po_owner' || col.source === 'product_owner') && (!optList || !optList.length)) {
                            if (state.dotLabels && state.dotLabels.length) {
                                optList = state.dotLabels.slice();
                            }
                        }
                        if (!optList || !optList.length) {
                            if (col.id === 'c_status' || (col.header && col.header.trim().toLowerCase() === 'status')) {
                                optList = ['Going Live', 'Not Going Live'];
                            } else if (col.id === 'c_dev_conf' || col.id === 'c_mgr_conf' || col.id === 'c_po_conf' || col.id === 'c_cs_conf' || (col.header && col.header.toLowerCase().includes('confidence'))) {
                                optList = ['High', 'Medium', 'Low', 'NA'];
                            } else if ((col.id === 'c_cs_owner' || (col.header && col.header.trim().toLowerCase() === 'cs owner')) && state.lookup && Array.isArray(state.lookup.csOwners)) {
                                optList = state.lookup.csOwners.slice();
                            }
                        }
                        var isCellEdited = !!(state.editedCells && state.editedCells[cellKey] !== undefined);
                        var isTitleLeak = (col.source === 'title' || col.source === 'title_raw' || col.id === 'c_status' || (col.header && col.header.trim().toLowerCase() === 'status')) && !isCellEdited;
                        var isPoCol = col.source === 'product_owner' || (col.header && col.header.trim().toLowerCase() === 'product owner') || col.id === 'c_po_owner';
                        var hasMatched = false;
                        if (val && !isTitleLeak) {
                            hasMatched = optList.some(function (optVal) {
                                return optVal.toLowerCase() === val.toLowerCase();
                            });
                            if (!hasMatched) {
                                optList.unshift(val);
                            }
                        }
                        if ((!val || isTitleLeak) && (col.source === 'blank' || isTitleLeak)) {
                            custSel.append($('<option value="">').text('-- Select --').prop('selected', true));
                        } else if ((!val || isTitleLeak) && isPoCol) {
                            custSel.append($('<option value="">').text('-- Select PO --').prop('selected', true));
                        } else if (!val) {
                            custSel.append($('<option value="">').text('-- Select --').prop('selected', true));
                        }
                        optList.forEach(function (optVal) {
                            var opt = $('<option>').val(optVal).text(optVal);
                            if (val && !isTitleLeak && val.toLowerCase() === optVal.toLowerCase()) {
                                opt.prop('selected', true);
                            }
                            custSel.append(opt);
                        });
                        if (val && !isTitleLeak) {
                            var matchingOpt = custSel.find('option').filter(function () {
                                return $(this).val().toLowerCase() === val.toLowerCase();
                            });
                            if (matchingOpt.length) {
                                custSel.find('option').prop('selected', false);
                                matchingOpt.prop('selected', true);
                            }
                        }
                        custSel.on('change', function () {
                            state.editedCells = state.editedCells || {};
                            state.editedCells[cellKey] = $(this).val();
                        });
                        td.append(custSel);
                        attachDropdownHover(custSel);
                    } else if (col.source === 'blank') {
                        var cellInp = $('<input type="text" class="s4t-sheet-cell-input" placeholder="—" aria-label="' + s4tEscapeHtml(col.header || 'Comment') + '" draggable="false">')
                            .val(val || '');
                        cellInp.on('dragstart', function (e) {
                            e.stopPropagation();
                            return false;
                        });
                        cellInp.on('input change', function () {
                            state.editedCells = state.editedCells || {};
                            state.editedCells[cellKey] = $(this).val();
                        });
                        td.append(cellInp);
                    } else {
                        td.text(val);
                    }
                    if (val && cellType !== 'dev_select' && cellType !== 'custom_select' && col.source !== 'blank') td.attr('title', val);
                    tr.append(td);
                });
                // Empty cell under "+ Add Column"
                tr.append($('<td class="s4t-sheet-cell s4t-sheet-cell-empty">&nbsp;</td>'));
                tbody.append(tr);
            });

            // Note footer row inside table
            var noteTr = $('<tr class="s4t-sheet-note-row">');
            var noteText = 'Showing preview of first ' + sampleCards.length + ' cards (' + state.filteredCards.length + ' total cards will be exported).' +
                (state.insertSeparatorRow ? ' • Group line breaks enabled.' : '');
            var noteTd = $('<td colspan="' + totalColSpan + '">');
            var noteContent = $('<span class="s4t-sheet-note-content">').text(noteText);
            noteTd.append(noteContent);
            noteTr.append(noteTd);
            tbody.append(noteTr);
        }

        var draggedIdx = null;

        function bindColumnDragEvents(th, idx) {
            var col = state.columns[idx];
            if (col && col.hidden) {
                th.attr('draggable', 'false');
                return;
            }

            // Keep draggable false by default so that clicking or selecting text in inputs
            // never initiates an HTML5 drag on the parent column.
            th.attr('draggable', 'false');

            var isDragging = false;

            // Only enable draggable on TH when mouse is pressed on a non-input area of the card
            th.on('mousedown', function (e) {
                if (col && col.hidden) return;
                var target = e.target;
                if (target && target.closest && target.closest('input, textarea, select, button, .s4t-custom-dropdown, .s4t-custom-dropdown-trigger, .s4t-custom-dropdown-menu, .s4t-sheet-col-hide, .s4t-sheet-col-del')) {
                    th.attr('draggable', 'false');
                    return;
                }
                th.attr('draggable', 'true');
            });

            // Revert draggable to false if mouse is released or leaves without dragging
            th.on('mouseup mouseleave', function () {
                if (!isDragging && draggedIdx === null) {
                    th.attr('draggable', 'false');
                }
            });

            // Ensure draggable remains strictly false whenever hovering or focusing input elements
            th.find('input, textarea, select, button, .s4t-custom-dropdown').on('mouseenter focus mousedown', function () {
                th.attr('draggable', 'false');
            });

            th.on('dragstart', function (e) {
                var target = e.target;
                if (target && target.closest && target.closest('input, textarea, select, button, .s4t-custom-dropdown')) {
                    e.preventDefault();
                    if (e.originalEvent && e.originalEvent.stopPropagation) {
                        e.originalEvent.stopPropagation();
                    }
                    th.attr('draggable', 'false');
                    return false;
                }
                if (th.attr('draggable') !== 'true') {
                    e.preventDefault();
                    return false;
                }
                isDragging = true;
                draggedIdx = idx;
                dialog.addClass('s4t-is-dragging-col');
                if (window.requestAnimationFrame) {
                    window.requestAnimationFrame(function () {
                        th.addClass('s4t-col-dragging');
                    });
                } else {
                    setTimeout(function () {
                        th.addClass('s4t-col-dragging');
                    }, 0);
                }
                if (e.originalEvent && e.originalEvent.dataTransfer) {
                    e.originalEvent.dataTransfer.setData('text/plain', String(idx));
                    e.originalEvent.dataTransfer.setData('text/col-idx', String(idx));
                    e.originalEvent.dataTransfer.effectAllowed = 'move';
                }
            });

            th.on('dragend', function () {
                draggedIdx = null;
                isDragging = false;
                dialog.removeClass('s4t-is-dragging-col');
                th.attr('draggable', 'false');
                dialog.find('.s4t-sheet-th, .s4t-sheet-th-add').removeClass('s4t-col-dragging s4t-col-dragover s4t-col-drop-before s4t-col-drop-after');
            });

            th.on('dragenter dragover', function (e) {
                e.preventDefault();
                if (draggedIdx === null) return false;
                if (e.originalEvent && e.originalEvent.dataTransfer) {
                    e.originalEvent.dataTransfer.dropEffect = 'move';
                }

                var rect = this.getBoundingClientRect();
                var clientX = (e.clientX !== undefined && e.clientX !== 0) ? e.clientX : (e.originalEvent && e.originalEvent.clientX ? e.originalEvent.clientX : 0);
                var relX = clientX - rect.left;
                var isAfter = relX > (rect.width / 2);

                dialog.find('.s4t-sheet-th, .s4t-sheet-th-add').removeClass('s4t-col-drop-before s4t-col-drop-after');

                $(this).addClass('s4t-col-dragover');
                if (isAfter) {
                    $(this).addClass('s4t-col-drop-after');
                } else {
                    $(this).addClass('s4t-col-drop-before');
                }
                return false;
            });

            th.on('dragleave', function (e) {
                var rect = this.getBoundingClientRect();
                var oe = e.originalEvent;
                if (oe && (oe.clientX < rect.left || oe.clientX >= rect.right || oe.clientY < rect.top || oe.clientY >= rect.bottom)) {
                    $(this).removeClass('s4t-col-dragover s4t-col-drop-before s4t-col-drop-after');
                }
            });

            th.on('drop', function (e) {
                e.preventDefault();
                if (e.originalEvent && e.originalEvent.stopPropagation) {
                    e.originalEvent.stopPropagation();
                }
                var isAfter = $(this).hasClass('s4t-col-drop-after');
                dialog.removeClass('s4t-is-dragging-col');
                dialog.find('.s4t-sheet-th, .s4t-sheet-th-add').removeClass('s4t-col-dragover s4t-col-dragging s4t-col-drop-before s4t-col-drop-after');
                th.attr('draggable', 'false');

                var fromIdx = draggedIdx;
                if ((fromIdx === null || isNaN(fromIdx)) && e.originalEvent && e.originalEvent.dataTransfer) {
                    var dt = e.originalEvent.dataTransfer.getData('text/col-idx') || e.originalEvent.dataTransfer.getData('text/plain');
                    if (dt !== '') fromIdx = parseInt(dt, 10);
                }
                var targetTh = $(this).closest('.s4t-sheet-th');
                var targetIdx = (targetTh.length && targetTh.attr('data-col-idx') !== undefined) ? parseInt(targetTh.attr('data-col-idx'), 10) : idx;

                if (fromIdx !== null && !isNaN(fromIdx) && targetIdx !== null && !isNaN(targetIdx) && fromIdx >= 0 && targetIdx >= 0 && fromIdx < state.columns.length && targetIdx < state.columns.length) {
                    var toIdx = targetIdx;
                    if (fromIdx < targetIdx) {
                        toIdx = isAfter ? targetIdx : (targetIdx - 1);
                    } else if (fromIdx > targetIdx) {
                        toIdx = isAfter ? (targetIdx + 1) : targetIdx;
                    }

                    if (fromIdx !== toIdx && toIdx >= 0 && toIdx < state.columns.length) {
                        var movedCol = state.columns.splice(fromIdx, 1)[0];
                        state.columns.splice(toIdx, 0, movedCol);
                        state.previewDirty = true;
                        saveConfig();
                        renderSheetTableContent();
                        updateColumnsCountBadge();
                        updateActionButtonsState();
                    }
                }
                draggedIdx = null;
                isDragging = false;
                return false;
            });
        }

        function renderExclusionsTab(container) {
            container.empty();

            var header = $('<div class="s4t-export-att-header s4t-export-att-col">');
            header.append([
                '<div class="s4t-export-att-column-heading">',
                '  <div class="s4t-export-att-heading-title"><h4>Arrange rows</h4></div>',
                '  <button type="button" class="s4t-btn s4t-btn-subtle s4t-btn-back-to-sheet" id="s4t-btn-back-to-sheet" data-tooltip="Return to Sheet"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="19" y1="12" x2="5" y2="12"></line><polyline points="12 19 5 12 12 5"></polyline></svg><span>Back to Sheet</span></button>',
                '</div>',
                '<div class="s4t-export-att-sort-box">',
                '  <label class="s4t-export-att-check s4t-export-separator-toggle" data-tooltip="Insert an empty line break row between groups (e.g. per developer or list)">',
                '    <span class="s4t-export-att-tile" aria-hidden="true">' + EXPORT_ICONS.gap + '</span>',
                '    <input type="checkbox" id="s4t-toggle-separator"' + (state.insertSeparatorRow ? ' checked' : '') + '>',
                '    <span>Line break between groups</span>',
                '  </label>',
                '  <h4 id="s4t-sort-title">Sort Rows By:</h4>',
                '  <div class="s4t-export-sort-options" role="radiogroup" aria-labelledby="s4t-sort-title"></div>',
                '</div>'
            ].join(''));
            SORT_OPTIONS.forEach(function (option) {
                $('<label class="s4t-export-att-check s4t-export-sort-option">').append(
                    $('<span class="s4t-export-att-tile" aria-hidden="true">').html(option[2]),
                    $('<input type="radio" name="s4t-sort-rows">').val(option[0]).prop('checked', state.sortBy === option[0]),
                    $('<span>').text(option[1])
                ).appendTo(header.find('.s4t-export-sort-options'));
            });
            header.find('[name="s4t-sort-rows"]').on('change', function () {
                state.sortBy = this.value;
                onExclusionsChanged();
            });

            header.find('#s4t-toggle-separator').on('change', function () {
                state.insertSeparatorRow = this.checked;
                state.previewDirty = true;
                saveConfig();
                if (state.previewVisible) renderSheetTableBody();
            });

            // Columns Grid modeled strictly after Attention panel (.s4t-export-att-columns)
            var columnsGrid = $('<div class="s4t-export-att-columns">').append(header);

            var attInfoSvg = '<svg class="s4t-att-info-svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>';
            function makeAttInfoIcon(label, tooltip) {
                return $('<span class="s4t-att-info-icon" tabindex="0" role="button" aria-label="' + s4tEscapeHtml(label) + '" data-tooltip="' + s4tEscapeHtml(tooltip) + '"></span>').append(attInfoSvg);
            }

            header.find('.s4t-export-att-heading-title').append(makeAttInfoIcon('Arrange rows details', 'Choose the order of the rows, and how groups are separated in the sheet.'));

            // 1. Members Column (Column 1)
            var membersCol = $('<div class="s4t-export-att-col">');
            var membersHead = $('<div class="s4t-export-att-column-heading">').append(
                $('<div class="s4t-export-att-heading-title">').append(
                    $('<h4>').text('Members'),
                    makeAttInfoIcon('Members details', 'Match any selected member. All members are included by default.')
                ),
                $('<div class="s4t-export-att-list-groups s4t-export-att-member-group">')
            );
            membersCol.append(membersHead);

            var allMemberIds = ['__unassigned__'].concat((state.boardData.members || []).map(function (m) { return m.id; }));

            function updateMemberGroupToggle() {
                var includedCount = allMemberIds.filter(function (id) { return !state.excludedMemberIds.has(id); }).length;
                var input = membersHead.find('[data-member-group="all"]')[0];
                if (input) {
                    input.checked = allMemberIds.length > 0 && includedCount === allMemberIds.length;
                    input.indeterminate = includedCount > 0 && includedCount < allMemberIds.length;
                    input.disabled = allMemberIds.length === 0;
                }
            }

            var allMembersInput = $('<input type="checkbox" data-member-group="all" aria-label="All members">');
            allMembersInput.on('change', function () {
                var isChecked = this.checked;
                if (isChecked) {
                    state.excludedMemberIds.clear();
                } else {
                    allMemberIds.forEach(function (id) {
                        state.excludedMemberIds.add(id);
                    });
                }
                membersScroll.find('[data-member-toggle]').each(function () {
                    this.checked = isChecked;
                });
                updateMemberGroupToggle();
                renderExcludeLists();
                onExclusionsChanged();
            });

            membersHead.find('.s4t-export-att-member-group').append(
                $('<label class="s4t-export-att-group-toggle" data-tooltip="All members (' + allMemberIds.length + ')">')
                    .append(allMembersInput, $('<span aria-hidden="true">').text('All'))
                    .on('mousedown pointerdown', function () { $(this).addClass('s4t-tooltip-dismissed'); })
                    .on('mouseleave focusout', function () { $(this).removeClass('s4t-tooltip-dismissed'); })
            );

            var membersScroll = $('<div class="s4t-export-att-members">');
            var unassignedOpt = $('<label class="s4t-export-att-option">');
            var unassignedIncluded = !state.excludedMemberIds.has('__unassigned__');
            var unassignedChk = $('<input type="checkbox" data-member-toggle="__unassigned__"' + (unassignedIncluded ? ' checked' : '') + '>');
            unassignedChk.on('change', function () {
                if (this.checked) state.excludedMemberIds.delete('__unassigned__');
                else state.excludedMemberIds.add('__unassigned__');
                updateMemberGroupToggle();
                renderExcludeLists();
                onExclusionsChanged();
            });
            unassignedOpt.append(unassignedChk, memberFace(null), $('<span>').text('Unassigned cards'));

            // Same order as Attention filters: A to Z, then the cards without a member.
            (state.boardData.members || []).slice().sort(function (a, b) {
                return (a.fullName || a.username || '').localeCompare(b.fullName || b.username || '');
            }).forEach(function (m) {
                var isIncluded = !state.excludedMemberIds.has(m.id);
                var opt2 = $('<label class="s4t-export-att-option">');
                var chk2 = $('<input type="checkbox" data-member-toggle="' + s4tEscapeHtml(m.id) + '"' + (isIncluded ? ' checked' : '') + '>');
                chk2.on('change', function () {
                    if (this.checked) state.excludedMemberIds.delete(m.id);
                    else state.excludedMemberIds.add(m.id);
                    updateMemberGroupToggle();
                    renderExcludeLists();
                    onExclusionsChanged();
                });
                opt2.append(chk2, memberFace(m), $('<span>').text(m.fullName || m.username));
                membersScroll.append(opt2);
            });
            membersScroll.append(unassignedOpt);
            membersCol.append(membersScroll);
            updateMemberGroupToggle();
            columnsGrid.append(membersCol);

            // 2. Exclude lists Column (Column 2 - modeled after Attention filters 3rd column)
            var listsCol = $('<div class="s4t-export-att-col">');
            var listsHead = $('<div class="s4t-export-att-column-heading">').append(
                $('<div class="s4t-export-att-heading-title">').append(
                    $('<h4>').text('Exclude lists'),
                    makeAttInfoIcon('Exclude lists details', 'Cards in checked lists are excluded from export.')
                ),
                $('<div class="s4t-export-att-list-groups">')
            );
            listsCol.append(listsHead);

            function getMemberLists(boardData, excludedMemberIds) {
                if (!boardData || !Array.isArray(boardData.lists)) return [];
                var allLists = boardData.lists.filter(function (l) { return !l.closed; });
                var allCards = (boardData.cards || []).filter(function (c) { return !c.closed; });
                var allMemIds = ['__unassigned__'].concat((boardData.members || []).map(function (m) { return m.id; }));
                var includedCount = allMemIds.filter(function (id) { return !excludedMemberIds.has(id); }).length;
                if (includedCount === 0) return [];
                if (!allCards.length) return allLists;

                var listIdsWithCards = new Set();
                allCards.forEach(function (card) {
                    var cardMembers = card.idMembers || [];
                    var matches = false;
                    if (cardMembers.length === 0) {
                        matches = !excludedMemberIds.has('__unassigned__');
                    } else {
                        matches = cardMembers.some(function (id) { return !excludedMemberIds.has(id); });
                    }
                    if (matches) {
                        listIdsWithCards.add(card.idList);
                    }
                });
                return allLists.filter(function (list) { return listIdsWithCards.has(list.id); });
            }

            function groupLists(group) {
                var all = getMemberLists(state.boardData, state.excludedMemberIds);
                if (group === 'all') return all;
                var pattern = group === 'todo' ? /\bto[\s-]*do\b/i : /\bnot[\s-]+sure\b/i;
                return all.filter(function (l) { return pattern.test(l.name); });
            }

            function updateListGroupToggles() {
                listsHead.find('[data-list-group]').each(function () {
                    var groupKey = this.getAttribute('data-list-group');
                    var lists = groupLists(groupKey);
                    var checked = lists.filter(function (l) { return state.excludedListIds.has(l.id); }).length;
                    this.checked = lists.length > 0 && checked === lists.length;
                    this.indeterminate = checked > 0 && checked < lists.length;
                    this.disabled = lists.length === 0;
                });
            }

            var listGroups = [
                { key: 'all', name: 'All lists' },
                { key: 'todo', name: 'All Todo lists' },
                { key: 'not-sure', name: 'All Not Sure lists' }
            ];

            function renderListGroupToggles() {
                var groupsContainer = listsHead.find('.s4t-export-att-list-groups').empty();
                listGroups.forEach(function (group) {
                    var count = groupLists(group.key).length;
                    var description = group.name + ' (' + count + ')';
                    var input = $('<input type="checkbox">').attr({ 'data-list-group': group.key, 'aria-label': description });
                    input.on('change', function () {
                        var ids = groupLists(group.key).map(function (l) { return l.id; });
                        var isChecked = this.checked;
                        ids.forEach(function (id) {
                            if (isChecked) state.excludedListIds.add(id);
                            else state.excludedListIds.delete(id);
                        });
                        if (group.key === 'not-sure') {
                            state.excludeNotSure = isChecked;
                        }
                        listsScroll.find('[data-exclude-list]').each(function () {
                            this.checked = state.excludedListIds.has(this.getAttribute('data-exclude-list'));
                        });
                        updateListGroupToggles();
                        onExclusionsChanged();
                    });
                    var toggleLabel = $('<label class="s4t-export-att-group-toggle">')
                        .attr('data-tooltip', description)
                        .append(input, $('<span aria-hidden="true">').text({ all: 'All', todo: 'Todo', 'not-sure': 'Not Sure' }[group.key]))
                        .on('mousedown pointerdown', function () { $(this).addClass('s4t-tooltip-dismissed'); })
                        .on('mouseleave focusout', function () { $(this).removeClass('s4t-tooltip-dismissed'); });
                    groupsContainer.append(toggleLabel);
                });
                updateListGroupToggles();
            }

            var listsScroll = $('<div class="s4t-export-att-lists">');

            function renderExcludeLists() {
                var availableLists = getMemberLists(state.boardData, state.excludedMemberIds);
                var allMemIds = ['__unassigned__'].concat((state.boardData.members || []).map(function (m) { return m.id; }));
                var includedCount = allMemIds.filter(function (id) { return !state.excludedMemberIds.has(id); }).length;
                listsScroll.empty();

                if (includedCount === 0) {
                    listsScroll.append($('<p class="s4t-export-att-note" role="status">').text('NOTE: - No members selected. Select a member to see available lists.'));
                } else if (!availableLists.length) {
                    listsScroll.append($('<p class="s4t-export-att-note" role="status">').text('No lists found for the selected members.'));
                } else {
                    availableLists.forEach(function (l) {
                        var isExcluded = state.excludedListIds.has(l.id);
                        var opt = $('<label class="s4t-export-att-option">');
                        var chk = $('<input type="checkbox" data-exclude-list="' + s4tEscapeHtml(l.id) + '"' + (isExcluded ? ' checked' : '') + '>');
                        chk.on('change', function () {
                            if (this.checked) state.excludedListIds.add(l.id);
                            else state.excludedListIds.delete(l.id);
                            updateListGroupToggles();
                            onExclusionsChanged();
                        });
                        opt.append(chk, $('<span>').text(l.name));
                        listsScroll.append(opt);
                    });
                }
                renderListGroupToggles();
            }

            listsCol.append(listsScroll);
            renderExcludeLists();
            columnsGrid.append(listsCol);

            // 3. Labels Column (Column 3)
            var labelsCol = $('<div class="s4t-export-att-col">');
            var labelsHead = $('<div class="s4t-export-att-column-heading">').append(
                $('<div class="s4t-export-att-heading-title">').append(
                    $('<h4>').text('Labels'),
                    makeAttInfoIcon('Labels details', 'Match any selected label. All labels and unlabeled cards are included by default.')
                ),
                $('<div class="s4t-export-att-list-groups s4t-export-att-label-group">')
            );
            labelsCol.append(labelsHead);

            var allLabelKeys = ['__unlabeled__'].concat((state.boardData.labels || []).map(function (lb) { return lb.id || lb.name; }));

            function updateLabelGroupToggle() {
                var includedCount = allLabelKeys.filter(function (k) { return !state.excludedLabelIds.has(k); }).length;
                var input = labelsHead.find('[data-label-group="all"]')[0];
                if (input) {
                    input.checked = allLabelKeys.length > 0 && includedCount === allLabelKeys.length;
                    input.indeterminate = includedCount > 0 && includedCount < allLabelKeys.length;
                    input.disabled = allLabelKeys.length === 0;
                }
            }

            var allLabelsInput = $('<input type="checkbox" data-label-group="all" aria-label="All labels">');
            allLabelsInput.on('change', function () {
                var isChecked = this.checked;
                if (isChecked) {
                    state.excludedLabelIds.clear();
                } else {
                    allLabelKeys.forEach(function (k) {
                        state.excludedLabelIds.add(k);
                    });
                }
                labelsScroll.find('[data-label-toggle]').each(function () {
                    this.checked = isChecked;
                });
                updateLabelGroupToggle();
                onExclusionsChanged();
            });

            labelsHead.find('.s4t-export-att-label-group').append(
                $('<label class="s4t-export-att-group-toggle" data-tooltip="All labels (' + allLabelKeys.length + ')">')
                    .append(allLabelsInput, $('<span aria-hidden="true">').text('All'))
                    .on('mousedown pointerdown', function () { $(this).addClass('s4t-tooltip-dismissed'); })
                    .on('mouseleave focusout', function () { $(this).removeClass('s4t-tooltip-dismissed'); })
            );

            var labelsScroll = $('<div class="s4t-export-att-labels">');
            var unlabeledOpt = $('<label class="s4t-export-att-option">');
            var unlabeledIncluded = !state.excludedLabelIds.has('__unlabeled__');
            var unlabeledChk = $('<input type="checkbox" data-label-toggle="__unlabeled__"' + (unlabeledIncluded ? ' checked' : '') + '>');
            unlabeledChk.on('change', function () {
                if (this.checked) state.excludedLabelIds.delete('__unlabeled__');
                else state.excludedLabelIds.add('__unlabeled__');
                updateLabelGroupToggle();
                onExclusionsChanged();
            });
            var unlabeledDot = $('<span class="s4t-export-att-label-dot s4t-label-dot-none" aria-hidden="true">');
            unlabeledOpt.append(unlabeledChk, unlabeledDot, $('<span>').text('No labels'));

            (state.boardData.labels || []).slice().sort(function (a, b) {
                return (a.name || a.color || '').localeCompare(b.name || b.color || '');
            }).forEach(function (lb) {
                var key = lb.id || lb.name;
                var isIncluded = !state.excludedLabelIds.has(key);
                var opt3 = $('<label class="s4t-export-att-option">');
                var chk3 = $('<input type="checkbox" data-label-toggle="' + s4tEscapeHtml(key) + '"' + (isIncluded ? ' checked' : '') + '>');
                chk3.on('change', function () {
                    if (this.checked) state.excludedLabelIds.delete(key);
                    else state.excludedLabelIds.add(key);
                    updateLabelGroupToggle();
                    onExclusionsChanged();
                });
                var dot = $('<span class="s4t-export-att-label-dot" aria-hidden="true">').css('background-color', labelColor(lb));
                var labelName = lb.name || (lb.color ? lb.color.replace(/_/g, ' ') + ' (unnamed)' : 'Unnamed label');
                opt3.append(chk3, dot, $('<span>').text(labelName));
                labelsScroll.append(opt3);
            });
            labelsScroll.append(unlabeledOpt);
            labelsCol.append(labelsScroll);
            updateLabelGroupToggle();
            columnsGrid.append(labelsCol);

            container.append(columnsGrid);
        }

        function onExclusionsChanged() {
            updateFilteredCards();
            state.previewDirty = true;
            renderDirtyIndicator();
        }

        function renderFooter() {
            dialog.find('.s4t-export-footer').remove();
            var footer = $('<footer class="s4t-export-footer">');

            footer.append([
                '<div class="s4t-export-footer-left">',
                '  <span class="s4t-sheet-col-count-badge" id="s4t-sheet-col-count"></span>',
                '</div>',
                '<div class="s4t-export-footer-status" id="s4t-export-toast" hidden></div>',
                '<div class="s4t-export-footer-buttons">',
                '  <div class="s4t-split-download-group">',
                '    <button type="button" class="s4t-btn s4t-btn-primary" id="s4t-btn-main-download">📊 Download Excel (.xlsx)</button>',
                '    <button type="button" class="s4t-btn s4t-btn-primary s4t-split-arrow" id="s4t-btn-format-toggle" data-tooltip="Select format (Excel / CSV)" aria-label="Select format" aria-haspopup="true" aria-expanded="false">▾</button>',
                '    <div class="s4t-split-menu" id="s4t-format-menu" role="menu" hidden>',
                '      <button type="button" class="s4t-split-item" data-fmt="excel" role="menuitem">📊 Excel Spreadsheet (.xlsx)</button>',
                '      <button type="button" class="s4t-split-item" data-fmt="legacy_xls" role="menuitem">📊 Excel Legacy (.xls)</button>',
                '      <button type="button" class="s4t-split-item" data-fmt="csv" role="menuitem">📄 CSV File (.csv)</button>',
                '    </div>',
                '  </div>',
                '</div>'
            ].join(''));

            dialog.append(footer);
            updateColumnsCountBadge();
            bindFooterEvents();
            updateActionButtonsState();
        }

        function bindFooterEvents() {
            function pulseButton($btn) {
                $btn.addClass('s4t-metric-copied');
                setTimeout(function () {
                    $btn.removeClass('s4t-metric-copied');
                }, 1500);
            }

            var exportOpts = function () {
                return {
                    insertSeparatorRow: !!state.insertSeparatorRow,
                    sortBy: state.sortBy,
                    editedCells: state.editedCells || {}
                };
            };

            // Toggle format menu (click, hover, and mousedown)
            var splitGroup = dialog.find('.s4t-split-download-group');
            var formatToggle = dialog.find('#s4t-btn-format-toggle');
            var formatMenu = dialog.find('#s4t-format-menu');

            var splitHoverTimer;
            splitGroup.on('mouseenter', function () {
                if (hasValidationErrors()) {
                    formatMenu.prop('hidden', true);
                    return;
                }
                clearTimeout(splitHoverTimer);
                formatMenu.prop('hidden', false);
                formatToggle.attr('aria-expanded', 'true');
            }).on('mouseleave', function () {
                splitHoverTimer = setTimeout(function () {
                    formatMenu.prop('hidden', true);
                    formatToggle.attr('aria-expanded', 'false');
                }, 150);
            });

            formatToggle.on('mousedown', function (e) {
                e.preventDefault();
            });

            formatToggle.on('click', function (e) {
                e.stopPropagation();
                if (hasValidationErrors()) {
                    dialog.find('.s4t-input-required-error:first').focus();
                    showToast('⚠️ Required: Please fill in custom options before choosing export format.');
                    return;
                }
                formatMenu.prop('hidden', false);
                $(this).attr('aria-expanded', 'true');
            });

            $(document).off('click.s4tFormatMenuClose').on('click.s4tFormatMenuClose', function () {
                formatMenu.prop('hidden', true);
                formatToggle.attr('aria-expanded', 'false');
            });

            function hasCustomDtypeColumns() {
                return s4tHasCustomDtypeColumns(state.columns);
            }

            function showCsvWarningModal(onConfirm, onCancel) {
                dialog.find('#s4t-csv-warning-popup').remove();

                var $overlay = $('<div class="s4t-csv-warning-backdrop" id="s4t-csv-warning-popup" role="dialog" aria-modal="true" aria-labelledby="s4t-csv-warning-title">');
                var $card = $('<div class="s4t-csv-warning-card">');

                var $header = $('<div class="s4t-csv-warning-header">');
                $header.append($('<span class="s4t-csv-warning-icon">⚠️</span>'));
                $header.append($('<span class="s4t-csv-warning-title" id="s4t-csv-warning-title">CSV Format Notice</span>'));

                var $body = $('<div class="s4t-csv-warning-body">')
                    .html('In case of CSV, interactive dropdown selectors and custom options are not supported in spreadsheet applications (CSV is plain text only).<br><br><strong>Are you sure you want to proceed with CSV?</strong>');

                var $actions = $('<div class="s4t-csv-warning-actions">');
                var $btnCancel = $('<button type="button" class="s4t-btn s4t-csv-warning-btn-cancel">Cancel</button>');
                var $btnConfirm = $('<button type="button" class="s4t-btn s4t-csv-warning-btn-confirm">Yes, Proceed with CSV</button>');

                function closeWarning() {
                    $overlay.remove();
                    $(document).off('keydown.s4tcsvwarn');
                }

                $btnCancel.on('click', function () {
                    closeWarning();
                    if (typeof onCancel === 'function') onCancel();
                });

                $btnConfirm.on('click', function () {
                    closeWarning();
                    if (typeof onConfirm === 'function') onConfirm();
                });

                $(document).on('keydown.s4tcsvwarn', function (e) {
                    if (e.key === 'Escape') {
                        closeWarning();
                        if (typeof onCancel === 'function') onCancel();
                    }
                });

                $actions.append($btnCancel, $btnConfirm);
                $card.append($header, $body, $actions);
                $overlay.append($card);
                dialog.append($overlay);
                $btnConfirm.focus();
            }

            // Format selection
            dialog.find('.s4t-split-item').on('mousedown', function (e) {
                e.preventDefault();
            });
            dialog.find('.s4t-split-item').on('click', function () {
                var valErr = getFirstValidationError();
                if (valErr) {
                    dialog.find('.s4t-input-required-error:first').focus();
                    if (valErr.type === 'missing_po') {
                        showToast('⚠️ Required: Please fill in Product Owner options before choosing export format.');
                    } else if (valErr.type === 'missing_cs') {
                        showToast('⚠️ Required: Please fill in CS Owner options before choosing export format.');
                    } else {
                        showToast('⚠️ Required: Please fill in custom options before choosing export format.');
                    }
                    return;
                }
                var fmt = $(this).attr('data-fmt');
                dialog.find('#s4t-format-menu').prop('hidden', true);
                dialog.find('#s4t-btn-format-toggle').attr('aria-expanded', 'false');

                function applyFormat(selectedFmt) {
                    state.selectedFormat = selectedFmt;
                    if (selectedFmt === 'csv') {
                        dialog.find('#s4t-btn-main-download').text('📄 Download CSV (.csv)');
                    } else if (selectedFmt === 'legacy_xls') {
                        dialog.find('#s4t-btn-main-download').text('📊 Download Excel (.xls)');
                    } else {
                        dialog.find('#s4t-btn-main-download').text('📊 Download Excel (.xlsx)');
                    }
                }

                if (fmt === 'csv' && hasCustomDtypeColumns()) {
                    showCsvWarningModal(
                        function () {
                            state.csvWarningConfirmed = true;
                            applyFormat('csv');
                        },
                        function () {
                            // User cancelled, keep existing format
                        }
                    );
                } else {
                    state.csvWarningConfirmed = false;
                    applyFormat(fmt);
                }
            });

            // Main download button click
            dialog.find('#s4t-btn-main-download').on('click', function () {
                var valErr = getFirstValidationError();
                if (valErr) {
                    dialog.find('.s4t-input-required-error:first').focus();
                    if (valErr.type === 'missing_po') {
                        showToast('⚠️ Required: Please fill in Product Owner options before downloading file.');
                    } else if (valErr.type === 'missing_cs') {
                        showToast('⚠️ Required: Please fill in CS Owner options before downloading file.');
                    } else {
                        showToast('⚠️ Required: Please fill in custom options before downloading file.');
                    }
                    return;
                }
                updateFilteredCards();
                if (!state.filteredCards.length) {
                    showToast('No cards to export with current exclusions.');
                    return;
                }

                function doDownload() {
                    var $btn = dialog.find('#s4t-btn-main-download');
                    pulseButton($btn);
                    var safeBase = (boardName.replace(/[^a-z0-9_-]/gi, '_').toLowerCase() || 'board') + '_cards';
                    if (state.selectedFormat === 'csv') {
                        var csv = s4tBuildExportCsv(state.columns, state.filteredCards, state.lookup, exportOpts());
                        triggerDownload(csv, safeBase + '.csv', 'text/csv;charset=utf-8;');
                        showToast('✓ Downloaded ' + state.filteredCards.length + ' cards as CSV (.csv)!');
                    } else if (state.selectedFormat === 'legacy_xls') {
                        var excel = s4tBuildExportExcel(state.columns, state.filteredCards, state.lookup, boardName, exportOpts());
                        triggerDownload(excel, safeBase + '.xls', 'application/ms-excel');
                        showToast('✓ Downloaded ' + state.filteredCards.length + ' cards as Excel (.xls)!');
                    } else {
                        var xlsx = s4tBuildExportXlsx(state.columns, state.filteredCards, state.lookup, boardName, exportOpts());
                        triggerDownload(xlsx, safeBase + '.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
                        showToast('✓ Downloaded ' + state.filteredCards.length + ' cards as Excel (.xlsx)!');
                    }
                }

                if (state.selectedFormat === 'csv' && hasCustomDtypeColumns() && !state.csvWarningConfirmed) {
                    showCsvWarningModal(function () {
                        state.csvWarningConfirmed = true;
                        doDownload();
                    });
                    return;
                }

                doDownload();
            });
        }

        function showToast(msg) {
            var toast = dialog.find('#s4t-export-toast');
            toast.text(msg).prop('hidden', false).addClass('s4t-metric-toast-success');
            clearTimeout(showToast.timer);
            showToast.timer = setTimeout(function () {
                toast.removeClass('s4t-metric-toast-success');
                setTimeout(function () {
                    toast.prop('hidden', true);
                }, 200);
            }, 3000);
        }

        function triggerDownload(content, filename, mimeType) {
            var blob = new Blob([content], { type: mimeType });
            var url = (window.URL || window.webkitURL).createObjectURL(blob);
            var a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            setTimeout(function () {
                document.body.removeChild(a);
                (window.URL || window.webkitURL).revokeObjectURL(url);
            }, 500);
        }

        function fallbackCopy(text) {
            var ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            try {
                document.execCommand('copy');
                showToast('✓ Copied ' + state.filteredCards.length + ' cards! Press Ctrl+V in your Google Sheet.');
            } catch (_) {
                showToast('Could not copy to clipboard automatically.');
            }
            document.body.removeChild(ta);
        }

        // Setup Window Focus Sync: Re-sync dot labels when switching back to tab/window
        $(window).off('focus.s4tExportSync').on('focus.s4tExportSync', function () {
            if (!dialog.is(':visible')) return;
            var currentDotLabels = s4tGetDotLabels(state.boardData);
            var currentDotStr = currentDotLabels.join(', ');
            var changed = false;
            state.columns.forEach(function (c) {
                if (c.source === 'product_owner' || (c.header && c.header.trim().toLowerCase() === 'product owner') || c.id === 'c_po_owner') {
                    if (currentDotStr && c.customOptions !== currentDotStr) {
                        c.customOptions = currentDotStr;
                        changed = true;
                    }
                }
            });
            if (changed) {
                saveConfig();
                renderSheetTableContent();
                updateActionButtonsState();
            }
            if (typeof fetchBoardData === 'function' && boardShortLink) {
                fetchBoardData(boardShortLink, true, function (err, freshData) {
                    if (!err && freshData) {
                        setupLookup(freshData);
                    }
                });
            }
        });

        // Fetch Board Data
        if (state.boardData) {
            setupLookup(state.boardData);
            if (typeof fetchBoardData === 'function' && boardShortLink) {
                fetchBoardData(boardShortLink, true, function (err, freshData) {
                    if (!err && freshData) {
                        setupLookup(freshData);
                    }
                });
            }
        } else if (typeof fetchBoardData === 'function') {
            fetchBoardData(boardShortLink, true, function (err, data) {
                if (err || !data) {
                    dialog.find('.s4t-export-body').html(
                        '<div class="s4t-export-error">Failed to load board data: ' + s4tEscapeHtml(err ? err.message : 'Unknown error') + '</div>'
                    );
                } else {
                    setupLookup(data);
                }
            });
        } else {
            dialog.find('.s4t-export-body').html(
                '<div class="s4t-export-error">Board fetcher is not available in the current environment.</div>'
            );
        }
    }

    return {
        s4tOpenCardExport: s4tOpenCardExport,
        s4tCloseCardExport: s4tCloseCardExport,
        DEFAULT_COLUMNS: DEFAULT_COLUMNS,
        s4tGetDefaultColumns: function () { return JSON.parse(JSON.stringify(DEFAULT_COLUMNS)); },
        s4tExportCardFields: FIELD_DEFINITIONS,
        s4tExtractFieldValue: s4tExtractFieldValue,
        s4tGetEffectiveCellValue: s4tGetEffectiveCellValue,
        s4tBuildExportCsv: s4tBuildExportCsv,
        s4tBuildExportExcel: s4tBuildExportExcel,
        s4tBuildExportXlsx: s4tBuildExportXlsx,
        s4tBuildExportTsv: s4tBuildExportTsv,
        s4tFilterAndSortCards: s4tFilterAndSortCards,
        s4tParseCustomOptions: s4tParseCustomOptions,
        s4tGetDotLabels: s4tGetDotLabels,
        s4tIsHighZoomOrResolution: s4tIsHighZoomOrResolution,
        s4tHasCustomDtypeColumns: s4tHasCustomDtypeColumns
    };
}));
