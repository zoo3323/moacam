import { useState, type FormEvent } from 'react';
import { EmailAuthProvider, browserPopupRedirectResolver, deleteUser, reauthenticateWithCredential, reauthenticateWithPopup } from 'firebase/auth';
import { api, ApiError } from '../api';
import { auth, authMessage, closedPopup, google, usesPassword } from '../firebase';
import type { Me } from '../App';
import { roleName } from '../model';
import { Button, ErrorText, Field, KV } from '../ui';

export function Settings({
  me,
  onRefresh,
  onLogout,
  onDeleted,
}: {
  me: Me;
  onRefresh: () => Promise<void>;
  onLogout: () => void;
  /** 계정이 지워져 로그인도 없어졌을 때 불린다. */
  onDeleted: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function deleteAccount(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      // 본인인지 다시 확인해(비밀번호, 구글로만 가입했으면 구글 계정) 새로 로그인한 토큰을 받고,
      // 서버의 집·카메라·기록을 지운 뒤 Firebase 계정을 지운다.
      const user = auth.currentUser;
      if (!user?.email) throw new Error('다시 로그인한 뒤 시도해 주세요.');
      if (usesPassword(user)) await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
      else await reauthenticateWithPopup(user, google, browserPopupRedirectResolver);
      await user.getIdToken(true);
      await api('/account/delete', 'POST', {});
      await deleteUser(user);
      onDeleted();
    } catch (err) {
      if (!closedPopup(err)) setError(err instanceof ApiError ? err.message : authMessage(err));
      setBusy(false);
    }
  }

  const home =
    me.homes.length > 1 ? (
      <select
        aria-label="현재 집"
        value={me.home.id}
        onChange={async (e) => {
          await api('/home/select', 'POST', { homeId: e.target.value });
          await onRefresh();
        }}
      >
        {me.homes.map((h) => (
          <option key={h.id} value={h.id}>
            {h.name}
          </option>
        ))}
      </select>
    ) : (
      me.home.name
    );

  return (
    <div className="page">
      <header className="page-intro">
        <h1>우리 집</h1>
        <p>계정과 연결 환경을 확인해요.</p>
      </header>
      <div className="page-body settings">
        <KV
          rows={[
            ['현재 집', home],
            ['이름', me.user.name],
            ['이메일', me.user.email],
            ['내 역할', roleName[me.role]],
            ['서버 영상 보관', '사용하지 않음'],
            ['외부 연결 지원', me.relayConfigured ? '중계 연결 준비됨' : '일부 네트워크에서는 연결이 제한될 수 있어요.'],
          ]}
        />
        <p className="note">카메라 기기의 전원과 인터넷 연결은 유지해야 해요. PC가 절전 상태가 되거나 브라우저가 닫히면 촬영이 중단돼요.</p>
        <Button onClick={onLogout}>로그아웃</Button>
        <section className="account-delete" id="delete-account" aria-labelledby="delete-account-title">
          <h2 id="delete-account-title">계정 삭제</h2>
          <p className="note">
            계정과 내 집, 등록한 카메라, 가족 초대, 기록이 모두 지워지고 되돌릴 수 없어요. 내 집을 함께 보던 가족도 더는 볼 수 없어요.
          </p>
          {deleting ? (
            <form onSubmit={deleteAccount}>
              {usesPassword(auth.currentUser) ? (
                <Field
                  label="비밀번호"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoFocus
                />
              ) : (
                <p className="note">삭제를 누르면 본인 확인을 위해 구글 계정을 한 번 더 골라요.</p>
              )}
              <ErrorText message={error} />
              <div className="account-delete-actions">
                <Button variant="stop" type="submit" disabled={busy}>
                  계정 삭제
                </Button>
                <Button
                  variant="text"
                  disabled={busy}
                  onClick={() => {
                    setDeleting(false);
                    setPassword('');
                    setError('');
                  }}
                >
                  취소
                </Button>
              </div>
            </form>
          ) : (
            <Button variant="danger" onClick={() => setDeleting(true)}>
              계정 삭제
            </Button>
          )}
        </section>
      </div>
    </div>
  );
}
