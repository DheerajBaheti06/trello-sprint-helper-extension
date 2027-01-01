/* Quick Peek Out: Hover preview for card scope, checklists, and required comments.
 * Non-destructive and read-only.
 */
var s4tCardPeek = (function () {
    var popover = null;
    var backdrop = null;
    var activeCard = null;
    var activeShortLink = null;
    var shownHtml = null; // What the open popup shows, so the same data is not drawn twice
    var hoverTimer = null;
    var closeTimer = null;
    var mountTimer = null;
    var peekCache = new Map();
    var CACHE_FRESH_MS = 3000; // Consider cache completely fresh for 3s
    var lastModalShortLink = null;

    function invalidateCache(shortLink) {
        if (shortLink) {
            peekCache.delete(shortLink);
        } else {
            peekCache.clear();
        }
    }

    var POPOVER_WIDTH = 440;
    var POPOVER_HEIGHT = 480; // Tallest it can get; keep in step with .s4t-card-peek-body in sprint-helper.css
    var HOVER_DELAY = 200; // Smooth intent buffer to avoid flickering
    var CLOSE_DELAY = 220; // Grace buffer to move between card and popover

    function isEnabled() {
        return typeof s4tPreferences === 'undefined' || s4tPreferences.enabled('cardPeek');
    }

    function escapeHtml(str) {
        if (typeof s4tEscapeHtml === 'function') return s4tEscapeHtml(str);
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatBullets(text) {
        if (!text || typeof text !== 'string') return '';
        var lines = text.split(/\r?\n/);
        var formatted = lines.map(function (line) {
            return line.replace(/^(\s*)[-*+]\s+/, '$1• ');
        });
        return formatted.join('\n');
    }

    /* Description as Trello shows it.
     * The Trello API returns the Markdown source: Trello puts a backslash before
     * symbols that are plain text (\*), adds titles to links, and so on. The source
     * is read once into blocks, and both the preview and the copied text come from
     * those blocks, so they always say the same thing as the card.
     */
    var ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
    var EMOJI = { smile: '😄', smiley: '😃', grinning: '😀', slightly_smiling_face: '🙂', slight_smile: '🙂', wink: '😉', joy: '😂', thinking: '🤔', thinking_face: '🤔', cry: '😢', heart: '❤️', thumbsup: '👍', '+1': '👍', thumbsdown: '👎', '-1': '👎', clap: '👏', pray: '🙏', wave: '👋', muscle: '💪', ok_hand: '👌', eyes: '👀', point_right: '👉', point_down: '👇', raised_hands: '🙌', tada: '🎉', fire: '🔥', rocket: '🚀', star: '⭐', sparkles: '✨', bulb: '💡', zap: '⚡', bug: '🐛', lock: '🔒', key: '🔑', link: '🔗', pushpin: '📌', memo: '📝', calendar: '📅', chart_with_upwards_trend: '📈', bell: '🔔', hourglass: '⌛', warning: '⚠️', white_check_mark: '✅', check_mark: '✔️', heavy_check_mark: '✔️', ballot_box_with_check: '☑️', x: '❌', no_entry: '⛔', question: '❓', exclamation: '❗', information_source: 'ℹ️', red_circle: '🔴', green_circle: '🟢', yellow_circle: '🟡', large_blue_circle: '🔵', arrow_right: '➡️' };
    var ESCAPE_OR_ENTITY = /\\([!-\/:-@\[-`{-~])|&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([A-Za-z][A-Za-z0-9]*));/g;

    // The browser knows all the other names, such as &eacute;
    function namedEntity(name, whole) {
        if (Object.prototype.hasOwnProperty.call(ENTITIES, name)) return ENTITIES[name];
        if (typeof document === 'undefined') return whole;
        var field = document.createElement('textarea');
        field.innerHTML = whole;
        return field.value || whole;
    }

    function unescapeMarkdown(text) {
        return text.replace(ESCAPE_OR_ENTITY, function (whole, symbol, decimal, hex, name) {
            if (symbol) return symbol;
            if (name) return namedEntity(name, whole);
            var code = decimal ? parseInt(decimal, 10) : parseInt(hex, 16);
            return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : '\ufffd';
        });
    }

    // Only web, mail and phone links are clickable; null keeps the text without a link.
    function safeHref(url) {
        if (/^(?:https?:\/\/|mailto:|tel:)/i.test(url)) return url;
        if (/^www\./i.test(url)) return 'http://' + url;
        return null;
    }

    function isWordless(char) { return !char || /\s/.test(char); }
    function isPunctuation(char) { return !!char && /[\p{P}\p{S}]/u.test(char); }

    // Pairs up * _ ~~ markers from nodes[from] on. A marker without a partner stays as typed.
    function pairMarkers(nodes, from) {
        for (var i = from; i < nodes.length; i++) {
            var closer = nodes[i];
            if (closer.type !== 'marker' || !closer.closes) continue;
            for (var j = i - 1; j >= from && closer.count > 0; j--) {
                var opener = nodes[j];
                if (opener.type !== 'marker' || opener.symbol !== closer.symbol || !opener.opens || !opener.count) continue;
                if (closer.symbol === '~') {
                    if (opener.count < 2 || closer.count < 2) continue;
                } else if ((opener.closes || closer.opens) && (opener.size + closer.size) % 3 === 0 && (opener.size % 3 || closer.size % 3)) {
                    continue;
                }
                var used = opener.count >= 2 && closer.count >= 2 ? 2 : 1;
                var inner = nodes.splice(j + 1, i - j - 1);
                nodes.splice(j + 1, 0, { type: closer.symbol === '~' ? 'del' : used === 2 ? 'strong' : 'em', children: inner });
                opener.count -= used;
                closer.count -= used;
                i = j + 2;
                j++; // The same opener may still have markers left.
            }
        }
        return nodes;
    }

    function trimLineEnd(text) {
        var end = text.length;
        while (text[end - 1] === ' ' || text[end - 1] === '\t') end--;
        return text.slice(0, end);
    }

    // Reads "(address "title")" after a link text; null when it is not a link.
    function readLinkTarget(source, at) {
        if (source[at] !== '(') return null;
        var end = at + 1, url, match;
        while (/\s/.test(source[end] || '')) end++;
        if (source[end] === '<') {
            match = /^<((?:\\.|[^<>\\\n])*)>/.exec(source.slice(end));
            if (!match) return null;
            url = match[1];
            end += match[0].length;
        } else {
            // The address ends at a space, or at the first bracket that it did not open.
            var from = end, depth = 0;
            for (; end < source.length && !/\s/.test(source[end]); end++) {
                if (source[end] === '\\' && !isWordless(source[end + 1])) end++;
                else if (source[end] === '(' && ++depth > 32) return null;
                else if (source[end] === ')' && depth-- === 0) break;
            }
            if (depth > 0) return null;
            url = source.slice(from, end);
        }
        match = /^(?:\s+(?:"(?:\\[^]|[^"\\])*"|'(?:\\[^]|[^'\\])*'|\((?:\\[^]|[^()\\])*\)))?\s*\)/.exec(source.slice(end));
        return match ? { url: unescapeMarkdown(url), end: end + match[0].length } : null;
    }

    function parseInline(source) {
        var nodes = [], brackets = [], at = 0;
        function text(value) {
            var last = nodes[nodes.length - 1];
            if (last && last.type === 'text') last.text += value; else nodes.push({ type: 'text', text: value });
        }
        function lineBreak() {
            var last = nodes[nodes.length - 1];
            if (last && last.type === 'text') last.text = trimLineEnd(last.text);
            nodes.push({ type: 'br' });
            while (source[at] === ' ' || source[at] === '\t') at++;
        }
        while (at < source.length) {
            var char = source[at], rest, match;
            if (char === '\n') { at++; lineBreak(); continue; }
            if (char === '\\') {
                if (source[at + 1] === '\n') { at += 2; lineBreak(); }
                else if (/[!-\/:-@\[-`{-~]/.test(source[at + 1] || '')) { text(source[at + 1]); at += 2; }
                else { text(char); at++; }
                continue;
            }
            if (char === '`') {
                var ticks = /^`+/.exec(source.slice(at))[0], from = at + ticks.length, close = -1, runs = /`+/g, run;
                runs.lastIndex = from;
                while ((run = runs.exec(source))) if (run[0].length === ticks.length) { close = run.index; break; }
                if (close < 0) { text(ticks); at = from; continue; }
                var code = source.slice(from, close).replace(/\n/g, ' ');
                if (/^ .* $/.test(code) && /[^ ]/.test(code)) code = code.slice(1, -1);
                nodes.push({ type: 'code', text: code });
                at = close + ticks.length;
                continue;
            }
            if (char === '*' || char === '_' || char === '~') {
                var size = 1;
                while (source[at + size] === char) size++;
                var before = source[at - 1], after = source[at + size];
                var left = !isWordless(after) && (!isPunctuation(after) || isWordless(before) || isPunctuation(before));
                var right = !isWordless(before) && (!isPunctuation(before) || isWordless(after) || isPunctuation(after));
                nodes.push({
                    type: 'marker', symbol: char, count: size, size: size,
                    opens: char === '_' ? left && (!right || isPunctuation(before)) : left,
                    closes: char === '_' ? right && (!left || isPunctuation(after)) : right
                });
                at += size;
                continue;
            }
            if (char === '[' || (char === '!' && source[at + 1] === '[')) {
                var isImage = char === '!';
                brackets.push({ node: nodes.length, image: isImage, active: true });
                nodes.push({ type: 'text', text: isImage ? '![' : '[' });
                nodes.push({ type: 'text', text: '' }); // The link text starts in a node of its own.
                at += isImage ? 2 : 1;
                continue;
            }
            if (char === ']') {
                var opener = brackets.pop();
                var target = opener && opener.active ? readLinkTarget(source, at + 1) : null;
                if (!target || /^\s*(?:javascript|vbscript|file|data):/i.test(target.url)) { text(char); at++; continue; }
                var label = pairMarkers(nodes.splice(opener.node).slice(1), 0);
                if (opener.image) nodes.push({ type: 'image', src: target.url, alt: inlineText(label) });
                else {
                    nodes.push({ type: 'link', href: safeHref(target.url), children: label });
                    brackets.forEach(function (other) { if (!other.image) other.active = false; });
                }
                at = target.end;
                continue;
            }
            rest = source.slice(at);
            if (char === '<' && (match = /^<((?!javascript:|vbscript:|file:|data:)[a-z][a-z0-9+.-]{1,31}:[^\s<>]*|[\w.!#$%&'*+\/=?^`{|}~-]+@[\w-]+(?:\.[\w-]+)+)>/i.exec(rest))) {
                nodes.push({ type: 'link', href: /^[\w.+-]+:/.test(match[1]) ? safeHref(match[1]) : 'mailto:' + match[1], children: [{ type: 'text', text: match[1] }] });
                at += match[0].length;
                continue;
            }
            if (/[hw]/i.test(char) && !/[\p{L}\p{N}]/u.test(source[at - 1] || '') && (match = /^(?:https?:\/\/|www\.)(?:\\[!-\/:-@\[-`{-~]|[^\s<\\])+/i.exec(rest))) {
                var address = match[0], open = [];
                for (var k = 0; k < address.length; k++) { // A closing bracket that the address did not open ends it.
                    if (address[k] === '(' || address[k] === '[') open.push(address[k]);
                    else if (address[k] === '"' || ((address[k] === ')' || address[k] === ']') && open.pop() !== (address[k] === ')' ? '(' : '['))) break;
                }
                // Punctuation after an address belongs to the sentence.
                address = address.slice(0, k).replace(/\\$/, '').replace(/(?:\\?[?!.,:;*_~'])+$/, '');
                if (/^(?:https?:\/\/|www\.)[^\/]/i.test(address)) {
                    var shown = unescapeMarkdown(address);
                    if (brackets.some(function (outer) { return outer.active; }) && /^[^\n]*?\]\(/.test(source.slice(at + address.length))) text(shown); // Already the text of a link
                    else nodes.push({ type: 'link', href: safeHref(shown), children: [{ type: 'text', text: shown }] });
                    at += address.length;
                    continue;
                }
            }
            if (char === '&' && (match = /^&(?:#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|[A-Za-z][A-Za-z0-9]*);/.exec(rest))) {
                text(unescapeMarkdown(match[0])); at += match[0].length; continue;
            }
            if (char === ':' && (match = /^:([a-z0-9_+-]+):/.exec(rest)) && Object.prototype.hasOwnProperty.call(EMOJI, match[1])) {
                text(EMOJI[match[1]]); at += match[0].length; continue;
            }
            match = /^(?:[\p{L}\p{N}]+|[^])/u.exec(rest);
            text(match[0]);
            at += match[0].length;
        }
        return pairMarkers(nodes, 0);
    }

    var LIST_ITEM = /^( {0,3})([-*+]|\d{1,9}[.)])(?:( +)(.*)|)$/;
    var RULE = /^ {0,3}([-*_])[ \t]*(?:\1[ \t]*){2,}$/;
    var HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
    var FENCE = /^( {0,3})(`{3,}(?=[^`]*$)|~{3,})/;

    function isBlank(line) { return !/[^ \t]/.test(line); }
    function indentOf(line) { return /^ */.exec(line)[0].length; }
    // True for a line that ends the paragraph above it.
    function startsBlock(line) {
        if (indentOf(line) > 3) return false;
        if (/^ *>/.test(line) || RULE.test(line) || HEADING.test(line) || FENCE.test(line)) return true;
        var item = LIST_ITEM.exec(line);
        return !!item && !!item[4] && (!/\d/.test(item[2]) || parseInt(item[2], 10) === 1);
    }
    // A line under a list or quote that is not indented still belongs to its last paragraph...
    function continuesText(line) { return !startsBlock(line) && !LIST_ITEM.test(line); }
    // ...and must be read as text there, even if it now looks like the start of a list or heading.
    function asText(line) {
        line = line.trim();
        return !continuesText(line) || /^(?:=+|-+)$/.test(line) ? line.replace(/^\d*/, '$&\\') : line;
    }
    // True when the next plain line would continue the last paragraph, however deep it is.
    // Reading the lines again is slow in a long quote or list, so after a while it is taken as true.
    var linesRead = 0;
    function endsInParagraph(lines) {
        if (!lines.length || isBlank(lines[lines.length - 1])) return false;
        if (linesRead > 10000) return true;
        var blocks = parseBlocks(lines, 0), last = blocks[blocks.length - 1];
        while (last && last.type !== 'paragraph') {
            var inner = last.type === 'list' ? last.items[last.items.length - 1] : last.type === 'quote' ? last.blocks : null;
            last = inner && inner[inner.length - 1];
        }
        return !!last;
    }

    function parseBlocks(source, depth) {
        var lines = source.map(expandTabs), blocks = [], i = 0, match;
        linesRead += lines.length;
        if (depth > 40) return [{ type: 'paragraph', inline: [{ type: 'text', text: source.join('\n') }] }];
        while (i < lines.length) {
            var line = lines[i];
            if (isBlank(line)) { i++; continue; }

            if (indentOf(line) > 3) { // Code by indentation
                var indented = [];
                while (i < lines.length && (isBlank(lines[i]) || indentOf(lines[i]) > 3)) indented.push(lines[i++].slice(4));
                blocks.push({ type: 'code', text: indented.join('\n').replace(/(?:\n[ \t]*)+$/, '') });
                continue;
            }
            if ((match = FENCE.exec(line))) { // A code block without its closing ``` runs to the end.
                var fenced = [], margin = match[1].length, end = new RegExp('^ {0,3}' + match[2][0] + '{' + match[2].length + ',}[ \\t]*$');
                for (i++; i < lines.length && !end.test(lines[i]); i++) fenced.push(source[i].slice(Math.min(margin, indentOf(source[i])))); // Tabs in code stay tabs
                i++;
                blocks.push({ type: 'code', text: fenced.join('\n') });
                continue;
            }
            if ((match = HEADING.exec(line))) {
                blocks.push({ type: 'heading', level: match[1].length, inline: parseInline((match[2] || '').replace(/^#+$/, '').trim()) });
                i++;
                continue;
            }
            if (RULE.test(line)) { blocks.push({ type: 'rule' }); i++; continue; }

            if (/^ *>/.test(line)) {
                var quoted = [];
                while (i < lines.length) {
                    if (indentOf(lines[i]) < 4 && /^ *>/.test(lines[i])) quoted.push(lines[i].replace(/^ *> ?/, ''));
                    else if (!isBlank(lines[i]) && continuesText(lines[i]) && endsInParagraph(quoted)) quoted.push(asText(lines[i]));
                    else break;
                    i++;
                }
                blocks.push({ type: 'quote', blocks: parseBlocks(quoted, depth + 1) });
                continue;
            }
            if ((match = LIST_ITEM.exec(line))) {
                var kind = match[2].slice(-1), list = { type: 'list', ordered: /\d/.test(match[2]), start: parseInt(match[2], 10) || 0, items: [] };
                while (i < lines.length && (match = LIST_ITEM.exec(lines[i])) && match[2].slice(-1) === kind && !RULE.test(lines[i])) {
                    var space = (match[3] || '').length, content = match[4] || '';
                    var offset = match[1].length + match[2].length + (content && space < 5 ? space : 1);
                    var own = [content ? lines[i].slice(offset) : ''];
                    for (i++; i < lines.length; i++) {
                        if (isBlank(lines[i])) {
                            if (own.length === 1 && !own[0]) break;
                            own.push('');
                        }
                        else if (indentOf(lines[i]) >= offset) own.push(lines[i].slice(offset));
                        else if (continuesText(lines[i]) && endsInParagraph(own)) own.push(asText(lines[i]));
                        else break;
                    }
                    list.items.push(parseBlocks(own, depth + 1));
                    while (i < lines.length && isBlank(lines[i])) i++;
                }
                blocks.push(list);
                continue;
            }

            var paragraph = [line.trim()], level = 0;
            for (i++; i < lines.length && !isBlank(lines[i]); i++) {
                if ((match = /^ {0,3}(=+|-+)[ \t]*$/.exec(lines[i]))) { level = match[1][0] === '=' ? 1 : 2; i++; break; }
                if (startsBlock(lines[i])) break;
                paragraph.push(lines[i].replace(/^ +/, ''));
            }
            var inline = parseInline(trimLineEnd(paragraph.join('\n')));
            blocks.push(level ? { type: 'heading', level: level, inline: inline } : { type: 'paragraph', inline: inline });
        }
        return blocks;
    }

    // Tabs in front of the text (and after a list marker) count as steps of four spaces.
    function expandTabs(line) {
        return line.replace(/^(?:[ \t]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)*)/, function (lead) {
            var out = '';
            for (var k = 0; k < lead.length; k++) out += lead[k] === '\t' ? '    '.slice(out.length % 4) : lead[k];
            return out;
        });
    }

    // write() turns the blocks into the preview or the copied text.
    function readDescription(text, write) {
        linesRead = 0;
        try {
            return write(parseBlocks(text.split(/\r\n?|\n/), 0));
        } catch (_) { // Nested too deep to read: show it as typed.
            return write([{ type: 'code', text: text }]);
        }
    }

    function inlineText(nodes) {
        return nodes.map(function (node) {
            if (node.type === 'br') return '\n';
            if (node.type === 'marker') return new Array(node.count + 1).join(node.symbol);
            if (node.type === 'link' && /^http/i.test(node.href)) return node.href; // Links are copied as their URL
            return node.children ? inlineText(node.children) : node.text || '';
        }).join('');
    }

    function inlineHtml(nodes) {
        return nodes.map(function (node) {
            switch (node.type) {
                case 'br': return '<br>';
                case 'marker': return new Array(node.count + 1).join(node.symbol);
                case 'code': return '<code>' + escapeHtml(node.text) + '</code>';
                case 'image': return /^https?:\/\//i.test(node.src) ? '<img src="' + escapeHtml(node.src) + '" alt="' + escapeHtml(node.alt) + '">' : escapeHtml(node.alt);
                case 'link': return node.href ? '<a href="' + escapeHtml(node.href) + '" target="_blank" rel="noopener noreferrer">' + inlineHtml(node.children) + '</a>' : inlineHtml(node.children);
                case 'strong': case 'em': case 'del': return '<' + node.type + '>' + inlineHtml(node.children) + '</' + node.type + '>';
                default: return escapeHtml(node.text);
            }
        }).join('');
    }

    function blocksHtml(blocks, inItem) {
        return blocks.map(function (block, index) {
            switch (block.type) {
                case 'paragraph': return inItem && index === 0 ? inlineHtml(block.inline) : '<p>' + inlineHtml(block.inline) + '</p>';
                case 'heading':
                    var tag = 'h' + Math.min(6, block.level + 2); // # -> h3, ## -> h4, ### -> h5, the rest -> h6
                    return '<' + tag + ' class="s4t-peek-h' + block.level + '">' + inlineHtml(block.inline) + '</' + tag + '>';
                case 'rule': return '<hr class="s4t-peek-hr">';
                case 'code': return '<pre><code>' + escapeHtml(block.text) + '</code></pre>';
                case 'quote': return '<blockquote>' + blocksHtml(block.blocks) + '</blockquote>';
                default:
                    var name = block.ordered ? 'ol' : 'ul';
                    return '<' + name + (block.ordered && block.start !== 1 ? ' start="' + block.start + '"' : '') + '>' +
                        block.items.map(function (item) { return '<li>' + blocksHtml(item, true) + '</li>'; }).join('') + '</' + name + '>';
            }
        }).join('\n');
    }

    // The same layout as the copy button inside the card: "- " and "1. " items, two spaces per level.
    function blocksText(blocks, depth) {
        return blocks.map(function (block) {
            switch (block.type) {
                case 'paragraph': case 'heading': return inlineText(block.inline).trim() + '\n';
                case 'rule': return '';
                case 'code': return block.text.trim() + '\n';
                case 'quote': return blocksText(block.blocks, depth).trim() + '\n';
                default: return block.items.map(function (item, index) {
                    var isList = function (part) { return part.type === 'list'; };
                    return new Array(depth + 1).join('  ') + (block.ordered ? (block.start + index) + '. ' : '- ') +
                        blocksText(item.filter(function (part) { return !isList(part); }), depth + 1).trim() + '\n' +
                        blocksText(item.filter(isList), depth + 1);
                }).join('');
            }
        }).join('');
    }

    function descriptionText(text) {
        return readDescription(String(text || ''), function (blocks) { return blocksText(blocks, 0).trim(); });
    }

    function safeRenderDescription(text) {
        if (!text || typeof text !== 'string' || !text.trim()) {
            return '<div class="s4t-peek-empty-desc"><em>No description provided for this card.</em></div>';
        }
        return readDescription(text, function (blocks) { return blocksHtml(blocks); });
    }

    function normalizeCommentKey(value) {
        if (typeof s4tCommentHeadingKey === 'function') {
            return s4tCommentHeadingKey(value);
        }
        var clean = String(value || '')
            .normalize('NFKC')
            .replace(/[\u200b-\u200d\ufeff]/g, '')
            .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
            .replace(/[*_`]/g, '')
            .replace(/[\s:：\-–—]+$/, '')
            .trim()
            .toLowerCase();
        if (/^test[\s_–—\-]*cases?$/.test(clean)) return 'test cases';
        if (/^branch(?:es)?$/.test(clean)) return 'branch';
        if (/^(?:tech|technical)[\s_–—\-]*design$/.test(clean)) return 'tech design';
        return clean;
    }

    function isCommentHeadingPresent(foundHeadings, requiredName) {
        var reqKey = normalizeCommentKey(requiredName);
        var reqNorm = String(requiredName || '').toLowerCase().trim();
        return (foundHeadings || []).some(function (h) {
            var hKey = normalizeCommentKey(h);
            var hNorm = String(h || '').toLowerCase().trim();
            if (hKey === reqKey) return true;
            if (hNorm === reqNorm) return true;
            if (reqNorm && (hNorm.indexOf(reqNorm) !== -1 || reqNorm.indexOf(hNorm) !== -1)) return true;
            return false;
        });
    }

    function extractCommentHeadings(actions) {
        var headings = new Set();
        (actions || []).forEach(function (action) {
            var text = action.data && action.data.text;
            if (!text || typeof text !== 'string') return;
            var lines = text.split(/\r?\n/);
            lines.forEach(function (line) {
                var match = line.match(/^#{1,3}\s+(.+)$/);
                if (match) {
                    var raw = match[1].replace(/[*_`]/g, '').trim();
                    var clean = raw.replace(/[:–—\-#*]+$/, '').trim().toLowerCase();
                    if (clean) headings.add(clean);
                    var prefix = raw.split(/[:：–—\-]/)[0].trim().toLowerCase();
                    if (prefix) headings.add(prefix);
                }
            });
        });
        return Array.from(headings);
    }

    function getRequiredCommentNames() {
        var board = (typeof getBoardShortLink === 'function' ? getBoardShortLink() : '') || '';
        var raw = '';
        try {
            raw = localStorage.getItem('s4t-attention-comment-names-' + board) || '';
        } catch (_) {}
        if (!raw.trim()) raw = 'Tech Design\nBranch';
        return raw.split(/[\r\n,]+/)
            .map(function (s) { return s.trim(); })
            .filter(function (s) {
                // In Quick Peek row-2 column-2, exclude Test Cases since it is tracked as a checklist in column-1
                return Boolean(s) && normalizeCommentKey(s) !== 'test cases';
            });
    }

    function computePosition(cardRect, popoverWidth, popoverHeight, winWidth, winHeight) {
        var margin = 12;
        var spaceRight = winWidth - cardRect.right - margin;
        var spaceLeft = cardRect.left - margin;
        var spaceBottom = winHeight - cardRect.bottom - margin;
        var spaceTop = cardRect.top - margin;

        var placement = 'right';
        if (spaceRight >= popoverWidth) {
            placement = 'right';
        } else if (spaceLeft >= popoverWidth) {
            placement = 'left';
        } else if (spaceBottom >= popoverHeight) {
            placement = 'bottom';
        } else if (spaceTop >= popoverHeight) {
            placement = 'top';
        } else {
            placement = spaceRight >= spaceLeft ? 'right' : 'left';
        }

        var left = 0, top = 0;
        if (placement === 'right') {
            left = cardRect.right + margin;
            top = Math.max(margin, Math.min(cardRect.top, winHeight - popoverHeight - margin));
        } else if (placement === 'left') {
            left = Math.max(margin, cardRect.left - popoverWidth - margin);
            top = Math.max(margin, Math.min(cardRect.top, winHeight - popoverHeight - margin));
        } else if (placement === 'bottom') {
            top = cardRect.bottom + margin;
            left = Math.max(margin, Math.min(cardRect.left, winWidth - popoverWidth - margin));
        } else { // top
            top = Math.max(margin, cardRect.top - popoverHeight - margin);
            left = Math.max(margin, Math.min(cardRect.left, winWidth - popoverWidth - margin));
        }

        return {
            left: Math.round(left),
            top: Math.round(top),
            placement: placement
        };
    }

    function getCardShortLink(card) {
        if (!card) return null;
        var link = (card.matches && card.matches('a[href*="/c/"]')) ? card : card.querySelector('a[href*="/c/"]');
        if (!link) {
            link = card.querySelector('[data-testid="card-name"] a, .list-card-title');
            if (link && !link.matches('a[href*="/c/"]')) link = null;
        }
        if (!link) return null;
        var match = (link.getAttribute('href') || '').match(/\/c\/([a-zA-Z0-9]+)/);
        return match ? match[1] : null;
    }

    function ensureBackdrop() {
        if (!backdrop) {
            backdrop = document.createElement('div');
            backdrop.className = 's4t-card-peek-backdrop';
            backdrop.setAttribute('aria-hidden', 'true');
            backdrop.addEventListener('pointerdown', function () {
                closePeek();
            });
            document.body.appendChild(backdrop);
        }
        return backdrop;
    }

    function onCardEnter() {
        clearTimeout(closeTimer);
        closeTimer = null;
    }

    function onCardLeave(e) {
        if (popover && e && e.relatedTarget && popover.contains(e.relatedTarget)) {
            clearTimeout(closeTimer);
            closeTimer = null;
            return;
        }
        scheduleClose();
    }

    function bindCardListeners(card) {
        if (!card) return;
        card.addEventListener('pointerenter', onCardEnter);
        card.addEventListener('pointerleave', onCardLeave);
    }

    function unbindCardListeners(card) {
        if (!card) return;
        card.removeEventListener('pointerenter', onCardEnter);
        card.removeEventListener('pointerleave', onCardLeave);
    }

    function ensurePopover() {
        if (!popover) {
            popover = document.createElement('div');
            popover.className = 's4t-card-peek-popover';
            popover.setAttribute('role', 'dialog');
            popover.setAttribute('aria-label', 'Card Quick Peek');
            popover.setAttribute('aria-modal', 'false');

            popover.addEventListener('pointerenter', function () {
                clearTimeout(closeTimer);
                closeTimer = null;
            });
            popover.addEventListener('pointerleave', function (e) {
                if (activeCard && e && e.relatedTarget && activeCard.contains(e.relatedTarget)) {
                    clearTimeout(closeTimer);
                    closeTimer = null;
                    return;
                }
                scheduleClose();
            });

            // A picture in the description changes the height once it has loaded.
            popover.addEventListener('load', function () {
                if (activeCard) updatePosition(activeCard, popover);
            }, true);

            document.body.appendChild(popover);
        }
        return popover;
    }

    function getCardSurface(card) {
        if (!card) return null;
        return card.querySelector('[data-testid="trello-card"], [data-testid="full-cover-card"], .list-card-details, [data-testid="card-content"]') ||
               (card.matches && card.matches('[data-testid="trello-card"], .list-card-details') ? card : null) ||
               card.querySelector('a[href*="/c/"]') ||
               card;
    }

    function isCardModalOpen() {
        if (typeof window !== 'undefined' && /^\/c\/[a-zA-Z0-9]+/.test(window.location.pathname || '')) {
            return true;
        }
        if (typeof document !== 'undefined') {
            var modal = document.querySelector('[data-testid="card-back"], .card-detail-window');
            if (modal && modal.getClientRects && modal.getClientRects().length > 0 &&
                modal.querySelector('[data-testid="card-back-title"], [data-testid="card-back-title-input"], .card-detail-title')) {
                return true;
            }
        }
        return false;
    }

    function openPeek(card) {
        if (!isEnabled()) return;
        var shortLink = getCardShortLink(card);
        if (!shortLink) return;

        clearTimeout(closeTimer);
        clearTimeout(hoverTimer);
        closeTimer = null;
        hoverTimer = null;

        activeCard = card;
        activeShortLink = shortLink;
        shownHtml = null;
        bindCardListeners(card);

        var bd = ensureBackdrop();
        var pop = ensurePopover();

        var cardBox = getCardSurface(card) || card;
        cardBox.classList.add('s4t-card-peek-spotlight');

        var cached = peekCache.get(shortLink);
        if (cached && cached.data) {
            // Instant render from cache (no loading flicker)
            renderContent(card, cached.data);
        } else {
            // Initial loading skeleton state
            renderLoading(card);
        }

        // Position popover safely
        pop.style.display = 'block';
        pop.style.visibility = 'visible';
        pop.style.pointerEvents = 'auto';
        if (bd) {
            bd.style.display = 'block';
        }
        updatePosition(card, pop);

        // Animate in smoothly
        requestAnimationFrame(function () {
            bd.classList.add('s4t-active');
            pop.classList.add('s4t-active');
        });

        // Load card data (background revalidate if cached, or fresh fetch)
        fetchCardData(shortLink, function (err, data) {
            if (activeShortLink !== shortLink || !pop.isConnected || !card.isConnected) return;
            if (err || !data) {
                if (!cached) renderError();
            } else {
                renderContent(card, data);
                updatePosition(card, pop);
            }
        });
    }

    function updatePosition(card, pop) {
        if (!card || !pop) return;
        if (!card.isConnected) {
            closePeek();
            return;
        }
        var cardBox = getCardSurface(card) || card;
        var cardRect = cardBox.getBoundingClientRect();
        var winWidth = window.innerWidth || (document.documentElement && document.documentElement.clientWidth) || 1024;
        var winHeight = window.innerHeight || (document.documentElement && document.documentElement.clientHeight) || 768;
        if (winWidth <= 50 || winHeight <= 50) return;

        var width = Math.max(280, Math.min(POPOVER_WIDTH, winWidth - 24));
        var maxHeight = Math.max(200, Math.min(POPOVER_HEIGHT, winHeight - 24));

        // Use the real height, so a short preview stays beside its card.
        pop.style.width = width + 'px';
        var height = Math.min(pop.offsetHeight || maxHeight, maxHeight);
        var pos = computePosition(cardRect, width, height, winWidth, winHeight);
        // With no side wide enough, stay inside the window.
        pop.style.left = Math.max(12, Math.min(pos.left, winWidth - width - 12)) + 'px';
        pop.style.top = pos.top + 'px';
        pop.dataset.placement = pos.placement;
    }

    function headerHtml() {
        return [
            '<div class="s4t-card-peek-header">',
            '  <span class="s4t-card-peek-brand">' + REGISTRATION_PAPER_ICON + '</span>',
            '  <span class="s4t-card-peek-header-title">Quick View</span>',
            '</div>'
        ].join('');
    }

    // One panel per section, with its heading inside, as in the other popups.
    function bodyHtml(descHtml, checklistCount, checklistsHtml, commentsHtml) {
        return [
            '<div class="s4t-card-peek-body">',
            '  <div class="s4t-card-peek-row1">',
            '    <div class="s4t-card-peek-section-heading">Description / Scope</div>',
            '    <div class="s4t-card-peek-desc">' + descHtml + '</div>',
            '  </div>',
            '  <div class="s4t-card-peek-row2">',
            '    <div class="s4t-card-peek-grid-col">',
            '      <div class="s4t-card-peek-section-heading">Checklists' + (checklistCount === null ? '' : ' <span class="s4t-card-peek-count">' + checklistCount + '</span>') + '</div>',
            '      <div class="s4t-card-peek-items-list">' + checklistsHtml + '</div>',
            '    </div>',
            '    <div class="s4t-card-peek-grid-col">',
            '      <div class="s4t-card-peek-section-heading">Important Comments</div>',
            '      <div class="s4t-card-peek-items-list">' + commentsHtml + '</div>',
            '    </div>',
            '  </div>',
            '</div>'
        ].join('');
    }

    function shimmerHtml(count) {
        return new Array(count + 1).join('<div class="s4t-card-peek-loading-shimmer"></div>');
    }

    function renderLoading(card) {
        var pop = ensurePopover();
        pop.innerHTML = headerHtml() + bodyHtml(shimmerHtml(5), null, shimmerHtml(2), shimmerHtml(2));
    }

    function renderError() {
        var pop = ensurePopover();
        pop.innerHTML = headerHtml() + [
            '<div class="s4t-card-peek-body">',
            '  <div class="s4t-card-peek-row1 s4t-card-peek-error">',
            '    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.01"/></svg>',
            '    <span>Could not load card details. Try opening the card directly.</span>',
            '  </div>',
            '</div>'
        ].join('');
    }

    function copyTextToClipboard(text, callback) {
        if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(function () {
                callback(true);
            }).catch(function () {
                fallbackCopy(text, callback);
            });
            return;
        }
        fallbackCopy(text, callback);
    }

    function fallbackCopy(text, callback) {
        try {
            if (typeof document === 'undefined') {
                callback(false);
                return;
            }
            var ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            ta.style.left = '-9999px';
            document.body.appendChild(ta);
            ta.focus();
            ta.select();
            var success = false;
            try {
                success = document.execCommand('copy');
            } catch (_) {}
            ta.remove();
            callback(success);
        } catch (_) {
            callback(false);
        }
    }

    function showToast(anchor, message, isError) {
        if (typeof document === 'undefined') return;
        var toast = (typeof document.querySelector === 'function') ? document.querySelector('.s4t-card-toast.s4t-screen-toast') : null;
        if (!toast) {
            toast = document.createElement('div');
            toast.className = 's4t-card-toast s4t-screen-toast';
            if (toast.classList && toast.classList.add) {
                toast.classList.add('s4t-card-toast');
                toast.classList.add('s4t-screen-toast');
            }
            toast.setAttribute('role', 'status');
            toast.setAttribute('aria-live', 'polite');
            var parent = document.body || document;
            if (parent && typeof parent.appendChild === 'function') {
                parent.appendChild(toast);
            }
        }
        clearTimeout(toast._timer);
        toast.textContent = (isError ? '' : '✓ ') + message;
        if (toast.classList && toast.classList.toggle) {
            toast.classList.toggle('s4t-card-toast-error', !!isError);
        }
        toast.hidden = false;
        toast._timer = setTimeout(function () {
            if (typeof toast.remove === 'function') toast.remove();
        }, 1800);
        if (typeof document.dispatchEvent === 'function') {
            document.dispatchEvent(new Event('s4t-dismiss-tooltip'));
        }
    }

    function createCopyDescriptionButton(data) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 's4t-card-copy s4t-card-peek-copy-btn';
        btn.setAttribute('aria-label', 'Copy description');
        btn.setAttribute('data-tooltip', 'Copy description');
        var copyIcon = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/></svg>';
        btn.innerHTML = copyIcon;

        btn.addEventListener('pointerdown', function (e) {
            e.preventDefault();
            e.stopPropagation();
        });
        btn.addEventListener('mousedown', function (e) {
            e.preventDefault();
            e.stopPropagation();
        });
        btn.addEventListener('click', function (e) {
            e.preventDefault();
            e.stopPropagation();
            if (typeof document !== 'undefined') {
                document.dispatchEvent(new Event('s4t-dismiss-tooltip'));
            }
            btn.removeAttribute('data-tooltip');

            var rawText = (data && typeof data.desc === 'string') ? data.desc : '';
            if (!rawText || !rawText.trim()) {
                showToast(btn, 'No description to copy', true);
                return;
            }

            if (btn.disabled) return;
            btn.disabled = true;
            btn.setAttribute('aria-busy', 'true');

            var plainText = descriptionText(rawText) || rawText.trim();
            var htmlText = safeRenderDescription(rawText).replace(/<a href="(http[^"]*)"([^>]*)>.*?<\/a>/gi, '<a href="$1"$2>$1</a>');

            var writeAction;
            if (typeof ClipboardItem !== 'undefined' && typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.write) {
                writeAction = navigator.clipboard.write([
                    new ClipboardItem({
                        'text/html': new Blob([htmlText], { type: 'text/html' }),
                        'text/plain': new Blob([plainText], { type: 'text/plain' })
                    })
                ]).catch(function () {
                    return navigator.clipboard.writeText(plainText);
                });
            } else if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
                writeAction = navigator.clipboard.writeText(plainText);
            } else {
                writeAction = new Promise(function (resolve, reject) {
                    fallbackCopy(plainText, function (ok) {
                        if (ok) resolve(); else reject(new Error('Copy failed'));
                    });
                });
            }

            Promise.resolve(writeAction).then(function () {
                btn.disabled = false;
                btn.removeAttribute('aria-busy');
                btn.textContent = '✓';
                btn.setAttribute('data-copied', '');
                btn.setAttribute('aria-label', 'Copied');
                showToast(btn, 'Description copied', false);
            }).catch(function () {
                btn.disabled = false;
                btn.removeAttribute('aria-busy');
                btn.textContent = '!';
                btn.setAttribute('aria-label', 'Copy failed. Try again.');
                showToast(btn, 'Copy failed. Try again.', true);
            }).finally(function () {
                clearTimeout(btn._reset);
                btn._reset = setTimeout(function () {
                    btn.innerHTML = copyIcon;
                    btn.removeAttribute('data-copied');
                    btn.setAttribute('aria-label', 'Copy description');
                    btn.setAttribute('data-tooltip', 'Copy description');
                }, 1400);
            });
        });
        return btn;
    }

    var TICK_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle class="s4t-peek-disc" cx="10" cy="10" r="9"/><path d="m6 10.4 2.7 2.7L14 7.6"/></svg>';
    var CROSS_ICON = '<svg viewBox="0 0 20 20" aria-hidden="true"><circle class="s4t-peek-disc" cx="10" cy="10" r="9"/><path d="m7.2 7.2 5.6 5.6M12.8 7.2l-5.6 5.6"/></svg>';

    // A ring that fills up with the completed items; a tick once all are done.
    function progressIcon(done, total) {
        if (total > 0 && done === total) return TICK_ICON;
        var percent = Math.round(done / total * 100);
        return '<svg viewBox="0 0 20 20" aria-hidden="true"><circle class="s4t-peek-track" cx="10" cy="10" r="7.75"/>' +
            (done > 0 ? '<circle class="s4t-peek-arc" cx="10" cy="10" r="7.75" pathLength="100" stroke-dasharray="' + percent + ' 100" transform="rotate(-90 10 10)"/>' +
                '<circle class="s4t-peek-glint" cx="10" cy="10" r="7.75" pathLength="100" stroke-dasharray="0 100" style="--s4t-peek-done:' + percent + '" transform="rotate(-90 10 10)"/>' : '') + '</svg>';
    }

    function renderContent(card, data) {
        var pop = ensurePopover();
        var descHtml = safeRenderDescription(data.desc);

        // Checklists breakdown
        var checklists = Array.isArray(data.checklists) ? data.checklists : [];
        var checklistsHtml = '';
        if (!checklists.length) {
            checklistsHtml = '<div class="s4t-peek-empty-item">None added</div>';
        } else {
            checklistsHtml = checklists.map(function (list) {
                var items = Array.isArray(list.checkItems) ? list.checkItems : [];
                var done = items.filter(function (it) { return it.state === 'complete'; }).length;
                var total = items.length;
                var isDone = total > 0 && done === total;
                return [
                    '<div class="s4t-peek-item s4t-peek-checklist-item' + (isDone ? ' s4t-peek-done' : '') + '">',
                    '  <span class="s4t-peek-status-icon">' + progressIcon(done, total) + '</span>',
                    '  <span class="s4t-peek-item-name" data-tooltip="' + escapeHtml(list.name) + '">' + escapeHtml(list.name) + '</span>',
                    '  <span class="s4t-peek-item-count">' + done + '/' + total + '</span>',
                    '</div>'
                ].join('');
            }).join('');
        }

        // Comments heading check
        var foundHeadings = extractCommentHeadings(data.actions);
        var requiredNames = getRequiredCommentNames();
        var commentsHtml = '';
        if (!requiredNames.length) {
            commentsHtml = '<div class="s4t-peek-empty-item">No required headings configured</div>';
        } else {
            commentsHtml = requiredNames.map(function (name) {
                var isPresent = isCommentHeadingPresent(foundHeadings, name);
                return [
                    '<div class="s4t-peek-item ' + (isPresent ? 's4t-peek-present' : 's4t-peek-missing') + '">',
                    '  <span class="s4t-peek-status-icon" role="img" aria-label="' + (isPresent ? 'Added' : 'Missing') + '">' + (isPresent ? TICK_ICON : CROSS_ICON) + '</span>',
                    '  <span class="s4t-peek-item-name" data-tooltip="' + escapeHtml(name) + '">' + escapeHtml(name) + '</span>',
                    '</div>'
                ].join('');
            }).join('');
        }

        var html = headerHtml() + bodyHtml(descHtml, checklists.length, checklistsHtml, commentsHtml);
        if (html === shownHtml) return; // Refreshed, but nothing changed: keep the scroll position and the running icons.
        shownHtml = html;
        pop.innerHTML = html;

        var row1 = pop.querySelector('.s4t-card-peek-row1');
        if (row1) {
            var copyBtn = createCopyDescriptionButton(data);
            row1.appendChild(copyBtn);
        }
    }

    function fetchCardData(shortLink, callback, forceFresh) {
        var cached = peekCache.get(shortLink);
        var now = Date.now();

        if (cached && !forceFresh) {
            var isStale = (now - cached.time) > CACHE_FRESH_MS;
            callback(null, cached.data);
            if (!isStale) return;
        }

        if (typeof $ === 'undefined' || !$.ajax) {
            if (!cached) callback(new Error('jQuery unavailable'));
            return;
        }

        $.ajax({
            url: '/1/cards/' + encodeURIComponent(shortLink),
            data: {
                fields: 'name,desc,badges',
                checklists: 'all',
                actions: 'commentCard',
                action_fields: 'data',
                actions_limit: 50
            },
            dataType: 'json',
            timeout: 15000,
            cache: false,
            xhrFields: { withCredentials: true }
        }).done(function (data) {
            if (data && typeof data === 'object') {
                peekCache.set(shortLink, { data: data, time: Date.now() });
                callback(null, data);
            } else if (!cached) {
                callback(new Error('Invalid response'));
            }
        }).fail(function (xhr, status, error) {
            if (!cached) {
                callback(error || new Error('Request failed'));
            }
        });
    }

    function closePeek() {
        clearTimeout(hoverTimer);
        clearTimeout(closeTimer);
        hoverTimer = null;
        closeTimer = null;

        if (activeCard) {
            unbindCardListeners(activeCard);
            var cardBox = getCardSurface(activeCard) || activeCard;
            cardBox.classList.remove('s4t-card-peek-spotlight');
            activeCard.classList.remove('s4t-card-peek-spotlight');
            activeCard = null;
        }
        if (typeof document !== 'undefined') {
            document.querySelectorAll('.s4t-card-peek-spotlight').forEach(function (el) {
                el.classList.remove('s4t-card-peek-spotlight');
            });
        }
        activeShortLink = null;

        if (popover) {
            var toast = popover.querySelector('.s4t-card-toast');
            if (toast) toast.remove();
            popover.classList.remove('s4t-active');
            popover.style.display = 'none';
            popover.style.visibility = 'hidden';
            popover.style.pointerEvents = 'none';
        }
        if (backdrop) {
            backdrop.classList.remove('s4t-active');
            backdrop.style.display = 'none';
        }
        if (typeof document !== 'undefined') {
            document.dispatchEvent(new Event('s4t-dismiss-tooltip'));
        }
    }

    function scheduleClose() {
        clearTimeout(hoverTimer);
        clearTimeout(closeTimer);
        hoverTimer = null;
        closeTimer = setTimeout(closePeek, CLOSE_DELAY);
    }

    var REGISTRATION_PAPER_ICON = '<i class="fi fi-tr-registration-paper" aria-hidden="true"><svg viewBox="0 0 512 512" width="14" height="14" fill="currentColor" stroke="currentColor" stroke-width="24" stroke-linejoin="round" stroke-linecap="round" fill-rule="evenodd" aria-hidden="true"><path d="M56 0 L227 0 L233 4 L235 9 L233 17 L228 21 L112 21 L123 38 L128 56 L128 454 L131 465 L137 475 L150 486 L168 491 L184 489 L196 483 L206 473 L210 466 L213 456 L215 431 L223 413 L239 396 L256 387 L269 384 L405 384 L405 329 L409 322 L419 320 L425 324 L427 329 L427 384 L456 384 L472 388 L489 398 L501 411 L508 424 L512 440 L512 456 L510 466 L503 482 L489 498 L472 508 L456 512 L163 512 L147 508 L137 503 L120 488 L112 475 L107 458 L107 128 L56 128 L40 124 L30 119 L11 101 L4 88 L0 72 L0 56 L2 46 L14 23 L32 8 L40 4 Z M62 21 L54 22 L40 28 L28 40 L24 48 L21 61 L22 74 L28 88 L40 100 L54 106 L106 107 L107 61 L106 54 L100 40 L86 27 L74 22 Z M275 405 L264 407 L255 411 L242 423 L235 440 L234 460 L231 471 L219 491 L451 491 L464 488 L476 481 L484 472 L490 458 L490 438 L484 424 L472 412 L458 406 Z"/><path class="s4t-peek-badge" d="M362 0 L385 0 L409 4 L441 17 L464 33 L479 48 L495 71 L507 100 L512 127 L512 150 L506 181 L494 208 L481 227 L462 246 L440 261 L410 273 L389 277 L358 277 L337 273 L317 266 L291 251 L270 232 L252 207 L240 179 L235 154 L235 123 L239 102 L251 72 L266 50 L285 31 L302 19 L331 6 Z M368 21 L346 24 L323 32 L303 44 L283 63 L270 82 L261 103 L256 128 L256 149 L260 171 L272 199 L287 219 L300 231 L315 241 L341 252 L363 256 L383 256 L409 251 L430 242 L449 229 L464 214 L474 200 L484 179 L490 155 L491 133 L489 116 L482 93 L467 67 L451 50 L433 37 L414 28 L390 22 Z M436 106 L442 107 L447 112 L448 120 L446 124 L384 184 L370 191 L353 192 L340 188 L334 184 L311 160 L309 160 L299 148 L299 140 L303 135 L314 134 L347 167 L357 171 L365 170 L371 167 L425 113 Z"/></svg></i>';

    function createPeekButton(card) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 's4t-card-peek-btn';
        btn.setAttribute('aria-label', 'Quick peek out card preview');
        btn.setAttribute('data-tooltip', 'Quick Peek out');
        btn.innerHTML = REGISTRATION_PAPER_ICON;

        btn.addEventListener('pointerenter', function (event) {
            if (!isEnabled()) return;
            clearTimeout(closeTimer);
            clearTimeout(hoverTimer);
            hoverTimer = setTimeout(function () {
                openPeek(card);
            }, HOVER_DELAY);
        });

        btn.addEventListener('pointerleave', function (event) {
            if (activeCard && event.relatedTarget && activeCard.contains(event.relatedTarget)) {
                return;
            }
            if (popover && event.relatedTarget && popover.contains(event.relatedTarget)) {
                return;
            }
            scheduleClose();
        });

        btn.addEventListener('click', function (event) {
            event.preventDefault();
            event.stopPropagation();
            openPeek(card);
        });

        return btn;
    }

    function isCardContainer(el, cardSurface) {
        if (!el) return true;
        if (el === cardSurface || (el.matches && el.matches('[data-testid="trello-card"], .list-card, .list-card-details, [data-testid="card-content"]'))) return true;
        return !!el.querySelector('[data-testid="card-name"], .list-card-title, .js-card-name');
    }

    function mountCards() {
        mountTimer = null;
        if (!isEnabled()) {
            document.querySelectorAll('.s4t-card-peek-btn, .s4t-card-peek-footer, .s4t-card-peek-badges-slot').forEach(function (el) { el.remove(); });
            return;
        }

        var cardSelector = '[data-testid="list-card"]:not(.placeholder), .list-card:not(.placeholder), [data-testid="trello-card"]';
        var cards = document.querySelectorAll(cardSelector);
        cards.forEach(function (card) {
            // Outside the view Trello shows only a bare title link. A button inside it would repeat the title; it comes with the full card.
            if (card.querySelector('[data-testid="minimal-card"]')) return;
            var cardSurface = getCardSurface(card);
            if (!cardSurface) return;

            var badgesTarget = cardSurface.querySelector('[data-testid="card-front-badges"], .badges, [data-testid="badges"], .js-badges');
            var membersTarget = cardSurface.querySelector('[data-testid="card-front-members"], .list-card-members');
            var avatarEl = cardSurface.querySelector(
                '[data-testid="card-front-avatar"], [data-testid="card-front-member"], [data-testid*="member-avatar"], ' +
                '[data-testid="card-front-members"] [data-testid*="avatar"], [data-testid="card-front-members"] [data-testid*="member"], ' +
                '.list-card-members .member, .js-card-members .js-member, ' +
                'img[src*="trello-members"], img[src*="avatar.trello"], img[src*="atlassian"]'
            );
            if (!membersTarget && avatarEl) {
                membersTarget = avatarEl.closest('[data-testid="card-front-members"], .list-card-members') || avatarEl;
            }
            var hasMembers = !!avatarEl || !!(membersTarget && (membersTarget.children.length > 0 || membersTarget.textContent.trim().length > 0));

            var existingBtn = cardSurface.querySelector('.s4t-card-peek-btn');
            if (existingBtn) {
                var wasAtMemberSlot = existingBtn.classList.contains('s4t-at-member-slot');
                if ((hasMembers && wasAtMemberSlot) || (!hasMembers && !wasAtMemberSlot)) {
                    existingBtn.remove();
                } else {
                    return;
                }
            }

            var btn = createPeekButton(card);

            if (hasMembers && membersTarget && membersTarget.parentElement && cardSurface.contains(membersTarget.parentElement)) {
                var memberRow = membersTarget.parentElement;
                if (!isCardContainer(memberRow, cardSurface)) {
                    // Modern Trello bottom row container that houses members (and optionally badges)
                    if (!badgesTarget || !memberRow.contains(badgesTarget)) {
                        btn.classList.add('s4t-lead-alone');
                    }
                    memberRow.insertBefore(btn, memberRow.firstChild);
                } else {
                    // Full card container without a sub-row: place before badges if present, else before members
                    var anchor = (badgesTarget && cardSurface.contains(badgesTarget)) ? badgesTarget : membersTarget;
                    if (anchor === membersTarget) btn.classList.add('s4t-lead-alone');
                    anchor.parentElement.insertBefore(btn, anchor);
                }
            } else {
                // Card has NO member assigned: show peek button at the member assigned place
                btn.classList.add('s4t-at-member-slot');

                if (membersTarget && membersTarget.parentElement && cardSurface.contains(membersTarget.parentElement)) {
                    // If an empty members container exists, place right at that position
                    membersTarget.parentElement.insertBefore(btn, membersTarget);
                } else if (badgesTarget && badgesTarget.parentElement && cardSurface.contains(badgesTarget.parentElement)) {
                    var badgeRow = badgesTarget.parentElement;
                    if (!isCardContainer(badgeRow, cardSurface)) {
                        // Modern Trello bottom row container: append as trailing element on the right (member position)
                        badgeRow.appendChild(btn);
                    } else {
                        // Classic Trello float container (.list-card-details): place after badges, floats right
                        if (badgesTarget.nextSibling) {
                            badgeRow.insertBefore(btn, badgesTarget.nextSibling);
                        } else {
                            badgeRow.appendChild(btn);
                        }
                    }
                } else {
                    // Neither badges nor members: dedicated bottom row inside the card surface, right-aligned
                    var footer = cardSurface.querySelector('.s4t-card-peek-footer');
                    if (!footer) {
                        footer = document.createElement('div');
                        footer.className = 's4t-card-peek-footer';
                        cardSurface.appendChild(footer);
                    }
                    footer.appendChild(btn);
                }
            }
        });
    }

    function scheduleMount() {
        if (!mountTimer) {
            mountTimer = setTimeout(mountCards, 120);
        }
    }

    if (typeof document !== 'undefined') {
        // Keyboard support: Escape closes any open peek
        document.addEventListener('keydown', function (event) {
            if (event.key === 'Escape' && popover && popover.classList.contains('s4t-active')) {
                closePeek();
            }
        });

        // Close immediately on blur, tab switch, or navigation so Trello stays 100% responsive
        document.addEventListener('visibilitychange', closePeek);
        if (typeof window !== 'undefined') {
            window.addEventListener('blur', closePeek);
            window.addEventListener('focus', closePeek);
            window.addEventListener('pagehide', closePeek);
        }

        // Close immediately when mouse leaves browser window boundary (another monitor, Chrome tab bar, taskbar)
        document.documentElement.addEventListener('mouseleave', closePeek);
        document.addEventListener('mouseleave', closePeek);
        if (typeof window !== 'undefined') {
            window.addEventListener('mouseout', function (event) {
                if (!event.relatedTarget) {
                    closePeek();
                }
            });
        }

        // Maintain hover zone across active card and popover; close immediately if moving over another card
        document.addEventListener('pointermove', function (event) {
            if (!popover || !popover.classList.contains('s4t-active')) return;
            if (popover.contains(event.target)) {
                clearTimeout(closeTimer);
                closeTimer = null;
                return;
            }
            if (activeCard && activeCard.contains(event.target)) {
                clearTimeout(closeTimer);
                closeTimer = null;
                return;
            }
            // If pointer moved over another card entirely, close immediately
            var otherCard = event.target && event.target.closest && event.target.closest('[data-testid="list-card"], .list-card, [data-testid="trello-card"]');
            if (otherCard && otherCard !== activeCard) {
                closePeek();
            }
        }, { passive: true });

        // Clicking outside the popover (including clicking the card to open it) immediately closes peek
        document.addEventListener('pointerdown', function (event) {
            if (popover && popover.classList.contains('s4t-active')) {
                if (!popover.contains(event.target)) {
                    if (event.target && event.target.closest && event.target.closest('.s4t-card-peek-btn')) {
                        return;
                    }
                    closePeek();
                }
            }
        }, true);

        // Clicking any card surface or card link immediately closes the peek popover
        document.addEventListener('click', function (event) {
            if (!popover || !popover.classList.contains('s4t-active')) return;
            if (event.target && event.target.closest) {
                if (event.target.closest('.s4t-card-peek-btn') || popover.contains(event.target)) {
                    return;
                }
                if (event.target.closest('[data-testid="list-card"], .list-card, [data-testid="trello-card"], a[href*="/c/"]')) {
                    closePeek();
                }
            }
        }, true);

        // Listen for preference changes
        document.addEventListener('s4t-preferences-changed', function () {
            if (!isEnabled()) closePeek();
            scheduleMount();
        });

        function checkModalRoute() {
            if (typeof window === 'undefined') return;
            var match = (window.location.pathname || '').match(/^\/c\/([a-zA-Z0-9]+)/);
            var current = match ? match[1] : null;
            if (current && popover && popover.classList.contains('s4t-active')) {
                closePeek();
            }
            if (lastModalShortLink && lastModalShortLink !== current) {
                // Closed or switched away from card modal: invalidate cached card data
                invalidateCache(lastModalShortLink);
            }
            lastModalShortLink = current;
        }

        if (typeof window !== 'undefined') {
            window.addEventListener('popstate', checkModalRoute);
        }
        document.addEventListener('s4t-checklist-updated', function () {
            invalidateCache();
        });
        document.addEventListener('s4t-comments-updated', function () {
            invalidateCache();
        });

        if (typeof window !== 'undefined') {
            window.addEventListener('resize', function () {
                if (document.hidden) {
                    closePeek();
                    return;
                }
                if (activeCard && popover && popover.classList.contains('s4t-active')) {
                    updatePosition(activeCard, popover);
                }
            });
        }

        document.addEventListener('scroll', function (event) {
            // If scrolling the board (not inside the popover), close peek to avoid misalignments
            if (popover && popover.classList.contains('s4t-active') && (!event.target || !popover.contains(event.target))) {
                closePeek();
            }
        }, true);

        // MutationObserver to mount icons on dynamically rendered cards and detect card modal edits
        if (typeof MutationObserver !== 'undefined' && document.body) {
            new MutationObserver(function (mutations) {
                checkModalRoute();
                if (popover && popover.classList.contains('s4t-active') && isCardModalOpen()) {
                    closePeek();
                }
                var shouldMount = false;
                var commentOrChecklistSelector = '.comment-container, .phenom-comment, .current-comment, .action-comment, [data-testid="action-comment"], [data-testid="card-back-comment"], [data-testid="comment-content"], [data-testid="comment-text"], .checklist-item, [data-testid="check-item-container"], .card-detail-item, [data-testid="card-description-editor"]';

                for (var i = 0; i < mutations.length; i++) {
                    var m = mutations[i];
                    if (m.target && m.target.nodeType === 1) {
                        if (m.target.closest && m.target.closest('.s4t-card-peek-popover, .s4t-card-peek-backdrop')) continue;
                        if (lastModalShortLink && m.target.closest && m.target.closest(commentOrChecklistSelector)) {
                            invalidateCache(lastModalShortLink);
                        }
                    }
                    if (m.addedNodes && m.addedNodes.length > 0) {
                        for (var n = 0; n < m.addedNodes.length; n++) {
                            var node = m.addedNodes[n];
                            if (node.nodeType === 1 && (
                                node.classList.contains('s4t-card-peek-btn') ||
                                node.classList.contains('s4t-card-peek-footer') ||
                                node.classList.contains('s4t-card-peek-popover') ||
                                node.classList.contains('s4t-card-peek-backdrop')
                            )) {
                                continue;
                            }
                            shouldMount = true;
                            break;
                        }
                    }
                    if (shouldMount && !lastModalShortLink) break;
                }
                if (shouldMount) scheduleMount();
            }).observe(document.body, { childList: true, subtree: true });
        }

        // Initial mount
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', scheduleMount);
        } else {
            scheduleMount();
        }
    }

    return {
        computePosition: computePosition,
        extractCommentHeadings: extractCommentHeadings,
        safeRenderDescription: safeRenderDescription,
        descriptionText: descriptionText,
        normalizeCommentKey: normalizeCommentKey,
        isCommentHeadingPresent: isCommentHeadingPresent,
        createPeekButton: createPeekButton,
        createCopyDescriptionButton: createCopyDescriptionButton,
        isCardModalOpen: isCardModalOpen,
        open: openPeek,
        close: closePeek,
        mount: mountCards,
        invalidate: invalidateCache,
        fetchCardData: fetchCardData,
        formatBullets: formatBullets,
        getRequiredCommentNames: getRequiredCommentNames
    };
})();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = s4tCardPeek;
}
