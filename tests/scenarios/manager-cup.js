// mode: manager
// 감독 모드: 컵 경기를 직접 뛴 결과가 대진·득점 기록에 그대로 쓰이는지, 리그 직접 플레이의 교체와 득점이 명단에 반영되는지
(async () => {
  const A = window.__KICKRU_ARCADE__, G = window.__KICKRU_MANAGER__, bridge = window.__KICKRU_BRIDGE__;
  A.close();
  if (!G || !bridge?.r6) return { skipped: true };
  // 점검용 커리어가 실제 saves/ 폴더에 저장되지 않게 막는다
  const realFetch = window.fetch;
  window.fetch = (u, ...a) => (/\/api\//.test(String(u?.url || u)) ? Promise.resolve(new Response("{}", { status: 503 })) : realFetch(u, ...a));
  const DT = 1 / 60, out = {};
  const club = bridge.r6.clubs.filter((c) => c.country === "kr" || c.country === "en").sort((a, b) => (b.strength || 0) - (a.strength || 0))[0];
  G.loadCareerState(G.buildNewCareer({ clubId: club.id, managerName: "점검" }));
  // 끝난 것처럼 만들어 결과 화면의 "결과 반영"까지 누른다
  const finish = (setup) => {
    const g = A._testGame(), F = A._testFn();
    g.introT = 0; F.update(DT);
    setup(g, F);
    Object.assign(g, { half: g.pens ? 5 : 2, clock: 90, added: 0 });
    F.finishMatch();
    document.querySelector('[data-panel="apply"]').click();
  };

  // 컵: 첫 컵 라운드까지 진행 → 직접 뛰기 버튼 → 1:1, 승부차기 승
  let s = G.getState(), guard = 0;
  while (!G.nextCupTie(s) && guard++ < 60 && !s.seasonOver) G.playOneRound(s);
  const tie = G.nextCupTie(s);
  G.loadCareerState(s); // 화면을 다시 그린다
  const btn = document.getElementById("gm-cup-direct");
  out.button = !!tie && !!btn && btn.textContent.includes(tie.stage);
  btn?.click();
  let scorerId = null, helperId = null, outId = null;
  const teams = tie.cupObj.teams.length, news = s.news.length;
  finish((g, F) => {
    out.knockout = g.knockout && g.bench.home.length > 0 && g.bench.home.every((b) => b.playerId);
    const striker = g.players.find((p) => p.team === "home" && p.role === "ATT"), inn = g.bench.home.find((b) => b.role !== "GK");
    striker.energy = 30; outId = striker.playerId; scorerId = inn.playerId;
    helperId = g.players.find((p) => p.team === "home" && p.role === "MID").playerId;
    F.substitute(striker, inn);
    g.score.my = g.score.opp = 1;
    g.goals.push({ team: "my", playerId: scorerId, name: inn.name, ownGoal: false, assistId: helperId, minute: 70 });
    g.pens = { my: 5, opp: 4 };
  });
  s = G.getState();
  const p0 = s.squad.find((p) => p.id === scorerId), goals0 = p0.goals, apps0 = p0.apps;
  const helper = s.squad.find((p) => p.id === helperId), assists0 = helper.assists;
  out.tired = s.squad.find((p) => p.id === outId).stamina === 55; // 30에서 나갔다 → 회복 25
  out.pending = tie.cupObj.played?.pens?.my === 5 && !G.nextCupTie(s) && !document.getElementById("gm-cup-direct");
  const cup = s.cup.played ? s.cup : s.continental;
  const league0 = s.squad.reduce((n, p) => n + p.apps, 0);
  G.playOneRound(s);
  out.advanced = cup.teams.length === teams / 2 && cup.teams.includes(s.clubId) && !cup.played;
  out.assist = helper.assists > assists0;
  out.scorer = p0.goals - goals0 >= 1 && p0.apps - apps0 >= 1;
  out.news = s.news.slice(0, s.news.length - news).some((t) => /승부차기 5:4/.test(t));
  out.apps = s.squad.reduce((n, p) => n + p.apps, 0) - league0; // 리그 11명 + 컵 12명

  // 리그: 직접 플레이에서 교체하고 교체 선수가 골을 넣는다
  G.startLiveMatch(s);
  const lm = G.getLiveMatch();
  document.getElementById("gm-live-arcade").click();
  let league = null;
  finish((g, F) => {
    const mid = g.players.find((p) => p.team === "home" && p.role === "MID"), inn = g.bench.home.find((b) => b.role !== "GK");
    league = { outId: mid.playerId, inId: inn.playerId };
    F.substitute(mid, inn);
    g.score.my = 1;
    g.goals.push({ team: "my", playerId: inn.playerId, name: inn.name, ownGoal: false, minute: 80 });
  });
  out.league = lm.subbedOutIds.includes(league.outId) && lm.myLineup.some((p) => p.playerId === league.inId && p.goals === 1) && !G.getLiveMatch();
  // 시즌 끝까지 돌려도 대진이 깨지지 않는지
  guard = 0;
  while (!s.seasonOver && guard++ < 80) G.playOneRound(s);
  out.season = s.seasonOver && !!s.cup.winner;
  window.fetch = realFetch;
  G.exit?.();
  localStorage.clear();
  return out;
})()
