// Статистика посещений через GoatCounter (панель видна только владельцу счётчика).
// Подключение: <script src="stats.js" data-gc="имя-счётчика"></script>.
// Без имени (локальная сборка) ничего не отправляет. Свои визиты не считать:
// один раз открыть сайт с #toggle-goatcounter в конце адреса (в каждом браузере).
(function () {
  var q = [];
  function flush() {
    var gc = window.goatcounter;
    if (!gc || !gc.count) return;
    while (q.length) {
      var e = q.shift();
      gc.count({ path: e[0], title: e[1] || e[0], event: true });
    }
  }
  // событие: inkStat("download/apk", "Скачали APK")
  window.inkStat = function (path, title) { q.push([path, title]); flush(); };

  var me = document.currentScript, code = me && me.dataset.gc;
  if (!code || code.indexOf("{") === 0) { window.inkStat = function () {}; return; }
  var s = document.createElement("script");
  s.async = true;
  s.src = "https://gc.zgo.at/count.js";
  s.dataset.goatcounter = "https://" + code + ".goatcounter.com/count";
  s.onload = flush;
  document.head.appendChild(s);
})();
