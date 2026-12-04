// usage-meter.js — 읽기 사용량 기록 (선생님 설정에서 확인)
// 각 화면이 "어디서 문서를 몇 개 읽었는지"(firebase.js 의 window._rl)를 모아
// 하루 한 문서(usageStats/날짜)에 더해 둬요. 몇 분에 한 번, 화면을 닫거나 숨길 때만 저장해요.
// (쓰기는 학생 1명당 하루 수십 번 정도라 한도 2만 번에 비하면 아주 적어요)
import { state } from './state.js?v=20261204c';
import { collection, db, doc, documentId, getDocs, increment, query, setDoc, where } from './firebase.js?v=20261204c';
import { getTodayStr } from './attendance.js?v=20261204c';
import { closeModal, openModal } from './core.js?v=20261204c';
import { escapeHtml } from './board.js?v=20261204c';

const FLUSH_MS = 3 * 60 * 1000;
let _sent = {};        // 이미 저장한 경로별 개수
let _timer = null;
let _flushing = null;
let _loadCounted = false; // 이 화면(접속·새로고침 1번)을 세었는지
let _noIndexSent = false;

// "students/abc (실시간)" → "students·실시간", "config/site" → "config/site"
function keyOf(path) {
  const live = path.includes('(실시간)') ? '·실시간' : path.includes('(개수)') ? '·개수' : '';
  const segs = path.replace(/\s*\(.*\)$/, '').split('/');
  const base = segs[0] === 'config' && segs[1] ? `config/${segs[1].replace(/_.*/, '')}` : segs[0];
  return (base || '?') + live;
}

export async function flushUsage() {
  if (_flushing) return _flushing;
  const user = state.currentUser;
  if (!user) return;
  const cols = {};
  let total = 0;
  for (const [path, n] of Object.entries(window._rl || {})) {
    const d = n - (_sent[path] || 0);
    if (d <= 0) continue;
    const k = keyOf(path);
    cols[k] = (cols[k] || 0) + d;
    total += d;
  }
  if (!total) return;
  const snapshot = { ...window._rl };
  const role = user.role === 'teacher' ? 'teacher' : 'student';
  const who = user.name || user.uid;
  const data = { total: increment(total), [role]: { total: increment(total), cols: {} }, people: { [who]: increment(total) } };
  Object.entries(cols).forEach(([k, v]) => { data[role].cols[k] = increment(v); });
  const countLoad = !_loadCounted;
  if (countLoad) data.loads = { [who]: increment(1) };
  const sendNoIndex = window._histNoIndex && !_noIndexSent;
  if (sendNoIndex) data.historyNoIndex = increment(1);
  _flushing = setDoc(doc(db, 'usageStats', getTodayStr()), data, { merge: true })
    .then(() => { _sent = snapshot; if (countLoad) _loadCounted = true; if (sendNoIndex) _noIndexSent = true; })
    .catch(() => { /* 문이 닫혔거나 연결이 끊기면 다음에 다시 시도 */ })
    .finally(() => { _flushing = null; });
  return _flushing;
}

export function startUsageMeter() {
  if (_timer) return;
  _timer = setInterval(flushUsage, FLUSH_MS);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushUsage(); });
  window.addEventListener('pagehide', () => { flushUsage(); });
}

// ===== 선생님: 읽기 사용량 보기 (최근 7일) =====
window.openUsageStats = async function() {
  const box = document.getElementById('usageStatsContent');
  box.innerHTML = '<div style="text-align:center;padding:20px;color:var(--text-muted);">불러오는 중...</div>';
  openModal('usageStatsModal');
  try {
    const from = new Date(Date.now() - 6 * 86400000);
    const fromStr = `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}-${String(from.getDate()).padStart(2, '0')}`;
    const res = await getDocs(query(collection(db, 'usageStats'), where(documentId(), '>=', fromStr)));
    const snap = { empty: res.empty, docs: res.docs.slice().sort((a, b) => b.id.localeCompare(a.id)) };
    if (snap.empty) { box.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text-muted);">아직 기록이 없어요. 학생들이 접속하면 쌓여요.</div>'; return; }
    const top = (obj, n) => Object.entries(obj || {}).sort((a, b) => b[1] - a[1]).slice(0, n);
    box.innerHTML = snap.docs.map(d => {
      const v = d.data();
      const row = (label, part) => part ? `<div style="margin-top:6px;"><b>${label}</b> ${(part.total || 0).toLocaleString()}개
        <div style="font-size:12px;color:var(--text-muted);line-height:1.7;">${top(part.cols, 6).map(([k, n]) => `${escapeHtml(k)} ${n.toLocaleString()}`).join(' · ')}</div></div>` : '';
      const people = top(v.people, 5).map(([k, n]) => `${escapeHtml(k)} ${n.toLocaleString()}`).join(' · ');
      const loadsTotal = Object.values(v.loads || {}).reduce((a, b) => a + b, 0);
      const loads = top(v.loads, 5).map(([k, n]) => `${escapeHtml(k)} ${n}번`).join(' · ');
      return `<div class="card" style="padding:12px 14px;margin-bottom:10px;">
        <div style="font-weight:800;">${escapeHtml(d.id)} · 총 ${(v.total || 0).toLocaleString()}개 <span style="font-size:12px;color:var(--text-muted);font-weight:400;">(하루 한도 50,000)</span></div>
        ${row('학생 화면', v.student)}${row('선생님 화면', v.teacher)}
        ${people ? `<div style="font-size:12px;color:var(--text-muted);margin-top:6px;">많이 읽은 사람: ${people}</div>` : ''}
        ${loads ? `<div style="font-size:12px;color:var(--text-muted);margin-top:4px;">접속·새로고침 ${loadsTotal}번 (많은 사람: ${loads})</div>` : ''}
        ${v.historyNoIndex ? `<div style="font-size:12px;color:#dc2626;margin-top:4px;font-weight:700;">⚠️ 포인트 내역 색인이 없어서 내역을 통째로 읽고 있어요 (파이어베이스 콘솔에서 history 색인을 만들어 주세요)</div>` : ''}
      </div>`;
    }).join('') + `<div style="font-size:12px;color:var(--text-muted);line-height:1.6;">이 화면에서 센 숫자예요. 파이어베이스 콘솔 숫자와 조금 다를 수 있어요 (보안 규칙 확인 등은 빠져 있어요).</div>`;
  } catch (e) {
    box.innerHTML = `<div style="color:#ef4444;padding:16px;">오류: ${escapeHtml(e.message)}</div>`;
  }
};
window.closeUsageStats = () => closeModal('usageStatsModal');
