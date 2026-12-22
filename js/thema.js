// Licht, donker of automatisch (zoals de telefoon). Laadt vóór de stijl wordt getekend, zodat er niets knippert.
(function () {
  var t = null;
  try { t = JSON.parse(localStorage.getItem('gezinsplanner.thema')); } catch (e) { /* niets bewaard */ }
  window.zetThema = function (keuze) {
    var html = document.documentElement;
    if (keuze === 'licht' || keuze === 'donker') html.dataset.thema = keuze; else delete html.dataset.thema;
    var donker = keuze === 'donker' || (keuze !== 'licht' && matchMedia('(prefers-color-scheme: dark)').matches);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = donker ? '#1b1815' : '#f6f3ee';
  };
  window.zetThema(t);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
    var nu = null;
    try { nu = JSON.parse(localStorage.getItem('gezinsplanner.thema')); } catch (e) { /* */ }
    window.zetThema(nu);
  });
})();
