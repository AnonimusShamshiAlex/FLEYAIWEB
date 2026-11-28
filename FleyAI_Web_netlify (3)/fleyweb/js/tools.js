/* FLEY AI Web — DEV-часть: запуск кода (Python/JS), терминал, инструменты безопасности, поиск по базе */
(function () {
  'use strict';
  const { $, esc } = F;
  F.hooks = {};   // app.js подставляет: ask(question) -> Promise<string>, goto(panel)

  /* ================= запуск кода ================= */
  // JavaScript: одноразовая iframe с sandbox="allow-scripts" (без доступа к странице, куки и ключам)
  F.runJS = (code, timeout = 8000) => new Promise((resolve) => {
    const fr = document.createElement('iframe');
    fr.sandbox = 'allow-scripts'; fr.style.display = 'none';
    const out = [];
    let done = false;
    const fin = (r) => { if (done) return; done = true; clearTimeout(tm); window.removeEventListener('message', on); fr.remove(); resolve(r); };
    const tm = setTimeout(() => fin({ out: out.join(''), err: 'Превышено время выполнения (' + timeout / 1000 + ' с)' }), timeout);
    const on = (e) => {
      if (e.source !== fr.contentWindow) return;
      const d = e.data || {};
      if (d.t === 'log') out.push(d.s + '\n');
      if (d.t === 'done') fin({ out: out.join(''), err: d.err || '', res: d.res });
    };
    window.addEventListener('message', on);
    let isExpr = false;
    try { new Function('return (' + code + '\n)'); isExpr = !/^\s*(const|let|var|function|class|if|for|while|return|import|try|switch|throw|await\s)\b/.test(code) && !/;\s*\S/.test(code.trim()) ; } catch { /* не выражение */ }
    const body = (isExpr ? 'return (' + code + '\n)' : code).replace(/<\/script>/gi, '<\\/script>');
    const boot = `(()=>{const send=(o)=>parent.postMessage(o,'*');const fmt=(a)=>a.map(x=>{try{return typeof x==='string'?x:JSON.stringify(x,null,2)??String(x)}catch(e){return String(x)}}).join(' ');
for(const k of['log','info','warn','error','debug'])console[k]=(...a)=>send({t:'log',s:(k==='log'||k==='info'?'':'['+k+'] ')+fmt(a)});
addEventListener('error',e=>send({t:'done',err:String(e.message)}));
(async()=>{try{const r=await (async()=>{\n${body}\n})();send({t:'done',res:r===undefined?undefined:fmt([r])})}catch(e){send({t:'done',err:String(e&&e.stack||e)})}})()})();`;
    fr.srcdoc = '<!doctype html><script>' + boot.replace(/<\/script>/gi, '<\\/script>') + '<\/script>';
    document.body.appendChild(fr);
  });

  // Python: Pyodide (CPython на WebAssembly) в Web Worker, грузится с CDN при первом запуске (~10 МБ)
  const PYSRC = `importScripts("https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js");
let py=null,cur=0;
onmessage=async(e)=>{const {id,code}=e.data;cur=id;
try{ if(!py){postMessage({id,st:'Загружаю Python (первый запуск ~10 МБ)…'});py=await loadPyodide();py.setStdout({batched:s=>postMessage({id:cur,out:s+"\\n"})});py.setStderr({batched:s=>postMessage({id:cur,out:s+"\\n"})});}
 await py.loadPackagesFromImports(code);
 const r=await py.runPythonAsync(code); postMessage({id,done:true,res:(r===undefined||r===null)?null:String(r)});
}catch(err){postMessage({id,done:true,error:String(err&&err.message||err)});}};`;
  let pyW = null, pyId = 0, pyFirst = true;
  F.pyStop = () => { if (pyW) { pyW.terminate(); pyW = null; pyFirst = true; } };
  F.runPy = (code, onOut, onStatus) => new Promise((resolve) => {
    if (!pyW) { pyW = new Worker(URL.createObjectURL(new Blob([PYSRC], { type: 'text/javascript' }))); pyFirst = true; }
    const id = ++pyId, w = pyW;
    let out = '';
    const lim = setTimeout(() => { F.pyStop(); resolve({ out, err: 'Превышено время выполнения (60 с), Python перезапущен.' }); }, pyFirst ? 120000 : 60000);
    w.onmessage = (e) => {
      const d = e.data;
      if (d.id !== id) return;
      if (d.st) onStatus && onStatus(d.st);
      if (d.out) { out += d.out; onOut && onOut(d.out); }
      if (d.done) { clearTimeout(lim); pyFirst = false; resolve({ out, err: d.error || '', res: d.res }); }
    };
    w.onerror = (e) => { clearTimeout(lim); F.pyStop(); resolve({ out, err: 'Не удалось запустить Python: ' + (e.message || 'нет доступа к CDN jsdelivr') }); };
    w.postMessage({ id, code });
  });

  /* ================= утилиты ================= */
  const enc = new TextEncoder();
  const toHex = (buf) => Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  const sha = async (alg, data) => toHex(await crypto.subtle.digest(alg, typeof data === 'string' ? enc.encode(data) : data));
  // MD5 (в WebCrypto его нет; нужен для проверки старых хешей)
  function md5(bytes) {
    const K = new Int32Array(64), S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
    for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
    const n = bytes.length, tot = (((n + 8) >> 6) + 1) << 6, buf = new Uint8Array(tot);
    buf.set(bytes); buf[n] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(tot - 8, (n * 8) >>> 0, true); dv.setUint32(tot - 4, Math.floor((n * 8) / 4294967296), true);
    let a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
    for (let o = 0; o < tot; o += 64) {
      let A = a0, B = b0, C = c0, D = d0;
      for (let i = 0; i < 64; i++) {
        let f, g;
        if (i < 16) { f = (B & C) | (~B & D); g = i; }
        else if (i < 32) { f = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
        else if (i < 48) { f = B ^ C ^ D; g = (3 * i + 5) % 16; }
        else { f = C ^ (B | ~D); g = (7 * i) % 16; }
        const x = (A + f + K[i] + dv.getInt32(o + g * 4, true)) | 0, s = S[((i >> 4) << 2) | (i & 3)];
        A = D; D = C; C = B; B = (B + ((x << s) | (x >>> (32 - s)))) | 0;
      }
      a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
    }
    const out = new DataView(new ArrayBuffer(16));
    [a0, b0, c0, d0].forEach((v, i) => out.setInt32(i * 4, v, true));
    return toHex(out.buffer);
  }
  F.md5 = (s) => md5(enc.encode(s));
  F.hash = async (alg, s) => (alg === 'md5' ? F.md5(s) : sha({ sha1: 'SHA-1', sha256: 'SHA-256', sha384: 'SHA-384', sha512: 'SHA-512' }[alg], s));
  const b64e = (s) => { const b = enc.encode(s); let t = ''; b.forEach((x) => (t += String.fromCharCode(x))); return btoa(t); };
  const b64d = (s) => { s = s.trim().replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const t = atob(s); return new TextDecoder().decode(Uint8Array.from(t, (c) => c.charCodeAt(0))); };
  const rot13 = (s) => s.replace(/[a-z]/gi, (c) => String.fromCharCode((c <= 'Z' ? 90 : 122) >= (c = c.charCodeAt(0) + 13) ? c : c - 26));
  const entropy = (bytes) => { if (!bytes.length) return 0; const c = new Uint32Array(256); for (const b of bytes) c[b]++; let e = 0; for (const n of c) if (n) { const p = n / bytes.length; e -= p * Math.log2(p); } return e; };
  F.encodeOps = {
    b64: [b64e, b64d], b64url: [(s) => b64e(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), b64d],
    hex: [(s) => toHex(enc.encode(s)), (s) => new TextDecoder().decode(Uint8Array.from(s.replace(/\s|0x/g, '').match(/../g) || [], (h) => parseInt(h, 16)))],
    url: [encodeURIComponent, decodeURIComponent],
    html: [esc, (s) => { const t = document.createElement('textarea'); t.innerHTML = s; return t.value; }],
    rot13: [rot13, rot13],
    bin: [(s) => Array.from(enc.encode(s)).map((b) => b.toString(2).padStart(8, '0')).join(' '), (s) => new TextDecoder().decode(Uint8Array.from(s.trim().split(/\s+/), (b) => parseInt(b, 2)))],
  };
  const ip2n = (s) => { const p = s.split('.').map(Number); if (p.length !== 4 || p.some((x) => !(x >= 0 && x <= 255) || !Number.isInteger(x))) throw new Error('Неверный IPv4'); return ((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0; };
  const n2ip = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');
  F.cidr = (txt) => {
    const [ip, ms] = txt.trim().split('/');
    const m = ms === undefined ? 32 : +ms;
    if (!(m >= 0 && m <= 32)) throw new Error('Маска должна быть 0–32');
    const a = ip2n(ip), mask = m === 0 ? 0 : (0xffffffff << (32 - m)) >>> 0, net = (a & mask) >>> 0, bc = (net | ~mask) >>> 0;
    const cnt = Math.pow(2, 32 - m), hosts = m >= 31 ? cnt : cnt - 2;
    const priv = [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16]].some(([b, l]) => (a & (0xffffffff << (32 - l))) >>> 0 === ip2n(b));
    const f = a >>> 24, cls = f < 128 ? 'A' : f < 192 ? 'B' : f < 224 ? 'C' : f < 240 ? 'D (multicast)' : 'E';
    return [
      'Адрес        ' + n2ip(a), 'Сеть         ' + n2ip(net) + '/' + m, 'Маска        ' + n2ip(mask), 'Wildcard     ' + n2ip(~mask >>> 0),
      'Broadcast    ' + n2ip(bc), 'Диапазон     ' + n2ip(m >= 31 ? net : net + 1) + ' – ' + n2ip(m >= 31 ? bc : bc - 1), 'Адресов      ' + cnt.toLocaleString('ru') + ' (хостов: ' + Math.max(0, hosts).toLocaleString('ru') + ')',
      'Класс        ' + cls + (priv ? ', частная сеть (RFC1918)' : f === 127 ? ', loopback' : (a >>> 16) === 0xa9fe ? ', link-local' : ', публичная'),
      'Двоичная     ' + n2ip(a).split('.').map((x) => (+x).toString(2).padStart(8, '0')).join('.')].join('\n');
  };
  F.jwt = (t) => {
    const p = t.trim().split('.');
    if (p.length < 2) throw new Error('Это не JWT (нужно 3 части через точку)');
    const h = JSON.parse(b64d(p[0])), b = JSON.parse(b64d(p[1]));
    const now = Date.now() / 1000, l = [];
    l.push('HEADER\n' + JSON.stringify(h, null, 2), 'PAYLOAD\n' + JSON.stringify(b, null, 2));
    const dt = (x) => new Date(x * 1000).toLocaleString('ru');
    if (b.exp) l.push('exp: ' + dt(b.exp) + (b.exp < now ? '  ⚠ ТОКЕН ПРОСРОЧЕН' : '  (действует)'));
    if (b.iat) l.push('iat: ' + dt(b.iat)); if (b.nbf) l.push('nbf: ' + dt(b.nbf));
    if (String(h.alg).toLowerCase() === 'none') l.push('⚠ alg=none: подпись отсутствует — сервер не должен принимать такие токены');
    if (/^HS/i.test(h.alg)) l.push('Заметка: HS* — общий секрет; слабый секрет подбирается офлайн. Используйте длинный случайный ключ или RS/ES.');
    l.push('Подпись НЕ проверяется — это только разбор содержимого.');
    return l.join('\n\n');
  };
  F.pass = (len, sets) => {
    const S = { l: 'abcdefghijklmnopqrstuvwxyz', u: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', d: '0123456789', s: '!@#$%^&*()-_=+[]{};:,.?/' };
    let pool = ''; for (const k of sets) pool += S[k] || '';
    if (!pool) pool = S.l + S.u + S.d;
    const out = []; const lim = 256 - (256 % pool.length);
    while (out.length < len) { const r = crypto.getRandomValues(new Uint8Array(len * 2)); for (const x of r) { if (x < lim && out.length < len) out.push(pool[x % pool.length]); } }
    return out.join('');
  };
  F.strength = (pw) => {
    let pool = 0; if (/[a-z]/.test(pw)) pool += 26; if (/[A-Z]/.test(pw)) pool += 26; if (/\d/.test(pw)) pool += 10; if (/[^a-zA-Z0-9]/.test(pw)) pool += 30;
    let bits = pw.length * Math.log2(pool || 1);
    if (/(.)\1{2,}/.test(pw)) bits *= 0.85;
    if (/^(?:password|qwerty|123456|admin|letmein|welcome|iloveyou|пароль|йцукен)/i.test(pw) || /(0123|1234|abcd|qwer|asdf)/i.test(pw)) bits = Math.min(bits, 28);
    const lvl = bits < 36 ? 'очень слабый' : bits < 60 ? 'слабый' : bits < 80 ? 'средний' : bits < 110 ? 'хороший' : 'отличный';
    return { bits: Math.round(bits), lvl };
  };
  F.hashType = (h) => {
    h = h.trim(); const r = [];
    if (/^\$2[aby]\$\d\d\$/.test(h)) r.push('bcrypt');
    if (/^\$argon2(id|i|d)\$/.test(h)) r.push('Argon2');
    if (/^\$6\$/.test(h)) r.push('SHA-512 crypt (Linux)'); if (/^\$5\$/.test(h)) r.push('SHA-256 crypt (Linux)'); if (/^\$1\$/.test(h)) r.push('MD5 crypt'); if (/^\$y\$/.test(h)) r.push('yescrypt');
    if (/^\$P\$|^\$H\$/.test(h)) r.push('phpass (WordPress)');
    if (/^[a-f0-9]+$/i.test(h)) {
      const L = { 32: 'MD5 / NTLM / MD4', 40: 'SHA-1', 56: 'SHA-224 / SHA3-224', 64: 'SHA-256 / SHA3-256 / BLAKE2s', 96: 'SHA-384', 128: 'SHA-512 / SHA3-512 / Whirlpool', 16: 'MySQL323 / half-MD5' };
      if (L[h.length]) r.push(L[h.length] + ' (' + h.length + ' hex)');
    }
    if (/^\*[A-F0-9]{40}$/i.test(h)) r.push('MySQL 4.1+');
    return r.length ? r.join('\n') : 'Формат не распознан.';
  };
  const MAGIC = [['89504E470D0A1A0A', 'PNG'], ['FFD8FF', 'JPEG'], ['47494638', 'GIF'], ['25504446', 'PDF'], ['504B0304', 'ZIP / DOCX / XLSX / JAR / APK'], ['526172211A07', 'RAR'], ['377ABCAF271C', '7-Zip'], ['1F8B08', 'gzip'],
    ['7F454C46', 'ELF (Linux-исполняемый)'], ['4D5A', 'PE/EXE/DLL (Windows)'], ['CFFAEDFE', 'Mach-O (macOS)'], ['CAFEBABE', 'Java class / Mach-O fat'], ['53514C69746520666F726D6174203300', 'SQLite'], ['425A68', 'bzip2'], ['FD377A585A00', 'xz'],
    ['0061736D', 'WebAssembly'], ['D4C3B2A1', 'PCAP'], ['A1B2C3D4', 'PCAP'], ['0A0D0D0A', 'PCAPNG'], ['4F676753', 'OGG'], ['494433', 'MP3 (ID3)'], ['664C6143', 'FLAC'], ['52494646', 'RIFF (WAV/AVI/WEBP)'], ['D0CF11E0A1B11AE1', 'MS Office старый / MSI'],
    ['7B5C727466', 'RTF'], ['3C3F786D6C', 'XML'], ['23212F', 'Скрипт (#!)'], ['EDABEEDB', 'RPM'], ['213C617263683E', 'Debian .deb / ar'], ['4C000000', 'Windows .lnk'], ['1A45DFA3', 'Matroska/WebM']];
  F.fileInfo = async (file) => {
    const buf = new Uint8Array(await file.arrayBuffer()), hx = toHex(buf.slice(0, 40)).toUpperCase();
    let kind = (MAGIC.find(([m]) => hx.startsWith(m)) || [])[1];
    if (!kind && buf.length > 265 && String.fromCharCode(...buf.slice(257, 262)) === 'ustar') kind = 'TAR';
    if (!kind && buf.length > 12 && String.fromCharCode(...buf.slice(4, 8)) === 'ftyp') kind = 'MP4 / MOV / HEIC';
    const ent = entropy(buf), L = [];
    L.push('Файл: ' + file.name, 'Размер: ' + buf.length.toLocaleString('ru') + ' байт', 'Тип по сигнатуре: ' + (kind || 'не определён (возможно текст)'),
      'Энтропия: ' + ent.toFixed(3) + ' бит/байт' + (ent > 7.5 ? '  ⚠ очень высокая: сжато, зашифровано или упаковано' : ent < 4.5 ? '  (низкая: обычный текст/данные)' : ''));
    L.push('MD5:    ' + md5(buf), 'SHA-1:   ' + (await sha('SHA-1', buf)), 'SHA-256: ' + (await sha('SHA-256', buf)));
    const hd = []; for (let o = 0; o < Math.min(buf.length, 256); o += 16) {
      const row = buf.slice(o, o + 16);
      hd.push(o.toString(16).padStart(8, '0') + '  ' + Array.from(row).map((b) => b.toString(16).padStart(2, '0')).join(' ').padEnd(47) + '  ' + Array.from(row).map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join(''));
    }
    L.push('\nHEX (первые 256 байт)\n' + hd.join('\n'));
    const strs = []; let cur = '';
    for (const b of buf.slice(0, 4000000)) { if (b >= 32 && b < 127) cur += String.fromCharCode(b); else { if (cur.length >= 6) strs.push(cur); cur = ''; if (strs.length >= 60) break; } }
    if (cur.length >= 6 && strs.length < 60) strs.push(cur);
    L.push('\nСТРОКИ (до 60, мин. длина 6)\n' + (strs.map((s) => s.slice(0, 120)).join('\n') || '—'));
    return L.join('\n');
  };
  const DNS_T = { 1: 'A', 2: 'NS', 5: 'CNAME', 6: 'SOA', 15: 'MX', 16: 'TXT', 28: 'AAAA', 33: 'SRV', 257: 'CAA', 43: 'DS', 48: 'DNSKEY' };
  F.dns = async (name, type = 'A') => {
    const r = await fetch('https://cloudflare-dns.com/dns-query?name=' + encodeURIComponent(name) + '&type=' + encodeURIComponent(type), { headers: { accept: 'application/dns-json' } });
    if (!r.ok) throw new Error('DNS-over-HTTPS: ' + r.status);
    const j = await r.json(), st = ['NOERROR', '', 'SERVFAIL', 'NXDOMAIN', '', 'REFUSED'][j.Status] || 'код ' + j.Status;
    const rows = (j.Answer || []).map((a) => (DNS_T[a.type] || a.type).toString().padEnd(7) + String(a.TTL).padEnd(7) + a.data);
    return 'Статус: ' + st + (j.AD ? ' (DNSSEC проверен)' : '') + '\n' + (rows.join('\n') || 'Записей нет');
  };
  F.pwned = async (pw) => {
    const h = (await sha('SHA-1', pw)).toUpperCase(), pre = h.slice(0, 5), suf = h.slice(5);
    const r = await fetch('https://api.pwnedpasswords.com/range/' + pre, { headers: { 'Add-Padding': 'true' } });
    if (!r.ok) throw new Error('Сервис проверки: ' + r.status);
    const line = (await r.text()).split('\n').find((l) => l.startsWith(suf));
    const n = line ? parseInt(line.split(':')[1], 10) : 0;
    return n > 0 ? { n, msg: '⚠ Пароль найден в утечках ' + n.toLocaleString('ru') + ' раз(а). Не используйте его.' } : { n: 0, msg: '✓ В известных утечках не найден (это не гарантия стойкости).' };
  };
  F.headersAudit = (raw) => {
    const h = {}; raw.split(/\r?\n/).forEach((l) => { const i = l.indexOf(':'); if (i > 0) h[l.slice(0, i).trim().toLowerCase()] = l.slice(i + 1).trim(); });
    const L = [], chk = (k, ok, good, bad) => L.push((ok ? '✓ ' : '✗ ') + k + ' — ' + (ok ? good : bad));
    const hs = h['strict-transport-security']; chk('HSTS', !!hs, hs || '', 'нет; добавьте Strict-Transport-Security: max-age=31536000; includeSubDomains');
    const csp = h['content-security-policy']; chk('CSP', !!csp, csp ? csp.slice(0, 80) : '', 'нет; ограничьте источники скриптов (default-src \'self\')');
    if (csp && /unsafe-inline|unsafe-eval|\*/.test(csp)) L.push('⚠ CSP содержит unsafe-inline / unsafe-eval / * — защита ослаблена');
    chk('X-Content-Type-Options', /nosniff/i.test(h['x-content-type-options'] || ''), 'nosniff', 'нет; добавьте nosniff');
    chk('Защита от clickjacking', !!(h['x-frame-options'] || /frame-ancestors/.test(csp || '')), 'есть', 'нет X-Frame-Options / frame-ancestors');
    chk('Referrer-Policy', !!h['referrer-policy'], h['referrer-policy'] || '', 'нет; strict-origin-when-cross-origin');
    chk('Permissions-Policy', !!h['permissions-policy'], 'есть', 'нет; отключите ненужные API браузера');
    if (h['server'] && /\d/.test(h['server'])) L.push('⚠ Server раскрывает версию: ' + h['server']);
    if (h['x-powered-by']) L.push('⚠ X-Powered-By: ' + h['x-powered-by'] + ' — уберите');
    const ck = raw.split(/\r?\n/).filter((l) => /^set-cookie:/i.test(l));
    ck.forEach((c) => { const miss = ['Secure', 'HttpOnly', 'SameSite'].filter((f) => !new RegExp(f, 'i').test(c)); L.push((miss.length ? '✗ ' : '✓ ') + 'Cookie ' + c.slice(11).split('=')[0].trim() + (miss.length ? ' — нет флагов: ' + miss.join(', ') : ' — флаги в порядке')); });
    return L.join('\n') || 'Вставьте заголовки ответа (curl -sI https://сайт).';
  };
  F.diff = (a, b) => {
    const A = a.split('\n'), B = b.split('\n');
    if (A.length * B.length > 4e6) throw new Error('Слишком большие тексты (до ~2000 строк)');
    const dp = Array.from({ length: A.length + 1 }, () => new Uint16Array(B.length + 1));
    for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const out = []; let i = 0, j = 0;
    while (i < A.length && j < B.length) { if (A[i] === B[j]) { out.push('  ' + A[i]); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push('- ' + A[i++]); else out.push('+ ' + B[j++]); }
    while (i < A.length) out.push('- ' + A[i++]); while (j < B.length) out.push('+ ' + B[j++]);
    return out.join('\n');
  };
  F.safeCalc = (expr) => {
    if (!/^[\d\s+\-*/%().,^eEπ]*$|^[\w\s+\-*/%().,^]*$/.test(expr)) throw new Error('Недопустимые символы');
    const e = expr.replace(/\^/g, '**').replace(/,/g, '.');
    const names = ['sqrt', 'sin', 'cos', 'tan', 'log', 'log2', 'log10', 'abs', 'floor', 'ceil', 'round', 'pow', 'min', 'max', 'exp', 'PI', 'E'];
    const bad = (e.match(/[A-Za-z_]+/g) || []).filter((w) => !names.includes(w) && !/^e$/i.test(w));
    if (bad.length) throw new Error('Неизвестное имя: ' + bad[0]);
    return Function('"use strict";const {' + names.join(',') + '}=Math;return (' + e + ')')();
  };
  F.weather = async (city) => {
    const g = await (await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&language=ru&name=' + encodeURIComponent(city))).json();
    const p = g.results && g.results[0]; if (!p) throw new Error('Город не найден');
    const w = await (await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + p.latitude + '&longitude=' + p.longitude + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&timezone=auto')).json();
    const c = w.current, WC = { 0: 'ясно', 1: 'почти ясно', 2: 'переменная облачность', 3: 'пасмурно', 45: 'туман', 48: 'изморозь', 51: 'морось', 61: 'дождь', 63: 'дождь', 65: 'сильный дождь', 71: 'снег', 73: 'снег', 75: 'сильный снег', 80: 'ливень', 95: 'гроза' };
    return p.name + (p.country ? ', ' + p.country : '') + ': ' + Math.round(c.temperature_2m) + '°C (ощущается ' + Math.round(c.apparent_temperature) + '°), ' + (WC[c.weather_code] || 'код ' + c.weather_code) + ', влажность ' + c.relative_humidity_2m + '%, ветер ' + Math.round(c.wind_speed_10m) + ' км/ч';
  };

  /* ================= база знаний ================= */
  F.kb = { rows: null, cats: [] };
  F.kbLoad = async () => {
    if (F.kb.rows) return F.kb.rows;
    const r = await fetch('kb.json'); F.kb.rows = await r.json();
    F.kb.cats = Array.from(new Set(F.kb.rows.map((x) => x[0]))).sort((a, b) => a.localeCompare(b, 'ru'));
    return F.kb.rows;
  };
  F.kbSearch = (q, cat, limit = 60) => {
    const rows = F.kb.rows || [], toks = (q || '').toLowerCase().split(/\s+/).filter(Boolean);
    const res = [];
    for (const r of rows) {
      if (cat && r[0] !== cat) continue;
      if (!toks.length) { res.push([0, r]); continue; }
      const n = r[1].toLowerCase(), c = r[2].toLowerCase(), d = r[3].toLowerCase(), k = r[0].toLowerCase();
      let sc = 0, ok = true;
      for (const t of toks) {
        if (n === t) sc += 12; else if (n.startsWith(t)) sc += 8; else if (n.includes(t)) sc += 6; else if (c.includes(t)) sc += 4; else if (d.includes(t)) sc += 2; else if (k.includes(t)) sc += 1; else { ok = false; break; }
      }
      if (ok) res.push([sc, r]);
    }
    res.sort((a, b) => b[0] - a[0]);
    return { total: res.length, rows: res.slice(0, limit).map((x) => x[1]) };
  };

  /* ================= терминал ================= */
  const T = (F.term = { hist: F.store.get('thist', []), hi: 0 });
  const termEl = () => $('#term');
  T.print = (text, cls) => {
    const el = termEl(), s = document.createElement('span');
    if (cls) s.className = cls;
    s.textContent = text + '\n'; el.appendChild(s); el.scrollTop = el.scrollHeight; return s;
  };
  T.html = (html) => { const el = termEl(), s = document.createElement('span'); s.innerHTML = html + '\n'; el.appendChild(s); el.scrollTop = el.scrollHeight; return s; };
  T.clear = () => { termEl().textContent = ''; };
  const CMDS = {};
  const cmd = (names, help, fn) => { (Array.isArray(names) ? names : [names]).forEach((n, i) => (CMDS[n] = { help, fn, alias: i > 0 })); };
  const need = (a, usage) => { if (!a.trim()) throw new Error('Использование: ' + usage); return a; };
  cmd('help', 'список команд', () => {
    const rows = Object.entries(CMDS).filter(([, v]) => !v.alias).map(([k, v]) => '  ' + k.padEnd(10) + v.help);
    T.print('Команды FLEY-терминала (это безопасная браузерная среда, а не оболочка вашего ПК):\n' + rows.join('\n') + '\n\nСтрелки ↑↓ — история, Tab — дополнение. Неизвестный текст можно отправить ИИ: ask <вопрос>.', 'd');
  });
  cmd('clear', 'очистить экран', () => T.clear());
  cmd('about', 'о программе', () => T.print('FLEY AI Web — кибер/dev-помощник. Python работает через Pyodide (WebAssembly), JS — в изолированной песочнице. База: ' + ((F.kb.rows || []).length || '1500+') + ' записей.', 'd'));
  cmd(['kb', 'man', 'find'], 'kb <запрос> — поиск по базе команд', (a) => {
    need(a, 'kb nmap | kb git rebase'); const r = F.kbSearch(a, '', 8);
    if (!r.total) return T.print('Ничего не найдено.', 'w');
    r.rows.forEach((x) => { T.print('[' + x[0] + '] ' + x[1], 'cmd'); T.print('  ' + x[3]); T.print('  $ ' + x[2].split('\n').join('\n    '), 'd'); });
    if (r.total > 8) T.print('… найдено ' + r.total + ', полный список — вкладка БАЗА.', 'd');
  });
  cmd('hash', 'hash md5|sha1|sha256|sha384|sha512 <текст>', async (a) => {
    const m = need(a, 'hash sha256 привет').match(/^(\S+)\s+([\s\S]*)$/); if (!m) throw new Error('Использование: hash sha256 текст');
    const alg = m[1].toLowerCase(); if (!['md5', 'sha1', 'sha256', 'sha384', 'sha512'].includes(alg)) throw new Error('Алгоритм: md5, sha1, sha256, sha384, sha512');
    T.print(await F.hash(alg, m[2]));
  });
  cmd('b64', 'b64 e|d <текст> — Base64', (a) => { const m = need(a, 'b64 e текст').match(/^([ed])\s+([\s\S]*)$/i); if (!m) throw new Error('Использование: b64 e|d текст'); T.print(F.encodeOps.b64[/e/i.test(m[1]) ? 0 : 1](m[2])); });
  cmd('hex', 'hex e|d <текст>', (a) => { const m = need(a, 'hex e текст').match(/^([ed])\s+([\s\S]*)$/i); if (!m) throw new Error('Использование: hex e|d текст'); T.print(F.encodeOps.hex[/e/i.test(m[1]) ? 0 : 1](m[2])); });
  cmd('url', 'url e|d <текст>', (a) => { const m = need(a, 'url e текст').match(/^([ed])\s+([\s\S]*)$/i); if (!m) throw new Error('Использование: url e|d текст'); T.print(F.encodeOps.url[/e/i.test(m[1]) ? 0 : 1](m[2])); });
  cmd('rot13', 'rot13 <текст>', (a) => T.print(rot13(need(a, 'rot13 текст'))));
  cmd('rev', 'rev <текст> — развернуть строку', (a) => T.print(Array.from(need(a, 'rev текст')).reverse().join('')));
  cmd('len', 'len <текст> — символы и байты', (a) => T.print(Array.from(a).length + ' символов, ' + enc.encode(a).length + ' байт'));
  cmd('entropy', 'entropy <текст> — энтропия Шеннона', (a) => T.print(entropy(enc.encode(need(a, 'entropy текст'))).toFixed(3) + ' бит/символ'));
  cmd('jwt', 'jwt <токен> — разобрать JWT', (a) => T.print(F.jwt(need(a, 'jwt eyJ…'))));
  cmd('pass', 'pass [длина] — случайный пароль', (a) => { const n = Math.min(128, Math.max(4, parseInt(a, 10) || 20)); const p = F.pass(n, ['l', 'u', 'd', 's']); T.print(p + '\n' + 'Энтропия ≈ ' + F.strength(p).bits + ' бит, ' + F.strength(p).lvl, 'd'); });
  cmd('strength', 'strength <пароль> — оценка (локально)', (a) => { const s = F.strength(need(a, 'strength пароль')); T.print('≈ ' + s.bits + ' бит — ' + s.lvl); });
  cmd('uuid', 'uuid — случайный UUID v4', () => T.print(crypto.randomUUID()));
  cmd('now', 'now — время и Unix-метка', () => { const d = new Date(); T.print(d.toISOString() + '\n' + d.toLocaleString('ru') + '\nunix ' + Math.floor(d.getTime() / 1000)); });
  cmd('ts', 'ts <unix|дата> — конвертер времени', (a) => { a = need(a, 'ts 1700000000'); const d = /^\d+$/.test(a.trim()) ? new Date((a.length > 11 ? +a : +a * 1000)) : new Date(a); if (isNaN(d)) throw new Error('Не понял дату'); T.print(d.toISOString() + '\n' + d.toLocaleString('ru') + '\nunix ' + Math.floor(d / 1000)); });
  cmd('cidr', 'cidr 192.168.1.0/24 — калькулятор подсети', (a) => T.print(F.cidr(need(a, 'cidr 10.0.0.0/8'))));
  cmd('conv', 'conv <число> — bin/oct/dec/hex', (a) => { const n = Number(need(a, 'conv 255').trim()); if (!Number.isInteger(n)) throw new Error('Нужно целое число (можно 0xFF, 0b101)'); T.print('dec ' + n + '\nhex 0x' + n.toString(16) + '\noct 0o' + n.toString(8) + '\nbin 0b' + n.toString(2)); });
  cmd('calc', 'calc <выражение> — калькулятор', (a) => T.print(String(F.safeCalc(need(a, 'calc 2^10 + sqrt(16)')))));
  cmd('json', 'json <текст> — форматировать JSON', (a) => T.print(JSON.stringify(JSON.parse(need(a, 'json {"a":1}')), null, 2)));
  cmd('regex', 'regex /шаблон/флаги <текст>', (a) => { const m = need(a, 'regex /\\d+/g abc123').match(/^\/(.*)\/([a-z]*)\s+([\s\S]*)$/); if (!m) throw new Error('Использование: regex /шаблон/флаги текст'); const re = new RegExp(m[1], m[2].includes('g') ? m[2] : m[2] + 'g'); const r = [...m[3].matchAll(re)]; T.print(r.length ? r.map((x, i) => (i + 1) + ': "' + x[0] + '" @' + x.index + (x.length > 1 ? '  группы: ' + x.slice(1).join(' | ') : '')).join('\n') : 'Совпадений нет'); });
  cmd('hashid', 'hashid <хеш> — определить тип хеша', (a) => T.print(F.hashType(need(a, 'hashid 5f4dcc3b…'))));
  cmd('dns', 'dns <домен> [A|AAAA|MX|TXT|NS|…] — через Cloudflare DoH', async (a) => { const [n, t] = need(a, 'dns example.com MX').trim().split(/\s+/); T.print(await F.dns(n, (t || 'A').toUpperCase())); });
  cmd('pwned', 'pwned <пароль> — утечки (k-анонимность)', async (a) => { const r = await F.pwned(need(a, 'pwned пароль')); T.print(r.msg, r.n ? 'e' : ''); T.print('Наружу уходят только первые 5 символов SHA-1, сам пароль не передаётся.', 'd'); });
  cmd('weather', 'weather <город> — погода (Open-Meteo)', async (a) => T.print(await F.weather(need(a, 'weather Ташкент'))));
  cmd('port', 'port <номер|имя> — справочник портов', (a) => { need(a, 'port 443'); const r = F.kbSearch('порт ' + a, '', 5); const hit = (F.kb.rows || []).filter((x) => x[0] === 'Справочник' && /порт/i.test(x[1] + x[3]) && new RegExp('\\b' + a.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i').test(x[2] + ' ' + x[1])); (hit.length ? hit : r.rows).slice(0, 4).forEach((x) => { T.print(x[1], 'cmd'); T.print('  ' + x[2], 'd'); }); });
  cmd('echo', 'echo <текст>', (a) => T.print(a));
  cmd('history', 'история команд', () => T.print(T.hist.slice(-30).map((c, i) => String(i + 1).padStart(3) + '  ' + c).join('\n') || 'пусто', 'd'));
  cmd('whoami', 'кто вы', () => T.print('fley (браузерная песочница; доступа к файлам и процессам вашего ПК нет)'));
  cmd('open', 'open chat|dev|tools|kb|map|music|mem|set — сменить вкладку', (a) => { F.hooks.goto && F.hooks.goto(need(a, 'open tools').trim()); });
  cmd('js', 'js <код> — выполнить JavaScript в песочнице', async (a) => { const r = await F.runJS(need(a, 'js 2**32')); if (r.out) T.print(r.out.replace(/\n$/, '')); if (r.res !== undefined) T.print('⇒ ' + r.res, 'cmd'); if (r.err) T.print(r.err, 'e'); });
  cmd(['py', 'python'], 'py <код> — выполнить Python (Pyodide)', async (a) => {
    need(a, 'py print(sum(range(10)))'); let st = null;
    const r = await F.runPy(a.replace(/\\n/g, '\n'), (o) => T.print(o.replace(/\n$/, '')), (s) => { st = T.print(s, 'd'); });
    if (st) st.remove();
    if (r.res != null && r.res !== 'None') T.print('⇒ ' + r.res, 'cmd'); if (r.err) T.print(r.err, 'e');
  });
  cmd('ask', 'ask <вопрос> — спросить ИИ-помощника', async (a) => {
    need(a, 'ask как закрыть порт 22 в ufw'); if (!F.hooks.ask) throw new Error('ИИ не готов');
    const s = T.print('…думаю', 'd'); const t = await F.hooks.ask(a); s.remove(); T.print(t.replace(/```\w*\n?/g, '').trim());
  });
  T.run = async (line) => {
    line = line.trim(); if (!line) return;
    T.hist.push(line); T.hist = T.hist.slice(-200); T.hi = T.hist.length; F.store.set('thist', T.hist);
    T.print($('#ps1').textContent + ' ' + line, 'cmd');
    const m = line.match(/^(\S+)\s*([\s\S]*)$/), name = m[1].toLowerCase();
    const c = CMDS[name];
    if (!c) { T.print('fley: команда не найдена: ' + name + '. Введите help или ask <вопрос>.', 'e'); return; }
    try { await c.fn(m[2]); } catch (e) { T.print(String(e && e.message || e), 'e'); }
  };
  T.complete = (v) => { const n = v.trim().toLowerCase(); if (!n || /\s/.test(n)) return v; const hit = Object.keys(CMDS).filter((k) => k.startsWith(n)); return hit.length === 1 ? hit[0] + ' ' : v; };

  /* ================= карточки инструментов ================= */
  F.buildTools = () => {
    const grid = $('#tool-grid'); if (grid.childElementCount) return;
    const add = (title, sub, body, wire) => { const d = document.createElement('div'); d.className = 'card'; d.innerHTML = '<h3>' + title + '<small>' + sub + '</small></h3>' + body; grid.appendChild(d); wire(d); return d; };
    const res = (d, t, cls) => { const r = d.querySelector('.res'); r.textContent = t; r.className = 'res' + (cls ? ' ' + cls : ''); };
    const guard = (d, fn) => async (...a) => { try { await fn(...a); } catch (e) { res(d, String(e && e.message || e), 'bad'); } };
    const cp = (d) => { const b = d.querySelector('[data-copy]'); if (b) b.onclick = () => navigator.clipboard.writeText(d.querySelector('.res').textContent).then(() => { b.textContent = '✓'; setTimeout(() => (b.textContent = 'копировать'), 900); }); };

    add('Хеши', 'MD5, SHA-1/256/384/512 — обновляются при вводе', '<textarea rows="3" placeholder="Текст…"></textarea><div class="res"></div><button class="btn ghost" data-copy>копировать</button>', (d) => {
      const t = d.querySelector('textarea'); cp(d);
      const go = guard(d, async () => { const s = t.value; const o = []; for (const a of ['md5', 'sha1', 'sha256', 'sha384', 'sha512']) o.push(a.toUpperCase().padEnd(7) + (await F.hash(a, s))); res(d, o.join('\n')); });
      t.oninput = go; go();
    });
    add('Тип хеша', 'определить по формату и длине', '<input placeholder="Вставьте хеш"><div class="res"></div>', (d) => { d.querySelector('input').oninput = (e) => res(d, e.target.value.trim() ? F.hashType(e.target.value) : ''); });
    add('Кодирование', 'Base64, Base64URL, Hex, URL, HTML, ROT13, бинарный', '<textarea rows="3" placeholder="Текст…"></textarea><div class="row"><select><option value="b64">Base64</option><option value="b64url">Base64URL</option><option value="hex">Hex</option><option value="url">URL</option><option value="html">HTML</option><option value="rot13">ROT13</option><option value="bin">Binary</option></select><button class="btn" data-e>Кодировать</button><button class="btn ghost" data-d>Декодировать</button><button class="btn ghost" data-copy>копировать</button></div><div class="res"></div>', (d) => {
      const t = d.querySelector('textarea'), s = d.querySelector('select'); cp(d);
      d.querySelector('[data-e]').onclick = guard(d, () => res(d, F.encodeOps[s.value][0](t.value)));
      d.querySelector('[data-d]').onclick = guard(d, () => res(d, F.encodeOps[s.value][1](t.value)));
    });
    add('JWT-декодер', 'разбор токена, проверка срока, типичные ошибки', '<textarea rows="3" placeholder="eyJhbGciOi…"></textarea><div class="res"></div>', (d) => {
      d.querySelector('textarea').oninput = guard(d, (e) => { const v = e.target.value; res(d, v.trim() ? F.jwt(v) : ''); });
    });
    add('Пароли', 'генератор на crypto.getRandomValues + оценка стойкости', '<div class="row"><input type="range" min="8" max="64" value="20" style="flex:1"><b data-n>20</b></div><div class="row"><label><input type="checkbox" data-s="l" checked> a-z</label><label><input type="checkbox" data-s="u" checked> A-Z</label><label><input type="checkbox" data-s="d" checked> 0-9</label><label><input type="checkbox" data-s="s" checked> символы</label></div><div class="row"><button class="btn" data-g>Сгенерировать</button><button class="btn ghost" data-copy>копировать</button></div><input data-pw placeholder="…или введите свой пароль для оценки (не покидает браузер)"><div class="meter"><i></i></div><div class="res"></div>', (d) => {
      const rg = d.querySelector('input[type=range]'), pw = d.querySelector('[data-pw]'), mt = d.querySelector('.meter i'); cp(d);
      const show = () => { const s = F.strength(pw.value); mt.style.width = Math.min(100, s.bits / 1.3) + '%'; mt.style.background = s.bits < 60 ? 'var(--err)' : s.bits < 80 ? 'var(--warn)' : 'var(--g)'; res(d, pw.value + '\n\nЭнтропия ≈ ' + s.bits + ' бит — ' + s.lvl); };
      rg.oninput = () => (d.querySelector('[data-n]').textContent = rg.value);
      d.querySelector('[data-g]').onclick = () => { pw.value = F.pass(+rg.value, Array.from(d.querySelectorAll('[data-s]:checked')).map((c) => c.dataset.s)); show(); };
      pw.oninput = show;
    });
    add('Утечки пароля', 'Have I Been Pwned, k-анонимность: наружу уходят 5 символов SHA-1', '<input type="password" placeholder="Пароль для проверки"><button class="btn">Проверить</button><div class="res"></div>', (d) => {
      d.querySelector('button').onclick = guard(d, async () => { const v = d.querySelector('input').value; if (!v) return; res(d, 'Проверяю…'); const r = await F.pwned(v); res(d, r.msg, r.n ? 'bad' : 'ok'); });
    });
    add('Подсети (CIDR)', 'сеть, маска, broadcast, диапазон, класс', '<input value="192.168.1.10/24" placeholder="10.0.0.0/8"><div class="res"></div>', (d) => {
      const i = d.querySelector('input'); const go = guard(d, () => res(d, F.cidr(i.value))); i.oninput = go; go();
    });
    add('DNS-запрос', 'через Cloudflare DNS-over-HTTPS (домен уходит в Cloudflare)', '<div class="row"><input class="grow" placeholder="example.com"><select><option>A</option><option>AAAA</option><option>MX</option><option>TXT</option><option>NS</option><option>CNAME</option><option>SOA</option><option>CAA</option></select></div><button class="btn">Запросить</button><div class="res"></div>', (d) => {
      d.querySelector('button').onclick = guard(d, async () => { const n = d.querySelector('input').value.trim(); if (!n) return; res(d, '…'); res(d, await F.dns(n, d.querySelector('select').value)); });
    });
    add('Анализ файла', 'сигнатура, энтропия, хеши, hex-дамп, строки — файл не покидает браузер', '<input type="file"><div class="res"></div>', (d) => {
      d.querySelector('input').onchange = guard(d, async (e) => { const f = e.target.files[0]; if (!f) return; if (f.size > 150e6) throw new Error('Файл больше 150 МБ'); res(d, 'Анализирую…'); res(d, await F.fileInfo(f)); });
    });
    add('Аудит HTTP-заголовков', 'вставьте ответ curl -sI — найдём слабые места', '<textarea rows="5" placeholder="HTTP/2 200&#10;server: nginx/1.18.0&#10;…"></textarea><div class="res"></div>', (d) => { d.querySelector('textarea').oninput = (e) => res(d, F.headersAudit(e.target.value)); });
    add('Regex-тестер', 'JavaScript-синтаксис, группы и позиции', '<input placeholder="шаблон, например (\\d+)\\.(\\d+)"><input placeholder="флаги (g, i, m)" value="g"><textarea rows="3" placeholder="Текст…"></textarea><div class="res"></div>', (d) => {
      const [p, f] = d.querySelectorAll('input'), t = d.querySelector('textarea');
      const go = guard(d, () => { if (!p.value) return res(d, ''); const re = new RegExp(p.value, f.value.includes('g') ? f.value : f.value + 'g'); const r = [...t.value.matchAll(re)]; res(d, r.length ? r.map((x, i) => (i + 1) + ': "' + x[0] + '" @' + x.index + (x.length > 1 ? '  группы: ' + x.slice(1).join(' | ') : '')).join('\n') : 'Совпадений нет'); });
      p.oninput = f.oninput = t.oninput = go;
    });
    add('JSON', 'форматирование, минификация, проверка', '<textarea rows="4" placeholder=\'{"a":1}\'></textarea><div class="row"><button class="btn" data-f>Форматировать</button><button class="btn ghost" data-m>Минифицировать</button><button class="btn ghost" data-copy>копировать</button></div><div class="res"></div>', (d) => {
      const t = d.querySelector('textarea'); cp(d);
      d.querySelector('[data-f]').onclick = guard(d, () => res(d, JSON.stringify(JSON.parse(t.value), null, 2), 'ok'));
      d.querySelector('[data-m]').onclick = guard(d, () => res(d, JSON.stringify(JSON.parse(t.value)), 'ok'));
    });
    add('Сравнение текстов', 'построчный diff', '<textarea rows="3" placeholder="Было"></textarea><textarea rows="3" placeholder="Стало"></textarea><button class="btn">Сравнить</button><div class="res"></div>', (d) => { const [a, b] = d.querySelectorAll('textarea'); d.querySelector('button').onclick = guard(d, () => res(d, F.diff(a.value, b.value))); });
    add('Время', 'Unix ↔ ISO ↔ локальное', '<input placeholder="1700000000 или 2025-01-31 12:00"><div class="res"></div>', (d) => {
      const i = d.querySelector('input'); const go = guard(d, () => { const a = i.value.trim(); const dt = !a ? new Date() : /^\d+$/.test(a) ? new Date(a.length > 11 ? +a : +a * 1000) : new Date(a); if (isNaN(dt)) throw new Error('Не понял дату'); res(d, 'ISO   ' + dt.toISOString() + '\nLocal ' + dt.toLocaleString('ru') + '\nUnix  ' + Math.floor(dt / 1000)); }); i.oninput = go; go();
    });
  };
})();
