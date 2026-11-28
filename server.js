import http from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {postInstructions} from './post.js';

const root = process.cwd();
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
};
const platforms = ['ВКонтакте', 'Instagram', 'Telegram'];
const apiKey = process.env.OPENAI_API_KEY;
const model = process.env.ORATOR_POST_MODEL || 'gpt-4.1-mini';

function json(res, status, body) {
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'});
  res.end(JSON.stringify(body));
}

async function writePost(req, res) {
  if (req.method !== 'POST') return json(res, 405, {error: 'method'});
  if (!apiKey) return json(res, 503, {error: 'unavailable'});
  if (req.headers['sec-fetch-site'] === 'cross-site' ||
      !req.headers['content-type']?.startsWith('application/json')) {
    return json(res, 415, {error: 'invalid_request'});
  }

  const chunks = [];
  let bytes = 0;
  try {
    for await (const chunk of req) {
      bytes += chunk.length;
      if (bytes > 120_000) {
        json(res, 413, {error: 'too_large'});
        return;
      }
      chunks.push(chunk);
    }
    const {platform, turns, finish} = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!platforms.includes(platform) || !Array.isArray(turns) || !turns.length || turns.length > 40 ||
        turns.some(turn => !turn || !['user', 'assistant'].includes(turn.role) ||
          typeof turn.content !== 'string' || !turn.content.trim() || turn.content.length > 6000) ||
        turns[0].role !== 'user' || turns.at(-1).role !== 'user') {
      return json(res, 400, {error: 'invalid_request'});
    }
    const mustFinish = finish === true || turns.filter(turn => turn.role === 'assistant').length >= 3;
    const system = [
      postInstructions,
      'Площадка: ' + platform,
      'Верни JSON с полями kind (question или post) и text (только вопрос или только пост).',
      mustFinish ? 'Сейчас обязательно верни kind=post. Дополнительных вопросов не задавай.' : '',
    ].join('\n');
    const upstream = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json'},
      body: JSON.stringify({
        model,
        messages: [{role: 'system', content: system}, ...turns.map(({role, content}) => ({role, content}))],
        response_format: {type: 'json_object'},
        max_completion_tokens: 1000,
      }),
      signal: AbortSignal.timeout(25000),
    });
    if (!upstream.ok) return json(res, 502, {error: 'unavailable'});
    const completion = await upstream.json();
    const {kind, text} = JSON.parse(completion.choices[0].message.content);
    if (!(mustFinish ? ['post'] : ['question', 'post']).includes(kind) ||
        typeof text !== 'string' || !text.trim() || text.length > 6000) {
      return json(res, 502, {error: 'invalid_response'});
    }
    return json(res, 200, {kind, text: text.trim().replace(/\s*[—–]\s*/g, ' - ')});
  } catch {
    return json(res, 502, {error: 'unavailable'});
  }
}

http.createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (pathname === '/api/pinned-post') {
      await writePost(req, res);
      return;
    }
    const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(root + path.sep) || !types[path.extname(file)]) {
      res.writeHead(404).end();
      return;
    }
    const data = await readFile(file);
    res.writeHead(200, {'Content-Type': types[path.extname(file)], 'X-Content-Type-Options': 'nosniff'}).end(data);
  } catch {
    res.writeHead(404).end('Не найдено');
  }
}).listen(Number(process.env.PORT) || 3000, '0.0.0.0',
  () => console.log('Оратор от души: порт ' + (process.env.PORT || 3000)));
