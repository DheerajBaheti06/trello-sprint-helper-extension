/* Card Studio in its own tab: the header and loading the board.
 * The table itself is card-editor.js, so a popup can show the same editor with its own header.
 */
(function () {
    var params = new URLSearchParams(window.location.search);
    var board = (params.get('board') || '').replace(/[^A-Za-z0-9]/g, '');
    // This tab has no Trello theme or settings of its own, so the board passes both along.
    document.documentElement.setAttribute('data-color-mode', params.get('mode') === 'light' ? 'light' : 'dark');
    if (params.get('font')) document.documentElement.style.setProperty('--s4t-font-family', params.get('font'));
    // The shared board loader asks for "/1/boards/…", which is only right on trello.com.
    $.ajaxPrefilter(function (options) { if (options.url.charAt(0) === '/') options.url = 'https://trello.com' + options.url; });

    function icon(size, paths) { return '<svg width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>'; }
    var page = $('#s4t-studio').html(
        '<div class="s4t-studio-header"><div class="s4t-studio-side">' +
            '<span class="s4t-studio-brand" aria-hidden="true">' + icon(20, '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4a3 3 0 0 1 6 0"/><path class="s4t-studio-line" d="M9 10h6"/><path class="s4t-studio-line" d="M9 13.500h6"/><path class="s4t-studio-line" d="M9 17h4"/>') + '</span>' +
            '<h1>Card Studio</h1>' +
            '<span class="s4t-studio-board" hidden></span>' +
            '</div><div class="s4t-studio-middle"></div><div class="s4t-studio-side is-end">' +
            '<label class="s4t-studio-switch" data-tooltip="Exclude Not Sure list cards"><input type="checkbox" role="switch" aria-label="Exclude Not Sure list cards"></label>' +
            '<button type="button" class="s4t-studio-icon-button s4t-studio-team">' + icon(18, '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.870M16 3.130a4 4 0 0 1 0 7.750"/><circle cx="9" cy="7" r="4"/>') + '</button>' +
            '<button type="button" class="s4t-studio-icon-button s4t-studio-cols-btn" data-studio="columns" aria-haspopup="dialog" aria-label="Columns" data-tooltip="Show, hide & reorder columns">' + icon(18, '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>') + '</button>' +
            '<button type="button" class="s4t-studio-icon-button" data-studio="refresh" aria-label="Refresh cards" data-tooltip="Refresh cards (your edits stay)">' + s4tRefreshIcon() + '</button>' +
            '<button type="button" class="s4t-studio-icon-button" data-studio="close" aria-label="Close Card Studio" data-tooltip="Close">' + icon(18, '<path d="M6 6l12 12M18 6 6 18"/>') + '</button>' +
        '</div></div>' +
        '<div class="s4t-studio-body"></div>' +
        // Only there while something is changed.
        '<footer class="s4t-studio-footer" hidden><span class="s4t-studio-changes" role="status" data-tooltip="Only on this page, not in Trello"></span><span class="s4t-studio-space"></span>' +
            '<button type="button" class="s4t-studio-discard" data-studio="discard">Discard</button>' +
            '<button type="button" class="s4t-studio-save" aria-disabled="true" data-tooltip="Saving to Trello is not ready yet">' + icon(16, '<path d="m5 12.500 4.500 4.500L19 7.500"/>') + '<span>Save Changes</span></button>' +
        '</footer>'
    );
    page.find('h1').after(s4tFeatureHelp('Card Studio', 'Edit many cards of this board in one table.', '• Edit points, title, members, list and labels in place\n• Select cards to open the floating bulk editor\n• Filter by member, list, label or search\n• Each member\'s cards, (assigned), [completed] and {remaining} points\n• Exclude Not Sure list', 'Team points follow the same rules as Members Burndown. Release and Template cards are not counted.', 'Click a value to change it. Shift-click selects a range. Select rows to bulk-edit Points, Members, List, or Labels.').addClass('s4t-studio-icon-button'));

    var editor = s4tCardEditor.mount(page.find('.s4t-studio-body')[0], {
        start: page.find('.s4t-studio-side:not(.is-end)'), middle: page.find('.s4t-studio-middle'), end: page.find('.s4t-studio-side.is-end'),
        onChange: function (count) {
            page.find('.s4t-studio-changes').text(count + (count === 1 ? ' card changed' : ' cards changed'));
            page.find('.s4t-studio-footer').prop('hidden', !count);
        }
    });

    // Both choices are remembered in this browser. Not Sure lists are left out at first, as in Members Burndown.
    function saved(key) { try { return localStorage.getItem(key); } catch (_) { return null; } }
    function save(key, value) { try { localStorage.setItem(key, value); } catch (_) { /* Works until the page is closed. */ } }
    var notSure = page.find('.s4t-studio-switch input').prop('checked', saved('s4t-studio-not-sure') !== 'shown').on('change', function () {
        editor.setExcludeNotSure(this.checked); save('s4t-studio-not-sure', this.checked ? 'left-out' : 'shown');
    });
    editor.setExcludeNotSure(notSure[0].checked);
    function setTeam(show) {
        editor.setTeam(show);
        page.find('.s4t-studio-team').attr({ 'aria-pressed': String(show), 'aria-label': 'Team points row', 'data-tooltip': show ? 'Hide the team points row' : 'Show the team points row' });
    }
    setTeam(saved('s4t-studio-team') !== 'hidden');
    page.on('click', '.s4t-studio-team', function () {
        var show = this.getAttribute('aria-pressed') !== 'true';
        setTeam(show); save('s4t-studio-team', show ? 'shown' : 'hidden');
    });

    function load() {
        var refresh = page.find('[data-studio="refresh"]');
        if (refresh.prop('disabled')) return;
        refresh.prop('disabled', true).addClass('s4t-refreshing');
        editor.setLoading(true);
        fetchBoardData(board, true, function (error, data) {
            refresh.prop('disabled', false).removeClass('s4t-refreshing');
            editor.setLoading(false);
            if (error || !data) {
                editor.setMessage('Could not load this board.', 'Check that you are signed in to Trello in this browser, then try again.', 'Try again', load);
                return;
            }
            document.title = data.name + ' · Card Studio';
            page.find('.s4t-studio-board').text(data.name).prop('hidden', false);
            editor.setBoard(data);
        });
    }

    page.on('click', '[data-studio="refresh"]', load);
    page.on('click', '[data-studio="columns"]', function () { editor.openColumns(this); });
    page.on('click', '[data-studio="close"]', function () { window.close(); });
    page.on('click', '[data-studio="discard"]', function () {
        var count = editor.changeCount();
        s4tConfirm({ title: 'Discard changes', question: count === 1 ? 'Discard the changes to 1 card?' : 'Discard the changes to ' + count + ' cards?', note: 'The cards go back to how they were last loaded from Trello.', action: 'Discard' }, editor.discard);
    });
    window.addEventListener('beforeunload', function (event) { if (editor.changeCount()) { event.preventDefault(); event.returnValue = ''; } });

    if (board) load();
    else editor.setMessage('No board selected.', 'Open a Trello board and click the Card Studio button in its toolbar.');
})();
