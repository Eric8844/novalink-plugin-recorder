# 游戏录制（NovaLink Lumen 插件）

把这一局的游戏画面录成 MP4：**只录游戏那扇窗**，能带系统声音或麦克风。找不到游戏窗口时会老实退回整块屏幕，并在界面上说清楚这次录的是什么。

## 装它

NovaLink Lumen 启动器 → 插件市场 → 搜「游戏录制」→ 一键安装。

装完会多出两处入口：

- **主页**上的「游戏录制」卡片：一个按钮开始 / 结束，旁边就写着这次录的是什么。
- **侧边「录制」页**：声音、帧率、码率挑好了再按开始。

## 它怎么录

1. 按游戏进程找到那扇可见的顶层窗口，画面只取这一扇；
2. 同时问一遍这台电脑有哪些录音设备，按你选的那一档去取：
   - 系统声音（优先「立体声混音 / Stereo Mix」）
   - 麦克风
   - 不录声音
3. 用显卡编码把画面压成 H.264，声音编成 AAC 192k，一起写进一个 MP4；
4. 你关掉游戏窗口，录制自己就结束了，文件照样能放。

这台电脑没有任何可用录音设备时，只录画面，并在界面上写明——不会先让你以为有声音，录完才发现是静音的。

## 权限

| 权限 | 用在哪 |
| --- | --- |
| `state.read` | 读录制状态，以及开始 / 结束录制 |
| `toast` | 开始、结束、出错时在启动器里弹一句提示 |

插件不读账号，不碰令牌，也碰不到启动器的存储：它跑在一个没有同源资格的沙箱里，所有事情都通过 `postMessage` 问启动器。

## 宿主方法

插件页通过 `window.lumen.call(方法, 参数)` 调用。这三个方法都在启动器里实现，权限沿用 `state.read`。

### `record.state`

返回现在这一份快照，没有参数。

```json
{
  "state": {
    "recording": false,
    "file": "",
    "startedAt": 0,
    "encoder": "",
    "error": null,
    "window": "",
    "audioKind": "none",
    "notice": null,
    "message": ""
  },
  "devices": { "system": "立体声混音 (Realtek(R) Audio)", "mic": null, "checked": true },
  "settings": { "encoder": "h264_nvenc", "fps": 60, "bitrateKbps": 12000, "scaleWidth": 1920, "saveDir": "", "audio": "system" }
}
```

- `state.window`：这次录的那扇窗的标题；空串表示那次没找到窗口、录的是整块屏幕。
- `state.message`：给用户看的一句话，说明这段录的是窗口还是整块屏幕、带不带声音。
- `state.notice`：刚收尾的一次录制留下的说明（例如「游戏窗口关掉了，录制到此结束：xxx.mp4（128 MB）」）。

### `record.start`

开始录制，返回开始之后的快照。参数都可省，省掉的就沿用上次的设置。

```js
lumen.call("record.start", { audio: "system", fps: 60, bitrateKbps: 12000 });
```

| 参数 | 值 |
| --- | --- |
| `audio` | `"none"` / `"system"` / `"mic"` |
| `fps` | `5`–`240` |
| `bitrateKbps` | `500`–`200000` |
| `scaleWidth` | `0`（原尺寸）或偶数宽度 |

真正开始前启动器会把这套设置存下来，下次打开还是这一份。

### `record.stop`

结束录制，返回 `{ state, devices, settings, saved }`；`saved` 是一句「存到哪、多大」。

## 目录

```
plugin.json      插件清单：id、权限、主页卡片与「录制」页
ui/home.html     主页卡片
ui/page.html     「录制」页
ui/lumen.js      postMessage 桥：window.lumen.call / onState
ui/recorder.css  观感（间距、圆角、动效与启动器对齐，跟随深浅色）
```

## 发布自己的版本

1. 仓库根目录放 `plugin.json`（市场只认这个文件）；
2. 给仓库打上 topic **`novalink-plugin`**——市场就是按这个 topic 搜的；
3. 改 `version` 再推，装过的启动器按版本判断要不要更新。

## 前提

- 启动器 0.1.0 及以上；
- 要录游戏，先让游戏在启动器里跑起来；
- 录制组件（FFmpeg）第一次用的时候由启动器准备，需要能联网。
