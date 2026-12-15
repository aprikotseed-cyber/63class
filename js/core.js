// core.js — 전역 상태·상수, 설정 캐시, 공통 유틸(토스트·모달)
import { state } from './state.js?v=20261215a';
import { collection, db, doc, documentId, getCount, getDoc, getDocs, query, where } from './firebase.js?v=20261215a';

// ===== 전역 상태 =====
// (여러 파일이 함께 쓰는 상태는 state.js 에 있어요)

// ===== 전역 상수 =====
export const RANK_NAMES   = ['D','C','B','A','S','SS','SSS','LEGEND','신화'];
// 능력치 값 → 랭크 인덱스 (0~8). 500 이상은 신화(8), 그 외엔 20단위로 D~LEGEND(0~7)
export function getRankIdx(val) {
  if (val >= 500) return 8;
  return Math.min(7, Math.floor(val / 20));
}
export const GRADE_LABELS = { absolute:'🔱 절대신', special:'✨ 특별', legend:'🌟 전설', epic:'🔥 영웅', rare:'💙 희귀', normal:'⬜ 일반' };
export const GRADE_ORDER  = { normal:0, rare:1, epic:2, legend:3, special:4, absolute:5 };
// ===== Config 캐시 (세션 중 1회만 읽음) =====
let _cfgSite    = null;
// 현재 로그인 학생 데이터 캐시에서 가져오기
export function getMyStudentData() {
  return state.students.find(s => s.id === state.currentUser?.uid) || {};
}
export async function loadTitleDeletedCache() {
  if (!window._cachedTitleDeleted) {
    const snap = await getDocs(collection(db, 'titleDeleted'));
    window._cachedTitleDeleted = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  }
  return window._cachedTitleDeleted;
}
// ===== 칭호·프레임 읽기 절약 =====
// 예전에는 반 전체 칭호/프레임 보관함(titleInventory·frameInventory)을 통째로 읽었어요.
// 보관함은 학생이 칭호·프레임을 얻을 때마다 계속 늘어나서, 로그인·새로고침 한 번에 수백 개씩 읽혔어요.
// 이제는 꼭 필요한 문서만 읽어요. 저장해 둔 값은 window._titleCache 에 두고,
// 칭호를 사거나 주거나 지우면 그 자리에서 window._titleCache = null 로 비워요.
function _tc() { return (window._titleCache ||= { equip: {}, my: null, counts: {} }); }

// 장착 중인 칭호·프레임만 읽기 (보관함 문서 이름은 "학생ID_칭호ID" 예요)
//  → { titleInv: [보관함 문서...], frameMap: { 학생ID: 보관함 문서 } }
export async function loadEquippedInventories(students) {
  const cache = _tc().equip;
  const want = [];
  students.forEach(s => {
    if (s.equippedTitleId) want.push(['titleInventory', `${s.id}_${s.equippedTitleId}`, s.id]);
    if (s.equippedFrameId) want.push(['frameInventory', `${s.id}_${s.equippedFrameId}`, s.id]);
  });
  for (const col of ['titleInventory', 'frameInventory']) {
    const ids = [...new Set(want.filter(w => w[0] === col && !((col + '/' + w[1]) in cache)).map(w => w[1]))];
    for (let i = 0; i < ids.length; i += 30) {
      const chunk = ids.slice(i, i + 30);
      const snap = await getDocs(query(collection(db, col), where(documentId(), 'in', chunk)));
      chunk.forEach(id => { cache[col + '/' + id] = null; });
      snap.docs.forEach(d => { cache[col + '/' + d.id] = { id: d.id, ...d.data() }; });
    }
  }
  // 문서 이름이 규칙과 다른 경우 → 그 학생 보관함만 따로 찾아요
  //  · 아주 옛날 칭호
  //  · 계정 재생성으로 학생 ID가 바뀐 학생 (기록의 studentId만 바뀌고 문서 이름은 옛 ID 그대로)
  for (const [col, id, sid] of want) {
    if (cache[col + '/' + id]) continue;
    const key = (col === 'titleInventory' ? 'legacy/' : 'legacyFrame/') + sid;
    if (!(key in cache)) {
      const snap = await getDocs(query(collection(db, col), where('studentId', '==', sid)));
      cache[key] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    }
  }
  const titleInv = [];
  const frameMap = {};
  want.forEach(([col, id, sid]) => {
    const hit = cache[col + '/' + id];
    if (col === 'frameInventory') {
      const fid = id.slice(sid.length + 1);
      const f = hit || (cache['legacyFrame/' + sid] || []).find(x => x.frameId === fid);
      if (f) frameMap[sid] = f;
      return;
    }
    if (hit) titleInv.push(hit);
    else (cache['legacy/' + sid] || []).forEach(x => titleInv.push(x));
  });
  return { titleInv, frameMap };
}

