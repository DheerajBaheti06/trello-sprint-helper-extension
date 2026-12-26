const test = require('node:test');
const assert = require('node:assert/strict');
const cardPeek = require('../card-peek.js');

test('computePosition places popover to the right when there is space without overlapping', () => {
    const cardRect = { left: 100, right: 360, top: 200, bottom: 280, width: 260, height: 80 };
    const winWidth = 1400;
    const winHeight = 900;
    const popWidth = 420;
    const popHeight = 310;

    const pos = cardPeek.computePosition(cardRect, popWidth, popHeight, winWidth, winHeight);

    assert.equal(pos.placement, 'right');
    assert.ok(pos.left >= cardRect.right, 'Popover must be strictly to the right of the card');
    assert.ok(pos.left + popWidth <= winWidth, 'Popover must fit within window width');
    assert.ok(pos.top >= 0 && pos.top + popHeight <= winHeight, 'Popover must fit within window height');
});

test('computePosition flips to the left when right side has insufficient space', () => {
    const cardRect = { left: 1050, right: 1350, top: 200, bottom: 280, width: 300, height: 80 };
    const winWidth = 1400;
    const winHeight = 900;
    const popWidth = 420;
    const popHeight = 310;

    const pos = cardPeek.computePosition(cardRect, popWidth, popHeight, winWidth, winHeight);

    assert.equal(pos.placement, 'left');
    assert.ok(pos.left + popWidth <= cardRect.left, 'Popover must be strictly to the left of the card');
    assert.ok(pos.left >= 0, 'Popover must not overflow left window edge');
    assert.ok(pos.top >= 0 && pos.top + popHeight <= winHeight, 'Popover must fit within window height');
});

test('computePosition clamps vertical position when card is near the bottom edge', () => {
    const cardRect = { left: 100, right: 360, top: 750, bottom: 850, width: 260, height: 100 };
    const winWidth = 1400;
    const winHeight = 900;
    const popWidth = 420;
    const popHeight = 310;

    const pos = cardPeek.computePosition(cardRect, popWidth, popHeight, winWidth, winHeight);

    assert.ok(pos.top + popHeight <= winHeight, `Popover top (${pos.top}) + height (${popHeight}) must not exceed winHeight (${winHeight})`);
    assert.ok(pos.top >= 10, 'Popover must stay within top boundary');
});

test('extractCommentHeadings identifies H1-H3 markdown headings from comment actions', () => {
    const actions = [
        {
            data: {
                text: '## Tech Design:\nHere is the proposed design.\n### Test Cases -\n1. Test login\n2. Test logout'
            }
        },
        {
            data: {
                text: '# Branch: feature/sprint-helper\nSome notes.'
            }
        },
        {
            data: {
                text: 'Just regular conversation without any heading.'
            }
        }
    ];

    const headings = cardPeek.extractCommentHeadings(actions);

    assert.ok(headings.includes('tech design'));
    assert.ok(headings.includes('test cases'));
    assert.ok(headings.includes('branch'));
    assert.ok(headings.length >= 3);
});

test('extractCommentHeadings handles empty, missing, or malformed action data safely', () => {
    assert.deepEqual(cardPeek.extractCommentHeadings([]), []);
    assert.deepEqual(cardPeek.extractCommentHeadings([{}, { data: null }, { data: { text: null } }]), []);
});

test('safeRenderDescription escapes dangerous HTML and formats markdown', () => {
    const attack = '<script>alert(1)</script><img src=x onerror=alert(2)>';
    const renderedAttack = cardPeek.safeRenderDescription(attack);

    assert.ok(!renderedAttack.includes('<script'));
    assert.ok(!renderedAttack.includes('<img'));
    assert.ok(renderedAttack.includes('&lt;script&gt;'));

    const markdown = '**Scope details** with `const a = 1;` and *notes*';
    const renderedMarkdown = cardPeek.safeRenderDescription(markdown);

    assert.ok(renderedMarkdown.includes('<strong>Scope details</strong>'));
    assert.ok(renderedMarkdown.includes('<code>const a = 1;</code>'));
    assert.ok(renderedMarkdown.includes('<em>notes</em>'));

    const empty = cardPeek.safeRenderDescription('');
    assert.ok(empty.includes('No description provided'));
});

