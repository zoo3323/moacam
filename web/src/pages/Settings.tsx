import { api } from '../api';
import type { Me } from '../App';
import { roleName } from '../model';
import { Button, KV } from '../ui';

export function Settings({ me, onRefresh, onLogout }: { me: Me; onRefresh: () => Promise<void>; onLogout: () => void }) {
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
      </div>
    </div>
  );
}
