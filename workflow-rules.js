/* Shared, read-only help for the installed Sprint Helper extension. */
var s4tWorkflowRules = (function () {
    var dialog, launch, feedbackAnchor, load, timer, exactAnchor = false, placeAfter = false;
    var icon = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 4h7a3 3 0 0 1 3 3v14a4 4 0 0 0-4-2H4V4Z"/><path d="M14 10h6v9h-2"/><path class="s4t-rules-spark" d="m18 2 1.2 3.3L22 6.5l-2.8 1.2L18 11l-1.2-3.3L14 6.5l2.8-1.2L18 2Z"/></svg>';
    // Which popup each section belongs to. "launch" is its button on the board, so it opens exactly as if that button was clicked.
    // "popup" is the popup itself: its (i) help opens these rules on its own section.
    var features = {
        'Points & progress': { name: 'Members Burndown', launch: '#membersBurndownLink', popup: '#s4t-members-modal' },
        'Cards that may be missing from results': { name: 'Cards List', setting: 'cardsList', launch: '#s4t-cards-launch', popup: '#s4t-cards-dialog' },
        'Attention filters': { name: 'Attention filters', setting: 'attention', launch: '#s4t-attention-button', popup: '#s4t-attention-panel' },
        'EOW Update': { name: 'EOW Update', setting: 'eow', launch: '#s4t-eow-launch', popup: '#s4t-eow-dialog' },
        'Quick View (Peek Out)': { name: 'Quick View', setting: 'cardPeek', hint: 'Hover the Quick View icon on any card to open it.' },
        'Google Sheets Integration': { name: 'Push to Sheets', needsUrl: true, launch: '#membersBurndownLink', open: openSheets, icon: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>' },
        'Export Cards': { name: 'Export Cards', setting: 'exportCards', launch: '#membersBurndownLink', popup: '#s4t-export-dialog', open: function () { showExcelExport(); }, icon: '<path d="M21 10V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h6M3 9h18M9 9v12M17.500 13.500V21M14.500 18l3 3 3-3"/>' }
    };
    // What the user still has to do before the popup can open; empty when it is ready.
    function missing(feature) {
        if (feature.setting && !s4tPreferences.enabled(feature.setting)) return 'Turn on ' + feature.name + ' in Settings to open it.';
        if (feature.needsUrl && !s4tIsSheetsVerified()) return 'Add and verify your Webhook URL in Settings to open it.';
        if (feature.hint) return feature.hint;
        return document.querySelector(feature.launch) ? '' : 'Open a Trello board to use it.';
    }
    // The push popup takes its numbers from Members Burndown, so wait until that has loaded.
    function openSheets(launcher) {
        launcher.click();
        var wait = setInterval(function () {
            var modal = document.getElementById('s4t-members-modal'), push = document.getElementById('s4t-push-sheets-btn');
            if (modal && modal.getAttribute('aria-busy') === 'true') return;
            clearInterval(wait);
            if (modal && push) push.click();
        }, 100);
    }
    function inline(node, text) {
        String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/g).forEach(function (part) {
            var tag = part.startsWith('**') ? 'strong' : part.startsWith('`') ? 'code' : null;
            if (!tag) { node.appendChild(document.createTextNode(part)); return; }
            var child = document.createElement(tag); child.textContent = part.slice(tag === 'strong' ? 2 : 1, tag === 'strong' ? -2 : -1); node.appendChild(child);
        });
    }
    function render(body, markdown) {
        body.replaceChildren(); var table, list, section = body;
        markdown.split(/\r?\n/).forEach(function (line) {
            if (/^# /.test(line)) return; // The dialog already names the extension.
            if (!line.trim()) { table = null; list = null; return; }
            if (/^\|/.test(line)) {
                var cells = line.split('|').slice(1, -1).map(function (cell) { return cell.trim(); });
                if (cells.every(function (cell) { return /^:?-+:?$/.test(cell); })) return;
                var first = !table;
                if (!table) { table = document.createElement('table'); section.appendChild(table); }
                var row = table.insertRow();
                cells.forEach(function (text) { var cell = document.createElement(first ? 'th' : 'td'); if (first) cell.scope = 'col'; inline(cell, text); row.appendChild(cell); });
                return;
            }
            table = null;
            if (/^- /.test(line)) {
                if (!list) { list = document.createElement('ul'); section.appendChild(list); }
                var item = document.createElement('li'); inline(item, line.slice(2)); list.appendChild(item); return;
            }
            list = null;
            var heading = /^## /.test(line), node = document.createElement(heading ? 'h3' : 'p');
            if (heading) { section = document.createElement('section'); body.appendChild(section); }
            inline(node, heading ? line.slice(3) : line); section.appendChild(node);
            if (!heading) return;
            var row = document.createElement('div'), go = document.createElement('div');
            row.className = 's4t-workflow-heading'; go.className = 's4t-workflow-go'; row.append(node, go); section.appendChild(row);
        });
    }
    function open(trigger) {
        if (dialog) { dialog.focus(); return; }
        var previous = trigger instanceof Element ? trigger : document.activeElement;
        // Opened from a popup: start on its rules, and leave it open behind them so nothing in it is lost.
        var start = Object.keys(features).find(function (title) { return features[title].popup && previous && previous.closest(features[title].popup); });
        var opener = start && previous.closest(features[start].popup);
        dialog = document.createElement('dialog'); dialog.id = 's4t-workflow-rules'; dialog.setAttribute('aria-labelledby', 's4t-workflow-title');
        dialog.innerHTML = '<header><span class="s4t-workflow-brand">' + icon + '</span><h2 id="s4t-workflow-title">Sprint Helper · Workflow rules</h2><button type="button" aria-label="Close workflow rules"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header><div class="s4t-workflow-body" aria-busy="true">Loading workflow rules…</div>';
        var owned = dialog, body = dialog.querySelector('.s4t-workflow-body');
        // Like a docs page: the features on the left, the rules of the chosen one on the right.
        function addNav() {
            var nav = document.createElement('nav'); nav.className = 's4t-workflow-nav'; nav.setAttribute('aria-label', 'Features');
            body.querySelectorAll('section').forEach(function (section, index) {
                var title = section.querySelector('h3').textContent, feature = features[title] || {}, item = document.createElement('button'), label = document.createElement('span');
                item.type = 'button'; label.textContent = title; section.tabIndex = 0; section.setAttribute('aria-label', title);
                item.innerHTML = feature.icon ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + feature.icon + '</svg>' : s4tPreferences.icon(feature.setting || 'members');
                item.append(label); item.onclick = function () { show(index); }; nav.append(item);
            });
            body.querySelector('section').before(nav);
            show(Math.max(0, Array.from(nav.children).findIndex(function (item) { return item.textContent === start; })));
        }
        function show(selected) {
            var nav = body.querySelector('.s4t-workflow-nav');
            body.querySelectorAll('section').forEach(function (section, index) { section.hidden = index !== selected; if (index === selected) section.scrollTop = 0; });
            Array.from(nav.children).forEach(function (item, index) { item.setAttribute('aria-current', String(index === selected)); });
            nav.style.setProperty('--s4t-wf-selected', selected); nav.children[selected].scrollIntoView({ block: 'nearest', inline: 'nearest' }); check();
        }
        // A way to open the chosen feature's popup, or a note about what is missing.
        function check() {
            var section = body.querySelector('section:not([hidden])'), go = section && section.querySelector('.s4t-workflow-go'), feature = section && features[section.querySelector('h3').textContent];
            if (!go || !feature) return;
            var todo = missing(feature);
            if (go.dataset.todo === todo) return;
            go.dataset.todo = todo; go.classList.toggle('is-missing', !!todo && todo !== feature.hint);
            var button = document.createElement('button'); button.type = 'button';
            if (!todo) {
                var back = isOpen(feature);
                button.innerHTML = '<span>' + (back ? 'Back to ' : 'Open ') + feature.name + '</span><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + (back ? 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3' : 'M7 17 17 7M9 7h8v8') + '"/></svg>';
                button.onclick = function () { visit(feature); };
                go.replaceChildren(button); return;
            }
            button.textContent = 'Settings'; button.onclick = function () { close(); s4tPreferences.open(); };
            var text = todo.split('Settings');
            go.replaceChildren(text[0]); if (text.length > 1) go.append(button, text[1]);
        }
        function isOpen(feature) { return !!opener && opener.isConnected && opener === document.querySelector(feature.popup || 'none'); }
        function visit(feature) {
            if (isOpen(feature)) { close(); return; }
            var launcher = document.querySelector(feature.launch);
            if (missing(feature) || !launcher) { check(); return; }
            close();
            // Nothing that was open behind these rules may cover the popup: the one they were opened from, Settings or Members Burndown.
            var closer = opener && opener.querySelector('button[aria-label^="Close"]'); if (closer) closer.click();
            var settings = document.querySelector('#s4t-preferences-dialog .s4t-pref-close-btn'); if (settings) settings.click();
            var burndown = document.getElementById('s4t-modal-overlay'); if (burndown) burndown.remove();
            if (feature.open) feature.open(launcher); else launcher.click();
        }
        var watch = setInterval(check, 500); // The board or its buttons can appear or go away while this is open.
        function close() { clearInterval(watch); owned.close(); owned.remove(); if (dialog === owned) dialog = null; if (previous && previous.isConnected) previous.focus(); document.dispatchEvent(new Event('s4t-dismiss-tooltip')); }
        dialog.querySelector('button').onclick = close;
        dialog.addEventListener('cancel', function (event) { event.preventDefault(); close(); });
        dialog.addEventListener('keydown', function (event) { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } });
        dialog.addEventListener('click', function (event) { var r=owned.getBoundingClientRect(); if(event.target===owned&&(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom))close(); });
        document.body.appendChild(dialog); dialog.showModal(); dialog.querySelector('button').focus();
        if (!load) load = fetch(chrome.runtime.getURL('WORKFLOW-RULES.md')).then(function (response) { if (!response.ok) throw new Error('load'); return response.text(); }).catch(function (error) { load = null; throw error; });
        load.then(function (markdown) { if (owned.isConnected) { render(body, markdown); addNav(); } }, function () { if (owned.isConnected) body.textContent = 'Could not load workflow rules. Close and reopen to retry.'; }).finally(function () { body.setAttribute('aria-busy', 'false'); });
    }
    function mount() {
        timer = null;
        var headerSelector='#header,[data-testid="header-container"],[data-testid="global-header"],header[role="banner"],[role="banner"]';
        var header=document.querySelector(headerSelector);
        var root=header||document;
        var anchor = root.querySelector('button[aria-owns="feedback-menu-popover-content"], button[aria-controls="feedback-menu-popover-content"]') || Array.from(root.querySelectorAll('button, [role="button"], a')).find(function (node) {
            if (node.closest('[id^="s4t-"], [data-testid="header-notifications-button"]') || node.querySelector('[data-testid="header-notifications-button"]')) return false;
            var labelled=(node.getAttribute('aria-labelledby')||'').split(/\s+/).map(function(id){var label=document.getElementById(id);return label?label.textContent:'';}).join(' ');
            return [node.getAttribute('aria-label'), node.getAttribute('title'), node.getAttribute('data-tooltip'), node.getAttribute('data-testid'), labelled, node.textContent].some(function (text) {
                return /^feedback$/i.test((text||'').trim()) || /share\s+(?:your|ur)\s+thoughts|(?:give|send|share)[\s_-]*(?:us[\s_-]*)?feedback|feedback[\s_-]*(?:button|popover)/i.test(text||'');
            });
        });
        exactAnchor=!!anchor;
        // Never anchor to Notifications: its unread indicator can overlap
        // neighbouring controls. Until feedback is identified, use the header
        // itself, outside native notification/profile containers.
        if (!anchor && !header) return;
        // Mount beside the feedback control's wrapper, not inside a
        // fixed-width tooltip wrapper. Respect reversed header flex layouts.
        while(anchor&&anchor.parentElement&&anchor.parentElement!==header&&anchor.parentElement!==document.body){
            var parent=anchor.parentElement;
            var controls=Array.from(parent.querySelectorAll('button,[role="button"],a,input,select,textarea')).filter(function(node){return node!==launch&&!node.closest('#s4t-workflow-launch');});
            // Badges are siblings of the native button, not extra controls.
            // Keep the whole native badge/tooltip wrapper together so its
            // unread count cannot be positioned over our help button.
            if(controls.some(function(node){return node!==anchor&&!anchor.contains(node);}))break;
            anchor=parent;
        }
        feedbackAnchor = anchor;
        if (!launch) {
            launch = document.createElement('button'); launch.type = 'button'; launch.id = 's4t-workflow-launch';
            launch.innerHTML=icon+'<span>Workflow rules</span><small>Sprint Helper</small>';
            launch.setAttribute('aria-haspopup', 'dialog'); launch.setAttribute('aria-label', 'Sprint Helper workflow rules'); launch.onclick = function () { open(launch); };
        }
        if(anchor){
            var layout=getComputedStyle(anchor.parentElement);
            placeAfter=(layout.flexDirection==='row-reverse')!==(layout.direction==='rtl');
            launch.style.order=getComputedStyle(anchor).order;
            if(placeAfter){if(anchor.nextElementSibling!==launch)anchor.after(launch);}
            else if(anchor.previousElementSibling!==launch)anchor.before(launch);
        }
        else {
            launch.style.order='';
            if(launch.parentElement!==header||header.firstElementChild!==launch)header.prepend(launch);
        }
    }
    new MutationObserver(function (mutations) {
        if (exactAnchor && launch && launch.isConnected && feedbackAnchor && feedbackAnchor.isConnected && (placeAfter ? launch.previousElementSibling : launch.nextElementSibling) === feedbackAnchor) return;
        if (mutations.every(function (m) { return m.target.nodeType===1 && m.target.closest('[id^="s4t-"]'); })) return;
        if(launch&&launch.isConnected&&mutations.every(function(m){return !launch.parentElement.contains(m.target)&&!Array.from(m.addedNodes||[]).some(function(n){return n.nodeType===1&&n.contains(launch.parentElement);});}))return;
        if (!timer) timer = setTimeout(mount, 150);
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-label', 'aria-labelledby', 'aria-owns', 'aria-controls', 'title', 'data-testid'] });
    window.addEventListener('resize',function(){if(!timer)timer=setTimeout(mount,150);});
    mount();
    return { open: open };
})();
