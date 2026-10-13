// 「라이브」 웹 화면 확인용 그림을 찍는다. 프로젝트 루트에서: node .impeccable/review/shots.mjs
// 테스트용 서버(8123, 메모리 DB)를 스스로 띄우고 끝나면 그 서버만 끈다. 소리는 내지 않는다.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';

const base = 'http://localhost:8123';
const out = '.impeccable/review';
const password = 'moacam-shots-1234';
const only = process.argv.slice(2);
const want = (name) => !only.length || only.some((key) => name.includes(key));

const server = spawn('node', ['server/test/browser-server.mjs'], { stdio: 'ignore' });
const stop = () => server.kill('SIGTERM');
process.on('exit', stop);

for (let i = 0; ; i++) {
  try {
    if ((await fetch(`${base}/api/health`)).ok) break;
  } catch {
    /* 아직 뜨는 중 */
  }
  if (i > 50) throw new Error('테스트 서버가 뜨지 않았어요.');
  await new Promise((r) => setTimeout(r, 200));
}

const browser = await chromium.launch({
  headless: true,
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--mute-audio'],
});
const desktop = { width: 1440, height: 900 };
const phone = { width: 390, height: 844 };

async function api(context, path, body, method) {
  const response = await context.request.fetch(`${base}/api${path}`, {
    method: method || (body ? 'POST' : 'GET'),
    headers: { 'X-MoaCam': '1' },
    ...(body ? { data: body } : {}),
  });
  if (!response.ok()) throw new Error(`${path}: ${await response.text()}`);
  return response.json();
}
async function settle(page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(350);
}
async function shot(page, name, width) {
  const file = `web-${name}-${width}.png`;
  if (!want(file)) return;
  await settle(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  await page.screenshot({ path: `${out}/${file}`, fullPage: true });
  console.log(`${file}${overflow > 0 ? `  !! 가로 넘침 ${overflow}px` : ''}`);
}

try {
  // 로그인 · 가입
  for (const [viewport, width, scale] of [[desktop, 1440, 1], [phone, 390, 2]]) {
    const context = await browser.newContext({ baseURL: base, viewport, deviceScaleFactor: scale });
    const page = await context.newPage();
    await page.goto('/');
    await page.getByRole('heading', { name: '다시 만나서 반가워요' }).waitFor();
    await shot(page, 'login', width);
    await page.getByRole('button', { name: '처음이에요 · 계정 만들기' }).click();
    await shot(page, 'signup', width);
    await context.close();
  }

  const owner = await browser.newContext({ baseURL: base, viewport: desktop, permissions: ['camera', 'microphone'] });
  await api(owner, '/auth/register', { email: 'jiwoo@example.com', name: '지우', password });

  // 빈 상태
  {
    const page = await owner.newPage();
    await page.goto('/');
    await page.getByRole('heading', { name: '우리 집 카메라' }).first().waitFor();
    await shot(page, 'cameras-empty', 1440);
    await page.setViewportSize(phone);
    await shot(page, 'cameras-empty', 390);
    await page.close();
  }

  // 카메라 다섯: 거실 맥북(촬영 중) · 현관 노트북(촬영 중) · 작은방 PC(끊김) · 서재 PC(연결 요청) · 베란다 폰(첫 연결 대기)
  // 웹 촬영 페이지로는 PC 종류만 촬영 상태가 되므로 켜진 카메라는 모두 PC 로 둔다.
  async function device(name, kind, { approve = true, start = true, microphone = false } = {}) {
    const pairing = await api(owner, '/cameras', { name, kind });
    const context = await browser.newContext({ baseURL: base, viewport: desktop, permissions: ['camera', 'microphone'] });
    const page = await context.newPage();
    await page.goto(pairing.url);
    await page.getByText('승인 기다리는 중').waitFor();
    if (approve) {
      await api(owner, `/pairings/${pairing.pairingId}/approve`, {});
      await page.getByRole('button', { name: '카메라 시작' }).waitFor();
      if (start) {
        if (microphone) await page.getByLabel('소리 함께 보내기').check();
        await page.getByRole('button', { name: '카메라 시작' }).click();
        await page.getByText('촬영 중', { exact: true }).waitFor();
      }
    }
    return { ...pairing, context, page };
  }
  const living = await device('거실 맥북', 'web');
  const entrance = await device('현관 노트북', 'web', { microphone: true });
  const small = await device('작은방 PC', 'web');
  await small.context.close();
  const study = await device('서재 PC', 'web', { approve: false });
  await api(owner, '/cameras', { name: '베란다 폰', kind: 'android' });

  // 가족 한 명: 거실 맥북의 영상만
  const family = await browser.newContext({ baseURL: base, viewport: phone, deviceScaleFactor: 2 });
  await api(family, '/auth/register', { email: 'haneul@example.com', name: '하늘', password });
  const invite = await api(owner, '/invites', {
    email: 'haneul@example.com',
    role: 'family',
    grants: [{ cameraId: living.cameraId, video: true, audio: false, control: false }],
  });
  await api(family, '/invites/accept', { token: invite.token });

  // 촬영 페이지
  await shot(study.page, 'capture-wait', 1440);
  await study.page.setViewportSize(phone);
  await shot(study.page, 'capture-wait', 390);
  await study.page.setViewportSize(desktop);

  const mobile = await browser.newContext({ baseURL: base, viewport: phone, deviceScaleFactor: 2, storageState: await owner.storageState() });

  for (const [context, width] of [[owner, 1440], [mobile, 390]]) {
    const page = await context.newPage();
    await page.goto('/');
    await page.getByRole('heading', { name: '우리 집 카메라' }).first().waitFor();
    await page.getByRole('heading', { name: '라이브' }).waitFor();
    await shot(page, 'cameras', width);

    // 실시간 보기: 시청 전 → 시청 중
    await page.getByRole('button', { name: '현관 노트북 실시간 보기' }).click();
    await page.getByRole('button', { name: '시청 시작' }).waitFor();
    await shot(page, 'watch-before', width);
    await page.getByRole('button', { name: '시청 시작' }).click();
    const video = page.getByLabel('실시간 카메라 영상');
    await video.evaluate((el) => new Promise((done) => (el.videoWidth ? done() : el.addEventListener('resize', done, { once: true }))));
    // 브라우저 기본 조작 줄은 영상이 시작되고 몇 초 뒤 사라진다. 평소 보는 모습으로 찍는다.
    await page.mouse.move(2, 2);
    await page.waitForTimeout(4500);
    await shot(page, 'watch-live', width);
    if (width === 1440) {
      await entrance.page.waitForTimeout(600);
      await shot(entrance.page, 'capture-live', 1440);
      await entrance.page.setViewportSize(phone);
      await shot(entrance.page, 'capture-live', 390);
      await entrance.page.setViewportSize(desktop);
      await page.getByRole('button', { name: '카메라 연결 해제' }).click();
      await shot(page, 'watch-confirm', width);
      await page.getByRole('button', { name: '취소' }).click();
    }
    await page.getByRole('button', { name: '시청 종료' }).click();

    // 꺼진 카메라
    if (width === 1440) await page.getByRole('button', { name: /작은방 PC/ }).first().click();
    else {
      await page.getByRole('button', { name: '목록으로' }).click();
      await page.getByRole('button', { name: /작은방 PC/ }).click();
    }
    await shot(page, 'watch-off', width);

    // 가족과 권한
    await page.getByRole('button', { name: '가족과 권한', exact: true }).click();
    await page.getByText('haneul@example.com').waitFor();
    await shot(page, 'family', width);
    await page.getByRole('button', { name: '해제', exact: true }).click();
    await shot(page, 'family-remove', width);
    await page.getByRole('button', { name: '취소' }).click();
    await page.getByRole('button', { name: '권한 설정' }).click();
    await page.getByRole('heading', { name: '하늘의 접근 범위' }).waitFor();
    await shot(page, 'family-edit', width);
    await page.getByRole('button', { name: '가족 목록' }).click();
    await page.getByRole('button', { name: '가족 초대' }).click();
    await page.getByLabel('초대받을 이메일').fill(`friend-${width}@example.com`);
    await page.getByRole('button', { name: '관리자', exact: true }).click();
    await page.getByRole('button', { name: '초대 링크 만들기' }).click();
    await page.getByLabel('가족 초대 링크').waitFor();
    await shot(page, 'family-invite', width);

    // 접속 기록 · 우리 집
    await page.getByRole('button', { name: '접속 기록', exact: true }).click();
    await page.getByText('카메라 등록').first().waitFor();
    await shot(page, 'audit', width);
    await page.getByRole('button', { name: '우리 집', exact: true }).click();
    await page.getByText('서버 영상 보관').waitFor();
    await shot(page, 'settings', width);

    // 카메라 추가
    await page.getByRole('button', { name: '카메라', exact: true }).click();
    await page.getByRole('button', { name: '카메라 추가' }).click();
    await page.getByLabel('카메라 이름').fill('안방 창가 카메라');
    await shot(page, 'add', width);
    if (width === 390) {
      await page.getByRole('button', { name: '연결 링크 만들기' }).click();
      await page.getByLabel('카메라 연결 링크').waitFor();
      await shot(page, 'add-done', width);
    }
    await page.close();
  }

  // 가족 화면(권한이 좁은 사람) · 초대 띠
  {
    const page = await family.newPage();
    await page.goto('/');
    await page.getByRole('heading', { name: '라이브' }).waitFor();
    await shot(page, 'family-view', 390);
    const again = await api(owner, '/invites', { email: 'haneul@example.com', role: 'family', grants: [] });
    await page.goto(`/#invite=${again.token}`);
    await page.reload();
    await page.getByText('가족 초대가 도착했어요.').waitFor();
    await shot(page, 'invite-banner', 390);
    await page.close();
  }

  // 촬영 준비(시작 전) · 연결 링크 오류
  {
    const ready = await device('다용도실 PC', 'web', { start: false });
    await shot(ready.page, 'capture-ready', 1440);
    await ready.page.setViewportSize(phone);
    await shot(ready.page, 'capture-ready', 390);
    const context = await browser.newContext({ baseURL: base, viewport: desktop });
    const page = await context.newPage();
    await page.goto('/camera#pair=not-a-real-token');
    await page.getByRole('heading', { name: /새 연결 링크가/ }).waitFor();
    await shot(page, 'capture-error', 1440);
  }
} finally {
  await browser.close();
  stop();
}
