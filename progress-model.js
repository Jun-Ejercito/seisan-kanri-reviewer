/* Pure helpers for study progress and CBT results. No network. */
(function (root) {
  'use strict';

  function cleanAnswers(answers) {
    var out = {};
    if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return out;
    Object.keys(answers).forEach(function (key) {
      var value = answers[key];
      if (typeof value === 'string' && value) out[String(key)] = value;
    });
    return out;
  }

  function mergeReview(a, b) {
    var seen = Object.create(null);
    var out = [];
    [a, b].forEach(function (list) {
      if (!Array.isArray(list)) return;
      list.forEach(function (id) {
        var n = Number(id);
        if (!isFinite(n)) return;
        var key = String(n);
        if (seen[key]) return;
        seen[key] = 1;
        out.push(n);
      });
    });
    out.sort(function (x, y) { return x - y; });
    return out;
  }

  function sameJson(a, b) {
    return JSON.stringify(stable(a)) === JSON.stringify(stable(b));
  }

  function stable(value) {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === 'object') {
      return Object.keys(value).sort().reduce(function (acc, key) {
        acc[key] = stable(value[key]);
        return acc;
      }, {});
    }
    return value;
  }

  function categoryStats(bank, answers) {
    var topics = (bank && bank.topics) || {};
    var by = {};
    var list = (bank && bank.questions) || [];
    var cleaned = cleanAnswers(answers);
    list.forEach(function (q) {
      var cat = String(q.sourceCategory);
      if (!by[cat]) {
        by[cat] = {
          category: cat,
          topic: topics[cat] || '',
          total: 0,
          answered: 0,
          correct: 0
        };
      }
      by[cat].total += 1;
      var ans = cleaned[String(q.id)];
      if (ans) {
        by[cat].answered += 1;
        if (ans === q.correct) by[cat].correct += 1;
      }
    });
    return Object.keys(by).sort(function (a, b) {
      return Number(a) - Number(b);
    }).map(function (key) { return by[key]; });
  }

  function summarizeStats(stats) {
    var total = 0;
    var answered = 0;
    var correct = 0;
    (stats || []).forEach(function (row) {
      total += Number(row.total) || 0;
      answered += Number(row.answered) || 0;
      correct += Number(row.correct) || 0;
    });
    return {
      total: total,
      answered: answered,
      correct: correct,
      pct: answered ? Math.round(correct / answered * 100) : 0
    };
  }

  function chooseStudy(localAnswers, localReview, localAt, remote) {
    var answers = cleanAnswers(localAnswers);
    var review = mergeReview(localReview, []);
    var remoteAnswers = remote && remote.answers ? cleanAnswers(remote.answers) : null;
    var remoteReview = remote && Array.isArray(remote.review_ids) ? mergeReview(remote.review_ids, []) : [];
    var localCount = Object.keys(answers).length;
    var remoteCount = remoteAnswers ? Object.keys(remoteAnswers).length : 0;
    var remoteAt = remote ? (Date.parse(remote.updated_at || '') || 0) : 0;
    var chosen;

    if (!remoteAnswers && !localCount) {
      chosen = { answers: {}, review: mergeReview(review, remoteReview), source: 'local' };
    } else if (!remoteAnswers) {
      chosen = { answers: answers, review: review, source: 'local' };
    } else if (!localCount && !localAt) {
      chosen = { answers: remoteAnswers, review: remoteReview, source: 'remote' };
    } else if (localAt && remoteAt && remoteAt > localAt + 1000) {
      chosen = { answers: remoteAnswers, review: remoteReview, source: 'remote' };
    } else if (localAt && remoteAt && localAt >= remoteAt) {
      chosen = { answers: answers, review: mergeReview(review, remoteReview), source: 'local' };
    } else if (localCount >= remoteCount) {
      chosen = { answers: answers, review: mergeReview(review, remoteReview), source: 'local' };
    } else {
      chosen = { answers: remoteAnswers, review: mergeReview(remoteReview, review), source: 'remote' };
    }

    chosen.push = !remote || !sameJson(chosen.answers, remoteAnswers || {}) || !sameJson(chosen.review, remoteReview);
    chosen.replaceLocal = chosen.source === 'remote';
    return chosen;
  }

  function areaBreakdownFromEval(ev, topics) {
    topics = topics || {};
    var categories = Object.keys((ev && ev.cats) || {}).map(function (key) {
      var row = ev.cats[key];
      var area = row.a === 'S' ? 'senmon' : 'common';
      var map = area === 'senmon' ? (topics.senmon || {}) : (topics.common || {});
      return {
        area: area,
        category: String(row.k),
        topic: map[String(row.k)] || '',
        correct: row.c,
        total: row.t
      };
    });
    categories.sort(function (a, b) {
      if (a.area !== b.area) return a.area === 'senmon' ? -1 : 1;
      return Number(a.category) - Number(b.category);
    });
    return {
      senmon: {
        correct: ev && ev.sen ? ev.sen.c : 0,
        total: ev && ev.sen ? ev.sen.t : 0
      },
      common: {
        correct: ev && ev.com ? ev.com.c : 0,
        total: ev && ev.com ? ev.com.t : 0
      },
      categories: categories
    };
  }

  function areaBreakdownFromAttempt(att, topics, evaluate) {
    if (typeof evaluate === 'function') {
      try {
        return areaBreakdownFromEval(evaluate(att), topics);
      } catch (err) { /* fall through to the stored totals */ }
    }
    return {
      senmon: {
        correct: att && att.sen ? Number(att.sen.c) || 0 : 0,
        total: att && att.sen ? Number(att.sen.t) || 0 : 0
      },
      common: {
        correct: att && att.com ? Number(att.com.c) || 0 : 0,
        total: att && att.com ? Number(att.com.t) || 0 : 0
      },
      categories: []
    };
  }

  function cbtRow(userId, att, breakdown) {
    var secs = Math.max(0, Number(att.secs) || 0);
    var finishedMs = Date.parse(att.at);
    var score = Number(att.score);
    var total = Number(att.total);
    if (!att.id || !isFinite(finishedMs) || !isFinite(score) || !isFinite(total) || total <= 0 || score < 0 || score > total) {
      return null;
    }
    return {
      user_id: userId,
      client_attempt_id: String(att.id).slice(0, 80),
      started_at: new Date(finishedMs - Math.round(secs) * 1000).toISOString(),
      finished_at: new Date(finishedMs).toISOString(),
      duration_seconds: Math.round(secs),
      score: score,
      total: total,
      passed: !!att.pass,
      auto_submitted: !!att.auto,
      area_breakdown: breakdown || {},
      detail: {
        ids: Array.isArray(att.ids) ? att.ids : [],
        answers: cleanAnswers(att.answers),
        flags: Array.isArray(att.flags) ? att.flags : []
      }
    };
  }

  function attemptFromRow(row) {
    var detail = row.detail || {};
    var area = row.area_breakdown || {};
    var sen = area.senmon || {};
    var com = area.common || {};
    var total = Number(row.total) || 0;
    var score = Number(row.score) || 0;
    return {
      id: row.client_attempt_id,
      at: row.finished_at,
      secs: Number(row.duration_seconds) || 0,
      auto: !!row.auto_submitted,
      ids: Array.isArray(detail.ids) ? detail.ids : [],
      answers: detail.answers || {},
      flags: Array.isArray(detail.flags) ? detail.flags : [],
      score: score,
      total: total,
      pct: total ? Math.round(score / total * 1000) / 10 : 0,
      pass: !!row.passed,
      sen: { c: Number(sen.correct) || 0, t: Number(sen.total) || 0 },
      com: { c: Number(com.correct) || 0, t: Number(com.total) || 0 }
    };
  }

  function mergeHistory(localList, remoteRows) {
    var byId = {};
    (localList || []).forEach(function (att) {
      if (att && att.id) byId[String(att.id)] = att;
    });
    (remoteRows || []).forEach(function (row) {
      var att = attemptFromRow(row);
      if (!att.id || byId[String(att.id)]) return;
      byId[String(att.id)] = att;
    });
    return Object.keys(byId).map(function (key) {
      return byId[key];
    }).sort(function (a, b) {
      return Date.parse(b.at) - Date.parse(a.at);
    }).slice(0, 50);
  }

  root.SeisanProgress = {
    cleanAnswers: cleanAnswers,
    mergeReview: mergeReview,
    sameJson: sameJson,
    categoryStats: categoryStats,
    summarizeStats: summarizeStats,
    chooseStudy: chooseStudy,
    areaBreakdownFromEval: areaBreakdownFromEval,
    areaBreakdownFromAttempt: areaBreakdownFromAttempt,
    cbtRow: cbtRow,
    attemptFromRow: attemptFromRow,
    mergeHistory: mergeHistory
  };
})(typeof window !== 'undefined' ? window : globalThis);
