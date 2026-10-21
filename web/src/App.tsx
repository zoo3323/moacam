import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api';
import type { Camera } from './api';
import { roleName } from './model';
import { Busy, Button, ErrorText, Logo, Tabs, Tile } from './ui';
import { Auth } from './pages/Auth';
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

type TabId = 'cameras' | 'family' | 'history' | 'settings';

export function App() {
  return location.pathname === '/camera' ? <CapturePage /> : <Home />;
}

function Home() {
  const [me, setMe] = useState<Me | null>(null),
    [loaded, setLoaded] = useState(false),
    [cameras, setCameras] = useState<Camera[]>([]),
    [tab, setTab] = useState<TabId>('cameras'),
    [error, setError] = useState(''),
    [adding, setAdding] = useState(false),
    [selected, setSelected] = useState<Camera | null>(null);
  const invite = useRef(new URLSearchParams(location.hash.slice(1)).get('invite'));

  async function refresh() {
    try {
      const profile = await api<Me>('/me');
      setMe(profile);
      setCameras(await api<Camera[]>('/cameras'));
      setError('');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setMe(null);
      else setError((e as Error).message);
    } finally {
      setLoaded(true);
    }
  }
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 5000);
    return () => clearInterval(timer);
  }, []);

  async function logout() {
    try {
      await api('/auth/logout', 'POST', {});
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

  if (!loaded) return <Busy />;
  if (!me) return <Auth onDone={() => void refresh()} />;

  const manage = ['owner', 'admin'].includes(me.role);
  const tabs: { id: TabId; label: string }[] = [
    { id: 'cameras', label: '카메라' },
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
