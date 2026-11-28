# FLEY AI Web

I am the FLEY AI voice assistant. I can control windows and applications, open files and folders, perform web and YouTube searches, manage media playback, handle the clipboard, execute commands in cmd and PowerShell, read and write files, create scripts and fix code, assist with cybersecurity (audits, log analysis, CTF), use vision to read the screen, click and scroll, set timers and reminders, display maps and addresses, and remember important user facts.

Я — голосовой ИИ‑помощник FLEY AI. Могу управлять окнами и приложениями, открывать файлы и папки, выполнять поиск в интернете и на YouTube, управлять медиа (включать, ставить на паузу, переключать треки), работать с буфером обмена, выполнять команды в cmd и PowerShell, писать и читать файлы, создавать скрипты и исправлять код, помогать в кибербезопасности (аудит, анализ логов, CTF), использовать зрение для чтения экрана, кликов и скроллинга, ставить таймеры и напоминания, показывать карты и адреса, запоминать важные факты о пользователе.

Веб-версия FLEY AI: зелёный «хакерский» интерфейс, чат со стримингом, голос, зрение, терминал с Python в браузере, инструменты безопасности и база из 1526 команд. Статический сайт — хостится на Netlify бесплатно.

https://fleyaiweb.netlify.app — классический текстовый чат. Отлично подойдет для тех, кто не хочет разговаривать вслух.

https://fleyaiwebvoice.netlify.app — версия с голосовым интерфейсом. Идеальный выбор для тех, кто любит поболтать.


Я не могу дать свой API, потому что сервис меня заблокирует за превышение лимитов. Но ты можешь прямо сейчас за 1 минуту получить свой собственный бесплатный ключ вот здесь: https://console.groq.com/keys и вставить его в настройках
Ключ нужен свой: бесплатный Groq (console.groq.com/keys) или Gemini (aistudio.google.com/apikey); подойдёт любой из списка провайдеров. Ключ хранится только в вашем браузере (localStorage) и уходит только провайдеру.

I cannot provide my own API key, as the service would block me for exceeding usage limits. However, you can easily obtain your own free key in just one minute right here: https://console.groq.com/keys — simply generate one and enter it into the settings.
You will need your own key; you can use a free key from Groq (console.groq.com/keys), Gemini (aistudio.google.com/apikey), or any other provider from the supported list. The key is stored only in your browser (via localStorage) and is sent exclusively to the service provider.



**Через Git (нужно для прокси):** залейте папку в GitHub-репозиторий → Netlify → Add new site → Import from Git. Параметры сборки: Build command — пусто, Publish directory — `.`

## Что это даёт сверх Windows-версии
| Возможность | Как работает в вебе |
|---|---|
| Чат | потоковый вывод, Markdown, кнопки «копировать», «▶ запуск» (python/js), «→ в терминал» |
| Голос | вход: распознавание браузера (Chrome/Edge/Safari) или облачный Whisper/Gemini (любой браузер); слово активации; Alt+Пробел; озвучка голосами системы |
| Зрение | 🖥 показать экран (по запросу браузера), 📷 камера, 📎 или Ctrl+V — картинки; текстовые файлы и логи |
| DEV | терминал (30+ команд: хеши, base64, JWT, CIDR, DNS, regex, калькулятор, `ask` к ИИ…), Python (Pyodide, WebAssembly), JavaScript в изолированной песочнице |
| ИНСТР. | хеши, тип хеша, кодирование, JWT, пароли + оценка, проверка утечек (k-анонимность), подсети, DNS, анализ файла (сигнатура, энтропия, hex, строки), аудит HTTP-заголовков, regex, JSON, diff, время |
| БАЗА | 1526 записей: команды и сниппеты (защита, Linux/Windows, сети, Docker/K8s, Git, Python, C/C++, SQL, Regex…), поиск, копирование, отправка в терминал |
| Карта / Музыка | Leaflet + OpenStreetMap; iTunes-превью 30 с и YouTube по ссылке |
| ИИ-действия | ИИ сам открывает вкладки, ставит таймеры (с уведомлением), запоминает заметки, узнаёт погоду, ищет на карте |
| PWA | можно «Установить» как приложение, работает с телефона |
| Провайдеры | 34 (Groq, OpenAI, Gemini, OpenRouter, xAI, Mistral, DeepSeek, Together, DeepInfra, Kimi, Qwen, GLM, локальные Ollama/LM Studio/vLLM и др.) или свой адрес |

## Чего в вебе НЕТ (ограничения браузера, это сделано ради вашей безопасности)
Управление мышью и клавиатурой ПК, запуск программ, настоящая оболочка ПК, доступ к файлам, регулировка громкости, фоновое прослушивание при закрытой вкладке, вечное слово активации. Вместо них — терминал-песочница, Python, инструменты и база.

## Если провайдер не отвечает из браузера (CORS) — прокси Netlify
Часть провайдеров (в т. ч. Anthropic) запрещает прямые запросы из браузера. Решение — функция `netlify/functions/proxy.mjs`: сайт ходит на `/api/p/...`, а она пересылает запрос провайдеру.
В Netlify → Site settings → Environment variables:
- `FLEY_UPSTREAM` — адрес API провайдера, например `https://api.anthropic.com/v1` (по умолчанию Groq)
- `FLEY_API_KEY` — ваш секретный ключ (необязательно: без него используется ключ из браузера посетителя)
- `FLEY_ACCESS_CODE` — код доступа. **Обязателен, если задан `FLEY_API_KEY`**: иначе любой посетитель потратит ваш ключ (без кода функция отключается).
Затем в «НАСТР.» → «Режим связи» → «Через прокси Netlify» и введите код доступа. Перетаскивание папки на Netlify Drop функции не разворачивает — нужен Git или Netlify CLI.

Локальные модели (Ollama и т. п.): сервер должен разрешать запросы с вашего сайта (для Ollama: `OLLAMA_ORIGINS=https://ваш-сайт.netlify.app`).

## Безопасность
- Не кладите свои ключи в код и репозиторий: вводите их в «НАСТР.» или храните в переменных Netlify.
- Код из чата и редактора запускается только в песочнице (iframe sandbox / Web Worker), без доступа к ключам страницы.
- Инструменты безопасности ориентированы на защиту и аудит собственных систем.

## Не проверялось на живых сервисах
Тесты в headless-браузере прошли для интерфейса, терминала, инструментов, базы и стриминга чата (на имитации ответа провайдера). Живыми ключами, микрофоном, показом экрана, Pyodide с CDN, картами и iTunes из среды разработки проверить было нельзя — протестируйте после выкладки. Адреса и модели по умолчанию для новых провайдеров взяты из документации; если модель не найдена, впишите свою в «НАСТР.».
