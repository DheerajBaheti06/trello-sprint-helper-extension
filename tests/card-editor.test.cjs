const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../sprint-helper.js'), 'utf8');
const start = source.indexOf('function parsePoints(');
globalThis.parsePoints = new Function(source.slice(start, source.indexOf('\n}', start) + 2) + '; return parsePoints;')();
const editor = require('../card-editor.js');

test('Card Studio takes only the first assigned and completed points out of a title', () => {
    assert.deepEqual(editor.splitName('(5) Update report (2024) [2]'), { points: '5', title: 'Update report (2024)', done: '2' });
    assert.deepEqual(editor.splitName('(5) Fix login (2)'), { points: '5', title: 'Fix login (2)', done: '' });
    assert.deepEqual(editor.splitName('[1/3] Fix login'), { points: '3', title: 'Fix login', done: '1' });
    assert.deepEqual(editor.splitName('(?) Fix [UI] login (v2)'), { points: '?', title: 'Fix [UI] login (v2)', done: '' });
});
test('Card Studio writes points back without touching the rest of the title', () => {
    for (const name of ['(5) Update report (2024) [2]', '(1.5) Fix login', 'No points', '(?) Unknown [1]']) {
        const parts = editor.splitName(name);
        assert.equal(editor.joinName(parts.points, parts.title, parts.done), name);
    }
});
test('Card Studio accepts empty, unknown and decimal points only', () => {
    assert.deepEqual(['', '?', ' 3 ', '.5', '5.', 'abc', '-1', '1,5'].map(editor.readPoints), ['', '?', '3', '0.5', '5', null, null, null]);
});
test('Card Studio fuzzy search matches short forms and ranks exact substrings higher', () => {
    assert.ok(editor.fuzzyScore('Critical', 'ctcl') >= 0);
    assert.ok(editor.fuzzyScore('Arman Not Sure', 'arnse') >= 0);
    assert.ok(editor.fuzzyScore('Arman Not Sure', 'ar ns') >= 0);
    assert.ok(editor.fuzzyScore('Arman Not Sure', 'sure ar') >= 0);
    assert.equal(editor.fuzzyScore('Critical', 'zzz'), -1);
    assert.ok(editor.fuzzyScore('Critical', 'crit') > editor.fuzzyScore('Critical', 'ctcl'));
    assert.equal(editor.fuzzyScore('Critical', ''), 0);
});
