/**
 * Flattened composer + "长按说话" (hold-to-talk) gesture.  (v0.7.0)
 *
 * 设计约束：
 *   - 绝不往 React 管理的 DOM 里插节点：提示层挂在 document.body 上，用 fixed 定位；
 *   - 只给已有元素加 data-* 标记，样式全部由注入的 <style> 覆盖；
 *   - 每个入口都 try/catch，出错只留标记不破坏界面。
 *
 * 两处长按说话：
 *   - 主输入框：替用户点语音输入插件（dsh-experimental-client-ui-voice-input）的麦克风，
 *     识别文字由它写进草稿；
 *   - 提问卡片的自由输入框：语音插件不管这里，本插件自己录音，调用同一个识别服务
 *     （remote.speech），把文字写进输入框。
 */
window.__ModuleLoader__.load({
	id: "dsh-client-ui-hold-to-talk",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

		var VERSION = "0.7.0";
		/* 0.26 秒太短，想挪光标时按得稍慢一点就会误触录音 */
		var HOLD_MS = 400;
		var MOVE_TOLERANCE = 6;
		var HINT_TEXT = "长按说话 语音输入";
		var CARD_PLACEHOLDER_SUFFIX = "（长按可语音输入）";
		var DEBUG = false;

		function styleOnce() {
			if (document.getElementById("wc-composer-style")) return null;
			var style = document.createElement("style");
			style.id = "wc-composer-style";
			style.textContent = [
				"[data-wc-root]{background:transparent!important;border:0!important;border-radius:0!important;box-shadow:none!important;padding-left:2px!important;padding-right:2px!important}",
				"[data-wc-root][data-wc-hide-ph] textarea::placeholder{color:transparent!important}",
				"[data-wc-root][data-wc-hide-ph] [class*='placeholder']{opacity:0!important}",
				"[data-wc-toolbar]{gap:20px!important}",
				"[data-wc-root] button{color:var(--dsw-alias-label-secondary,#8b8b8b)!important}",
				/* 悬停底色不能作用在 Send 上：会盖掉 Send 自己的底色。颜色全部走 DSH 主题变量，深浅主题/第三方皮肤自动跟随 */
				"[data-wc-root] button:not([data-wc-send]):hover{background:var(--dsw-alias-interactive-bg-hover,rgba(128,128,128,.12))!important}",
				/* 不可点的 Send 用主题的 dimmed 底色 */
				"[data-wc-send]{min-width:88px!important;width:auto!important;height:34px!important;padding:0 16px!important;border-radius:8px!important;background:var(--dsw-alias-button-primary-dimmed,rgba(128,128,128,.18))!important;color:var(--dsw-alias-label-primary-dimmed,rgba(128,128,128,.9))!important;transition:background .14s ease,color .14s ease}",
				"[data-wc-send] svg{display:none!important}",
				"[data-wc-send]::after{content:\"Send\";font-size:14px;letter-spacing:.02em}",
				"[data-wc-send]:not([disabled]){background:var(--dsw-alias-button-primary-fill,#303030)!important;color:var(--dsw-alias-label-primary-foreground,#fff)!important}",
				"[data-wc-send]:not([disabled]):hover{background:var(--dsw-alias-button-primary-hover,#454545)!important}",
				/* 运行中输入框为空时，这个按钮的功能是停止生成 */
				"[data-wc-send][data-wc-stop]::after{content:\"Stop\"}",
				"[data-wc-send][data-wc-stop]:not([disabled]){background:var(--dsw-alias-button-contrast-fill,#303030)!important;color:var(--dsw-alias-label-primary-foreground,#fff)!important}",
				"[data-wc-send][data-wc-stop]:not([disabled]):hover{background:var(--dsw-alias-button-contrast-fill,#454545)!important;filter:brightness(1.12)}",
				"[data-wc-root][data-wc-listening]{box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--dsw-alias-brand-primary,#35d07f) 45%,transparent)!important}",
				/* 不自绘假光标（会和输入框自带的光标叠成两个），直接用主题色渲染真光标 */
				"[data-wc-root] textarea,[data-wc-root] [contenteditable]{caret-color:var(--dsw-alias-brand-primary,#35d07f)!important}",
				/* 提示层：body 级 fixed 覆盖，不参与 React 树；左边留出光标宽度 */
				"#wc-hint{position:fixed;z-index:2147483000;display:flex;align-items:flex-start;padding-left:6px;font:15px/1.5 -apple-system,'PingFang SC',sans-serif;color:var(--dsw-alias-label-tertiary,#6e6e6e);pointer-events:none;white-space:nowrap}",
				"#wc-hint[hidden]{display:none!important}",
				/* 提问卡片录音状态条 */
				"#wc-card-tip{position:fixed;z-index:2147483100;display:flex;align-items:center;gap:6px;padding:4px 10px;border-radius:12px;background:var(--dsw-alias-tooltip-bg,rgba(0,0,0,.78));color:var(--dsw-alias-tooltip-label,#fff);font:12px/1.5 -apple-system,'PingFang SC',sans-serif;pointer-events:none;white-space:nowrap}",
				"#wc-card-tip[hidden]{display:none!important}",
				"#wc-card-tip[data-kind='recording']::before{content:'';width:7px;height:7px;border-radius:50%;background:#ff4d4f;animation:wc-pulse 1s ease-in-out infinite}",
				"@keyframes wc-pulse{0%,100%{opacity:1}50%{opacity:.35}}",
				"[data-wc-card-listening]{box-shadow:0 0 0 1px color-mix(in srgb,var(--dsw-alias-brand-primary,#35d07f) 55%,transparent)!important;border-radius:6px}",
				"#wc-hud{position:fixed;right:8px;top:8px;z-index:2147483600;margin:0;padding:6px 8px;max-width:560px;background:var(--dsw-alias-tooltip-bg,rgba(0,0,0,.82));color:var(--dsw-alias-tooltip-label,#7ef0b0);font:11px/1.45 ui-monospace,Menlo,monospace;border:1px solid var(--dsw-alias-border-l2,#2f5f47);border-radius:6px;white-space:pre-wrap;pointer-events:none}",
				"#wc-hud[hidden]{display:none!important}",
			].join("\n");
			document.head.appendChild(style);
			return style;
		}

		function rectOf(el) {
			return el ? el.getBoundingClientRect() : { width: 0, height: 0, top: 0, left: 0 };
		}

		function visible(el) {
			var r = rectOf(el);
			if (r.width <= 0 || r.height <= 0) return false;
			var s = getComputedStyle(el);
			return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.1;
		}

		function editorValue(el) {
			if (!el) return "";
			if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") return el.value || "";
			return (el.innerText || el.textContent || "").trim();
		}

		/* 提问卡片（dsh-client-ui-user-questions）的自由输入框：卡片根节点带 aria-labelledby="question-…" */
		function isCardField(el) {
			return !!(el && el.tagName === "TEXTAREA" && el.closest("[aria-labelledby^='question-']"));
		}

		function editorCandidates() {
			var nodes = [];
			Array.prototype.push.apply(nodes, document.querySelectorAll("textarea"));
			Array.prototype.push.apply(nodes, document.querySelectorAll("[contenteditable]"));
			Array.prototype.push.apply(nodes, document.querySelectorAll("[role='textbox']"));
			return nodes.filter(function (el, index) {
				if (nodes.indexOf(el) !== index) return false;
				if (el.closest("[data-wc-ignore]")) return false;
				if (isCardField(el)) return false;
				var r = rectOf(el);
				return r.width >= 120 && r.height >= 8 && visible(el);
			});
		}

		/* 语音输入插件按钮的 aria-label，中英文各一份。
		   按名字精确找，不按位置猜：猜错会点到「取消」把录音丢掉。
		   识别失败或没听到声音后，麦克风按钮会变成「重新录音」，也要认。 */
		var START_LABEL = /^(开始录音|Start recording|重新录音|Record again)$/;
		var SETUP_LABEL = /^(打开语音输入引导|Open voice input setup)$/;
		var STOP_LABEL = /^(停止并识别|Stop and transcribe)$/;

		/* 输入框主按钮的 aria-label。运行中且输入框为空时，这个按钮的功能是停止生成 */
		var SEND_LABEL = /^(发送消息|排队发送|插话发送|Send message|Queue message|Steer message)$/;
		var STOP_GEN_LABEL = /^(停止生成|Stop generating)$/;

		/* 输入框普通状态下的占位文字。计划模式、会话不可用、可插话等状态下占位文字会变，
		   那时它在提示状态，长按提示不能盖住它 */
		var DEFAULT_PLACEHOLDER = /^(发消息或创建任务|描述你想要构建的内容|Message or run a task|Describe what you want to build)/;

		function buttonByLabel(scope, re) {
			return Array.prototype.slice.call(scope.querySelectorAll("button")).find(function (b) {
				return re.test(b.getAttribute("aria-label") || "");
			}) || null;
		}

		function hasVoiceSlot(root) {
			if (root.querySelector("[data-voice-activity]")) return true;
			return !!(buttonByLabel(root, START_LABEL) || buttonByLabel(root, SETUP_LABEL));
		}

		function composers() {
			var editors = editorCandidates();
			var found = [];
			for (var i = 0; i < editors.length; i++) {
				var editor = editors[i];
				var root = editor.parentElement;
				for (var depth = 0; depth < 9 && root && root !== document.body; depth++) {
					var buttons = root.querySelectorAll("button");
					var r = rectOf(root);
					// 只认聊天输入框：语音插件的按钮（或录音中的那一行）只挂在它上面。
					// 只看"输入框 + 两个按钮"会把提问卡片里「其他」那一栏也当成输入框改掉。
					if (buttons.length >= 2 && r.height >= 50 && r.height < 560 && r.width > 280 && hasVoiceSlot(root)) {
						found.push({ editor: editor, root: root });
						break;
					}
					root = root.parentElement;
				}
			}
			// 同一 composer 的嵌套去重：保留最内层
			return found.filter(function (item, index) {
				return !found.some(function (other, j) {
					return j !== index && item.root.contains(other.root) && item.root !== other.root;
				});
			});
		}

		/** 主 composer：可见、最靠下的那个（顶部滚出视口的 hero 副本不算）。 */
		function primaryComposer(list) {
			var best = null;
			list.forEach(function (item) {
				var r = rectOf(item.root);
				if (r.height < 40) return;
				if (!best || r.top > rectOf(best.root).top) best = item;
			});
			return best;
		}

		function findSendButton(buttons) {
			function matching(re) {
				return buttons.find(function (b) { return re.test(b.getAttribute("aria-label") || ""); });
			}
			// 子任务运行时「停止」和「发送」会同时存在，优先认发送
			return matching(SEND_LABEL) || matching(STOP_GEN_LABEL) || null;
		}

		function findMicButton(buttons) {
			return buttons.find(function (b) {
				var label = b.getAttribute("aria-label") || "";
				return START_LABEL.test(label) || SETUP_LABEL.test(label);
			}) || null;
		}

		function tagToolbar(root, buttons) {
			if (!buttons.length) return;
			var common = buttons[0].parentElement;
			buttons.forEach(function (b) { while (common && !common.contains(b)) common = common.parentElement; });
			if (common && common !== root && !common.hasAttribute("data-wc-toolbar")) common.setAttribute("data-wc-toolbar", "");
		}

		/* 只改有变化的元素。不能先摘后贴：中间读样式会让浏览器按"没标记"算一次，
		   触发按钮的变色动画，运行时页面不停变化，按钮就一直闪 */
		function syncTag(attr, wanted) {
			Array.prototype.forEach.call(document.querySelectorAll("[" + attr + "]"), function (el) {
				if (wanted.indexOf(el) === -1) el.removeAttribute(attr);
			});
			wanted.forEach(function (el) {
				if (!el.hasAttribute(attr)) el.setAttribute(attr, "");
			});
		}

		function hud(text) {
			if (!DEBUG) return;
			try {
				var el = document.getElementById("wc-hud");
				if (!el) {
					el = document.createElement("pre");
					el.id = "wc-hud";
					document.body.appendChild(el);
				}
				// 内容不变就不写：写 textContent 本身会触发 MutationObserver
				if (el.textContent !== text) el.textContent = text;
			} catch (err) {}
		}

		/* ---- 提问卡片用的录音：和语音输入插件同一套做法，交给识别服务的是 16 kHz 单声道 PCM16 WAV ---- */

		function encodeWave(samples) {
			var bytes = new Uint8Array(44 + samples.length * 2);
			var view = new DataView(bytes.buffer);
			var text = function (at, value) {
				for (var i = 0; i < value.length; i++) bytes[at + i] = value.charCodeAt(i);
			};
			text(0, "RIFF");
			view.setUint32(4, bytes.length - 8, true);
			text(8, "WAVE");
			text(12, "fmt ");
			view.setUint32(16, 16, true);
			view.setUint16(20, 1, true);
			view.setUint16(22, 1, true);
			view.setUint32(24, 16000, true);
			view.setUint32(28, 32000, true);
			view.setUint16(32, 2, true);
			view.setUint16(34, 16, true);
			text(36, "data");
			view.setUint32(40, samples.length * 2, true);
			for (var i = 0; i < samples.length; i++) {
				var value = Math.max(-1, Math.min(1, samples[i]));
				view.setInt16(44 + i * 2, Math.round(value * (value < 0 ? 32768 : 32767)), true);
			}
			return bytes;
		}

		function audioBase64(bytes) {
			var text = "";
			for (var i = 0; i < bytes.length; i += 8192) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
			return btoa(text);
		}

		function failure(kind, message) {
			var err = new Error(message || kind);
			err.kind = kind;
			return err;
		}

		async function startCapture() {
			if (!navigator.mediaDevices || typeof MediaRecorder === "undefined") throw failure("unavailable");
			var stream;
			try {
				stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
			} catch (err) {
				if (err && err.name === "NotAllowedError") throw failure("permission");
				if (err && (err.name === "NotFoundError" || err.name === "OverconstrainedError")) throw failure("device");
				throw err;
			}
			var capture = { stream: stream, recorder: new MediaRecorder(stream), chunks: [] };
			capture.recorder.ondataavailable = function (event) {
				if (event.data && event.data.size > 0) capture.chunks.push(event.data);
			};
			capture.recorder.start();
			return capture;
		}

		function releaseCapture(capture) {
			if (!capture) return;
			try { if (capture.recorder.state === "recording") capture.recorder.stop(); } catch (err) {}
			capture.stream.getTracks().forEach(function (track) { track.stop(); });
		}

		async function finishCapture(capture, maxSeconds) {
			try {
				if (capture.recorder.state !== "recording") throw failure("empty");
				await new Promise(function (resolve, reject) {
					capture.recorder.onstop = function () { resolve(); };
					capture.recorder.onerror = function () { reject(failure("empty")); };
					capture.recorder.stop();
				});
			} finally {
				releaseCapture(capture);
			}
			var blob = new Blob(capture.chunks, { type: capture.recorder.mimeType });
			if (blob.size === 0) throw failure("empty");
			var context = new AudioContext();
			var decoded;
			try {
				decoded = await context.decodeAudioData(await blob.arrayBuffer());
			} finally {
				context.close().catch(function () {});
			}
			var length = Math.max(1, Math.floor(Math.min(decoded.duration, maxSeconds) * 16000));
			var offline = new OfflineAudioContext(1, length, 16000);
			var source = offline.createBufferSource();
			source.buffer = decoded;
			source.connect(offline.destination);
			source.start();
			var rendered = await offline.startRendering();
			return encodeWave(rendered.getChannelData(0));
		}

		/* 识别服务的调用结果是 { ok, value } / { ok: false, error }，兼容直接返回值的情况 */
		function unwrap(result) {
			if (result && typeof result === "object" && "ok" in result) {
				if (!result.ok) throw failure("failed", (result.error && result.error.message) || String(result.error));
				return result.value;
			}
			return result;
		}

		function failureMessage(err) {
			switch (err && err.kind) {
				case "unavailable": return "当前环境不支持录音";
				case "permission": return "麦克风权限未开启，请在系统设置里允许";
				case "device": return "没有找到麦克风";
				case "empty": return "录音太短，没有听到声音";
				case "notReady": return "语音识别还没准备好，请先在语音输入插件里完成安装";
				case "noSpeech": return "未识别到语音";
				case "tooLarge": return "录音太长，超出识别服务限制";
				default: return "语音识别失败：" + ((err && err.message) || err);
			}
		}

		function apply(ctx) {
			/* 识别服务由语音输入插件挂上去；它不在（没装或被关掉）时，卡片长按就不响应 */
			var speechScope = null;
			try {
				if (typeof ctx.inject === "function") {
					ctx.inject(["remote.speech"], function (scope) {
						speechScope = scope;
						scope.effect(function () {
							return function () { if (speechScope === scope) speechScope = null; };
						});
					});
				}
			} catch (err) {}

			try {
				ctx.effect(function () {
					var injectedStyle = styleOnce();
					var state = {
						root: null, editor: null, hint: null,
						holdTimer: 0, holding: false, mode: null, downX: 0, downY: 0,
						listening: false, savedRange: null,
						card: null,
					};

					/* 提示层挂在 body 上，绝不进入 React 管理的容器 */
					function ensureHint() {
						var hint = document.getElementById("wc-hint");
						if (hint) return hint;
						hint = document.createElement("div");
						hint.id = "wc-hint";
						hint.setAttribute("hidden", "");
						var text = document.createElement("span");
						text.textContent = HINT_TEXT;
						hint.appendChild(text);
						document.body.appendChild(hint);
						return hint;
					}

					function defaultPlaceholder() {
						var holder = state.root && state.root.querySelector("[data-placeholder]");
						if (!holder) return true;
						return DEFAULT_PLACEHOLDER.test(holder.getAttribute("data-placeholder") || "");
					}

					function placeHint() {
						var hint = state.hint;
						if (!hint || !state.editor) return;
						var empty = editorValue(state.editor).length === 0;
						var r = rectOf(state.editor);
						// 提示层挂在 body 上、层级最高，输入框被弹窗等盖住时必须藏起来，否则会浮在弹窗上。
						// 提示层自身 pointer-events:none，elementFromPoint 会穿过它，取到真正在最上层的元素。
						var top = document.elementFromPoint(r.left + Math.min(20, r.width / 2), r.top + r.height / 2);
						var covered = !top || !state.root || !state.root.contains(top);
						if (!empty || covered || r.width <= 0 || r.height <= 0 || !defaultPlaceholder()) {
							hint.setAttribute("hidden", "");
							if (state.root) state.root.removeAttribute("data-wc-hide-ph");
							return;
						}
						hint.removeAttribute("hidden");
						// 对齐到输入框第一行文字的位置（也就是真光标所在处），字号行高跟输入框一致
						var cs = getComputedStyle(state.editor);
						var padLeft = parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth) || 0;
						var padTop = parseFloat(cs.paddingTop) + parseFloat(cs.borderTopWidth) || 0;
						hint.style.fontSize = cs.fontSize;
						hint.style.lineHeight = cs.lineHeight;
						hint.style.fontFamily = cs.fontFamily;
						hint.style.left = Math.round(r.left + padLeft) + "px";
						hint.style.top = Math.round(r.top + padTop) + "px";
						if (state.root) state.root.setAttribute("data-wc-hide-ph", "");
					}

					/* 卡片输入框的占位文字后面加一句"长按可语音输入"；识别服务不在时去掉 */
					function tagCardFields() {
						var available = !!speechScope;
						Array.prototype.forEach.call(document.querySelectorAll("textarea"), function (field) {
							if (!isCardField(field)) return;
							var original = field.getAttribute("data-wc-ph-orig");
							var current = field.getAttribute("placeholder") || "";
							if (original === null) {
								if (!available) return;
								field.setAttribute("data-wc-ph-orig", current);
								field.setAttribute("placeholder", current + CARD_PLACEHOLDER_SUFFIX);
							} else if (!available) {
								field.setAttribute("placeholder", original);
								field.removeAttribute("data-wc-ph-orig");
							} else if (current.indexOf(CARD_PLACEHOLDER_SUFFIX) === -1) {
								// React 换了占位文字（比如切换语言），以新的为准
								field.setAttribute("data-wc-ph-orig", current);
								field.setAttribute("placeholder", current + CARD_PLACEHOLDER_SUFFIX);
							}
						});
					}

					var retag = function () {
						try {
							tagCardFields();
							var list = composers();
							/* 不再是输入框的元素（比如之前误认的）把标记摘掉 */
							Array.prototype.forEach.call(document.querySelectorAll("[data-wc-root]"), function (el) {
								if (list.some(function (item) { return item.root === el; })) return;
								el.removeAttribute("data-wc-root");
								el.removeAttribute("data-wc-hide-ph");
								el.removeAttribute("data-wc-listening");
								Array.prototype.forEach.call(el.querySelectorAll("[data-wc-toolbar]"), function (t) { t.removeAttribute("data-wc-toolbar"); });
							});
							if (!list.length) {
								if (state.hint) state.hint.setAttribute("hidden", "");
								state.root = null;
								state.editor = null;
								syncTag("data-wc-send", []);
								syncTag("data-wc-stop", []);
								syncTag("data-wc-mic", []);
								hud("v" + VERSION + "\ncomposers: 0\neditors: " + editorCandidates().length);
								return;
							}
							var primary = primaryComposer(list);
							if (!primary) return;

							/* 先算出该贴给谁，再只改有变化的元素（见 syncTag） */
							var wantSend = [], wantStop = [], wantMic = [];
							list.forEach(function (item) {
								if (!item.root.hasAttribute("data-wc-root")) item.root.setAttribute("data-wc-root", "");
								var buttons = Array.prototype.slice.call(item.root.querySelectorAll("button")).filter(visible);
								if (!buttons.length) return;
								var send = findSendButton(buttons);
								var mic = findMicButton(buttons);
								if (send) {
									wantSend.push(send);
									if (STOP_GEN_LABEL.test(send.getAttribute("aria-label") || "")) wantStop.push(send);
								}
								if (mic) wantMic.push(mic);
								tagToolbar(item.root, buttons);
							});
							syncTag("data-wc-send", wantSend);
							syncTag("data-wc-stop", wantStop);
							syncTag("data-wc-mic", wantMic);

							state.root = primary.root;
							state.editor = primary.editor;
							state.hint = ensureHint();
							placeHint();

							var er = rectOf(primary.editor);
							hud("v" + VERSION + "\ncomposers: " + list.length
								+ "\nprimary editor: " + Math.round(er.width) + "x" + Math.round(er.height) + "@" + Math.round(er.left) + "," + Math.round(er.top)
								+ "\nhint: " + (state.hint.hasAttribute("hidden") ? "hidden" : "shown")
								+ "\nspeech: " + (speechScope ? "ready" : "-"));
						} catch (err) {
							hud("retag error: " + (err && err.message));
						}
					};

					/* ---------- 主输入框：替用户点语音输入插件的按钮 ---------- */

					var startListening = function () {
						if (state.listening || !state.root || !state.editor) return;
						// 按住期间选中了一段文字，说明是在选字，不录
						try { var sel = window.getSelection(); if (sel && !sel.isCollapsed) return; } catch (err) {}
						var setup = buttonByLabel(state.root, SETUP_LABEL);
						var mic = buttonByLabel(state.root, START_LABEL);
						if (!mic) {
							// 语音模型还没准备好：打开语音插件自己的安装引导，不进入录音状态
							if (setup && !setup.disabled) setup.click();
							return;
						}
						if (mic.disabled) return; // 会话锁定中，语音插件不接受录音
						state.listening = true;
						state.root.setAttribute("data-wc-listening", "");
						// 语音插件在点麦克风那一刻读取光标位置，识别文字插在那里。
						// 把光标放回按下前的位置；按下前输入框里没有光标就放到末尾。
						try {
							var range = state.savedRange;
							if (!range) {
								range = document.createRange();
								range.selectNodeContents(state.editor);
								range.collapse(false);
							}
							var current = window.getSelection();
							current.removeAllRanges();
							current.addRange(range);
						} catch (err) {}
						// 编辑器通过 selectionchange 事件同步光标，这个事件是异步的，等它同步完再点麦克风
						window.setTimeout(function () {
							if (state.listening) mic.click();
						}, 30);
					};

					/* 松手后点「停止并识别」。它要等麦克风授权、真正开始录音后才出现，所以要等一会儿；
					   但只在语音插件还处于"正在请求麦克风"时等。一旦它进入识别中或报错，或者根本没开始，
					   就不再等，否则会把用户随后手动开始的录音误停掉。 */
					var stopPoll = 0;
					function endStopPoll() {
						clearInterval(stopPoll);
						stopPoll = 0;
					}
					var stopListening = function () {
						if (!state.listening) return;
						state.listening = false;
						if (state.root) state.root.removeAttribute("data-wc-listening");
						endStopPoll();
						var tries = 0;
						var tryStop = function () {
							tries++;
							var stop = buttonByLabel(document, STOP_LABEL);
							if (stop) { stop.click(); return true; }
							var activity = document.querySelector("[data-voice-activity]");
							var phase = activity && activity.getAttribute("data-voice-activity");
							if (phase && phase !== "requesting" && phase !== "recording") return true;
							if (!activity && tries > 5) return true;
							return tries > 80;
						};
						if (tryStop()) return;
						stopPoll = window.setInterval(function () {
							if (tryStop()) endStopPoll();
						}, 100);
					};

					/* ---------- 提问卡片：自己录音、自己识别 ---------- */

					function ensureCardTip() {
						var tip = document.getElementById("wc-card-tip");
						if (tip) return tip;
						tip = document.createElement("div");
						tip.id = "wc-card-tip";
						tip.setAttribute("hidden", "");
						document.body.appendChild(tip);
						return tip;
					}

					var tipTimer = 0;
					function showCardTip(field, kind, text, autoHideMs) {
						var tip = ensureCardTip();
						clearTimeout(tipTimer);
						tip.setAttribute("data-kind", kind);
						if (tip.textContent !== text) tip.textContent = text;
						var r = rectOf(field);
						tip.style.left = Math.round(r.left) + "px";
						tip.style.top = Math.round(Math.max(4, r.top - 30)) + "px";
						tip.removeAttribute("hidden");
						if (autoHideMs) tipTimer = window.setTimeout(hideCardTip, autoHideMs);
					}

					function hideCardTip() {
						clearTimeout(tipTimer);
						var tip = document.getElementById("wc-card-tip");
						if (tip) tip.setAttribute("hidden", "");
					}

					/* React 受控的 textarea：直接赋值会被下次渲染冲掉，要走原生 setter 再派发 input 事件 */
					function insertIntoField(field, text, start, end) {
						var value = field.value;
						start = Math.min(start, value.length);
						end = Math.min(Math.max(end, start), value.length);
						var next = value.slice(0, start) + text + value.slice(end);
						var setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
						setter.call(field, next);
						field.dispatchEvent(new Event("input", { bubbles: true }));
						try {
							field.focus();
							field.setSelectionRange(start + text.length, start + text.length);
						} catch (err) {}
					}

					function cancelCard() {
						var card = state.card;
						if (!card) return;
						state.card = null;
						card.cancelled = true;
						card.abort.abort();
						clearTimeout(card.timer);
						releaseCapture(card.capture);
						if (card.field) card.field.removeAttribute("data-wc-card-listening");
						hideCardTip();
					}

					async function startCard(field, selection) {
						if (state.card || !speechScope || field.disabled) return;
						var card = { field: field, selection: selection, capture: null, released: false, cancelled: false, timer: 0, catalog: null, abort: new AbortController() };
						state.card = card;
						// 光标放回按下前的位置（按下时浏览器会把光标挪到按下处）
						try { field.setSelectionRange(selection.start, selection.end); } catch (err) {}
						field.setAttribute("data-wc-card-listening", "");
						showCardTip(field, "busy", "正在打开麦克风…");
						try {
							var catalog = unwrap(await speechScope.remote.speech.catalog());
							var provider = catalog && catalog.providers.find(function (item) { return item.id === catalog.selection.providerId; });
							var phase = provider && provider.preparation && provider.preparation.phase;
							if (phase !== "ready" && phase !== "standby" && phase !== "waking") throw failure("notReady");
							card.catalog = catalog;
							if (card.cancelled) return;
							card.capture = await startCapture();
							if (card.cancelled) { releaseCapture(card.capture); return; }
							showCardTip(field, "recording", "正在录音，松开识别");
							card.timer = window.setTimeout(function () { finishCard(card); }, catalog.maxDurationSeconds * 1000);
							if (card.released) finishCard(card); // 麦克风打开前就松手了
						} catch (err) {
							failCard(card, err);
						}
					}

					function failCard(card, err) {
						if (card.cancelled) return;
						if (state.card === card) state.card = null;
						releaseCapture(card.capture);
						card.field.removeAttribute("data-wc-card-listening");
						showCardTip(card.field, "error", failureMessage(err), 3000);
					}

					async function finishCard(card) {
						if (card.cancelled || card.finishing) return;
						card.finishing = true;
						clearTimeout(card.timer);
						card.field.removeAttribute("data-wc-card-listening");
						showCardTip(card.field, "busy", "识别中…");
						try {
							var catalog = card.catalog;
							var audio = await finishCapture(card.capture, catalog.maxDurationSeconds);
							if (card.cancelled) return;
							if (audio.byteLength > catalog.maxAudioBytes) throw failure("tooLarge");
							var result = unwrap(await speechScope.remote.speech.transcribe({
								audioBase64: audioBase64(audio),
								providerId: catalog.selection.providerId,
								language: catalog.selection.language,
							}, card.abort.signal));
							if (card.cancelled) return;
							var text = (result && result.text) || "";
							if (!text) throw failure("noSpeech");
							insertIntoField(card.field, text, card.selection.start, card.selection.end);
							if (state.card === card) state.card = null;
							hideCardTip();
						} catch (err) {
							failCard(card, err);
						}
					}

					function releaseCard() {
						var card = state.card;
						if (!card) return;
						card.released = true;
						if (card.capture) finishCard(card);
					}

					/* ---------- 手势 ---------- */

					function cancelHold() {
						state.holding = false;
						clearTimeout(state.holdTimer);
					}

					var onPointerDown = function (event) {
						if (event.pointerType === "mouse" && event.button !== 0) return;
						// Ctrl+点击在 Mac 上是右键菜单，之后收不到松手事件
						if (event.ctrlKey || event.metaKey) return;
						if (!event.target || !event.target.closest) return;
						if (state.listening || state.card) return;
						endStopPoll();

						var field = event.target.closest("textarea");
						if (isCardField(field)) {
							if (!speechScope || field.disabled) return;
							// 按下会把光标挪到按下处；先记住原来的光标。没有聚焦过就插到末尾
							var focused = document.activeElement === field;
							state.cardSelection = focused
								? { start: field.selectionStart, end: field.selectionEnd }
								: { start: field.value.length, end: field.value.length };
							state.mode = "card";
							state.cardField = field;
						} else {
							if (!state.root || !state.editor || !state.root.contains(event.target)) return;
							if (event.target.closest("button")) return;
							state.savedRange = null;
							try {
								var sel = window.getSelection();
								if (sel && sel.rangeCount && state.editor.contains(sel.anchorNode)) state.savedRange = sel.getRangeAt(0).cloneRange();
							} catch (err) {}
							state.mode = "composer";
						}
						state.holding = true;
						state.downX = event.clientX;
						state.downY = event.clientY;
						clearTimeout(state.holdTimer);
						state.holdTimer = window.setTimeout(function () {
							if (!state.holding) return;
							if (state.mode === "card") {
								var f = state.cardField;
								// 按住期间选中了文字，说明是在选字
								if (f.selectionStart !== f.selectionEnd && document.activeElement === f
									&& (f.selectionStart !== state.cardSelection.start || f.selectionEnd !== state.cardSelection.end)) return;
								startCard(f, state.cardSelection);
							} else {
								startListening();
							}
						}, HOLD_MS);
					};

					var onPointerUp = function () {
						cancelHold();
						if (state.card) { releaseCard(); return; }
						if (state.listening) stopListening();
					};

					/* 按住后拖动超过 6px 是在选字，取消这次长按 */
					var onPointerMove = function (event) {
						if (!state.holding) return;
						if (Math.abs(event.clientX - state.downX) > MOVE_TOLERANCE || Math.abs(event.clientY - state.downY) > MOVE_TOLERANCE) cancelHold();
					};

					/* 弹出右键菜单或窗口失焦时，松手事件可能永远收不到：主输入框按松手处理，卡片直接取消 */
					var onInterrupt = function () {
						cancelHold();
						if (state.listening) stopListening();
						if (state.card) cancelCard();
					};

					var onKeyDown = function (event) {
						if (event.key === "Escape" && state.card) { event.preventDefault(); cancelCard(); }
					};

					var onInput = function () { placeHint(); };

					document.addEventListener("pointerdown", onPointerDown, true);
					document.addEventListener("pointermove", onPointerMove, true);
					document.addEventListener("pointerup", onPointerUp, true);
					document.addEventListener("pointercancel", onPointerUp, true);
					document.addEventListener("contextmenu", onInterrupt, true);
					document.addEventListener("keydown", onKeyDown, true);
					document.addEventListener("input", onInput, true);
					document.addEventListener("scroll", onInput, true);
					window.addEventListener("resize", onInput);
					window.addEventListener("blur", onInterrupt);
					/* 插件自己往 body 挂的节点（提示层、状态条、调试框）变化不算页面变化，否则会自己触发自己 */
					function isOwnNode(node) {
						var el = node && (node.nodeType === 1 ? node : node.parentElement);
						return !!(el && el.closest && el.closest("#wc-hud,#wc-hint,#wc-card-tip"));
					}
					var frame = 0;
					var scheduleRetag = function (records) {
						if (records && records.every(function (r) { return isOwnNode(r.target); })) return;
						if (frame) return;
						frame = window.requestAnimationFrame(function () {
							frame = 0;
							retag();
						});
					};
					var observer = new MutationObserver(scheduleRetag);
					observer.observe(document.documentElement, { childList: true, subtree: true });
					var interval = window.setInterval(retag, 1000);
					retag();

					window.__wc = { version: VERSION, state: state, speech: function () { return !!speechScope; }, reload: function () { location.reload(); } };

					return function () {
						cancelHold();
						cancelCard();
						endStopPoll();
						clearInterval(interval);
						if (frame) window.cancelAnimationFrame(frame);
						observer.disconnect();
						document.removeEventListener("pointerdown", onPointerDown, true);
						document.removeEventListener("pointermove", onPointerMove, true);
						document.removeEventListener("pointerup", onPointerUp, true);
						document.removeEventListener("pointercancel", onPointerUp, true);
						document.removeEventListener("contextmenu", onInterrupt, true);
						document.removeEventListener("keydown", onKeyDown, true);
						document.removeEventListener("input", onInput, true);
						document.removeEventListener("scroll", onInput, true);
						window.removeEventListener("resize", onInput);
						window.removeEventListener("blur", onInterrupt);
						if (injectedStyle) injectedStyle.remove();
						["wc-hint", "wc-hud", "wc-card-tip"].forEach(function (id) {
							var el = document.getElementById(id);
							if (el) el.remove();
						});
						Array.prototype.forEach.call(document.querySelectorAll("textarea[data-wc-ph-orig]"), function (field) {
							field.setAttribute("placeholder", field.getAttribute("data-wc-ph-orig"));
							field.removeAttribute("data-wc-ph-orig");
						});
						var attrs = ["data-wc-root", "data-wc-hide-ph", "data-wc-listening", "data-wc-send", "data-wc-stop", "data-wc-mic", "data-wc-toolbar", "data-wc-stats", "data-wc-card-listening"];
						Array.prototype.forEach.call(document.querySelectorAll(attrs.map(function (a) { return "[" + a + "]"; }).join(",")), function (el) {
							attrs.forEach(function (a) { el.removeAttribute(a); });
						});
					};
				});
			} catch (err) {
				try { document.title = "WC-ERROR: " + String((err && err.message) || err).slice(0, 80); } catch (e) {}
			}
		}

		exports.apply = apply;
		/* 插件框架（cordis）要求先声明再访问：识别服务挂在 remote 下，不声明的话访问 scope.remote
		   会报 "cannot get property remote without inject"。语音输入插件也这样声明。 */
		exports.inject = ["remote"];
		return module.exports;
	},
});