test('isCommentHeadingPresent matches various comment heading formats and casings', () => {
    // TESTCASES variations matching 'Test Cases'
    assert.ok(cardPeek.isCommentHeadingPresent(['testcases'], 'Test Cases'));
    assert.ok(cardPeek.isCommentHeadingPresent(['TESTCASES'], 'Test Cases'));
    assert.ok(cardPeek.isCommentHeadingPresent(['test-cases'], 'Test Cases'));
    assert.ok(cardPeek.isCommentHeadingPresent(['test_cases'], 'Test Cases'));
    assert.ok(cardPeek.isCommentHeadingPresent(['test cases'], 'Test Cases'));

    // Reverse: required name is 'TESTCASES'
    assert.ok(cardPeek.isCommentHeadingPresent(['test cases'], 'TESTCASES'));
    assert.ok(cardPeek.isCommentHeadingPresent(['Test Cases'], 'TESTCASES'));
    assert.ok(cardPeek.isCommentHeadingPresent(['testcases'], 'TESTCASES'));

    // Branch variations
    assert.ok(cardPeek.isCommentHeadingPresent(['branch'], 'Branch'));
    assert.ok(cardPeek.isCommentHeadingPresent(['branches'], 'Branch'));
    assert.ok(cardPeek.isCommentHeadingPresent(['Branches'], 'Branch'));

    // Tech Design variations
    assert.ok(cardPeek.isCommentHeadingPresent(['tech design'], 'Tech Design'));
    assert.ok(cardPeek.isCommentHeadingPresent(['technical design'], 'Tech Design'));
    assert.ok(cardPeek.isCommentHeadingPresent(['tech-design'], 'Tech Design'));

    // Non-matching
    assert.ok(!cardPeek.isCommentHeadingPresent(['random heading'], 'Test Cases'));
    assert.ok(!cardPeek.isCommentHeadingPresent([], 'Branch'));
});

test('cardPeek.close runs safely without errors', () => {
    assert.doesNotThrow(() => {
        cardPeek.close();
    });
});

test('card-peek.js includes Description / Scope header title and lifecycle listeners', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const src = fs.readFileSync(path.join(__dirname, '../card-peek.js'), 'utf8');

    assert.ok(src.includes('Description / Scope'), 'Must include "Description / Scope" as the section title');
    assert.ok(src.includes("window.addEventListener('blur', closePeek)"), 'Must close peek on window blur');
    assert.ok(src.includes("document.addEventListener('visibilitychange', closePeek)"), 'Must close peek on visibilitychange');
    assert.ok(src.includes("popover.addEventListener('pointerleave', function (e) {"), 'Must handle popover pointerleave with activeCard transition check');
    assert.ok(src.includes("bindCardListeners(card)"), 'Must bind hover listeners to activeCard');
    assert.ok(src.includes("document.addEventListener('pointerdown'"), 'Must dismiss peek on outside pointerdown');
    assert.ok(src.includes("document.addEventListener('pointermove'"), 'Must maintain hover zone in pointermove');
});

test('sprint-helper.css has safe backdrop pointer-events, hidden inactive popover, and inline checklist item spacing', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const css = fs.readFileSync(path.join(__dirname, '../sprint-helper.css'), 'utf8');

    assert.ok(css.includes('.s4t-card-peek-backdrop.s4t-active {\n    opacity: 1;\n    pointer-events: none;'), 'Active backdrop must have pointer-events: none');
    assert.ok(css.includes('visibility: hidden;\n    pointer-events: none;'), 'Inactive popover must have visibility: hidden and pointer-events: none');
    assert.ok(css.includes('justify-content: flex-start;'), 'Checklist items must not space-between count from name');
    assert.ok(css.includes('flex: 0 1 auto;'), 'Checklist name must not stretch to push count far right');
});

test('cardPeek.invalidate clears cache entries safely', () => {
    assert.equal(typeof cardPeek.invalidate, 'function');
    assert.doesNotThrow(() => {
        cardPeek.invalidate('card123');
        cardPeek.invalidate(); // full clear
    });
});

test('createPeekButton uses bold fi-tr-registration-paper icon with vector SVG', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const src = fs.readFileSync(path.join(__dirname, '../card-peek.js'), 'utf8');

    assert.ok(src.includes('class="fi fi-tr-registration-paper"'), 'Must have fi-tr-registration-paper class');
    assert.ok(src.includes('viewBox="0 0 512 512"'), 'Must have 512x512 viewBox for registration paper icon');
    assert.ok(src.includes('stroke-width="24"'), 'Must have stroke-width 24 for bold icon lines');
    assert.ok(src.includes('stroke="currentColor"'), 'Must have stroke=currentColor for bold vector outline');
    assert.ok(src.includes('REGISTRATION_PAPER_ICON'), 'Must define registration paper icon constant');
});

