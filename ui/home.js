/**
 * 主页上的那一条：游戏在跑才让按开始，在录的时候换成结束。
 *
 * 状态永远从 record.state 问，不从自己上一次的记忆里猜——
 * 录制是真机上的子进程，窗口一关它就自己结束了，界面上得跟上。
 */
(function () {
  "use strict";

  var row = document.getElementById("row");
  var dot = document.getElementById("dot");
  var title = document.getElementById("title");
  var sub = document.getElementById("sub");
  var toggle = document.getElementById("toggle");

  var snapshot = null; // { state, devices, settings }
  var playing = null; // 启动器报的游戏版本；null 表示没在玩
  var busy = false;
  var problem = "";
  var lastSaved = "";

  function audioText(choice) {
    if (choice === "none") return "不录声音";
    if (choice === "mic") return "带麦克风";
    return "带系统声音";
  }

  function fileName(path) {
    if (!path) return "";
    var parts = String(path).split(/[\\/]/);
    return parts[parts.length - 1] || path;
  }

  function clock(startedAt) {
    var secs = Math.max(0, Math.round((Date.now() - Number(startedAt || 0)) / 1000));
    var m = Math.floor(secs / 60);
    var s = secs % 60;
    return m + ":" + (s < 10 ? "0" + s : s);
  }

  function render() {
    var state = snapshot ? snapshot.state : null;
    var recording = !!(state && state.recording);

    row.classList.toggle("live", recording);
    dot.classList.toggle("hidden", !recording);

    if (busy) {
      toggle.disabled = true;
      toggle.className = "btn";
      toggle.textContent = recording ? "正在结束…" : "正在开始…";
      return;
    }

    if (!snapshot) {
      title.textContent = "游戏录制";
      sub.textContent = "正在问启动器…";
      toggle.disabled = true;
      toggle.className = "btn primary";
      toggle.textContent = "开始录制";
      return;
    }

    if (recording) {
      var name = fileName(state.file) || "正在写文件";
      var extra = state.message ? " · " + state.message : "";
      title.textContent = "正在录制";
      sub.textContent = name + " · " + clock(state.startedAt) + extra;
      toggle.disabled = false;
      toggle.className = "btn danger";
      toggle.textContent = "结束录制";
      return;
    }

    toggle.className = "btn primary";
    toggle.disabled = false;
    title.textContent = "游戏录制";

    if (problem) {
      sub.textContent = problem;
      toggle.disabled = true;
      return;
    }
    if (lastSaved) {
      sub.textContent = lastSaved;
      return;
    }
    if (!playing) {
      sub.textContent = "先把游戏启动起来，回来这里就能录";
      toggle.disabled = true;
      return;
    }
    sub.textContent =
      "录游戏窗口，" +
      audioText(snapshot.settings ? snapshot.settings.audio : "system") +
      "；找不到窗口就录整块屏幕";
  }

  function toast(text, kind) {
    if (!text) return;
    lumen.call("toast", { text: text, kind: kind || "ok" }).catch(function () {});
  }

  function ask() {
    lumen
      .call("record.state")
      .then(function (next) {
        snapshot = next;
        problem = "";
        if (next && next.state && next.state.notice) lastSaved = next.state.notice;
        render();
      })
      .catch(function (err) {
        problem = err && err.message ? err.message : "问不到录制状态。";
        render();
      });
  }

  toggle.addEventListener("click", function () {
    if (busy || !snapshot) return;
    busy = true;
    lastSaved = "";
    problem = "";
    var recording = snapshot.state && snapshot.state.recording;
    render();

    var job = recording
      ? lumen.call("record.stop")
      : lumen.call("record.start", { audio: snapshot.settings ? snapshot.settings.audio : "system" });

    job
      .then(function (result) {
        snapshot = recording
          ? { state: result.state, devices: result.devices, settings: result.settings }
          : result;
        if (recording) {
          lastSaved = result.saved || "这一段录完了。";
          toast(lastSaved, "ok");
        } else {
          toast("开始录制：" + fileName(result.state && result.state.file), "ok");
        }
      })
      .catch(function (err) {
        problem = err && err.message ? err.message : "这一步没成功，稍后再试一次。";
        toast(problem, "warn");
      })
      .then(function () {
        busy = false;
        render();
      });
  });

  lumen.onState(function (state) {
    playing = state && state.playing ? state.playing : null;
    render();
  });

  // 录制中每秒走一次时长；闲下来时也隔一会儿再看一眼，窗口关掉导致的收尾能自己浮现出来
  window.setInterval(function () {
    if (busy) return;
    if (snapshot && snapshot.state && snapshot.state.recording) render();
  }, 1000);
  window.setInterval(function () {
    if (!busy) ask();
  }, 6000);

  ask();
})();
