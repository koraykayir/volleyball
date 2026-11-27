// JavaScript port of firestore.rules for the in-memory stand-in (fakefirebase.js), so tests run with the
// permission checks the real database applies. Options (set before this script runs):
//   window.__rulesVersion = 'v19' | 'v20' | 'v21' | 'v27' | 'v28' | 'v32' (default): which generation of the rules to apply
//     v19 = published before 7 Nov (names: get needs a login, key == name.lower())
//     v20 = sent 7 Nov evening (public get, key == name.replace('İ','i').lower())
//     v21 = published 8 Nov, live with builds v21-v26 (page-computed key stored as players.nameKey; strict check for
//           ASCII names only; profiles need a self-chosen level 1-5)
//     v27 = published 22 Nov, live with build v27 (level 1-10 in players.lvl, organizers only; profile level
//           optional; joining checks the event's minLevel / maxLevel / allowUnknown)
//     v28 = published 26 Nov, live with builds v28-v31 (the player may set lvl once together with surveyAt: the
//           level questionnaire; log type level-self for that write)
//     v32 = current file (the player may set and take back cashAskedAt on the own sign-up: "I will pay cash face
//           to face"; log types cash-ask / cash-unask for that write)
//   window.__rulesLower = 'ascii' (default; what the real engine evidently does: only A-Z are lowercased)
//                       | 'full' (like JavaScript) | 'simple' (full, but İ -> i)
if (window.top !== window) { /* frames (the map embed) don't get the stand-in */ } else (function () {
  const F = window.__fake;
  const lowerMode = window.__rulesLower || 'ascii';
  const lower = s => lowerMode === 'ascii' ? String(s).replace(/[A-Z]/g, c => c.toLowerCase()) : lowerMode === 'simple' ? String(s).replace(/\u0130/g, 'i').toLowerCase() : String(s).toLowerCase();
  const VR = window.__rulesVersion || (window.__rulesLegacy ? 'v19' : 'v32');
  const v32 = VR === 'v32'; const v28 = VR === 'v28' || v32; const V = v28 ? 'v27' : VR;   // v28 = v27 plus the questionnaire; v32 = v28 plus the cash request
  const v21p = V === 'v21' || V === 'v27'; // v21 and later
  const legacy = V === 'v19';
  const nameKeyOf = n => legacy ? lower(n) : lower(String(n).replace(/\u0130/g, 'i')); // v19 / v20 server-side key
  const asciiOnly = s => /^[ -~]*$/.test(String(s));
  const keyFits = (key, name) => typeof key === 'string' && key.length > 0 && key === lower(key) && (!asciiOnly(name) || key === lower(name));
  const now = () => (window.__serverNow || Date.now)();
  const ms = v => v && v.__pending ? v.__pending : (v && typeof v.toMillis === 'function' ? v.toMillis() : (v == null ? null : v));
  const signedIn = u => !!u && !u.isAnonymous;
  const isAdmin = (u, store) => signedIn(u) && !!u.email && store.has('admins/' + u.email); // email_verified assumed for Google accounts
  const validName = n => typeof n === 'string' && n.length > 0 && n.length <= 60 && !/\//.test(n);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const sessionOpen = (store, id) => { const s = store.get('sessions/' + id); if (!s) throw new Error('no session'); return s.status === 'open' && (ms(s.opensAtTs) == null || now() >= ms(s.opensAtTs)); };
  const leaveIsFree = (store, id) => { const s = store.get('sessions/' + id); if (!s) throw new Error('no session'); return ms(s.startsAtTs) != null && now() >= ms(s.startsAtTs) - 3 * 3600e3; };
  function get(path, u, store) {
    const [col, id] = path.split('/');
    if (col === 'admins') return signedIn(u) && u.email === id;
    if (col === 'config' || col === 'sessions' || col === 'signups') return true;
    if (col === 'clock') return signedIn(u) && u.uid === id;
    if (col === 'names') return V === 'v19' ? signedIn(u) : true;
    if (col === 'players') return isAdmin(u, store) || (signedIn(u) && u.uid === id);
    if (col === 'ratings' || col === 'contacts' || col === 'log') return isAdmin(u, store);
    return false;
  }
  function list(col, u, store) {
    if (col === 'config' || col === 'sessions' || col === 'signups') return true;
    if (col === 'names' || col === 'players' || col === 'ratings' || col === 'contacts' || col === 'log') return isAdmin(u, store);
    return false;
  }
  function writeOne(op, u, before, after, raw) {
    const [col, id] = op.path.split('/'); const cur = (raw ? raw.before : before).get(op.path); const next = (raw ? raw.after : after).get(op.path); const data = op.data || {}; // resource / request.resource: not access calls
    const keys = Object.keys(data); const hasOnly = allowed => keys.every(k => allowed.includes(k));
    const adminQ = () => isAdmin(u, before); // exists(admins/...) — counted only where the real rule evaluates isAdmin()
    const profileAfter = () => { const p = after.get('players/' + u.uid); if (!p) throw new Error('no profile after'); return p; };
    const changed = () => (cur && next) ? Object.keys(next).filter(k => !same(next[k], cur[k])).concat(Object.keys(cur).filter(k => !(k in next))) : [];
    if (col === 'admins') return false;
    if (col === 'config' || col === 'sessions' || col === 'ratings' || col === 'contacts') return adminQ();
    if (col === 'clock') return signedIn(u) && u.uid === id && hasOnly(['t']) && F.isServerTs(data.t);
    const profileKey = () => { const p = profileAfter(); return 'nameKey' in p ? p.nameKey : lower(profileAfter().name); }; // v21: profileAfter(uid).get('nameKey', profileAfter(uid).name.lower()) — two getAfter() calls, like the real rule
    if (col === 'names') {
      if (op.type === 'delete') return adminQ() || (signedIn(u) && !!cur && cur.uid === u.uid && (!after.has('players/' + u.uid) || (v21p ? profileKey() : nameKeyOf(profileAfter().name)) !== id));
      if (cur !== undefined) return false;
      if (v21p) return signedIn(u) && hasOnly(['uid', 'name']) && data.uid === u.uid && validName(data.name) && data.name === profileAfter().name && id === profileKey() && keyFits(id, data.name);
      return signedIn(u) && hasOnly(['uid', 'name']) && data.uid === u.uid && validName(data.name) && id === nameKeyOf(data.name) && nameKeyOf(profileAfter().name) === id;
    }
    if (col === 'players') {
      if (op.type === 'delete') return adminQ() || (signedIn(u) && u.uid === id);
      const old5 = v => Number.isInteger(v) && v >= 1 && v <= 5; const lvl10 = v => Number.isInteger(v) && v >= 1 && v <= 10;
      if (cur === undefined) return signedIn(u) && u.uid === id && hasOnly(v21p ? ['name', 'level', 'email', 'createdAt', 'nameKey'] : ['name', 'level', 'email', 'createdAt']) && validName(data.name)
        && (V === 'v27' ? (!('level' in data) || old5(data.level)) : old5(data.level)) && data.email === (u.email || '') && F.isServerTs(data.createdAt)
        && (!v21p || !('nameKey' in data) || keyFits(data.nameKey, data.name));
      const ch = changed();
      if (V === 'v27') { if (adminQ() && ch.every(k => ['level', 'name', 'lvl'].includes(k)) && (!('level' in next) || old5(next.level)) && (!('lvl' in next) || lvl10(next.lvl)) && validName(next.name)) return true; }
      else if (adminQ() && ch.every(k => ['level', 'name'].includes(k)) && old5(next.level) && validName(next.name)) return true;
      // v28: the questionnaire, once: lvl and surveyAt together while the profile has neither
      if (v28 && signedIn(u) && u.uid === id && ch.every(k => ['lvl', 'surveyAt'].includes(k)) && !('lvl' in cur) && !('surveyAt' in cur) && lvl10(next.lvl) && F.isServerTs(data.surveyAt)) return true;
      if (v21p) {
        if (signedIn(u) && u.uid === id && ch.every(k => ['name', 'nameKey'].includes(k)) && validName(next.name) && (!('nameKey' in next) || keyFits(next.nameKey, next.name))) { const claim = after.get('names/' + profileKey()); if (!claim) throw new Error('no claim after'); return claim.uid === id; }
        return false;
      }
      if (signedIn(u) && u.uid === id && ch.every(k => k === 'name') && validName(next.name)) { const claim = after.get('names/' + nameKeyOf(next.name)); if (!claim) throw new Error('no claim after'); return claim.uid === id; }
      return false;
    }
    if (col === 'signups') {
      // v27 mayJoin(): one get() of the event and one getAfter() of the profile; open, and the level fits
      const mayJoin = sid => {
        if (V !== 'v27') return sessionOpen(before, sid);
        const s = before.get('sessions/' + sid); if (!s) throw new Error('no session'); const p = profileAfter();
        const lv = p.lvl == null ? null : p.lvl, lo = s.minLevel == null ? null : s.minLevel, hi = s.maxLevel == null ? null : s.maxLevel;
        const num = (a, b) => { if (typeof a !== 'number' || typeof b !== 'number') throw new Error('type'); return true; };
        return s.status === 'open' && (ms(s.opensAtTs) == null || now() >= ms(s.opensAtTs))
          && ((lo == null && hi == null) || (lv == null && s.allowUnknown === true) || (lv != null && (lo == null || (num(lv, lo) && lv >= lo)) && (hi == null || (num(lv, hi) && lv <= hi))));
      };
      if (op.type === 'delete') return adminQ();
      if (cur === undefined) return adminQ() || (signedIn(u) && id === data.sessionId + '_' + u.uid
        && hasOnly(['sessionId', 'name', 'uid', 'createdAt', 'status', 'paid', 'noshow', 'guestOf', 'addedBy'])
        && data.uid === u.uid && before.has('players/' + u.uid) && validName(data.name) && data.name === profileAfter().name
        && data.status === 'active' && data.paid === false && data.noshow === false && data.guestOf === '' && data.addedBy === 'self'
        && F.isServerTs(data.createdAt) && mayJoin(data.sessionId));
      if (adminQ()) return true;
      if (!(signedIn(u) && cur.uid === u.uid && cur.addedBy === 'self')) return false;
      const ch = changed(); const only = ks => ch.every(k => ks.includes(k));
      const sessOpen = () => { const s = before.get('sessions/' + cur.sessionId); if (!s) throw new Error('no session'); return s.status === 'open'; };
      return (only(['name']) && next.name === profileAfter().name)
        || (cur.status === 'active' && sessOpen() && only(['status', 'leftAt']) && next.status === 'left' && F.isServerTs(data.leftAt) && leaveIsFree(before, cur.sessionId))
        || (cur.status === 'active' && sessOpen() && only(['status', 'leaveRequestedAt']) && next.status === 'leaving' && F.isServerTs(data.leaveRequestedAt))
        || ((cur.status === 'active' || cur.status === 'leaving') && only(['paidClaimedAt']) && (!('paidClaimedAt' in next) || F.isServerTs(data.paidClaimedAt)))
        || (v32 && (cur.status === 'active' || cur.status === 'leaving') && only(['cashAskedAt']) && (!('cashAskedAt' in next) || F.isServerTs(data.cashAskedAt)))
        || (cur.status === 'leaving' && only(['status']) && next.status === 'active')
        || (cur.status === 'left' && only(['status', 'createdAt', 'name']) && next.status === 'active' && F.isServerTs(data.createdAt) && next.name === profileAfter().name && mayJoin(cur.sessionId));
    }
    if (col === 'log') {
      if (op.type !== 'set' || cur !== undefined) return false;
      const signupAfter = sid => { const s = after.get('signups/' + sid + '_' + u.uid); if (!s) throw new Error('no signup after'); return s; };
      const selfLogOk = e => (['join', 'rejoin'].includes(e.type) && signupAfter(e.sessionId).status === 'active')
        || (e.type === 'leave' && signupAfter(e.sessionId).status === 'left')
        || (e.type === 'leave-request' && signupAfter(e.sessionId).status === 'leaving')
        || (e.type === 'leave-cancel' && signupAfter(e.sessionId).status === 'active')
        || (e.type === 'paid-claim' && 'paidClaimedAt' in signupAfter(e.sessionId))
        || (e.type === 'paid-unclaim' && !('paidClaimedAt' in signupAfter(e.sessionId)))
        || (v32 && e.type === 'cash-ask' && 'cashAskedAt' in signupAfter(e.sessionId))
        || (v32 && e.type === 'cash-unask' && !('cashAskedAt' in signupAfter(e.sessionId)))
        || (['register', 'rename'].includes(e.type) && profileAfter().name === e.name)
        || (v28 && e.type === 'level-self' && profileAfter().name === e.name && 'surveyAt' in profileAfter() && !('surveyAt' in (before.get('players/' + u.uid) || {})))   // one get() + the getAfter()
        || (e.type === 'account-delete' && !after.has('players/' + u.uid));
      return signedIn(u) && hasOnly(['sessionId', 'at', 'type', 'name', 'uid', 'key', 'detail', 'by', 'byName']) && F.isServerTs(data.at) && data.by === u.uid
        && (adminQ() || (data.uid === u.uid && selfLogOk(data)));
    }
    return false;
  }
  // Document-access accounting, mirroring Firestore's limits: at most 10 get/exists/getAfter calls per operation
  // and 20 per batched write. Every Map.get/has on the before/after state counts as one call.
  const stats = F.ruleStats = { maxPerOp: 0, maxPerBatch: 0, worstOp: '', worstBatch: '', overLimit: [] };
  const counting = (m, c) => ({ get: k => { c.n++; return m.get(k); }, has: k => { c.n++; return m.has(k); } });
  F.setRules({ get, list, write: (ops, u, before, after) => {
    let batch = 0; const names = [];
    const ok = ops.every(op => { const c = { n: 0 }; let r = false; try { r = writeOne(op, u, counting(before, c), counting(after, c), { before, after }); } catch (e) { r = false; }
      batch += c.n; names.push(op.type + ' ' + op.path + ' (' + c.n + ')');
      if (c.n > stats.maxPerOp) { stats.maxPerOp = c.n; stats.worstOp = op.type + ' ' + op.path; }
      if (c.n > 10) { stats.overLimit.push('op ' + op.type + ' ' + op.path + ': ' + c.n); r = false; }
      return r; });
    if (batch > stats.maxPerBatch) { stats.maxPerBatch = batch; stats.worstBatch = names.join(', '); }
    if (ops.length > 1 && batch > 20) { stats.overLimit.push('batch ' + names.join(', ') + ': ' + batch); return false; }
    return ok; } });
})();