test('createCopyDescriptionButton creates styled copy button and handles copy feedback', async () => {
    function createMockElement(tagName) {
        const classList = new Set();
        const attributes = {};
        const listeners = {};
        const el = {
            tagName: tagName.toUpperCase(),
            classList: {
                add: (c) => classList.add(c),
                remove: (c) => classList.delete(c),
                contains: (c) => classList.has(c),
                toggle: (c, val) => {
                    if (val === undefined) val = !classList.has(c);
                    if (val) classList.add(c); else classList.delete(c);
                    return val;
                }
            },
            get className() {
                return Array.from(classList).join(' ');
            },
            set className(val) {
                classList.clear();
                (val || '').split(/\s+/).filter(Boolean).forEach(c => classList.add(c));
            },
            setAttribute: (k, v) => { attributes[k] = String(v); },
            getAttribute: (k) => attributes[k] !== undefined ? attributes[k] : null,
            hasAttribute: (k) => k in attributes,
            removeAttribute: (k) => { delete attributes[k]; },
            addEventListener: (event, handler) => {
                listeners[event] = listeners[event] || [];
                listeners[event].push(handler);
            },
            removeEventListener: (event, handler) => {
                if (!listeners[event]) return;
                listeners[event] = listeners[event].filter(h => h !== handler);
            },
            dispatchEvent: (event) => {
                const handlers = listeners[event.type] || [];
                for (const h of handlers) h(event);
                return true;
            },
            click: function () {
                this.dispatchEvent({ type: 'click', preventDefault() {}, stopPropagation() {} });
            },
            appendChild: function (child) { return child; },
            remove: function () {},
            innerHTML: '',
            textContent: '',
            disabled: false
        };
        return el;
    }

    const prevDoc = global.document;
    const prevNav = global.navigator;

    global.document = {
        createElement: (tag) => createMockElement(tag),
        dispatchEvent: () => true
    };

    let copiedText = null;
    global.navigator = {
        clipboard: {
            writeText: async (text) => {
                copiedText = text;
                return true;
            }
        }
    };

    try {
        const cardData = { desc: 'Test card description scope' };
        const btn = cardPeek.createCopyDescriptionButton(cardData);

        assert.ok(btn.classList.contains('s4t-card-copy'), 'Must have .s4t-card-copy class');
        assert.ok(btn.classList.contains('s4t-card-peek-copy-btn'), 'Must have .s4t-card-peek-copy-btn class');
        assert.equal(btn.getAttribute('aria-label'), 'Copy description');
        assert.equal(btn.getAttribute('title'), null, 'Must NOT have title attribute to prevent browser native tooltip');
        assert.equal(btn.getAttribute('data-tooltip'), 'Copy description', 'Must have data-tooltip attribute for custom tooltip');

        // Simulate click
        btn.click();
        await new Promise(r => setTimeout(r, 20));

        assert.equal(copiedText, 'Test card description scope', 'Description must be written to clipboard');
        assert.equal(btn.textContent, '✓', 'Button content must switch to checkmark');
        assert.ok(btn.hasAttribute('data-copied'), 'Button must receive [data-copied] attribute for animation');
    } finally {
        global.document = prevDoc;
        global.navigator = prevNav;
    }
});

test('sprint-helper.css styles copy button in top-right of description area with copied animation', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const css = fs.readFileSync(path.join(__dirname, '../sprint-helper.css'), 'utf8');

    assert.ok(css.includes('.s4t-card-peek-row1 {\n    position: relative;'), 'Row 1 must be relative for positioning copy button');
    assert.ok(css.includes('.s4t-card-peek-copy-btn {\n    position: absolute;\n    top: 8px;\n    right: 14px;'), 'Copy button must be absolute in top right');
    assert.ok(css.includes('.s4t-card-peek-copy-btn[data-copied] {'), 'Copy button must have [data-copied] styles');
    assert.ok(css.includes('animation: s4t-share-copied .28s ease-out;'), 'Copy button must trigger s4t-share-copied animation');
    assert.ok(css.includes('.s4t-card-peek-row1 > .s4t-card-peek-section-heading { min-height: 44px; padding-right: 52px; }'), 'The heading row above the description must leave room for the copy button');
    const src = fs.readFileSync(path.join(__dirname, '../card-peek.js'), 'utf8');
    assert.ok(src.indexOf('>Description / Scope</div>') < src.indexOf('class="s4t-card-peek-desc"'), 'The description must start under the heading row, clear of the copy button');
    assert.ok(src.includes('var POPOVER_HEIGHT = 480;') && css.includes('max-height: calc(min(480px, 100vh - 24px) - 48px);'), 'The height used to place the popup must match its tallest size');
});

test('card-peek.js immediately closes peek when a card is clicked or modal route opens', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const src = fs.readFileSync(path.join(__dirname, '../card-peek.js'), 'utf8');

    // Click handler on card surfaces
    assert.ok(src.includes("event.target.closest('[data-testid=\"list-card\"], .list-card, [data-testid=\"trello-card\"], a[href*=\"/c/\"]')"), 'Must capture card surface or card link click to close peek');
    // Pointerdown outside popover closes peek immediately
    assert.ok(src.includes('// Clicking outside the popover (including clicking the card to open it) immediately closes peek'), 'Pointerdown must close peek on outside clicks');
    // Modal route detection
    assert.ok(src.includes('if (current && popover && popover.classList.contains(\'s4t-active\')) {\n                closePeek();\n            }'), 'Must close peek immediately when route changes to /c/...');
    // MutationObserver modal check
    assert.ok(src.includes('if (isCardModalOpen() && popover && popover.classList.contains(\'s4t-active\')) {\n                    closePeek();\n                }'), 'MutationObserver must close peek if modal dialog appears');
});

test('isCardModalOpen accurately distinguishes between board shell container and an open card modal', () => {
    const prevDoc = global.document;
    const prevWin = global.window;

    try {
        global.window = { location: { pathname: '/b/board123/my-board' } };
        // Empty shell container in Trello board DOM
        global.document = {
            querySelector: (sel) => {
                if (sel.includes('[data-testid="card-back-container"]')) {
                    return { style: {}, hasAttribute: () => false };
                }
                return null;
            }
        };

        // Must NOT report modal open on board
        assert.equal(cardPeek.isCardModalOpen(), false, 'Board page with background shell must not be considered an open card modal');

        // Real open card modal
        global.document = {
            querySelector: (sel) => {
                if (sel.includes('[data-testid="card-back"]')) {
                    return {
                        style: {},
                        hasAttribute: () => false,
                        getClientRects: () => [{ width: 700, height: 600 }],
                        querySelector: (childSel) => ({ textContent: 'Card Title' })
                    };
                }
                return null;
            }
        };

        assert.equal(cardPeek.isCardModalOpen(), true, 'Visible modal with title must be recognized as open');
    } finally {
        global.document = prevDoc;
        global.window = prevWin;
    }
});

