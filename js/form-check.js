/* Bot check for forms (Cloudflare Turnstile). The same file is used on all of Robin's sites; the server half is turnstile.js.
   <form data-check="SITEKEY" data-check-action="contact" data-check-msg="Text shown if the check fails">
   Nothing loads until someone uses the form. Most people never see it; Cloudflare shows a tick box only when unsure.
   The answer is a hidden field, cf-turnstile-response, so FormData and ordinary posts carry it by themselves.
   Code that builds its own list of fields adds it: 'cf-turnstile-response': window.formCheck.token(form). */
(function () {
  var API = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  // On this Mac: Cloudflare's public test key, which always passes.
  var LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && '1x00000000000000000000AA';
  var MSG = {
    en: 'We could not check this form. Please reload the page and try again, or contact us by email.',
    pt: 'Não foi possível verificar este formulário. Recarregue a página e tente novamente, ou contacte-nos por email.',
    es: 'No hemos podido verificar este formulario. Recargue la página e inténtelo de nuevo, o escríbanos por correo electrónico.',
    fr: 'Nous n’avons pas pu vérifier ce formulaire. Rechargez la page et réessayez, ou contactez-nous par e-mail.',
    de: 'Dieses Formular konnte nicht geprüft werden. Bitte laden Sie die Seite neu und versuchen Sie es noch einmal, oder schreiben Sie uns eine E-Mail.',
  };
  var state = new WeakMap(), loading;
  function load() {
    return loading || (loading = new Promise(function (ok, no) {
      if (window.turnstile) return ok();
      var s = document.createElement('script');
      s.src = API; s.async = true;
      s.onload = function () { ok(); };
      s.onerror = function () { loading = null; s.remove(); no(); };
      document.head.appendChild(s);
    }));
  }
  function say(form, on) {
    var st = state.get(form);
    if (!st.msg) {
      st.msg = document.createElement('p');
      st.msg.className = 'form-check-msg'; st.msg.setAttribute('role', 'alert');
      st.msg.style.cssText = 'margin:12px 0 0;grid-column:1/-1;flex-basis:100%;font-size:16px';
      st.box.after(st.msg);
    }
    st.msg.textContent = on ? (form.dataset.checkMsg || MSG[(document.documentElement.lang || 'en').slice(0, 2)] || MSG.en) : '';
    st.msg.hidden = !on;
  }
  function start(form) {
    var st = state.get(form);
    if (st) return st;
    st = { token: '', box: document.createElement('div') };
    state.set(form, st);
    st.box.className = 'form-check';
    st.box.style.cssText = 'position:absolute;pointer-events:none'; // takes no room in the form unless a tick is needed
    var btn = form.querySelector('[type="submit"], button:not([type])');
    st.btn = btn;
    var at = btn;
    while (at && at.parentNode !== form) at = at.parentNode;
    // Above the button, or below the row when the button shares one with a field.
    if (at && at !== btn && at.querySelector('input:not([type="hidden"]), textarea')) at = at.nextSibling;
    form.insertBefore(st.box, at || null);
    render(form, st);
    return st;
  }
  // Match the colour behind the form, not the visitor's computer.
  function dark(el) {
    for (; el; el = el.parentElement) {
      var c = getComputedStyle(el).backgroundColor.match(/[\d.]+/g);
      if (c && (c[3] === undefined || +c[3] > 0.5)) return c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 < 128;
    }
    return false;
  }
  function render(form, st) {
    load().then(function () {
      if (st.id !== undefined) return;
      st.id = window.turnstile.render(st.box, {
        sitekey: LOCAL || form.dataset.check, action: form.dataset.checkAction || 'contact',
        appearance: 'interaction-only', theme: dark(form) ? 'dark' : 'light',
        size: form.clientWidth && form.clientWidth < 300 ? 'compact' : 'flexible',
        language: (document.documentElement.lang || 'auto').toLowerCase().slice(0, 2).replace('au', 'auto'),
        'before-interactive-callback': function () { st.box.style.cssText = 'margin:12px 0;grid-column:1/-1;flex-basis:100%'; },
        callback: function (t) { st.token = t; say(form, false); if (st.waiting) go(form, st); },
        'expired-callback': function () { st.token = ''; },
        'error-callback': function () { st.token = ''; if (st.waiting) fail(form, st); return true; },
      });
    }, function () { if (st.waiting) fail(form, st); });
  }
  function wait(form, st, on) {
    st.waiting = on; clearTimeout(st.timer);
    if (on) form.setAttribute('aria-busy', 'true'); else form.removeAttribute('aria-busy');
    if (st.btn) st.btn.style.opacity = on ? '.6' : '';
  }
  function hold(form, st) {
    wait(form, st, true);
    if (st.id === undefined) render(form, st);
    // Long enough for someone to tick the box if Cloudflare asks them to.
    st.timer = setTimeout(function () { fail(form, st); }, 60000);
  }
  function go(form, st) {
    var by = st.by; wait(form, st, false);
    if (st.answer) { var a = st.answer; st.answer = null; a[0](st.token); setTimeout(function () { again(st); }, 1500); return; }
    if (by && by.isConnected && !by.disabled) form.requestSubmit(by); else form.requestSubmit();
  }
  function fail(form, st) {
    wait(form, st, false); say(form, true);
    if (st.answer) { var a = st.answer; st.answer = null; a[1](new Error('check')); }
  }
  function again(st) { st.token = ''; if (st.id !== undefined && window.turnstile) window.turnstile.reset(st.id); }

  ['focusin', 'pointerdown'].forEach(function (ev) {
    document.addEventListener(ev, function (e) { var f = e.target.closest && e.target.closest('form[data-check]'); if (f) start(f); });
  });
  // Runs before the page's own submit code: holds the form back until the check has passed, then sends it on.
  window.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form.matches || !form.matches('form[data-check]')) return;
    var st = start(form);
    // Each answer works once. The page's own code reads it now; fetch a new one in case they send again.
    if (st.token) { setTimeout(function () { again(st); }, 1500); return; }
    e.preventDefault(); e.stopImmediatePropagation();
    if (st.waiting) return;
    say(form, false);
    st.by = e.submitter; hold(form, st);
  }, true);
  // Coming back to the page with the Back button: each answer works once, so get a new one.
  window.addEventListener('pageshow', function (e) {
    if (e.persisted) document.querySelectorAll('form[data-check]').forEach(function (f) { var st = state.get(f); if (st) again(st); });
  });
  window.formCheck = {
    token: function (form) { var st = state.get(form); return st ? st.token : ''; },
    // For buttons outside a <form>: put <div data-check="SITEKEY"></div> where the tick box may go, then
    // formCheck.ask(div).then(send, stop). On failure the message is already showing under the div.
    ask: function (box) {
      return new Promise(function (ok, no) {
        var st = start(box); say(box, false); st.answer = [ok, no];
        if (st.token) go(box, st); else hold(box, st);
      });
    },
  };
})();
