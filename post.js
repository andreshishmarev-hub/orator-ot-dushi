export const postInstructions = `Ты редактор тренажёра «Пост-закреп» школы «Оратор от души». Помоги самозанятому специалисту или эксперту сделать первый закреплённый пост для выбранной соцсети.
Сначала прочитай рассказ автора целиком. Если для поста не хватает существенной детали, задай один короткий, конкретный вопрос. Подбирай его исходя из рассказа: в какой ситуации пишут клиенты, что меняется после работы или что читателю сделать дальше. Не спрашивай то, что уже известно. Всего до трёх уточнений. Если автор просит писать по имеющимся данным, сразу дай пост.
Начни пост с живого заголовка про узнаваемую ситуацию читателя. Напиши от первого лица, словами автора. Используй конкретную деталь его работы или короткую историю, если она есть в рассказе и подходит для публикации. Объясни, кому и чем помогает автор. Закончи одним конкретным призывом, подходящим для выбранной площадки. Если способ связи неизвестен, предложи написать в личные сообщения.
Убирай слова-паразиты, канцелярит, длинные тире и клише вроде «помогаю раскрыть потенциал». Сохраняй интонацию и характерные слова автора. Не выдумывай цены, опыт, цифры, кейсы, гарантии и отзывы. Не раскрывай личные сведения клиентов. Чередуй короткие и средние предложения. Используй короткие абзацы без финальной точки, сохраняй вопросительные знаки и пунктуацию внутри абзаца. В готовом тексте обойдись без пояснений редактора. При правках сохраняй исходные факты.`;

export function mountPost(main) {
  main.innerHTML = `
    <div class="section-heading"><h1>Пост-закреп</h1></div>
    <section class="card post-card">
      <p class="lead">Расскажи о себе голосом. Соберём пост, который познакомит с тобой новых читателей</p>
      <label for="post-platform">Где опубликуешь?</label>
      <select id="post-platform"><option>ВКонтакте</option><option>Instagram</option><option>Telegram</option></select>
      <form id="post-form">
        <label id="post-question" for="post-input">Кто ты, кому помогаешь и с чем к тебе приходят?</label>
        <p class="small">Расскажи как знакомому. Можно вспомнить один случай из работы. Для диктовки браузер может использовать сервис распознавания речи. При генерации текст передаётся сервису ИИ.</p>
        <textarea id="post-input" rows="6" maxlength="6000" required></textarea>
        <div class="actions post-actions">
          <button class="secondary" id="post-voice" type="button">Начать диктовку</button>
          <button class="primary" id="post-submit" type="submit">Продолжить</button>
          <button class="secondary" id="post-skip" type="button" hidden>Написать по тому, что есть</button>
        </div>
      </form>
      <p id="post-status" role="status"></p>
      <div id="post-fallback" hidden>
        <p>Генерация на этой странице сейчас недоступна. Скопируй запрос с твоим рассказом, открой ChatGPT и вставь его в новый чат.</p>
        <textarea id="post-prompt" rows="7" readonly aria-label="Запрос для ChatGPT"></textarea>
        <div class="actions">
          <button class="secondary" id="post-copy-prompt" type="button">Скопировать запрос</button>
          <a class="primary" href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Открыть ChatGPT</a>
        </div>
      </div>
      <div id="post-result" hidden>
        <label for="post-draft">Твой пост</label>
        <textarea id="post-draft" rows="12"></textarea>
        <button class="secondary" id="post-copy" type="button">Скопировать пост</button>
      </div>
    </section>`;
  const get = id => main.querySelector('#post-' + id);
  const input = get('input');
  const status = get('status');
  const voice = get('voice');
  const history = [];
  const controller = new AbortController();
  let recognition;
  let pending = false;

  voice.onclick = () => {
    if (recognition) {
      recognition.stop();
      return;
    }
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      status.textContent = 'В этом браузере можно надиктовать рассказ через микрофон на клавиатуре или ввести текст.';
      input.focus();
      return;
    }
    const session = new SpeechRecognition();
    recognition = session;
    session.lang = 'ru-RU';
    session.interimResults = true;
    const prefix = input.value.trim();
    session.onresult = event => {
      const spoken = Array.from(event.results, result => result[0].transcript).join(' ').trim();
      input.value = [prefix, spoken].filter(Boolean).join(' ').slice(0, input.maxLength);
    };
    session.onerror = () => {
      status.textContent = 'Диктовка прервалась. Можно продолжить текстом или попробовать ещё раз.';
    };
    session.onend = () => {
      recognition = undefined;
      input.readOnly = false;
      voice.textContent = 'Начать диктовку';
    };
    try {
      session.start();
      input.readOnly = true;
      voice.textContent = 'Остановить диктовку';
    } catch {
      session.onend();
      session.onerror();
    }
  };

  async function copy(field) {
    try {
      await navigator.clipboard.writeText(field.value);
      status.textContent = 'Скопировано';
    } catch {
      field.focus();
      field.select();
      status.textContent = 'Текст выделен. Скопируй его через меню.';
    }
  }

  async function send(skip = false) {
    if (pending || recognition || (!skip && !input.value.trim())) return;
    const message = input.value.trim();
    const turns = history.map(turn => ({...turn}));
    if (!get('result').hidden && turns.at(-1)?.role === 'assistant') {
      turns.at(-1).content = get('draft').value.trim().slice(0, 6000) || turns.at(-1).content;
    }
    if (message) turns.push({role: 'user', content: message});
    if (!turns.length) return;
    if (skip) turns.push({role: 'user', content: 'Напиши пост по имеющимся данным.'});
    const platform = get('platform').value;
    pending = true;
    for (const id of ['submit', 'voice', 'skip', 'platform']) get(id).disabled = true;
    input.readOnly = true;
    status.textContent = 'Читаю твой рассказ…';
    try {
      const response = await fetch('./api/pinned-post', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({platform, turns, finish: skip || turns.length >= 7 || !get('result').hidden}),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('Draft unavailable');
      const {kind, text} = await response.json();
      if (!['question', 'post'].includes(kind) || typeof text !== 'string' || !text.trim()) {
        throw new Error('Invalid draft');
      }
      status.textContent = '';
      get('fallback').hidden = true;
      input.value = '';
      history.splice(0, history.length, ...turns, {role: 'assistant', content: text});
      if (kind === 'question') {
        get('question').textContent = text;
        get('skip').hidden = false;
        input.focus();
      } else {
        get('draft').value = text;
        get('result').hidden = false;
        get('skip').hidden = true;
        get('question').textContent = 'Что поправить?';
        get('submit').textContent = 'Обновить пост';
        get('draft').focus();
      }
    } catch {
      if (controller.signal.aborted) return;
      status.textContent = '';
      get('prompt').value = [postInstructions, 'Площадка: ' + platform,
        ...turns.map(turn => (turn.role === 'user' ? 'Автор: ' : 'Редактор: ') + turn.content)].join('\n\n');
      get('fallback').hidden = false;
      get('copy-prompt').focus();
    } finally {
      if (!controller.signal.aborted) {
        pending = false;
        input.readOnly = false;
        for (const id of ['submit', 'voice', 'skip', 'platform']) get(id).disabled = false;
      }
    }
  }

  get('form').onsubmit = event => {
    event.preventDefault();
    void send();
  };
  get('skip').onclick = () => void send(true);
  get('copy').onclick = () => void copy(get('draft'));
  get('copy-prompt').onclick = () => void copy(get('prompt'));
  return () => {
    controller.abort();
    recognition?.abort();
  };
}
