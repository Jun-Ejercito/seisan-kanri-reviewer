/* Sign-in gate shared by the reviewer and the teacher dashboard. */
(function () {
  'use strict';

  var LOCK = 'seisan-locked';
  var READY = 'seisan-ready';

  function readConfig() {
    var c = window.SEISAN_SUPABASE || {};
    var url = String(c.url || '').trim();
    var anonKey = String(c.anonKey || '').trim();
    if (!url || !anonKey) return null;
    if (/YOUR_|PASTE_|changeme|example\.supabase/i.test(url + ' ' + anonKey)) return null;
    if (!/^https?:\/\//i.test(url)) return null;
    return { url: url.replace(/\/+$/, ''), anonKey: anonKey };
  }

  function projectRef(url) {
    try { return new URL(url).hostname.split('.')[0]; }
    catch (err) { return ''; }
  }

  function cachedUserId(url) {
    try {
      var raw = localStorage.getItem('sb-' + projectRef(url) + '-auth-token');
      if (!raw) return null;
      var data = JSON.parse(raw);
      if (data.user && data.user.id) return data.user.id;
      if (data.currentSession && data.currentSession.user) return data.currentSession.user.id;
      return null;
    } catch (err) {
      return null;
    }
  }

  function clearProgressStorage() {
    window.SEISAN_SUPPRESS_SYNC = true;
    try {
      var keys = [];
      var i;
      for (i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
      keys.forEach(function (key) {
        if (!key || key.indexOf('sb-') === 0) return;
        if (key === 'senmon-furigana' || key === 'senmon-feedback-mode') return;
        if (key.indexOf('asean') === 0 || key.indexOf('senmon-') === 0 || key.indexOf('seisan-') === 0) {
          localStorage.removeItem(key);
        }
      });
    } catch (err) { /* private mode */ }
    window.SEISAN_SUPPRESS_SYNC = false;
  }

  window.SEISAN_AUTH_OWNS_GATE = true;
  window.SEISAN_CLEAR_PROGRESS = clearProgressStorage;

  var cfg = readConfig();
  if (cfg) {
    try {
      var cached = cachedUserId(cfg.url);
      var previous = localStorage.getItem('asean-auth-user-id');
      if (cached && previous && cached !== previous) clearProgressStorage();
      if (cached) localStorage.setItem('asean-auth-user-id', cached);
    } catch (err) { /* ignore */ }
  }

  function redirectUrl() {
    var u = new URL(location.href);
    u.hash = '';
    u.search = '';
    return u.toString();
  }

  function isAdminPage() {
    return document.body && document.body.getAttribute('data-seisan-page') === 'admin';
  }

  function injectChrome() {
    if (document.getElementById('seisan-chrome-style')) return;
    var style = document.createElement('style');
    style.id = 'seisan-chrome-style';
    style.textContent = [
      '#seisanAuthGate{position:fixed;inset:0;z-index:1000000;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:max(18px,env(safe-area-inset-top)) 16px 32px;background:#eef4f0;box-sizing:border-box}',
      '#seisanAuthGate[hidden]{display:none!important}',
      '#seisanAuthGate *{box-sizing:border-box}',
      '.seisan-card{width:min(440px,100%);margin:8vh auto 24px;background:#fff;border:1px solid #d7e4dc;border-radius:24px;box-shadow:0 18px 50px rgba(20,50,33,.12);padding:28px 22px 22px;color:#17241f;font-family:-apple-system,BlinkMacSystemFont,"Hiragino Sans","Yu Gothic",Meiryo,sans-serif}',
      '.seisan-card h1{margin:0 0 6px;font-size:26px;line-height:1.25;color:#0f5132}',
      '.seisan-card .ja{display:block;margin-top:2px;font-size:15px;font-weight:650;color:#1d6d49}',
      '.seisan-card p{margin:0 0 16px;color:#52645b;line-height:1.55;font-size:15px}',
      '.seisan-card label{display:block;margin:12px 0 6px;font-weight:750;color:#163f2c}',
      '.seisan-card label small{display:block;font-weight:650;color:#5d7468}',
      '.seisan-card input{width:100%;font-size:17px;padding:12px 14px;border:1.5px solid #b9cfc3;border-radius:12px;background:#fff;color:#17241f}',
      '.seisan-card input:focus{outline:3px solid rgba(31,107,73,.25);border-color:#1f6b49}',
      '.seisan-card button,.seisan-card .linkish{font:inherit}',
      '.seisan-primary,.seisan-card .linkish{display:inline-flex;align-items:center;justify-content:center;min-height:48px;border-radius:12px;font-weight:800;cursor:pointer}',
      '.seisan-primary{width:100%;margin-top:16px;border:0;background:#145c3d;color:#fff;font-size:17px}',
      '.seisan-primary:disabled{opacity:.6;cursor:wait}',
      '.seisan-links{display:flex;flex-direction:column;align-items:flex-start;gap:4px;margin-top:14px}',
      '.seisan-card .linkish{border:0;background:transparent;color:#0f5132;padding:0;min-height:36px;font-weight:750;text-decoration:underline}',
      '.seisan-error{min-height:1.2em;margin-top:10px;color:#9d2f2f;font-weight:700;line-height:1.45}',
      '.seisan-note{background:#f4f8f5;border-radius:12px;padding:10px 12px;color:#40564b;font-size:14px}',
      '#seisanAccountBar{position:fixed;top:0;left:0;right:0;z-index:60200;display:none;align-items:center;gap:8px;min-height:46px;padding:6px 12px;background:#0f5132;color:#fff;box-sizing:border-box;font:600 14px/1.2 -apple-system,BlinkMacSystemFont,"Hiragino Sans","Yu Gothic",sans-serif}',
      'html.seisan-ready #seisanAccountBar{display:flex}',
      'html.seisan-locked #seisanAccountBar{display:none!important}',
      '#seisanAccountBar strong{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '#seisanSyncState{font-size:12px;opacity:.9;white-space:nowrap}',
      '#seisanAccountBar a,#seisanAccountBar button{color:#0f5132;background:#fff;border:0;border-radius:999px;min-height:32px;padding:0 12px;font-weight:800;text-decoration:none;cursor:pointer}',
      '#seisanAdminLink[hidden]{display:none!important}',
      'html.seisan-ready body:not([data-seisan-page="admin"]){padding-top:46px}',
      'html.seisan-ready #knowledgeGroupChooserV123{padding-top:74px}',
      'html.seisan-ready .top{top:46px}',
      '@media(max-width:700px){#seisanAccountBar{padding-inline:8px}#seisanAccountBar a,#seisanAccountBar button{padding-inline:10px}}'
    ].join('');
    document.head.appendChild(style);
  }

  function el(tag, attrs, text) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (key) {
      if (key === 'hidden') node.hidden = !!attrs[key];
      else node.setAttribute(key, attrs[key]);
    });
    if (text != null) node.textContent = text;
    return node;
  }

  function field(id, label, ja, type, autocomplete) {
    var wrap = document.createElement('div');
    var lab = el('label', { for: id });
    lab.appendChild(document.createTextNode(label));
    lab.appendChild(el('small', null, ja));
    wrap.appendChild(lab);
    wrap.appendChild(el('input', { id: id, type: type, autocomplete: autocomplete, required: 'required' }));
    return wrap;
  }

  var gate, errorNode, views, client, recoveryMode, settled;
  var resolveReady;
  var ready = new Promise(function (resolve) { resolveReady = resolve; });

  function showError(text) {
    if (errorNode) errorNode.textContent = text || '';
  }

  function setBusy(form, busy) {
    var button = form.querySelector('button[type="submit"]');
    if (button) button.disabled = busy;
  }

  function show(name) {
    if (!views) return;
    Object.keys(views).forEach(function (key) {
      views[key].hidden = key !== name;
    });
    showError('');
  }

  function friendlyAuthError(error) {
    if (!error) return 'Something went wrong. / うまくいきませんでした。';
    var msg = String(error.message || '');
    var code = String(error.code || error.error_code || '');
    if (/failed to fetch|network|load failed|offline/i.test(msg)) {
      return 'Cannot reach the server. Check your internet and try again. / サーバーに接続できません。インターネットを確認してください。';
    }
    if (code === 'invalid_credentials' || /invalid login/i.test(msg)) {
      return 'Email or password is not correct. / メールアドレスかパスワードが違います。';
    }
    if (code === 'user_already_exists' || code === 'email_exists' || /already registered/i.test(msg)) {
      return 'That email already has an account. Please log in. / このメールは登録済みです。ログインしてください。';
    }
    if (code === 'weak_password' || /weak/i.test(msg)) {
      return 'Please use a longer password (at least 8 characters). / パスワードは8文字以上にしてください。';
    }
    if (code === 'over_request_rate_limit' || /rate limit/i.test(msg)) {
      return 'Please wait a minute and try again. / 少し待ってからもう一度試してください。';
    }
    if (/email not confirmed/i.test(msg)) {
      return 'Please open the link in your email first, then log in. / メールのリンクを開いてから、ログインしてください。';
    }
    return msg;
  }

  function validEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  function cleanName(value) {
    return String(value || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
  }

  function buildGate() {
    injectChrome();
    gate = el('div', { id: 'seisanAuthGate', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'seisanAuthTitle' });
    var card = el('div', { class: 'seisan-card' });
    var title = el('h1', { id: 'seisanAuthTitle' }, '生産管理 Reviewer');
    card.appendChild(title);

    views = {};

    views.loading = el('div');
    views.loading.appendChild(el('p', null, 'Loading… / 読み込み中…'));

    views.setup = el('div');
    views.setup.appendChild(el('p', null, 'This reviewer is not connected yet. Jun: open SETUP.md, create the Supabase project, then paste the URL and anon key into supabase-config.js.'));
    views.setup.appendChild(el('p', { class: 'seisan-note' }, 'Students cannot sign in until that is done. / 設定が終わるまでログインできません。'));

    views.library = el('div');
    views.library.appendChild(el('p', null, 'The sign-in library did not load. Check the internet connection and refresh. / ログイン用のファイルを読み込めません。通信を確認して、再読み込みしてください。'));

    function panel(name, heading, ja) {
      var box = el('form', { id: 'seisan-' + name });
      var h = el('p');
      var strong = el('strong', null, heading);
      strong.appendChild(el('span', { class: 'ja' }, ja));
      h.appendChild(strong);
      box.appendChild(h);
      views[name] = box;
      return box;
    }

    var login = panel('login', 'Log in', 'ログイン');
    login.appendChild(field('seisan-login-email', 'Email', 'メールアドレス', 'email', 'username'));
    login.appendChild(field('seisan-login-password', 'Password', 'パスワード', 'password', 'current-password'));
    login.appendChild(el('button', { class: 'seisan-primary', type: 'submit' }, 'Log in / ログイン'));
    var loginLinks = el('div', { class: 'seisan-links' });
    loginLinks.appendChild(el('button', { type: 'button', class: 'linkish', id: 'seisan-go-signup' }, 'Create account / アカウント作成'));
    loginLinks.appendChild(el('button', { type: 'button', class: 'linkish', id: 'seisan-go-forgot' }, 'Forgot password / パスワードを忘れた'));
    login.appendChild(loginLinks);

    var signup = panel('signup', 'Create account', 'アカウント作成');
    signup.appendChild(el('p', null, 'Use your name and an email you can open. / 名前と、開けるメールアドレスを入れてください。'));
    signup.appendChild(field('seisan-signup-name', 'Your name', '名前', 'text', 'name'));
    signup.appendChild(field('seisan-signup-email', 'Email', 'メールアドレス', 'email', 'email'));
    signup.appendChild(field('seisan-signup-password', 'Password (8+ characters)', 'パスワード（8文字以上）', 'password', 'new-password'));
    signup.appendChild(field('seisan-signup-password2', 'Password again', 'パスワード（確認）', 'password', 'new-password'));
    signup.appendChild(el('button', { class: 'seisan-primary', type: 'submit' }, 'Create account / 作成する'));
    var signupLinks = el('div', { class: 'seisan-links' });
    signupLinks.appendChild(el('button', { type: 'button', class: 'linkish', id: 'seisan-go-login' }, 'I already have an account / アカウントがある'));
    signup.appendChild(signupLinks);

    var forgot = panel('forgot', 'Reset password', 'パスワード再設定');
    forgot.appendChild(el('p', null, 'We will email you a link. Open it on this same phone or computer. / メールのリンクは、この同じ端末で開いてください。'));
    forgot.appendChild(field('seisan-forgot-email', 'Email', 'メールアドレス', 'email', 'username'));
    forgot.appendChild(el('button', { class: 'seisan-primary', type: 'submit' }, 'Send reset link / リンクを送る'));
    var forgotLinks = el('div', { class: 'seisan-links' });
    forgotLinks.appendChild(el('button', { type: 'button', class: 'linkish', id: 'seisan-forgot-back' }, 'Back to log in / ログインに戻る'));
    forgot.appendChild(forgotLinks);

    views.forgotDone = el('div');
    views.forgotDone.appendChild(el('p', null, 'If this email has an account, a reset link is on its way. Open that link on this same phone or computer. / アカウントがある場合、リンクを送りました。同じ端末で開いてください。'));
    var forgotDoneLinks = el('div', { class: 'seisan-links' });
    forgotDoneLinks.appendChild(el('button', { type: 'button', class: 'linkish', id: 'seisan-forgot-done-back' }, 'Back to log in / ログインに戻る'));
    views.forgotDone.appendChild(forgotDoneLinks);

    views.checkEmail = el('div');
    views.checkEmail.appendChild(el('p', null, 'Check your email and tap the link. Then come back and log in. / メールのリンクを開いてから、ログインしてください。'));
    var checkLinks = el('div', { class: 'seisan-links' });
    checkLinks.appendChild(el('button', { type: 'button', class: 'linkish', id: 'seisan-check-back' }, 'Back to log in / ログインに戻る'));
    views.checkEmail.appendChild(checkLinks);

    var recovery = panel('recovery', 'Choose a new password', '新しいパスワード');
    recovery.appendChild(field('seisan-new-password', 'New password (8+ characters)', '新しいパスワード（8文字以上）', 'password', 'new-password'));
    recovery.appendChild(field('seisan-new-password2', 'New password again', '新しいパスワード（確認）', 'password', 'new-password'));
    recovery.appendChild(el('button', { class: 'seisan-primary', type: 'submit' }, 'Save password / 保存する'));

    views.database = el('div');
    views.database.appendChild(el('p', { id: 'seisan-database-copy' }, ''));
    views.database.appendChild(el('button', { class: 'seisan-primary', type: 'button', id: 'seisan-continue-local' }, 'Continue on this device only / この端末だけで続ける'));

    errorNode = el('div', { class: 'seisan-error', role: 'alert' });

    Object.keys(views).forEach(function (key) { card.appendChild(views[key]); });
    card.appendChild(errorNode);
    gate.appendChild(card);
    document.body.appendChild(gate);

    document.getElementById('seisan-go-signup').onclick = function () { show('signup'); };
    document.getElementById('seisan-go-login').onclick = function () { show('login'); };
    document.getElementById('seisan-go-forgot').onclick = function () { show('forgot'); };
    document.getElementById('seisan-forgot-back').onclick = function () { show('login'); };
    document.getElementById('seisan-forgot-done-back').onclick = function () { show('login'); };
    document.getElementById('seisan-check-back').onclick = function () { show('login'); };

    login.addEventListener('submit', onLogin);
    signup.addEventListener('submit', onSignup);
    forgot.addEventListener('submit', onForgot);
    recovery.addEventListener('submit', onRecovery);
    document.getElementById('seisan-continue-local').onclick = function () {
      var session = window.SEISAN_ACCOUNT && window.SEISAN_ACCOUNT.session;
      if (session) finishEnter(session, cachedProfile(session.user.id) || {
        id: session.user.id,
        display_name: nameFromUser(session.user),
        role: 'student',
        email: session.user.email || ''
      });
    };

    if (!isAdminPage()) {
      var bar = el('div', { id: 'seisanAccountBar' });
      bar.appendChild(el('strong', { id: 'seisanAccountName' }, ''));
      bar.appendChild(el('span', { id: 'seisanSyncState' }, ''));
      var adminLink = el('a', { id: 'seisanAdminLink', href: 'admin.html', hidden: 'hidden' }, 'Teacher');
      bar.appendChild(adminLink);
      var logout = el('button', { type: 'button', id: 'seisanLogout' }, 'Log out');
      logout.onclick = function () { signOut(); };
      bar.appendChild(logout);
      document.body.appendChild(bar);
    }
  }

  function nameFromUser(user) {
    var meta = user.user_metadata || {};
    return cleanName(meta.display_name) || 'Student';
  }

  function cachedProfile(userId) {
    try {
      var data = JSON.parse(localStorage.getItem('seisan-profile-cache') || 'null');
      if (data && data.id === userId) return data;
    } catch (err) { /* ignore */ }
    return null;
  }

  function cacheProfile(profile) {
    try {
      localStorage.setItem('seisan-profile-cache', JSON.stringify({
        id: profile.id,
        display_name: profile.display_name,
        role: profile.role,
        email: profile.email || ''
      }));
    } catch (err) { /* ignore */ }
  }

  function applyDisplayName(name) {
    var clean = cleanName(name);
    if (clean.length < 2) return;
    try { localStorage.setItem('aseanStudentNameV1', clean); } catch (err) { /* ignore */ }
    var value = document.getElementById('studentNameHomeValue');
    if (value) value.textContent = clean;
    var card = document.getElementById('studentNameHomeCard');
    if (card) card.classList.add('show');
    var hn = document.getElementById('studentHeaderName');
    if (hn) hn.textContent = clean;
    var hi = document.getElementById('studentHeaderIdentity');
    if (hi) hi.hidden = !clean;
    var barName = document.getElementById('seisanAccountName');
    if (barName) barName.textContent = clean;
  }

  window.SEISAN_ON_DISPLAY_NAME = function (name) {
    applyDisplayName(name);
    var session = window.SEISAN_ACCOUNT && window.SEISAN_ACCOUNT.session;
    if (!client || !session) return;
    client.from('profiles').update({ display_name: cleanName(name) }).eq('id', session.user.id).then(function (res) {
      if (res.error) showError(res.error.message);
    });
  };

  window.SEISAN_SET_SYNC = function (text) {
    var node = document.getElementById('seisanSyncState');
    if (node) node.textContent = text || '';
  };

  function lockOthers(locked) {
    document.documentElement.classList.toggle(LOCK, locked);
    document.documentElement.classList.toggle(READY, !locked);
    document.querySelectorAll('body > *').forEach(function (node) {
      if (node.id === 'seisanAuthGate' || node.id === 'seisanAccountBar') return;
      if (locked) node.setAttribute('inert', '');
      else node.removeAttribute('inert');
    });
  }

  function watchNewNodes() {
    if (!document.body) return;
    var observer = new MutationObserver(function () {
      if (!document.documentElement.classList.contains(LOCK)) return;
      document.querySelectorAll('body > *').forEach(function (node) {
        if (node.id === 'seisanAuthGate' || node.id === 'seisanAccountBar') return;
        if (!node.hasAttribute('inert')) node.setAttribute('inert', '');
      });
    });
    observer.observe(document.body, { childList: true });
    window.SEISAN_LOCK_OBSERVER = observer;
  }

  async function loadProfile(session) {
    var res = await client.from('profiles').select('id, display_name, role, email, last_seen_at').eq('id', session.user.id).maybeSingle();
    if (res.error) throw res.error;
    if (!res.data) {
      await new Promise(function (resolve) { setTimeout(resolve, 500); });
      res = await client.from('profiles').select('id, display_name, role, email, last_seen_at').eq('id', session.user.id).maybeSingle();
      if (res.error) throw res.error;
    }
    return res.data;
  }

  async function enterApp(session) {
    if (recoveryMode) {
      show('recovery');
      return;
    }
    show('loading');
    var profile;
    try {
      profile = await loadProfile(session);
    } catch (err) {
      var cached = cachedProfile(session.user.id);
      if (cached && /failed to fetch|network|load failed|offline/i.test(String(err.message || err))) {
        profile = cached;
        window.SEISAN_SET_SYNC('Offline');
      } else {
        var copy = document.getElementById('seisan-database-copy');
        if (copy) {
          copy.textContent = 'Signed in, but student records are not ready. Jun needs to run supabase/schema.sql. / ログインできましたが、記録用のデータベースがまだです。先生に supabase/schema.sql の実行を頼んでください。 ' + (err.message || '');
        }
        window.SEISAN_ACCOUNT.session = session;
        show('database');
        return;
      }
    }
    if (!profile) {
      var missing = document.getElementById('seisan-database-copy');
      if (missing) missing.textContent = 'Your account has no profile row yet. Jun needs to run supabase/schema.sql. / プロフィールがありません。先生に設定を頼んでください。';
      window.SEISAN_ACCOUNT.session = session;
      show('database');
      return;
    }
    cacheProfile(profile);
    try { await client.rpc('touch_my_presence'); } catch (err) { /* presence is optional */ }
    var ctx = { status: 'ready', session: session, profile: profile, client: client };
    if (window.SEISAN_BEFORE_UNLOCK) {
      try {
        var result = await window.SEISAN_BEFORE_UNLOCK(ctx);
        if (result === 'reload') return;
      } catch (err) {
        window.SEISAN_SET_SYNC('Offline');
      }
    }
    finishEnter(session, profile, ctx);
  }

  function finishEnter(session, profile, ctx) {
    window.SEISAN_ACCOUNT.session = session;
    window.SEISAN_ACCOUNT.profile = profile;
    applyDisplayName(profile.display_name || nameFromUser(session.user));
    var link = document.getElementById('seisanAdminLink');
    if (link) link.hidden = profile.role !== 'admin';
    try { localStorage.setItem('asean-auth-user-id', session.user.id); } catch (err) { /* ignore */ }
    gate.hidden = true;
    lockOthers(false);
    if (!settled) {
      settled = true;
      resolveReady(ctx || { status: 'ready', session: session, profile: profile, client: client });
    }
  }

  async function onLogin(event) {
    event.preventDefault();
    var form = event.target;
    var email = document.getElementById('seisan-login-email').value.trim().toLowerCase();
    var password = document.getElementById('seisan-login-password').value;
    if (!validEmail(email) || !password) {
      showError('Enter your email and password. / メールアドレスとパスワードを入れてください。');
      return;
    }
    setBusy(form, true);
    showError('');
    var res = await client.auth.signInWithPassword({ email: email, password: password });
    setBusy(form, false);
    if (res.error) {
      showError(friendlyAuthError(res.error));
      return;
    }
    if (res.data.session) enterApp(res.data.session);
  }

  async function onSignup(event) {
    event.preventDefault();
    var form = event.target;
    var name = cleanName(document.getElementById('seisan-signup-name').value);
    var email = document.getElementById('seisan-signup-email').value.trim().toLowerCase();
    var password = document.getElementById('seisan-signup-password').value;
    var again = document.getElementById('seisan-signup-password2').value;
    if (name.length < 2 || name.length > 60) {
      showError('Please enter your name (2 to 60 characters). / 名前を入れてください。');
      return;
    }
    if (!validEmail(email)) {
      showError('Please enter a real email address. / 正しいメールアドレスを入れてください。');
      return;
    }
    if (password.length < 8) {
      showError('Use at least 8 characters. / 8文字以上にしてください。');
      return;
    }
    if (password !== again) {
      showError('The two passwords do not match. / パスワードが一致しません。');
      return;
    }
    setBusy(form, true);
    showError('');
    var res = await client.auth.signUp({
      email: email,
      password: password,
      options: {
        data: { display_name: name },
        emailRedirectTo: redirectUrl()
      }
    });
    setBusy(form, false);
    if (res.error) {
      showError(friendlyAuthError(res.error));
      return;
    }
    if (res.data.session) {
      enterApp(res.data.session);
      return;
    }
    show('checkEmail');
  }

  async function onForgot(event) {
    event.preventDefault();
    var form = event.target;
    var email = document.getElementById('seisan-forgot-email').value.trim().toLowerCase();
    if (!validEmail(email)) {
      showError('Please enter your email. / メールアドレスを入れてください。');
      return;
    }
    setBusy(form, true);
    showError('');
    try { sessionStorage.setItem('seisan-recovery-pending', '1'); } catch (err) { /* ignore */ }
    var res = await client.auth.resetPasswordForEmail(email, { redirectTo: redirectUrl() });
    setBusy(form, false);
    if (res.error) {
      showError(friendlyAuthError(res.error));
      return;
    }
    show('forgotDone');
  }

  async function onRecovery(event) {
    event.preventDefault();
    var form = event.target;
    var password = document.getElementById('seisan-new-password').value;
    var again = document.getElementById('seisan-new-password2').value;
    if (password.length < 8) {
      showError('Use at least 8 characters. / 8文字以上にしてください。');
      return;
    }
    if (password !== again) {
      showError('The two passwords do not match. / パスワードが一致しません。');
      return;
    }
    setBusy(form, true);
    showError('');
    var res = await client.auth.updateUser({ password: password });
    setBusy(form, false);
    if (res.error) {
      showError(friendlyAuthError(res.error));
      return;
    }
    recoveryMode = false;
    try { sessionStorage.removeItem('seisan-recovery-pending'); } catch (err) { /* ignore */ }
    var sessionRes = await client.auth.getSession();
    if (sessionRes.data.session) enterApp(sessionRes.data.session);
    else show('login');
  }

  async function signOut() {
    var flushed = true;
    if (window.SEISAN_BEFORE_SIGNOUT) {
      try { flushed = await window.SEISAN_BEFORE_SIGNOUT(); }
      catch (err) { flushed = false; }
    }
    if (flushed === false) {
      var ok = window.confirm('The latest progress is not on the server yet. Log out anyway? It may be lost.\n\n最新の学習記録がまだサーバーにありません。ログアウトすると消えることがあります。');
      if (!ok) return;
    }
    clearProgressStorage();
    try { sessionStorage.removeItem('seisan-hydrate-reload'); } catch (err) { /* ignore */ }
    if (client) {
      try { await client.auth.signOut(); } catch (err) { /* still leave the page */ }
    }
    location.reload();
  }

  function startAuth() {
    if (!cfg) {
      show('setup');
      if (!settled) {
        settled = true;
        resolveReady({ status: 'unconfigured', session: null, profile: null, client: null });
      }
      return;
    }
    if (!window.supabase || !window.supabase.createClient) {
      show('library');
      if (!settled) {
        settled = true;
        resolveReady({ status: 'library-missing', session: null, profile: null, client: null });
      }
      return;
    }
    client = window.supabase.createClient(cfg.url, cfg.anonKey, {
      auth: {
        flowType: 'pkce',
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true
      }
    });
    window.SEISAN_ACCOUNT.client = client;
    client.auth.onAuthStateChange(function (event, session) {
      if (event === 'PASSWORD_RECOVERY') {
        recoveryMode = true;
        show('recovery');
        return;
      }
      if (event === 'SIGNED_OUT') {
        recoveryMode = false;
        show('login');
        return;
      }
      if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session && !recoveryMode) {
        enterApp(session);
      }
      if (event === 'INITIAL_SESSION' && !session) show('login');
    });
  }

  window.SEISAN_ACCOUNT = {
    ready: ready,
    client: null,
    session: null,
    profile: null,
    config: cfg,
    signOut: signOut
  };

  function boot() {
    buildGate();
    watchNewNodes();
    lockOthers(true);
    show('loading');
    startAuth();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
