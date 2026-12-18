// 경기 화면 자동 점검: 게임 서버를 띄우고 Chrome(화면 없이)으로 점검 장면을 하나씩 돌려 통과/실패를 보여 준다.
// 사용법: node tests/run.mjs [장면이름…]     (예: node tests/run.mjs pass-assist offside)
// 필요: Node 20 이상, Google Chrome. 환경 변수 CHROME 로 Chrome 경로를 바꿀 수 있다. SOFTWARE_GL=1 이면 그래픽카드 없이 돈다.
import { spawn } from "node:child_process";
import { readFileSync, readdirSync, mkdtempSync, rmSync } from "node:fs";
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
const debugPort = 9400 + Math.floor(Math.random() * 300);
const chrome = spawn(CHROME, ["--headless=new", ...gl, "--window-size=1280,720", "--autoplay-policy=no-user-gesture-required",
  `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profileDir}`, "about:blank"], { stdio: "ignore" });

let ws;
for (let i = 0; i < 60 && !ws; i++) {
  try { const list = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json(); ws = new WebSocket(list.find((t) => t.type === "page").webSocketDebuggerUrl); } catch { await sleep(250); }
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
try { rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch {}
console.log(failed ? `\n${failed}개 실패` : "\n모두 통과");
process.exit(failed ? 1 : 0);
