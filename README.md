# dsh-client-ui-hold-to-talk

Press-and-hold voice input for the DeepSeek Harness Web GUI: hold the composer
(or a question card's free-text input) for 0.4 s to start dictation, release,
and the recognized text is inserted at the caret. The composer is also
flattened into a borderless input row.

按住输入区 0.4 秒开始语音输入，松开后把识别文字插入光标处；主输入框和提问卡片都支持。
输入区同时做了扁平化。

## What it does

- **Hold-to-talk in the main composer**: press for ≥ 0.4 s → the voice input
  plugin's microphone starts; release → “stop and recognize”. Text lands at the
  caret, and it works with text already in the draft. Dragging after the press
  (text selection), Ctrl+click, and presses shorter than 0.4 s do not trigger it.
- **Hold-to-talk in question cards**: those inputs are not covered by the voice
  input plugin, so this plugin records by itself through the same recognition
  service (`remote.speech`). Esc cancels while recording.
- Flattened composer: no border, no radius, transparent background; the native
  placeholder yields to a self-drawn hint `长按说话 语音输入`; themed caret;
  roomier toolbar with gray icons.
- The send button becomes a `Send` pill — dimmed when there is nothing to send,
  the theme's primary color when it can send, and a contrast `Stop` while a run is
  empty.
- **All colors come from DSH theme tokens** (`--dsw-alias-*`): light, dark and
  third-party themes are followed without extra configuration.

Debug hook: `window.__wc = { version, state, speech(), reload() }`.

## How it differs from similar plugins

- **`dsh-hold-to-talk`** (npm, `wangzhanchao883`) uses the same long-press-on-the-composer
  gesture, but runs its own local ASR (SenseVoice via sherpa-onnx, about 230 MB of model
  files) and covers only the main composer. This plugin reuses the official voice input
  bundle's microphone and recognition service instead — no model download and no extra
  speech provider — also covers question-card inputs, and ships the flattened composer
  skin with the `Send`/`Stop` pill.
- **Hotkey push-to-talk plugins** (`dsh-voice-push-to-talk`, `dsh-dictation-hotkey`,
  `dsh-voice-hotkey`) trigger from a keyboard shortcut, and several of them also depend on
  the official voice input bundle. This plugin triggers from the composer itself, so it
  stays one-handed and keyboard-free.
- **Full voice-mode plugins** (for example `dsh-voice-mode`) bring their own streaming
  ASR, read-aloud and interruption handling, and reshape how the input behaves. This
  plugin only adds the hold gesture and the composer skin on top of the official bundle.

## 和同类插件的区别

- `dsh-hold-to-talk`（npm，作者 wangzhanchao883）手势几乎一样，但它自带本地识别
  （SenseVoice + sherpa-onnx，要下载约 230MB 模型），而且只覆盖主输入框。本插件复用官方
  语音输入插件的麦克风和识别服务——不下载模型、不引入第二个识别服务——提问卡片输入框也能
  长按说话，并且附带扁平化输入区和 `Send`/`Stop` 胶囊。
- 快捷键版 push-to-talk 插件（`dsh-voice-push-to-talk`、`dsh-dictation-hotkey`、
  `dsh-voice-hotkey`）靠键盘快捷键触发，其中几个同样依赖官方语音插件。本插件直接在输入区
  按住触发，单手、免键盘。
- 完整语音模式类插件（如 `dsh-voice-mode`）自带流式识别、朗读和打断，会改变输入区的整体
  行为；本插件只在官方语音插件之上加一个长按手势和外观。

## Requirements

- DeepSeek Harness Web GUI (the plugin is a browser bundle plus a no-op Host half).
- The voice input bundle `@deepseek-ai/dsh-experimental-voice-input-bundle`. The
  main-composer gesture is identified by that plugin's microphone button; card
  recording calls the recognition service it mounts. With the bundle off, both
  hold-to-talk gestures and the skin are unavailable.

## Install

Either let Plugin Manager install the package, or add a local copy:

```sh
# from npm
dsh profile add dsh-client-ui-hold-to-talk    # or: Plugins → Add plugin → package name
```

For a local checkout, point **Plugins → Add plugin** at this directory. Then
restart DeepSeek Harness (profile composition happens at startup).

## Known limitations

- Relies on the voice input plugin's button `aria-label`s (`开始录音`,
  `停止并识别`, `发送消息`, …). Official label changes break the gesture.
- Card recording uses the system default microphone, not the microphone chosen
  in the voice input settings.
- Model selector, `+` and workspace controls keep their real position; only
  their visuals are overridden.

## License

MIT
