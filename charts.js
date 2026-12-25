/* Pie charts use board snapshots; they never change Trello cards. */
function s4tChartData(board, excludeNotSure) {
    var members = new Map((board.members || []).map(function (m) { return [m.id, m.fullName || m.username || 'Member']; }));
    var labels = new Map((board.labels || []).map(function (l) { return [l.id, l.name || (l.color || 'Unnamed') + ' label']; }));
    var labelColors = new Map((board.labels || []).map(function(l){return [l.id,l.color];}));
    var excluded = new Set((board.lists || []).filter(function (l) { return l.closed || (excludeNotSure && /\bnot[\s_-]*sure\b/i.test(l.name)); }).map(function (l) { return l.id; }));
    var dev = new Map(), label = new Map(), devCards = new Map();
    function add(map, id, name, value) { if (!map.has(id)) map.set(id,{id:id,name:name,value:0}); map.get(id).value += value; }
    (board.cards || []).forEach(function (card) {
        if (card.closed || excluded.has(card.idList) || s4tIsCommonCard(card)) return;
        var ids = Array.from(new Set(card.idMembers || []));
        if (members.size && Array.from(members.keys()).every(function (id) { return ids.includes(id); })) return;
        (ids.length?ids:['__none__']).forEach(function(id){devCards.set(id,(devCards.get(id)||0)+1);});
        var points = parsePoints(card.name).assigned;
        if (points !== null && points > 0) {
            if (!ids.length) add(dev,'__none__','Unassigned',points);
            else ids.forEach(function (id) { add(dev,id,members.get(id) || 'Former member',points); });
        }
        var cardLabels = new Map((card.labels || []).map(function (l) { return [l.id, l.name || (l.color || 'Unnamed') + ' label']; }));
        var labelIds = Array.from(new Set(card.idLabels || Array.from(cardLabels.keys())));
        if (!labelIds.length) {add(label,'__none__','No labels',1);label.get('__none__').points=(label.get('__none__').points||0)+(points||0);}
        else labelIds.forEach(function (id) { add(label,id,labels.get(id) || cardLabels.get(id) || 'Unnamed label',1);var cardLabel=(card.labels||[]).find(function(l){return l.id===id;});label.get(id).points=(label.get(id).points||0)+(points||0);label.get(id).color=labelColors.has(id)?labelColors.get(id):(cardLabel&&cardLabel.color)||null; });
    });
    function sorted(map) { return Array.from(map.values()).map(function (entry) { entry.value = Math.round(entry.value*100)/100; return entry; }).sort(function (a,b) { return b.value-a.value || a.name.localeCompare(b.name); }); }
    return {dev:sorted(dev).map(function(item){item.cards=devCards.get(item.id)||0;item.points=item.value;return item;}),labels:sorted(label).map(function(item){item.cards=item.value;item.points=Math.round((item.points||0)*100)/100;return item;})};
}

// Picture and initials for one developer slice; same picture rules as Members Burndown.
function s4tChartFace(board, id) {
    var member=((board&&board.members)||[]).find(function(m){return m.id===id;});
    if(!member)return {photo:'',initials:''};
    var url=member.avatarUrl?member.avatarUrl+'/50.png':member.avatarHash?'https://trello-members.s3.amazonaws.com/'+member.id+'/'+member.avatarHash+'/50.png':'';
    var name=member.fullName||member.username||'';
    return {
        photo:typeof s4tSafeAvatarUrl==='function'?s4tSafeAvatarUrl(url):'',
        initials:member.initials||name.trim().split(/\s+/).map(function(word){return word[0]||'';}).join('').toUpperCase().slice(0,2)
    };
}

function s4tChartLabelColor(color) {
    var tones = {
        green:['#baf3db','#4bce97','#1f845a'],yellow:['#f8e6a0','#f5cd47','#946f00'],orange:['#fedec8','#fea362','#c25100'],red:['#ffd5d2','#f87168','#c9372c'],
        purple:['#dfd8fd','#9f8fef','#6e5dc6'],blue:['#cce0ff','#579dff','#0c66e4'],sky:['#c6edfb','#6cc3e0','#227d9b'],lime:['#d3f1a7','#94c748','#5b7f24'],pink:['#fdd0ec','#e774bb','#ae4787'],black:['#dcdfe4','#8590a2','#626f86']
    };
    var parts=String(color||'').split('_'), base=parts[0], shade=parts[1];
    if(!tones[base])return '#8590a2';
    var tokenBase={sky:'teal',lime:'lime',black:'gray'}[base]||base;
    return 'var(--ds-background-accent-'+tokenBase+'-'+(shade==='light'?'subtler':shade==='dark'?'bolder':'subtle')+', '+tones[base][shade==='light'?0:shade==='dark'?2:1]+')';
}

function s4tChartCopyFields(tab, saved) {
    var keys=['name','points','cards','percentage'],defaults=tab==='labels'?['name','cards','percentage']:['name','points'];
    var fields=[],seen=new Set();
    if(Array.isArray(saved))saved.forEach(function(field){if(field&&keys.includes(field.key)&&!seen.has(field.key)){fields.push({key:field.key,enabled:field.enabled!==false});seen.add(field.key);}});
    keys.forEach(function(key){if(!seen.has(key))fields.push({key:key,enabled:defaults.includes(key)});});
    return fields;
}
function s4tChartCopyLine(item,total,fields) {
    var values={name:item.name,points:item.points+' points',cards:item.cards+' cards',percentage:(total?item.value/total*100:0).toFixed(1)+'%'};
    var selected=fields.filter(function(field){return field.enabled;});
    return selected.map(function(field,i){return (i?(selected[i-1].key==='name'?' — ':' · '):'')+values[field.key];}).join('');
}
function s4tChartCopyText(board, excludeNotSure, tab, fields) {
    var series=s4tChartData(board,excludeNotSure)[tab]||[],total=series.reduce(function(sum,item){return sum+item.value;},0);
    fields=s4tChartCopyFields(tab,fields);
    return series.map(function(item){return s4tChartCopyLine(item,total,fields);}).filter(Boolean).join('\n');
}

