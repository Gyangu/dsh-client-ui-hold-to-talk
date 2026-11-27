# dsh-client-ui-wechat-composer

WeChat-style composer for the DeepSeek Harness Web GUI: a flat input row with a
green **Send** pill, gray toolbar icons, and **press-and-hold trackpad voice
input** — hold for 0.4 s, release, and the recognized text is inserted at the
caret.

微信风格输入区：扁平输入框、绿色 **Send** 胶囊、灰色工具条图标，以及**长按触控板语音输入**
（按住 0.4 秒开始录音，松开后识别文字插入光标处）。

## What it does

- Flattens the composer: no border, no radius, transparent background.
- Native placeholder yields to a self-drawn hint `长按触控板 语音输入`; the hint
  hides while plan mode, an unavailable session, or a popup covers the editor.
- WeChat-green caret; roomier toolbar; gray icons.
- The send button becomes a `Send` pill: translucent gray when there is nothing
  to send, WeChat green when it can send, dark gray `Stop` while a run is empty.
- **Hold-to-talk in the main composer**: press for ≥ 0.4 s → the voice input
  plugin's microphone starts; release → “stop and recognize”. Text lands at the
  caret, and it works with text already in the draft. Dragging after the press
  (text selection) and Ctrl+click do not trigger it.
- **Hold-to-talk in question cards**: those inputs are not covered by the voice
  input plugin, so this plugin records by itself through the same recognition
  service (`remote.speech`). Esc cancels while recording.

Debug hook: `window.__wc = { version, state, speech(), reload() }`.

## Requirements

- DeepSeek Harness Web GUI (the plugin is a browser bundle plus a no-op Host half).
- The voice input bundle `@deepseek-ai/dsh-experimental-voice-input-bundle`. The
  main-composer gesture is identified by that plugin's microphone button; card
  recording calls the recognition service it mounts. With the bundle off, the
  WeChat skin and both hold-to-talk gestures are unavailable.

## Install

Either let Plugin Manager install the package, or drop a local copy in:

```sh
# from npm
dsh profile add dsh-client-ui-wechat-composer   # or: Plugins → Add plugin → package name
```

For a local checkout, point **Plugins → Add plugin** at this directory. Then
restart DeepSeek Harness (profile composition happens at startup; the browser
bundle needs a page reload).

## Known limitations

- Relies on the voice input plugin's button `aria-label`s (`开始录音`,
  `停止并识别`, `发送消息`, …). Official label changes break the gesture.
- Card recording uses the system default microphone, not the microphone chosen
  in the voice input settings.
- Model selector, `+` and workspace controls keep their real position; only
  their visuals are overridden.

## License

MIT
