// 서버 값을 화면 문구로 옮기는 곳. 앱(mobile/lib/models.dart)과 같은 말을 쓴다.
import type { Camera } from './api';

export const roleName: Record<string, string> = { owner: '집 소유자', admin: '관리자', family: '가족' };

/** 지금 볼 수 있는 상태: 연결돼 있고 촬영 중이다. */
export const isLive = (camera: Camera) => camera.online && camera.status.capturing === true;
export const canWatch = (camera: Camera) => camera.permissions.video || camera.permissions.audio;
export const kindText = (camera: Camera) => (camera.kind === 'web' ? 'PC · 노트북' : 'Android 폰');
export const stateText = (camera: Camera) => (!camera.online ? '연결 안 됨' : isLive(camera) ? '촬영 중' : '촬영 중지');
export const connectionText = (camera: Camera, now = Date.now()) =>
  camera.online ? '연결됨' : camera.lastSeen ? `마지막 연결 ${ago(camera.lastSeen, now)}` : '첫 연결 대기';

// 기기가 알려 주지 않은 값은 꺼짐이 아니라 모름으로 보여 준다.
export const powerText = (status: Camera['status']) =>
  status.charging === true ? '전원 연결됨' : status.charging === false ? '배터리 사용 중' : '기기에서 확인할 수 없음';
export const microphoneText = (status: Camera['status']) =>
  status.microphone === true ? '사용 중' : status.microphone === false ? '꺼짐' : '확인 전';
export const displayLabel = (camera: Camera) => (camera.kind === 'web' ? '탭 상태' : '화면 상태');
export const displayText = (status: Camera['status']) =>
  ({ visible: '탭 열림', hidden: '탭 숨김', on: '화면 켜짐', off: '화면 꺼짐' } as Record<string, string>)[status.display || ''] ??
  '확인할 수 없음';

export function ago(time: number, now = Date.now()) {
  const minutes = Math.floor((now - time) / 60000);
  if (minutes < 1) return '방금 전';
  if (minutes < 60) return `${minutes}분 전`;
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)}시간 전`;
  return `${Math.floor(minutes / (60 * 24))}일 전`;
}

/** 기록의 시각: 오늘이면 `15:11`, 아니면 `10월 12일 15:11`. */
export function clock(time: number, now = Date.now()) {
  const at = new Date(time);
  const today = new Date(now);
  const hm = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
  return at.toDateString() === today.toDateString() ? hm : `${at.getMonth() + 1}월 ${at.getDate()}일 ${hm}`;
}

const auditLabels: Record<string, string> = {
  'camera.created': '카메라 등록',
  'camera.approved': '기기 연결 승인',
  'camera.deleted': '카메라 해제',
  'camera.stopped': '촬영 중지',
  'camera.viewed': '카메라 시청',
  'camera.ai': 'AI 감지 설정',
  'member.invited': '가족 초대',
  'member.joined': '초대 수락',
  'member.permissions': '접근 권한 변경',
  'member.removed': '가족 접근 해제',
};
export const auditLabel = (event: string) => auditLabels[event] ?? '변경';

/** 이름의 첫 글자(이모지처럼 두 단위로 된 글자도 온전하게). */
export const initial = (name: string) => Array.from(name)[0] ?? '?';
