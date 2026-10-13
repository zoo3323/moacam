import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApplication } from '../server/app.mjs';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
const port = Number(process.env.PREVIEW_PORT || 8081);
if (!Number.isInteger(port) || port < 1024 || port > 65535) {
  throw new Error('PREVIEW_PORT는 1024–65535 포트여야 해요.');
}
const tunnel = spawn('cloudflared', ['tunnel', '--url', `http://127.0.0.1:${port}`, '--no-autoupdate'], { stdio: ['ignore', 'pipe', 'pipe'] });
let service, started = false, closing = false, buffer = '';
const timeout = setTimeout(() => { console.error('임시 주소를 받지 못했어요. 인터넷과 cloudflared 설정을 확인해 주세요.'); void stop(1); }, 45000);

async function stop(code = 0) {
  if (closing) return;
  closing = true;
  clearTimeout(timeout);
  tunnel.kill('SIGTERM');
  if (service) await service.close();
  process.exit(code);
}
function output(chunk) {
  buffer = (buffer + chunk.toString()).slice(-16000);
  const url = buffer.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0];
  if (!url || started || closing) return;
  started = true;
  clearTimeout(timeout);
  process.env.TRUST_PROXY = '1';
  try {
    service = createApplication({ publicUrl: url, production: true, databasePath: process.env.PREVIEW_DATABASE_PATH || './data/preview.sqlite' });
    service.server.once('error', error => { console.error(error.message); void stop(1); });
    service.server.listen(port, '127.0.0.1', () => {
      mkdirSync('.impeccable', { recursive: true });
      writeFileSync('.impeccable/preview.local.json', JSON.stringify({ url, createdAt: new Date().toISOString() }, null, 2));
      console.log(`모아캠 미리보기: ${url}`);
      console.log('앱의 서버 주소에도 같은 주소를 넣어 주세요. 종료: Ctrl+C');
      console.log('이 주소는 임시이며, 별도 TURN이 없으면 일부 외부 네트워크의 영상 연결은 제한될 수 있어요.');
    });
  } catch (error) { console.error(error.message); void stop(1); }
}
tunnel.stderr.on('data', output);
tunnel.stdout.on('data', output);
tunnel.once('error', error => { console.error(error.code === 'ENOENT' ? 'cloudflared가 없어요. Mac에서는 brew install cloudflared로 설치해 주세요.' : error.message); void stop(1); });
tunnel.once('exit', code => { if (!closing) { console.error(`임시 터널이 종료됐어요 (${code}).`); void stop(1); } });
process.once('SIGINT', () => void stop());
process.once('SIGTERM', () => void stop());
