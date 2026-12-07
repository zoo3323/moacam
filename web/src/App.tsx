import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import type { User } from 'firebase/auth';
import { api, ApiError } from './api';
import { auth } from './firebase';
import type { Alert, Camera } from './api';
import { AlertFeed, beep } from './ai/feed';
import { Alerts } from './pages/Alerts';
import { roleName } from './model';
import { Busy, Button, ErrorText, Logo, Tabs, Tile } from './ui';
import { Auth, NameStep, Verify, pendingName } from './pages/Auth';
import { Cameras } from './pages/Cameras';
import { Family } from './pages/Family';
import { Audit } from './pages/Audit';
import { Settings } from './pages/Settings';
import { CapturePage } from './pages/CapturePage';

export type Me = {
  user: { id: string; email: string; name: string };
  role: string;
  home: { id: string; name: string };
  homes: { id: string; name: string; role: string }[];
  relayConfigured: boolean;
};

type TabId = 'cameras' | 'alerts' | 'family' | 'history' | 'settings';

export function App() {
  return location.pathname === '/camera' ? <CapturePage /> : <Home />;
}

function Home() {
  const [user, setUser] = useState<User | null | undefined>(undefined),
    [verified, setVerified] = useState(false),
    [needName, setNeedName] = useState(false),
    [me, setMe] = useState<Me | null>(null),
    [loaded, setLoaded] = useState(false),
    [cameras, setCameras] = useState<Camera[]>([]),
    [tab, setTab] = useState<TabId>('cameras'),
    [error, setError] = useState(''),
    [adding, setAdding] = useState(false),
    [selected, setSelected] = useState<Camera | null>(null),
    [alerts, setAlerts] = useState<Alert[]>([]),
    [toast, setToast] = useState<Alert | null>(null);
  const feed = useRef(new AlertFeed()),
    known = useRef(new Set<number>());
  const invite = useRef(new URLSearchParams(location.hash.slice(1)).get('invite'));

  async function refresh(): Promise<void> {
    if (!auth.currentUser?.emailVerified) return;
    try {
      const profile = await api<Me>('/me');
      setMe(profile);
      setNeedName(false);
      setCameras(await api<Camera[]>('/cameras'));
      setError('');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'no-profile') {
        // 가입 직후: 가입할 때 적은 이름으로 내 집을 만든다. 이름이 없으면 묻는다.
        const name = pendingName.get();
        if (name) {
          try {
            await api('/account', 'POST', { name });
            pendingName.clear();
            return refresh();
          } catch {
            /* 아래에서 이름을 다시 묻는다 */
          }
        }
        setMe(null);
        setNeedName(true);
      } else if (e instanceof ApiError && e.status === 401) setMe(null);
      else setError((e as Error).message);
    } finally {
      setLoaded(true);
    }
  }
  useEffect(
    () =>
      onAuthStateChanged(auth, (next) => {
        setUser(next);
        setVerified(!!next?.emailVerified);
        if (next?.emailVerified) void refresh();
        else {
          setMe(null);
          setNeedName(false);
          setLoaded(true);
        }
      }),
    [],
  );
  // 목록은 30초마다, 화면이 보일 때만 새로 받는다(무료 요청 한도를 아끼려고). 화면으로 돌아오면 바로 받는다.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 30000);
    const back = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', back);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', back);
    };
  }, []);

  // AI 안전 알림: 로그인해 있는 동안 소켓을 열어 두고, 새 알림이면 배너·소리·브라우저 알림을 띄운다.
  const homeId = me?.home.id;
  useEffect(() => {
    if (!homeId) return;
    let active = true;
    const merge = (list: Alert[], next: Alert) => [next, ...list.filter((a) => a.id !== next.id)].sort((a, b) => b.time - a.time).slice(0, 50);
    void api<Alert[]>('/alerts')
      .then((list) => {
        if (!active) return;
        list.forEach((a) => known.current.add(a.id));
        setAlerts(list);
      })
      .catch(() => {});
    const f = feed.current;
    f.onAlert = (alert) => {
      const fresh = !known.current.has(alert.id);
      setAlerts((list) => merge(list, alert));
      setToast((current) => (fresh || current?.id === alert.id ? alert : current));
      if (fresh) {
        known.current.add(alert.id);
        beep(alert.level);
        if ('Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible')
          new Notification(`모아캠 · ${alert.label}`, { body: `${alert.cameraName}: ${alert.detail}`, tag: `moacam-${alert.id}` });
        void refresh();
      }
    };
    void f.start();
    return () => {
      active = false;
      f.stop();
    };
  }, [homeId]);

  async function logout() {
    try {
      feed.current.stop();
      await signOut(auth);
      setMe(null);
      setSelected(null);
      setAdding(false);
      setTab('cameras');
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function accept() {
    try {
      await api('/invites/accept', 'POST', { token: invite.current });
      invite.current = null;
      history.replaceState(null, '', '/');
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (user === undefined || !loaded) return <Busy />;
  if (!user) return <Auth />;
  if (!verified)
    return (
      <Verify
        email={user.email || ''}
        onVerified={() => {
          setVerified(true);
          void refresh();
        }}
      />
    );
  if (needName)
    return (
      <NameStep
        onDone={() => {
          setNeedName(false);
          void refresh();
        }}
      />
    );
  if (!me) return error ? <div className="shell-error"><ErrorText message={error} /></div> : <Busy />;

  const manage = ['owner', 'admin'].includes(me.role);
  const tabs: { id: TabId; label: string }[] = [
    { id: 'cameras', label: '카메라' },
    { id: 'alerts', label: `AI 알림${alerts.some((a) => !a.ackAt) ? ` ${alerts.filter((a) => !a.ackAt).length}` : ''}` },
    ...(manage
      ? [
          { id: 'family' as const, label: '가족과 권한' },
          { id: 'history' as const, label: '접속 기록' },
        ]
      : []),
    { id: 'settings', label: '우리 집' },
  ];

  return (
    <div className="shell">
      <header className="masthead">
        <Logo />
        <span className="home-name">{me.home.name}</span>
        <Tabs
          nav
          label="주 메뉴"
          items={tabs}
          value={tab}
          onChange={(id) => {
            setTab(id);
            setSelected(null);
            setAdding(false);
          }}
        />
        <div className="account">
          <Tile name={me.user.name} tone="person" size="xs" />
          <span>
            {me.user.name} · {roleName[me.role]}
          </span>
          <Button variant="text" onClick={() => void logout()}>
            로그아웃
          </Button>
        </div>
      </header>

      {invite.current && (
        <div className="banner">
          <p>
            <b>가족 초대가 도착했어요.</b>
            <span>초대받은 이메일: {me.user.email}</span>
          </p>
          <Button variant="line" small onClick={() => void accept()}>
            초대 수락
          </Button>
        </div>
      )}
      {toast && !toast.ackAt && (
        <div className={`ai-toast ai-toast-${toast.level}`} role="alert">
          <p>
            <b>
              {toast.level === 'critical' ? '긴급 · ' : ''}
              {toast.label} · {toast.cameraName}
            </b>
            <span>{toast.summary || toast.detail}</span>
          </p>
          <div>
            <Button
              small
              variant="primary"
              onClick={() => {
                setTab('alerts');
                setSelected(null);
                setAdding(false);
                setToast(null);
              }}
            >
              알림 보기
            </Button>
            {cameras.some((c) => c.id === toast.cameraId) && (
              <Button
                small
                onClick={() => {
                  setTab('cameras');
                  setSelected(cameras.find((c) => c.id === toast.cameraId) || null);
                  setAdding(false);
                  setToast(null);
                }}
              >
                바로 보기
              </Button>
            )}
            <Button small variant="text" onClick={() => setToast(null)}>
              닫기
            </Button>
          </div>
        </div>
      )}
      {error && (
        <div className="shell-error">
          <ErrorText message={error} />
        </div>
      )}

      <main>
        {tab === 'cameras' && (
          <Cameras
            cameras={cameras}
            manage={manage}
            selected={selected}
            adding={adding}
            onSelect={(camera) => {
              setSelected(camera);
              setAdding(false);
            }}
            onAdd={() => {
              setAdding(true);
              setSelected(null);
            }}
            onList={() => {
              setAdding(false);
              setSelected(null);
            }}
            onRefresh={refresh}
            onError={setError}
          />
        )}
        {tab === 'alerts' && (
          <Alerts
            alerts={alerts}
            onAck={(alert) => {
              setAlerts((list) => list.map((a) => (a.id === alert.id ? alert : a)));
              if (toast?.id === alert.id) setToast(null);
              void refresh();
            }}
          />
        )}
        {tab === 'family' && <Family cameras={cameras} me={me} />}
        {tab === 'history' && <Audit />}
        {tab === 'settings' && (
          <Settings
            me={me}
            onRefresh={refresh}
            onLogout={() => void logout()}
            onDeleted={() => {
              setMe(null);
              setSelected(null);
              setAdding(false);
              setTab('cameras');
            }}
          />
        )}
      </main>
    </div>
  );
}
