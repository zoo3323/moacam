import { useState } from 'react';
import type { FormEvent } from 'react';
import { api } from '../api';
import { Button, ErrorText, Field, Logo } from '../ui';

export function Auth({ onDone }: { onDone: () => void }) {
  const [register, setRegister] = useState(false),
    [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [name, setName] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api(register ? '/auth/register' : '/auth/login', 'POST', { email, password, ...(register ? { name } : {}) });
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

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
        <div>
          <h2>{register ? '모아캠 시작하기' : '다시 만나서 반가워요'}</h2>
          <p className="lede">{register ? '계정을 만들면 나만의 집이 준비돼요.' : '내 카메라와 가족을 확인하려면 로그인해 주세요.'}</p>
          <form onSubmit={submit}>
            {register && <Field label="이름" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={30} />}
            <Field label="이메일" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            <Field
              label="비밀번호"
              type="password"
              autoComplete={register ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={12}
              required
              hint="12자 이상 입력해 주세요."
            />
            <ErrorText message={error} />
            <Button variant="primary" type="submit" wide disabled={busy}>
              {busy ? '연결 중…' : register ? '계정 만들기' : '로그인'}
            </Button>
          </form>
          <Button
            variant="text"
            className="auth-switch"
            onClick={() => {
              setRegister(!register);
              setError('');
            }}
          >
            {register ? '이미 계정이 있어요 · 로그인' : '처음이에요 · 계정 만들기'}
          </Button>
        </div>
      </main>
    </div>
  );
}
