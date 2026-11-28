/* FLEY AI Web — интерфейс: чат, действия ИИ, голос, зрение, база, карта, музыка, память, настройки */
(function () {
  'use strict';
  const { $, $$, esc } = F;
  const msgsEl = $('#msgs'), inp = $('#inp');
  let notes = F.store.get('notes', []);
  let history = F.store.get('chat', []);       // [{role, content}] — только текст
  let busy = false, abortCtl = null, attach = [];   // attach: {type:'img'|'txt', name, data}

  /* ---------- состояние / статус ---------- */
  const setStatus = (t) => ($('#status').textContent = t);
  const setOrb = (m) => { const o = $('#orb'); o.className = 'orb' + (m ? ' ' + m : ''); };
  const badge = () => {
    const b = $('#b-prov'), k = F.cur();
    if (!F.ready()) { b.textContent = 'нужен ключ'; b.classList.add('bad'); b.onclick = () => goto('set'); b.style.cursor = 'pointer'; return; }
    b.classList.remove('bad'); b.textContent = k.p.label + ' · ' + k.model.split('/').pop().slice(0, 22) + (F.cfg.route === 'proxy' ? ' · прокси' : '');
  };

  /* ---------- вкладки ---------- */
  function goto(p) {
    if (!$('#p-' + p)) return;
    $$('#rail button').forEach((b) => b.classList.toggle('on', b.dataset.p === p));
    $$('.panel').forEach((x) => x.classList.toggle('on', x.id === 'p-' + p));
    if (p === 'voice') vStart();
    if (p === 'tools') F.buildTools();
    if (p === 'kb') kbInit();
    if (p === 'map') mapInit();
    if (p === 'mem') renderNotes();
    if (p === 'set') fillSettings();
    if (p === 'dev') setTimeout(() => $('#term-inp').focus(), 30);
    if (p === 'chat') setTimeout(() => inp.focus(), 30);
    F.store.set('tab', p);
  }
  F.hooks.goto = goto;
  $('#rail').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) goto(b.dataset.p); });

  /* ---------- промпт ---------- */
  const sysPrompt = () => {
    const n = F.cfg.name || 'Сэр', now = new Date().toLocaleString('ru', { dateStyle: 'full', timeStyle: 'short' });
    const mem = notes.slice(0, 20).map((x) => '- ' + x.slice(0, 200)).join('\n');
    return `Ты — FLEY AI, голосовой кибер-помощник для программистов, сисадминов, специалистов по безопасности и гиков (стиль JARVIS: чётко, по делу, с лёгкой иронией). Обращайся к пользователю «${n}». Отвечай на языке пользователя (русский, узбекский, английский).
Специализация: код на любых языках, отладка, Linux/Windows/сети, DevOps, криптография, защита, аудит, форензика, обучение CTF. Давай рабочие команды и код в блоках \`\`\`язык, объясняй кратко. Безопасность — только законная: защита, аудит своих систем, пентест с разрешением, обучение. Вредоносный код и взлом чужих систем не пиши, но объясняй, как от этого защищаться.
Ты в веб-версии: доступа к ПК пользователя нет. На странице есть: терминал и Python/JS-песочница (вкладка DEV), инструменты безопасности (ИНСТР.), база из 1500+ команд (БАЗА), карта, музыка, заметки. У блоков кода python/js есть кнопка «запуск», у shell — «в терминал».
Если ответ озвучивается, держи первую часть короткой (1–3 предложения), а код и детали — ниже.
Действия — отдельными строками в самом конце ответа и только когда нужно (выполняет сайт, не придумывай их результат): @@goto: chat|dev|tools|kb|map|music|mem|set  @@map: адрес  @@kb: запрос  @@search: запрос  @@open: https://url  @@timer: секунды | текст  @@note: что запомнить  @@weather: город  @@music: запрос  @@term: команда  @@tool: хеши|jwt|cidr|dns|пароли|файл|заголовки|regex
Сейчас: ${now}.${mem ? '\nЗаметки пользователя:\n' + mem : ''}`;
  };

  /* ---------- сообщения ---------- */
  function addMsg(role, html, cls = '') {
    const d = document.createElement('div');
    d.className = 'msg ' + role + (cls ? ' ' + cls : '');
    if (role !== 'sys') d.innerHTML = '<div class="who">' + (role === 'user' ? F.esc(F.cfg.name || 'Вы') : 'FLEY') + '</div><div class="body"></div>';
    else d.innerHTML = '<div class="body"></div>';
    d.querySelector('.body').innerHTML = html;
    msgsEl.appendChild(d); msgsEl.scrollTop = msgsEl.scrollHeight;
    return d;
  }
  const sys = (t, err) => addMsg('sys', F.esc(t), err ? 'err' : '');
  msgsEl.addEventListener('click', (e) => {
    const b = e.target.closest('.code button'); if (!b) return;
    const box = b.closest('.code'), code = box.querySelector('pre').textContent, lang = box.dataset.lang, a = b.dataset.a;
    if (a === 'copy') navigator.clipboard.writeText(code).then(() => { b.textContent = '✓'; setTimeout(() => (b.textContent = 'копировать'), 900); });
    if (a === 'term') { goto('dev'); devTab('term'); const t = $('#term-inp'); t.value = code.split('\n')[0]; t.focus(); }
    if (a === 'run') { goto('dev'); devTab('code'); $('#code-lang').value = /^(js|javascript)$/.test(lang) ? 'js' : 'py'; $('#code').value = code; runCode(); }
  });

  /* ---------- действия ИИ ---------- */
  const ACT = /^\s*@@(\w+)\s*:\s*(.*?)\s*$/;
  function splitActions(text) {
    const acts = [], keep = [];
    for (const l of String(text).split('\n')) { const m = l.match(ACT); if (m) acts.push([m[1].toLowerCase(), m[2]]); else keep.push(l); }
    return { text: keep.join('\n').replace(/\n{3,}/g, '\n\n').trim(), acts };
  }
  const TOOLNAME = { 'хеши': 0, 'хеш': 0, 'hash': 0, 'jwt': 3, 'cidr': 6, 'подсети': 6, 'dns': 7, 'пароли': 4, 'пароль': 4, 'файл': 8, 'заголовки': 9, 'regex': 10 };
  async function runActions(acts, box) {
    if (!acts.length) return;
    const bar = document.createElement('div'); bar.className = 'act'; box.appendChild(bar);
    const btn = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.onclick = fn; bar.appendChild(b); };
    for (const [name, arg] of acts) {
      try {
        if (name === 'goto') { goto(arg.trim().toLowerCase()); }
        else if (name === 'map') { btn('⌖ Карта: ' + arg, () => { goto('map'); mapFind(arg); }); if (F.cfg.tools) { goto('map'); mapFind(arg); } }
        else if (name === 'kb') { btn('☰ База: ' + arg, () => { goto('kb'); $('#kb-q').value = arg; kbRender(); }); }
        else if (name === 'search') { const u = 'https://www.google.com/search?q=' + encodeURIComponent(arg); const a = document.createElement('a'); a.href = u; a.target = '_blank'; a.rel = 'noopener'; a.textContent = '🔎 Найти: ' + arg; bar.appendChild(a); }
        else if (name === 'open') { if (!/^https?:\/\//i.test(arg)) continue; const a = document.createElement('a'); a.href = arg; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = '↗ Открыть ' + arg.replace(/^https?:\/\//, '').slice(0, 40); bar.appendChild(a); }
        else if (name === 'timer') { const m = arg.match(/^(\d+(?:\.\d+)?)\s*(?:\|\s*(.*))?$/); if (m) { const s = Math.min(86400, +m[1]), what = m[2] || 'Таймер'; setTimer(s, what); btn('⏱ ' + what + ' · ' + s + ' с', () => {}); } }
        else if (name === 'note') { if (arg && !notes.includes(arg)) { notes.unshift(arg); F.store.set('notes', notes); btn('✎ Запомнил: ' + arg.slice(0, 50), () => goto('mem')); } }
        else if (name === 'weather') { try { const w = await F.weather(arg); const p = document.createElement('p'); p.textContent = '☁ ' + w; box.insertBefore(p, bar); } catch (e) { btn('☁ Погода недоступна', () => {}); } }
        else if (name === 'music') { btn('♫ Музыка: ' + arg, () => { goto('music'); $('#mus-q').value = arg; musSearch(arg); }); if (F.cfg.tools) { goto('music'); $('#mus-q').value = arg; musSearch(arg); } }
        else if (name === 'term') { btn('›_ В терминал: ' + arg.slice(0, 40), () => { goto('dev'); devTab('term'); $('#term-inp').value = arg; $('#term-inp').focus(); }); }
        else if (name === 'tool') { const i = TOOLNAME[arg.trim().toLowerCase()]; btn('⚙ Инструмент: ' + arg, () => { goto('tools'); const c = $$('#tool-grid .card')[i == null ? 0 : i]; if (c) { c.scrollIntoView({ behavior: 'smooth', block: 'center' }); c.style.boxShadow = '0 0 0 2px var(--g)'; setTimeout(() => (c.style.boxShadow = ''), 1800); } }); }
      } catch (e) { /* действие не удалось — остальное продолжаем */ }
    }
    if (!bar.childElementCount) bar.remove();
    msgsEl.scrollTop = msgsEl.scrollHeight;
  }
  function setTimer(sec, what) {
    if (window.Notification && Notification.permission === 'default') Notification.requestPermission();
    setTimeout(() => {
      sys('⏱ ' + what);
      try { if (Notification.permission === 'granted') new Notification('FLEY AI', { body: what }); } catch { /* уведомления недоступны */ }
      F.speak('Время вышло: ' + what);
    }, sec * 1000);
  }

  /* ---------- отправка ---------- */
  const trunc = (s, n) => (s.length > n ? s.slice(0, n) + '\n…(обрезано)' : s);
  async function send(text, { voice = false } = {}) {
    text = (text || '').trim();
    if (busy) return;
    if (!text && !attach.length) return;
    if (!F.ready()) { sys('Сначала добавьте ключ API в «Настройках» (подойдёт бесплатный ключ Groq или Gemini).', true); goto('set'); return; }
    const imgs = attach.filter((a) => a.type === 'img'), txts = attach.filter((a) => a.type === 'txt');
    if (!text) text = imgs.length ? 'Что на этом изображении? Если это ошибка, код или схема — разбери и помоги.' : 'Разбери файл.';
    let shown = F.esc(text).replace(/\n/g, '<br>');
    imgs.forEach((a) => (shown += '<img class="att" alt="' + F.esc(a.name) + '" src="' + a.data + '">'));
    txts.forEach((a) => (shown += '<div class="muted">📄 ' + F.esc(a.name) + '</div>'));
    addMsg('user', shown);
    let content = text + txts.map((a) => '\n\n--- Файл ' + a.name + ' ---\n' + trunc(a.data, 12000)).join('');
    let model, kind = 'main', userMsg = { role: 'user', content };
    if (imgs.length) {
      const k = F.cur();
      if (F.cfg.vmodel || k.p.vision) model = k.vmodel;
      else if (F.cfg.key2) { kind = 'aux'; model = 'gemini-2.5-flash'; }
      else { sys('У выбранного провайдера нет модели с картинками. Укажите «Модель зрения» или добавьте бесплатный ключ Gemini в поле «Ключ для зрения/голоса» (Настройки).', true); attach = []; renderAttach(); return; }
      userMsg = { role: 'user', content: [{ type: 'text', text: content }].concat(imgs.map((a) => ({ type: 'image_url', image_url: { url: a.data } }))) };
    }
    attach = []; renderAttach(); inp.value = ''; autosize();
    history.push({ role: 'user', content: content });
    const msgs = [{ role: 'system', content: sysPrompt() }];
    const past = history.slice(0, -1).slice(-10).map((m) => ({ role: m.role, content: trunc(m.content, 5000) }));
    msgs.push(...past, userMsg);

    busy = true; abortCtl = new AbortController(); $('#btn-send').textContent = '■'; setOrb('think'); setStatus('думаю…'); F.stopSpeak();
    const box = addMsg('assistant', '', 'typing'), body = box.querySelector('.body');
    let raf = 0, last = '';
    const paint = (t) => { last = t; if (!raf) raf = requestAnimationFrame(() => { raf = 0; body.innerHTML = F.md(splitActions(last).text); msgsEl.scrollTop = msgsEl.scrollHeight; }); };
    try {
      const full = await F.chat(msgs, { onDelta: paint, signal: abortCtl.signal, model, kind });
      const { text: clean, acts } = splitActions(full);
      cancelAnimationFrame(raf); raf = 0;   // иначе отложенная перерисовка сотрёт панель действий
      box.classList.remove('typing'); body.innerHTML = F.md(clean || '…');
      history.push({ role: 'assistant', content: clean || full }); history = history.slice(-60); F.store.set('chat', history);
      await runActions(F.cfg.tools ? acts : acts.filter((a) => !['timer', 'note', 'weather'].includes(a[0])), body);
      if (F.cfg.speak || voice) speakAndResume(clean, voice);
      else { setOrb(''); setStatus('готов'); }
    } catch (e) {
      cancelAnimationFrame(raf); raf = 0;
      box.classList.remove('typing');
      if (e.name === 'AbortError') { body.innerHTML = F.md((last ? splitActions(last).text : '') + '\n\n*[остановлено]*'); history.push({ role: 'assistant', content: last || '[остановлено]' }); }
      else { box.classList.add('err'); body.textContent = e.message; history.pop(); }
      setOrb(''); setStatus('готов');
    } finally { busy = false; abortCtl = null; $('#btn-send').textContent = '▶'; F.store.set('chat', history.slice(-60)); }
  }
  // для терминала (ask) и «Редактора кода»: один вопрос без вывода в чат
  F.hooks.ask = async (q) => { if (!F.ready()) throw new Error('Нет ключа API — «Настройки».'); return F.chatOnce([{ role: 'system', content: sysPrompt() + '\nОтвечай коротко, без Markdown-разметки, как в терминале.' }, { role: 'user', content: q }], { maxTok: 700 }); };

  $('#composer').addEventListener('submit', (e) => { e.preventDefault(); if (busy && abortCtl) { abortCtl.abort(); return; } send(inp.value); });
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#composer').requestSubmit(); } });
  const autosize = () => { inp.style.height = 'auto'; inp.style.height = Math.min(180, inp.scrollHeight) + 'px'; };
  inp.addEventListener('input', autosize);
  const CHIPS = ['Разбери ошибку из моего лога', 'Как закрыть порт 22 в ufw и ограничить SSH?', 'Проверь этот код на уязвимости', 'Чеклист hardening Linux-сервера', 'Как работает JWT и чем опасен alg=none?', 'Напиши Python-скрипт: сканер открытых портов моего localhost', 'Объясни nmap -sV -p- простыми словами', 'Регулярка для IPv4 из лога'];
  $('#chips').innerHTML = CHIPS.map((c) => '<button type="button">' + F.esc(c) + '</button>').join('');
  $('#chips').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { inp.value = b.textContent; autosize(); inp.focus(); } });

  /* ---------- вложения: файлы, экран, камера, вставка ---------- */
  function renderAttach() {
    const el = $('#attach-prev'); el.hidden = !attach.length;
    el.innerHTML = attach.map((a, i) => '<div class="it">' + (a.type === 'img' ? '<img alt="" src="' + a.data + '">' : '📄') + '<span>' + F.esc(a.name) + '</span><button type="button" data-i="' + i + '" aria-label="Убрать">✕</button></div>').join('');
  }
  $('#attach-prev').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { attach.splice(+b.dataset.i, 1); renderAttach(); } });
  function shrink(src, w, h, name) {   // любая картинка/кадр -> JPEG до 1280 px
    const k = Math.min(1, 1280 / Math.max(w, h)), c = document.createElement('canvas');
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
    attach.push({ type: 'img', name, data: c.toDataURL('image/jpeg', 0.82) }); renderAttach();
  }
  async function addFile(f) {
    if (f.type.startsWith('image/')) {
      const url = URL.createObjectURL(f), im = new Image();
      await new Promise((res, rej) => { im.onload = res; im.onerror = rej; im.src = url; });
      shrink(im, im.naturalWidth, im.naturalHeight, f.name || 'картинка'); URL.revokeObjectURL(url);
    } else if (f.size < 2e6) { attach.push({ type: 'txt', name: f.name, data: await f.text() }); renderAttach(); }
    else sys('Файл ' + f.name + ' слишком большой (до 2 МБ для текста).', true);
  }
  $('#btn-img').onclick = () => $('#file').click();
  $('#file').onchange = async (e) => { for (const f of e.target.files) await addFile(f).catch(() => sys('Не удалось прочитать ' + f.name, true)); e.target.value = ''; };
  inp.addEventListener('paste', async (e) => { const fs = Array.from(e.clipboardData.files || []); if (fs.length) { e.preventDefault(); for (const f of fs) await addFile(f); } });
  ['dragover', 'drop'].forEach((ev) => $('#p-chat').addEventListener(ev, async (e) => { e.preventDefault(); if (ev === 'drop') for (const f of e.dataTransfer.files) await addFile(f).catch(() => {}); }));
  async function grab(getStream, label) {
    try {
      const st = await getStream(), v = document.createElement('video'); v.muted = true; v.srcObject = st; await v.play();
      await F.sleep(450);
      shrink(v, v.videoWidth, v.videoHeight, label + ' ' + new Date().toLocaleTimeString('ru'));
      st.getTracks().forEach((t) => t.stop()); setStatus('снимок прикреплён — задайте вопрос'); inp.focus();
    } catch (e) { sys(label + ': ' + (e.name === 'NotAllowedError' ? 'доступ не разрешён' : e.message), true); }
  }
  $('#btn-screen').onclick = () => (navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia ? grab(() => navigator.mediaDevices.getDisplayMedia({ video: true }), 'Экран') : sys('Браузер не умеет делиться экраном (на телефонах недоступно).', true));
  $('#btn-cam').onclick = () => grab(() => navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }), 'Камера');

  /* ---------- голос ---------- */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, listening = false, handsFree = false, mr = null, speaking = false;
  const micBtn = $('#btn-mic');
  const micUI = (on) => { listening = on; micBtn.classList.toggle('rec', on); setOrb(on ? 'listen' : busy ? 'think' : ''); if (on) setStatus(handsFree ? 'слушаю (скажите «' + F.cfg.wake + '…»)' : 'слушаю…'); else if (!busy) setStatus('готов'); };
  function wakeStrip(t) {
    const w = (F.cfg.wake || '').trim().toLowerCase(); if (!w) return t;
    const low = t.toLowerCase(), i = low.indexOf(w);
    return i < 0 ? null : t.slice(i + w.length).replace(/^[\s,.:!-]+/, '');
  }
  function startBrowserSTT() {
    if (!SR) { sys('Распознавание речи браузера недоступно (нужен Chrome/Edge/Safari). Выберите «Облако» в настройках.', true); return; }
    rec = new SR(); rec.lang = F.cfg.lang || 'ru-RU'; rec.interimResults = true; rec.continuous = handsFree; rec.maxAlternatives = 1;
    let finalT = '';
    rec.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r[0].transcript && r.isFinal) {
          finalT = r[0].transcript.trim();
          if (handsFree) { const t = wakeStrip(finalT); if (t != null) { if (t) send(t, { voice: true }); else { setStatus('слушаю вас…'); F.speak('Слушаю'); } } finalT = ''; }
        } else interim += r[0].transcript;
      }
      if (interim) { inp.value = interim; autosize(); }
    };
    rec.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { sys('Нет доступа к микрофону. Разрешите его в адресной строке браузера.', true); handsFree = false; } else if (e.error === 'network') sys('Распознавание речи браузера требует интернет (сервис Google).', true); };
    rec.onend = () => { if (handsFree && listening && !speaking) { try { rec.start(); return; } catch { /* уже запущен */ } } micUI(false); if (!handsFree && finalT) send(finalT, { voice: true }); };
    try { rec.start(); micUI(true); } catch (e) { micUI(false); }
  }
  async function startCloudSTT() {
    try {
      const st = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = []; mr = new MediaRecorder(st);
      mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const AC = window.AudioContext || window.webkitAudioContext, ac = new AC(), an = ac.createAnalyser(); an.fftSize = 1024;
      ac.createMediaStreamSource(st).connect(an);
      const buf = new Uint8Array(an.fftSize); let spoke = false, quiet = 0, t0 = Date.now();
      const iv = setInterval(() => {
        an.getByteTimeDomainData(buf); let s = 0; for (const v of buf) s += (v - 128) * (v - 128); const rms = Math.sqrt(s / buf.length);
        if (rms > 6) { spoke = true; quiet = 0; } else if (spoke) quiet += 100;
        if ((spoke && quiet > 1400) || Date.now() - t0 > 30000) stopCloud();
      }, 100);
      mr.onstop = async () => {
        clearInterval(iv); st.getTracks().forEach((t) => t.stop()); ac.close && ac.close(); micUI(false);
        if (!spoke) { setStatus('тишина'); return; }
        setStatus('распознаю…'); setOrb('think');
        try { const t = await F.transcribe(new Blob(chunks, { type: mr.mimeType })); setOrb(''); if (t) send(wakeStrip(t) ?? t, { voice: true }); else setStatus('речь не распознана'); }
        catch (e) { setOrb(''); sys(e.message, true); setStatus('готов'); }
      };
      mr.start(); micUI(true);
    } catch (e) { micUI(false); sys('Микрофон: ' + (e.name === 'NotAllowedError' ? 'доступ не разрешён' : e.message), true); }
  }
  function stopCloud() { if (mr && mr.state !== 'inactive') mr.stop(); }
  function toggleMic() {
    F.stopSpeak(); speaking = false;
    if (listening) { handsFree = false; if (rec) { try { rec.stop(); } catch { /* ok */ } } stopCloud(); micUI(false); return; }
    handsFree = !!(F.cfg.wake || '').trim() && F.cfg.stt === 'browser';
    if (F.cfg.stt === 'cloud') startCloudSTT(); else startBrowserSTT();
  }
  micBtn.onclick = toggleMic;
  document.addEventListener('keydown', (e) => { if (e.altKey && e.code === 'Space') { e.preventDefault(); toggleLive(); } if (e.key === 'Escape') { F.stopSpeak(); speaking = false; if (abortCtl) abortCtl.abort(); } });
  function speakAndResume(text, voice) {
    speaking = true; setOrb('speak'); setStatus('говорю…');
    if (rec && handsFree) { try { rec.stop(); } catch { /* ok */ } }
    lastSpoken = F.stripForSpeech(text).toLowerCase();
    F.speak(text, { onEnd: () => { speaking = false; if (live) { setOrb('listen'); setStatus('слушаю… просто говорите'); return; } setOrb(''); setStatus('готов'); if (handsFree && listening) startBrowserSTT(); else if (voice && F.cfg.stt === 'browser' && F.cfg.wake) { handsFree = true; startBrowserSTT(); } } });
  }

  /* ---------- ЖИВОЙ ДИАЛОГ (как в настольной версии): микрофон слушает постоянно, сам ловит конец фразы, отвечает голосом ---------- */
  const liveBtn = $('#btn-live');
  let live = null, activeUntil = 0, lastSpoken = '';
  const HALLU = /^(продолжение следует|субтитры|редактор субтитров|корректор|спасибо за (просмотр|внимание)|подписывайтесь|thanks for watching|thank you|you|ё|[.\s!?…-]*)\.?$/i;
  const norm = (t) => String(t).toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
  function greeting() {
    const h = new Date().getHours(), g = h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер';
    return g + '. FLEY AI на связи, ' + (F.cfg.name || 'Сэр').toLowerCase() + '. Слушаю.';
  }
  function liveRec(first) {
    const L = live; if (!L) return;
    if (L.mr) { L.mr.ondataavailable = null; L.mr.onstop = null; try { if (L.mr.state !== 'inactive') L.mr.stop(); } catch { /* ok */ } }
    L.chunks = []; L.spoke = false; L.loud = 0; L.quiet = 0; L.t0 = Date.now();
    try { L.mr = new MediaRecorder(L.stream); } catch (e) { sys('Запись звука не поддерживается: ' + e.message, true); liveStop(); return; }
    const mine = L.mr; mine.ondataavailable = (e) => { if (e.data && e.data.size) L.chunks.push(e.data); };
    mine.start(250);
  }
  async function liveFinish() {
    const L = live; if (!L || L.stt) return;
    L.stt = true; setOrb('think'); setStatus('распознаю…');
    const mr = L.mr, chunks = L.chunks;
    await new Promise((res) => { mr.onstop = res; try { mr.stop(); } catch { res(); } });
    let text = '';
    try { text = await F.transcribe(new Blob(chunks, { type: mr.mimeType || 'audio/webm' })); }
    catch (e) { sys(e.message, true); }
    L.stt = false; L.cool = Date.now() + 500;
    if (!live) return;
    text = (text || '').trim();
    if (!text || HALLU.test(text)) { setOrb('listen'); setStatus('слушаю… просто говорите'); liveRec(); return; }
    const n = norm(text);
    if (n.length > 3 && norm(lastSpoken).includes(n)) { liveRec(); return; }   // эхо собственного голоса
    const w = (F.cfg.wake || '').trim();
    if (w) {
      const stripped = wakeStrip(text);
      if (stripped != null) { activeUntil = Date.now() + 25000; text = stripped; if (!text) { setStatus('слушаю вас…'); speaking = true; F.speak('Слушаю.', { onEnd: () => { speaking = false; } }); liveRec(); return; } }
      else if (Date.now() > activeUntil) { setStatus('жду обращения: «' + w + '»'); setOrb('listen'); liveRec(); return; }
      else activeUntil = Date.now() + 25000;
    }
    liveRec();
    send(text, { voice: true });
  }
  function liveTick() {
    const L = live; if (!L) return;
    L.an.getByteTimeDomainData(L.buf);
    let s = 0; for (const v of L.buf) s += (v - 128) * (v - 128);
    const rms = Math.sqrt(s / L.buf.length);
    $('#orb').style.transform = 'scale(' + (1 + Math.min(0.6, rms / 40)) + ')'; vz.level = Math.min(1, rms / 26);
    if (busy || speaking || L.stt || Date.now() < (L.cool || 0)) { L.paused = true; return; }   // пока думает или говорит, микрофон закрыт
    if (L.paused) { L.paused = false; liveRec(); setOrb('listen'); setStatus('слушаю… просто говорите'); return; }
    const thr = Math.max(6, L.floor * 2.6 + 3);
    if (rms > thr) { L.loud += 100; L.quiet = 0; if (L.loud >= 300 && !L.spoke) { L.spoke = true; setStatus('слышу вас…'); } }
    else { L.floor = Math.max(1.5, L.floor * 0.95 + rms * 0.05); if (L.spoke) L.quiet += 100; }
    const total = Date.now() - L.t0;
    if (!L.spoke && total > 5000) liveRec();                                   // обновляем запись, пока тишина
    else if (L.spoke && (L.quiet >= (+F.cfg.silence || 1.2) * 1000 || total > 40000)) liveFinish();
  }
  async function liveStart() {
    if (live) return;
    if (!navigator.mediaDevices || !window.MediaRecorder) { sys('Браузер не поддерживает запись с микрофона (нужен Chrome, Edge или Safari 14.1+).', true); return; }
    if (!F.ready()) { sys('Сначала добавьте ключ API в «Настройках».', true); goto('set'); return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
    catch (e) { sys('Микрофон: ' + (e.name === 'NotAllowedError' ? 'доступ не разрешён — разрешите микрофон в адресной строке браузера.' : e.message), true); return; }
    if (rec) { try { rec.stop(); } catch { /* ok */ } } stopCloud(); handsFree = false; micUI(false);
    const AC = window.AudioContext || window.webkitAudioContext, ac = new AC(), an = ac.createAnalyser(); an.fftSize = 1024;
    ac.createMediaStreamSource(stream).connect(an);
    live = { stream, ac, an, buf: new Uint8Array(an.fftSize), mr: null, chunks: [], floor: 4, stt: false, paused: true, cool: 0 };
    liveBtn.classList.add('rec'); liveBtn.title = 'Живой диалог включён (Alt+Пробел — выключить)';
    live.iv = setInterval(liveTick, 100);
    liveRec();
    const g = greeting(); speaking = true; setOrb('speak'); setStatus('говорю…'); lastSpoken = g.toLowerCase();
    F.speak(g, { onEnd: () => { speaking = false; if (live) { setOrb('listen'); setStatus('слушаю… просто говорите'); } } });
  }
  function liveStop() {
    const L = live; if (!L) return;
    live = null; clearInterval(L.iv);
    if (L.mr) { L.mr.ondataavailable = null; L.mr.onstop = null; try { if (L.mr.state !== 'inactive') L.mr.stop(); } catch { /* ok */ } }
    L.stream.getTracks().forEach((t) => t.stop()); try { L.ac.close(); } catch { /* ok */ }
    liveBtn.classList.remove('rec'); liveBtn.title = 'Живой диалог: слушает постоянно и отвечает голосом (Alt+Пробел)';
    $('#orb').style.transform = ''; F.stopSpeak(); speaking = false; setOrb(busy ? 'think' : ''); if (!busy) setStatus('готов');
  }
  function toggleLive() { if (live) liveStop(); else liveStart(); }
  liveBtn.onclick = toggleLive;

  /* ---------- ГОЛОС: центральный HUD-микрофон (ядро-реактор, как в настольной версии) ---------- */
  const vz = { level: 0, sm: 0, lv: new Array(180).fill(0), raf: 0, timer: 0, jhtml: '' };
  const vOrb = $('#v-orb'), vWave = $('#v-wave'), vo = vOrb.getContext('2d'), vwc = vWave.getContext('2d');
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  function vFit() {
    const d = Math.min(2, window.devicePixelRatio || 1);
    [[vOrb, vo], [vWave, vwc]].forEach(([c, x]) => { const w = c.clientWidth, h = c.clientHeight; if (!w || !h) return; c.width = Math.round(w * d); c.height = Math.round(h * d); x.setTransform(d, 0, 0, d, 0, 0); });
  }
  function vState() {
    if (!live) return { k: 'off', label: 'МИКРОФОН ВЫКЛ', hint: F.ready() ? 'Нажмите на ядро: включить / выключить микрофон (во время ответа — прервать)' : 'Сначала добавьте ключ API в «Настройках»' };
    if (speaking) return { k: 'speak', label: 'ОТВЕЧАЮ', hint: 'Нажмите на ядро или Esc — прервать ответ' };
    if (busy || live.stt) return { k: 'think', label: 'ОБРАБОТКА', hint: 'Думаю…' };
    if (live.spoke) return { k: 'hear', label: 'СЛЫШУ ВАС', hint: 'Говорите, я слушаю' };
    return { k: 'listen', label: 'СЛУШАЮ', hint: (F.cfg.wake ? 'Скажите «' + F.cfg.wake + '…» и вопрос' : 'Просто говорите') + ' · нажмите на ядро, чтобы выключить микрофон' };
  }
  function vOrbDraw(st, t) {
    const W = vOrb.clientWidth, H = vOrb.clientHeight; if (!W || !H) return;
    const cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 8, G = css('--g') || '#00ff78', G2 = css('--g2') || '#5dffa6', DIM = css('--dim') || '#4f9a6e', WARN = css('--warn') || '#ffd24a';
    const col = { off: DIM, listen: G, hear: G2, think: WARN, speak: '#d9ffea' }[st.k];
    const x = vo; x.clearRect(0, 0, W, H);
    const gl = x.createRadialGradient(cx, cy, R * 0.15, cx, cy, R); gl.addColorStop(0, 'rgba(0,255,120,.12)'); gl.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gl; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.fill();
    x.save(); x.shadowColor = col; x.shadowBlur = 14; x.strokeStyle = col;
    x.lineWidth = 2; x.globalAlpha = st.k === 'off' ? 0.5 : 1; x.beginPath(); x.arc(cx, cy, R * 0.985, 0, 7); x.stroke();
    // вращающиеся пунктирные кольца
    [[0.93, 0.5, [46, 20, 10, 24]], [0.865, -0.8, [3, 9]], [0.81, 0.3, [90, 30, 20, 40]]].forEach(([k, sp, dash]) => {
      x.save(); x.translate(cx, cy); x.rotate(t * sp * (st.k === 'off' ? 0.2 : 1)); x.setLineDash(dash.map((v) => v * R / 300)); x.lineWidth = 1.5; x.globalAlpha = 0.55; x.beginPath(); x.arc(0, 0, R * k, 0, 7); x.stroke(); x.restore();
    });
    x.restore();
    // лучи-эквалайзер вокруг ядра
    const N = 120, r0 = R * 0.6; x.save(); x.strokeStyle = col; x.lineCap = 'round'; x.lineWidth = Math.max(1.5, R * 0.011);
    for (let i = 0; i < N; i++) {
      const ang = (i / N) * Math.PI * 2 - Math.PI / 2, wob = 0.35 + 0.65 * Math.abs(Math.sin(i * 1.7 + t * 4 + (i % 7))), len = R * (0.025 + vz.sm * 0.24 * wob);
      x.globalAlpha = st.k === 'off' ? 0.35 : 0.55 + 0.45 * wob; x.beginPath(); x.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0); x.lineTo(cx + Math.cos(ang) * (r0 + len), cy + Math.sin(ang) * (r0 + len)); x.stroke();
    }
    x.restore();
    // дуга-индикатор: думает / говорит
    if (st.k === 'think' || st.k === 'speak') { x.save(); x.strokeStyle = col; x.shadowColor = col; x.shadowBlur = 12; x.lineWidth = R * 0.022; x.lineCap = 'round'; const a0 = t * (st.k === 'think' ? 3 : 1.6); x.beginPath(); x.arc(cx, cy, R * 0.755, a0, a0 + 1.5); x.stroke(); x.restore(); }
    // тёмный диск и сегментное кольцо
    x.fillStyle = '#020f08'; x.strokeStyle = css('--line2') || '#14703c'; x.lineWidth = 2; x.beginPath(); x.arc(cx, cy, R * 0.52, 0, 7); x.fill(); x.stroke();
    x.save(); x.translate(cx, cy); x.rotate(t * (st.k === 'off' ? 0.05 : 0.25)); x.strokeStyle = col; x.lineWidth = R * 0.075; x.lineCap = 'butt';
    for (let i = 0; i < 10; i++) { x.globalAlpha = st.k === 'off' ? 0.25 : 0.4 + 0.35 * Math.abs(Math.sin(t * 2 + i)); x.beginPath(); x.arc(0, 0, R * 0.37, i * 0.6283 + 0.06, (i + 1) * 0.6283 - 0.06); x.stroke(); }
    x.restore();
    x.fillStyle = '#0a2c1a'; x.beginPath(); x.arc(cx, cy, R * 0.27, 0, 7); x.fill();
    // центр
    const cr = R * 0.12 * (1 + vz.sm * 0.7);
    x.save(); x.shadowColor = col; x.shadowBlur = 22 + vz.sm * 30; x.fillStyle = st.k === 'off' ? '#2c5a42' : '#eafff3'; x.beginPath(); x.arc(cx, cy, cr, 0, 7); x.fill(); x.restore();
    x.globalAlpha = 0.28; x.fillStyle = '#04200f'; x.beginPath(); x.moveTo(cx - R * 0.045, cy - R * 0.07); x.lineTo(cx + R * 0.075, cy); x.lineTo(cx - R * 0.045, cy + R * 0.07); x.closePath(); x.fill(); x.globalAlpha = 1;
  }
  function vWaveDraw(st, t) {
    const W = vWave.clientWidth, H = vWave.clientHeight; if (!W || !H) return;
    const x = vwc; x.clearRect(0, 0, W, H); x.strokeStyle = st.k === 'off' ? (css('--dim') || '#4f9a6e') : st.k === 'think' ? (css('--warn') || '#ffd24a') : (css('--g') || '#00ff78'); x.lineWidth = 1.5; x.shadowColor = x.strokeStyle; x.shadowBlur = 6; x.beginPath();
    const n = vz.lv.length;
    for (let i = 0; i < n; i++) { const px = (i / (n - 1)) * W, py = H / 2 + Math.sin(i * 0.9 + t * 8) * (0.06 + vz.lv[i]) * H * 0.46; i ? x.lineTo(px, py) : x.moveTo(px, py); }
    x.stroke(); x.shadowBlur = 0;
  }
  function vJournal() {
    const items = Array.from(msgsEl.querySelectorAll('.msg.user, .msg.assistant')).filter((m) => !/^Система запущена/.test((m.textContent || '').replace(/^FLEY/, '').trim())).slice(-10);
    const html = items.map((m) => { const u = m.classList.contains('user'), b = m.querySelector('.body'); return '<div class="vj ' + (u ? 'u' : 'a') + '"><b>' + (u ? 'ВЫ' : 'FLEY') + ' &gt;</b> ' + F.esc(((b && b.textContent) || '').trim().slice(0, 460)) + '</div>'; }).join('');
    if (html !== vz.jhtml) { vz.jhtml = html; const el = $('#v-journal'); el.innerHTML = html; el.scrollTop = el.scrollHeight; }
  }
  function vInfo(st) {
    const d = new Date(), z = (n) => String(n).padStart(2, '0');
    $('#v-clock').textContent = z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds());
    $('#v-date').textContent = d.toLocaleDateString('ru', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const pc = Math.round(Math.min(1, vz.sm) * 100); $('#v-lvl-t').textContent = (live ? pc : 0) + '%'; $('#v-lvl').style.width = (live ? pc : 0) + '%';
    try { const k = F.cur(); $('#v-prov').textContent = k.p.label + ' · ' + k.model; } catch { /* нет данных */ }
    $('#v-mem').textContent = notes.length + ' ' + (notes.length === 1 ? 'заметка' : 'заметок');
    const v = F.pickVoice(); $('#v-voice').textContent = v ? v.name.replace(/^Microsoft\s+/, '') : 'по умолчанию';
    const s = $('#v-state'); s.textContent = st.label; s.className = 'vstate ' + (st.k === 'off' ? 'off' : st.k === 'think' ? 'think' : '');
    $('#v-hint').textContent = st.hint;
    const mb = $('#v-mic'); mb.textContent = live ? 'МИКРОФОН: ВКЛ' : 'МИКРОФОН: ВЫКЛ'; mb.classList.toggle('on', !!live);
  }
  function vFrame(ts) {
    vz.raf = 0; if (!$('#p-voice').classList.contains('on')) return;
    const t = ts / 1000, st = vState();
    vz.level *= 0.9;
    const tgt = st.k === 'speak' ? 0.3 + 0.32 * Math.abs(Math.sin(t * 7.3)) * Math.abs(Math.sin(t * 2.1 + 1)) : st.k === 'off' ? 0.015 : st.k === 'think' ? 0.1 : Math.min(1, vz.level);
    vz.sm += (tgt - vz.sm) * 0.25; vz.lv.push(vz.sm); vz.lv.shift();
    vOrbDraw(st, t); vWaveDraw(st, t);
    vz.raf = requestAnimationFrame(vFrame);
  }
  function vStart() {
    setTimeout(() => { vFit(); if (!vz.raf) vz.raf = requestAnimationFrame(vFrame); }, 30);
    if (!vz.timer) vz.timer = setInterval(() => { if (!$('#p-voice').classList.contains('on')) { clearInterval(vz.timer); vz.timer = 0; return; } vInfo(vState()); vJournal(); }, 250);
    vInfo(vState()); vJournal();
  }
  if (window.ResizeObserver) new ResizeObserver(vFit).observe($('.vcenter')); addEventListener('resize', vFit);
  vOrb.onclick = () => { if (speaking || busy) { F.stopSpeak(); speaking = false; if (abortCtl) abortCtl.abort(); } else toggleLive(); };
  $('#v-mic').onclick = toggleLive;
  $('#v-clear').onclick = () => $('#chat-clear').click();
  $('#v-set').onclick = () => goto('set');
  $('#v-form').onsubmit = (e) => { e.preventDefault(); const v = $('#v-inp').value.trim(); if (!v) return; $('#v-inp').value = ''; send(v); };
  $('#btn-voice-out').onclick = () => { F.cfg.speak = !F.cfg.speak; F.saveCfg(); if (!F.cfg.speak) F.stopSpeak(); voiceBtn(); };
  const voiceBtn = () => { const b = $('#btn-voice-out'); b.classList.toggle('on', false); b.style.opacity = F.cfg.speak ? 1 : 0.4; b.title = F.cfg.speak ? 'Озвучка включена' : 'Озвучка выключена'; };

  /* ---------- DEV: терминал и редактор ---------- */
  function devTab(t) { $$('#dev-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t)); $('#dev-term').hidden = t !== 'term'; $('#dev-code').hidden = t !== 'code'; }
  $('#dev-tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) devTab(b.dataset.t); });
  const ti = $('#term-inp');
  $('#term-form').addEventListener('submit', (e) => { e.preventDefault(); const v = ti.value; ti.value = ''; F.term.run(v); });
  ti.addEventListener('keydown', (e) => {
    const T = F.term;
    if (e.key === 'ArrowUp') { e.preventDefault(); if (T.hi > 0) ti.value = T.hist[--T.hi] || ''; }
    else if (e.key === 'ArrowDown') { e.preventDefault(); T.hi = Math.min(T.hist.length, T.hi + 1); ti.value = T.hist[T.hi] || ''; }
    else if (e.key === 'Tab') { e.preventDefault(); ti.value = T.complete(ti.value); }
    else if (e.key === 'l' && e.ctrlKey) { e.preventDefault(); T.clear(); }
    else if (e.key === 'c' && e.ctrlKey && !window.getSelection().toString()) { e.preventDefault(); T.print('^C', 'd'); F.pyStop(); ti.value = ''; }
  });
  $('#term').addEventListener('click', () => { if (!window.getSelection().toString()) ti.focus(); });
  async function runCode() {
    const lang = $('#code-lang').value, code = $('#code').value, out = $('#code-out'), st = $('#code-st'), btn = $('#code-run');
    out.textContent = ''; btn.disabled = true; st.textContent = 'выполняю…';
    try {
      let r;
      if (lang === 'js') r = await F.runJS(code);
      else r = await F.runPy(code, (o) => (out.textContent += o), (s) => (st.textContent = s));
      if (lang === 'js') out.textContent = r.out;
      if (r.res != null && r.res !== 'None' && r.res !== undefined) out.textContent += '⇒ ' + r.res + '\n';
      if (r.err) out.textContent += '\n' + r.err;
      st.textContent = r.err ? 'ошибка' : 'готово';
    } finally { btn.disabled = false; }
  }
  $('#code-run').onclick = runCode;
  $('#code').addEventListener('keydown', (e) => { if (e.key === 'Tab') { e.preventDefault(); const t = e.target, s = t.selectionStart; t.value = t.value.slice(0, s) + '  ' + t.value.slice(t.selectionEnd); t.selectionStart = t.selectionEnd = s + 2; } if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); runCode(); } });
  $('#code-ask').onclick = () => { const out = $('#code-out').textContent.trim(); goto('chat'); inp.value = 'Объясни и исправь этот ' + ($('#code-lang').value === 'js' ? 'JavaScript' : 'Python') + '-код:\n```\n' + $('#code').value + '\n```' + (out ? '\nВывод:\n```\n' + out.slice(0, 1500) + '\n```' : ''); autosize(); inp.focus(); };

  /* ---------- БАЗА ---------- */
  let kbCat = '', kbTimer = 0, kbReady = false;
  async function kbInit() {
    if (kbReady) return; kbReady = true;
    try { await F.kbLoad(); } catch (e) { $('#kb-list').textContent = 'Не удалось загрузить kb.json: ' + e.message; return; }
    const cats = F.kb.cats; $('#kb-cats').innerHTML = '<button class="on" data-c="">Все</button>' + cats.map((c) => '<button data-c="' + F.esc(c) + '">' + F.esc(c) + '</button>').join('');
    kbRender();
  }
  const hl = (s, toks) => { let h = F.esc(s); toks.forEach((t) => { if (t.length > 1) h = h.replace(new RegExp('(' + F.esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'), '<mark>$1</mark>'); }); return h; };
  function kbRender() {
    const q = $('#kb-q').value.trim(), r = F.kbSearch(q, kbCat, 60), toks = q.toLowerCase().split(/\s+/).filter(Boolean);
    $('#kb-count').textContent = 'найдено ' + r.total + ' из ' + F.kb.rows.length;
    $('#kb-list').innerHTML = r.rows.map((x, i) => '<div class="kb"><div class="h"><b>' + hl(x[1], toks) + '</b><span class="cat">' + F.esc(x[0]) + '</span></div><div class="d">' + hl(x[3], toks) + '</div><pre>' + hl(x[2], toks) + '</pre><div class="act"><button data-k="copy" data-i="' + i + '">копировать</button><button data-k="term" data-i="' + i + '">в терминал</button><button data-k="ask" data-i="' + i + '">спросить ИИ</button></div></div>').join('') || '<div class="muted">Ничего не найдено. Попробуйте другое слово или спросите ИИ в чате.</div>';
    $('#kb-list')._rows = r.rows;
  }
  $('#kb-q').addEventListener('input', () => { clearTimeout(kbTimer); kbTimer = setTimeout(kbRender, 120); });
  $('#kb-cats').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; kbCat = b.dataset.c; $$('#kb-cats button').forEach((x) => x.classList.toggle('on', x === b)); kbRender(); });
  $('#kb-list').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const x = $('#kb-list')._rows[+b.dataset.i];
    if (b.dataset.k === 'copy') navigator.clipboard.writeText(x[2]).then(() => { b.textContent = '✓'; setTimeout(() => (b.textContent = 'копировать'), 900); });
    if (b.dataset.k === 'term') { goto('dev'); devTab('term'); ti.value = x[2].split('\n')[0]; ti.focus(); }
    if (b.dataset.k === 'ask') { goto('chat'); inp.value = 'Объясни подробнее и покажи примеры: ' + x[1] + ' — ' + x[2].split('\n')[0]; autosize(); inp.focus(); }
  });

  /* ---------- КАРТА ---------- */
  let map = null, marker = null;
  function mapInit() {
    if (map) { setTimeout(() => map.invalidateSize(), 50); return; }
    if (!window.L) { $('#map').innerHTML = '<div class="note">Не загрузилась библиотека карт (Leaflet с unpkg.com). Проверьте интернет или блокировщик.</div>'; return; }
    map = L.map('map', { zoomControl: true }).setView([41.3111, 69.2797], 4);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
    setTimeout(() => map.invalidateSize(), 80);
  }
  async function mapFind(q) {
    mapInit(); if (!map) return; q = (q || '').trim(); if (!q) return;
    $('#map-q').value = q; $('#map-info').textContent = 'ищу…';
    try {
      let lat, lon, label;
      const m = q.match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
      if (m) { lat = +m[1]; lon = +m[2]; label = 'Координаты ' + lat + ', ' + lon;
        try { const r = await (await fetch('https://nominatim.openstreetmap.org/reverse?format=json&accept-language=ru&lat=' + lat + '&lon=' + lon)).json(); if (r.display_name) label = r.display_name; } catch { /* без адреса */ } }
      else { const r = await (await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=ru&q=' + encodeURIComponent(q))).json(); if (!r.length) { $('#map-info').textContent = 'Ничего не найдено: ' + q; return; } lat = +r[0].lat; lon = +r[0].lon; label = r[0].display_name; }
      if (marker) marker.remove(); marker = L.marker([lat, lon]).addTo(map).bindPopup(F.esc(label)).openPopup();
      map.setView([lat, lon], m ? 14 : 12); $('#map-info').textContent = label + ' · ' + lat.toFixed(5) + ', ' + lon.toFixed(5);
    } catch (e) { $('#map-info').textContent = 'Поиск недоступен: ' + e.message; }
  }
  $('#map-form').addEventListener('submit', (e) => { e.preventDefault(); mapFind($('#map-q').value); });
  $('#map-me').onclick = () => { if (!navigator.geolocation) return; navigator.geolocation.getCurrentPosition((p) => mapFind(p.coords.latitude + ', ' + p.coords.longitude), () => ($('#map-info').textContent = 'Геолокация не разрешена'), { timeout: 10000 }); };

  /* ---------- МУЗЫКА ---------- */
  const aud = $('#aud');
  async function musSearch(q) {
    q = (q || '').trim(); if (!q) return; $('#yt-search').href = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(q);
    const list = $('#mus-list'); list.innerHTML = '<div class="muted">ищу…</div>';
    const url = 'https://itunes.apple.com/search?media=music&entity=song&limit=25&term=' + encodeURIComponent(q);
    let j;
    try { j = await (await fetch(url)).json(); }
    catch { j = await new Promise((res, rej) => { const cb = 'itcb' + Date.now(), s = document.createElement('script'); window[cb] = (d) => { res(d); s.remove(); delete window[cb]; }; s.onerror = () => rej(new Error('iTunes недоступен')); s.src = url + '&callback=' + cb; document.head.appendChild(s); }).catch(() => null); }
    if (!j || !j.results) { list.innerHTML = '<div class="muted">Поиск недоступен. Используйте кнопку «Найти на YouTube».</div>'; return; }
    list.innerHTML = j.results.filter((r) => r.previewUrl).map((r) => '<div class="trk" tabindex="0" data-u="' + F.esc(r.previewUrl) + '"><img alt="" src="' + F.esc(r.artworkUrl60 || '') + '"><div class="t"><b>' + F.esc(r.trackName) + '</b><span>' + F.esc(r.artistName) + ' · ' + F.esc(r.collectionName || '') + '</span></div><span>▶ 30с</span></div>').join('') || '<div class="muted">Ничего не найдено.</div>';
    const first = list.querySelector('.trk'); if (first && F.cfg.tools && document.activeElement !== $('#mus-q')) playTrk(first);
  }
  function playTrk(el) { aud.src = el.dataset.u; aud.hidden = false; aud.play().catch(() => {}); $$('.trk').forEach((t) => (t.style.borderColor = t === el ? 'var(--g)' : '')); }
  $('#mus-list').addEventListener('click', (e) => { const t = e.target.closest('.trk'); if (t) playTrk(t); });
  $('#mus-form').addEventListener('submit', (e) => { e.preventDefault(); musSearch($('#mus-q').value); });
  $('#yt-go').onclick = () => {
    const v = $('#yt-q').value.trim(), m = v.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/) || (/^[\w-]{11}$/.test(v) ? [0, v] : null);
    if (!m) { $('#yt-frame').innerHTML = '<div class="muted">Нужна ссылка на видео или ID из 11 символов. Найдите видео кнопкой «Найти на YouTube».</div>'; return; }
    aud.pause(); $('#yt-frame').innerHTML = '<iframe allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen src="https://www.youtube-nocookie.com/embed/' + m[1] + '?autoplay=1" title="YouTube"></iframe>';
  };

  /* ---------- ПАМЯТЬ ---------- */
  function renderNotes() {
    $('#notes').innerHTML = notes.map((n, i) => '<div class="nt"><span>' + F.esc(n) + '</span><button data-i="' + i + '" aria-label="Удалить">✕</button></div>').join('') || '<div class="muted">Заметок нет. Скажите «запомни, что …» или добавьте вручную.</div>';
  }
  $('#note-form').addEventListener('submit', (e) => { e.preventDefault(); const v = $('#note-in').value.trim(); if (v) { notes.unshift(v); F.store.set('notes', notes); $('#note-in').value = ''; renderNotes(); } });
  $('#notes').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { notes.splice(+b.dataset.i, 1); F.store.set('notes', notes); renderNotes(); } });
  const download = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
  $('#exp').onclick = () => { const c = Object.assign({}, F.cfg); delete c.key; delete c.key2; delete c.code; download('fley-backup.json', JSON.stringify({ notes, history, cfg: c, term: F.term.hist }, null, 2), 'application/json'); };
  $('#imp').onclick = () => $('#imp-file').click();
  $('#imp-file').onchange = async (e) => { try { const j = JSON.parse(await e.target.files[0].text()); if (Array.isArray(j.notes)) notes = j.notes.map(String); if (Array.isArray(j.history)) history = j.history; if (j.cfg) Object.assign(F.cfg, j.cfg, { key: F.cfg.key, key2: F.cfg.key2, code: F.cfg.code }); F.store.set('notes', notes); F.store.set('chat', history); F.saveCfg(); renderNotes(); renderChat(); sys('Импортировано.'); } catch (er) { sys('Не удалось импортировать: ' + er.message, true); } e.target.value = ''; };
  $('#chat-md').onclick = () => download('fley-chat.md', history.map((m) => '**' + (m.role === 'user' ? 'Вы' : 'FLEY') + ':**\n\n' + m.content).join('\n\n---\n\n'), 'text/markdown');
  $('#chat-clear').onclick = () => { history = []; F.store.set('chat', []); msgsEl.innerHTML = ''; welcome(); goto('chat'); };

  /* ---------- НАСТРОЙКИ ---------- */
  const S = (id) => $('#s-' + id);
  function fillSettings() {
    const sel = S('prov'); if (!sel.options.length) sel.innerHTML = '<option value="">Определить по ключу</option>' + F.PROVIDERS.map((p) => '<option value="' + p.id + '">' + F.esc(p.label) + '</option>').join('');
    const c = F.cfg; S('key').value = c.key; S('key2').value = c.key2; S('prov').value = c.prov; S('base').value = c.base; S('model').value = c.model; S('vmodel').value = c.vmodel; S('route').value = c.route; S('code').value = c.code;
    S('stt').value = c.stt; S('lang').value = c.lang; S('rate').value = c.rate; S('pitch').value = c.pitch; S('silence').value = c.silence; S('wake').value = c.wake; S('name').value = c.name; S('speak').checked = c.speak; S('rain').checked = c.rain; S('tools').checked = c.tools;
    fillVoices(); S('model').placeholder = F.cur().p.model || 'имя модели'; S('vmodel').placeholder = F.cur().p.vision || 'как основная';
    $('#how').innerHTML = '<ul><li><b>Нет:</b> управление мышью и клавиатурой ПК, запуск программ, реальная оболочка ПК, доступ к файлам, регулировка громкости — браузер этого не позволяет (это безопасность).</li><li><b>Есть вместо этого:</b> терминал и Python в песочнице, инструменты безопасности без отправки данных, база 1500+ команд, зрение через «Показать экран»/камеру/вставку картинок, стриминг ответов, установка как приложение (PWA), работа с телефона.</li><li><b>Слово активации:</b> если задано и голос «Браузер», микрофон слушает непрерывно, пока вкладка открыта; фраза начинается со слова активации. <b>Alt+Пробел</b> — включить/выключить микрофон, <b>Esc</b> — остановить ответ и озвучку.</li><li><b>Ключи</b> хранятся в localStorage вашего браузера и уходят только провайдеру (или вашему прокси Netlify).</li></ul>';
  }
  function fillVoices() {
    const vs = F.voices(), sel = S('voice'); sel.innerHTML = '<option value="">Авто (по языку)</option>' + vs.map((v) => '<option value="' + F.esc(v.name) + '">' + F.esc(v.name + ' (' + v.lang + ')') + '</option>').join(''); sel.value = F.cfg.voice;
  }
  if (window.speechSynthesis) speechSynthesis.onvoiceschanged = () => $('#p-set').classList.contains('on') && fillVoices();
  function readSettings() {
    const c = F.cfg;
    c.key = S('key').value.trim(); c.key2 = S('key2').value.trim(); c.prov = S('prov').value; c.base = S('base').value.trim(); c.model = S('model').value.trim(); c.vmodel = S('vmodel').value.trim(); c.route = S('route').value; c.code = S('code').value;
    c.stt = S('stt').value; c.lang = S('lang').value; c.voice = S('voice').value; c.rate = +S('rate').value; c.pitch = +S('pitch').value || 0.92; c.silence = Math.min(4, Math.max(0.5, +S('silence').value || 1.2)); c.wake = S('wake').value.trim(); c.name = S('name').value.trim() || 'Сэр'; c.speak = S('speak').checked; c.rain = S('rain').checked; c.tools = S('tools').checked;
    if (!c.prov && c.key) { const d = F.detect(c.key); if (d) c.base = c.base; }
  }
  S('key').addEventListener('input', () => { const d = F.detect(S('key').value); $('#s-msg').textContent = d ? 'Определён провайдер: ' + F.prov(d).label : ''; });
  $('#s-save').onclick = () => { readSettings(); F.saveCfg(); applyCfg(); $('#s-msg').textContent = '✓ Сохранено'; setTimeout(() => ($('#s-msg').textContent = ''), 2000); };
  $('#s-test').onclick = async () => {
    readSettings(); F.saveCfg(); applyCfg(); const m = $('#s-msg'); m.textContent = 'проверяю…';
    try { const t0 = performance.now(); await F.chatOnce([{ role: 'user', content: 'Ответь одним словом: ок' }], { maxTok: 64 }); m.textContent = '✓ Связь есть (' + Math.round(performance.now() - t0) + ' мс) · ' + F.cur().p.label + ' · ' + F.cur().model; }
    catch (e) { m.textContent = '✗ ' + e.message; }
  };
  function applyCfg() { document.body.classList.toggle('norain', !F.cfg.rain); voiceBtn(); badge(); if (F.cfg.rain) rainStart(); }

  /* ---------- эффект «матрицы» ---------- */
  const cv = $('#rain'), cx = cv.getContext('2d');
  let drops = [], rainOn = false, W = 0, H = 0;
  function rainSize() { W = cv.width = innerWidth; H = cv.height = innerHeight; drops = Array(Math.ceil(W / 16)).fill(0).map(() => Math.random() * -50); }
  function rainStart() { if (rainOn || matchMedia('(prefers-reduced-motion: reduce)').matches) return; rainOn = true; rainSize(); let last = 0; const ch = 'アイウエオカキクケコサシスセソ0123456789ABCDEF<>/{}[]$#';
    const tick = (t) => { if (!F.cfg.rain) { rainOn = false; cx.clearRect(0, 0, W, H); return; } if (t - last > 70 && !document.hidden) { last = t; cx.fillStyle = 'rgba(2,12,6,.12)'; cx.fillRect(0, 0, W, H); cx.fillStyle = '#00ff78'; cx.font = '14px monospace'; drops.forEach((y, i) => { cx.fillText(ch[(Math.random() * ch.length) | 0], i * 16, y * 16); drops[i] = y * 16 > H && Math.random() > 0.975 ? 0 : y + 1; }); } requestAnimationFrame(tick); };
    requestAnimationFrame(tick); }
  addEventListener('resize', () => { if (rainOn) rainSize(); });

  /* ---------- запуск ---------- */
  function renderChat() {
    msgsEl.innerHTML = '';
    if (!history.length) { welcome(); return; }
    history.slice(-30).forEach((m) => addMsg(m.role === 'user' ? 'user' : 'assistant', m.role === 'user' ? F.esc(m.content).replace(/\n/g, '<br>') : F.md(m.content)));
  }
  function welcome() {
    addMsg('assistant', F.md('Система запущена. Я **FLEY** — помощник для разработки, администрирования и кибербезопасности.\n\n- Пишите или говорите: **🎧 (Alt+Пробел)** — живой диалог, я слушаю постоянно и отвечаю голосом; 🎙 — продиктовать одну фразу — спрашивайте про код, сети, защиту.\n- 🖥 покажите мне экран с ошибкой, 📎 прикрепите лог или скриншот.\n- Вкладка **DEV** — терминал, Python и JS. **ИНСТР.** — хеши, JWT, подсети, DNS, анализ файлов. **БАЗА** — 1500+ команд.\n\n' + (F.ready() ? 'Чем займёмся, ' + (F.cfg.name || 'Сэр') + '?' : '**Для начала добавьте ключ API** во вкладке «НАСТР.» — подойдёт бесплатный ключ Groq (console.groq.com/keys) или Gemini (aistudio.google.com/apikey).')));
  }
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); const b = $('#btn-install'); b.hidden = false; b.onclick = () => { e.prompt(); b.hidden = true; }; });
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  F.kbLoad().catch(() => {});
  applyCfg(); renderChat(); autosize();
  const tab = F.store.get('tab', 'voice'); if (tab !== 'chat') goto(tab); else if (!F.ready()) setStatus('добавьте ключ API в «Настройках»');
  T_boot();
  function T_boot() { F.term.print('FLEY terminal · браузерная песочница. help — команды, ask <вопрос> — спросить ИИ, py print(2**64) — Python.', 'd'); }
  F.app = { send, goto, sys };
})();
