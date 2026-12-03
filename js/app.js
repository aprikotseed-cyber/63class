// app.js — 시작점: 모든 기능을 불러오고 자동 로그인 처리
import { state } from './state.js?v=20261203a';
import { auth, db, doc, getDoc, onAuthStateChanged, signOut } from './firebase.js?v=20261203a';
import { enterApp } from './enter.js?v=20261203a';
import { applyLoginBg, applySiteLogoImg } from './site-config.js?v=20261203a';
import { hideLoading } from './ui.js?v=20261203a';
import { isSiteClosed, showClosedGate } from './closure.js?v=20261203a';
import { startVersionCheck } from './version-check.js?v=20261203a';
import './core.js?v=20261203a';
import './level.js?v=20261203a';
import './auth.js?v=20261203a';
import './emoji-picker.js?v=20261203a';
import './shop.js?v=20261203a';
import './nav.js?v=20261203a';
import './realtime.js?v=20261203a';
import './dashboard.js?v=20261203a';
import './students.js?v=20261203a';
import './admin.js?v=20261203a';
import './cards.js?v=20261203a';
import './exchanges.js?v=20261203a';
import './messages.js?v=20261203a';
import './home.js?v=20261203a';
import './attendance.js?v=20261203a';
import './roles.js?v=20261203a';
import './board.js?v=20261203a';
import './role-auction.js?v=20261203a';
import './dungeon.js?v=20261203a';
import './frames.js?v=20261203a';
import './inventory.js?v=20261203a';
import './dungeon-admin.js?v=20261203a';
import './quiz-dungeon.js?v=20261203a';
import './books.js?v=20261203a';
import './titles.js?v=20261203a';
import './avatar.js?v=20261203a';
import './avatar-shop.js?v=20261203a';
import './notice.js?v=20261203a';
import './student-detail.js?v=20261203a';
import './profile.js?v=20261203a';
import './points.js?v=20261203a';
import './checklist.js?v=20261203a';
import './pets.js?v=20261203a';
import './student-view.js?v=20261203a';
import './crowdfunding.js?v=20261203a';
import './backup.js?v=20261203a';
import './cleanup.js?v=20261203a';
import './usage-meter.js?v=20261203a';

// 페이지 로드 시 로그인 화면에도 사이트 설정 반영
(async function initLoginScreen() {
  try {
    const cfgDoc = await getDoc(doc(db, 'config', 'site'));
    const lt = document.getElementById('loginTitle');
    const ll = document.getElementById('loginLogo');
    if (cfgDoc.exists()) {
      const d = cfgDoc.data();
      if (d.title && lt) { lt.textContent = d.title; document.title = d.title; }
      // 로고 이미지 우선, 없으면 이모지
      if (d.logoImg || d.logo) applySiteLogoImg(d.logoImg||'', d.logo||'🏫');
      if (d.loginBg || d.loginBgTeacher) applyLoginBg(d.loginBg||'', d.loginBgTeacher||'');
    }
    if (lt) lt.style.visibility = 'visible';
    if (ll) ll.style.visibility = 'visible';
  } catch(e) {
    const lt = document.getElementById('loginTitle');
    const ll = document.getElementById('loginLogo');
    if (lt) lt.style.visibility = 'visible';
    if (ll) ll.style.visibility = 'visible';
  }
})();

// ===== 자동 로그인 (새로고침 시 유지) =====
onAuthStateChanged(auth, async (user) => {
  // 이미 앱이 표시 중이면 무시
  if (!document.getElementById('appPage').classList.contains('hidden')) {
    hideLoading();
    return;
  }
  if (!user) {
    // 로그인 안 된 상태 → 로그인 화면 표시
    hideLoading();
    document.getElementById('loginPage').classList.remove('hidden');
    return;
  }

  // Firebase Auth 로그인된 경우 자동 복원
  if (user.email === 'teacher@ourclass.kr') {
    state.currentUser = { role: 'teacher', name: '선생님', uid: 'teacher' };
    await enterApp();
    hideLoading();
  } else {
    // 홈페이지 문이 닫혀 있으면 안내 화면만
    if (await isSiteClosed()) {
      hideLoading();
      document.getElementById('loginPage').classList.remove('hidden');
      showClosedGate(user.uid, '');
      return;
    }
    try {
      const sDoc = await getDoc(doc(db, 'students', user.uid));
      if (sDoc.exists()) {
        state.currentUser = { role: 'student', name: sDoc.data().name, uid: user.uid };
        await enterApp();
        hideLoading();
      } else {
        await signOut(auth);
        hideLoading();
        document.getElementById('loginPage').classList.remove('hidden');
      }
    } catch(e) {
      await signOut(auth);
      hideLoading();
      document.getElementById('loginPage').classList.remove('hidden');
    }
  }
});

// 새 버전이 올라오면 켜져 있는 화면도 알아서 새로고침
startVersionCheck();
