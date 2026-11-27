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
  placeholder yields to a self-drawn hint `长按触控板 语音输入`; green caret;
  roomier toolbar with gray icons.
- The send button becomes a `Send` pill — translucent gray when there is nothing
  to send, green when it can send, dark gray `Stop` while a run is empty.

Debug hook: `window.__wc = { version, state, speech(), reload() }`.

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
