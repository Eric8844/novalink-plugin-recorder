/**
 * 插件和启动器之间唯一的通道。
 *
 * 插件网页跑在一个没有同源资格的沙箱里，碰不到启动器的 DOM 和存储，
 * 所有事情都得靠 postMessage 来回问。这个文件把那套问答包成 window.lumen，
 * 页面里就只剩下「要什么」和「拿到什么」两件事。
 */
(function () {
  "use strict";

  var pending = new Map();
  var listeners = [];
  var current = null;
  var nextId = 1;

  function post(payload) {
    var message = { ns: "lumen.plugin" };
    for (var key in payload) {
      if (Object.prototype.hasOwnProperty.call(payload, key)) message[key] = payload[key];
    }
    parent.postMessage(message, "*");
  }

  /**
   * 问启动器要一样东西。15 秒还不回就当它没听见——
   * 按钮一直转圈比说一句「稍后再试」更难受。
   */
  function call(method, params) {
    return new Promise(function (resolve, reject) {
      var id = nextId++;
      pending.set(id, { resolve: resolve, reject: reject });
      post({ type: "call", id: id, method: method, params: params || {} });
      window.setTimeout(function () {
        if (!pending.has(id)) return;
        pending.delete(id);
        reject(new Error("启动器没有回应，稍后再试一次。"));
      }, 15000);
    });
  }

  /** 主题跟着启动器走：深浅色与强调色都由它说了算 */
  function paintTheme(state) {
    var theme = state && state.theme ? state.theme : {};
    var root = document.documentElement;
    root.dataset.theme = theme.dark ? "dark" : "light";
    if (typeof theme.accent === "string" && /^#[0-9a-f]{6}$/i.test(theme.accent)) {
      root.style.setProperty("--accent", theme.accent);
    }
  }

  function remember(state) {
    if (!state || typeof state !== "object") return;
    current = state;
    paintTheme(state);
    listeners.slice().forEach(function (fn) {
      try {
        fn(state);
      } catch (err) {
        // 一个页面写错了不该把别的页面也弄哑
        console.warn("lumen state handler failed", err);
      }
    });
  }

  window.addEventListener("message", function (event) {
    var data = event.data;
    if (!data || typeof data !== "object" || data.ns !== "lumen.host") return;

    if (data.type === "result") {
      var slot = pending.get(Number(data.id));
      if (!slot) return;
      pending.delete(Number(data.id));
      if (data.ok) slot.resolve(data.data);
      else slot.reject(new Error(typeof data.error === "string" ? data.error : "这一步没成功。"));
      return;
    }
    if (data.type === "hello") {
      remember(data.state);
      return;
    }
    if (data.type === "state") {
      remember(data.payload);
      return;
    }
    if (data.type === "theme") {
      paintTheme(data.payload);
    }
  });

  /** 告诉启动器自己现在多高；面板类页面一般用不上，卡片页会用它贴紧内容 */
  function resize(height) {
    var h = Math.ceil(Number(height) || document.documentElement.scrollHeight || 0);
    if (h > 0) post({ type: "resize", height: h });
  }

  window.lumen = {
    call: call,
    resize: resize,
    state: function () {
      return current;
    },
    onState: function (fn) {
      listeners.push(fn);
      if (current) fn(current);
    },
  };
})();
