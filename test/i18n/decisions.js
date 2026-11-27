// Which strings of the page script are visible text, and which are code or stored data.
// A signature is "<sink> @<function>", e.g. "arg0:toast @onAction" or "prop:detail<arg1:B.markPlayed @top".
const codeSinks = [
  /^(cmp:|key\b|case\b|test\b|callee\b|obj\.|unary:|stmt\b|throw\b)/,
  /^arg\d+:(Date|RegExp|Error|URLSearchParams|Array\(n\)\.fill|add|parse|loadScript|saveFile|fetch|login|uidOf|emptyData|logEntryFor|fbExplain|run|cmp|err|backBarHTML|pastToggle|perSide|preset|qrcode|String|e)\b/,
  /^arg\d+:(fs|db|store|localStorage|sessionStorage|document|window|app|history|provider|console|navigator|B|st|x|d|a|b|ch)\./,
  /^arg\d+:(\$|\$\$)$/,
  /^arg\d+:[\w.$()'\[\]]*\.(collection|doc|where|orderBy|addEventListener|removeEventListener|querySelector|querySelectorAll|getElementById|createElement|setAttribute|getAttribute|removeAttribute|closest|matches|setFont|normalize|toLocale\w+|startsWith|endsWith|includes|indexOf|split|replace|replaceAll|match|test|padStart|padEnd|getItem|setItem|removeItem|insertAdjacentHTML|output|rect|localeCompare|set)\b/,
  /^(arr<)*prop:(detail|id|key|email|opensAt|uid|pos|code|prompt|sensitivity|serverTimestamps|addedBy|type|status|mode|provider|place|title|name|an|bn|a|b|c|t|by|byName|displayName|f|why|action|text<arg0:URLSearchParams|day|month|weekday|year|hour|minute|second|timeZone|hour12|authMode|lgSession|lgType|plFilter|plTab|ruT)</,
  /^set:(e\.detail|opensAt|ui\.ev\.opensAt|d\.status|r\.mode|ui\.plTab|ui\.authMode|ui\.lgSession|t\.id|t\.className|b\.type|b\.className|ta\.style\.position|U\(\)\.roster\.mode|db\.|d\.user|d\.profile)/,
  /^ret:(mapsLink|mapEmbedUrl|nid|eventLink|googleCalLink|calStamp|mailtoHref|guideUrl|courtList|rosterCourtsOf|eventState|levelBlock|rangeLabel|curUid|ruleEnd|uidOf|normName|nameKeyOf|isoToEU|euToISO|pad|toLatin1)\b/,
  /^var:(flag|k|sel|KEY|key|type|st|f|uid|m|t|APP_VERSION|APP_LABEL|names|pnames|paid|FORMATS|d0|iso)\b/,
  /^arr<(var:(names|pnames|paid|FORMATS)|prop:\w+<var:(LOG_GROUPS|RULE_CLASH)|ForOfStatement|arr<prop:t<)/,
  /^arr<obj\.join @(icsText|calIcs|icsFor|ics)\b/,
  /@(seedLocalDb|sessionLabel|sessionDiff|withMoveUp)$/,   // demo data and stored log details stay English
  /@(detailT|langHTML|pickLang|setLang|tt)$/, /<var:D_(DAYS|MON|WORDS)\b/,   // the language runtime itself
  /^set:[\w.$()\[\]]*\.style\.\w+/,   // inline styles set from script (the drag and drop ghost)
  /^set:[\w.$()\[\]]*\.className\b/,   // class names set from script
];
// plain literals (no html) that are visible text: by sink, '*' = every literal there, or a list of values
const uiPlainRules = [
  [/^arg0:toast\b/, '*'], [/^prop:label<prop:action<arg1:toast\b/, '*'], [/^set:msg\b/, '*'],
  [/^set:ui\.(authErr|acErr|acInfo|joinErr|authInfo)\b/, '*'], [/^set:d\.error\b/, '*'],
  [/^ret:(fbExplain|authText|nameProblem|statusText|ago|fmtCountdown|rangeText|levelText|joinStamp)\b/, '*'],
  [/^arg0:fail\b/, '*'], [/^arg0:genToast\b/, '*'], [/^set:bp\.innerHTML\b/, '*'], [/^arg0:L\.push\b/, '*'], [/^arr<ret:listsHTML\b/, '*'],
  [/^prop:hint<prop:\w+<var:EV_DT\b/, '*'], [/^var:(ph|label|was|sum|cap|base|title|text)\b/, '*'],
  [/^prop:[\w-]+<var:(RULE_TEXT|STATE_LABEL|BUSY_LABEL)\b/, '*'],
  [/^arg1:cell\b/, '*'], [/^arg1:col\b/, '*'], [/^arg0:doc\.text\b/, '*'],
  [/^arr<obj\.filter\b/, ['Not paid', 'Part of a broken rule', 'Indoor', 'Outdoor']],
  [/^arr<arr<obj\.concat\b/, ['Everyone', 'Unknown']],
  [/^arr<arr<obj\.map\b/, ['Everything', 'Joins', 'Leaves', 'Organizer changes', 'Accounts']],
  [/^arr<obj\.map\b/, ['Time', 'Session', 'What happened', 'Type', 'Person', 'By', 'Detail']],
  [/^arg0:t @/, '*'], [/^(var:state @tabsHTML|set:state @titleFor)/, '*'], [/^arg1:dtField\b/, '*'], [/^prop:text<arg0:URLSearchParams @googleCalLink/, '*'], [/^arg0:e @icsText/, '*'],
];
// the same sinks as above are code for these exact values
const neverUi = new Set(['use strict']);
const uiPlain = (v, full) => !neverUi.has(v) && uiPlainRules.some(([re, vals]) => re.test(full) && (vals === '*' || vals.includes(v)));
// keys of chain units that are not text: urls, selectors, ids, file names, date pieces, English plural endings
const skipKeyRe = [
  /^https?:\/\//, /^mailto:/, /^#e=/, /^\{0\}T\{1\}/, /^\{0\}T\d/, /^(old|u|n):\{0\}/, /^vb\./, /^_rule_/, /^demo-/, /^seed\{0\}$/, /^\{0\}_demo-/, /^x\{0\}$/, /^l\{0\}\{1\}\{2\}$/, /^u\{0\}$/,
  /^\[data-act/, /^script\[/, /^volleyball-[\w{}-]+\.(pdf|html|ics|gif|csv)$/, /^[A-Z]+:\{0\}/, /^\{0\}#e=\{1\}$/, /^\{0\}version\.txt/, /^\{0\}@example\.com$/, /^B\{0\}$/,
];
const skipKeys = new Set(['s', 'es', 'y', 'ies', 'G', 'N', 'A', 'B']);
const skipKey = (key, full) => skipKeys.has(key) || skipKeyRe.some(r => r.test(key));
// module-level tables: their values are marked with tn() and translated where they are used
const lazyTables = ['RULE_TEXT', 'STATE_LABEL', 'BUSY_LABEL', 'EV_DT'];
module.exports = { codeSinks, uiPlain, skipKey, lazyTables };
