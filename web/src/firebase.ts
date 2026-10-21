// Firebase 로그인. 이 값들은 공개용 식별값이다(비밀번호가 아님). 콘솔 > 프로젝트 설정 > 내 앱(웹)에서 가져왔다.
import { initializeApp } from 'firebase/app';
import { browserLocalPersistence, indexedDBLocalPersistence, initializeAuth } from 'firebase/auth';

const config = {
  apiKey: 'AIzaSyAk2PN7-q2ZPhuZlqxIiSBMvaEa-E2aEJY',
  authDomain: 'moacam-45a47.firebaseapp.com',
  projectId: 'moacam-45a47',
  storageBucket: 'moacam-45a47.firebasestorage.app',
  messagingSenderId: '104061644020',
  appId: '1:104061644020:web:265ee0030fb3aa56b2c2a1',
};

// 팝업·리디렉션 로그인을 쓰지 않으므로 그 부품(외부 iframe·스크립트)은 싣지 않는다.
export const auth = initializeAuth(initializeApp(config), { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
// 인증·비밀번호 재설정 메일을 한국어로 보낸다.
auth.languageCode = 'ko';

/** Firebase 오류를 화면에 보일 말로 바꾼다. */
export function authMessage(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  if (['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-login-credentials'].includes(code)) return '이메일 또는 비밀번호를 확인해 주세요.';
  if (code === 'auth/email-already-in-use') return '이미 등록된 이메일이에요. 로그인해 주세요.';
  if (code === 'auth/invalid-email') return '이메일 형식을 확인해 주세요.';
  if (code === 'auth/weak-password') return '비밀번호를 더 길게 만들어 주세요.';
  if (code === 'auth/too-many-requests') return '시도가 너무 많아요. 잠시 후 다시 시도해 주세요.';
  if (code === 'auth/network-request-failed') return '인터넷 연결을 확인해 주세요.';
  if (code === 'auth/requires-recent-login') return '보안을 위해 비밀번호를 한 번 더 입력해 주세요.';
  return (error as Error)?.message && !code ? (error as Error).message : '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.';
}
