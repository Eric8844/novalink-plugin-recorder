/**
 * 「录制」这一页：看状态、挑声音和画质、按开始或结束。
 *
 * 页面上不存任何设置：挑的东西先记在内存里，按「开始录制」时一次性交给启动器，
 * 由它存盘。这样关掉页面也不会留下半套配置。
 */
(function () {
  "use strict";

  var dot = document.getElementById("dot");
  var title = document.getElementById("title");
  var sub = document.getElementById("sub");
  var toggle = document.getElementById("toggle");
  var audioBox = document.getElementById("audio");
  var fpsBox = document.getElementById("fps");
  var bitrateBox = document.getElementById("bitrate");
  var encoderSel = document.getElementById("encoder");
  var encoderHint = document.getElementById("encoder-hint");
  var dirPath = document.getElementById("dir-path");
  var dirPick = document.getElementById("dir-pick");
  var audioHint = document.getElementById("audio-hint");
  var bitrateHint = document.getElementById("bitrate-hint");
  var whereBox = document.getElementById("where");
  var noticeBox = document.getElementById("notice");
  var problemBox = document.getElementById("problem");

  var snapshot = null; // { state, devices, settings }
  var playing = null;
  var choice = { audio: "system", fps: 60, bitrateKbps: 12000, encoder: "auto", saveDir: "" };
  var busy = false;
  var touched = false; // 用户自己动过设置之后，就别再被启动器的值覆盖
  var lastSaved = "";
  var problem = "";

  var AUDIO_LABEL = { system: "系统声音", mic: "麦克风", none: "不录声音" };
  var ENCODER_LABEL = {
    auto: "自动",
    h264_nvenc: "NVIDIA · H.264",
    hevc_nvenc: "NVIDIA · HEVC",
    h264_qsv: "Intel 核显 · H.264",
    hevc_qsv: "Intel 核显 · HEVC",
    h264_amf: "AMD · H.264",
    hevc_amf: "AMD · HEVC",
    libx264: "CPU 编码",
  };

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

  function mark(box, attr, value) {
    var chips = box.querySelectorAll(".opt-chip");
    for (var i = 0; i < chips.length; i += 1) {
      chips[i].classList.toggle("on", chips[i].getAttribute(attr) === String(value));
      chips[i].disabled = busy;
    }
  }

  /** 选中的那一档在这台电脑上到底能不能录——说清楚，别让人录完才发现没声音 */
  function availability() {
    var devices = snapshot ? snapshot.devices : null;
    if (choice.audio === "none") return "";
    if (!devices || !devices.checked) return "开始录制时自动确认设备";
    if (choice.audio === "system") {
      if (devices.system) return "这台电脑上：" + devices.system;
      return devices.mic ? "没找到能录系统声音的设备，可以改录麦克风" : "没找到能录声音的设备，这次只录画面";
    }
    if (devices.mic) return "这台电脑上：" + devices.mic;
    return devices.system ? "没找到麦克风，可以改录系统声音" : "没找到麦克风，这次只录画面";
  }

  function renderSettings() {
    mark(audioBox, "data-audio", choice.audio);
    mark(fpsBox, "data-fps", choice.fps);
    mark(bitrateBox, "data-bitrate", choice.bitrateKbps);
    encoderSel.value = choice.encoder;
    encoderSel.disabled = busy;
    var state = snapshot ? snapshot.state : null;
    if (state && state.recording && state.encoder) {
      encoderHint.textContent = "这次用的是 " + (ENCODER_LABEL[state.encoder] || state.encoder);
    } else if (choice.encoder === "auto") {
      encoderHint.textContent = "先试显卡，哪一种都编不出来才用 CPU";
    } else {
      encoderHint.textContent = "选定这一档真跑不动时，会自动换成能用的那一种";
    }
    audioHint.textContent = availability();
    bitrateHint.textContent = "每秒最多 " + Math.round(choice.bitrateKbps / 1000) + " Mbps：越高画面越干净，文件也越大";
    dirPath.textContent = choice.saveDir || "「视频」文件夹";
  }

  function renderWhere() {
    // 存放位置已经单独一行了，这里只在需要提醒时说话
    if (choice.saveDir) show(whereBox, "录好的文件会直接放进这个文件夹。", "");
    else show(whereBox, "", "");
  }

  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, function (ch) {
      return ch === "&" ? "&amp;" : ch === "<" ? "&lt;" : ch === ">" ? "&gt;" : ch === '"' ? "&quot;" : "&#39;";
    });
  }

  function show(box, text, kind) {
    if (!text) {
      box.className = "note hidden";
      box.textContent = "";
      return;
    }
    box.className = "note" + (kind ? " " + kind : "");
    box.textContent = text;
  }

  function render() {
    var state = snapshot ? snapshot.state : null;
    var recording = !!(state && state.recording);
    dot.classList.toggle("hidden", !recording);

    if (busy) {
      toggle.disabled = true;
      toggle.className = "btn";
      toggle.textContent = recording ? "正在结束…" : "正在开始…";
    } else if (recording) {
      toggle.disabled = false;
      toggle.className = "btn danger";
      toggle.textContent = "结束录制";
    } else {
      toggle.className = "btn primary";
      toggle.textContent = "开始录制";
      toggle.disabled = !!problem || !playing;
    }

    if (!snapshot) {
      title.textContent = "游戏录制";
      sub.textContent = "正在问启动器…";
    } else if (recording) {
      title.textContent = "正在录制";
      sub.textContent =
        (fileName(state.file) || "正在写文件") +
        " · 已录 " +
        clock(state.startedAt) +
        (state.message ? " · " + state.message : "");
    } else {
      title.textContent = "游戏录制";
      sub.textContent = !playing
        ? "先把游戏启动起来，回来这里就能录"
        : "录游戏窗口；找不到窗口时退回整块屏幕，并且会告诉你";
    }

    renderSettings();
    renderWhere();
    show(noticeBox, lastSaved, "ok");
    show(problemBox, problem, "bad");
  }

  function toast(text, kind) {
    if (!text) return;
    lumen.call("toast", { text: text, kind: kind || "ok" }).catch(function () {});
  }

  function adopt(next) {
    snapshot = next;
    if (!touched && next && next.settings) {
      choice.audio = next.settings.audio || "system";
      choice.fps = Number(next.settings.fps) || 60;
      choice.bitrateKbps = Number(next.settings.bitrateKbps) || 12000;
      choice.encoder = next.settings.encoder || "auto";
      choice.saveDir = next.settings.saveDir || "";
    }
    if (next && next.state && next.state.notice) lastSaved = next.state.notice;
    render();
  }

  function ask() {
    lumen
      .call("record.state")
      .then(function (next) {
        problem = "";
        adopt(next);
      })
      .catch(function (err) {
        problem = err && err.message ? err.message : "问不到录制状态。";
        render();
      });
  }

  audioBox.addEventListener("click", function (event) {
    var hit = event.target.closest("[data-audio]");
    if (!hit || busy) return;
    choice.audio = hit.getAttribute("data-audio");
    touched = true;
    render();
  });

  fpsBox.addEventListener("click", function (event) {
    var hit = event.target.closest("[data-fps]");
    if (!hit || busy) return;
    choice.fps = Number(hit.getAttribute("data-fps")) || 60;
    touched = true;
    render();
  });

  bitrateBox.addEventListener("click", function (event) {
    var hit = event.target.closest("[data-bitrate]");
    if (!hit || busy) return;
    choice.bitrateKbps = Number(hit.getAttribute("data-bitrate")) || 12000;
    touched = true;
    render();
  });

  encoderSel.addEventListener("change", function () {
    if (busy) return;
    choice.encoder = encoderSel.value || "auto";
    touched = true;
    render();
  });

  dirPick.addEventListener("click", function () {
    if (busy) return;
    dirPick.disabled = true;
    lumen
      .call("record.pick")
      .then(function (picked) {
        dirPick.disabled = false;
        if (!picked) return; // 用户点了取消，什么都不改
        choice.saveDir = String(picked);
        touched = true;
        render();
      })
      .catch(function (err) {
        dirPick.disabled = false;
        toast((err && err.message) || "没能换文件夹，稍后再试一次。", "warn");
      });
  });

  toggle.addEventListener("click", function () {
    if (busy || !snapshot) return;
    var recording = snapshot.state && snapshot.state.recording;
    busy = true;
    problem = "";
    lastSaved = recording ? lastSaved : "";
    render();

    var job = recording
      ? lumen.call("record.stop")
      : lumen.call("record.start", {
          audio: choice.audio,
          fps: choice.fps,
          bitrateKbps: choice.bitrateKbps,
          encoder: choice.encoder,
          saveDir: choice.saveDir,
        });

    job
      .then(function (result) {
        busy = false;
        if (recording) {
          touched = false;
          lastSaved = result.saved || "这一段录完了。";
          toast(lastSaved, "ok");
          adopt({ state: result.state, devices: result.devices, settings: result.settings });
        } else {
          toast("开始录制：" + fileName(result.state && result.state.file), "ok");
          adopt(result);
        }
      })
      .catch(function (err) {
        busy = false;
        problem = err && err.message ? err.message : "这一步没成功，稍后再试一次。";
        toast(problem, "warn");
        render();
      });
  });

  lumen.onState(function (state) {
    var next = state && state.playing ? state.playing : null;
    if (next !== playing) {
      playing = next;
      render();
    }
  });

  window.setInterval(function () {
    if (!busy && snapshot && snapshot.state && snapshot.state.recording) {
      sub.textContent =
        (fileName(snapshot.state.file) || "正在写文件") +
        " · 已录 " +
        clock(snapshot.state.startedAt) +
        (snapshot.state.message ? " · " + snapshot.state.message : "");
    }
  }, 1000);

  window.setInterval(function () {
    if (!busy) ask();
  }, 6000);

  ask();
})();
