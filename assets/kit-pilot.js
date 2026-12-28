/* Kit email pilot (5.2, 2026-12-29) — sleep-type + humidity-calc (EN).
   Shows the $0 checklist link on screen the moment the Kit form is submitted,
   so nobody has to wait for the welcome email. No network calls of its own:
   the Kit embed script handles the signup (no API key on the page). */
(function () {
  var box = document.getElementById('kit-pilot');
  if (!box) return;
  var reveal = document.getElementById('kit-pilot-link');
  if (!reveal) return;
  var shown = false;
  function show() {
    if (shown) return;
    shown = true;
    reveal.hidden = false;
  }
  // Capture phase: runs before the Kit embed's own submit handler.
  document.addEventListener('submit', function (e) {
    if (e.target && box.contains(e.target)) show();
  }, true);
  // Kit takes over the button click in some flows; reveal after a valid email too.
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest || !box.contains(t)) return;
    var btn = t.closest('.formkit-submit');
    if (!btn) return;
    var form = btn.closest('form');
    var email = form ? form.querySelector('input[type="email"]') : null;
    if (email && (!email.value || !email.checkValidity())) return;
    show();
  }, true);
  // Also reveal when Kit renders its own success alert (covers the security-check flow).
  if (window.MutationObserver) {
    var embed = box.querySelector('.pilot-embed');
    if (embed) {
      new MutationObserver(function () {
        if (embed.querySelector('.formkit-alert-success, [data-element="success"]')) show();
      }).observe(embed, { childList: true, subtree: true });
    }
  }
})();
