// sprint-helper.js watches Trello's board page for changes. This tab has no board, so those watchers stay off here:
// otherwise each of them would run on every click and key press in Card Studio.
window.MutationObserver = window.WebKitMutationObserver = function () { };
window.MutationObserver.prototype = { observe: function () { }, disconnect: function () { }, takeRecords: function () { return []; } };
