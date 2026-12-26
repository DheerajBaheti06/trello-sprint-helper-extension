const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('every Workflow rules section has a popup to open, and every setting it checks exists', () => {
    const js = read('workflow-rules.js');
    const block = js.slice(js.indexOf('var features = {'), js.indexOf('function missing('));
    const mapped = [...block.matchAll(/^ {8}'([^']+)': \{/gm)].map(match => match[1]);
    const headings = [...read('WORKFLOW-RULES.md').matchAll(/^## (.+)$/gm)].map(match => match[1].trim());
    assert.deepEqual(mapped, headings);

    const preferences = read('feature-preferences.js');
    [...block.matchAll(/setting: '([^']+)'/g)].forEach(match => {
        assert.ok(preferences.includes("['" + match[1] + "', "), match[1] + ' must be a setting');
    });
});

test('every popup with an (i) help has its own rules section to open', () => {
    const popups = [...read('workflow-rules.js').matchAll(/popup: '([^']+)'/g)].map(match => match[1]).sort();
    assert.deepEqual(popups, ['#s4t-attention-panel', '#s4t-cards-dialog', '#s4t-eow-dialog', '#s4t-export-dialog', '#s4t-members-modal']);
});