test('formatBullets converts markdown dash and asterisk list markers into round bullets', () => {
    assert.equal(cardPeek.formatBullets('- Item 1\n- Item 2'), '• Item 1\n• Item 2');
    assert.equal(cardPeek.formatBullets('* Item A\n* Item B'), '• Item A\n• Item B');
    assert.equal(cardPeek.formatBullets('+ Item X\n+ Item Y'), '• Item X\n• Item Y');
    assert.equal(cardPeek.formatBullets('  - Indented'), '  • Indented');
    // Dividers or numbers should remain untouched
    assert.equal(cardPeek.formatBullets('--- divider'), '--- divider');
    assert.equal(cardPeek.formatBullets('-10% decrease'), '-10% decrease');
});

test('safeRenderDescription renders authentic semantic nested lists with sub-bullets and headings', () => {
    const markdown = '# Scope\n- Feature A\n- Feature B\n  - Sub-feature B1\n  - Sub-feature B2\n* Feature C';
    const rendered = cardPeek.safeRenderDescription(markdown);

    assert.ok(rendered.includes('<h3 class="s4t-peek-h1">Scope</h3>'), 'Must render h3 heading for # Scope');
    assert.ok(rendered.includes('<ul>'), 'Must render ul for lists');
    assert.ok(rendered.includes('<li>Feature A'), 'Must render li for Feature A');
    assert.ok(rendered.includes('<li>Sub-feature B1'), 'Must render li for Sub-feature B1');
    assert.ok(rendered.includes('<li>Sub-feature B2'), 'Must render li for Sub-feature B2');
    assert.ok(rendered.includes('<li>Feature C'), 'Must render li for Feature C');
    // Verify nested ul exists for sub-features
    assert.ok(rendered.indexOf('<ul>') !== rendered.lastIndexOf('<ul>'), 'Must have nested <ul> for sub-bullets');
});

test('createCopyDescriptionButton copies authentic description text without hardcoded bullet replacement', async () => {
    function createMockElement(tagName) {
        const classList = new Set();
        const attributes = {};
        const listeners = {};
        return {
            tagName: tagName.toUpperCase(),
            classList: {
                add: (c) => classList.add(c),
                remove: (c) => classList.delete(c),
                contains: (c) => classList.has(c),
                toggle: (c, val) => {
                    if (val === undefined) val = !classList.has(c);
                    if (val) classList.add(c); else classList.delete(c);
                    return val;
                }
            },
            get className() {
                return Array.from(classList).join(' ');
            },
            set className(val) {
                classList.clear();
                (val || '').split(/\s+/).filter(Boolean).forEach(c => classList.add(c));
            },
            setAttribute: (k, v) => { attributes[k] = String(v); },
            getAttribute: (k) => attributes[k] !== undefined ? attributes[k] : null,
            hasAttribute: (k) => k in attributes,
            removeAttribute: (k) => { delete attributes[k]; },
            addEventListener: (event, handler) => {
                listeners[event] = listeners[event] || [];
                listeners[event].push(handler);
            },
            dispatchEvent: (event) => {
                const handlers = listeners[event.type] || [];
                for (const h of handlers) h(event);
                return true;
            },
            click: function () {
                this.dispatchEvent({ type: 'click', preventDefault() {}, stopPropagation() {} });
            },
            appendChild: function (c) { return c; },
            remove: function () {},
            innerHTML: '',
            textContent: '',
            disabled: false
        };
    }

    const prevDoc = global.document;
    const prevNav = global.navigator;

    let copied = null;
    let appendedToBody = null;

    global.document = {
        createElement: (tag) => createMockElement(tag),
        querySelector: () => null,
        dispatchEvent: () => true,
        body: {
            appendChild: (el) => { appendedToBody = el; return el; }
        }
    };
    global.navigator = {
        clipboard: {
            writeText: async (t) => { copied = t; return true; }
        }
    };

    try {
        const descText = '- Point 1\n- Point 2\n  - Sub point 2.1\n* Point 3';
        const btn = cardPeek.createCopyDescriptionButton({ desc: descText });
        btn.click();
        await new Promise(r => setTimeout(r, 20));

        assert.equal(copied, '- Point 1\n- Point 2\n  - Sub point 2.1\n- Point 3', 'Copied text must keep dashes and sub-bullets, the same as the copy button inside the card');
        assert.ok(appendedToBody, 'Screen toast must be appended to document.body outside popup');
        assert.ok(appendedToBody.classList.contains('s4t-screen-toast'), 'Toast must have s4t-screen-toast class');
    } finally {
        global.document = prevDoc;
        global.navigator = prevNav;
    }
});

