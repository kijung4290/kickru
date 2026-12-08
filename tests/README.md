# 경기 화면 자동 점검

게임 서버를 띄우고 Chrome을 화면 없이 열어, 점검 장면을 하나씩 돌려 통과/실패를 보여 줍니다.
고친 뒤에 망가진 곳이 없는지 바로 확인할 때 씁니다.

```bash
node tests/run.mjs                 # 전부
node tests/run.mjs offside fouls   # 골라서
SOFTWARE_GL=1 node tests/run.mjs   # 그래픽카드 없는 컴퓨터 (느림)
```

필요: Node 20 이상, Google Chrome (다른 경로면 환경 변수 `CHROME`).
점검 도구가 페이지를 열기 전에 `window.__KR_TEST__`를 켜 두고, 이때만 `window.__KICKRU_ARCADE__._testGame()`·`_testFn()`으로 경기 상태와 내부 동작을 꺼내 볼 수 있습니다 (일반 접속에서는 없음).

| 장면 | 확인하는 것 | 통과 기준 |
|---|---|---|
| `smoke-match` | 2배속 20초 경기 | 화면 오류 0개 |
| `pass-assist` | 사용자 패스(어시스트 패스) 성공률 | 85% 이상 |
| `dribble-contact` | 드리블 터치 순간 발목과 공 거리, 소유 유지 | 중앙값 0.25m 이하, 잃음 0 |
| `foot-slip` | 달릴 때 땅에 닿은 발이 미끄러지지 않는지 | 발 뒤로 가는 속도 / 실제 속도 0.85~1.5 |
| `offside` | 오프사이드 판정 | 깃발 + 간접 프리킥 |
| `fouls` | 카드·어드밴티지, 경고 누적 퇴장 | 모두 나옴 |
| `practice` | 연습 모드 세 가지와 경기로 돌아가기 | 모두 차려짐 |
| `fps` | 화면 속도 (참고용) | 항상 통과 |

장면 파일(`scenarios/*.js`) 첫 줄의 `// mode: manager|player`가 감독/선수 모드를 정합니다.
