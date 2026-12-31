// arcade-modes.js의 규칙 계산 점검 (브라우저 없이): node --test tests/modes.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const store = new Map();
globalThis.window = {};
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
new Function(readFileSync(new URL("../arcade-modes.js", import.meta.url), "utf8"))();
const M = window.KickruArcadeModes;

const kicks = (text, first = "home") => { const s = M.createShootout(first); let n = 0; for (const c of text) { if (s.winner) break; M.recordKick(s, c === "o"); n++; } return { ...s, n }; };

test("승부차기: 따라잡을 수 없으면 바로 끝난다", () => {
  const s = kicks("oxoxoxoxox"); // 홈 3-0이 되는 6번째 킥에서 끝 (상대는 2번 남음)
  assert.equal(s.winner, "home"); assert.equal(s.n, 6);
  assert.equal(kicks("ooooooooo").winner, null); // 5번째 상대 킥이 남아 있다
  assert.equal(kicks("oooooooo" + "ox").winner, "home");
  assert.equal(kicks("oooooooo" + "xo").winner, "away");
});
test("승부차기: 동점이면 서든데스는 양쪽이 같은 수를 찼을 때만 끝난다", () => {
  const even = "oooooooooo";
  assert.equal(kicks(even).winner, null);
  assert.equal(kicks(even + "o").winner, null);
  assert.equal(kicks(even + "ox").winner, "home");
  assert.equal(kicks(even + "ooxo").winner, "away");
  assert.equal(kicks("oxoxoxoxox", "away").winner, "away");
});
test("컵: 우리 팀이 이기면 결승까지 올라가 우승하고, 지면 바로 끝난다", () => {
  for (let i = 0; i < 200; i++) {
    const cup = M.createCup({ name: "우리", strength: 75 }, [{ name: "우리", strength: 80 }, { name: "라이벌", strength: 82 }]);
    assert.equal(cup.teams.length, 8); assert.equal(new Set(cup.teams.map((t) => t.name)).size, 8);
    for (let r = 0; r < 3; r++) {
      const tie = M.currentTie(cup);
      assert.equal(tie.name, M.CUP_ROUNDS[r]); assert.notEqual(tie.opp.name, "우리");
      M.reportTie(cup, 1, 1, { my: 5, opp: 4 });
      assert.equal(cup.bracket.length, 4 >> r); assert.ok(cup.bracket.includes(0));
    }
    assert.equal(cup.status, "won"); assert.equal(M.currentTie(cup), null);
    const lost = M.createCup({ name: "우리", strength: 75 });
    M.reportTie(lost, 1, 1, { my: 2, opp: 4 });
    assert.equal(lost.status, "lost"); assert.ok(!lost.bracket.includes(0));
  }
});
test("컵 저장과 불러오기, 망가진 저장은 무시", () => {
  const cup = M.createCup({ name: "우리", strength: 75 }); M.saveCup(cup);
  assert.deepEqual(M.loadCup(), cup);
  store.set("kickru-arcade-cup", "{깨짐"); assert.equal(M.loadCup(), null);
  store.set("kickru-arcade-cup", '{"teams":[]}'); assert.equal(M.loadCup(), null);
});
test("특성은 같은 선수면 늘 같고, 골키퍼는 골키퍼 특성만", () => {
  for (const n of ["손흥민", "김민재", "이강인"]) assert.equal(M.traitFor(n, "ATT", 88), M.traitFor(n, "ATT", 88));
  assert.equal(M.traitFor("아무개", "GK", 70, true), "cat");
  const rate = (ovr) => { let c = 0; for (let i = 0; i < 2000; i++) if (M.traitFor("선수" + i * 7, "MID", ovr)) c++; return c / 2000; };
  assert.ok(rate(60) > 0.15 && rate(60) < 0.35, String(rate(60))); assert.ok(rate(90) > 0.75, String(rate(90)));
});
test("도전 과제는 난이도별 하나씩, 별로 공을 연다", () => {
  assert.deepEqual(M.pickMissions().map((m) => m.star), [1, 2, 3]);
  store.clear(); assert.equal(M.ball().id, "classic");
  M.setBall("gold"); assert.equal(M.ball().id, "classic"); // 별이 모자라면 기본 공
  M.addStars(50); assert.equal(M.ball().id, "gold");
});
