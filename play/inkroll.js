// Inkroll: мост между игрой (Rust/wasm) и браузером. Плагин miniquad, подключается после mq_js_bundle.js.
// Функции ink_* вызываются из src/platform.rs.
"use strict";
(function () {
    var enc = new TextEncoder();
    var dec = new TextDecoder();
    var pending = null; // строка, которую Rust заберёт через ink_take
    var hidden = false; // вкладку прятали с прошлого вопроса

    function str(ptr, len) {
        return dec.decode(new Uint8Array(wasm_memory.buffer, ptr, len));
    }
    // готовит строку для Rust; возвращает длину в байтах или -1, если строки нет
    function stage(s) {
        if (s === null || s === undefined) {
            pending = null;
            return -1;
        }
        pending = enc.encode(String(s));
        return pending.length;
    }
    function isRu() {
        var l = null;
        try { l = localStorage.getItem("inkroll-lang"); } catch (e) {}
        if (l === "ru" || l === "en") return l === "ru";
        return (navigator.language || "en").toLowerCase().indexOf("ru") === 0;
    }
    function tr(ru, en) { return isRu() ? ru : en; }

    // телефон/планшет (или ?lite для проверки на ПК): лёгкий режим и ограничение чёткости
    var lite = window.matchMedia("(pointer: coarse)").matches || /[?&]lite\b/.test(location.search);
    // Плотность пикселей. На телефоне она 2.5-3: холст в полном разрешении (2-3 млн пикселей
    // каждый кадр) тормозит. 1.5 выглядит чётко, а рисовать в 3-4 раза меньше.
    // Значение не меняется после запуска: игра запоминает его один раз.
    var maxDpr = lite ? 1.5 : 2;
    function cappedDpi() {
        return high_dpi ? Math.min(window.devicePixelRatio || 1, maxDpr) : 1;
    }
    window.dpi_scale = cappedDpi; // для размеров холста и координат мыши в mq_js_bundle.js

    function register_plugin(importObject) {
        var env = importObject.env;
        env.dpi_scale = cappedDpi; // то же значение получает и сама игра
        env.ink_lite = function () { return lite ? 1 : 0; };
        env.ink_storage_get = function (kp, kl) {
            var v = null;
            try { v = localStorage.getItem("inkroll:" + str(kp, kl)); } catch (e) {}
            return stage(v);
        };
        env.ink_storage_set = function (kp, kl, vp, vl) {
            try { localStorage.setItem("inkroll:" + str(kp, kl), str(vp, vl)); } catch (e) {}
        };
        env.ink_take = function (ptr, len) {
            if (pending) new Uint8Array(wasm_memory.buffer, ptr, len).set(pending.subarray(0, len));
            pending = null;
        };
        env.ink_copy = function (p, l) {
            var text = str(p, l);
            var manual = function () {
                window.prompt(tr("Скопируйте код уровня:", "Copy the level code:"), text);
            };
            if (navigator.clipboard && window.isSecureContext) {
                navigator.clipboard.writeText(text).catch(manual);
            } else {
                manual();
            }
        };
        env.ink_paste_prompt = function () {
            return stage(window.prompt(tr("Вставьте код уровня (INK1:...)", "Paste the level code (INK1:...)"), ""));
        };
        env.ink_vibrate = function (ms) {
            try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {}
        };
        env.ink_lang_ru = function () { return isRu() ? 1 : 0; };
        env.ink_toggle_fullscreen = function () { window.inkToggleFullscreen(); };
        env.ink_is_fullscreen = function () {
            return (document.fullscreenElement || document.webkitFullscreenElement) ? 1 : 0;
        };
        env.ink_take_hidden = function () {
            var h = hidden;
            hidden = false;
            return h ? 1 : 0;
        };
        env.ink_leave = function () { window.location.href = "../"; };
        env.ink_ready = function () { if (window.inkReady) window.inkReady(); };
    }

    // свернули вкладку: игра встаёт на паузу (Rust спросит ink_take_hidden), звук замолкает
    document.addEventListener("visibilitychange", function () {
        var ctx = (typeof audio_context !== "undefined") ? audio_context : null;
        if (document.hidden) {
            hidden = true;
            if (ctx && ctx.state === "running") ctx.suspend();
        } else if (ctx && ctx.state === "suspended") {
            ctx.resume();
        }
    });

    // Размер холста. miniquad пересчитывает его только по событию "окно изменилось", а при входе
    // в полный экран оно приходит раньше, чем холст растянется: игра оставалась со старым
    // размером - картинка растягивалась, курсор "съезжал". Следим за самим холстом и округляем
    // размер (при масштабе Windows 125% дробные пиксели давали расхождение).
    window.resize = function (c, onResize) {
        var d = dpi_scale();
        var w = Math.max(1, Math.round(c.clientWidth * d));
        var h = Math.max(1, Math.round(c.clientHeight * d));
        if (c.width !== w || c.height !== h) {
            c.width = w;
            c.height = h;
            if (onResize) onResize(w, h);
        }
    };
    function syncSize() {
        if (typeof wasm_exports !== "undefined" && wasm_exports && wasm_exports.resize) {
            window.resize(canvas, wasm_exports.resize);
        }
    }
    function syncSoon() {
        syncSize();
        requestAnimationFrame(function () { syncSize(); requestAnimationFrame(syncSize); });
        setTimeout(syncSize, 250); // некоторые браузеры доводят размер после анимации
    }
    if (window.ResizeObserver) new ResizeObserver(syncSoon).observe(canvas);
    document.addEventListener("fullscreenchange", syncSoon);
    document.addEventListener("webkitfullscreenchange", syncSoon);
    window.addEventListener("orientationchange", syncSoon);

    // полный экран: разворачиваем всю страницу; на телефоне - ещё и поворачиваем горизонтально
    window.inkToggleFullscreen = function () {
        var d = document, el = d.documentElement;
        var fs = d.fullscreenElement || d.webkitFullscreenElement;
        try {
            if (fs) {
                (d.exitFullscreen || d.webkitExitFullscreen).call(d);
            } else {
                var r = (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
                if (r && r.then && screen.orientation && screen.orientation.lock) {
                    r.then(function () {
                        if (window.matchMedia("(pointer: coarse)").matches) screen.orientation.lock("landscape").catch(function () {});
                    }).catch(function () {});
                }
            }
        } catch (e) {}
    };

    miniquad_add_plugin({ register_plugin: register_plugin, name: "inkroll", version: 1 });
})();
