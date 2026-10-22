import { useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { browserPopupRedirectResolver, createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut } from 'firebase/auth';
import { api } from '../api';
import { auth, authMessage, closedPopup, google } from '../firebase';
import { Button, ErrorText, Field, Logo } from '../ui';

/** 가입할 때 적은 이름. 이메일 인증을 마친 뒤 서버에 집을 만들 때 쓴다. */
export const pendingName = {
  get: () => { try { return localStorage.getItem('moacam.pendingName') || ''; } catch { return ''; } },
  set: (name: string) => { try { localStorage.setItem('moacam.pendingName', name); } catch { /* 저장 못 하면 다음 단계에서 다시 묻는다 */ } },
  clear: () => { try { localStorage.removeItem('moacam.pendingName'); } catch { /* 무시 */ } },
};

function Layout({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <section className="auth-story">
        <Logo />
        <div className="auth-pitch">
          <h1>
            우리 집을
            <br />
            조금 더 가까이.
          </h1>
          <p>
            남는 폰도, 집에 있는 노트북도.
            <br />
            익숙한 기기로 시작하는 우리 집 카메라.
          </p>
        </div>
        <p className="auth-foot">카메라는 내 계정에 연결하고, 가족에게는 필요한 권한만.</p>
      </section>
      <main className="auth-form">
        <div>{children}</div>
      </main>
    </div>
  );
}

export function Auth() {
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login'),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [name, setName] = useState(''),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, email);
        setNotice('비밀번호를 다시 정하는 메일을 보냈어요. 메일함을 확인해 주세요.');
      } else if (mode === 'register') {
        pendingName.set(name.trim());
        const { user } = await createUserWithEmailAndPassword(auth, email, password);
        await sendEmailVerification(user);
      } else {
        await signInWithEmailAndPassword(auth, email, password);
      }
    } catch (e) {
      setError(authMessage(e));
    } finally {
      setBusy(false);
    }
  }
  // 구글로 로그인한다. 처음이면 구글 계정 이름으로 내 집을 만든다(App이 pendingName을 쓴다).
  async function withGoogle() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { user } = await signInWithPopup(auth, google, browserPopupRedirectResolver);
      const name = user.displayName?.trim().slice(0, 30);
      if (name) pendingName.set(name);
    } catch (e) {
      if (!closedPopup(e)) setError(authMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const switchTo = (next: typeof mode) => {
    setMode(next);
    setError('');
    setNotice('');
  };

  const title = { login: '다시 만나서 반가워요', register: '모아캠 시작하기', reset: '비밀번호 다시 정하기' }[mode];
  const lede = {
    login: '내 카메라와 가족을 확인하려면 로그인해 주세요.',
    register: '계정을 만들면 나만의 집이 준비돼요. 가입한 이메일로 인증 메일이 가요.',
    reset: '가입한 이메일로 비밀번호를 다시 정하는 링크를 보내 드려요.',
  }[mode];
  return (
    <Layout>
      <h2>{title}</h2>
      <p className="lede">{lede}</p>
      <form onSubmit={submit}>
        {mode === 'register' && <Field label="이름" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={30} />}
        <Field label="이메일" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        {mode !== 'reset' && (
          <Field
            label="비밀번호"
            type="password"
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={mode === 'register' ? 12 : undefined}
            required
            hint={mode === 'register' ? '12자 이상 입력해 주세요.' : undefined}
          />
        )}
        <ErrorText message={error} />
        {notice && <p className="note">{notice}</p>}
        <Button variant="primary" type="submit" wide disabled={busy}>
          {busy ? '연결 중…' : { login: '로그인', register: '계정 만들기', reset: '메일 보내기' }[mode]}
        </Button>
      </form>
      {mode !== 'reset' && (
        <Button variant="line" wide className="auth-google" disabled={busy} onClick={() => void withGoogle()}>
          Google 계정으로 계속하기
        </Button>
      )}
      {mode === 'login' && (
        <Button variant="text" className="auth-switch" onClick={() => switchTo('reset')}>
          비밀번호를 잊었어요
        </Button>
      )}
      <Button variant="text" className="auth-switch" onClick={() => switchTo(mode === 'register' ? 'login' : mode === 'reset' ? 'login' : 'register')}>
        {mode === 'login' ? '처음이에요 · 계정 만들기' : '로그인으로 돌아가기'}
      </Button>
    </Layout>
  );
}

/** 가입은 했지만 메일함의 인증 링크를 아직 누르지 않은 상태. */
export function Verify({ email, onVerified }: { email: string; onVerified: () => void }) {
  const [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [busy, setBusy] = useState(false);
  async function check() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await auth.currentUser?.reload();
      if (!auth.currentUser?.emailVerified) {
        setError('아직 인증되지 않았어요. 메일의 링크를 누른 뒤 다시 눌러 주세요.');
        return;
      }
      await auth.currentUser.getIdToken(true);
      onVerified();
    } catch (e) {
      setError(authMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function resend() {
    setError('');
    try {
      if (auth.currentUser) await sendEmailVerification(auth.currentUser);
      setNotice('인증 메일을 다시 보냈어요.');
    } catch (e) {
      setError(authMessage(e));
    }
  }
  return (
    <Layout>
      <h2>메일함을 확인해 주세요</h2>
      <p className="lede">
        <b>{email}</b>(으)로 인증 메일을 보냈어요. 메일의 링크를 누른 뒤 아래 버튼을 눌러 주세요. 메일이 안 보이면 스팸함도 확인해 주세요.
      </p>
      <ErrorText message={error} />
      {notice && <p className="note">{notice}</p>}
      <Button variant="primary" wide disabled={busy} onClick={() => void check()}>
        {busy ? '확인 중…' : '인증했어요'}
      </Button>
      <Button variant="text" className="auth-switch" onClick={() => void resend()}>
        메일 다시 보내기
      </Button>
      <Button variant="text" className="auth-switch" onClick={() => void signOut(auth)}>
        다른 계정으로 로그인
      </Button>
    </Layout>
  );
}

/** 인증까지 마쳤는데 서버에 아직 내 집이 없을 때(가입 직후, 또는 다른 기기에서 가입한 경우). */
export function NameStep({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState(pendingName.get()),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/account', 'POST', { name: name.trim() });
      pendingName.clear();
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Layout>
      <h2>거의 다 됐어요</h2>
      <p className="lede">가족에게 보일 이름을 정하면 나만의 집이 준비돼요.</p>
      <form onSubmit={submit}>
        <Field label="이름" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={30} />
        <ErrorText message={error} />
        <Button variant="primary" type="submit" wide disabled={busy}>
          {busy ? '준비 중…' : '시작하기'}
        </Button>
      </form>
      <Button variant="text" className="auth-switch" onClick={() => void signOut(auth)}>
        다른 계정으로 로그인
      </Button>
    </Layout>
  );
}