test('sprint-helper.css styles peek button box, right margin, and screen toast', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const css = fs.readFileSync(path.join(__dirname, '../sprint-helper.css'), 'utf8');

    assert.ok(css.includes('margin-right: 8px;'), 'Button must have 8px right margin');
    assert.ok(css.includes('border: 1px solid var(--ds-border, #091e4224);'), 'Button must have border');
    assert.ok(css.includes('border-radius: 5px;'), 'Button must have 5px border-radius');
    assert.ok(css.includes('.s4t-card-toast.s4t-screen-toast {'), 'Must include screen toast styling');
    assert.ok(css.includes('bottom: 24px !important;'), 'Screen toast must be positioned at bottom of screen');
    assert.ok(css.includes('.s4t-peek-bullet {'), 'Must include description bullet styling');
});

test('feature-preferences.js includes Quick View (Peek Out) under Card listing with feature icons', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const content = fs.readFileSync(path.join(__dirname, '../feature-preferences.js'), 'utf8');

    assert.ok(content.includes("'Card listing'"), 'Must define Card listing group');
    assert.ok(content.includes("'cardPeek'"), 'Must define cardPeek feature id');
    assert.ok(content.includes("'Quick View (Peek Out)'"), 'Must use Quick View (Peek Out) as title');
    assert.ok(content.includes("'titlePoints'"), 'Must define titlePoints feature id under Card listing');
    assert.ok(content.includes("'View points (Quick editing)'"), 'Must use View points (Quick editing) as title');
    assert.ok(content.includes('.s4t-card-peek-btn'), 'Must include button selector');
    assert.ok(content.includes('.s4t-card-peek-popover'), 'Must include popover selector');
    assert.ok(content.includes('.s4t-card-peek-backdrop'), 'Must include backdrop selector');
    assert.ok(content.includes('featureIcons'), 'Must define featureIcons map');
    assert.ok(content.includes("['checkAll','cardCopy']"), 'Card tools Left container must only include modal controls');

    // Verify icons appear after names
    const appendTitleIndex = content.indexOf('heading.appendChild(title);');
    const appendIconIndex = content.indexOf('heading.appendChild(icon);');
    assert.ok(appendTitleIndex !== -1 && appendIconIndex !== -1, 'Must append title and icon to heading');
    assert.ok(appendTitleIndex < appendIconIndex, 'Title must be appended before icon so icon appears after name');

    // Verify Card listing is at the bottom of groups
    const cardToolsIndex = content.indexOf("['Card tools'");
    const cardListingIndex = content.indexOf("['Card listing'");
    assert.ok(cardToolsIndex !== -1 && cardListingIndex !== -1, 'Must define Card tools and Card listing groups');
    assert.ok(cardToolsIndex < cardListingIndex, 'Card listing must be positioned after Card tools at the bottom');
});

test('documentation and manifest mention Quick View and version 1.108', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '../manifest.json'), 'utf8'));
    const readme = fs.readFileSync(path.join(__dirname, '../README.md'), 'utf8');
    const changelog = fs.readFileSync(path.join(__dirname, '../CHANGELOG.md'), 'utf8');
    const workflowRules = fs.readFileSync(path.join(__dirname, '../WORKFLOW-RULES.md'), 'utf8');

    assert.equal(manifest.version, '1.108', 'Manifest version must be 1.108');
    assert.ok(manifest.content_scripts[0].js.includes('card-peek.js'), 'card-peek.js must be in manifest content scripts');

    assert.ok(readme.includes('Quick View (Peek Out)'), 'README must mention Quick View (Peek Out)');
    assert.ok(changelog.includes('## 1.108'), 'CHANGELOG must have 1.108 entry');
    assert.ok(changelog.includes('Quick View (Peek Out)'), 'CHANGELOG must mention Quick View (Peek Out)');
    assert.ok(workflowRules.includes('## Quick View (Peek Out)'), 'WORKFLOW-RULES must have Quick View section');
});

test('tooltip z-index is higher than peek popover and selector covers peek copy button', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const css = fs.readFileSync(path.join(__dirname, '../sprint-helper.css'), 'utf8');
    const sprintHelper = fs.readFileSync(path.join(__dirname, '../sprint-helper.js'), 'utf8');

    // Popover has z-index: 2147483510, tooltip must have higher z-index so it renders in front
    assert.ok(css.includes('#s4t-icon-tooltip {\n    position: fixed; z-index: 2147483647 !important;'), 'Tooltip must have max z-index to show in front of popover');
    assert.ok(sprintHelper.includes('.s4t-card-peek-copy-btn[data-tooltip]'), 'Tooltip selector must explicitly match peek copy button');
    assert.ok(/var modern = '[^']*\.s4t-card-peek-popover'/.test(sprintHelper), 'Quick View must use the main theme tooltip');
});

