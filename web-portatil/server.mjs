import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const INDEX_PATH = path.join(__dirname, 'index.html');

const ALLOWED_MODELS = new Set([
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'gemini-2.0-flash'
]);

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
    try {
      const html = fs.readFileSync(INDEX_PATH, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    } catch (err) {
      sendJson(res, 500, { error: 'No se encontró index.html' });
    }
    return;
  }

  if (req.method === 'GET' && req.url === '/api/health') {
    sendJson(res, 200, {
      ok: true,
      geminiConfigured: Boolean(GEMINI_API_KEY)
    });
    return;
  }

  if (req.method === 'POST' && req.url === '/api/generate') {
    if (!GEMINI_API_KEY) {
      sendJson(res, 503, {
        error: 'Falta definir la variable de entorno GEMINI_API_KEY en el servidor.'
      });
      return;
    }

    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 250_000) req.destroy();
    });

    req.on('end', async () => {
      try {
        const parsed = JSON.parse(body || '{}');
        const model = ALLOWED_MODELS.has(parsed.model) ? parsed.model : 'gemini-2.5-flash';
        const payload = parsed.payload;
        if (!payload || !Array.isArray(payload.contents)) {
          sendJson(res, 400, { error: 'Payload clínico inválido.' });
          return;
        }

        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
        const upstream = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        const text = await upstream.text();
        res.writeHead(upstream.status, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(text);
      } catch (err) {
        sendJson(res, 500, { error: err.message || 'Error al consultar Gemini API' });
      }
    });
    return;
  }

  sendJson(res, 404, { error: 'Ruta no encontrada' });
});

server.listen(PORT, () => {
  console.log(`ECICEP 2026 Copilot escuchando en http://localhost:${PORT}`);
  console.log(`GEMINI_API_KEY: ${GEMINI_API_KEY ? 'configurada' : 'NO configurada (usará fallback local)'}`);
});
