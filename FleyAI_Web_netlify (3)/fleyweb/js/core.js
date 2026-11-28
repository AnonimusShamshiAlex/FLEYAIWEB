/* FLEY AI Web — ядро: провайдеры, настройки, запросы к ИИ (стриминг), Markdown, голос (STT/TTS) */
(function () {
  'use strict';
  const F = (window.F = {});
  F.$ = (s, r = document) => r.querySelector(s);
  F.$$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  F.esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  F.sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ---------- хранилище (может быть недоступно: приватный режим) ---------- */
  const mem = {};
  F.store = {
    get(k, d) { try { const v = localStorage.getItem('fley.' + k); return v == null ? d : JSON.parse(v); } catch { return k in mem ? mem[k] : d; } },
    set(k, v) { try { localStorage.setItem('fley.' + k, JSON.stringify(v)); } catch { mem[k] = v; } },
    del(k) { try { localStorage.removeItem('fley.' + k); } catch { delete mem[k]; } },
  };

  /* ---------- провайдеры (те же, что в Windows-версии) ---------- */
  // [id, название, base, модель, модель зрения, модель распознавания речи]
  const T = [
    ['openai', 'OpenAI', 'https://api.openai.com/v1', 'gpt-4o-mini', 'gpt-4o-mini', 'gpt-4o-mini-transcribe'],
    ['groq', 'Groq', 'https://api.groq.com/openai/v1', 'openai/gpt-oss-120b', 'meta-llama/llama-4-scout-17b-16e-instruct', 'whisper-large-v3-turbo'],
    ['openrouter', 'OpenRouter', 'https://openrouter.ai/api/v1', 'openai/gpt-4o-mini', 'openai/gpt-4o-mini', ''],
    ['anthropic', 'Anthropic (Claude)', 'https://api.anthropic.com/v1', 'claude-haiku-5-5', 'claude-haiku-5-5', ''],
    ['gemini', 'Google Gemini', 'https://generativelanguage.googleapis.com/v1beta/openai', 'gemini-2.5-flash', 'gemini-2.5-flash', ''],
    ['xai', 'xAI (Grok)', 'https://api.x.ai/v1', 'grok-3-mini', 'grok-2-vision-1212', ''],
    ['deepseek', 'DeepSeek', 'https://api.deepseek.com/v1', 'deepseek-chat', '', ''],
    ['mistral', 'Mistral', 'https://api.mistral.ai/v1', 'mistral-small-latest', 'mistral-small-latest', 'voxtral-mini-latest'],
    ['together', 'Together AI', 'https://api.together.xyz/v1', 'meta-llama/Llama-3.3-70B-Instruct-Turbo', 'meta-llama/Llama-3.2-11B-Vision-Instruct-Turbo', 'openai/whisper-large-v3'],
    ['cerebras', 'Cerebras', 'https://api.cerebras.ai/v1', 'llama-3.3-70b', '', ''],
    ['perplexity', 'Perplexity', 'https://api.perplexity.ai', 'sonar', '', ''],
    ['nvidia', 'NVIDIA NIM', 'https://integrate.api.nvidia.com/v1', 'meta/llama-3.1-70b-instruct', '', ''],
    ['fireworks', 'Fireworks', 'https://api.fireworks.ai/inference/v1', 'accounts/fireworks/models/llama-v3p3-70b-instruct', '', ''],
    ['huggingface', 'Hugging Face', 'https://router.huggingface.co/v1', 'meta-llama/Llama-3.3-70B-Instruct', '', ''],
    ['sambanova', 'SambaNova', 'https://api.sambanova.ai/v1', 'Meta-Llama-3.3-70B-Instruct', '', ''],
    ['deepinfra', 'DeepInfra', 'https://api.deepinfra.com/v1/openai', 'meta-llama/Llama-3.3-70B-Instruct', 'meta-llama/Llama-3.2-11B-Vision-Instruct', 'openai/whisper-large-v3-turbo'],
    ['siliconflow', 'SiliconFlow', 'https://api.siliconflow.com/v1', 'Qwen/Qwen2.5-72B-Instruct', 'Qwen/Qwen2.5-VL-72B-Instruct', 'FunAudioLLM/SenseVoiceSmall'],
    ['moonshot', 'Moonshot (Kimi)', 'https://api.moonshot.ai/v1', 'kimi-latest', 'kimi-latest', ''],
    ['qwen', 'Alibaba Qwen (DashScope)', 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1', 'qwen-plus', 'qwen-vl-max', ''],
    ['zhipu', 'Zhipu GLM', 'https://open.bigmodel.cn/api/paas/v4', 'glm-4-flash', 'glm-4v-flash', ''],
    ['cohere', 'Cohere', 'https://api.cohere.ai/compatibility/v1', 'command-a-03-2025', '', ''],
    ['hyperbolic', 'Hyperbolic', 'https://api.hyperbolic.xyz/v1', 'meta-llama/Llama-3.3-70B-Instruct', 'Qwen/Qwen2.5-VL-7B-Instruct', ''],
    ['novita', 'Novita AI', 'https://api.novita.ai/v3/openai', 'meta-llama/llama-3.3-70b-instruct', '', ''],
    ['nebius', 'Nebius AI Studio', 'https://api.studio.nebius.com/v1', 'meta-llama/Llama-3.3-70B-Instruct', 'Qwen/Qwen2-VL-72B-Instruct', ''],
    ['scaleway', 'Scaleway', 'https://api.scaleway.ai/v1', 'llama-3.3-70b-instruct', '', ''],
    ['github', 'GitHub Models', 'https://models.github.ai/inference', 'openai/gpt-4o-mini', 'openai/gpt-4o-mini', ''],
    ['vercel', 'Vercel AI Gateway', 'https://ai-gateway.vercel.sh/v1', 'openai/gpt-4o-mini', 'openai/gpt-4o-mini', ''],
    ['ollama', 'Ollama (локально)', 'http://localhost:11434/v1', 'llama3.1', '', ''],
    ['lmstudio', 'LM Studio (локально)', 'http://localhost:1234/v1', 'local-model', '', ''],
    ['llamacpp', 'llama.cpp server (локально)', 'http://localhost:8080/v1', 'local-model', '', ''],
    ['vllm', 'vLLM (локально)', 'http://localhost:8000/v1', 'local-model', '', ''],
    ['jan', 'Jan (локально)', 'http://localhost:1337/v1', 'local-model', '', ''],
    ['textgen', 'text-generation-webui (локально)', 'http://localhost:5000/v1', 'local-model', '', ''],
    ['koboldcpp', 'KoboldCpp (локально)', 'http://localhost:5001/v1', 'local-model', '', ''],
    ['custom', 'Свой OpenAI-совместимый адрес', '', '', '', ''],
  ];
  F.PROVIDERS = T.map(([id, label, base, model, vision, stt]) => ({ id, label, base, model, vision, stt, local: base.startsWith('http://localhost') }));
  F.prov = (id) => F.PROVIDERS.find((p) => p.id === id);
  const PRE = [['gsk_', 'groq'], ['sk-or-', 'openrouter'], ['sk-ant-', 'anthropic'], ['AIza', 'gemini'], ['xai-', 'xai'], ['csk-', 'cerebras'], ['pplx-', 'perplexity'],
    ['nvapi-', 'nvidia'], ['fw_', 'fireworks'], ['hf_', 'huggingface'], ['github_pat_', 'github'], ['ghp_', 'github'], ['vck_', 'vercel'], ['sk-', 'openai']];
  F.detect = (k) => { k = (k || '').trim(); for (const [p, id] of PRE) if (k.startsWith(p)) return id; return ''; };

  /* ---------- настройки ---------- */
  const DEFAULT_KEY = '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'; // ключ по умолчанию (Groq)
  const DEF = { key: DEFAULT_KEY, key2: '', prov: '', base: '', model: '', vmodel: '', route: 'direct', code: '', stt: 'browser', lang: 'ru-RU', voice: '', rate: 1, pitch: 0.92, silence: 1.2, wake: '', name: 'Сэр', speak: false, rain: true, tools: true };
  F.cfg = Object.assign({}, DEF, F.store.get('cfg', {}));
  if (!F.cfg.key) F.cfg.key = DEFAULT_KEY; // если в сохранённых настройках ключ пуст — подставляем ключ по умолчанию
  F.DEFAULT_KEY = DEFAULT_KEY;
  F.saveCfg = () => F.store.set('cfg', F.cfg);
  F.cur = () => {
    const c = F.cfg;
    const id = c.prov || F.detect(c.key) || (c.base ? 'custom' : 'groq');
    const p = F.prov(id) || F.prov('custom');
    return { p, base: (c.base || p.base).replace(/\/+$/, ''), model: c.model || p.model || 'gpt-4o-mini', vmodel: c.vmodel || p.vision || c.model || p.model };
  };
  F.ready = () => { const c = F.cfg, k = F.cur(); return !!(c.key || c.route === 'proxy' || k.p.local); };

  /* ---------- запросы ---------- */
  F.explainError = (status, body) => {
    let msg = '';
    try { const j = JSON.parse(body); msg = (j.error && (j.error.message || j.error)) || j.message || ''; } catch { msg = String(body || '').slice(0, 300); }
    if (typeof msg !== 'string') msg = JSON.stringify(msg);
    if (status === 401 || status === 403) return 'Ключ не подходит или нет доступа (' + status + '). Проверьте ключ и провайдера в «Настройках». ' + msg.slice(0, 200);
    if (status === 404) return 'Модель или адрес не найдены (404). Впишите рабочую модель в «Настройках». ' + msg.slice(0, 200);
    if (status === 413 || /request too large|reduce your message/i.test(msg)) return 'Запрос больше лимита провайдера (' + status + '). Очистите чат или сократите вложение. ' + msg.slice(0, 160);
    if (status === 429) return 'Лимит запросов провайдера (429). Подождите минуту или смените модель/ключ. ' + msg.slice(0, 160);
    if (status === 0) return 'Нет связи с провайдером. Возможные причины: нет интернета, провайдер запрещает запросы из браузера (CORS) — включите «Через прокси Netlify» в настройках. ' + msg;
    return 'Ошибка ' + status + ': ' + msg.slice(0, 300);
  };
  // kind: 'main' | 'aux' (отдельный ключ зрения/голоса)
  F.target = (path, kind = 'main') => {
    const c = F.cfg, headers = {};
    let base, key;
    if (kind === 'aux' && c.key2) {
      const p = F.prov(F.detect(c.key2)) || F.prov('gemini');
      base = p.base; key = c.key2;
      headers.Authorization = 'Bearer ' + key;
      return { url: base + path, headers, aux: p };
    }
    const k = F.cur();
    key = c.key || (k.p.local ? 'local' : '');
    if (c.route === 'proxy') {
      if (c.code) headers['x-fley-code'] = c.code;
      if (key) headers.Authorization = 'Bearer ' + key;
      return { url: '/api/p' + path, headers };
    }
    if (key) headers.Authorization = 'Bearer ' + key;
    if (k.p.id === 'openrouter') { headers['X-Title'] = 'FLEY AI'; }
    return { url: k.base + path, headers };
  };
  F.post = async (path, body, { kind = 'main', signal, raw } = {}) => {
    const t = F.target(path, kind);
    const h = Object.assign({}, t.headers);
    let payload = body;
    if (!(body instanceof FormData)) { h['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    let r;
    try { r = await fetch(t.url, { method: 'POST', headers: h, body: payload, signal }); }
    catch (e) { if (e.name === 'AbortError') throw e; const err = new Error(F.explainError(0, e.message)); err.status = 0; throw err; }
    if (!r.ok) { const txt = await r.text(); const err = new Error(F.explainError(r.status, txt)); err.status = r.status; throw err; }
    return raw ? r : r.json();
  };
  const maxField = (aux) => { const id = aux ? 'aux' : F.cur().p.id; return id === 'openai' || id === 'groq' ? 'max_completion_tokens' : 'max_tokens'; };
  F.chatBody = (messages, { model, stream = true, maxTok = 2200, temperature = 0.4, aux = false } = {}) => {
    const k = F.cur(), m = model || k.model;
    const b = { model: m, messages, stream };
    b[maxField(aux)] = maxTok;
    if (temperature != null && !/gpt-5|o\d|gpt-oss/.test(m)) b.temperature = temperature;
    if (!aux && k.p.id === 'groq' && /gpt-oss/.test(m)) b.reasoning_effort = 'low';
    return b;
  };
  async function* sse(resp) {
    const rd = resp.body.getReader(), dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue;
        const d = line.slice(5).trim();
        if (d === '[DONE]') return;
        try { yield JSON.parse(d); } catch { /* неполный кусок */ }
      }
    }
  }
  // Стриминг ответа; onDelta(текст_целиком). При 413/слишком большом запросе один раз повторяет с укороченной историей.
  F.chat = async (messages, { onDelta, signal, model, maxTok, kind = 'main' } = {}) => {
    let msgs = messages, tries = 0;
    for (;;) {
      try {
        const r = await F.post('/chat/completions', F.chatBody(msgs, { model, maxTok, aux: kind === 'aux' }), { signal, raw: true, kind });
        const ct = r.headers.get('content-type') || '';
        let full = '';
        if (ct.includes('text/event-stream') && r.body) {
          for await (const j of sse(r)) {
            const d = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content;
            if (d) { full += d; onDelta && onDelta(full); }
          }
        } else {
          const j = await r.json();
          full = (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
          onDelta && onDelta(full);
        }
        return full;
      } catch (e) {
        if (e.status === 413 && tries++ < 2 && msgs.length > 2) { msgs = [msgs[0]].concat(msgs.slice(-Math.max(1, Math.floor((msgs.length - 1) / 3)))); continue; }
        throw e;
      }
    }
  };
  F.chatOnce = async (messages, o = {}) => {
    const j = await F.post('/chat/completions', F.chatBody(messages, Object.assign({ stream: false, aux: o.kind === 'aux' }, o)), { signal: o.signal, kind: o.kind || 'main' });
    return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '';
  };

  /* ---------- безопасный мини-Markdown ---------- */
  F.md = (src) => {
    const blocks = [];
    let s = String(src).replace(/```([\w+#.-]*)\n?([\s\S]*?)(```|$)/g, (_, lang, code) => {
      blocks.push({ lang: lang || '', code: code.replace(/\n$/, '') });
      return '\u0000B' + (blocks.length - 1) + '\u0000';
    });
    s = F.esc(s);
    const inline = (t) => t
      .replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
      .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, '$1<i>$2</i>')
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
    const out = [];
    let list = null;
    const flush = () => { if (list) { out.push('</' + list + '>'); list = null; } };
    for (const line of s.split('\n')) {
      let m;
      if ((m = line.match(/^\s*[-*•]\s+(.*)/))) { if (list !== 'ul') { flush(); out.push('<ul>'); list = 'ul'; } out.push('<li>' + inline(m[1]) + '</li>'); }
      else if ((m = line.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { flush(); out.push('<ol>'); list = 'ol'; } out.push('<li>' + inline(m[1]) + '</li>'); }
      else if ((m = line.match(/^#{1,4}\s+(.*)/))) { flush(); out.push('<h3>' + inline(m[1]) + '</h3>'); }
      else if (/^\u0000B\d+\u0000$/.test(line.trim())) { flush(); out.push(line.trim()); }
      else if (line.trim() === '') { flush(); }
      else { flush(); out.push('<p>' + inline(line) + '</p>'); }
    }
    flush();
    return out.join('').replace(/\u0000B(\d+)\u0000/g, (_, i) => {
      const b = blocks[+i], l = (b.lang || 'код').toLowerCase();
      const run = /^(py|python|js|javascript)$/.test(l) ? '<button data-a="run">▶ запуск</button>' : /^(sh|bash|shell|powershell|ps1|cmd|bat)$/.test(l) ? '<button data-a="term">→ в терминал</button>' : '';
      return '<div class="code" data-lang="' + F.esc(l) + '"><div class="bar"><span>' + F.esc(l) + '</span>' + run + '<button data-a="copy">копировать</button></div><pre>' + F.esc(b.code) + '</pre></div>';
    });
  };

  /* ---------- речь ---------- */
  F.stripForSpeech = (t) => String(t).replace(/```[\s\S]*?```/g, ' Код показан на экране. ').replace(/`([^`]*)`/g, '$1').replace(/[*#_>]/g, '').replace(/https?:\/\/\S+/g, 'ссылка').replace(/\s+/g, ' ').trim();
  F.voices = () => (window.speechSynthesis ? speechSynthesis.getVoices() : []);
  F._tok = 0; F._end = null;
  // мужской голос по умолчанию (как в настольной версии): Pavel / Dmitry / Yuri / Maxim и т.п.
  const MALE = /pavel|dmitry|dmitri|yuri|maxim|male|павел|дмитр|юри|максим/i;
  F.pickVoice = () => {
    const vs = F.voices(), want = F.cfg.voice, l2 = (F.cfg.lang || 'ru').slice(0, 2).toLowerCase();
    const byLang = vs.filter((x) => x.lang && x.lang.toLowerCase().startsWith(l2));
    return vs.find((x) => x.name === want) || byLang.find((x) => MALE.test(x.name)) || byLang[0] || null;
  };
  F.speak = (text, { onEnd } = {}) => {
    if (!window.speechSynthesis) { onEnd && onEnd(); return; }
    speechSynthesis.cancel();
    const tok = ++F._tok; F._end = null;
    const t = F.stripForSpeech(text).slice(0, 1500);
    if (!t) { onEnd && onEnd(); return; }
    F._end = onEnd || null;
    // длинный текст режем по предложениям: у Chrome есть баг с обрывом длинных реплик
    const parts = t.match(/[^.!?]+[.!?]*\s*/g) || [t];
    let i = 0;
    const next = () => {
      if (tok !== F._tok) return;   // озвучку остановили или запустили новую
      if (i >= parts.length) { const e = F._end; F._end = null; e && e(); return; }
      const u = new SpeechSynthesisUtterance(parts[i++].trim());
      const v = F.pickVoice();
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = F.cfg.lang || 'ru-RU';
      u.rate = +F.cfg.rate || 1; u.pitch = +F.cfg.pitch || 0.92;
      u.onend = next; u.onerror = next;
      speechSynthesis.speak(u);
    };
    next();
  };
  F.stopSpeak = () => {
    const e = F._end; F._end = null; F._tok++;
    try { speechSynthesis.cancel(); } catch { /* нет синтеза */ }
    e && e();
  };

  // Запись -> WAV 16 кГц моно (понимают Whisper и Gemini)
  F.toWav = async (blob) => {
    const buf = await blob.arrayBuffer();
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC();
    const dec = await ctx.decodeAudioData(buf.slice(0));
    ctx.close && ctx.close();
    const len = Math.max(1, Math.ceil(dec.duration * 16000));
    const off = new OfflineAudioContext(1, len, 16000);
    const src = off.createBufferSource(); src.buffer = dec; src.connect(off.destination); src.start();
    const pcm = (await off.startRendering()).getChannelData(0);
    const out = new DataView(new ArrayBuffer(44 + pcm.length * 2));
    const w = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); out.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVEfmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
    out.setUint32(24, 16000, true); out.setUint32(28, 32000, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, pcm.length * 2, true);
    for (let i = 0; i < pcm.length; i++) { const x = Math.max(-1, Math.min(1, pcm[i])); out.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true); }
    return new Blob([out], { type: 'audio/wav' });
  };
  const b64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
  F.b64 = b64;
  // подсказка распознавателю и отсев шума (как в настольной версии)
  F.sttHint = () => 'FLEY. ' + (F.cfg.wake ? F.cfg.wake + '. ' : '') + (F.cfg.name || 'Сэр') + '. Команды: открой, найди, включи, покажи.';
  F.sttText = (j) => {
    const t = ((j && j.text) || '').trim();
    const sg = (j && j.segments) || [];
    if (sg.length && sg.every((x) => x.no_speech_prob > 0.6 || x.avg_logprob < -1.2)) return '';   // шум, а не речь
    return t;
  };
  F.sttGroq = async (wav) => {
    const key = (F.cfg.key && F.detect(F.cfg.key) === 'groq') ? F.cfg.key : (F.cfg.key2 && F.detect(F.cfg.key2) === 'groq' ? F.cfg.key2 : F.DEFAULT_KEY);
    const fd = new FormData(), lang2 = (F.cfg.lang || '').slice(0, 2);
    fd.append('file', wav, 'speech.wav'); fd.append('model', 'whisper-large-v3-turbo'); fd.append('temperature', '0'); fd.append('response_format', 'verbose_json'); fd.append('prompt', F.sttHint());
    if (lang2) fd.append('language', lang2);
    let r;
    try { r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { Authorization: 'Bearer ' + key }, body: fd }); }
    catch (e) { throw new Error(F.explainError(0, e.message)); }
    if (!r.ok) throw new Error(F.explainError(r.status, await r.text()));
    return F.sttText(await r.json());
  };
  // Облачное распознавание: Whisper-совместимый провайдер или Gemini (аудио в chat/completions)
  F.transcribe = async (blob) => {
    const wav = await F.toWav(blob);
    if (wav.size < 6000) return '';
    const k = F.cur(), lang2 = (F.cfg.lang || '').slice(0, 2);
    const useGeminiAux = F.cfg.key2 && (F.detect(F.cfg.key2) === 'gemini' || !F.detect(F.cfg.key2));
    if (k.p.stt && !(useGeminiAux && !k.p.stt)) {
      const fd = new FormData();
      fd.append('file', wav, 'speech.wav'); fd.append('model', k.p.stt); fd.append('temperature', '0');
      if (lang2) fd.append('language', lang2);
      fd.append('prompt', F.sttHint());
      if (k.p.id === 'groq') fd.append('response_format', 'verbose_json');
      const j = await F.post('/audio/transcriptions', fd);
      return F.sttText(j);
    }
    const aux = F.cfg.key2 && F.detect(F.cfg.key2) === 'gemini';
    if (!(aux || k.p.id === 'gemini')) return F.sttGroq(wav);   // у провайдера нет распознавания речи: речь распознаёт Groq, отвечает ваш провайдер
    const model = 'gemini-2.5-flash';
    const body = { model, temperature: 0, messages: [{ role: 'user', content: [
      { type: 'text', text: 'Дословно запиши речь из аудио на языке говорящего. Верни ТОЛЬКО сказанный текст без кавычек и пояснений. Если внятной речи нет (шум, тишина, музыка) — верни ровно: [ПУСТО]' },
      { type: 'input_audio', input_audio: { data: await b64(wav), format: 'wav' } }] }] };
    const j = await F.post('/chat/completions', body, { kind: aux ? 'aux' : 'main' });
    const t = ((j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '').trim();
    return /\[ПУСТО\]/i.test(t) ? '' : t.replace(/^["'«]+|["'»]+$/g, '');
  };
})();