test('sprint-helper.css styles quick view button at member slot with right float and margin-left auto', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const css = fs.readFileSync(path.join(__dirname, '../sprint-helper.css'), 'utf8');

    assert.ok(css.includes('.s4t-card-peek-btn.s4t-at-member-slot {'), 'Must define .s4t-card-peek-btn.s4t-at-member-slot rule');
    assert.ok(css.includes('float: right !important;'), 'Must float right for classic Trello');
    assert.ok(css.includes('margin-right: 0 !important;'), 'Must clear right margin at member slot');
    assert.ok(css.includes('margin-left: auto !important;'), 'Must have margin-left: auto to push to right in flex row');
    assert.ok(css.includes('align-self: flex-end !important;'), 'Must align with bottom of card row');
    assert.ok(css.includes('.s4t-card-peek-footer {\n    display: flex;\n    align-items: center;\n    justify-content: flex-end;'), 'Footer must justify-content: flex-end');
});

test('mountCards positions quick view button at member slot when no member is assigned', () => {
    function createMockNode(tagName, className = '', attributes = {}) {
        const classList = new Set(className ? className.split(/\s+/).filter(Boolean) : []);
        const attrs = { ...attributes };
        const listeners = {};
        const children = [];
        let parent = null;

        const node = {
            nodeType: 1,
            tagName: tagName.toUpperCase(),
            children,
            get parentElement() { return parent; },
            set parentElement(p) { parent = p; },
            get firstChild() { return children[0] || null; },
            get nextSibling() {
                if (!parent) return null;
                const idx = parent.children.indexOf(node);
                return idx >= 0 && idx + 1 < parent.children.length ? parent.children[idx + 1] : null;
            },
            classList: {
                add: (c) => classList.add(c),
                remove: (c) => classList.delete(c),
                contains: (c) => classList.has(c),
                toggle: (c, val) => {
                    if (val === undefined) val = !classList.has(c);
                    if (val) classList.add(c); else classList.delete(c);
                    return val;
                }
            },
            get className() { return Array.from(classList).join(' '); },
            set className(val) {
                classList.clear();
                (val || '').split(/\s+/).filter(Boolean).forEach(c => classList.add(c));
            },
            setAttribute: (k, v) => { attrs[k] = String(v); },
            getAttribute: (k) => attrs[k] !== undefined ? attrs[k] : null,
            hasAttribute: (k) => k in attrs,
            removeAttribute: (k) => { delete attrs[k]; },
            dataset: {},
            addEventListener: (event, handler) => {
                listeners[event] = listeners[event] || [];
                listeners[event].push(handler);
            },
            removeEventListener: (event, handler) => {
                if (!listeners[event]) return;
                listeners[event] = listeners[event].filter(h => h !== handler);
            },
            dispatchEvent: (event) => {
                const handlers = listeners[event.type] || [];
                for (const h of handlers) h(event);
                return true;
            },
            appendChild: function (child) {
                if (child.parentElement) child.remove();
                child.parentElement = node;
                children.push(child);
                return child;
            },
            insertBefore: function (newChild, refChild) {
                if (newChild.parentElement) newChild.remove();
                newChild.parentElement = node;
                const idx = children.indexOf(refChild);
                if (idx === -1) children.push(newChild);
                else children.splice(idx, 0, newChild);
                return newChild;
            },
            prepend: function (child) {
                return node.insertBefore(child, children[0] || null);
            },
            remove: function () {
                if (parent) {
                    const idx = parent.children.indexOf(node);
                    if (idx !== -1) parent.children.splice(idx, 1);
                    parent = null;
                }
            },
            contains: function (target) {
                if (!target) return false;
                if (target === node) return true;
                let curr = target.parentElement;
                while (curr) {
                    if (curr === node) return true;
                    curr = curr.parentElement;
                }
                return false;
            },
            matches: function (sel) {
                const parts = sel.split(',').map(s => s.trim());
                for (let p of parts) {
                    let negClass = null;
                    const notMatch = p.match(/:not\(\.([^)]+)\)/);
                    if (notMatch) {
                        negClass = notMatch[1];
                        p = p.replace(/:not\(\.[^)]+\)/, '');
                    }
                    if (negClass && classList.has(negClass)) continue;
                    if (p.startsWith('.') && classList.has(p.slice(1))) return true;
                    const attrMatch = p.match(/^\[([a-zA-Z0-9_-]+)="([^"]+)"\]$/);
                    if (attrMatch) {
                        if (attrs[attrMatch[1]] === attrMatch[2]) return true;
                    }
                }
                return false;
            },
            querySelector: function (sel) {
                return node.querySelectorAll(sel)[0] || null;
            },
            querySelectorAll: function (sel) {
                const matches = [];
                function traverse(curr) {
                    for (const child of curr.children) {
                        if (child.matches(sel)) matches.push(child);
                        traverse(child);
                    }
                }
                traverse(node);
                return matches;
            },
            textContent: '',
            innerHTML: ''
        };
        for (const [k, v] of Object.entries(attrs)) {
            if (k.startsWith('data-')) {
                node.dataset[k.slice(5)] = v;
            }
        }
        return node;
    }

    const prevDoc = global.document;

    try {
        const root = createMockNode('div');
        global.document = {
            createElement: (tag) => createMockNode(tag),
            querySelectorAll: (sel) => root.querySelectorAll(sel),
            querySelector: (sel) => root.querySelector(sel),
            dispatchEvent: () => true
        };

        // 1. Unassigned card WITH badges:
        const unassignedCard = createMockNode('div', 'list-card', { 'data-testid': 'trello-card' });
        const unassignedDetails = createMockNode('div', '', { 'data-testid': 'card-content' });
        const unassignedBadgeRow = createMockNode('div');
        const unassignedBadges = createMockNode('div', '', { 'data-testid': 'card-front-badges' });
        unassignedBadgeRow.appendChild(unassignedBadges);
        unassignedDetails.appendChild(unassignedBadgeRow);
        unassignedCard.appendChild(unassignedDetails);
        root.appendChild(unassignedCard);

        // 2. Unassigned card WITHOUT badges:
        const emptyCard = createMockNode('div', 'list-card', { 'data-testid': 'trello-card' });
        const emptyDetails = createMockNode('div', '', { 'data-testid': 'card-content' });
        emptyCard.appendChild(emptyDetails);
        root.appendChild(emptyCard);

        // 3. Assigned card WITH members and badges:
        const assignedCard = createMockNode('div', 'list-card', { 'data-testid': 'trello-card' });
        const assignedDetails = createMockNode('div', '', { 'data-testid': 'card-content' });
        const assignedRow = createMockNode('div');
        const assignedBadges = createMockNode('div', '', { 'data-testid': 'card-front-badges' });
        const assignedMembers = createMockNode('div', '', { 'data-testid': 'card-front-members' });
        const memberAvatar = createMockNode('span', '', { 'data-testid': 'card-front-avatar' });
        assignedMembers.appendChild(memberAvatar);
        assignedRow.appendChild(assignedBadges);
        assignedRow.appendChild(assignedMembers);
        assignedDetails.appendChild(assignedRow);
        assignedCard.appendChild(assignedDetails);
        root.appendChild(assignedCard);

        // Mount cards
        cardPeek.mount();

        // Verification 1: Unassigned card with badges
        const btn1 = unassignedCard.querySelector('.s4t-card-peek-btn');
        assert.ok(btn1, 'Peek button must be mounted on unassigned card with badges');
        assert.ok(btn1.classList.contains('s4t-at-member-slot'), 'Button must receive s4t-at-member-slot on unassigned card');
        assert.equal(unassignedBadgeRow.children[unassignedBadgeRow.children.length - 1], btn1, 'Button must be placed at the trailing end (member position) of badge row');

        // Verification 2: Unassigned card without badges
        const btn2 = emptyCard.querySelector('.s4t-card-peek-btn');
        assert.ok(btn2, 'Peek button must be mounted on empty card');
        assert.ok(btn2.classList.contains('s4t-at-member-slot'), 'Button must receive s4t-at-member-slot on empty card');
        const footer = emptyCard.querySelector('.s4t-card-peek-footer');
        assert.ok(footer, 'Footer container must be created for empty card');
        assert.equal(footer.children[footer.children.length - 1], btn2, 'Button must be appended to footer');

        // Verification 3: Assigned card with members
        const btn3 = assignedCard.querySelector('.s4t-card-peek-btn');
        assert.ok(btn3, 'Peek button must be mounted on assigned card');
        assert.equal(btn3.classList.contains('s4t-at-member-slot'), false, 'Assigned card must NOT receive s4t-at-member-slot');
        assert.equal(assignedRow.children[0], btn3, 'Button must be positioned at start of row before badges on assigned card');

        // Verification 4: Dynamically assigning a member to unassignedCard moves button away from member slot
        const newMembersContainer = createMockNode('div', '', { 'data-testid': 'card-front-members' });
        const newAvatar = createMockNode('span', '', { 'data-testid': 'card-front-avatar' });
        newMembersContainer.appendChild(newAvatar);
        unassignedBadgeRow.appendChild(newMembersContainer);

        cardPeek.mount();

        const updatedBtn1 = unassignedCard.querySelector('.s4t-card-peek-btn');
        assert.ok(updatedBtn1, 'Peek button must still exist');
        assert.equal(updatedBtn1.classList.contains('s4t-at-member-slot'), false, 'Button must lose s4t-at-member-slot once member is assigned');
        assert.equal(unassignedBadgeRow.children[0], updatedBtn1, 'Button must move to start of row when member is assigned');
    } finally {
        global.document = prevDoc;
    }
});

