// 경기 화면 자동 점검: 게임 서버를 띄우고 Chrome(화면 없이)으로 점검 장면을 하나씩 돌려 통과/실패를 보여 준다.
// 사용법: node tests/run.mjs [장면이름…]     (예: node tests/run.mjs pass-assist offside)
// 필요: Node 20 이상, Google Chrome. 환경 변수 CHROME 로 Chrome 경로를 바꿀 수 있다. SOFTWARE_GL=1 이면 그래픽카드 없이 돈다.
import { spawn } from "node:child_process";
import { existsSync, readFileSync, readdirSync, mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const PORT = Number(process.env.KR_TEST_PORT || 3399);
const CHROME = process.env.CHROME || (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe"
  : process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 장면마다 통과 조건 (r = 장면이 돌려준 값)
const CHECKS = {
  "replay-motion": (r) => [!r.errs.length && r.mid < .001 && r.turn < .001 && r.phase < .001 && r.kick && r.touch && r.contact && r.goal,
    `리플레이 위치 오차 ${r.mid.toFixed(4)}m, 방향 오차 ${r.turn.toFixed(4)}rad, 걸음 오차 ${r.phase.toFixed(4)}, 왼발 터치 ${r.touch}, 슛 시점과 회전 ${r.kick}, 킥 접촉 ${r.contact}, 골망과 경기 재개 ${r.goal}`],
  "defense-motion": (r) => [!r.errs.length && r.gloves && r.stance > .02 && r.grip < .035 && r.lift > 1 && r.reach > 1 && r.lowest > .02 && r.slide < .015 && r.gap > .11
    && r.raised > 2 && r.caught > 2.25 && r.drop < .12 && r.landed,
    `양팀 장갑 ${r.gloves}, 준비 자세 발목 ${r.stance.toFixed(3)}m, 장갑–공 간격 오차 ${r.grip.toFixed(3)}m, 다이빙 높이 차이 ${r.lift.toFixed(2)}m·도달 ${r.reach.toFixed(2)}m·발목 최저 ${r.lowest.toFixed(3)}m, 수비 디딤발 이동 ${r.slide.toFixed(3)}m·발 간격 ${r.gap.toFixed(2)}m, 정면 손목 ${r.raised.toFixed(2)}m·포구 ${r.caught.toFixed(2)}m·최대 낙차 ${r.drop.toFixed(3)}m·착지 ${r.landed}`],
  "player-model": (r) => [r.ready === 22 && r.variants === 3 && r.heights >= 5 && r.blink && r.lod && r.ratio < .65 && !r.errs.length,
    `새 인체·피부·헤어 적용 ${r.ready}/22명, 얼굴 ${r.variants}종, 키 ${r.heights}종, 눈 깜빡임 ${r.blink}, 거리별 전환 ${r.lod}, 원거리 피부·헤어·옷 삼각형 ${Math.round(r.ratio*100)}%, 오류 ${r.errs.length}개`],
  "smoke-match": (r) => [r.errs.length === 0, `오류 ${r.errs.length}개, 경기 ${r.min}분 진행, 선수 ${r.players}명`],
  "pass-assist": (r) => [r.pct >= 85, `사용자 패스 성공률 ${r.pct}% (${r.ok}/${r.tries}) — 기준 85% 이상`],
  "dribble-contact": (r) => [r.median <= 0.25 && r.lost === 0, `터치 순간 발목–공 거리 중앙값 ${r.median}m (기준 0.25m 이하), 드리블 중 소유 잃음 ${r.lost}번`],
  "kick-plant": (r) => [!r.errs.length && r.lowest >= .024 && r.slide < 0.01 && r.height < 0.015 && r.gap < 0.025 && r.drift < 0.002 && r.end < 0.02,
    `양발 패스·파워 슛 최대 오차 — 디딤발 이동 ${(100*r.slide).toFixed(2)}cm, 밑창 높이 ${(100*r.height).toFixed(2)}cm, 공 접촉 ${(100*r.gap).toFixed(2)}cm, 정지 시 머리 회전 ${r.drift.toFixed(4)}rad, 달리며 슛 후 최저 발목 높이 ${(100*r.lowest).toFixed(2)}cm, 종료 시 다리 가중치 ${r.end.toFixed(3)}`],
  "stride": (r) => [!r.errs.length && r.drops === 0 && r.samples === 24 && r.slide < .015 && r.height < .015,
    `박자 역전 ${r.drops}회, 양발 착지 ${r.samples}회, 최대 이동 ${(r.slide*100).toFixed(2)}cm, 밑창 높이 오차 ${(r.height*100).toFixed(2)}cm`],
  "foot-slip": (r) => [r.ratio >= 0.85 && r.ratio <= 1.5, `달리기 때 땅에 닿은 발이 뒤로 가는 속도 / 실제 속도 = ${r.ratio} (기준 0.85~1.5)`],
  "offside": (r) => [!!r.event && r.state === "dead", `오프사이드 판정: ${r.event || "없음"}`],
  "fouls": (r) => [r.cards + r.advantages > 0 && r.sentOffAfterTwoYellows, `카드 ${r.cards}장, 어드밴티지 ${r.advantages}번, 경고 두 장이면 퇴장: ${r.sentOffAfterTwoYellows}`],
  "shot-balance": (r) => [r.near.goal >= 30 && r.near.goal <= 68 && r.mid.goal >= 12 && r.mid.goal <= 42 && r.far.goal <= 20 && r.weak.goal <= 25 && r.mid.off >= 6
    && r.near.goal > r.mid.goal && r.mid.goal > r.far.goal && r.dives > 50 && r.wrongDives === 0 && r.curl < 0.7 && !r.pushedIn,
    `구석 슛 득점률 12m ${r.near.goal}% · 20m ${r.mid.goal}%(빗나감·골대 ${r.mid.off}%) · 30m ${r.far.goal}% · 20m 약하게 ${r.weak.goal}% / 다이빙 ${r.dives}번 중 반대 방향 ${r.wrongDives}번 · 감아차기 조준 오차 ${r.curl}m · 공 안은 골키퍼 밀려서 실점 ${r.pushedIn} (기준 30~68% · 12~42%(6% 이상) · 20% 이하 · 25% 이하, 0번, 0.7m 미만, false)`],
  "shootout": (r) => [r.path === "2:-1 > 3:1 > 4:-1 > pens" && r.done && r.clean && r.panel && r.home >= 55 && r.home <= 95 && r.read < r.free && r.noGk < 85 && r.replay,
    `${r.path} · 규칙대로 끝남 ${r.done} · 경기 기록 그대로 ${r.clean} · 평균 ${r.kicks}번 · 우리 성공률 ${r.home}% · 상대 성공률: 방향을 맞히면 ${r.read}%, 아무 쪽이나 ${r.free}%, 골키퍼 퇴장 ${r.noGk}% · 하이라이트 뒤 결과 유지 ${r.replay}`],
  "match-extras": (r) => {
    const pad = Object.values(r.pad).every(Boolean), c = r.cup;
    const cup = c.labels && c.started && c.noRestart && c.round === 1 && c.status === "play" && c.back && r.closed;
    return [r.timed > 0 && r.timed < r.normal * 0.7 && r.energy >= 30 && r.energy <= 70 && r.autoSubs[0] >= 1 && r.autoSubs[1] >= 1 && r.focusStays && r.missions === 3 && r.panel && r.stars && r.rated && r.sub && r.gkCall > r.gkStay + 3 && pad && cup,
      `슛 흔들림 타이밍 ${r.timed}m / 보통 ${r.normal}m · 90분 뒤 체력 ${r.energy} · 자동 교체 ${r.autoSubs.join("/")} · 내 선수 유지 ${r.focusStays} · 도전 과제 ${r.missions}개(별 저장 ${r.stars}, 평점 ${r.rated}) · 직접 교체 ${r.sub} · 골키퍼 ${r.gkStay}→${r.gkCall}m · 게임패드 ${JSON.stringify(r.pad)} · 컵 ${JSON.stringify(c)}`];
  },
  "manager-cup": (r) => [r.skipped || (r.button && r.knockout && r.pending && r.advanced && r.scorer && r.assist && r.tired && r.news && r.apps === 23 && r.league && r.season), r.skipped ? "구단 자료 없음 (건너뜀)" :
    `컵 직접 뛰기 버튼 ${r.button} · 실제 후보 명단 ${r.knockout} · 결과 보관 ${r.pending} · 대진 진행 ${r.advanced} · 득점자 기록 ${r.scorer} · 도움 ${r.assist} · 교체 선수 체력 ${r.tired} · 승부차기 소식 ${r.news} · 출전 ${r.apps}명(기준 23) · 리그 교체·득점 반영 ${r.league} · 시즌 완주 ${r.season}`],
  "practice": (r) => [r.shoot && r.freekick && r.duel && r.back, `슛 ${r.shoot} · 프리킥 ${r.freekick} · 1대1 ${r.duel} · 경기로 돌아가기 ${r.back}`],
  "receive": (r) => [r.cases.every((c) => c.got && c.gain < 1 && c.touchAt < 0.75 && c.reach < 0.55 && c.foot < 0.35),
    "공 받기 " + r.cases.map((c, i) => ["서서", "달려 나가며", "옆 방향키"][i] + (c.got ? "" : "(못 받음)") + " 첫 터치 " + c.touchAt + "m·발–공 " + c.foot + "m·발 뻗음 " + c.reach + "m·끌림 " + c.gain + "m/s").join(" / ")
    + " (기준 첫 터치 0.75m·발–공 0.35m·발 뻗음 0.55m 이하, 끌림 1m/s 미만)"],
  "ball-near-feet": (r) => [r.farPct <= 2 && r.maxFoot <= 1.3 && r.lost === 0, `발–공 거리 0.9m 넘는 프레임 ${r.farPct}% · 가장 멀 때 ${r.maxFoot}m · 잃음 ${r.lost} (기준 2% 이하·1.3m 이하·0)`],
  "arm-swing": (r) => [r.skipped || (r.corr < -0.5 && r.swingDeg >= 40 && r.wristDeg <= 25), r.skipped ? "실사 모형 없음 (건너뜀)" : `달릴 때 오른팔–오른 다리 앞뒤 상관 ${r.corr} (반대로 흔들림) · 팔 흔드는 폭 ${r.swingDeg}° · 서 있을 때 손목 꺾임 ${r.wristDeg}° (기준 상관 −0.5 이하·폭 40° 이상·손목 25° 이하)`],
  "touch-smooth": (r) => [r.touches >= 6 && r.riseP10 >= 0.1 && r.maxRate <= 15 && r.styles.length >= 3,
    `터치 ${r.touches}번 · 시작→닿기 시간(하위 10%) ${r.riseP10}초 · 다리 가중치 바뀌는 빠르기 최대 ${r.maxRate}/초 · 터치 모양 ${r.styles.length}가지(${r.styles.join(", ")}) (기준 0.1초 이상·15/초 이하·3가지 이상)`],
  "fps": (r) => [true, `실사 모형 ${r.skinnedFps}fps · 가볍게 ${r.lightFps}fps (참고용)`],
};

const wanted = process.argv.slice(2);
const scenes = readdirSync(join(here, "scenarios")).filter((f) => f.endsWith(".js")).map((f) => f.replace(/\.js$/, ""))
  .filter((n) => !wanted.length || wanted.includes(n));

const server = spawn(process.execPath, ["server.js"], { cwd: root, env: { ...process.env, PORT: String(PORT) }, stdio: "ignore" });
const gl = process.env.SOFTWARE_GL ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"];
// 점검마다 만든 임시 Chrome 프로필(수십 MB)은 끝나면 지운다 — 쌓이면 디스크가 찬다.
const profileDir = mkdtempSync(join(tmpdir(), "kr-test-"));
// 디버그 포트는 Chrome이 빈 포트를 골라 프로필 폴더에 적는다 → 여러 점검을 동시에 돌려도 서로의 Chrome에 붙지 않는다.
const chrome = spawn(CHROME, ["--headless=new", ...gl, "--window-size=1280,720", "--autoplay-policy=no-user-gesture-required",
  "--remote-debugging-port=0", `--user-data-dir=${profileDir}`, "about:blank"], { stdio: "ignore" });

let ws;
for (let i = 0; i < 60 && !ws; i++) {
  const portFile = join(profileDir, "DevToolsActivePort");
  try { if (!existsSync(portFile)) throw 0; const list = await (await fetch(`http://127.0.0.1:${readFileSync(portFile, "utf8").split("\n")[0].trim()}/json`)).json(); ws = new WebSocket(list.find((t) => t.type === "page").webSocketDebuggerUrl); } catch { await sleep(250); }
}
await new Promise((r) => ws.addEventListener("open", r));
let id = 0; const pending = new Map(); let errors = [];
ws.addEventListener("message", (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  // 앱 첫 화면(_next 번들)의 오류는 경기 화면과 무관하므로 뺀다
  if (m.method === "Runtime.exceptionThrown" && !String(m.params.exceptionDetails.url || "").includes("_next")) errors.push((m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || "").split("\n")[0]);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expr) => {
  const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || "평가 오류");
  return r.result.result.value;
};
await send("Runtime.enable");
await send("Page.enable");
// 점검 모드 켜기: 페이지 스크립트보다 먼저 실행된다 (일반 접속에는 없음)
await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__KR_TEST__ = true;" });

let failed = 0;
for (const name of scenes) {
  errors = [];
  const src = readFileSync(join(here, "scenarios", name + ".js"), "utf8");
  const mode = /\/\/ mode: (\w+)/.exec(src)?.[1] || "player";
  await send("Page.navigate", { url: `http://127.0.0.1:${PORT}/index.html` });
  for (let i = 0; i < 80; i++) { if (await evaluate("!!(window.__KICKRU_ARCADE__ && window.KickruStadium && document.readyState === 'complete')").catch(() => false)) break; await sleep(250); }
  await sleep(1200);
  await evaluate(`window.__KICKRU_ARCADE__.open(${JSON.stringify({ mode, myName: "킥루 블루", oppName: "킥루 레드", competition: "점검 경기", focusName: "손흥민", focusPosition: "ST", focusOvr: 88 })}); true`);
  let line;
  try {
    const r = await evaluate(src);
    if (r && typeof r === "object") r.errs = [...(r.errs || []), ...errors];
    const [ok, msg] = (CHECKS[name] || ((x) => [true, JSON.stringify(x)]))(r);
    if (!ok) failed++;
    line = `${ok ? "✅" : "❌"} ${name.padEnd(16)} ${msg}`;
  } catch (e) {
    failed++;
    line = `❌ ${name.padEnd(16)} 실행 오류: ${String(e.message).split("\n")[0]}`;
  }
  if (errors.length && name !== "smoke-match") line += `  (화면 오류: ${errors[0]})`;
  console.log(line);
}
ws.close(); chrome.kill(); server.kill();
await Promise.race([new Promise((r) => chrome.once("exit", r)), new Promise((r) => setTimeout(r, 3000))]);
// Windows에서 긴 한글 경로에 둔 Chrome 프로필을 동기 삭제할 때 Node가 종료되는 문제를 피한다.
try { await rm(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); }
catch (e) { console.warn(`임시 Chrome 프로필 정리 실패 (${e.code}): ${profileDir}`); }
console.log(failed ? `\n${failed}개 실패` : "\n모두 통과");
process.exit(failed ? 1 : 0);
