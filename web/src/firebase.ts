// Firebase 로그인. 이 값들은 공개용 식별값이다(비밀번호가 아님). 콘솔 > 프로젝트 설정 > 내 앱(웹)에서 가져왔다.
import { initializeApp } from 'firebase/app';
import { GoogleAuthProvider, browserLocalPersistence, indexedDBLocalPersistence, initializeAuth, type User } from 'firebase/auth';

const config = {
  apiKey: 'AIzaSyAk2PN7-q2ZPhuZlqxIiSBMvaEa-E2aEJY',
  authDomain: 'moacam-45a47.firebaseapp.com',
  projectId: 'moacam-45a47',
  storageBucket: 'moacam-45a47.firebasestorage.app',
  messagingSenderId: '104061644020',
  appId: '1:104061644020:web:265ee0030fb3aa56b2c2a1',
};

// 팝업 로그인 부품(Firebase iframe·구글 스크립트)은 구글로 로그인할 때만 넘겨서(browserPopupRedirectResolver) 그때 싣는다.
export const auth = initializeAuth(initializeApp(config), { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
// 인증·비밀번호 재설정 메일을 한국어로 보낸다.
auth.languageCode = 'ko';

/** 구글 로그인. 늘 계정을 고르게 한다(가족이 같은 PC를 쓸 때 엉뚱한 계정으로 들어가지 않도록). */
export const google = new GoogleAuthProvider();
google.setCustomParameters({ prompt: 'select_account' });

/** 이 계정에 비밀번호가 있는지(구글로만 가입했으면 없다). 계정 삭제 때 무엇으로 본인 확인할지 정한다. */
export const usesPassword = (user: User | null) => !user || user.providerData.some((p) => p.providerId === 'password');

/** 사용자가 구글 로그인 창을 닫았는지. 이때는 오류를 보이지 않는다. */
export const closedPopup = (error: unknown) => ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'].includes((error as { code?: string })?.code || '');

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
  if (code === 'auth/account-exists-with-different-credential') return '이 이메일은 비밀번호로 가입돼 있어요. 이메일과 비밀번호로 로그인해 주세요.';
  if (code === 'auth/popup-blocked') return '로그인 창이 막혔어요. 브라우저에서 팝업을 허용한 뒤 다시 눌러 주세요.';
  if (code === 'auth/user-mismatch') return '처음 로그인한 구글 계정을 골라 주세요.';
  if (code === 'auth/unauthorized-domain' || code === 'auth/operation-not-allowed') return '구글 로그인이 아직 준비되지 않았어요.';
  return (error as Error)?.message && !code ? (error as Error).message : '요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.';
}