var s4tOpenCharts = (function () {
    var overlay, peekWindow, peekChart, openingPeek = false;
    function enabled(){return typeof s4tPreferences==='undefined'||s4tPreferences.enabled('charts');}
    if(typeof document!=='undefined') document.addEventListener('s4t-preferences-changed',function(){
        if(peekWindow&&!peekWindow.closed&&typeof s4tPreferences!=='undefined')peekWindow.document.documentElement.style.setProperty('--s4t-font-family',s4tPreferences.fontFamily());
        if(enabled())return;
        if(overlay){overlay.remove();overlay=null;}
        if(peekWindow&&!peekWindow.closed)peekWindow.close();
        peekWindow=null;
    });
    var copyPreferences={},copyKey='s4t-chart-copy-template-v1';
    function readFields(tab){try{var saved=JSON.parse(localStorage.getItem(copyKey)||'{}');if(saved&&typeof saved==='object')copyPreferences=saved;}catch(_){}return s4tChartCopyFields(tab,copyPreferences[tab]);}

    var iconStart='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
    var icons={
        pie:iconStart+'<path d="M10 3a9 9 0 1 0 11 11H10V3Z"/><path class="s4t-chart-wedge" d="M14 2v8h8a9 9 0 0 0-8-8Z"/></svg>',
        options:iconStart+'<path d="m6 9 6 6 6-6"/></svg>',
        popout:iconStart+'<path d="M9 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/><path d="M14 3h7v7M21 3l-9 9"/></svg>',
        refresh:iconStart+'<path d="M20 11a8 8 0 1 0-2.3 6.3"/><path d="M20 4v7h-7"/></svg>',
        person:iconStart+'<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c0-4 3.4-6.5 7.5-6.5s7.5 2.5 7.5 6.5"/></svg>',
        close:iconStart+'<path d="M6 6l12 12M18 6 6 18"/></svg>'
    };
    // Resolved values of these are copied into the pop-out window.
    var themeKeys=['band','on-band','band-muted','band-well','band-line','canvas','card','tile','skeleton','border','text','muted','accent','accent-soft','accent-border','danger','danger-soft','tip-bg','tip-text','scrollbar','shadow','card-shadow'].map(function(name){return '--s4t-chart-'+name;});

    var css = `
/* Main extension theme (same values as the Settings popup). The colours sit on the overlay,
   and the pop-out window receives a resolved copy because it has no Trello theme of its own. */
.s4t-chart-overlay{
--s4t-chart-scrim:rgba(9,30,66,.42);--s4t-chart-band:#0f766e;--s4t-chart-on-band:#fff;--s4t-chart-band-muted:#f0fdfa;--s4t-chart-band-well:rgba(9,30,66,.24);--s4t-chart-band-line:rgba(255,255,255,.28);
--s4t-chart-canvas:#f4f5f7;--s4t-chart-card:#fff;--s4t-chart-tile:#f4f5f7;--s4t-chart-skeleton:#e4e7eb;--s4t-chart-border:var(--ds-border,#dfe1e6);--s4t-chart-text:var(--ds-text,#172b4d);--s4t-chart-muted:var(--ds-text-subtle,#626f86);
--s4t-chart-accent:#0f766e;--s4t-chart-accent-soft:rgba(15,118,110,.10);--s4t-chart-accent-border:rgba(15,118,110,.24);--s4t-chart-danger:#c9372c;--s4t-chart-danger-soft:rgba(201,55,44,.08);
--s4t-chart-tip-bg:#172b4d;--s4t-chart-tip-text:#fff;--s4t-chart-scrollbar:rgba(9,30,66,.20);--s4t-chart-shadow:0 24px 60px rgba(9,30,66,.28),0 4px 16px rgba(9,30,66,.10);--s4t-chart-card-shadow:0 1px 2px rgba(9,30,66,.08),0 4px 12px rgba(9,30,66,.05);
color-scheme:light;position:fixed;inset:0;z-index:2147483600;display:grid;place-items:center;padding:16px;background:var(--s4t-chart-scrim);backdrop-filter:blur(8px) saturate(115%);-webkit-backdrop-filter:blur(8px) saturate(115%);animation:s4t-chart-fade .18s ease-out both}
:is([data-color-mode="dark"],[data-theme="dark"],.theme-dark,.dark-theme) .s4t-chart-overlay{
--s4t-chart-scrim:rgba(0,0,0,.66);--s4t-chart-band:color-mix(in srgb,#0f766e 62%,#101214);--s4t-chart-band-well:rgba(0,0,0,.28);--s4t-chart-band-line:rgba(255,255,255,.18);
--s4t-chart-canvas:#181c20;--s4t-chart-card:#22272b;--s4t-chart-tile:#2e353b;--s4t-chart-skeleton:#2e353b;--s4t-chart-border:#343d46;--s4t-chart-text:#e6edf3;--s4t-chart-muted:#9fadbc;
--s4t-chart-accent:#14b8a6;--s4t-chart-accent-soft:rgba(20,184,166,.14);--s4t-chart-accent-border:rgba(20,184,166,.30);--s4t-chart-danger:#f87171;--s4t-chart-danger-soft:rgba(248,113,113,.10);
--s4t-chart-tip-bg:#e6edf3;--s4t-chart-tip-text:#101214;--s4t-chart-scrollbar:rgba(255,255,255,.18);--s4t-chart-shadow:0 28px 72px rgba(0,0,0,.72),0 0 0 1px #343d46;--s4t-chart-card-shadow:0 1px 2px rgba(0,0,0,.32);color-scheme:dark}

.s4t-chart-dialog{box-sizing:border-box;width:min(960px,94vw);height:min(660px,94vw,92vh);position:relative;display:flex;flex-direction:column;overflow:hidden;background:var(--s4t-chart-canvas);color:var(--s4t-chart-text);border:0;border-radius:20px;box-shadow:var(--s4t-chart-shadow);font:14px/1.4 var(--s4t-font-family, system-ui, sans-serif);animation:s4t-chart-open .26s cubic-bezier(.16,1,.3,1) both}
.s4t-chart-dialog button{box-sizing:border-box;min-height:0;margin:0;padding:0;border:0;border-radius:8px;background:transparent;color:inherit;box-shadow:none;font:inherit;cursor:pointer;transition:background-color .15s ease,border-color .15s ease,color .15s ease,transform .16s cubic-bezier(.16,1,.3,1)}
.s4t-chart-dialog button[hidden]{display:none}
.s4t-chart-dialog :focus-visible{outline:2px solid var(--s4t-chart-accent);outline-offset:2px}

/* Header: one slim row. The tabs keep their place in the focus order; only their position on screen changes. */
.s4t-chart-dialog header{display:flex;align-items:center;flex-wrap:wrap;flex-shrink:0;gap:8px;padding:12px 12px 12px 20px;background:var(--s4t-chart-band);color:var(--s4t-chart-on-band)}
.s4t-chart-dialog header :focus-visible{outline-color:var(--s4t-chart-on-band)}
.s4t-chart-brand{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;width:34px;height:34px;margin-right:4px;border-radius:10px;background:#fff;color:#0f766e}
.s4t-chart-brand svg{width:21px;height:21px;overflow:visible;animation:s4t-chart-pop .42s cubic-bezier(.34,1.56,.64,1) .08s both}
.s4t-chart-brand path{transition:transform .22s cubic-bezier(.34,1.56,.64,1)}.s4t-chart-brand:hover .s4t-chart-wedge{transform:translate(2px,-2px)}
.s4t-chart-dialog h2{margin:0;padding:0;color:inherit;font-size:17px;font-weight:700;line-height:1.2;letter-spacing:-.015em}
.s4t-chart-dialog header>button,.s4t-chart-copy-control button{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;width:34px;height:34px;color:var(--s4t-chart-on-band)}
.s4t-chart-dialog header>button,.s4t-chart-copy-control{order:3}
.s4t-chart-dialog header>button:hover{background:var(--s4t-chart-band-well)}
.s4t-chart-dialog header button:active:not(:disabled) svg{transform:scale(.86)}
.s4t-chart-dialog header button:disabled{cursor:default;opacity:.55}
.s4t-chart-dialog header button svg{width:18px;height:18px;flex-shrink:0;overflow:visible;transition:transform .2s cubic-bezier(.34,1.56,.64,1)}
.s4t-chart-dialog [role=tablist]{display:flex;order:2;gap:3px;margin:0 auto;padding:3px;border-radius:10px;background:var(--s4t-chart-band-well)}
.s4t-chart-dialog [role=tab]{height:30px;padding:0 14px;border-radius:8px;color:var(--s4t-chart-band-muted);font-size:13px;font-weight:600;white-space:nowrap;transition:none}
.s4t-chart-dialog [role=tab]:hover{background:var(--s4t-chart-band-line)}
.s4t-chart-dialog [role=tab][aria-selected=true]{background:#fff;color:#0f766e}
.s4t-chart-copy-control{display:inline-flex;align-items:stretch;overflow:hidden;border-radius:9px;background:var(--s4t-chart-band-well)}
.s4t-chart-copy-control button{border-radius:0!important}.s4t-chart-dialog .s4t-chart-copy-control [data-copy-options]{position:relative;width:26px}
.s4t-chart-copy-control [data-copy-options]::before{content:"";position:absolute;left:0;top:8px;bottom:8px;width:1px;background:var(--s4t-chart-band-line)}
.s4t-chart-dialog .s4t-chart-copy-control button:hover,.s4t-chart-dialog [data-copy-options][aria-expanded=true]{background:var(--s4t-chart-band-line)}
.s4t-chart-dialog .s4t-chart-copy-control :focus-visible{outline-offset:-3px}
.s4t-chart-dialog header [data-copy-options] svg{width:14px;height:14px}.s4t-chart-dialog header [data-copy-options][aria-expanded=true] svg{transform:rotate(180deg)}
.s4t-chart-dialog header [data-chart-copy].copied{background:#fff;color:#0f766e;opacity:1}
.s4t-chart-dialog [data-chart-copy].copied span{animation:s4t-chart-pop .24s ease-out;font-weight:700}
.s4t-chart-dialog header [data-chart-copy]:hover svg{transform:translate(-1px,1px)}
.s4t-chart-dialog header [data-chart-popout]:hover svg{transform:translate(1.5px,-1.5px)}
.s4t-chart-dialog header [data-chart-refresh]:hover svg{transform:rotate(90deg)}.s4t-chart-dialog header [data-chart-refresh]:disabled svg{animation:s4t-chart-spin .9s linear infinite}
.s4t-chart-dialog header [data-chart-close]:hover svg{transform:rotate(90deg)}

/* Body: chart and legend are separate panels, the explanation is the footer */
.s4t-chart-content{display:grid;grid-template-columns:minmax(0,1.2fr) minmax(240px,1fr);grid-template-rows:minmax(0,1fr) auto auto;gap:12px;min-height:0;flex:1;overflow:hidden;overscroll-behavior:contain;padding:14px 20px 0}
.s4t-chart-panel{display:flex;flex-direction:column;box-sizing:border-box;grid-row:1;min-width:0;min-height:0;border:1px solid var(--s4t-chart-border);border-radius:16px;background:var(--s4t-chart-card);box-shadow:var(--s4t-chart-card-shadow);animation:s4t-chart-rise .28s cubic-bezier(.16,1,.3,1) both}
.s4t-chart-pie{grid-column:1;padding:16px}.s4t-chart-key{grid-column:2;animation-delay:.04s}
.s4t-chart-canvas{position:relative;flex:1;width:100%;min-height:0}
.s4t-chart-canvas svg{display:block;width:100%;height:100%;overflow:visible;animation:s4t-chart-pie .36s cubic-bezier(.16,1,.3,1) both}
.s4t-chart-slice{cursor:pointer;transition:transform .18s ease,opacity .18s ease;stroke:var(--s4t-chart-card);stroke-width:2}
.s4t-chart-dialog .s4t-chart-slice:focus-visible{outline:none;stroke:var(--s4t-chart-text);stroke-width:4}
.s4t-chart-percentage{fill:white;font:700 14px var(--s4t-font-family, system-ui, sans-serif);paint-order:stroke;stroke:#172b4d;stroke-width:3px;stroke-linejoin:round;pointer-events:none;text-anchor:middle;dominant-baseline:middle;transition:transform .18s ease,opacity .18s ease}
.s4t-chart-detail{align-self:center;box-sizing:border-box;flex-shrink:0;max-width:100%;margin:12px 0 0;padding:6px 14px;border:1px solid transparent;border-radius:999px;background:var(--s4t-chart-tile);color:var(--s4t-chart-muted);font-size:12.5px;line-height:1.4;text-align:center;overflow-wrap:anywhere;font-variant-numeric:tabular-nums;transition:background-color .15s ease,border-color .15s ease,color .15s ease}
.s4t-chart-detail.is-active{border-color:var(--s4t-chart-accent);color:var(--s4t-chart-text);font-weight:600}
.s4t-chart-key-head{display:flex;align-items:baseline;justify-content:space-between;flex-shrink:0;gap:10px;padding:12px 16px 10px;border-bottom:1px solid var(--s4t-chart-border)}
.s4t-chart-key-head strong{font-size:13.5px;font-weight:700}.s4t-chart-key-head span{color:var(--s4t-chart-muted);font-size:12px;text-align:right}
.s4t-chart-legend{display:grid;flex:1;grid-template-columns:minmax(0,1fr);grid-auto-rows:max-content;align-content:start;gap:6px;min-height:0;padding:12px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:var(--s4t-chart-scrollbar) transparent}
.s4t-chart-dialog .s4t-chart-legend button{display:flex;align-items:center;gap:10px;min-width:0;min-height:36px;padding:7px 12px;border:1px solid transparent;border-radius:10px;background:var(--s4t-chart-tile);font-size:13px;line-height:1.35;text-align:left}
.s4t-chart-dialog .s4t-chart-legend button:is(:hover,.is-active){border-color:var(--s4t-chart-border);background:var(--s4t-chart-card)}
.s4t-chart-dialog .s4t-chart-legend button[aria-pressed=true]{border-color:var(--s4t-chart-accent);background:var(--s4t-chart-card)}
.s4t-chart-dialog .s4t-chart-legend button:focus-visible{outline-offset:0}
.s4t-chart-legend i{width:12px;height:12px;flex-shrink:0;border-radius:4px;transition:transform .2s cubic-bezier(.34,1.56,.64,1)}.s4t-chart-legend button:is(:hover,.is-active) i{transform:scale(1.3)}
.s4t-chart-dialog .s4t-chart-legend button.has-face{padding-block:5px}
.s4t-chart-legend .s4t-chart-avatar{position:relative;display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:32px;height:32px;padding:2px;border:3px solid;border-radius:50%;background:var(--s4t-chart-card);background-clip:padding-box}
.s4t-chart-legend button:is(:hover,.is-active) .s4t-chart-avatar{transform:scale(1.1)}
.s4t-chart-avatar::before{content:attr(data-initials);color:var(--s4t-chart-text);font-size:10px;font-weight:700;font-style:normal;line-height:1}.s4t-chart-avatar svg{width:16px;height:16px;color:var(--s4t-chart-muted)}
.s4t-chart-avatar img{position:absolute;inset:1px;display:block;width:24px;height:24px;margin:0;border:0;border-radius:50%;background:#fff;object-fit:cover}
.s4t-chart-face{pointer-events:none;transition:transform .18s ease,opacity .18s ease}.s4t-chart-face circle{fill:#fff}.s4t-chart-face text{fill:#172b4d;font-family:var(--s4t-font-family, system-ui, sans-serif);font-weight:700;text-anchor:middle;dominant-baseline:central}.s4t-chart-face image{clip-path:circle(50%)}.s4t-chart-dialog .s4t-chart-canvas .s4t-chart-face svg{width:auto;height:auto;color:#626f86;animation:none}
.s4t-chart-legend span{min-width:0;overflow-wrap:anywhere;font-weight:500}.s4t-chart-legend b{margin-left:auto;font-size:12.5px;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
.s4t-chart-dialog .s4t-chart-legend button.copied{border-color:var(--s4t-chart-accent);background:var(--s4t-chart-accent-soft)}
.s4t-chart-dialog .s4t-chart-note{grid-column:1/-1;grid-row:3;margin:-10px -20px 0;padding:11px 20px 12px;border-top:1px solid var(--s4t-chart-border);background:var(--s4t-chart-card);color:var(--s4t-chart-muted);font-size:12px;line-height:1.45}.s4t-chart-dialog .s4t-chart-note:has(~.s4t-chart-pop-error){margin-top:2px}.s4t-chart-note strong{color:var(--s4t-chart-text);font-weight:600}
.s4t-chart-dialog .s4t-chart-pop-error{grid-column:1/-1;grid-row:2;margin:0;padding:8px 14px;border-radius:10px;background:var(--s4t-chart-danger-soft);color:var(--s4t-chart-danger);font-size:12.5px;font-weight:600}
.s4t-chart-dialog .s4t-chart-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;grid-column:1/-1;grid-row:1;flex:1;margin:0 0 -4px;padding:24px;border:1px dashed var(--s4t-chart-border);border-radius:16px;background:var(--s4t-chart-card);color:var(--s4t-chart-muted);font-weight:500;text-align:center}.s4t-chart-empty svg{width:44px;height:44px;opacity:.55}
.s4t-chart-loading{display:grid;grid-column:1/-1;grid-row:1;grid-template-columns:minmax(0,1.2fr) minmax(240px,1fr);gap:12px;margin-bottom:-4px}
.s4t-chart-loading::before,.s4t-chart-loading::after{content:"";border:1px solid var(--s4t-chart-border);border-radius:16px;background:linear-gradient(100deg,var(--s4t-chart-card) 25%,var(--s4t-chart-skeleton) 50%,var(--s4t-chart-card) 75%);background-size:200% 100%;animation:s4t-chart-load 1.2s linear infinite}

/* Copy format menu */
.s4t-chart-copy-editor{position:absolute;z-index:4;top:64px;right:12px;width:min(460px,calc(100% - 24px));box-sizing:border-box;padding:14px 16px;border:1px solid var(--s4t-chart-border);border-radius:16px;background:var(--s4t-chart-card);box-shadow:var(--s4t-chart-shadow);transform-origin:calc(100% - 130px) 0;animation:s4t-chart-menu .18s cubic-bezier(.16,1,.3,1) both}.s4t-chart-copy-editor[hidden]{display:none}
.s4t-copy-heading{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:13.5px}
.s4t-copy-editable{padding:3px 9px;border-radius:999px;background:var(--s4t-chart-tile);color:var(--s4t-chart-muted);font-size:11px;font-weight:600}
.s4t-chart-dialog .s4t-chart-copy-editor p{margin:6px 0;color:var(--s4t-chart-muted);font-size:12px}.s4t-chart-dialog .s4t-chart-copy-editor .s4t-copy-notice{color:var(--s4t-chart-danger)}.s4t-chart-dialog .s4t-chart-copy-editor .s4t-copy-notice:empty{display:none}
.s4t-chart-copy-fields{display:flex;flex-wrap:nowrap;gap:6px;margin:8px -4px 0;padding:4px 4px 8px;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:thin;scrollbar-color:var(--s4t-chart-scrollbar) transparent}
.s4t-chart-dialog .s4t-chart-copy-fields button{position:relative;display:inline-flex;align-items:center;gap:4px;flex:0 0 auto;padding:5px 7px;border:1px solid var(--s4t-chart-border);color:var(--s4t-chart-muted);font-size:12px;white-space:nowrap;cursor:grab;user-select:none}
.s4t-chart-dialog .s4t-chart-copy-fields button:hover{border-color:var(--s4t-chart-accent)}
.s4t-chart-dialog .s4t-chart-copy-fields button[aria-checked=true]{border-color:var(--s4t-chart-accent);background:var(--s4t-chart-accent-soft);color:var(--s4t-chart-text);font-weight:600}
.s4t-chart-dialog .s4t-chart-copy-fields button:focus-visible{outline-offset:1px}
.s4t-copy-grip{opacity:.6;font-size:12px;line-height:1}.s4t-copy-check{display:inline-block;width:10px;color:var(--s4t-chart-accent);font-size:11px;font-weight:700}.s4t-chart-copy-fields button[aria-checked=false] .s4t-copy-check{visibility:hidden}.s4t-chart-copy-fields .s4t-copy-selected .s4t-copy-check{animation:s4t-copy-tick .24s ease-out}
.s4t-chart-dialog .s4t-chart-copy-fields button.s4t-copy-dragging{opacity:.3;cursor:grabbing}
.s4t-chart-copy-fields [data-drop-edge]::after{content:"";position:absolute;top:-3px;bottom:-3px;width:3px;border-radius:2px;background:var(--s4t-chart-accent)}.s4t-chart-copy-fields [data-drop-edge=before]::after{left:-5px}.s4t-chart-copy-fields [data-drop-edge=after]::after{right:-5px}
.s4t-chart-dialog .s4t-chart-copy-editor .s4t-copy-example{margin:8px 0 0;padding:9px 12px;border-radius:10px;background:var(--s4t-chart-tile);color:var(--s4t-chart-text);font:12px/1.5 var(--s4t-font-family, system-ui, sans-serif);white-space:pre-wrap;overflow-wrap:anywhere}

/* Copy message and the shared tooltip */
.s4t-chart-copy-status{position:absolute;z-index:5;bottom:14px;left:50%;transform:translateX(-50%);box-sizing:border-box;width:max-content;max-width:90%;padding:7px 14px;border-radius:999px;background:var(--s4t-chart-tip-bg);color:var(--s4t-chart-tip-text);box-shadow:0 6px 20px rgba(9,30,66,.28);font-size:12.5px;font-weight:600;pointer-events:none;animation:s4t-chart-fade .16s ease-out}.s4t-chart-copy-status:empty{display:none}
.s4t-chart-tip{position:fixed;z-index:6;top:0;left:0;box-sizing:border-box;width:max-content;max-width:min(260px,calc(100vw - 16px));padding:6px 10px;border-radius:8px;background:var(--s4t-chart-tip-bg);color:var(--s4t-chart-tip-text);font:500 12px/1.4 var(--s4t-font-family, system-ui, sans-serif);opacity:0;visibility:hidden;pointer-events:none;transition:opacity .14s ease,visibility .14s}
.s4t-chart-tip.is-visible{opacity:1;visibility:visible;transition:opacity .14s ease,transform .2s cubic-bezier(.16,1,.3,1)}

/* Pop-out window */
.s4t-chart-detached{width:100%;height:100dvh;border-radius:0;box-shadow:none;animation:none}
.s4t-chart-detached header{gap:6px;padding:8px}.s4t-chart-detached :is(.s4t-chart-brand,h2){display:none}
.s4t-chart-detached [role=tablist]{flex:1 0 auto;margin:0}.s4t-chart-detached [role=tab]{flex:1;height:28px;padding:0 9px;font-size:12px}
.s4t-chart-detached .s4t-chart-copy-editor{top:56px;right:8px;width:min(460px,calc(100% - 16px));transform-origin:80% 0}
.s4t-chart-detached .s4t-chart-content{display:flex;padding:8px;overflow:hidden}
.s4t-chart-detached .s4t-chart-panel{flex:1;padding:6px;border-radius:12px}
.s4t-chart-detached .s4t-chart-canvas{display:flex;justify-content:center;align-items:center}.s4t-chart-detached .s4t-chart-canvas svg{min-height:0}
.s4t-chart-detached .s4t-chart-detail{position:absolute;bottom:6px;left:50%;transform:translateX(-50%);width:max-content;max-width:95%;margin:0;background:var(--s4t-chart-card);box-shadow:0 2px 12px rgba(0,0,0,.2);font-size:12px;pointer-events:none}
.s4t-chart-detached .s4t-chart-empty{margin:0}.s4t-chart-detached .s4t-chart-loading{flex:1;grid-template-columns:1fr;min-height:100px;margin:0}.s4t-chart-detached .s4t-chart-loading::after{display:none}

@keyframes s4t-chart-fade{from{opacity:0}}
@keyframes s4t-chart-open{from{opacity:0;transform:translateY(10px) scale(.98)}}
@keyframes s4t-chart-rise{from{opacity:0;transform:translateY(8px)}}
@keyframes s4t-chart-menu{from{opacity:0;transform:translateY(-6px) scale(.97)}}
@keyframes s4t-chart-pop{from{opacity:0;transform:scale(.4) rotate(-25deg)}}
@keyframes s4t-chart-pie{from{opacity:0;transform:scale(.88) rotate(-14deg)}}
@keyframes s4t-chart-spin{to{transform:rotate(360deg)}}
@keyframes s4t-chart-load{to{background-position:-200% 0}}
@keyframes s4t-copy-tick{from{transform:scale(.4);opacity:0}to{transform:scale(1);opacity:1}}
@media(max-width:620px){
.s4t-chart-dialog:not(.s4t-chart-detached) header{padding:10px 10px 10px 14px}.s4t-chart-dialog:not(.s4t-chart-detached) h2{margin-right:auto}
.s4t-chart-dialog:not(.s4t-chart-detached) [role=tablist]{order:4;width:100%;box-sizing:border-box}.s4t-chart-dialog:not(.s4t-chart-detached) [role=tab]{flex:1;padding:0 6px}
.s4t-chart-dialog:not(.s4t-chart-detached) .s4t-chart-content{grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(170px,1.5fr) minmax(96px,1fr) auto auto;gap:8px;padding:10px 12px 0}
.s4t-chart-dialog:not(.s4t-chart-detached) .s4t-chart-pie{padding:8px}.s4t-chart-dialog:not(.s4t-chart-detached) .s4t-chart-detail{margin-top:6px;padding:3px 12px;font-size:12px}.s4t-chart-dialog:not(.s4t-chart-detached) .s4t-chart-legend button{min-height:30px;padding:4px 10px}
.s4t-chart-dialog:not(.s4t-chart-detached) .s4t-chart-key{grid-column:1;grid-row:2}.s4t-chart-dialog:not(.s4t-chart-detached) .s4t-chart-key-head{padding:6px 12px}.s4t-chart-dialog:not(.s4t-chart-detached) .s4t-chart-legend{padding:8px}
.s4t-chart-dialog:not(.s4t-chart-detached) .s4t-chart-pop-error{grid-row:3}.s4t-chart-dialog:not(.s4t-chart-detached) .s4t-chart-note{grid-row:4;margin:-6px -12px 0;padding:8px 12px}
.s4t-chart-dialog:not(.s4t-chart-detached) :is(.s4t-chart-empty,.s4t-chart-loading){grid-row:1/3;margin-bottom:-4px}.s4t-chart-dialog:not(.s4t-chart-detached) .s4t-chart-loading{grid-template-columns:1fr;grid-template-rows:1fr .7fr;gap:8px}
}
@media(prefers-reduced-motion:reduce){.s4t-chart-overlay,.s4t-chart-dialog,.s4t-chart-dialog *,.s4t-chart-dialog *::before,.s4t-chart-dialog *::after,.s4t-chart-tip,.s4t-chart-tip.is-visible{animation:none!important;transition:none!important}}
`;
    function mount(doc, host, boardId, excludeNotSure, initial, close, detached) {
        if(typeof s4tPreferences!=='undefined'&&s4tPreferences.fontFamily)doc.documentElement.style.setProperty('--s4t-font-family',s4tPreferences.fontFamily());
        var style = doc.createElement('style'); style.textContent = css; host.appendChild(style);
        var dialog = doc.createElement('section'); dialog.className = 's4t-chart-dialog' + (detached ? ' s4t-chart-detached' : ''); dialog.setAttribute('role','dialog'); dialog.setAttribute('aria-modal','true'); dialog.setAttribute('aria-label','Sprint charts');
        dialog.innerHTML = '<header><span class="s4t-chart-brand" aria-hidden="true">'+icons.pie+'</span><h2>Charts</h2><div class="s4t-chart-copy-control" role="group" aria-label="Copy chart"><button type="button" data-chart-copy aria-label="Copy chart text" data-tip="Copy chart text"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V3H3v13h5"/></svg></button><button type="button" data-copy-options aria-label="Copy format" data-tip="Copy format" aria-expanded="false">'+icons.options+'</button></div><button type="button" data-chart-popout aria-label="Pop out chart" data-tip="Pop out chart">'+icons.popout+'</button><button type="button" data-chart-refresh aria-label="Refresh charts" data-tip="Refresh charts">'+icons.refresh+'</button><button type="button" data-chart-close aria-label="Close charts" data-tip="Close">'+icons.close+'</button><div role="tablist" aria-label="Chart type"><button type="button" role="tab" data-chart-tab="dev" aria-selected="true">Points by developer</button><button type="button" role="tab" data-chart-tab="labels">Cards by label</button></div></header><div class="s4t-chart-content" role="tabpanel"></div>';
        host.appendChild(dialog);
        // One shared tooltip glides between the controls that carry data-tip.
        var tip=doc.createElement('div'),tipHost=null,tipTimer;tip.className='s4t-chart-tip';tip.setAttribute('aria-hidden','true');host.appendChild(tip);
        function hideTip(){clearTimeout(tipTimer);tipHost=null;tip.classList.remove('is-visible');}
        function placeTip(){
            if(!tipHost||!tipHost.isConnected||!tipHost.dataset.tip){hideTip();return;}
            tip.textContent=tipHost.dataset.tip;
            var view=doc.defaultView,box=tipHost.getBoundingClientRect(),width=tip.offsetWidth,height=tip.offsetHeight;
            var left=Math.max(8,Math.min(box.left+box.width/2-width/2,view.innerWidth-width-8)),top=tipHost.closest('header')||box.top-height-8<8?box.bottom+8:box.top-height-8;
            tip.style.transform='translate('+Math.round(left)+'px,'+Math.round(top)+'px)';
            void tip.offsetWidth; // Settle the position first, so only later moves glide.
            tip.classList.add('is-visible');
        }
        function showTip(node){
            if(!node){hideTip();return;}if(node===tipHost)return;
            clearTimeout(tipTimer);tipHost=node;tipTimer=setTimeout(placeTip,tip.classList.contains('is-visible')?0:300);
        }
        dialog.addEventListener('pointerover',function(event){showTip(event.target.closest('[data-tip]'));});
        dialog.addEventListener('pointerleave',hideTip);
        dialog.addEventListener('pointerdown',hideTip);dialog.addEventListener('dragstart',hideTip);
        dialog.addEventListener('focusin',function(event){if(event.target.matches('[data-tip]:focus-visible'))showTip(event.target);});
        dialog.addEventListener('focusout',hideTip);
        var copyEditor=doc.createElement('div');copyEditor.className='s4t-chart-copy-editor';copyEditor.hidden=true;copyEditor.setAttribute('role','group');copyEditor.setAttribute('aria-label','Copy format');dialog.appendChild(copyEditor);
        var optionsButton=dialog.querySelector('[data-copy-options]');
        function closeOptions(){copyEditor.hidden=true;optionsButton.setAttribute('aria-expanded','false');}
        function renderOptions(){
            var fields=readFields(tab),dragKey=null,dropAt=null,suppressClick=false;copyEditor.replaceChildren();
            var heading=el('div',undefined,copyEditor);heading.className='s4t-copy-heading';
            el('strong',tab==='dev'?'Developer copy format':'Label copy format',heading);
            el('span','✎ Editable',heading).className='s4t-copy-editable';
            el('p','Click fields to include · Drag the grips to arrange',copyEditor);
            var chips=el('div',undefined,copyEditor);chips.className='s4t-chart-copy-fields';
            var notice=el('p','',copyEditor);notice.className='s4t-copy-notice';notice.setAttribute('role','status');
            var preview=el('p',undefined,copyEditor);preview.className='s4t-copy-example';
            function previewText(){preview.textContent='e.g. '+(snapshot?(s4tChartCopyText(snapshot,excludeNotSure,tab,fields).split('\n')[0]||'Select at least one field.'):'Loading preview…');}
            function save(){copyPreferences[tab]=fields;try{localStorage.setItem(copyKey,JSON.stringify(copyPreferences));notice.textContent='';}catch(_){notice.textContent='Could not save this format. Browser storage is unavailable.';}previewText();}
            function move(from,to){if(from<0||from===to)return;var moved=fields.splice(from,1)[0];fields.splice(to,0,moved);save();draw();chips.querySelector('[data-copy-field="'+moved.key+'"]').focus();}
            function clearDrop(){chips.querySelectorAll('[data-drop-edge]').forEach(function(node){node.removeAttribute('data-drop-edge');});}
            chips.ondragover=function(event){
                if(!dragKey)return;event.preventDefault();event.dataTransfer.dropEffect='move';clearDrop();
                var target=event.target.closest('[data-copy-field]');
                if(!target||!chips.contains(target))target=chips.lastElementChild;
                var index=fields.findIndex(function(item){return item.key===target.dataset.copyField;}),rect=target.getBoundingClientRect();
                var after=event.clientX>=rect.left+rect.width/2;
                dropAt=index+(after?1:0);target.dataset.dropEdge=after?'after':'before';
            };
            chips.ondragleave=function(event){if(!chips.contains(event.relatedTarget)){clearDrop();dropAt=null;}};
            chips.ondrop=function(event){
                if(!dragKey||dropAt===null)return;event.preventDefault();event.stopPropagation();
                var from=fields.findIndex(function(item){return item.key===dragKey;}),to=dropAt-(from<dropAt?1:0);
                clearDrop();dragKey=null;dropAt=null;suppressClick=true;move(from,to);setTimeout(function(){suppressClick=false;},0);
            };
            function draw(){chips.replaceChildren();fields.forEach(function(field,index){
                var chip=el('button',undefined,chips);chip.type='button';chip.draggable=true;chip.dataset.copyField=field.key;chip.setAttribute('role','checkbox');chip.setAttribute('aria-checked',String(field.enabled));
                var name=field.key==='name'?(tab==='dev'?'Dev name':'Label name'):field.key[0].toUpperCase()+field.key.slice(1);
                chip.setAttribute('aria-label',name);chip.dataset.tip='Click to toggle · Drag to reorder · Alt + Left/Right';chip.setAttribute('aria-description',chip.dataset.tip);
                el('span','⠿',chip).className='s4t-copy-grip';el('span',name,chip);el('span','✓',chip).className='s4t-copy-check';
                chip.onclick=function(){if(suppressClick)return;field.enabled=!field.enabled;chip.setAttribute('aria-checked',String(field.enabled));chip.classList.toggle('s4t-copy-selected',field.enabled);save();};
                chip.ondragstart=function(event){dragKey=field.key;dropAt=null;suppressClick=true;event.dataTransfer.setData('text/plain',field.key);event.dataTransfer.effectAllowed='move';chip.classList.add('s4t-copy-dragging');};
                chip.ondragend=function(){chip.classList.remove('s4t-copy-dragging');clearDrop();dragKey=null;dropAt=null;setTimeout(function(){suppressClick=false;},0);};
                chip.onkeydown=function(event){if(event.altKey&&(event.key==='ArrowLeft'||event.key==='ArrowRight')){event.preventDefault();event.stopPropagation();move(index,Math.max(0,Math.min(fields.length-1,index+(event.key==='ArrowLeft'?-1:1))));}};
            });}draw();previewText();
        }

        optionsButton.onclick=function(){if(copyEditor.hidden){renderOptions();copyEditor.hidden=false;optionsButton.setAttribute('aria-expanded','true');}else closeOptions();};
        dialog.addEventListener('pointerdown',function(event){if(!copyEditor.contains(event.target)&&!optionsButton.contains(event.target))closeOptions();});
        var copyStatus=doc.createElement('div');copyStatus.className='s4t-chart-copy-status';copyStatus.setAttribute('role','status');dialog.appendChild(copyStatus);
        var content = dialog.querySelector('.s4t-chart-content'), tab = 'dev', snapshot = initial, request = 0, selected = -1;
        var colors = ['#0c66e4','#22a06b','#af59e1','#e56910','#c9372c','#1d9aaa','#b38600','#cd519d','#6e5dc6','#6b778c'];
        function el(tag,text,parent) { var node=doc.createElement(tag); if(text!==undefined)node.textContent=text; if(parent)parent.appendChild(node); return node; }
        function message(text){var node=el('p',undefined,content);node.className='s4t-chart-empty';node.innerHTML=icons.pie;el('span',text,node);}
        function markTabs(){dialog.querySelectorAll('[role=tab]').forEach(function (button) { button.setAttribute('aria-selected',String(button.dataset.chartTab===tab)); });}
        // The initials stay underneath, so a missing or blocked picture never leaves a gap.
        function fillAvatar(node,face,color){
            node.className='s4t-chart-avatar';node.style.borderColor=color;node.setAttribute('aria-hidden','true');
            if(face.initials)node.dataset.initials=face.initials;else node.innerHTML=icons.person;
            if(!face.photo)return;
            var photo=el('img',undefined,node);photo.alt='';photo.draggable=false;photo.onerror=function(){photo.remove();};photo.src=face.photo;
        }
        // Sizes the picture to its slice; slices too thin to hold one go without.
        function drawFace(svg,face,mid,span,only){
            var half=only?1:Math.sin(Math.min(span,Math.PI)/2),r=only?34:Math.min(19,(142*half-3)/(1+half));
            if(r<8)return null;
            var far=only?0:142-r,x=180+far*Math.cos(mid),y=180+far*Math.sin(mid);
            function part(tag,parent,values){var node=doc.createElementNS(svg.namespaceURI,tag);Object.keys(values).forEach(function(name){node.setAttribute(name,values[name]);});return parent.appendChild(node);}
            var group=part('g',svg,{'class':'s4t-chart-face','aria-hidden':'true'}),inner=r-1.5;
            part('circle',group,{cx:x,cy:y,r:r});
            if(face.initials)part('text',group,{x:x,y:y,'font-size':(r*.72).toFixed(1)}).textContent=face.initials;
            else {group.insertAdjacentHTML('beforeend',icons.person);var icon=group.querySelector('svg');icon.setAttribute('x',x-r*.6);icon.setAttribute('y',y-r*.6);icon.setAttribute('width',r*1.2);icon.setAttribute('height',r*1.2);}
            if(face.photo){
                var photo=part('image',group,{x:x-inner,y:y-inner,width:inner*2,height:inner*2,preserveAspectRatio:'xMidYMid slice'});
                photo.addEventListener('load',function(){var text=group.querySelector('text');if(text)text.remove();});
                photo.addEventListener('error',function(){photo.remove();});
                photo.setAttribute('href',face.photo);
            }
            // The percentage sits just inside the picture; it is wider than tall, so the gap depends on the angle.
            return {node:group,labelAt:far-r-4-24*Math.abs(Math.cos(mid))-9*Math.abs(Math.sin(mid))};
        }
        function render() {
            selected = -1; content.replaceChildren();
            copyButton.disabled=false;
            markTabs();
            var series=s4tChartData(snapshot,excludeNotSure)[tab], total=series.reduce(function(sum,item){return sum+item.value;},0);
            if (!total) { copyButton.disabled=true; message(tab==='dev'?'No assigned points to chart.':'No cards to chart.'); return; }
            var panel=el('div',undefined,content);panel.className='s4t-chart-panel s4t-chart-pie';
            var canvas=el('div',undefined,panel); canvas.className='s4t-chart-canvas';
            var svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','12 12 336 336');svg.setAttribute('role','group');svg.setAttribute('aria-label',tab==='dev'?'Assigned points by developer':'Card-label assignments');canvas.appendChild(svg);
            var detail=el('div','Hover or use arrow keys · Enter to pin',detached ? canvas : panel);detail.className='s4t-chart-detail';detail.setAttribute('aria-live','polite');
            var key=null;
            if(!detached){
                key=el('div',undefined,content);key.className='s4t-chart-panel s4t-chart-key';
                var keyHead=el('div',undefined,key);keyHead.className='s4t-chart-key-head';
                el('strong',tab==='dev'?'Developers':'Labels',keyHead);el('span','Double-click a row to copy',keyHead);
            }
            var legend=el('div',undefined,key);legend.className='s4t-chart-legend';
            var slices=[],buttons=[],angle=-Math.PI/2;
            // Scrolls only the list, and only when the row is not fully visible.
            function reveal(index) {
                if(detached)return;
                var box=legend.getBoundingClientRect(),row=buttons[index].getBoundingClientRect(),edge=12;
                var move=row.top<box.top+edge?row.top-box.top-edge:row.bottom>box.bottom-edge?row.bottom-box.bottom+edge:0;
                if(move)legend.scrollBy({top:move,behavior:doc.defaultView.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
            }
            function activate(index, showPercentage) {
                slices.forEach(function(item,i){item.node.style.transform=i===index?'translate('+item.x+'px,'+item.y+'px)':'none';item.node.style.opacity=index<0||i===index?'1':'.6';item.node.setAttribute('aria-pressed',String(i===selected));if(item.face){item.face.style.transform=item.node.style.transform;item.face.style.opacity=item.node.style.opacity;}if(item.label){item.label.style.transform=item.node.style.transform;item.label.style.opacity=showPercentage&&i===index?'1':'0';}});
                buttons.forEach(function(button,i){button.setAttribute('aria-pressed',String(i===selected));button.classList.toggle('is-active',i===index);});
                detail.hidden=detached && index<0;detail.classList.toggle('is-active',index>=0);
                detail.textContent=index<0?'Hover or use arrow keys · Enter to pin':series[index].name+' · '+series[index].value+(tab==='dev'?' points':' cards')+' · '+(series[index].value/total*100).toFixed(1)+'%';
            }
            series.forEach(function(item,i){
                var span=item.value/total*Math.PI*2,end=angle+span,mid=angle+span/2;
                var path=doc.createElementNS(svg.namespaceURI,'path');
                if(series.length===1)path.setAttribute('d','M180 30 A150 150 0 1 1 180 330 A150 150 0 1 1 180 30 Z');
                else path.setAttribute('d','M180 180 L'+(180+150*Math.cos(angle))+' '+(180+150*Math.sin(angle))+' A150 150 0 '+(span>Math.PI?1:0)+' 1 '+(180+150*Math.cos(end))+' '+(180+150*Math.sin(end))+' Z');
                var color=tab==='labels'?s4tChartLabelColor(item.color):colors[i%colors.length];path.setAttribute('fill',color);path.setAttribute('class','s4t-chart-slice');path.setAttribute('tabindex',i===0?'0':'-1');path.setAttribute('role','button');path.setAttribute('aria-label',item.name+': '+item.value+', '+(item.value/total*100).toFixed(1)+'%');svg.appendChild(path);
                var button=el('button',undefined,legend);button.type='button';var dot=el('i',undefined,button),face=null;
                if(tab==='dev'){face=drawFace(svg,s4tChartFace(snapshot,item.id),mid,span,series.length===1);button.classList.add('has-face');fillAvatar(dot,s4tChartFace(snapshot,item.id),color);}
                else dot.style.background=color;
                el('span',item.name,button);el('b',item.value+(tab==='dev'?' points':' cards')+' · '+(item.value/total*100).toFixed(1)+'%',button);
                button.setAttribute('aria-description','Double-click to copy this row');
                button.ondblclick=function(event){event.preventDefault();copyValue(s4tChartCopyLine(item,total,readFields(tab)),button);};
                var percentage=null;
                {percentage=doc.createElementNS(svg.namespaceURI,'text');percentage.setAttribute('class','s4t-chart-percentage');percentage.setAttribute('aria-hidden','true');var away=face?face.labelAt:98;percentage.setAttribute('x',series.length===1?180:180+away*Math.cos(mid));percentage.setAttribute('y',series.length===1?(face?232:180):180+away*Math.sin(mid));percentage.textContent=(item.value/total*100).toFixed(1)+'%';svg.appendChild(percentage);}
                slices.push({node:path,face:face&&face.node,label:percentage,x:Math.cos(mid)*10,y:Math.sin(mid)*10});buttons.push(button);
                [path,button].forEach(function(node){node.onmouseenter=function(){activate(i,true)};node.onmouseleave=function(){activate(selected)};node.onfocus=function(){activate(i,true)};node.onblur=function(){activate(selected)};node.onclick=function(){selected=selected===i?-1:i;activate(selected);if(selected===i)reveal(i);};});
                function navigate(event) {
                    var next;
                    if(event.key==='ArrowRight'||event.key==='ArrowDown')next=(i+1)%series.length;
                    else if(event.key==='ArrowLeft'||event.key==='ArrowUp')next=(i+series.length-1)%series.length;
                    else if(event.key==='Home')next=0;
                    else if(event.key==='End')next=series.length-1;
                    if(next!==undefined){event.preventDefault();event.stopPropagation();slices.forEach(function(slice,n){slice.node.setAttribute('tabindex',n===next?'0':'-1');});slices[next].node.focus();activate(next,true);reveal(next);}
                    else if(event.currentTarget===path && (event.key==='Enter'||event.key===' ')){event.preventDefault();path.onclick();}
                }
                path.onkeydown=navigate;button.onkeydown=navigate;
                angle=end;
            });
            slices.forEach(function(slice){if(slice.face)svg.appendChild(slice.face);});
            slices.forEach(function(slice){if(slice.label)svg.appendChild(slice.label);});
            activate(-1);
            if(!detached){var note=el('p',undefined,content);note.className='s4t-chart-note';el('strong',snapshot.name || 'Current board',note);note.append(' · '+(excludeNotSure?'Not Sure lists excluded. ':'All lists. ')+(tab==='dev'?'Assigned points count once per assigned developer; shared cards can appear in multiple slices. Unestimated cards do not add points.':'Each label counts its cards. Multi-label cards count once per label; unlabeled cards appear under No labels.'));}
        }
        function load(force) {
            copyButton.disabled=true;
            var token=++request;content.innerHTML='<div class="s4t-chart-loading" aria-label="Loading charts"></div>';dialog.querySelector('[data-chart-popout]').disabled=true;
            dialog.querySelector('[data-chart-refresh]').disabled=true;
            fetchBoardData(boardId,force,function(error,board){
                if(token!==request||!dialog.isConnected)return;
                dialog.querySelector('[data-chart-refresh]').disabled=false;
                if(error||!board){content.replaceChildren();message('Could not load charts. Try Refresh.');return;}
                snapshot=board;dialog.querySelector('[data-chart-popout]').disabled=false;render();
            });
        }
        var copyButton=dialog.querySelector('[data-chart-copy]'),copyIcon=copyButton.innerHTML,copyTimer;
        copyButton.onclick=function(){if(snapshot&&!copyButton.disabled)copyValue(s4tChartCopyText(snapshot,excludeNotSure,tab,readFields(tab)));};
        async function copyValue(value,row){
            if(copyButton.disabled)return;
            if(!value){copyStatus.textContent='Select at least one field in Copy format.';return;}
            copyButton.disabled=true;
            try {
                var clipboard=doc.defaultView&&doc.defaultView.navigator.clipboard;
                try {if(!clipboard)throw Error();await clipboard.writeText(value);}
                catch(_) {
                    var previous=doc.activeElement,field=doc.createElement('textarea');field.value=value;field.style.cssText='position:fixed;left:-9999px';dialog.appendChild(field);
                    try {field.select();if(!doc.execCommand('copy'))throw Error();} finally {field.remove();if(previous&&previous.isConnected)previous.focus();}
                }
                copyButton.innerHTML='<span aria-hidden="true">✓</span>';copyButton.classList.add('copied');copyButton.removeAttribute('data-tip');copyStatus.textContent=row?'Row copied':'Chart text copied';if(row){row.classList.add('copied');setTimeout(function(){row.classList.remove('copied');},1600);}
            }catch(_){copyStatus.textContent='Could not copy. Please try again.';}
            finally {copyButton.disabled=false;clearTimeout(copyTimer);copyTimer=setTimeout(function(){copyButton.innerHTML=copyIcon;copyButton.classList.remove('copied');copyButton.dataset.tip='Copy chart text';copyStatus.textContent='';},1600);}
        };
        dialog.querySelectorAll('[data-chart-tab]').forEach(function(button){button.onclick=function(){tab=button.dataset.chartTab;closeOptions();if(snapshot)render();else markTabs();};});
        dialog.querySelector('[data-chart-refresh]').onclick=function(){load(true)};
        dialog.querySelector('[data-chart-close]').onclick=close;
        dialog.querySelector('[data-chart-close]').hidden=!!detached;
        var popButton=dialog.querySelector('[data-chart-popout]');popButton.hidden=!!detached;
        popButton.onclick=async function(){
            if(peekWindow && !peekWindow.closed){close();peekWindow.focus();return;}
            if(openingPeek)return;
            openingPeek=true;
            // Capture the theme and data before awaiting: the source dialog may close.
            var theme=getComputedStyle(dialog), background=theme.backgroundColor, scheme=theme.colorScheme, variables={};
            ['--ds-surface-overlay','--ds-text','--ds-text-subtle','--ds-background-neutral','--ds-background-neutral-hovered','--ds-border','--ds-background-selected','--ds-text-selected'].concat(themeKeys,['green','yellow','orange','red','purple','blue','teal','lime','pink','gray'].flatMap(function(color){return ['subtler','subtle','bolder'].map(function(tone){return '--ds-background-accent-'+color+'-'+tone;});})).forEach(function(key){variables[key]=theme.getPropertyValue(key);});
            var initialBoard=snapshot, initialTab=tab;
            try {
                var pop;
                if(window.documentPictureInPicture && window.documentPictureInPicture.requestWindow){
                    try {pop=await window.documentPictureInPicture.requestWindow({width:420,height:480,preferInitialWindowPlacement:true,disallowReturnToOpener:true});} catch(ignore) { /* Fall back when floating windows are unavailable. */ }
                }
                if(!pop)pop=window.open('about:blank','_blank','popup,width=420,height=480');
                if(!pop){
                    if(dialog.isConnected){var message=dialog.querySelector('.s4t-chart-pop-error');if(!message){message=el('p',undefined,content);message.className='s4t-chart-pop-error';message.setAttribute('role','status');}message.textContent='Could not open chart window. Allow pop-ups and try again.';}
                    return;
                }
                if(!enabled()){pop.close();return;}
                peekWindow=pop;
                pop.opener=null;pop.document.title='Sprint Helper Charts';
                pop.document.documentElement.style.colorScheme=scheme;
                pop.document.body.style.cssText='margin:0;width:100vw;height:100dvh;overflow:hidden;background:'+background;
                Object.keys(variables).forEach(function(key){if(variables[key])pop.document.documentElement.style.setProperty(key,variables[key]);});
                // A separate mount owns its close action; closing the source only removes its overlay.
                peekChart=mount(pop.document,pop.document.body,boardId,excludeNotSure,initialBoard,function(){pop.close();if(peekWindow===pop)peekWindow=null;},true);peekChart.select(initialTab);
                pop.addEventListener('pagehide',function(){if(peekWindow===pop)peekWindow=null;},{once:true});
                close();pop.focus();
            } finally {openingPeek=false;}
        };
        dialog.onkeydown=function(event){if(event.key==='Escape'&&!copyEditor.hidden){event.preventDefault();event.stopPropagation();closeOptions();optionsButton.focus();return;}if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close();}if(event.key==='Tab'){var nodes=Array.from(dialog.querySelectorAll('button:not(:disabled),[tabindex="0"]')).filter(function(n){return !n.hidden&&!n.closest('[hidden]')});var first=nodes[0],last=nodes[nodes.length-1];if(event.shiftKey&&doc.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&doc.activeElement===last){event.preventDefault();first.focus();}}};
        if(snapshot)render();else load(false);
        (detached ? dialog.querySelector('.s4t-chart-slice') || dialog.querySelector('[data-chart-tab]') : dialog.querySelector('[data-chart-tab]')).focus();
        return {
            tab:function(){return tab;},
            select:function(value){
                tab=value;if(snapshot)render();else markTabs();
                var target=dialog.querySelector(detached?'.s4t-chart-slice':'[data-chart-tab="'+value+'"]');if(target)target.focus();
            }
        };
    }
    return function () {
        if(!enabled() || overlay) return;
        var boardId=getBoardShortLink();if(!boardId)return;
        // Only one chart at a time: a pop-out closes and its chart opens here on the same tab.
        var tab=null;
        if(peekWindow&&!peekWindow.closed){tab=peekChart&&peekChart.tab();peekWindow.close();}
        peekWindow=null;peekChart=null;
        var exclude=!!document.getElementById('s4t-exclude-not-sure')?.checked, previous=document.activeElement;
        overlay=document.createElement('div');overlay.className='s4t-chart-overlay';document.body.appendChild(overlay);
        var ownedOverlay=overlay;
        function close(){ownedOverlay.remove();if(overlay===ownedOverlay)overlay=null;if(previous&&previous.isConnected)previous.focus();}
        overlay.onmousedown=function(event){if(event.target===overlay)close();};
        var chart=mount(document,overlay,boardId,exclude,null,close,false);if(tab)chart.select(tab);
    };
})();