// 내 칭호 보관함만 읽기
export async function loadMyTitleInventory() {
  const c = _tc();
  const uid = state.currentUser?.uid;
  if (!c.my || c.my.uid !== uid) {
    const snap = await getDocs(query(collection(db, 'titleInventory'), where('studentId', '==', uid)));
    c.my = { uid, list: snap.docs.map(d => ({ id: d.id, ...d.data() })) };
  }
  return c.my.list;
}

// 칭호마다 몇 명이 가졌는지: 보관함을 다 읽지 않고 "개수"만 물어봐요 (칭호 1개당 읽기 1번)
export async function getTitleOwnerCounts(titleIds) {
  const counts = _tc().counts;
  const need = [...new Set(titleIds)].filter(id => id && !(id in counts));
  await Promise.all(need.map(async id => {
    try { counts[id] = await getCount(query(collection(db, 'titleInventory'), where('titleId', '==', id))); }
    catch (e) { counts[id] = 0; }
  }));
  const out = {};
  titleIds.forEach(id => { out[id] = counts[id] || 0; });
  return out;
}
export async function getCfgSite()    { if (!_cfgSite)    { const d = await getDoc(doc(db,'config','site'));    _cfgSite    = d.exists()?d.data():{}; } return _cfgSite; }
export async function getCfgTeacher() { if (!state._cfgTeacher) { const d = await getDoc(doc(db,'config','teacher')); state._cfgTeacher = d.exists()?d.data():{}; } return state._cfgTeacher; }

// 내 교환 신청 목록: 지난 신청은 필요할 때 한 번 읽어 두고(세션 동안 재사용),
// 실시간으로 받는 "대기 중" 신청을 그 위에 덧씌워요.
//  · 기본: 대기·승인(아직 안 쓴 것)만 읽어요 → 상점 구매 개수 계산용
//  · withUsed: 이미 사용한 것까지 (보관함 화면). 사용한 기록은 계속 쌓여서 필요할 때만 따로 읽어요.
export async function getMyExchanges({ withUsed = false } = {}) {
  const uid = state.currentUser?.uid;
  if (!window._myExchangesFull || window._myExchangesFull.uid !== uid) {
    const snap = await getDocs(query(collection(db, 'exchanges'), where('studentId', '==', uid), where('status', 'in', ['pending', 'approved'])));
    window._myExchangesFull = { uid, list: snap.docs.map(d => ({ id: d.id, ...d.data() })), usedLoaded: false };
  }
  const full = window._myExchangesFull;
  if (withUsed && !full.usedLoaded) {
    const snap = await getDocs(query(collection(db, 'exchanges'), where('studentId', '==', uid), where('status', '==', 'used')));
    const have = new Set(full.list.map(e => e.id));
    snap.docs.forEach(d => { if (!have.has(d.id)) full.list.push({ id: d.id, ...d.data() }); });
    full.usedLoaded = true;
  }
  const map = new Map(full.list.map(e => [e.id, e]));
  state.exchanges.filter(e => e.studentId === uid && e.status === 'pending').forEach(e => map.set(e.id, e));
  return [...map.values()];
}

// 내가 방금 바꾼 교환 신청을 저장해 둔 목록에도 바로 반영 (사용·환불 직후 화면이 그대로 남지 않게, 추가 읽기 없음)
//  patch 가 null 이면 목록에서 지워요(환불).
export function patchMyExchange(id, patch) {
  const full = window._myExchangesFull;
  if (!full) return;
  if (patch === null) full.list = full.list.filter(e => e.id !== id);
  else full.list = full.list.map(e => (e.id === id ? { ...e, ...patch } : e));
}

// ===== 유틸 =====
export function showToast(msg, ms = 2500) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}
export function openModal(id) {
  const el = document.getElementById(id);
  el.classList.remove('hidden');
}
window.openModal = openModal;
export function closeModal(id) {
  const el = document.getElementById(id);
  el.style.opacity = '0';
  setTimeout(() => {
    el.style.opacity = '';
    el.classList.add('hidden');
  }, 350);
}
window.closeModal = closeModal;
