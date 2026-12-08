/* Teacher-only progress. Students never get this view.
   The database also refuses to return other students' rows to them. */
(function () {
  'use strict';

  var model = window.SeisanProgress;
  var root = null;

  function h(tag, attrs, text) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (key) {
      if (key === 'hidden') node.hidden = !!attrs[key];
      else node.setAttribute(key, attrs[key]);
    });
    if (text != null) node.textContent = text;
    return node;
  }

  function injectStyle() {
    if (document.getElementById('admin-style')) return;
    var style = h('style', { id: 'admin-style' });
    style.textContent = [
      'html,body{margin:0;background:#eef4f0;color:#17241f;font-family:-apple-system,BlinkMacSystemFont,"Hiragino Sans","Yu Gothic",Meiryo,sans-serif}',
      '#adminApp{box-sizing:border-box;width:min(1080px,100%);margin:0 auto;padding:22px 16px 64px}',
      '#adminApp *{box-sizing:border-box}',
      '.admin-top{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;justify-content:space-between;margin-bottom:18px}',
      '.admin-top h1{margin:0;font-size:28px;line-height:1.2;color:#0f5132}',
      '.admin-top p{margin:4px 0 0;color:#52645b}',
      '.admin-actions{display:flex;flex-wrap:wrap;gap:8px}',
      '.admin-actions a,.admin-actions button{min-height:40px;border-radius:999px;border:1px solid #c5d8cc;background:#fff;color:#0f5132;font-weight:800;padding:0 14px;text-decoration:none;cursor:pointer}',
      '.admin-actions .solid{background:#145c3d;color:#fff;border-color:#145c3d}',
      '.stat-row,.student-list,.detail{display:grid;gap:12px}',
      '.stat-row{grid-template-columns:repeat(auto-fit,minmax(140px,1fr));margin-bottom:16px}',
      '.stat,.student,.panel{background:#fff;border:1px solid #d7e4dc;border-radius:18px;padding:14px 16px}',
      '.stat b{display:block;font-size:28px;color:#0f5132}',
      '.stat span,.muted{color:#5d7468;font-size:13px}',
      '.search{width:100%;font-size:16px;padding:12px 14px;border-radius:12px;border:1.5px solid #b9cfc3;margin-bottom:12px}',
      '.student,.panel,.admin-top{overflow-wrap:anywhere}',
      '.student{width:100%;text-align:left;cursor:pointer;font:inherit;color:inherit}',
      '.student:hover,.student:focus-visible{border-color:#1f6b49;outline:3px solid rgba(31,107,73,.2)}',
      '.student-name{font-size:18px;font-weight:800}',
      '.badge{display:inline-block;margin-left:8px;padding:2px 8px;border-radius:999px;background:#f6edcf;color:#6b4e00;font-size:12px;font-weight:800}',
      '.badge.pass{background:#e5f6ec;color:#0f5132}',
      '.badge.fail{background:#fdecec;color:#9d2f2f}',
      '.meta{display:flex;flex-wrap:wrap;gap:8px 14px;margin-top:8px;color:#40564b;font-size:14px}',
      '.panel h2{margin:0 0 8px;font-size:18px;color:#0f5132}',
      '.cat{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 10px;align-items:center;margin:8px 0}',
      '.cat b{font-weight:750}',
      '.track{grid-column:1/-1;height:8px;border-radius:99px;background:#e6eeea;overflow:hidden}',
      '.track i{display:block;height:100%;background:#1d6d49}',
      '.attempt{border-top:1px solid #e3eee7;padding:12px 0}',
      '.attempt summary{cursor:pointer;font-weight:750}',
      '.empty{padding:20px;color:#52645b}',
      '@media(max-width:700px){.admin-top h1{font-size:24px}.cat{grid-template-columns:1fr}}'
    ].join('');
    document.head.appendChild(style);
  }

  function tokyo(iso) {
    if (!iso) return 'No activity yet';
    var date = new Date(iso);
    if (!isFinite(date.getTime())) return 'No activity yet';
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Tokyo',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(date);
  }

  function latestIso(values) {
    var best = 0;
    var bestIso = '';
    values.forEach(function (iso) {
      var t = Date.parse(iso || '');
      if (isFinite(t) && t > best) {
        best = t;
        bestIso = iso;
      }
    });
    return bestIso;
  }

  function studyLine(label, row) {
    if (!row) return label + ': not started';
    var sum = model.summarizeStats(row.category_stats);
    if (!sum.total) {
      var n = row.answers ? Object.keys(row.answers).length : 0;
      return label + ': ' + n + ' answered';
    }
    return label + ': ' + sum.answered + '/' + sum.total + ' answered · ' + sum.pct + '% correct';
  }

  async function fetchAll(make) {
    var size = 1000;
    var from = 0;
    var all = [];
    for (;;) {
      var res = await make().range(from, from + size - 1);
      if (res.error) throw res.error;
      var batch = res.data || [];
      all = all.concat(batch);
      if (batch.length < size) return all;
      from += size;
    }
  }

  function denied(profile) {
    root.appendChild(h('div', { class: 'panel' }, ''));
    var panel = root.firstChild;
    panel.appendChild(h('h2', null, 'Teachers only'));
    panel.appendChild(h('p', null, 'This page is only for the teacher. Students cannot open the progress dashboard. / このページは先生だけが見られます。'));
    if (profile && profile.display_name) {
      panel.appendChild(h('p', { class: 'muted' }, 'Signed in as ' + profile.display_name));
    }
    var back = h('a', { href: 'index.html' }, 'Back to the reviewer');
    var button = h('button', { type: 'button' }, 'Log out');
    button.onclick = function () { window.SEISAN_ACCOUNT.signOut(); };
    var row = h('div', { class: 'admin-actions' });
    row.appendChild(back);
    row.appendChild(button);
    panel.appendChild(row);
  }

  function renderBars(stats) {
    var box = h('div');
    (stats || []).forEach(function (row) {
      var line = h('div', { class: 'cat' });
      var label = (row.category ? row.category + ' ' : '') + (row.topic || '');
      line.appendChild(h('b', null, label || 'Category'));
      var answered = Number(row.answered) || 0;
      var correct = Number(row.correct) || 0;
      var total = Number(row.total) || 0;
      var pct = total ? Math.round(answered / total * 100) : 0;
      line.appendChild(h('span', null, answered + '/' + total + ' · ' + (answered ? Math.round(correct / answered * 100) : 0) + '%'));
      var track = h('div', { class: 'track' });
      var bar = h('i');
      bar.style.width = Math.max(0, Math.min(100, pct)) + '%';
      track.appendChild(bar);
      line.appendChild(track);
      box.appendChild(line);
    });
    if (!box.childNodes.length) box.appendChild(h('p', { class: 'muted' }, 'No answers in this section yet.'));
    return box;
  }

  function showDetail(person, onBack) {
    root.textContent = '';
    var top = h('div', { class: 'admin-top' });
    var titles = h('div');
    titles.appendChild(h('h1', null, person.profile.display_name || 'Student'));
    titles.appendChild(h('p', null, (person.profile.email || 'No email') + ' · Last activity ' + tokyo(person.lastActivity)));
    top.appendChild(titles);
    var actions = h('div', { class: 'admin-actions' });
    var back = h('button', { type: 'button', class: 'solid' }, 'All students');
    back.onclick = onBack;
    actions.appendChild(back);
    top.appendChild(actions);
    root.appendChild(top);

    ['senmon', 'common'].forEach(function (type) {
      var panel = h('section', { class: 'panel' });
      panel.appendChild(h('h2', null, type === 'senmon' ? '専門知識' : '共通知識'));
      var row = person.study[type];
      panel.appendChild(h('p', { class: 'muted' }, studyLine(type === 'senmon' ? 'Progress' : 'Progress', row)));
      if (row && Array.isArray(row.review_ids)) {
        panel.appendChild(h('p', { class: 'muted' }, 'Review list: ' + row.review_ids.length + ' questions'));
      }
      panel.appendChild(renderBars(row && row.category_stats));
      root.appendChild(panel);
    });

    var attempts = h('section', { class: 'panel' });
    attempts.appendChild(h('h2', null, 'CBT attempts'));
    if (!person.attempts.length) {
      attempts.appendChild(h('p', { class: 'empty' }, 'No mock exam yet.'));
    }
    person.attempts.forEach(function (att) {
      var item = h('details', { class: 'attempt' });
      var area = att.area_breakdown || {};
      var sen = area.senmon || {};
      var com = area.common || {};
      var summary = h('summary');
      summary.appendChild(document.createTextNode(
        tokyo(att.finished_at) + ' · ' + att.score + '/' + att.total + ' '
      ));
      summary.appendChild(h('span', { class: 'badge ' + (att.passed ? 'pass' : 'fail') }, att.passed ? '合格 Pass' : '不合格 Not yet'));
      if (att.auto_submitted) summary.appendChild(document.createTextNode(' · time up'));
      item.appendChild(summary);
      var body = h('div', { class: 'meta' });
      body.appendChild(h('span', null, '専門 ' + (sen.correct || 0) + '/' + (sen.total || 0)));
      body.appendChild(h('span', null, '共通 ' + (com.correct || 0) + '/' + (com.total || 0)));
      body.appendChild(h('span', null, Math.round((Number(att.duration_seconds) || 0) / 60) + ' min'));
      item.appendChild(body);
      item.appendChild(renderBars(area.categories || []));
      attempts.appendChild(item);
    });
    root.appendChild(attempts);
  }

  function showList(people) {
    root.textContent = '';
    var students = people.filter(function (person) { return person.profile.role !== 'admin'; });
    var today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(new Date());
    var activeToday = students.filter(function (person) {
      return person.lastActivity && new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(new Date(person.lastActivity)) === today;
    }).length;
    var attemptCount = students.reduce(function (sum, person) { return sum + person.attempts.length; }, 0);

    var top = h('div', { class: 'admin-top' });
    var titles = h('div');
    titles.appendChild(h('h1', null, 'Student progress'));
    titles.appendChild(h('p', null, '生産管理 Reviewer · 専門知識 / 共通知識 / CBT'));
    top.appendChild(titles);
    var actions = h('div', { class: 'admin-actions' });
    actions.appendChild(h('a', { href: 'index.html' }, 'Reviewer'));
    var logout = h('button', { type: 'button' }, 'Log out');
    logout.onclick = function () { window.SEISAN_ACCOUNT.signOut(); };
    actions.appendChild(logout);
    top.appendChild(actions);
    root.appendChild(top);

    var stats = h('div', { class: 'stat-row' });
    [['Students', students.length], ['Active today', activeToday], ['CBT attempts', attemptCount]].forEach(function (pair) {
      var card = h('div', { class: 'stat' });
      card.appendChild(h('b', null, String(pair[1])));
      card.appendChild(h('span', null, pair[0]));
      stats.appendChild(card);
    });
    root.appendChild(stats);

    var search = h('input', { class: 'search', type: 'search', placeholder: 'Search name or email / 名前・メール', 'aria-label': 'Search students' });
    root.appendChild(search);
    var list = h('div', { class: 'student-list' });
    root.appendChild(list);

    function draw() {
      var q = search.value.trim().toLowerCase();
      list.textContent = '';
      var shown = students.filter(function (person) {
        var blob = (person.profile.display_name || '') + ' ' + (person.profile.email || '');
        return !q || blob.toLowerCase().indexOf(q) >= 0;
      });
      if (!shown.length) {
        list.appendChild(h('div', { class: 'empty' }, students.length ? 'No matching student.' : 'No students yet. When a student creates an account, they show up here.'));
        return;
      }
      shown.sort(function (a, b) { return Date.parse(b.lastActivity || 0) - Date.parse(a.lastActivity || 0); });
      shown.forEach(function (person) {
        var button = h('button', { type: 'button', class: 'student' });
        var name = h('div', { class: 'student-name' }, person.profile.display_name || 'Student');
        button.appendChild(name);
        button.appendChild(h('div', { class: 'muted' }, person.profile.email || ''));
        var meta = h('div', { class: 'meta' });
        meta.appendChild(h('span', null, 'Last activity ' + tokyo(person.lastActivity)));
        meta.appendChild(h('span', null, studyLine('専門', person.study.senmon)));
        meta.appendChild(h('span', null, studyLine('共通', person.study.common)));
        var last = person.attempts[0];
        meta.appendChild(h('span', null, last
          ? 'CBT ' + person.attempts.length + ' · last ' + last.score + '/' + last.total + ' ' + (last.passed ? '合格' : '不合格')
          : 'CBT: none yet'));
        button.appendChild(meta);
        button.onclick = function () {
          location.hash = 'student=' + person.profile.id;
          showDetail(person, function () {
            history.replaceState(null, '', location.pathname + location.search);
            showList(people);
          });
        };
        list.appendChild(button);
      });
    }
    search.addEventListener('input', draw);
    draw();

    var openId = (location.hash.match(/student=([0-9a-f-]{36})/i) || [])[1];
    if (openId) {
      var found = students.filter(function (person) { return person.profile.id === openId; })[0];
      if (found) showDetail(found, function () {
        history.replaceState(null, '', location.pathname + location.search);
        showList(people);
      });
    }
  }

  async function load(ready) {
    injectStyle();
    root = document.getElementById('adminApp');
    if (!ready || ready.status !== 'ready') return;
    var profile = ready.profile;
    if (!profile || profile.role !== 'admin') {
      denied(profile);
      return;
    }
    root.textContent = '';
    root.appendChild(h('p', null, 'Loading student progress…'));
    try {
      var client = ready.client;
      var profiles = await fetchAll(function () {
        return client.from('profiles').select('id, display_name, role, email, last_seen_at, created_at').order('display_name');
      });
      var study = await fetchAll(function () {
        return client.from('study_progress').select('user_id, knowledge_type, answers, review_ids, category_stats, updated_at');
      });
      var attempts = await fetchAll(function () {
        return client.from('cbt_attempts').select('id, user_id, finished_at, duration_seconds, score, total, passed, auto_submitted, area_breakdown').order('finished_at', { ascending: false });
      });
      var byId = {};
      profiles.forEach(function (row) {
        byId[row.id] = { profile: row, study: {}, attempts: [], lastActivity: row.last_seen_at || '' };
      });
      study.forEach(function (row) {
        var person = byId[row.user_id];
        if (!person) return;
        person.study[row.knowledge_type] = row;
        person.lastActivity = latestIso([person.lastActivity, row.updated_at]);
      });
      attempts.forEach(function (row) {
        var person = byId[row.user_id];
        if (!person) return;
        person.attempts.push(row);
        person.lastActivity = latestIso([person.lastActivity, row.finished_at]);
      });
      showList(Object.keys(byId).map(function (id) { return byId[id]; }));
    } catch (err) {
      root.textContent = '';
      var panel = h('div', { class: 'panel' });
      panel.appendChild(h('h2', null, 'Could not load progress'));
      panel.appendChild(h('p', null, err.message || String(err)));
      root.appendChild(panel);
    }
  }

  if (window.SEISAN_ACCOUNT && window.SEISAN_ACCOUNT.ready) {
    window.SEISAN_ACCOUNT.ready.then(load);
  }
})();
