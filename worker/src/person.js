// 사람 한 명의 서버: 이름, 지금 보고 있는 집, 속한 집 목록.
// 사람마다 따로 하나씩 돈다(Cloudflare에서는 Firebase uid마다 Durable Object 하나).
// 누가 어느 집의 구성원인지 최종 판단은 집 객체가 한다. 여기 목록은 집 객체가 알려 주는 대로 맞춰 둔 사본이다.
import { z } from 'zod';
import { fail, outcome, unwrap, homeOf, messages } from './common.js';

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS profile(id TEXT PRIMARY KEY,email TEXT NOT NULL,name TEXT NOT NULL,home_id TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS homes(home_id TEXT PRIMARY KEY,name TEXT NOT NULL,role TEXT NOT NULL)',
];

/**
 * db: home.js와 같은 모양.
 * home(homeId): 그 집 객체. create·accept·leave를 부른다.
 * 메서드에 넘어오는 user는 앞단이 Firebase 토큰에서 꺼낸 {id, email}이다.
 */
export function createPerson({ db, home }) {
  for (const statement of SCHEMA) db.run(statement);
  const all = (sql, ...args) => db.all(sql, ...args);
  const get = (sql, ...args) => db.all(sql, ...args)[0];
  const run = (sql, ...args) => db.run(sql, ...args);

  function profile(user) {
    const p = get('SELECT * FROM profile WHERE id=?', user.id);
    if (!p) throw fail(404, '이름을 정하고 시작해 주세요.', 'no-profile');
    if (p.email !== user.email) { run('UPDATE profile SET email=?', user.email); p.email = user.email; }
    return p;
  }
  const who = p => ({ id: p.id, email: p.email, name: p.name });
  const homes = () => all('SELECT home_id AS id,name,role FROM homes ORDER BY rowid');
  // 지금 집에서 빠졌으면 내 집(소유)으로, 그것도 없으면 남은 집으로 옮긴다.
  function currentHome(p) {
    if (get('SELECT 1 FROM homes WHERE home_id=?', p.home_id)) return p.home_id;
    const next = get("SELECT home_id FROM homes ORDER BY role='owner' DESC, rowid LIMIT 1");
    if (!next) throw fail(403, '이 집에 접근할 권한이 없어요.');
    run('UPDATE profile SET home_id=?', next.home_id);
    return next.home_id;
  }

  // Firebase로 가입하고 이메일 인증을 마친 뒤 처음 한 번 부른다. 이름으로 내 집을 만든다.
  const account = ({ user, name }) => outcome(async () => {
    if (get('SELECT 1 FROM profile WHERE id=?', user.id)) return { body: { ok: true } };
    const homeId = crypto.randomUUID();
    // 집을 만드는 동안 같은 요청이 또 와도 집이 둘 생기지 않도록 먼저 적어 둔다.
    db.transaction(() => {
      run('INSERT INTO profile VALUES(?,?,?,?)', user.id, user.email, name, homeId);
      run('INSERT INTO homes VALUES(?,?,?)', homeId, `${name}의 집`, 'owner');
    });
    try { unwrap(await home(homeId).create({ homeId, user: { id: user.id, email: user.email, name } })); }
    catch (error) { db.transaction(() => { run('DELETE FROM profile'); run('DELETE FROM homes'); }); throw error; }
    return { status: 201, body: { ok: true } };
  });
  const current = ({ user }) => outcome(() => {
    const p = profile(user);
    return { body: { user: who(p), homeId: currentHome(p), homes: homes() } };
  });
  const select = ({ user, homeId }) => outcome(() => {
    profile(user); const id = z.string().uuid().parse(homeId);
    if (!get('SELECT 1 FROM homes WHERE home_id=?', id)) throw fail(403, '이 집에 접근할 권한이 없어요.');
    run('UPDATE profile SET home_id=?', id);
  });
  const accept = ({ user, token }) => outcome(async () => {
    const p = profile(user), homeId = homeOf(token);
    if (!homeId) throw fail(410, messages.invite);
    const joined = unwrap(await home(homeId).accept({ user: who(p), token }));
    run('INSERT OR REPLACE INTO homes VALUES(?,?,?)', joined.home.id, joined.home.name, joined.role);
    run('UPDATE profile SET home_id=?', joined.home.id);
  });
  // 집 객체가 알려 준다: 그 집에서 역할이 바뀌었거나(role) 빠졌다(null).
  const sync = ({ homeId, role }) => outcome(() => {
    if (role) run('UPDATE homes SET role=? WHERE home_id=?', role, homeId);
    else run('DELETE FROM homes WHERE home_id=?', homeId);
  });
  // 계정 삭제: 속한 집마다 나가게 한다(내 집은 통째로 지워진다). 그다음 내 정보를 지운다.
  const remove = ({ user }) => outcome(async () => {
    const p = profile(user);
    for (const h of homes()) unwrap(await home(h.id).leave({ homeId: h.id, user: who(p) }));
    db.transaction(() => { run('DELETE FROM homes'); run('DELETE FROM profile'); });
  });

  return { account, current, select, accept, sync, remove };
}
