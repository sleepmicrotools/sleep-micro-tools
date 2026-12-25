/* Sleep Micro Tools — remembers the visitor's explicit EN / 日本語 choice. */
(function () {
  'use strict';

  if (typeof document === 'undefined' || !document.addEventListener) {
    return;
  }

  document.addEventListener('click', function (event) {
    var target = event.target;
    if (!target || typeof target.closest !== 'function') {
      return;
    }
    var link = target.closest('[data-set-lang]');
    if (!link) {
      return;
    }
    var lang = link.getAttribute('data-set-lang');
    if (!lang) {
      return;
    }
    try {
      localStorage.setItem('smt_lang', lang);
    } catch (err) {
      /* storage may be unavailable (private mode / file://) — ignore */
    }
  });
})();
