// @ts-check
// NEON BLACKOUT — the language: Korean (the game's own words) or English. Every line the player reads goes through
// tr(): the Korean text is the key, EN its English. The choice is set in the menu's settings (언어 / Language) and kept
// in the browser. A line missing from EN shows in Korean.
//
//   tr('설정')  → '설정' or 'Settings' · lang() → 'ko' | 'en' · setLang('en')
const KEY = 'neon-blackout.lang';

/** @type {Record<string, string>} */
const EN = {
  // the flashback, the time jump
  '정전이 시작된 밤': 'The night the blackout began',
  '등록 안 된 광원. 제거한다.': 'Unregistered light source. Removing.',
  '이 불빛만은 꺼지지 않게 해 줘.': 'Keep this one light from going out.',
  '오랜 시간이 흘렀다.': 'A long time passed.',
  // the places
  '마지막 작업.\n미완료.': 'Last job.\nUnfinished.',
  '어서 오세요. 오늘도—': 'Welcome. As always—',
  '이상 광원. 제거.': 'Abnormal light source. Remove.',
  '근무 종료 신호가 없습니다.': 'No end-of-shift signal received.',
  '여기라면\n꺼지지 않아.': 'Here, it\nwon\'t go out.',
  '등록된 광원.': 'Registered light source.',
  // the chalk on the walls
  '걷기': 'WALK', '점프': 'JUMP', '대시': 'DASH', '메뉴': 'MENU', '주먹': 'PUNCH', '막기': 'GUARD', '꽂기': 'PLUG IN',
  // the menu
  '시작': 'Start', '설정': 'Settings', '이어하기': 'Continue', '새로 시작': 'New game', '계속': 'Resume', '저장하기': 'Save',
  '메인 메뉴': 'Main menu', '전체 소리': 'Master', '음악': 'Music', '효과음': 'Effects', '환경음': 'Ambience', '언어': 'Language',
  '돌아가기': 'Back', '끝': 'THE END', '저장됨': 'Saved', '저장 안 됨': 'Not saved', '불을 켜는 중…': 'Turning the light on...',
};

/** @type {'ko' | 'en'} */
let cur = 'ko';
try { const v = globalThis.localStorage?.getItem(KEY); if (v === 'en' || v === 'ko') cur = v; } catch { /* no storage */ }
/** ?lang=en (or ko) overrides it for this visit: captures, links */
try { const q = new URLSearchParams(globalThis.location?.search ?? '').get('lang'); if (q === 'en' || q === 'ko') cur = q; } catch { /* no location */ }

/** @returns {'ko' | 'en'} */
export function lang() { return cur; }
/** @param {'ko' | 'en'} l */
export function setLang(l) {
  cur = l;
  try { globalThis.localStorage?.setItem(KEY, l); } catch { /* no storage */ }
}
/** the line in the current language @param {string} ko */
export function tr(ko) { return cur === 'en' ? (EN[ko] ?? ko) : ko; }
/** the run's stats line after the ending @param {number} s seconds @param {number} outs */
export function statsLine(s, outs) {
  const m = Math.floor(s / 60), r = s % 60;
  return cur === 'en' ? `Play time ${m}m ${r}s   Went dark ${outs} time${outs === 1 ? '' : 's'}` : `플레이 시간 ${m}분 ${r}초   꺼진 횟수 ${outs}번`;
}
