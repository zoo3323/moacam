import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ArrowLeft, Plus } from 'lucide-react';
import { api } from '../api';
import type { Camera, Permissions } from '../api';
import type { Me } from '../App';
import { roleName } from '../model';
import { Button, CameraTile, CheckCell, ErrorText, Field, LinkField, Tabs, Tile } from '../ui';

type Grant = { cameraId: string } & Permissions;
type Member = { id: string; name: string; email: string; role: string; grants: Grant[] };

const emptyPermissions: Permissions = { video: false, audio: false, control: false };
const columns = [
  ['video', '영상', '영상 보기'],
  ['audio', '소리', '소리 듣기'],
  ['control', '중지', '촬영 중지'],
] as const;

/** 권한 표: 행은 카메라, 열은 영상·소리·중지. */
function PermissionTable({ cameras, grants, onChange }: { cameras: Camera[]; grants: Grant[]; onChange: (grants: Grant[]) => void }) {
  if (!cameras.length) return <p className="note">카메라를 먼저 연결해 주세요.</p>;
  return (
    <table className="perm">
      <thead>
        <tr>
          <th scope="col">카메라</th>
          {columns.map(([key, head]) => (
            <th scope="col" key={key}>
              {head}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {cameras.map((camera, index) => {
          const grant = grants.find((g) => g.cameraId === camera.id) || { cameraId: camera.id, ...emptyPermissions };
          return (
            <tr key={camera.id}>
              <th scope="row">
                <span className="perm-name">
                  <CameraTile camera={camera} index={index} size="sm" />
                  <span>{camera.name}</span>
                </span>
              </th>
              {columns.map(([key, , what]) => (
                <td key={key}>
                  <CheckCell
                    label={`${camera.name} ${what}`}
                    checked={grant[key]}
                    onChange={(e) => onChange([...grants.filter((g) => g.cameraId !== camera.id), { ...grant, [key]: e.target.checked }])}
                  />
                </td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export function Family({ cameras, me }: { cameras: Camera[]; me: Me }) {
  const [members, setMembers] = useState<Member[]>([]),
    [editing, setEditing] = useState<Member | null>(null),
    [invite, setInvite] = useState(false),
    [email, setEmail] = useState(''),
    [role, setRole] = useState('family'),
    [grants, setGrants] = useState<Grant[]>([]),
    [link, setLink] = useState(''),
    [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [removing, setRemoving] = useState<string | null>(null);

  async function load() {
    setMembers(await api('/members'));
  }
  useEffect(() => {
    void load().catch((e) => setError(e.message));
  }, []);

  function edit(member: Member) {
    setEditing(member);
    setRole(member.role);
    setGrants(member.grants);
    setInvite(false);
    setLink('');
    setError('');
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      if (editing) {
        await api(`/members/${editing.id}`, 'PATCH', { role, grants });
        setEditing(null);
        setNotice('권한을 저장했어요. 기존 시청 연결은 종료됐어요.');
      } else setLink((await api('/invites', 'POST', { email, role, grants, hours: 24 })).url);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function remove(member: Member) {
    try {
      await api(`/members/${member.id}`, 'DELETE');
      setRemoving(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const open = invite || !!editing;

  return (
    <div className="page">
      <header className="page-intro">
        <h1>가족과 권한</h1>
        <p>함께 보되, 필요한 만큼만 허용해요.</p>
        {!open && (
          <Button
            variant="primary"
            onClick={() => {
              setInvite(true);
              setEditing(null);
              setRole('family');
              setGrants([]);
              setLink('');
              setError('');
            }}
          >
            <Plus />
            가족 초대
          </Button>
        )}
      </header>

      <div className="page-body">
        <ErrorText message={error} />
        {notice && !open && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}

        {open ? (
          <section className="editor">
            <Button
              variant="text"
              className="back"
              onClick={() => {
                setInvite(false);
                setEditing(null);
              }}
            >
              <ArrowLeft />
              가족 목록
            </Button>
            <h2>{editing ? `${editing.name}의 접근 범위` : '가족에게 초대 보내기'}</h2>
            <form onSubmit={save}>
              {!editing && (
                <Field
                  label="초대받을 이메일"
                  type="email"
                  value={email}
                  required
                  onChange={(e) => setEmail(e.target.value)}
                  hint="이 이메일로 로그인해야 초대를 수락할 수 있어요."
                />
              )}
              <div className="field">
                <span className="label">역할</span>
                {me.role === 'owner' ? (
                  <Tabs
                    fill
                    label="역할"
                    items={[
                      { id: 'family', label: '가족' },
                      { id: 'admin', label: '관리자' },
                    ]}
                    value={role}
                    onChange={setRole}
                  />
                ) : (
                  <p className="fixed-value">{roleName[role]}</p>
                )}
                <p className="hint">
                  {role === 'family'
                    ? '가족 · 지정한 카메라와 기능만'
                    : '관리자는 모든 카메라를 보고 기기와 가족을 관리할 수 있어요. 다른 관리자 지정은 집 소유자만 가능해요.'}
                </p>
              </div>
              {role === 'family' && <PermissionTable cameras={cameras} grants={grants} onChange={setGrants} />}
              <Button variant="primary" type="submit" disabled={!!link}>
                {editing ? '권한 저장' : '초대 링크 만들기'}
              </Button>
            </form>
            {link && (
              <div className="result">
                <h3>24시간 동안 사용할 수 있는 초대예요.</h3>
                <LinkField label="가족 초대 링크" copyLabel="초대 링크 복사" value={link} />
                <p className="note">가족에게 링크를 전달해 주세요. 수락한 뒤에는 설정한 권한이 유지돼요.</p>
              </div>
            )}
          </section>
        ) : (
          <ul className="items members">
            {members.map((member) => {
              const editable = member.role !== 'owner' && (me.role === 'owner' || member.role === 'family');
              return removing === member.id ? (
                <li className="item asking" key={member.id}>
                  <p>{member.name}님의 가족 접근 권한을 해제할까요?</p>
                  <div className="item-acts">
                    <Button variant="stop" small onClick={() => void remove(member)}>
                      해제
                    </Button>
                    <Button variant="text" small onClick={() => setRemoving(null)}>
                      취소
                    </Button>
                  </div>
                </li>
              ) : (
                <li className="item" key={member.id}>
                  <Tile name={member.name} tone="person" />
                  <div className="item-text">
                    <b>{member.name}</b>
                    <span>{member.email}</span>
                  </div>
                  <span className="role">{roleName[member.role]}</span>
                  {editable && (
                    <div className="item-acts">
                      <Button small onClick={() => edit(member)}>
                        권한 설정
                      </Button>
                      <Button variant="danger" small onClick={() => setRemoving(member.id)}>
                        해제
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