test('quick peek row-2 column-2 excludes Test Cases from required comment names', () => {
    const prevLocalStorage = global.localStorage;
    try {
        let store = {};
        global.localStorage = {
            getItem: (k) => store[k] || null,
            setItem: (k, v) => { store[k] = String(v); },
            removeItem: (k) => { delete store[k]; },
            clear: () => { store = {}; }
        };

        // 1. Default required names must be Tech Design and Branch (excluding Test Cases)
        const defaults = cardPeek.getRequiredCommentNames();
        assert.deepEqual(defaults, ['Tech Design', 'Branch']);
        assert.ok(!defaults.includes('Test Cases'));

        // 2. Even if localStorage contains Test Cases, it must be filtered out for quick peek column-2
        global.localStorage.setItem('s4t-attention-comment-names-', 'Tech Design\nTest Cases\nBranch\nTESTCASES');
        const filtered = cardPeek.getRequiredCommentNames();
        assert.deepEqual(filtered, ['Tech Design', 'Branch']);
        assert.ok(!filtered.includes('Test Cases'));
        assert.ok(!filtered.includes('TESTCASES'));
    } finally {
        global.localStorage = prevLocalStorage;
    }
});

// The Trello API returns Markdown source; the preview and the copied text must read as the card does.
test('Quick View shows and copies the description exactly as the card shows it', () => {
    const show = (source) => cardPeek.safeRenderDescription(source).replace(/\n/g, '');
    const same = (source, html, text, note) => {
        assert.equal(show(source), html, note + ' (preview)');
        assert.equal(cardPeek.descriptionText(source), text, note + ' (copied text)');
    };

    // Reported by the user: Trello stores symbols that are plain text with a backslash.
    same('\\*\\*Cancelled Cheque (\\*\\*Contentkit update)\nThe team found an issue:\n\n- Data is not shown in QV.\n- It opens a blank image.',
        '<p>**Cancelled Cheque (**Contentkit update)<br>The team found an issue:</p><ul><li>Data is not shown in QV.</li><li>It opens a blank image.</li></ul>',
        '**Cancelled Cheque (**Contentkit update)\nThe team found an issue:\n- Data is not shown in QV.\n- It opens a blank image.', 'escaped stars');
    same('**Cheque (**update', '<p>**Cheque (**update</p>', '**Cheque (**update', 'stars that Trello does not read as bold');
    same('1\\. a\n\\- b\n\\# c\n\\[x\\] C:\\\\dir', '<p>1. a<br>- b<br># c<br>[x] C:\\dir</p>', '1. a\n- b\n# c\n[x] C:\\dir', 'other escaped symbols');

    same('Use customer_id_number, 2 * 3 * 4', '<p>Use customer_id_number, 2 * 3 * 4</p>', 'Use customer_id_number, 2 * 3 * 4', 'underscores and stars inside text');
    same('**bold _in_ side** ~~old~~ `a*b`', '<p><strong>bold <em>in</em> side</strong> <del>old</del> <code>a*b</code></p>', 'bold in side old a*b', 'formatting');
    same('A &amp; B &lt;tag&gt; &#8377;5', '<p>A &amp; B &lt;tag&gt; ₹5</p>', 'A & B <tag> ₹5', 'entities');

    const link = (url, label) => '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + (label || url) + '</a>';
    same('[https://a.co/x\\_y](https://a.co/x_y "smartCard-inline")', '<p>' + link('https://a.co/x_y') + '</p>', 'https://a.co/x_y', 'links that Trello turns into cards');
    same('See https://a.co/my_file_v2.html.', '<p>See ' + link('https://a.co/my_file_v2.html') + '.</p>', 'See https://a.co/my_file_v2.html.', 'plain addresses');
    same('[docs](https://a.co/(x))', '<p>' + link('https://a.co/(x)', 'docs') + '</p>', 'https://a.co/(x)', 'a named link: the name is shown, the URL is copied');

    same('1. One\n\n2. Two\n\n3. Three', '<ol><li>One</li><li>Two</li><li>Three</li></ol>', '1. One\n2. Two\n3. Three', 'numbers with empty lines between');
    same('3. Three\n4. Four', '<ol start="3"><li>Three</li><li>Four</li></ol>', '3. Three\n4. Four', 'a list that does not start at 1');
    same('- A\n    - B\n- C', '<ul><li>A<ul><li>B</li></ul></li><li>C</li></ul>', '- A\n  - B\n- C', 'four-space sub-bullets');
    same('- First\n  second line', '<ul><li>First<br>second line</li></ul>', '- First\nsecond line', 'a second line inside a bullet');
    same('Before\n```\nline_1 **x**', '<p>Before</p><pre><code>line_1 **x**</code></pre>', 'Before\nline_1 **x**', 'code without its closing marks');
    same('> One\n> Two', '<blockquote><p>One<br>Two</p></blockquote>', 'One\nTwo', 'quotes');
});

test('Quick View description stays safe and quick', () => {
    const show = cardPeek.safeRenderDescription;
    for (const source of ['[x](javascript:alert(1))', '[x](JaVaScript:alert(1))', '[x](&#106;avascript:alert(1))', '<javascript:alert(1)>', '![x](javascript:alert(1))', '![x](data:text/html,1)', '[x](vbscript:1)']) {
        assert.ok(!/<(?:a|img)\b/.test(show(source)), source + ' must not become a link or picture');
    }
    const html = show('[a](https://a.co/"onmouseover="x) ![b"onerror="x](https://a.co/i.png) https://a.co/<b>');
    assert.ok(!/<[^>]*\son\w+=/.test(html.replace(/"[^"]*"/g, '""')), 'Text must not add attributes');

    const started = Date.now();
    ['> a\nb\n', '- a\nb\n', '- ', '>', '[a](', '*a ', '**a', '![', '`a'].forEach((part) => {
        const long = part.repeat(16384 / part.length);
        show(long);
        cardPeek.descriptionText(long);
    });
    assert.ok(Date.now() - started < 5000, 'The longest description Trello allows must not freeze the page');
});
