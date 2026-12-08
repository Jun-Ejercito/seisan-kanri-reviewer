/* Saves study answers and CBT attempts for the signed-in student.
   The quiz keeps using localStorage. This copies that data to Supabase
   and fills this device from the server when the account has newer work. */
(function () {
  'use strict';

  var model = window.SeisanProgress;
  if (!model) return;

  var STUDY_KEYS = {
    'asean-senmon-answers-v1': 'senmon',
    'asean-common-answers-v1': 'common',
    'asean-senmon-review-v1': 'senmon',
    'asean-common-review-v1': 'common'
  };
  var HIST_KEY = 'asean-cbt-history-v1';
  var rawSet = Storage.prototype.setItem;
  var rawRemove = Storage.prototype.removeItem;
  var studyTimer = null;
  var cbtTimer = null;
  var ctx = null;

  function stampKey(type) { return 'seisan-study-at-' + type; }

  function readJson(key, fallback) {
    try {
      var value = JSON.parse(localStorage.getItem(key));
      return value == null ? fallback : value;
    } catch (err) {
      return fallback;
    }
  }

  function writeRaw(key, value) {
    rawSet.call(localStorage, key, value);
  }

  function topics() {
    var banks = window.__seisanBanks || {};
    return {
      senmon: (banks.senmon && banks.senmon.topics) || {},
      common: (banks.common && banks.common.topics) || {}
    };
  }

  function bankFor(type) {
    var banks = window.__seisanBanks || {};
    return banks[type] || { topics: {}, questions: [] };
  }

  function snapshot(type) {
    return {
      answers: model.cleanAnswers(readJson('asean-' + type + '-answers-v1', {})),
      review: model.mergeReview(readJson('asean-' + type + '-review-v1', []), [])
    };
  }

  function markStudyDirty(type) {
    if (window.SEISAN_SUPPRESS_SYNC) return;
    // Ignore writes that happen while the page is loading. Otherwise a
    // startup save looks "newer" than the server and can overwrite it.
    if (window.SEISAN_SYNC_LIVE) writeRaw(stampKey(type), String(Date.now()));
    scheduleStudy();
  }

  function scheduleStudy() {
    if (studyTimer) clearTimeout(studyTimer);
    studyTimer = setTimeout(function () { pushStudy().catch(function () { setSync('Offline'); }); }, 700);
  }

  function scheduleCbt() {
    if (cbtTimer) clearTimeout(cbtTimer);
    cbtTimer = setTimeout(function () { pushCbt().catch(function () { setSync('Offline'); }); }, 700);
  }

  function setSync(text) {
    if (window.SEISAN_SET_SYNC) window.SEISAN_SET_SYNC(text);
  }

  Storage.prototype.setItem = function (key, value) {
    rawSet.call(this, key, value);
    if (this !== localStorage || window.SEISAN_SUPPRESS_SYNC) return;
    try {
      if (STUDY_KEYS[key]) markStudyDirty(STUDY_KEYS[key]);
      else if (key === HIST_KEY) scheduleCbt();
    } catch (err) { /* never block the quiz */ }
  };

  Storage.prototype.removeItem = function (key) {
    rawRemove.call(this, key);
    if (this !== localStorage || window.SEISAN_SUPPRESS_SYNC) return;
    try {
      if (STUDY_KEYS[key]) markStudyDirty(STUDY_KEYS[key]);
      else if (key === HIST_KEY) scheduleCbt();
    } catch (err) { /* ignore */ }
  };

  async function pushStudy() {
    if (!window.SEISAN_SYNC_LIVE) return true;
    if (!ctx || !ctx.client || !ctx.session) return false;
    var client = ctx.client;
    var userId = ctx.session.user.id;
    var ok = true;
    var types = ['senmon', 'common'];
    for (var i = 0; i < types.length; i++) {
      var type = types[i];
      var shot = snapshot(type);
      var stats = model.categoryStats(bankFor(type), shot.answers);
      var res = await client.from('study_progress').upsert({
        user_id: userId,
        knowledge_type: type,
        answers: shot.answers,
        review_ids: shot.review,
        category_stats: stats
      }, { onConflict: 'user_id,knowledge_type' });
      if (res.error) ok = false;
    }
    setSync(ok ? '' : 'Not saved online');
    return ok;
  }

  function localHistory() {
    var list = readJson(HIST_KEY, []);
    return Array.isArray(list) ? list : [];
  }

  function syncedIds() {
    var list = readJson('seisan-cbt-synced', []);
    return Array.isArray(list) ? list.map(String) : [];
  }

  function rememberSynced(ids) {
    var all = syncedIds();
    ids.forEach(function (id) {
      if (all.indexOf(String(id)) < 0) all.push(String(id));
    });
    writeRaw('seisan-cbt-synced', JSON.stringify(all));
  }

  async function pushCbt() {
    if (!window.SEISAN_SYNC_LIVE) return true;
    if (!ctx || !ctx.client || !ctx.session) return false;
    var done = syncedIds();
    var pending = localHistory().filter(function (att) {
      return att && att.id && done.indexOf(String(att.id)) < 0;
    });
    if (!pending.length) return true;
    var evaluate = window.__cbtMock && window.__cbtMock.evaluate;
    var rows = [];
    pending.forEach(function (att) {
      var row = model.cbtRow(
        ctx.session.user.id,
        att,
        model.areaBreakdownFromAttempt(att, topics(), evaluate)
      );
      if (row) rows.push(row);
    });
    if (!rows.length) return true;
    var res = await ctx.client.from('cbt_attempts').upsert(rows, {
      onConflict: 'user_id,client_attempt_id',
      ignoreDuplicates: true
    });
    if (res.error) {
      setSync('Not saved online');
      return false;
    }
    rememberSynced(rows.map(function (row) { return row.client_attempt_id; }));
    setSync('');
    return true;
  }

  function writeStudyLocal(type, answers, review) {
    var answerKey = 'asean-' + type + '-answers-v1';
    var reviewKey = 'asean-' + type + '-review-v1';
    var nextAnswers = JSON.stringify(answers || {});
    var nextReview = JSON.stringify(review || []);
    var changed = (localStorage.getItem(answerKey) || '{}') !== nextAnswers || (localStorage.getItem(reviewKey) || '[]') !== nextReview;
    if (changed) {
      writeRaw(answerKey, nextAnswers);
      writeRaw(reviewKey, nextReview);
    }
    return changed;
  }

  async function hydrate(ready) {
    var client = ready.client;
    var userId = ready.session.user.id;
    var studyRes = await client.from('study_progress').select('knowledge_type, answers, review_ids, updated_at').eq('user_id', userId);
    if (studyRes.error) throw studyRes.error;
    var cbtRes = await client.from('cbt_attempts').select('client_attempt_id, started_at, finished_at, duration_seconds, score, total, passed, auto_submitted, area_breakdown, detail').eq('user_id', userId).order('finished_at', { ascending: false });
    if (cbtRes.error) throw cbtRes.error;

    var remoteByType = {};
    (studyRes.data || []).forEach(function (row) { remoteByType[row.knowledge_type] = row; });
    var changed = false;
    var types = ['senmon', 'common'];
    for (var i = 0; i < types.length; i++) {
      var type = types[i];
      var localAt = Number(localStorage.getItem(stampKey(type))) || 0;
      var shot = snapshot(type);
      var choice = model.chooseStudy(shot.answers, shot.review, localAt, remoteByType[type] || null);
      if (writeStudyLocal(type, choice.answers, choice.review)) changed = true;
      if (choice.replaceLocal && remoteByType[type] && remoteByType[type].updated_at) {
        var remoteAt = Date.parse(remoteByType[type].updated_at);
        if (isFinite(remoteAt)) writeRaw(stampKey(type), String(remoteAt));
      }
    }

    var merged = model.mergeHistory(localHistory(), cbtRes.data || []);
    var mergedJson = JSON.stringify(merged);
    if ((localStorage.getItem(HIST_KEY) || '[]') !== mergedJson) {
      writeRaw(HIST_KEY, mergedJson);
      changed = true;
    }
    rememberSynced((cbtRes.data || []).map(function (row) { return row.client_attempt_id; }));

    var guard = 'seisan-hydrate-reload';
    if (changed) {
      if (sessionStorage.getItem(guard) === userId) return 'ok';
      sessionStorage.setItem(guard, userId);
      location.reload();
      return 'reload';
    }
    try { sessionStorage.removeItem(guard); } catch (err) { /* ignore */ }
    return 'ok';
  }

  window.SEISAN_BEFORE_UNLOCK = function (ready) {
    ctx = ready;
    if (!ready || ready.status !== 'ready' || !ready.client) return Promise.resolve('ok');
    return hydrate(ready).then(function (result) {
      if (result === 'reload') return result;
      window.SEISAN_SYNC_LIVE = true;
      return pushStudy().then(function () { return pushCbt(); }).then(function () { return 'ok'; });
    }).catch(function () {
      window.SEISAN_SYNC_LIVE = true;
      setSync('Offline');
      return 'ok';
    });
  };

  window.SEISAN_BEFORE_SIGNOUT = function () {
    return Promise.all([pushStudy(), pushCbt()]).then(function (results) {
      return results[0] !== false && results[1] !== false;
    }).catch(function () { return false; });
  };

  function retry() {
    if (!ctx) return;
    pushStudy().catch(function () { setSync('Offline'); });
    pushCbt().catch(function () { setSync('Offline'); });
  }

  window.addEventListener('online', retry);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') retry();
  });
  setInterval(retry, 30000);

  if (window.SEISAN_ACCOUNT && window.SEISAN_ACCOUNT.ready) {
    window.SEISAN_ACCOUNT.ready.then(function (ready) {
      if (ready && ready.status === 'ready') ctx = ready;
    });
  }
})();
