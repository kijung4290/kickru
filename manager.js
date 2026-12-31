(function () {
  "use strict";

  const STORAGE_KEY = "kickru-manager-save-v1";

  const POS_LIST = ["GK", "CB", "LB", "RB", "CDM", "CM", "CAM", "LW", "RW", "ST"];
  const POS_GROUP = {
    GK: "GK",
    CB: "DEF",
    LB: "DEF",
    RB: "DEF",
    CDM: "MID",
    CM: "MID",
    CAM: "MID",
    LW: "ATT",
    RW: "ATT",
    ST: "ATT",
  };

  const FORMATIONS = {
    "4-3-3": { label: "4-3-3", slots: ["GK", "LB", "CB", "CB", "RB", "CDM", "CM", "CM", "LW", "ST", "RW"] },
    "4-2-3-1": { label: "4-2-3-1", slots: ["GK", "LB", "CB", "CB", "RB", "CDM", "CDM", "CAM", "LW", "RW", "ST"] },
    "4-4-2": { label: "4-4-2", slots: ["GK", "LB", "CB", "CB", "RB", "LW", "CM", "CM", "RW", "ST", "ST"] },
    "3-5-2": { label: "3-5-2", slots: ["GK", "CB", "CB", "CB", "CDM", "CM", "CM", "CAM", "LW", "ST", "ST"] },
    "3-4-3": { label: "3-4-3", slots: ["GK", "CB", "CB", "CB", "CDM", "CM", "LB", "RB", "LW", "ST", "RW"] },
    "5-3-2": { label: "5-3-2", slots: ["GK", "LB", "CB", "CB", "CB", "RB", "CM", "CM", "CAM", "ST", "ST"] },
  };

  // Normalized 2D pitch coords (x: 0.06 -> 0.48 attacking left-to-right, y: 0.1 -> 0.9)
  const FORMATION_COORDS = {
    "4-3-3": [
      [0.06, 0.5],
      [0.21, 0.16], [0.18, 0.38], [0.18, 0.62], [0.21, 0.84],
      [0.31, 0.5], [0.37, 0.3], [0.37, 0.7],
      [0.46, 0.18], [0.48, 0.5], [0.46, 0.82],
    ],
    "4-2-3-1": [
      [0.06, 0.5],
      [0.21, 0.16], [0.18, 0.38], [0.18, 0.62], [0.21, 0.84],
      [0.30, 0.37], [0.30, 0.63],
      [0.40, 0.5], [0.42, 0.18], [0.42, 0.82], [0.48, 0.5],
    ],
    "4-4-2": [
      [0.06, 0.5],
      [0.20, 0.16], [0.18, 0.38], [0.18, 0.62], [0.20, 0.84],
      [0.35, 0.16], [0.33, 0.39], [0.33, 0.61], [0.35, 0.84],
      [0.47, 0.37], [0.47, 0.63],
    ],
    "3-5-2": [
      [0.06, 0.5],
      [0.19, 0.25], [0.18, 0.5], [0.19, 0.75],
      [0.29, 0.5], [0.35, 0.32], [0.35, 0.68], [0.40, 0.5],
      [0.37, 0.14], [0.47, 0.38], [0.47, 0.62],
    ],
    "3-4-3": [
      [0.06, 0.5],
      [0.19, 0.25], [0.18, 0.5], [0.19, 0.75],
      [0.33, 0.37], [0.33, 0.63], [0.35, 0.15], [0.35, 0.85],
      [0.46, 0.18], [0.48, 0.5], [0.46, 0.82],
    ],
    "5-3-2": [
      [0.06, 0.5],
      [0.22, 0.14], [0.18, 0.33], [0.17, 0.5], [0.18, 0.67], [0.22, 0.86],
      [0.33, 0.32], [0.33, 0.68], [0.38, 0.5],
      [0.47, 0.37], [0.47, 0.63],
    ],
  };

  // FM 스타일의 생생한 경기 실황 (대부분 ${name}/… 자리 약양권)
  const COMMENTARY = {
    kickoff: "🔔 주심의 휘슬! 경기가 시작됩니다!",
    finalMinute: "🔔 전체적으로 종료되었습니다.",
    finished: "⏱️ 경기 종료! 최종 스코어 ${homeName} ${hg} : ${ag} ${awayName}",
    myGoal: [
      "⚽ GOAL!! 홈팀이 결정력의 마무리로 문을 열었습니다!",
      "⚽ (${name}) 완벽한 확신의 슈판으로 (${pos}) 스타일의 득점을 만들어 봅니다!",
      "⚽ (${name}) 결정력이 좋아 어느 자손이 말카를 벗어나 봅니다.",
      "⚽ (${name}) 유효한 슈판이 좋아 골키퍼의 어깨에 걸리고 말카를 벗어나 봅니다!",
      "⚽ (${name}) 완벽한 주경을 시행했습니다. (${pos}) 스타일의 득점 고도에 확신이 있네요.",
      "⚽ (${name}) 매치에 자손이 빠지며 유효한 타격이 결정를 만들었습니다!",
      "⚽ (${name}) 집중력 있는 정발 스타일의 득점입니다!",
      "⚽ (${name}) 조용한 통로 전환으로 트컷 스타일의 종료를 시행했습니다!",
      "⚽ (${name}) 완벽한 표식 스타일의 득점! 스타일의 신경을 통하는 다른 시너지들",
      "⚽ (${name}) 감독님 배려로 더 많은 경기에 집중이 가능해졌습니다. 득점의 기횸이 연방 연속이 되고 있습니다.",
    ],
    oppGoal: [
      "🚨 실점! 상대팀 (${name}) 결정력의 완벽한 공격이 승리를 뒤집었습니다!",
      "🚨 (${name}) 완벽한 슈판! (${pos}) 스타일의 득점이 분위기를 바꾸었습니다!",
      "🚨 상대의 압박이 유효한 타격이 확률이 매치에 나타나 봅니다.",
      "🚨 (${name}) 결정력이 좋아 수비진의 공란을 튀고 공격으로 연결되었습니다!",
      "🚨 (${name}) 어느 통합 능력이 뛰어난 자손이 말카를 벗어나 봅니다.",
      "🚨 (${name}) 유효한 타격이 결정를 만들었습니다! 상대팀 전체에 인상적입니다.",
      "🚨 (${name}) 등심의 가속성입니다. 상대팀이 압박을 받으며 득점을 잃어봅니다.",
      "🚨 (${name}) 완벽한 슈판이 수비진의 비스듬한 안정성에 맞아 결정를 만들었습니다.",
      "🚨 (${name}) 중심으로 통합 능력이 뛰어난 자손이 완전한 팀 연결을 만들었습니다.",
    ],
    saved: [
      "🧤 (${name}) 날카로운 유효슈판! 골키퍼가 몸을 날려 선박을 성공적으로 막았습니다!",
      "🧤 (${name}) 변종자리에 있어 어느 샷이 골키퍼가 잡아 말카를 벗어나 봅니다!",
      "🧤 (${name}) 결정력을 보여 득점을 만들어 봅니다. 골키퍼가 말카를 벗어나 봅니다.",
      "🧤 (${name}) 포스트에 있어 어느 샷이 골키퍼가 잡아 말카를 벗어나 봅니다!",
      "🧤 (${name}) 속임수가 되는 슈팍로는 골키퍼가 말카를 벗어나 봅니다.",
    ],
    offTarget: [
      "💨 ${name}의 슈판이 아쉽게 골대를 살짝 벗어납니다.",
      "💨 (${name}) 어느 말카를 벗어나 몸이 날라봅니다.",
      "💨 (${name}) 어느 통합 능력이 좋아 약간의 공격이 말카를 벗어나 봅니다.",
      "💨 (${name}) 완벽한 슈판이 유효한 타격이 말카를 벗어나 봅니다.",
      "💨 (${name}) 어느 말카를 벗어나 어느 팅이 말카를 벗어나 봅니다.",
    ],
    possession: [
      "🔄 (${owner}) 중심으로 ${tacticLabel} 패스 전개가 이어집니다.",
      "🔄 (${owner}) 변로위치 안이 말카를 벗어나 봅니다.",
      "🛡️ 상대 공세를 수비진이 차분하게 차단합니다.",
      "🔄 (${owner}) 중심으로 수비진이 압박해 정렬되는 모습이 보였습니다.",
      "🔄 (${owner}) 중심으로 ${tacticLabel} 정식 경기 전전 공격이 이어집니다.",
    ],
    clear: [
      "🧤 (${name}) 어느 결정력이 감정지업이 발생해 말카를 벗어나 봅니다.",
      "🧤 (${name}) 골키퍼가 양아치 샷을 잡아 말카를 벗어나 봅니다.",
      "🧤 (${name}) 변종자리에 있어 결정력이 좋아 말카를 벗어나 봅니다.",
      "🧤 (${name}) 속임수가 되는 슈팍로는 골키퍼가 말카를 벗어나 봅니다.",
    ],
    dribble: [
      "💨 (${name}) 결정력으로 반복된 공격이 유효한 타격이 말카를 벗어나 봅니다.",
      "💨 (${name}) 중앙에서 결정력으로 구경을 통해 말카를 벗어나 봅니다.",
      "💨 (${name}) 결정력으로 구경을 통해 골키퍼가 말카를 벗어나 봅니다.",
      "💨 (${name}) 완벽한 슈판이 유효한 타격이 말카를 벗어나 봅니다.",
    ],
    help: [
      "🔄 어시스트: (${name}) 완벽한 확신의 슈판이 어느 자손이 말카를 벗어나 봅니다.",
      "🔄 패스 전도 스타일의 (${name}) 결정력이 제작되는 상황입니다.",
    ],
  };

  const ASSISTS = [
    "(${name})의 도움으로 어느 완벽한 마무리가 결정되었습니다.",
    "(${name}) 유효한 타격이 결정를 만들어 봅니다.",
    "(${name}) 트컷 스타일의 완벽한 마무리가 바로 엮입니다.",
    "(${name}) 중심으로 통합 능력이 좋아 득점 결정을 만들어 봅니다.",
  ];

  const CLEAR = [
    "🧤 (${name}) 결정력으로 말카를 벗어나 봅니다.",
    "🧤 (${name}) 결정력이 좋아 어느 샷이 골키퍼가 잡아 말카를 벗어나 봅니다.",
  ];

  const DRIBBLE = [
    "💨 (${name}) 결정력으로 구경을 통해 말카를 벗어나 봅니다.",
    "💨 (${name}) 결정력으로 반복된 공격이 유효한 타격이 말카를 벗어나 봅니다.",
  ];

  const SHOTS = [
    "💨 (${name}) 완벽한 슈판이 유효한 타격이 골대를 벗어나 봅니다.",
    "💨 (${name}) 완벽한 슈판이 어느 말카를 벗어나 몸이 날라봅니다.",
  ];

  const GOAL_BANNERS = {
    my: [
      "⚽ GOAL!! 홈팀이 결정력의 마무리로 문을 열었습니다!",
      "⚽ 홈팀이 완벽한 확신의 슈판으로 (${name}) 선수의 득점으로 승리합니다!",
      "⚽ (${name}) 선수의 득점으로 동점에서 승리합니다!",
      "⚽ (${name}) 선수의 득점으로 완벽한 표식 스타일의 득점이 결정적으로 시행했습니다!",
    ],
    opp: [
      "🚨 실점! 상대팀 (${name}) 선수의 득점으로 승리를 뒤집었습니다!",
      "🚨 상대팀 (${name}) 선수의 완벽한 슈판으로 실점했습니다!",
      "🚨 상대팀 (${name}) 선수의 득점으로 상대의 공세를 차단해 말카를 벗어나 봅니다.",
      "🚨 상대팀 (${name}) 선수의 완벽한 표식 스타일의 득점으로 실점했습니다!",
    ],
  };

  const SHOUTS = {
    demand: { label: "🔥 몰아붙여라", attMod: 3.2, defMod: -0.5, staminaMult: 1.25, msg: "감독이 터치라인에서 강하게 전방 압박과 공격을 주문합니다!" },
    encourage: { label: "👏 격려", attMod: 1.8, defMod: 1.5, staminaMult: 1.0, msg: "감독이 박수를 치며 선수들에게 자신감을 불어넣습니다." },
    calm: { label: "🧘 침착", attMod: 0.4, defMod: 2.8, staminaMult: 0.9, msg: "감독이 흥분한 선수들을 진정시키며 차분한 빌드업을 지시합니다." },
    attackAll: { label: "⚡ 전원공격", attMod: 5.0, defMod: -3.2, staminaMult: 1.3, msg: "감독이 라인을 극단적으로 끌어올리며 총공격을 지시합니다!" },
    parkBus: { label: "🚌 전원수비", attMod: -3.0, defMod: 4.8, staminaMult: 0.85, msg: "감독이 수비 블록을 두텁게 세워 골문을 걸어 잠그입니다!" },
  };

  const subst = (t, o = {}) => String(t).replace(/\$\{(\w+)\}/g, (_, k) => String(o[k] ?? ""));
  const pickText = (arr) => arr[Math.floor(Math.random() * arr.length)];

  const TACTICS = {
    balanced: { label: "균형 전술", desc: "공수 밸런스를 유지하며 안정적으로 경기를 운영합니다." },
    gegenpress: { label: "게겐프레싱", desc: "전방 압박으로 득점 기회↑ (+2.5 공격), 체력 소모가 큽니다." },
    tikitaka: { label: "티키타카", desc: "중원 점유율을 장악해 안정적인 경기력과 패스 지배를 만듭니다." },
    counter: { label: "선수비 후역습", desc: "강팀을 상대로 수비 후 한 방 역습 시 큰 보너스(+3.5)를 얻습니다." },
    wingplay: { label: "측면 윙플레이", desc: "측면 돌파와 크로스로 공격수 득점력을 극대화합니다." },
  };

  const TRAININGS = {
    balanced: { label: "균형 훈련", desc: "전 포지션 능력치를 고르게 육성합니다." },
    attack: { label: "공격 결정력", desc: "공격수·미드필더 성장 보너스" },
    defense: { label: "수비 조직력", desc: "수비수·골키퍼 성장 및 실점 억제" },
    youth: { label: "유망주 집중", desc: "23세 이하 유망주 성장 속도 대폭 증가" },
    recovery: { label: "회복 & 컨디션", desc: "매 경기 후 선수단 체력·사기 회복량 증가" },
  };

  const TRAITS = [
    { id: "tactician", name: "🧠 전술가", desc: "경기 시 팀 전력 +3 OVR 전술 시너지 보너스" },
    { id: "developer", name: "🌱 육성가", desc: "시즌 결산 시 선수단·유망주 성장 속도 +35%" },
    { id: "motivator", name: "🔥 동기부여가", desc: "선수단 사기 유지 및 컵대회/결승전 승률 보너스" },
    { id: "tycoon", name: "💼 경영가", desc: "입장·스폰서 수익 +25% 및 이적료 협상 15% 할인" },
  ];

  const FACILITY_INFO = [
    { key: "stadium", name: "🏟️ 홈 경기장", desc: "홈 승률 보너스 & 매 경기 입장·스폰서 수익 증가" },
    { key: "training", name: "🏋️ 훈련 센터", desc: "시즌 종료 시 전체 선수단 능력치 성장량 증가" },
    { key: "youth", name: "🌱 유스 아카데미", desc: "유스 콜업 선수의 초기 OVR 및 잠재력 상승" },
    { key: "medical", name: "🏥 메디컬 센터", desc: "경기당 체력 소모 감소 및 회복량 증가" },
    { key: "scouting", name: "🔍 스카우팅 네트워크", desc: "이적시장 매물 수준 향상 & 영입 이적료 할인" },
  ];

  const NAME_POOLS = {
    kr: {
      first: ["김", "이", "박", "최", "정", "강", "조", "윤", "장", "임", "한", "오", "서", "신", "권", "황", "안", "송", "홍", "양"],
      last: ["민재", "강인", "흥민", "규성", "재성", "희찬", "승호", "영권", "인범", "태환", "현우", "준호", "지성", "주영", "도훈", "시우", "서준", "하준", "유준", "건우"],
    },
    jp: {
      first: ["사토", "스즈키", "다카하시", "다나카", "와타나베", "이토", "야마모토", "나카무라", "고바야시", "가토", "미토마", "구보", "도안"],
      last: ["겐타", "다케후사", "가오루", "리쓰", "와타루", "다쿠미", "소타", "유토", "하루토", "렌", "아오이", "슈토"],
    },
    en: {
      first: ["Harry", "Jude", "Bukayo", "Phil", "Declan", "Cole", "Trent", "Marcus", "Jack", "Ollie", "Mason", "Luke", "James", "Ben"],
      last: ["Kane", "Bellingham", "Saka", "Foden", "Rice", "Palmer", "Walker", "Rashford", "Grealish", "Watkins", "Mount", "Shaw", "Ward", "White"],
    },
    es: {
      first: ["Carlos", "Pablo", "Lamine", "Pedri", "Gavi", "Dani", "Nico", "Alvaro", "Ferran", "Marco", "Hugo", "Lucas", "Mateo"],
      last: ["Garcia", "Lopez", "Martinez", "Sanchez", "Torres", "Ruiz", "Navarro", "Morata", "Olmo", "Williams", "Gomez", "Diaz"],
    },
    br: {
      first: ["Vinicius", "Rodrygo", "Lucas", "Gabriel", "Bruno", "Matheus", "Joao", "Pedro", "Rafael", "Thiago", "Endrick", "Estevao"],
      last: ["Silva", "Santos", "Oliveira", "Pereira", "Costa", "Almeida", "Lima", "Jesus", "Martinelli", "Guimaraes", "Paqueta"],
    },
    intl: {
      first: ["Luka", "Kevin", "Kylian", "Erling", "Florian", "Jamal", "Victor", "Martin", "Federico", "Rafael", "Theo", "Alessandro", "Nico"],
      last: ["Modric", "De Bruyne", "Mbappe", "Haaland", "Wirtz", "Musiala", "Osimhen", "Odegaard", "Valverde", "Leao", "Hernandez", "Bastoni"],
    },
  };

  let state = null;
  let activeNav = "home"; // home | squad | market | facilities | league | editor
  let setupDraft = {
    teamType: "club", // club | national
    managerName: "박감독",
    nationality: "kr",
    trait: "tactician",
    clubId: "kr-fc-seoul",
    countryFilter: "all",
    clubQuery: "",
  };
  let marketQuery = "";
  let negotiation = null;
  let moveClubQuery = "";
  let moveTeamFilter = "all"; // all | club | national
  let editingPlayerId = null;
  let liveMatch = null;
  let liveRafId = null;
  let liveTickTimer = null;

  let NT_TEAMS = [];
  let NT_TEAM_MAP = {};
  let NT_LEAGUES = [];
  let NT_LEAGUE_MAP = {};
  let _ntReady = false;

  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const randInt = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  function ensureNationalTeams() {
    const r6 = window.__KICKRU_BRIDGE__?.r6;
    if (!r6) return;
    if (_ntReady && NT_TEAMS.length) return;
    const baseNations = [...(r6.nations || r6.countries || [])];
    if (!baseNations.length) return;

    const existingCodes = new Set(baseNations.map((n) => n.code));
    const extraWorldNations = [
      { code: "ma", name: "모로코", flag: "🇲🇦", confederation: "CAF", strength: 71 },
      { code: "sn", name: "세네갈", flag: "🇸🇳", confederation: "CAF", strength: 69 },
      { code: "ng", name: "나이지리아", flag: "🇳🇬", confederation: "CAF", strength: 68 },
      { code: "eg", name: "이집트", flag: "🇪🇬", confederation: "CAF", strength: 67 },
      { code: "ci", name: "코트디부아르", flag: "🇨🇮", confederation: "CAF", strength: 67 },
      { code: "ca", name: "캐나다", flag: "🇨🇦", confederation: "CONCACAF", strength: 66 },
      { code: "nz", name: "뉴질랜드", flag: "🇳🇿", confederation: "OFC", strength: 58 },
    ];
    for (const ex of extraWorldNations) {
      if (!existingCodes.has(ex.code)) baseNations.push(ex);
    }

    NT_TEAMS = [];
    NT_TEAM_MAP = {};
    NT_LEAGUES = [];
    NT_LEAGUE_MAP = {};

    const byConf = { AFC: [], UEFA: [], CONMEBOL: [], GLOBAL: [] };
    for (const n of baseNations) {
      const conf = n.confederation || "FIFA";
      const bucket = conf === "AFC" ? "AFC" : conf === "UEFA" ? "UEFA" : conf === "CONMEBOL" ? "CONMEBOL" : "GLOBAL";
      const str = clamp(Math.round((n.strength || 58) + 14), 52, 93);
      const ntObj = {
        id: "nt-" + n.code,
        name: `${n.name} National Team`,
        localName: `${n.flag || "🌍"} ${n.name} 대표팀`,
        country: n.code,
        confederation: conf,
        flag: n.flag || "🌍",
        strength: str,
        isNational: true,
        league: "",
        nationalLeagueGroup: "nt_" + bucket.toLowerCase(),
      };
      NT_TEAMS.push(ntObj);
      NT_TEAM_MAP[ntObj.id] = ntObj;
      byConf[bucket].push(ntObj);
    }

    const addLeague = (id, name, group, tier, list) => {
      if (!list.length) return;
      const lg = { id, name, country: group, tier, isNationalLeague: true, clubIds: list.map((t) => t.id) };
      for (const t of list) t.league = id;
      NT_LEAGUES.push(lg);
      NT_LEAGUE_MAP[id] = lg;
    };

    const afc = [...byConf.AFC].sort((a, b) => b.strength - a.strength);
    const afcSplit = Math.min(12, Math.max(6, Math.ceil(afc.length / 2)));
    addLeague("nt.afc.1", "🌏 AFC 네이션스리그 A · 월드컵 최종예선", "nt_afc", 1, afc.slice(0, afcSplit));
    addLeague("nt.afc.2", "🌏 AFC 네이션스리그 B · 아시안 예선", "nt_afc", 2, afc.slice(afcSplit));

    const uefa = [...byConf.UEFA].sort((a, b) => b.strength - a.strength);
    addLeague("nt.uefa.1", "🇪🇺 UEFA 네이션스리그 A (최상위)", "nt_uefa", 1, uefa.slice(0, 16));
    addLeague("nt.uefa.2", "🇪🇺 UEFA 네이션스리그 B", "nt_uefa", 2, uefa.slice(16, 34));
    addLeague("nt.uefa.3", "🇪🇺 UEFA 네이션스리그 C", "nt_uefa", 3, uefa.slice(34));

    const conmebol = [...byConf.CONMEBOL].sort((a, b) => b.strength - a.strength);
    addLeague("nt.conmebol.1", "🌎 CONMEBOL 남미 풀리그 예선", "nt_conmebol", 1, conmebol);

    const global = [...byConf.GLOBAL].sort((a, b) => b.strength - a.strength);
    addLeague("nt.global.1", "🌍 인터컨티넨탈 네이션스리그 (아프리카·북중미)", "nt_global", 1, global);

    NT_TEAMS.sort((a, b) => (a.country === "kr" ? -1 : b.country === "kr" ? 1 : b.strength - a.strength));
    _ntReady = true;
  }

  function getClub(id) {
    ensureNationalTeams();
    return NT_TEAM_MAP[id] || window.__KICKRU_BRIDGE__?.r6?.clubMap?.[id] || null;
  }

  function getLeague(id) {
    ensureNationalTeams();
    return NT_LEAGUE_MAP[id] || window.__KICKRU_BRIDGE__?.r6?.leagueMap?.[id] || null;
  }

  function getAllLeagues() {
    ensureNationalTeams();
    return [...NT_LEAGUES, ...(window.__KICKRU_BRIDGE__?.r6?.leagues || [])];
  }

  function getAllClubs(kind = "all") {
    ensureNationalTeams();
    const realClubs = window.__KICKRU_BRIDGE__?.r6?.clubs || [];
    if (kind === "national") return NT_TEAMS;
    if (kind === "club") return realClubs;
    return [...NT_TEAMS, ...realClubs];
  }

  function getBridge() {
    const b = window.__KICKRU_BRIDGE__ || null;
    if (b?.r6) ensureNationalTeams();
    return b;
  }

  function formatMoney(krw) {
    const v = Math.round(Number(krw) || 0);
    const abs = Math.abs(v);
    const sign = v < 0 ? "-" : "";
    if (abs >= 1e12) return `${sign}${(abs / 1e12).toFixed(2)}조 원`;
    if (abs >= 1e8) return `${sign}${(abs / 1e8).toFixed(1)}억 원`;
    if (abs >= 1e4) return `${sign}${Math.round(abs / 1e4).toLocaleString("ko-KR")}만 원`;
    return `${sign}${abs.toLocaleString("ko-KR")}원`;
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showToast(msg) {
    let el = document.getElementById("gm-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "gm-toast";
      el.className = "gm-toast";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add("is-show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("is-show"), 2600);
  }

  function clubLogoHtml(clubId, small = false) {
    const club = getClub(clubId);
    const cls = small ? "gm-logo-sm" : "gm-logo-box";
    if (club?.isNational) {
      const fs = small ? 15 : 26;
      return `<span class="${cls}" style="font-size:${fs}px;line-height:1;">${escapeHtml(club.flag || "🌍")}</span>`;
    }
    const label = club?.localName || clubId || "FC";
    const initials = (club?.name || label)
      .replace(/\b(FC|CF|SC|AC)\b/g, "")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase();
    const size = small ? 20 : 44;
    const base = window.__KICKRU_BASE__ || "/";
    const idEnc = escapeHtml(clubId);
    return `<span class="${cls}"><img src="${base}club-logos/${idEnc}.png" width="${size}" height="${size}" alt="" data-fb-initials="${escapeHtml(initials || "FC")}" data-club-id="${idEnc}" onerror="if(!this.dataset.r){this.dataset.r='1';this.referrerPolicy='no-referrer';this.src='https://kickru.com/club-logos/'+this.dataset.clubId+'.png';}else{this.replaceWith(document.createTextNode(this.dataset.fbInitials||'FC'));}" /></span>`;
  }

  function genName(country) {
    const pool =
      country === "kr"
        ? NAME_POOLS.kr
        : country === "jp"
        ? NAME_POOLS.jp
        : ["en", "sco", "us", "au"].includes(country)
        ? NAME_POOLS.en
        : ["es", "ar", "mx", "co", "cl", "uy"].includes(country)
        ? NAME_POOLS.es
        : ["br", "pt"].includes(country)
        ? NAME_POOLS.br
        : NAME_POOLS.intl;
    if (country === "kr") return pick(pool.first) + pick(pool.last);
    return `${pick(pool.first)} ${pick(pool.last)}`;
  }

  function estimatePlayerValue(ovr, age, pot) {
    const base = Math.pow(Math.max(1, ovr - 40), 2.35) * 3500000;
    const ageMult = age <= 21 ? 1.45 : age <= 25 ? 1.25 : age <= 28 ? 1.0 : age <= 31 ? 0.65 : 0.3;
    const potBonus = pot > ovr ? 1 + (pot - ovr) * 0.04 : 1;
    return Math.max(50000000, Math.round((base * ageMult * potBonus) / 10000000) * 10000000);
  }

  function estimatePlayerWage(ovr) {
    return Math.max(20000000, Math.round((Math.pow(Math.max(1, ovr - 42), 2.15) * 140000) / 1000000) * 1000000);
  }

  function makePlayer(pos, baseStrength, country, opts = {}) {
    const age = opts.age ?? randInt(17, 32);
    const ovr = clamp(opts.ovr ?? baseStrength + randInt(-5, 5), 42, 99);
    const pot = clamp(opts.pot ?? Math.max(ovr, age <= 22 ? ovr + randInt(4, 18) : ovr + randInt(0, 5)), ovr, 99);
    const nat = opts.nationality || (opts.forceNationality || Math.random() < 0.72 ? country : pick(["kr", "jp", "en", "es", "br", "fr", "de", "it", "ar", "pt"]));
    return {
      id: "p_" + Math.random().toString(36).slice(2, 10) + "_" + Date.now().toString(36),
      name: opts.name || genName(nat),
      pos,
      age,
      ovr,
      pot,
      nationality: nat,
      stamina: 100,
      morale: 85,
      contract: opts.contract ?? randInt(2, 5),
      wage: opts.wage ?? estimatePlayerWage(ovr),
      value: opts.value ?? estimatePlayerValue(ovr, age, pot),
      starter: !!opts.starter,
      goals: 0,
      assists: 0,
      apps: 0,
      ratingSum: 0,
    };
  }

  function generateSquadForClub(club) {
    const s = club.strength || 65;
    const template = [
      "GK", "GK",
      "LB", "LB", "CB", "CB", "CB", "CB", "RB", "RB",
      "CDM", "CDM", "CM", "CM", "CM", "CAM",
      "LW", "LW", "RW", "ST", "ST",
    ];
    const squad = template.map((pos, idx) =>
      makePlayer(pos, s, club.country, {
        age: idx % 5 === 0 ? randInt(18, 21) : randInt(21, 32),
        ovr: clamp(s + (idx % 3 === 0 ? randInt(-1, 5) : randInt(-6, 2)), 45, 95),
        forceNationality: !!club.isNational,
      })
    );
    autoPickStarters(squad, "4-3-3");
    return squad;
  }

  function autoPickStarters(squad, formationKey) {
    const slots = (FORMATIONS[formationKey] || FORMATIONS["4-3-3"]).slots;
    for (const p of squad) p.starter = false;
    const used = new Set();

    // First pass: exact position match
    for (const slot of slots) {
      let best = null;
      let bestScore = -999;
      for (const p of squad) {
        if (used.has(p.id)) continue;
        if (p.pos !== slot) continue;
        const score = p.ovr * (0.6 + 0.4 * (p.stamina / 100));
        if (score > bestScore) {
          bestScore = score;
          best = p;
        }
      }
      if (best) {
        best.starter = true;
        used.add(best.id);
      }
    }

    // Second pass: group match or best available for unfilled slots
    const remainingSlotsCount = slots.length - used.size;
    for (let i = 0; i < remainingSlotsCount; i++) {
      let best = null;
      let bestScore = -999;
      for (const p of squad) {
        if (used.has(p.id)) continue;
        const score = p.ovr * (0.6 + 0.4 * (p.stamina / 100));
        if (score > bestScore) {
          bestScore = score;
          best = p;
        }
      }
      if (best) {
        best.starter = true;
        used.add(best.id);
      }
    }
  }

  function generateSchedule(teamIds) {
    const list = [...teamIds];
    if (list.length % 2 === 1) list.push(null); // BYE slot for odd number of teams
    const n = list.length;
    const firstHalf = [];
    const arr = [...list];
    for (let r = 0; r < n - 1; r++) {
      const round = [];
      for (let i = 0; i < n / 2; i++) {
        const t1 = arr[i];
        const t2 = arr[n - 1 - i];
        if (t1 && t2) {
          round.push(r % 2 === 0 ? { home: t1, away: t2 } : { home: t2, away: t1 });
        }
      }
      firstHalf.push(round);
      arr.splice(1, 0, arr.pop());
    }
    const secondHalf = firstHalf.map((round) => round.map((m) => ({ home: m.away, away: m.home })));
    return [...firstHalf, ...secondHalf];
  }

  function createEmptyTable(teamIds) {
    return teamIds.map((id) => ({
      clubId: id,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      gf: 0,
      ga: 0,
      points: 0,
    }));
  }

  function sortTable(table) {
    return [...table].sort(
      (a, b) => b.points - a.points || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || a.clubId.localeCompare(b.clubId)
    );
  }

  function computeTeamStats(mgrState) {
    const starters = mgrState.squad.filter((p) => p.starter);
    const active = starters.length ? starters : mgrState.squad.slice(0, 11);
    const slots = (FORMATIONS[mgrState.formation] || FORMATIONS["4-3-3"]).slots;

    // Count slot match quality
    const slotCopy = [...slots];
    let fitSum = 0;
    for (const p of active) {
      const exactIdx = slotCopy.indexOf(p.pos);
      if (exactIdx >= 0) {
        slotCopy.splice(exactIdx, 1);
        fitSum += 1;
      } else {
        const grpIdx = slotCopy.findIndex((s) => POS_GROUP[s] === POS_GROUP[p.pos]);
        if (grpIdx >= 0) {
          slotCopy.splice(grpIdx, 1);
          fitSum += 0.94;
        } else {
          fitSum += 0.85;
        }
      }
    }
    const avgFit = active.length ? fitSum / active.length : 1;
    const rawOvr = active.reduce((acc, p) => acc + (p.ovr + ((p.morale ?? 85) - 85) * 0.05) * (0.75 + 0.25 * (p.stamina / 100)), 0) / Math.max(1, active.length);
    const traitBonus = mgrState.manager.trait === "tactician" ? 3 : 0;
    const moraleBonus = (mgrState.teamMorale - 70) * 0.05;
    const totalOvr = Math.round((rawOvr * avgFit + traitBonus + moraleBonus) * 10) / 10;

    const byGroup = (grp) => {
      const grpPlayers = active.filter((p) => POS_GROUP[p.pos] === grp);
      if (!grpPlayers.length) return Math.round(rawOvr - 4);
      return Math.round(grpPlayers.reduce((a, b) => a + b.ovr, 0) / grpPlayers.length);
    };

    return {
      total: Math.round(totalOvr),
      att: byGroup("ATT"),
      mid: byGroup("MID"),
      def: byGroup("DEF"),
      gk: byGroup("GK"),
      startersCount: starters.length,
    };
  }

  const SQUAD_LIMIT = 25;

  // ── Transfer market realism ─────────────────────────────────────────
  // Season is split into a summer and a winter window. Outside the window
  // selling clubs demand a premium and players are less willing to move.
  function getTransferWindow(s) {
    const total = Math.max(1, s.schedule?.length || 38);
    const mid = Math.floor(total / 2);
    if (s.round <= 3) {
      return { open: true, label: "여름 이적시장", detail: `개막 초반 (${s.round + 1}R)`, premium: 1 };
    }
    if (s.round >= mid - 2 && s.round <= mid + 1) {
      return { open: true, label: "겨울 이적시장", detail: `${mid}R 전후`, premium: 1 };
    }
    const untilOpen = s.round < mid ? mid - 2 - s.round : total - s.round + 1;
    return {
      open: false,
      label: "이적시장 마감",
      detail: `${Math.max(1, untilOpen)}라운드 후 재개`,
      premium: 1.18,
    };
  }

  function clubAttractionScore(s) {
    const club = getClub(s.clubId);
    if (!club) return 60;
    if (s.isNational) return 96;
    const league = getLeague(s.leagueId);
    const tier = league?.tier || 4;
    const fac = s.facilities || {};
    const facAvg =
      ["stadium", "training", "youth", "medical", "scouting"].reduce((a, k) => a + (fac[k] || 1), 0) / 5;
    let score = (club.strength || 65) + 8;
    score += [15, 8, 2, -5][clamp(tier - 1, 0, 3)];
    score += (facAvg - 4) * 2.2;
    score += (s.boardTrust - 70) * 0.12;
    score += (s.fanSupport - 70) * 0.08;
    score += Math.min(8, (s.trophies?.length || 0) * 1.6);
    if (s.manager?.trait === "motivator") score += 3;
    if (s.manager?.trait === "tycoon") score += 2;
    if (s.manager?.trait === "developer") score += 1;
    return clamp(Math.round(score), 25, 99);
  }

  function getWageBudget(s) {
    const club = getClub(s.clubId);
    if (s.isNational) return 50000000000;
    const base = Math.max(
      1500000000,
      Math.pow(Math.max(10, (club?.strength || 60) - 35), 2.5) * 4000000
    );
    return Math.round(base * 0.7);
  }

  function contractPriceMult(contract) {
    if (contract <= 0) return 0.35;
    if (contract === 1) return 0.62;
    if (contract === 2) return 0.9;
    if (contract === 3) return 1;
    return 1.08;
  }

  function attachMarketTerms(s, p, opts = {}) {
    const win = getTransferWindow(s);
    const isFree = !!opts.isFree;
    const sellerStrength = opts.sellerStrength ?? p.ovr;
    const attraction = clubAttractionScore(s);
    const keyGap = p.ovr - sellerStrength;
    const isKey = !isFree && (keyGap >= 1 || p.ovr >= 82);
    const potGap = Math.max(0, p.pot - p.ovr);

    let mult = 1;
    mult *= isKey ? 1.34 : 0.92;
    mult *= contractPriceMult(p.contract);
    mult *= p.age <= 20 ? 1.16 : p.age <= 23 ? 1.08 : p.age <= 28 ? 1 : p.age <= 31 ? 0.78 : 0.55;
    if (potGap >= 10) mult *= 1.15;
    else if (potGap >= 5) mult *= 1.06;
    mult *= sellerStrength >= 84 ? 1.12 : sellerStrength <= 62 ? 0.9 : 1;
    mult *= 0.94 + Math.random() * 0.12;
    if (!win.open) mult *= win.premium;

    const scoutLv = s.facilities?.scouting || 1;
    const negDiscount = 1 - (scoutLv - 1) * 0.03 - (s.manager?.trait === "tycoon" ? 0.15 : 0);
    const asking = isFree
      ? 0
      : Math.max(
          50000000,
          Math.round((p.value * mult * Math.max(0.55, negDiscount)) / 5000000) * 5000000
        );

    const rawWage = estimatePlayerWage(p.ovr);
    const ageWage = p.age <= 23 ? 0.92 : p.age >= 30 ? 1.12 : 1;
    const faWage = isFree ? 1.08 : 1;
    const demand = Math.max(
      20000000,
      Math.round((rawWage * ageWage * faWage * (0.95 + Math.random() * 0.16)) / 1000000) * 1000000
    );
    const agentFee = isFree
      ? Math.round(demand * 0.35)
      : Math.round(asking * (0.05 + Math.random() * 0.05));

    p.askingPrice = asking;
    p.price = asking;
    p.isFreeAgent = isFree;
    p.fromClub = opts.fromClub || p.fromClub || "자유계약 (FA)";
    p.fromClubId = opts.fromClubId || null;
    p.sellerStrength = sellerStrength;
    p.wageDemand = demand;
    p.agentFee = agentFee;
    p.interest = clamp(Math.round(attraction + randInt(-8, 8)), 20, 96);
    p.ambition = Math.random();
    p.moneyMotivation = Math.random();
    p.loyalty = Math.random();
    p.minAccept = isFree ? 0 : Math.round(asking * (isKey ? 0.84 : 0.76));
    p.sellerStance = isFree
      ? "자유계약 · 이적료 없음"
      : !win.open
      ? "시장 마감 · 프리미엄 요구"
      : isKey
      ? "핵심 선수 · 높은 이적료 요구"
      : p.contract <= 1
      ? "계약 1년 남음 · 매각 가능"
      : "적정 제안 시 협상 가능";

    p.rivalClub = null;
    if (!isFree && Math.random() < clamp(0.12 + (p.ovr - 70) * 0.02, 0.12, 0.45)) {
      const pool = (opts.clubPool || getBridge()?.r6?.clubs || []).filter(
        (c) => c.id !== s.clubId && c.id !== p.fromClubId && !c.isNational
      );
      if (pool.length) p.rivalClub = pick(pool).localName;
    }
    return p;
  }

  function computeTransferInterest(p, s, offer) {
    const win = getTransferWindow(s);
    const demand = p.wageDemand || estimatePlayerWage(p.ovr);
    const attraction = clubAttractionScore(s);
    let score = 30 + (attraction - 62) * 1.05;

    const ratio = (offer.wage || 0) / Math.max(1, demand);
    const moneyWeight = 0.9 + (p.moneyMotivation || 0.5) * 0.5 + (p.age >= 30 ? 0.25 : 0);
    score += clamp((ratio - 1) * 100 * moneyWeight, -42, 38);

    const roleAdj = offer.role === "starter" ? 12 : offer.role === "rotation" ? 1 : -15;
    score += p.age >= 30 ? roleAdj * 0.55 : roleAdj;

    const group = POS_GROUP[p.pos];
    const rivalsAtPos = s.squad.filter(
      (x) => POS_GROUP[x.pos] === group && x.ovr >= p.ovr - 3
    ).length;
    score -= Math.min(12, rivalsAtPos * 2.5) * (offer.role === "starter" ? 0.35 : 1);

    const potGap = Math.max(0, p.pot - p.ovr);
    const ambition = p.ambition ?? 0.5;
    if (potGap >= 8 && attraction < 72) score -= 6 + ambition * 10;
    if (attraction >= 84) score += 5 + ambition * 4;
    if (p.age <= 21) score += 4;
    if (p.nationality === getClub(s.clubId)?.country) score += 7;
    if (offer.years >= 4) score += 3;
    if (offer.years <= 1) score -= 7;
    score += clamp(((offer.bonus || 0) / Math.max(1, demand)) * 9, 0, 12);
    if (!win.open) score -= 7;
    if (offer.role === "starter") score += 2;
    return clamp(Math.round(score), 1, 99);
  }

  function transferInterestReasons(p, s, offer) {
    const reasons = [];
    const demand = p.wageDemand || estimatePlayerWage(p.ovr);
    const attraction = clubAttractionScore(s);
    if ((offer.wage || 0) < demand * 0.95) {
      reasons.push(`주급이 요구액(${formatMoney(demand)})보다 낮습니다`);
    }
    if (offer.role === "backup") reasons.push("백업 역할로는 이적을 원하지 않습니다");
    if (offer.years <= 1) reasons.push("1년 단기 계약은 불안정합니다");
    if (p.pot - p.ovr >= 8 && attraction < 72) reasons.push("더 큰 무대에서 성장하고 싶어 합니다");
    if (!getTransferWindow(s).open) reasons.push("시즌 중 이적에 부담을 느낍니다");
    if (
      offer.role === "rotation" &&
      s.squad.filter((x) => x.starter && POS_GROUP[x.pos] === POS_GROUP[p.pos]).length >= 2
    ) {
      reasons.push("주전 경쟁에서 밀릴 수 있다고 봅니다");
    }
    return reasons;
  }

  function generateMarketPool(mgrState, count = 12) {
    const bridge = getBridge();
    const league = getLeague(mgrState.leagueId);
    const club = getClub(mgrState.clubId);
    const isNat = !!club?.isNational;
    const scoutLv = mgrState.facilities.scouting || 1;
    const baseStr = Math.max(club?.strength || 65, computeTeamStats(mgrState).total);
    const tierFactor = league ? Math.max(0, 4 - league.tier) * 2 : 2;
    const sellerPool = (bridge?.r6?.clubs || []).filter((c) => !c.isNational && c.id !== club?.id);

    const list = [];
    for (let i = 0; i < count; i++) {
      const pos = POS_LIST[i % POS_LIST.length];
      const age = i % 4 === 0 ? randInt(17, 21) : randInt(20, 31);
      const ovrBoost = Math.round(scoutLv * 1.4) + randInt(-4, 6) + (i === 0 ? 4 : 0);
      const ovr = clamp(baseStr + tierFactor + ovrBoost - 3, 52, 95);
      const pot = clamp(Math.max(ovr, age <= 22 ? ovr + randInt(5, 18) : ovr + randInt(0, 4)), ovr, 99);
      const isFree = isNat || i % 5 === 4;
      const rawVal = estimatePlayerValue(ovr, age, pot);
      const seller = !isFree && sellerPool.length ? pick(sellerPool) : null;
      const p = makePlayer(pos, ovr, club?.country || "kr", {
        age,
        ovr,
        pot,
        value: rawVal,
        forceNationality: isNat,
      });
      attachMarketTerms(mgrState, p, {
        isFree,
        sellerStrength: seller?.strength || club?.strength || 65,
        fromClub: isNat
          ? `${(seller || (bridge?.r6?.clubs?.length ? pick(bridge.r6.clubs) : { localName: "해외 구단" })).localName} (자국 국적 차출)`
          : isFree
          ? "자유계약 (FA)"
          : seller.localName,
        fromClubId: seller?.id || null,
        clubPool: sellerPool,
      });
      list.push(p);
    }
    return list.sort((a, b) => b.ovr - a.ovr);
  }

  function createCup(mgrState) {
    const bridge = getBridge();
    const club = getClub(mgrState.clubId);
    if (club?.isNational) {
      const conf = club.confederation || "AFC";
      const sameConf = NT_TEAMS.filter((t) => t.confederation === conf).sort((a, b) => b.strength - a.strength);
      const restNations = NT_TEAMS.filter((t) => t.confederation !== conf).sort((a, b) => b.strength - a.strength);
      const combined = [club.id, ...sameConf.filter((c) => c.id !== club.id).map((c) => c.id), ...restNations.map((c) => c.id)];
      let size = sameConf.length >= 16 ? 16 : sameConf.length >= 8 ? 8 : 4;
      const teams = combined.slice(0, size).sort(() => Math.random() - 0.5);
      const cupTitle =
        conf === "AFC"
          ? "AFC 아시안컵"
          : conf === "UEFA"
          ? "UEFA 유로 (EURO)"
          : conf === "CONMEBOL"
          ? "코파 아메리카"
          : conf === "CAF"
          ? "CAF 아프리카 네이션스컵"
          : "CONCACAF 골드컵";
      return {
        name: cupTitle,
        teams,
        alive: true,
        roundIdx: 0,
        winner: null,
        resultText: `${teams.length}강 조편성`,
      };
    }

    const domesticClubs = bridge.r6.clubs
      .filter((c) => c.country === club.country)
      .sort((a, b) => (b.strength || 60) - (a.strength || 60));
    const pool = [mgrState.clubId, ...domesticClubs.filter((c) => c.id !== mgrState.clubId).map((c) => c.id)].slice(0, 32);
    // Ensure power of 2 (32, 16, 8, 4)
    let size = 4;
    if (pool.length >= 32) size = 32;
    else if (pool.length >= 16) size = 16;
    else if (pool.length >= 8) size = 8;
    const teams = pool.slice(0, size).sort(() => Math.random() - 0.5);
    return {
      name: `${bridge.r6.countryMap[club.country]?.name || ""} FA컵`,
      teams,
      alive: true,
      roundIdx: 0,
      winner: null,
      resultText: `${teams.length}강 진출`,
    };
  }

  function createContinentalCup(mgrState, qualified) {
    const bridge = getBridge();
    const club = getClub(mgrState.clubId);
    if (club?.isNational) {
      const topWorld = [...NT_TEAMS].sort((a, b) => b.strength - a.strength).slice(0, 16).map((c) => c.id);
      if (!qualified) {
        return {
          name: "FIFA 월드컵 본선",
          qualified: false,
          teams: topWorld,
          alive: false,
          roundIdx: 0,
          winner: null,
          resultText: "지역 예선 통과 필요 (1부 리그 또는 상위권)",
        };
      }
      const teams = topWorld.includes(mgrState.clubId) ? topWorld : [mgrState.clubId, ...topWorld.slice(0, 15)];
      return {
        name: "FIFA 월드컵 본선",
        qualified: true,
        teams: teams.sort(() => Math.random() - 0.5),
        alive: true,
        roundIdx: 0,
        winner: null,
        resultText: "월드컵 16강 조편성 완료",
      };
    }

    const confed = bridge.r6.countryMap[club.country]?.confederation || "UEFA";
    const name =
      confed === "UEFA"
        ? "UEFA 챔피언스리그"
        : confed === "AFC"
        ? "AFC 챔피언스리그 엘리트"
        : confed === "CONMEBOL"
        ? "코파 리베르타도레스"
        : "대륙 챔피언스컵";

    const eligible = bridge.r6.clubs
      .filter((c) => bridge.r6.countryMap[c.country]?.confederation === confed && bridge.r6.leagueMap[c.league]?.tier === 1)
      .sort((a, b) => (b.strength || 60) - (a.strength || 60))
      .slice(0, 16)
      .map((c) => c.id);

    if (!qualified) {
      return { name, qualified: false, teams: eligible, alive: false, roundIdx: 0, winner: null, resultText: "미참가 (1부 상위권 필요)" };
    }
    const teams = eligible.includes(mgrState.clubId) ? eligible : [mgrState.clubId, ...eligible.slice(0, 15)];
    return {
      name,
      qualified: true,
      teams: teams.sort(() => Math.random() - 0.5),
      alive: true,
      roundIdx: 0,
      winner: null,
      resultText: "16강 조편성 완료",
    };
  }

  function buildNewCareer(opts) {
    const bridge = getBridge();
    const club = getClub(opts.clubId) || bridge.r6.clubs[0];
    const league = getLeague(club.league);

    // Initialize world leagues map for promotion/relegation
    const leagueCountryKey = club.isNational ? club.nationalLeagueGroup : club.country;
    const sameCountryLeagues = getAllLeagues().filter((l) => l.country === leagueCountryKey);
    const worldLeagues = {};
    for (const l of sameCountryLeagues) {
      worldLeagues[l.id] = [...l.clubIds];
    }
    if (!worldLeagues[league.id]) {
      worldLeagues[league.id] = [...league.clubIds];
    }

    const baseBudget = Math.max(
      1500000000,
      Math.round(Math.pow(Math.max(10, (club.strength || 60) - 35), 2.5) * 4000000)
    );
    const facLevel = clamp(Math.floor(((club.strength || 60) - 45) / 8) + 1, 1, 7);

    const newState = {
      version: 1,
      year: 2026,
      isNational: !!club.isNational,
      manager: {
        name: (opts.managerName || "박감독").trim().slice(0, 24) || "박감독",
        nationality: opts.nationality || "kr",
        trait: opts.trait || "tactician",
        wins: 0,
        draws: 0,
        losses: 0,
      },
      clubId: club.id,
      leagueId: league.id,
      worldLeagues,
      budget: baseBudget,
      boardTrust: 75,
      fanSupport: 72,
      teamMorale: 80,
      formation: "4-3-3",
      tactic: "balanced",
      training: "balanced",
      facilities: {
        stadium: facLevel,
        training: facLevel,
        youth: facLevel,
        medical: facLevel,
        scouting: facLevel,
      },
      squad: generateSquadForClub(club),
      round: 0,
      schedule: [],
      table: [],
      cup: null,
      continental: null,
      market: [],
      youthPullsRemaining: 2,
      lastMatch: null,
      news: [`${opts.managerName || "박감독"} 감독이 ${club.localName}의 신임 사령탑으로 부임했습니다!`],
      trophies: [],
      history: [],
      seasonOver: false,
      managerOffers: [],
    };

    const qualCont = club.isNational ? league.tier === 1 : league.tier === 1 && (club.strength || 60) >= 75;
    setupSeasonCompetitions(newState, qualCont);
    newState.market = generateMarketPool(newState);
    return newState;
  }

  function setupSeasonCompetitions(s, continentalQualified) {
    const teamIds = s.worldLeagues[s.leagueId] || getLeague(s.leagueId).clubIds;
    s.schedule = generateSchedule(teamIds);
    s.table = createEmptyTable(teamIds);
    s.round = 0;
    s.seasonOver = false;
    s.youthPullsRemaining = 2 + Math.floor((s.facilities.youth || 1) / 4);
    s.cup = createCup(s);
    s.continental = createContinentalCup(s, continentalQualified);
    s.managerOffers = [];
    for (const p of s.squad) {
      p.goals = 0;
      p.assists = 0;
      p.apps = 0;
      p.ratingSum = 0;
      p.stamina = 100;
    }
  }

  function getClubStrength(s, clubId) {
    if (clubId === s.clubId) {
      return computeTeamStats(s).total;
    }
    return getClub(clubId)?.strength || 65;
  }

  function simulateMatchScore(homeStr, awayStr, mySide, s, isCup = false) {
    let h = homeStr + 2.2; // Home advantage
    let a = awayStr;

    if (mySide) {
      const tac = s.tactic;
      const facStad = (s.facilities.stadium - 1) * 0.3;
      if (mySide === "home") h += facStad;
      if (tac === "gegenpress") {
        if (mySide === "home") h += 1.6;
        else a += 1.6;
      } else if (tac === "tikitaka") {
        if (mySide === "home") h += 1.2;
        else a += 1.2;
      } else if (tac === "counter") {
        const diff = mySide === "home" ? awayStr - homeStr : homeStr - awayStr;
        if (diff >= 3) {
          if (mySide === "home") h += 3.5;
          else a += 3.5;
        }
      } else if (tac === "wingplay") {
        if (mySide === "home") h += 1.4;
        else a += 1.4;
      }
      if (isCup && s.manager.trait === "motivator") {
        if (mySide === "home") h += 2.5;
        else a += 2.5;
      }
    }

    const diff = clamp((h - a) / 14, -1.6, 1.6);
    const expHome = clamp(1.35 + diff * 0.78, 0.25, 4.2);
    const expAway = clamp(1.15 - diff * 0.72, 0.2, 3.9);

    const samplePoisson = (lam) => {
      let L = Math.exp(-lam);
      let k = 0;
      let p = 1;
      do {
        k++;
        p *= Math.random();
      } while (p > L && k < 9);
      return k - 1;
    };

    return [samplePoisson(expHome), samplePoisson(expAway)];
  }

  // played: 직접 뛴 컵 경기의 실제 득점자·출전 선수 (없으면 명단에서 뽑아 계산한다)
  function recordMatchStats(s, myGoals, oppGoals, oppName, isHome, compName, played = null) {
    const starters = s.squad.filter((p) => p.starter);
    const active = starters.length ? starters : s.squad.slice(0, 11);

    const scorers = [];
    const attackers = active.filter((p) => ["ST", "LW", "RW", "CAM"].includes(p.pos));
    const mids = active.filter((p) => ["CM", "CDM", "CAM", "LW", "RW"].includes(p.pos));
    const goalPool = attackers.length ? [...attackers, ...attackers, ...mids] : active;
    const assistPool = mids.length ? [...mids, ...mids, ...active] : active;

    for (const g of played?.goals || []) {
      const sc = s.squad.find((p) => p.id === g.id);
      if (sc) sc.goals++;
      const as = g.assistId && s.squad.find((p) => p.id === g.assistId);
      if (as) as.assists++;
      scorers.push(sc?.name || g.name);
    }
    for (let g = 0; g < (played ? 0 : myGoals); g++) {
      const sc = pick(goalPool);
      sc.goals++;
      scorers.push(sc.name);
      if (Math.random() < 0.75 && assistPool.length > 1) {
        const as = pick(assistPool.filter((x) => x.id !== sc.id)) || pick(assistPool);
        as.assists++;
      }
    }

    const staminaDrain =
      (s.tactic === "gegenpress" ? 13 : 8) -
      (s.facilities.medical - 1) * 0.6 -
      (s.training === "recovery" ? 2.5 : 0);

    for (const p of s.squad) {
      if (played ? played.apps.includes(p.id) : p.starter) {
        p.apps++;
        const baseR = myGoals > oppGoals ? 7.3 : myGoals === oppGoals ? 6.7 : 6.1;
        p.ratingSum += clamp(baseR + (Math.random() - 0.4) * 1.2, 5.0, 9.8);
        // 직접 뛴 경기의 체력은 경기가 끝날 때 이미 반영했다
        if (!played) p.stamina = clamp(Math.round(p.stamina - Math.max(2, staminaDrain) + 4), 25, 100);
      } else {
        p.stamina = clamp(p.stamina + 16, 40, 100);
      }
    }

    if (myGoals > oppGoals) {
      s.manager.wins++;
      s.teamMorale = clamp(s.teamMorale + 3, 20, 100);
      s.boardTrust = clamp(s.boardTrust + 1, 10, 100);
      s.fanSupport = clamp(s.fanSupport + 1, 10, 100);
    } else if (myGoals === oppGoals) {
      s.manager.draws++;
    } else {
      s.manager.losses++;
      s.teamMorale = clamp(s.teamMorale - 3, 20, 100);
      s.boardTrust = clamp(s.boardTrust - 1, 10, 100);
    }

    // Gate receipts on home match
    if (isHome) {
      const traitMult = s.manager.trait === "tycoon" ? 1.25 : 1;
      const gate = Math.round((80000000 + s.facilities.stadium * 95000000) * traitMult);
      s.budget += gate;
    }

    // Weekly wage expense (approx /38)
    const totalAnnualWages = s.squad.reduce((acc, p) => acc + (p.wage || 0), 0);
    s.budget = Math.max(0, s.budget - Math.round(totalAnnualWages / 42));

    s.lastMatch = {
      comp: compName,
      home: isHome ? getClub(s.clubId).localName : oppName,
      away: isHome ? oppName : getClub(s.clubId).localName,
      hg: isHome ? myGoals : oppGoals,
      ag: isHome ? oppGoals : myGoals,
      scorers,
      isWin: myGoals > oppGoals,
      isDraw: myGoals === oppGoals,
    };
  }

  // 이번 라운드가 끝난 뒤 열리는 컵 경기 가운데 우리 팀이 나서는 경기. 없거나 이미 직접 뛰었으면 null.
  function nextCupTie(s) {
    if (!s || s.seasonOver || s.round >= s.schedule.length) return null;
    const { cup: cupAt, cont: contAt } = cupCheckpoints(s);
    const list = [];
    if (cupAt.includes(s.round)) list.push(s.cup);
    if (contAt.includes(s.round) && s.continental?.qualified) list.push(s.continental);
    for (const cupObj of list) {
      if (!cupObj || cupObj.winner || !cupObj.teams || cupObj.teams.length < 2) continue;
      const count = cupObj.teams.length, i = cupObj.teams.indexOf(s.clubId);
      const oppId = i < 0 ? null : cupObj.teams[i ^ 1];
      if (!oppId || cupObj.played?.count === count) continue;
      return { cupObj, count, oppId, mySide: i % 2 ? "away" : "home", stage: count === 2 ? "결승" : `${count}강` };
    }
    return null;
  }

  function cupCheckpoints(s) {
    const n = Math.max(1, s.schedule.length);
    const at = (list) => [...list.map((k) => Math.floor(n * k)), n - 1];
    return { cup: at([0.2, 0.4, 0.6, 0.8]), cont: at([0.25, 0.5, 0.75]) };
  }

  function advanceCupRound(s, cupObj, compLabel) {
    if (!cupObj || cupObj.winner || !cupObj.teams || cupObj.teams.length < 2) return;
    const bridge = getBridge();
    const nextTeams = [];
    const curCount = cupObj.teams.length;
    const stageName = curCount === 2 ? "결승" : `${curCount}강`;

    for (let i = 0; i < curCount; i += 2) {
      const t1 = cupObj.teams[i];
      const t2 = cupObj.teams[i + 1];
      if (!t2) {
        nextTeams.push(t1);
        continue;
      }
      const mySide = t1 === s.clubId ? "home" : t2 === s.clubId ? "away" : null;
      const played = mySide && cupObj.played?.count === curCount ? cupObj.played : null;
      let g1, g2, pens = null; // pens = [t1, t2] 승부차기 점수
      if (played) {
        [g1, g2] = mySide === "home" ? [played.my, played.opp] : [played.opp, played.my];
        if (played.pens) pens = mySide === "home" ? [played.pens.my, played.pens.opp] : [played.pens.opp, played.pens.my];
      } else {
        [g1, g2] = simulateMatchScore(getClubStrength(s, t1), getClubStrength(s, t2), mySide, s, true);
        if (g1 === g2) {
          const firstWins = Math.random() < (mySide === "home" ? 0.58 : mySide === "away" ? 0.42 : 0.5);
          const lose = randInt(2, 4);
          pens = firstWins ? [lose + 1, lose] : [lose, lose + 1];
        }
      }
      const winner = g1 > g2 || (g1 === g2 && pens && pens[0] > pens[1]) ? t1 : t2;
      nextTeams.push(winner);

      if (mySide) {
        const oppId = mySide === "home" ? t2 : t1;
        const oppName = getClub(oppId)?.localName || oppId;
        const myG = mySide === "home" ? g1 : g2;
        const oppG = mySide === "home" ? g2 : g1;
        const penText = pens ? ` (승부차기 ${mySide === "home" ? pens[0] : pens[1]}:${mySide === "home" ? pens[1] : pens[0]})` : "";
        recordMatchStats(s, myG, oppG, oppName, mySide === "home", `${compLabel} ${stageName}${penText}`, played);
        if (pens) s.news.unshift(`${compLabel} ${stageName}: ${oppName}와 ${myG}:${oppG} 무승부 뒤 승부차기${penText} ${winner === s.clubId ? "승리" : "패배"}`);
        if (winner === s.clubId) {
          if (curCount === 2) {
            cupObj.winner = s.clubId;
            cupObj.alive = true;
            cupObj.resultText = "🏆 우승";
            const prize =
              compLabel.includes("챔피언스") || compLabel.includes("리베르타") || compLabel.includes("월드컵") || compLabel.includes("아시안컵") || compLabel.includes("유로")
                ? 80000000000
                : 12000000000;
            s.budget += prize;
            s.trophies.push({ year: s.year, name: compLabel, club: getClub(s.clubId).localName });
            s.news.unshift(`🏆 ${s.year} ${compLabel} 우승! 상금 ${formatMoney(prize)} 획득!`);
          } else {
            cupObj.resultText = `${curCount / 2 === 1 ? "결승" : curCount / 2 + "강"} 진출`;
          }
        } else {
          cupObj.alive = false;
          cupObj.resultText = `${stageName === "결승" ? "준우승" : stageName + " 탈락"}`;
          s.news.unshift(`${compLabel} ${stageName}에서 ${oppName}에 패배해 아쉽게 탈락했습니다.`);
        }
      }
    }
    cupObj.teams = nextTeams;
    delete cupObj.played;
    if (nextTeams.length === 1 && !cupObj.winner) {
      cupObj.winner = nextTeams[0];
    }
  }

  function applyRoundOutcome(s, customMyMatch = null) {
    if (s.seasonOver) return;
    const bridge = getBridge();
    if (s.round >= s.schedule.length) {
      finishSeason(s);
      return;
    }

    const roundMatches = s.schedule[s.round];
    for (const m of roundMatches) {
      const mySide = m.home === s.clubId ? "home" : m.away === s.clubId ? "away" : null;
      let hg, ag;
      if (mySide && customMyMatch) {
        hg = customMyMatch.hg;
        ag = customMyMatch.ag;
      } else {
        [hg, ag] = simulateMatchScore(getClubStrength(s, m.home), getClubStrength(s, m.away), mySide, s, false);
      }

      const hRow = s.table.find((r) => r.clubId === m.home);
      const aRow = s.table.find((r) => r.clubId === m.away);
      if (hRow && aRow) {
        hRow.played++;
        aRow.played++;
        hRow.gf += hg;
        hRow.ga += ag;
        aRow.gf += ag;
        aRow.ga += hg;
        if (hg > ag) {
          hRow.won++;
          hRow.points += 3;
          aRow.lost++;
        } else if (hg === ag) {
          hRow.drawn++;
          hRow.points++;
          aRow.drawn++;
          aRow.points++;
        } else {
          aRow.won++;
          aRow.points += 3;
          hRow.lost++;
        }
      }

      if (mySide) {
        const oppId = mySide === "home" ? m.away : m.home;
        const oppName = getClub(oppId)?.localName || oppId;
        const myG = mySide === "home" ? hg : ag;
        const oppG = mySide === "home" ? ag : hg;
        if (customMyMatch) {
          // Record live stats without overwriting already-applied squad goals/stamina
          if (myG > oppG) {
            s.manager.wins++;
            s.teamMorale = clamp(s.teamMorale + 3, 20, 100);
            s.boardTrust = clamp(s.boardTrust + 1, 10, 100);
            s.fanSupport = clamp(s.fanSupport + 1, 10, 100);
          } else if (myG === oppG) {
            s.manager.draws++;
          } else {
            s.manager.losses++;
            s.teamMorale = clamp(s.teamMorale - 3, 20, 100);
            s.boardTrust = clamp(s.boardTrust - 1, 10, 100);
          }
          if (mySide === "home") {
            const traitMult = s.manager.trait === "tycoon" ? 1.25 : 1;
            const gate = Math.round((80000000 + s.facilities.stadium * 95000000) * traitMult);
            s.budget += gate;
          }
          const totalAnnualWages = s.squad.reduce((acc, p) => acc + (p.wage || 0), 0);
          s.budget = Math.max(0, s.budget - Math.round(totalAnnualWages / 42));
          s.lastMatch = {
            comp: `${getLeague(s.leagueId).name} ${s.round + 1}R (실황)`,
            home: mySide === "home" ? getClub(s.clubId).localName : oppName,
            away: mySide === "home" ? oppName : getClub(s.clubId).localName,
            hg,
            ag,
            scorers: customMyMatch.myScorers || [],
            isWin: myG > oppG,
            isDraw: myG === oppG,
          };
        } else {
          recordMatchStats(s, myG, oppG, oppName, mySide === "home", `${getLeague(s.leagueId).name} ${s.round + 1}R`);
        }
      }
    }

    // Advance cup / continental on milestone rounds
    const checkpoints = cupCheckpoints(s);
    if (checkpoints.cup.includes(s.round) && s.cup && !s.cup.winner) {
      advanceCupRound(s, s.cup, s.cup.name);
    }
    if (checkpoints.cont.includes(s.round) && s.continental?.qualified && !s.continental.winner) {
      advanceCupRound(s, s.continental, s.continental.name);
    }

    // Role-promise happiness: promised starters who keep sitting out become unhappy.
    for (const p of s.squad) {
      if (p.rolePromise === "starter") {
        p.morale = clamp((p.morale ?? 85) + (p.starter ? 0.5 : -2), 30, 100);
      } else if (p.rolePromise === "rotation") {
        p.morale = clamp((p.morale ?? 85) + (p.starter ? 1 : -0.5), 30, 100);
      }
    }

    s.round++;
    if (s.round <= s.schedule.length) {
      const prev = getTransferWindow({ schedule: s.schedule, round: s.round - 1 });
      const next = getTransferWindow(s);
      if (prev.label !== next.label) {
        s.market = generateMarketPool(s);
        s.news.unshift(
          next.open
            ? `🟢 ${next.label}(${next.detail})이 열렸습니다! 이적·영입 협상을 시작하세요.`
            : `🔴 ${next.label}(${next.detail})이 마감되었습니다. 다음 시장까지 이적료 프리미엄이 붙습니다.`
        );
      }
    }
    if (s.round >= s.schedule.length) {
      finishSeason(s);
    }
    s.news = s.news.slice(0, 40);
  }

  function playOneRound(s) {
    applyRoundOutcome(s, null);
  }

  function finishSeason(s) {
    if (s.seasonOver) return;
    const bridge = getBridge();
    s.seasonOver = true;

    const myClub = getClub(s.clubId);
    const sorted = sortTable(s.table);
    const rank = sorted.findIndex((r) => r.clubId === s.clubId) + 1;
    const league = getLeague(s.leagueId);
    const myRow = sorted[rank - 1] || { won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, points: 0 };

    // League Champion & Prize
    const tierPrizeBase = [0, 35000000000, 12000000000, 4000000000, 1500000000][league.tier] || 2000000000;
    const rankFactor = clamp((sorted.length - rank + 2) / sorted.length, 0.25, 1.3);
    const sponsorBonus = (1 + (s.facilities.stadium - 1) * 0.14) * (s.manager.trait === "tycoon" ? 1.25 : 1);
    const prize = Math.round(tierPrizeBase * rankFactor * sponsorBonus);
    s.budget += prize;

    if (rank === 1) {
      s.trophies.push({ year: s.year, name: league.name, club: myClub.localName });
      s.news.unshift(`🏆 ${s.year} ${league.name} 우승!! 역사에 길이 남을 시즌입니다!`);
      s.boardTrust = clamp(s.boardTrust + 15, 0, 100);
      s.fanSupport = clamp(s.fanSupport + 15, 0, 100);
    } else {
      s.news.unshift(`${s.year} ${league.name} 최종 ${rank}위 (${myRow.points}점) · 시즌 상금 ${formatMoney(prize)}`);
    }

    // Player development & aging
    const trainLv = s.facilities.training || 1;
    const devMult = s.manager.trait === "developer" ? 1.35 : 1;
    const retirees = [];

    for (const p of s.squad) {
      p.age++;
      p.contract = Math.max(0, p.contract - 1);
      if (p.age <= 23) {
        const room = Math.max(0, p.pot - p.ovr);
        const yBoost = s.training === "youth" ? 1.4 : 1;
        const posBoost =
          (s.training === "attack" && POS_GROUP[p.pos] === "ATT") ||
          (s.training === "defense" && ["DEF", "GK"].includes(POS_GROUP[p.pos]))
            ? 1.25
            : 1;
        const gain = Math.min(room, Math.round((1 + trainLv * 0.32 + (p.apps > 10 ? 1 : 0)) * devMult * yBoost * posBoost));
        p.ovr = clamp(p.ovr + gain, 40, 99);
      } else if (p.age <= 29) {
        if (p.ovr < p.pot && Math.random() < 0.45 + trainLv * 0.04) {
          p.ovr = clamp(p.ovr + 1, 40, 99);
        }
      } else if (p.age >= 32) {
        const decline = p.age >= 35 ? randInt(1, 3) : Math.random() < 0.65 ? 1 : 0;
        p.ovr = clamp(p.ovr - decline, 40, 99);
      }
      if (p.age >= 37 && Math.random() < 0.7) {
        retirees.push(p);
      } else {
        p.value = estimatePlayerValue(p.ovr, p.age, p.pot);
      }
    }

    if (retirees.length) {
      const retireeIds = new Set(retirees.map((x) => x.id));
      s.squad = s.squad.filter((p) => !retireeIds.has(p.id));
      for (const r of retirees) {
        const youthRep = makePlayer(r.pos, clamp(58 + s.facilities.youth * 2, 55, 82), myClub.country, {
          age: 17,
          pot: clamp(75 + s.facilities.youth * 2 + randInt(0, 8), 75, 99),
          forceNationality: !!myClub.isNational,
        });
        s.squad.push(youthRep);
        s.news.unshift(`${r.name} 선수가 은퇴하고 신예 ${youthRep.name}(17세)가 합류했습니다.`);
      }
    }

    // Promotion / Relegation check within country / national league group
    const sameCountry = getAllLeagues().filter((l) => l.country === league.country);
    const upperLeague = sameCountry.find((l) => l.tier === league.tier - 1);
    const lowerLeague = sameCountry.find((l) => l.tier === league.tier + 1);
    let movedToLeagueId = s.leagueId;
    let moveNote = "잔류";

    if (upperLeague && rank <= 2) {
      const upperTable = s.worldLeagues[upperLeague.id] || [...upperLeague.clubIds];
      const relegatedFromUpper = upperTable.slice(-2);
      const promotedFromCur = sorted.slice(0, 2).map((r) => r.clubId);
      s.worldLeagues[upperLeague.id] = [...upperTable.filter((id) => !relegatedFromUpper.includes(id)), ...promotedFromCur];
      s.worldLeagues[s.leagueId] = [...sorted.map((r) => r.clubId).filter((id) => !promotedFromCur.includes(id)), ...relegatedFromUpper];
      movedToLeagueId = upperLeague.id;
      moveNote = `${upperLeague.name} 승격!`;
      s.news.unshift(`🎉 ${upperLeague.name}으로 승격했습니다!!`);
    } else if (lowerLeague && rank >= sorted.length - 1) {
      const lowerTable = s.worldLeagues[lowerLeague.id] || [...lowerLeague.clubIds];
      const promotedFromLower = lowerTable.slice(0, 2);
      const relegatedFromCur = sorted.slice(-2).map((r) => r.clubId);
      s.worldLeagues[lowerLeague.id] = [...lowerTable.filter((id) => !promotedFromLower.includes(id)), ...relegatedFromCur];
      s.worldLeagues[s.leagueId] = [...sorted.map((r) => r.clubId).filter((id) => !relegatedFromCur.includes(id)), ...promotedFromLower];
      movedToLeagueId = lowerLeague.id;
      moveNote = `${lowerLeague.name} 강등`;
      s.news.unshift(`😞 ${lowerLeague.name}으로 강등되었습니다.`);
    }

    s.history.unshift({
      year: s.year,
      clubId: s.clubId,
      clubName: myClub.localName,
      leagueName: league.name,
      rank,
      points: myRow.points,
      record: `${myRow.won}승 ${myRow.drawn}무 ${myRow.lost}패`,
      cupResult: s.cup?.resultText || "-",
      contResult: s.continental?.qualified ? s.continental.resultText : "-",
      moveNote,
    });

    s.nextLeagueId = movedToLeagueId;
    s.nextContinentalQualified = myClub.isNational
      ? getLeague(movedToLeagueId).tier === 1 || rank <= 2
      : getLeague(movedToLeagueId).tier === 1 && (rank <= 4 || (s.leagueId !== movedToLeagueId && rank <= 2));

    // Generate manager offers from stronger clubs / national teams if performing well
    if (rank <= 4 || s.cup?.winner === s.clubId) {
      const myClubStr = myClub?.strength || 65;
      const offerPool = myClub.isNational ? NT_TEAMS : bridge.r6.clubs;
      const candidates = offerPool
        .filter((c) => c.id !== s.clubId && (c.strength || 60) >= myClubStr - 2 && (c.strength || 60) <= myClubStr + 14)
        .sort(() => Math.random() - 0.5)
        .slice(0, 3);
      s.managerOffers = candidates.map((c) => ({
        clubId: c.id,
        clubName: c.localName,
        leagueName: getLeague(c.league)?.name || c.league,
        strength: c.strength || 70,
      }));
    }
  }

  function startNextSeason(s, newClubId = null) {
    s.year++;
    if (newClubId && getClub(newClubId)) {
      const club = getClub(newClubId);
      s.clubId = club.id;
      s.isNational = !!club.isNational;
      s.leagueId = Object.keys(s.worldLeagues).find((lid) => s.worldLeagues[lid].includes(club.id)) || club.league;
      if (!s.worldLeagues[s.leagueId]) {
        const leagueCountryKey = club.isNational ? club.nationalLeagueGroup : club.country;
        const sameCountry = getAllLeagues().filter((l) => l.country === leagueCountryKey);
        for (const l of sameCountry) s.worldLeagues[l.id] = [...l.clubIds];
      }
      s.squad = generateSquadForClub(club);
      s.budget = Math.max(2000000000, Math.round(Math.pow(Math.max(10, (club.strength || 60) - 35), 2.5) * 4000000));
      const facLv = clamp(Math.floor(((club.strength || 60) - 45) / 8) + 1, 1, 7);
      s.facilities = { stadium: facLv, training: facLv, youth: facLv, medical: facLv, scouting: facLv };
      s.boardTrust = 75;
      s.fanSupport = 75;
      s.news.unshift(`새 팀 ${club.localName}의 감독으로 부임하여 ${s.year} 시즌을 시작합니다!`);
      const contQual = club.isNational
        ? getLeague(s.leagueId).tier === 1
        : getLeague(s.leagueId).tier === 1 && (club.strength || 60) >= 75;
      setupSeasonCompetitions(s, contQual);
    } else {
      s.leagueId = s.nextLeagueId || s.leagueId;
      autoPickStarters(s.squad, s.formation);
      setupSeasonCompetitions(s, !!s.nextContinentalQualified);
    }
    s.market = generateMarketPool(s);
  }

  function saveState() {
    if (!state) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      window.dispatchEvent(new CustomEvent("kickru-manager-save", { detail: { state } }));
    } catch {}
  }

  function loadCareerState(nextState) {
    if (!nextState || !nextState.clubId || !Array.isArray(nextState.squad)) return false;
    stopLiveTimers();
    liveMatch = null;
    state = nextState;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
    document.body.classList.add("is-manager-mode");
    ensureManagerDOM();
    activeNav = "home";
    render();
    showToast("저장된 구단 감독 커리어를 불러왔습니다!");
    return true;
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function render() {
    const root = ensureManagerDOM();
    if (!root) return;

    if (!state) {
      stopLiveTimers();
      liveMatch = null;
      renderSetup(root);
      return;
    }

    if (liveMatch) {
      renderLiveMatchView(root);
      return;
    }

    const bridge = getBridge();
    const club = getClub(state.clubId);
    const league = getLeague(state.leagueId);
    const teamStats = computeTeamStats(state);

    root.innerHTML = `
      <div class="gm-shell">
        <header class="gm-appbar">
          <div class="gm-appbar-left">
            ${clubLogoHtml(state.clubId, true)}
            <div>
              <h1>${escapeHtml(club?.localName || state.clubId)}</h1>
              <div style="font-size:11px;color:var(--gm-muted);">${state.year} 시즌 · ${escapeHtml(league?.name || "")} (${league?.tier || 1}부)</div>
            </div>
          </div>
          <div class="gm-appbar-actions">
            <span class="gm-badge">OVR ${teamStats.total}</span>
            <button type="button" class="gm-btn-sm" id="gm-save-mgr-btn">💾 저장·불러오기</button>
            <button type="button" class="gm-btn-sm" id="gm-new-career">${club?.isNational ? "새 팀" : "새 구단"}</button>
            <button type="button" class="gm-btn-sm is-primary" id="gm-to-player">⚽ 선수 모드</button>
          </div>
        </header>

        <main class="gm-main" id="gm-main"></main>

        <nav class="gm-bottom-nav">
          <button type="button" class="gm-nav-btn ${activeNav === "home" ? "is-active" : ""}" data-nav="home"><span class="gm-nav-ico">🏠</span>홈·경기</button>
          <button type="button" class="gm-nav-btn ${activeNav === "squad" ? "is-active" : ""}" data-nav="squad"><span class="gm-nav-ico">📋</span>선수·전술</button>
          <button type="button" class="gm-nav-btn ${activeNav === "market" ? "is-active" : ""}" data-nav="market"><span class="gm-nav-ico">${club?.isNational ? "📣" : "🔁"}</span>${club?.isNational ? "차출·발탁" : "이적·유스"}</button>
          <button type="button" class="gm-nav-btn ${activeNav === "facilities" ? "is-active" : ""}" data-nav="facilities"><span class="gm-nav-ico">🏟️</span>${club?.isNational ? "협회·시설" : "시설·재정"}</button>
          <button type="button" class="gm-nav-btn ${activeNav === "league" ? "is-active" : ""}" data-nav="league"><span class="gm-nav-ico">🏆</span>순위·기록</button>
          <button type="button" class="gm-nav-btn ${activeNav === "editor" ? "is-active" : ""}" data-nav="editor"><span class="gm-nav-ico">⚡</span>${club?.isNational ? "치트·이동" : "구단치트"}</button>
        </nav>
      </div>
    `;

    document.getElementById("gm-to-player").addEventListener("click", exitManagerMode);
    document.getElementById("gm-save-mgr-btn").addEventListener("click", () => {
      if (window.__KICKRU_SAVE__) window.__KICKRU_SAVE__.open("all");
    });
    document.getElementById("gm-new-career").addEventListener("click", () => {
      if (confirm("새 감독 커리어를 시작하시겠습니까? (현재 감독 커리어는 초기화됩니다)")) {
        state = null;
        localStorage.removeItem(STORAGE_KEY);
        render();
      }
    });
    root.querySelectorAll("[data-nav]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeNav = btn.dataset.nav;
        render();
      });
    });

    const main = document.getElementById("gm-main");
    if (activeNav === "home") renderHomeTab(main, teamStats);
    else if (activeNav === "squad") renderSquadTab(main, teamStats);
    else if (activeNav === "market") renderMarketTab(main);
    else if (activeNav === "facilities") renderFacilitiesTab(main);
    else if (activeNav === "league") renderLeagueTab(main);
    else if (activeNav === "editor") renderEditorTab(main);
  }

  function renderSetup(root) {
    const bridge = getBridge();
    const isNatMode = setupDraft.teamType === "national";
    const clubs = isNatMode ? NT_TEAMS : bridge?.r6?.clubs || [];
    const countries = bridge?.r6?.countries || [];

    const q = setupDraft.clubQuery.trim().toLowerCase();
    const filteredClubs = clubs.filter((c) => {
      if (isNatMode) {
        if (setupDraft.countryFilter !== "all" && c.confederation !== setupDraft.countryFilter) return false;
      } else {
        if (setupDraft.countryFilter !== "all" && c.country !== setupDraft.countryFilter) return false;
      }
      if (!q) return true;
      const lg = getLeague(c.league);
      return (
        c.localName?.toLowerCase().includes(q) ||
        c.name?.toLowerCase().includes(q) ||
        lg?.name?.toLowerCase().includes(q)
      );
    });
    if (!isNatMode) {
      filteredClubs.sort((a, b) => (a.strength || 60) - (b.strength || 60));
    } else {
      filteredClubs.sort((a, b) => (a.country === "kr" ? -1 : b.country === "kr" ? 1 : (b.strength || 60) - (a.strength || 60)));
    }

    // Show top/weak or matching clubs
    const displayClubs =
      isNatMode || q || setupDraft.countryFilter !== "all"
        ? filteredClubs.slice(0, 60)
        : [...clubs].sort((a, b) => (b.strength || 0) - (a.strength || 0)).slice(0, 30);

    const countryOpts = isNatMode
      ? [
          `<option value="all">전체 대륙 (${NT_TEAMS.length}개 대표팀)</option>`,
          `<option value="AFC" ${setupDraft.countryFilter === "AFC" ? "selected" : ""}>🌏 아시아 (AFC)</option>`,
          `<option value="UEFA" ${setupDraft.countryFilter === "UEFA" ? "selected" : ""}>🇪🇺 유럽 (UEFA)</option>`,
          `<option value="CONMEBOL" ${setupDraft.countryFilter === "CONMEBOL" ? "selected" : ""}>🌎 남미 (CONMEBOL)</option>`,
          `<option value="CONCACAF" ${setupDraft.countryFilter === "CONCACAF" ? "selected" : ""}>🌎 북중미 (CONCACAF)</option>`,
          `<option value="CAF" ${setupDraft.countryFilter === "CAF" ? "selected" : ""}>🌍 아프리카 (CAF)</option>`,
        ].join("")
      : [
          `<option value="all">전체 국가 (${clubs.length}개 구단)</option>`,
          ...countries.map((c) => `<option value="${c.code}" ${setupDraft.countryFilter === c.code ? "selected" : ""}>${escapeHtml(c.name)}</option>`),
        ].join("");

    const natOpts = countries
      .map((c) => `<option value="${c.code}" ${setupDraft.nationality === c.code ? "selected" : ""}>${escapeHtml(c.name)}</option>`)
      .join("");

    const selectedObj = getClub(setupDraft.clubId);

    root.innerHTML = `
      <div class="gm-shell">
        <header class="gm-appbar">
          <div class="gm-appbar-left">
            <h1>👔 감독 모드 : 구단 · 국가대표 키우기</h1>
            <span class="gm-badge is-blue">새 커리어</span>
          </div>
          <div class="gm-appbar-actions">
            <button type="button" class="gm-btn-sm" id="gm-setup-save-btn">💾 저장·불러오기</button>
            <button type="button" class="gm-btn-sm is-primary" id="gm-to-player">⚽ 선수 모드로 돌아가기</button>
          </div>
        </header>

        <main class="gm-main">
          <section class="gm-card">
            <div class="gm-card-head">
              <h2>1. 감독 프로필 & 성향</h2>
            </div>
            <div class="gm-grid-2">
              <div class="gm-field">
                <label>감독 이름</label>
                <input type="text" class="gm-input" id="gm-set-name" maxlength="24" value="${escapeHtml(setupDraft.managerName)}" />
              </div>
              <div class="gm-field">
                <label>감독 국적</label>
                <select class="gm-select" id="gm-set-nat">${natOpts}</select>
              </div>
            </div>
            <div class="gm-trait-grid">
              ${TRAITS.map(
                (tr) => `
                  <button type="button" class="gm-trait-card ${setupDraft.trait === tr.id ? "is-selected" : ""}" data-trait="${tr.id}">
                    <strong>${tr.name}</strong>
                    <span>${tr.desc}</span>
                  </button>
                `
              ).join("")}
            </div>
          </section>

          <section class="gm-card">
            <div class="gm-card-head">
              <h2>2. 부임할 팀 선택</h2>
              <span class="gm-badge">현재 선택: ${escapeHtml(selectedObj?.localName || setupDraft.clubId)}</span>
            </div>
            <div class="gm-btn-row">
              <button type="button" class="gm-btn ${!isNatMode ? "is-primary" : ""}" id="gm-type-club">🏟️ 클럽 구단 (${bridge?.r6?.clubs?.length || 2155}개)</button>
              <button type="button" class="gm-btn ${isNatMode ? "is-blue" : ""}" id="gm-type-national">🌍 국가대표팀 (${NT_TEAMS.length}개국)</button>
            </div>
            <div class="gm-grid-2">
              <div class="gm-field">
                <label>${isNatMode ? "대륙 연맹 필터" : "국가 필터"}</label>
                <select class="gm-select" id="gm-set-country">${countryOpts}</select>
              </div>
              <div class="gm-field">
                <label>${isNatMode ? "국가대표팀 검색" : "구단 / 리그 검색"}</label>
                <input type="search" class="gm-input" id="gm-set-query" placeholder="${isNatMode ? "예: 대한민국, 일본, 브라질, 잉글랜드..." : "예: 서울, 전북, 아스널, 4부리그..."}" value="${escapeHtml(setupDraft.clubQuery)}" />
              </div>
            </div>
            <div class="gm-list" style="max-height:280px;overflow-y:auto;">
              ${displayClubs
                .map((c) => {
                  const lg = getLeague(c.league);
                  const selected = setupDraft.clubId === c.id;
                  return `
                    <div class="gm-list-item ${selected ? "is-starter" : ""}">
                      <div class="gm-player-main">
                        ${clubLogoHtml(c.id, true)}
                        <div class="gm-player-info">
                          <div class="gm-player-name">${escapeHtml(c.localName)} <span class="gm-badge">${c.isNational ? escapeHtml(c.confederation) : (lg?.tier || 1) + "부"} · 전력 ${c.strength || 60}</span></div>
                          <div class="gm-player-sub">${escapeHtml(lg?.name || c.league)} · ${escapeHtml(c.name)}</div>
                        </div>
                      </div>
                      <button type="button" class="gm-mini-btn ${selected ? "is-active" : ""}" data-pick-club="${c.id}">${selected ? "선택됨" : "선택"}</button>
                    </div>
                  `;
                })
                .join("")}
            </div>
            <button type="button" class="gm-btn is-primary" id="gm-start-btn" style="margin-top:4px;">🚀 ${escapeHtml(selectedObj?.localName || "구단")} 감독 부임하기</button>
          </section>
        </main>
      </div>
    `;

    document.getElementById("gm-to-player").addEventListener("click", exitManagerMode);
    document.getElementById("gm-setup-save-btn").addEventListener("click", () => {
      if (window.__KICKRU_SAVE__) window.__KICKRU_SAVE__.open("all");
    });
    document.getElementById("gm-type-club").addEventListener("click", () => {
      setupDraft.teamType = "club";
      setupDraft.countryFilter = "all";
      setupDraft.clubQuery = "";
      if (getClub(setupDraft.clubId)?.isNational) setupDraft.clubId = "kr-fc-seoul";
      render();
    });
    document.getElementById("gm-type-national").addEventListener("click", () => {
      setupDraft.teamType = "national";
      setupDraft.countryFilter = "all";
      setupDraft.clubQuery = "";
      if (!getClub(setupDraft.clubId)?.isNational) setupDraft.clubId = "nt-kr";
      render();
    });
    document.getElementById("gm-set-name").addEventListener("input", (e) => {
      setupDraft.managerName = e.target.value;
    });
    document.getElementById("gm-set-nat").addEventListener("change", (e) => {
      setupDraft.nationality = e.target.value;
    });
    root.querySelectorAll("[data-trait]").forEach((btn) => {
      btn.addEventListener("click", () => {
        setupDraft.trait = btn.dataset.trait;
        render();
      });
    });
    document.getElementById("gm-set-country").addEventListener("change", (e) => {
      setupDraft.countryFilter = e.target.value;
      render();
    });
    document.getElementById("gm-set-query").addEventListener("input", (e) => {
      setupDraft.clubQuery = e.target.value;
      render();
      const inp = document.getElementById("gm-set-query");
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });
    root.querySelectorAll("[data-pick-club]").forEach((btn) => {
      btn.addEventListener("click", () => {
        setupDraft.clubId = btn.dataset.pickClub;
        render();
      });
    });
    document.getElementById("gm-start-btn").addEventListener("click", () => {
      state = buildNewCareer(setupDraft);
      saveState();
      activeNav = "home";
      render();
      showToast("구단 감독으로 부임했습니다!");
    });
  }

  function renderHomeTab(main, teamStats) {
    const club = getClub(state.clubId);
    const league = getLeague(state.leagueId);
    const sorted = sortTable(state.table);
    const rank = sorted.findIndex((r) => r.clubId === state.clubId) + 1;
    const totalRounds = state.schedule.length;
    const nextMatch = state.schedule[state.round]?.find((m) => m.home === state.clubId || m.away === state.clubId);
    const nextOppId = nextMatch ? (nextMatch.home === state.clubId ? nextMatch.away : nextMatch.home) : null;
    const nextOppName = nextOppId ? getClub(nextOppId)?.localName : null;
    const cupTie = nextCupTie(state);

    main.innerHTML = `
      <section class="gm-card">
        <div class="gm-club-hero">
          ${clubLogoHtml(state.clubId, false)}
          <div style="flex:1;min-width:0;">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <strong style="font-size:18px;">${escapeHtml(club?.localName || state.clubId)}</strong>
              <span class="gm-badge is-blue">${rank}위 / ${sorted.length}팀</span>
              <span class="gm-badge is-gold">🏆 ${state.trophies.length}회</span>
            </div>
            <div style="font-size:12px;color:var(--gm-sub);margin-top:4px;">
              감독: <b>${escapeHtml(state.manager.name)}</b> · 전술: <b>${FORMATIONS[state.formation]?.label}</b> (${TACTICS[state.tactic]?.label})
            </div>
          </div>
        </div>

        <div class="gm-kpi-grid">
          <div class="gm-kpi"><small>팀 종합 OVR</small><strong>${teamStats.total}</strong><small style="font-size:10px;">공${teamStats.att} 중${teamStats.mid} 수${teamStats.def}</small></div>
          <div class="gm-kpi"><small>구단 예산</small><strong style="font-size:14px;">${formatMoney(state.budget)}</strong><small style="font-size:10px;">선수 ${state.squad.length}명</small></div>
          <div class="gm-kpi"><small>보드진 신뢰</small><strong>${state.boardTrust}%</strong><small style="font-size:10px;">팬 지지 ${state.fanSupport}%</small></div>
          <div class="gm-kpi"><small>시즌 진행</small><strong>${state.round}/${totalRounds}R</strong><small style="font-size:10px;">사기 ${state.teamMorale}%</small></div>
        </div>

        ${
          state.seasonOver
            ? `
              <div class="gm-match-box" style="background:var(--gm-accent-soft);border-color:var(--gm-accent);">
                <div style="font-size:14px;font-weight:850;">🎉 ${state.year} 시즌이 종료되었습니다!</div>
                <div style="font-size:12px;color:var(--gm-sub);">
                  최종 순위: <b>${rank}위</b> · 컵대회: <b>${state.cup?.resultText || "-"}</b> · 대륙전: <b>${state.continental?.resultText || "-"}</b>
                </div>
                <button type="button" class="gm-btn is-primary" id="gm-next-season-btn">➡️ ${state.year + 1} 새 시즌 시작하기</button>
                ${
                  state.managerOffers?.length
                    ? `<div style="margin-top:8px;display:flex;flex-direction:column;gap:6px;">
                        <small style="font-weight:800;">📩 타 구단 감독 영입 제의</small>
                        ${state.managerOffers
                          .map(
                            (o) => `
                              <div class="gm-list-item">
                                <div class="gm-player-main">
                                  ${clubLogoHtml(o.clubId, true)}
                                  <div class="gm-player-info">
                                    <div class="gm-player-name">${escapeHtml(o.clubName)} (전력 ${o.strength})</div>
                                    <div class="gm-player-sub">${escapeHtml(o.leagueName)}</div>
                                  </div>
                                </div>
                                <button type="button" class="gm-mini-btn is-active" data-accept-offer="${o.clubId}">부임 수락</button>
                              </div>
                            `
                          )
                          .join("")}
                      </div>`
                    : ""
                }
              </div>
            `
            : `
              <div class="gm-match-box">
                <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--gm-sub);">
                  <span>다음 경기 · ${escapeHtml(league?.name)} ${state.round + 1}R</span>
                  <span>${nextMatch ? (nextMatch.home === state.clubId ? "🏠 홈" : "✈️ 원정") : "휴식 라운드"}</span>
                </div>
                <div style="font-size:15px;font-weight:850;">
                  ${nextOppName ? `vs ${escapeHtml(nextOppName)} (전력 ${getClubStrength(state, nextOppId)})` : "이번 라운드는 부전승(휴식)입니다"}
                </div>
                <div class="gm-btn-row" style="margin-bottom:6px;">
                  ${nextOppName ? '<button type="button" class="gm-btn is-primary" id="gm-live-direct">3D 경기 직접 플레이</button>' : ""}
                  <button type="button" class="gm-btn" id="gm-live-start" style="min-height:48px;font-size:14px;">
                    ${nextOppName ? "📺 FM 실황 경기 입장 (2D 라이브)" : "⏩ 휴식 라운드 진행하기"}
                  </button>
                </div>
                ${cupTie ? `<div class="gm-btn-row" style="margin-bottom:6px;"><button type="button" class="gm-btn is-gold" id="gm-cup-direct">🏆 ${escapeHtml(cupTie.cupObj.name)} ${cupTie.stage} 직접 뛰기 · vs ${escapeHtml(getClub(cupTie.oppId)?.localName || cupTie.oppId)}</button></div>` : ""}
                <div class="gm-btn-row">
                  <button type="button" class="gm-btn" id="gm-play-1">⚡ 빠른 결과 (1경기)</button>
                  <button type="button" class="gm-btn is-blue" id="gm-play-5">⏩ 5경기 진행</button>
                  <button type="button" class="gm-btn" id="gm-play-all">🚀 시즌 끝까지</button>
                </div>
              </div>
            `
        }
      </section>

      ${
        state.lastMatch
          ? `<section class="gm-card">
              <div class="gm-card-head">
                <h3>최근 경기 결과</h3>
                <span class="gm-badge ${state.lastMatch.isWin ? "" : state.lastMatch.isDraw ? "is-gold" : "is-danger"}">${state.lastMatch.isWin ? "승리" : state.lastMatch.isDraw ? "무승부" : "패배"}</span>
              </div>
              <div class="gm-match-box">
                <div style="text-align:center;font-size:11px;color:var(--gm-muted);">${escapeHtml(state.lastMatch.comp)}</div>
                <div class="gm-scoreboard">
                  <div class="gm-score-team">${escapeHtml(state.lastMatch.home)}</div>
                  <div class="gm-score-num">${state.lastMatch.hg} : ${state.lastMatch.ag}</div>
                  <div class="gm-score-team">${escapeHtml(state.lastMatch.away)}</div>
                </div>
                <div class="gm-match-events">
                  ${state.lastMatch.scorers.length ? "⚽ 득점: " + state.lastMatch.scorers.map(escapeHtml).join(", ") : "우리 팀 득점 없음"}
                </div>
              </div>
            </section>`
          : ""
      }

      <section class="gm-card">
        <div class="gm-card-head"><h3>대회 현황 & 구단 소식</h3></div>
        <div class="gm-grid-2">
          <div class="gm-kpi"><small>${escapeHtml(state.cup?.name || "국내 컵")}</small><strong style="font-size:14px;">${escapeHtml(state.cup?.resultText || "-")}</strong></div>
          <div class="gm-kpi"><small>${escapeHtml(state.continental?.name || "대륙 대항전")}</small><strong style="font-size:14px;">${escapeHtml(state.continental?.resultText || "-")}</strong></div>
        </div>
        <div class="gm-list">
          ${state.news
            .slice(0, 6)
            .map((txt) => `<div style="font-size:12px;color:var(--gm-sub);padding:4px 0;border-bottom:1px solid var(--gm-border);">${escapeHtml(txt)}</div>`)
            .join("")}
        </div>
      </section>
    `;

    document.getElementById("gm-live-direct")?.addEventListener("click", () => {
      startLiveMatch(state);
      launchArcadeMatch();
    });
    document.getElementById("gm-cup-direct")?.addEventListener("click", launchCupMatch);
    document.getElementById("gm-live-start")?.addEventListener("click", () => {
      startLiveMatch(state);
    });
    document.getElementById("gm-play-1")?.addEventListener("click", () => {
      playOneRound(state);
      saveState();
      render();
    });
    document.getElementById("gm-play-5")?.addEventListener("click", () => {
      for (let i = 0; i < 5 && !state.seasonOver; i++) playOneRound(state);
      saveState();
      render();
    });
    document.getElementById("gm-play-all")?.addEventListener("click", () => {
      while (!state.seasonOver) playOneRound(state);
      saveState();
      render();
    });
    document.getElementById("gm-next-season-btn")?.addEventListener("click", () => {
      startNextSeason(state);
      saveState();
      render();
      showToast(`${state.year} 새 시즌이 시작되었습니다!`);
    });
    main.querySelectorAll("[data-accept-offer]").forEach((btn) => {
      btn.addEventListener("click", () => {
        startNextSeason(state, btn.dataset.acceptOffer);
        saveState();
        render();
        showToast("새 구단 감독으로 부임했습니다!");
      });
    });
  }

  function renderSquadTab(main, teamStats) {
    const sortedSquad = [...state.squad].sort((a, b) => Number(b.starter) - Number(a.starter) || b.ovr - a.ovr);

    main.innerHTML = `
      <section class="gm-card">
        <div class="gm-card-head">
          <h2>전술 & 훈련 설정</h2>
          <button type="button" class="gm-btn-sm is-primary" id="gm-auto-11">✨ 베스트 11 자동 배치</button>
        </div>
        <div class="gm-grid-3">
          <div class="gm-field">
            <label>포메이션</label>
            <select class="gm-select" id="gm-formation">
              ${Object.entries(FORMATIONS)
                .map(([k, v]) => `<option value="${k}" ${state.formation === k ? "selected" : ""}>${v.label}</option>`)
                .join("")}
            </select>
          </div>
          <div class="gm-field">
            <label>전술 철학</label>
            <select class="gm-select" id="gm-tactic">
              ${Object.entries(TACTICS)
                .map(([k, v]) => `<option value="${k}" ${state.tactic === k ? "selected" : ""}>${v.label}</option>`)
                .join("")}
            </select>
          </div>
          <div class="gm-field">
            <label>훈련 중점</label>
            <select class="gm-select" id="gm-training">
              ${Object.entries(TRAININGS)
                .map(([k, v]) => `<option value="${k}" ${state.training === k ? "selected" : ""}>${v.label}</option>`)
                .join("")}
            </select>
          </div>
        </div>
        <div style="font-size:12px;color:var(--gm-sub);">
          선택된 전술: <b>${TACTICS[state.tactic]?.desc}</b> (현재 선발: ${teamStats.startersCount}/11명)
        </div>
      </section>

      <section class="gm-card">
        <div class="gm-card-head">
          <h3>선수단 (${state.squad.length}/${SQUAD_LIMIT}명)</h3>
          <span class="gm-badge">주급 합계 ${formatMoney(state.squad.reduce((a, p) => a + p.wage, 0))}/년</span>
        </div>
        <div class="gm-list">
          ${sortedSquad
            .map((p) => {
              const grp = POS_GROUP[p.pos];
              const posCls = grp === "GK" ? "is-gk" : grp === "DEF" ? "is-def" : grp === "ATT" ? "is-att" : "";
              return `
                <div class="gm-list-item ${p.starter ? "is-starter" : ""}">
                  <div class="gm-player-main">
                    <span class="gm-pos-tag ${posCls}">${p.pos}</span>
                    <div class="gm-ovr-pill">${p.ovr}</div>
                    <div class="gm-player-info">
                      <div class="gm-player-name">${escapeHtml(p.name)} <span style="font-size:11px;color:var(--gm-muted);font-weight:600;">${p.age}세 · POT ${p.pot}</span></div>
                      <div class="gm-player-sub">체력 ${p.stamina}% · ${p.goals}골 ${p.assists}도움 · 계약 ${p.contract}년 · 가치 ${formatMoney(p.value)}${p.rolePromise ? ` · ${p.rolePromise === "starter" ? "주전 보장" : p.rolePromise === "rotation" ? "로테이션" : "백업"}` : ""}</div>
                    </div>
                  </div>
                  <div class="gm-actions-mini">
                    <button type="button" class="gm-mini-btn ${p.starter ? "is-active" : ""}" data-toggle-start="${p.id}">${p.starter ? "선발" : "후보"}</button>
                    <button type="button" class="gm-mini-btn" data-edit-player="${p.id}">✏️</button>
                    <button type="button" class="gm-mini-btn is-danger" data-sell-player="${p.id}">판매</button>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      </section>
    `;

    document.getElementById("gm-formation").addEventListener("change", (e) => {
      state.formation = e.target.value;
      autoPickStarters(state.squad, state.formation);
      saveState();
      render();
    });
    document.getElementById("gm-tactic").addEventListener("change", (e) => {
      state.tactic = e.target.value;
      saveState();
      render();
    });
    document.getElementById("gm-training").addEventListener("change", (e) => {
      state.training = e.target.value;
      saveState();
      render();
    });
    document.getElementById("gm-auto-11").addEventListener("click", () => {
      autoPickStarters(state.squad, state.formation);
      saveState();
      render();
      showToast("포메이션에 맞춰 베스트 11을 자동 배치했어요!");
    });
    main.querySelectorAll("[data-toggle-start]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = state.squad.find((x) => x.id === btn.dataset.toggleStart);
        if (!target) return;
        if (!target.starter && state.squad.filter((x) => x.starter).length >= 11) {
          showToast("선발은 최대 11명까지만 선택할 수 있습니다.");
          return;
        }
        target.starter = !target.starter;
        saveState();
        render();
      });
    });
    main.querySelectorAll("[data-sell-player]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = state.squad.find((x) => x.id === btn.dataset.sellPlayer);
        if (p) openSellNegotiation(p);
      });
    });
    main.querySelectorAll("[data-edit-player]").forEach((btn) => {
      btn.addEventListener("click", () => openPlayerEditModal(btn.dataset.editPlayer));
    });
  }

  function renderMarketTab(main) {
    const bridge = getBridge();
    const curClub = getClub(state.clubId);
    const isNat = !!curClub?.isNational;
    const clubs = bridge.r6.clubs;
    const q = marketQuery.trim().toLowerCase();
    const searchedClubs = q
      ? clubs.filter((c) => c.localName?.toLowerCase().includes(q) || c.name?.toLowerCase().includes(q)).slice(0, 12)
      : [];
    const lifePlayer = bridge?.life?.core?.player || null;
    const lifeOvr =
      lifePlayer && window.__KICKRU_EDITOR__?.calcOvr ? window.__KICKRU_EDITOR__.calcOvr(lifePlayer) : lifePlayer ? 75 : 0;
    const transferWindow = getTransferWindow(state);
    const attraction = clubAttractionScore(state);
    const wageBill = state.squad.reduce((a, p) => a + (p.wage || 0), 0);
    const wageBudget = getWageBudget(state);

    main.innerHTML = `
      ${
        isNat && lifePlayer
          ? `<section class="gm-card" style="border-color:var(--gm-blue);background:var(--gm-blue-soft);">
              <div class="gm-card-head">
                <h2>⭐ 선수 모드 캐릭터 국가대표 즉시 발탁</h2>
                <span class="gm-badge is-blue">OVR ${lifeOvr}</span>
              </div>
              <div style="font-size:12px;color:var(--gm-sub);">
                현재 선수 모드 커리어의 <b>${escapeHtml(lifePlayer.name)}</b> (${lifePlayer.age}세 · ${lifePlayer.position} · OVR ${lifeOvr}) 선수를 대표팀 명단에 합류시킵니다.
              </div>
              <button type="button" class="gm-btn is-blue" id="gm-callup-user-player">📢 ${escapeHtml(lifePlayer.name)} 대표팀 발탁하기</button>
            </section>`
          : ""
      }
      <section class="gm-card">
        <div class="gm-card-head">
          <h2>${isNat ? "🌱 U-23 / U-20 청소년 대표 콜업" : "🌱 유스 아카데미 콜업"}</h2>
          <span class="gm-badge">남은 콜업: ${state.youthPullsRemaining}회 (유스 Lv.${state.facilities.youth})</span>
        </div>
        <p style="margin:0;font-size:12px;color:var(--gm-sub);">${isNat ? "유스 육성 레벨이 높을수록 더 뛰어난 자국 연령별 대표 유망주가 A대표팀에 발탁됩니다." : "유스 아카데미 레벨이 높을수록 더 높은 초기 OVR과 잠재력(최대 99)을 가진 유망주가 발굴됩니다."}</p>
        <button type="button" class="gm-btn is-primary" id="gm-pull-youth" ${state.youthPullsRemaining <= 0 ? "disabled" : ""}>🌱 ${isNat ? "청소년 대표 유망주 발탁하기 (무료)" : "유망주 1군 콜업하기 (무료)"}</button>
      </section>

      <section class="gm-card">
        <div class="gm-card-head">
          <h2>${isNat ? "📣 국내·해외파 자국 선수 차출 풀" : "🔁 이적시장 매물"} (스카우팅 Lv.${state.facilities.scouting})</h2>
          <button type="button" class="gm-btn-sm" id="gm-refresh-market">🔄 ${isNat ? "차출 명단 새로고침" : "스카우트 새로고침"}</button>
        </div>
        <div class="gm-market-summary">
          <span class="gm-stance ${transferWindow.open ? "is-ok" : "is-warn"}">${transferWindow.open ? "🟢 " + transferWindow.label : "🔴 " + transferWindow.label}</span>
          <span>구단 매력도 <b>${attraction}</b></span>
          <span>연간 주급 <b>${formatMoney(wageBill)}</b> / 한도 ${formatMoney(wageBudget)}</span>
          <span>예산 <b>${formatMoney(state.budget)}</b></span>
        </div>
        ${
          !isNat && !transferWindow.open
            ? `<div class="gm-nego-note is-warn">이적시장이 닫혀 있습니다. 지금 영입하면 구단이 이적료 프리미엄(+18%)을 요구하고 선수 의향도 낮아집니다. 자유계약(FA)은 언제든 협상할 수 있습니다.</div>`
            : ""
        }
        <div class="gm-list">
          ${state.market
            .map((p) => {
              const grp = POS_GROUP[p.pos];
              const posCls = grp === "GK" ? "is-gk" : grp === "DEF" ? "is-def" : grp === "ATT" ? "is-att" : "";
              const price = p.askingPrice ?? p.price ?? 0;
              const floor = p.minAccept ?? price;
              const canAfford = state.budget >= floor;
              const interest = clamp(p.interest ?? 50, 1, 99);
              return `
                <div class="gm-list-item">
                  <div class="gm-player-main">
                    <span class="gm-pos-tag ${posCls}">${p.pos}</span>
                    <div class="gm-ovr-pill">${p.ovr}</div>
                    <div class="gm-player-info">
                      <div class="gm-player-name">${escapeHtml(p.name)} <span style="font-size:11px;color:var(--gm-muted);">${p.age}세 · POT ${p.pot}</span></div>
                      <div class="gm-player-sub">${escapeHtml(p.fromClub)} · 계약 ${p.contract}년 · 요구 연봉 ${formatMoney(p.wageDemand || p.wage)}</div>
                      <div class="gm-nego-meta">
                        <span class="gm-stance ${p.isFreeAgent ? "is-ok" : ""}">${p.isFreeAgent ? "FA · 이적료 없음" : "요구 " + formatMoney(price)}</span>
                        <span class="gm-stance">${escapeHtml(p.sellerStance || "협상 가능")}</span>
                        ${p.rivalClub ? `<span class="gm-stance is-danger">경쟁 ${escapeHtml(p.rivalClub)}</span>` : ""}
                      </div>
                      <div class="gm-interest-line">
                        <span>기본 의향</span>
                        <div class="gm-interest-bar"><i style="width:${interest}%"></i></div>
                        <b>${interest}%</b>
                      </div>
                    </div>
                  </div>
                  <button type="button" class="gm-mini-btn is-active" ${isNat ? `data-buy-player="${p.id}"` : `data-negotiate="${p.id}"`} ${!isNat && !canAfford ? "disabled" : ""}>
                    ${isNat ? "대표팀 차출" : p.isFreeAgent ? "FA 협상" : "협상"}
                  </button>
                </div>
              `;
            })
            .join("")}
        </div>
      </section>

      <section class="gm-card">
        <div class="gm-card-head">
          <h3>${isNat ? "🌟 해외파 · 클럽 소속 자국 에이스 특별 차출" : "🔍 타 구단 에이스 특별 스카우트"}</h3>
        </div>
        <input type="search" class="gm-input" id="gm-scout-search" placeholder="구단 검색 (예: 레알 마드리드, 맨시티, 전북...)" value="${escapeHtml(marketQuery)}" />
        ${
          searchedClubs.length
            ? `<div class="gm-list">
                ${searchedClubs
                  .map((c) => {
                    const estOvr = clamp((c.strength || 70) + 4, 58, 94);
                    const estPrice = isNat ? 0 : Math.round((estimatePlayerValue(estOvr, 24, estOvr + 3) * 1.1) / 5000000) * 5000000;
                    return `
                      <div class="gm-list-item">
                        <div class="gm-player-main">
                          ${clubLogoHtml(c.id, true)}
                          <div class="gm-player-info">
                            <div class="gm-player-name">${escapeHtml(c.localName)} ${isNat ? "자국 해외파" : "에이스 영입"} (OVR ${estOvr})</div>
                            <div class="gm-player-sub">${isNat ? "이적료 무료 · 즉시 소집" : "예상 이적료 " + formatMoney(estPrice) + " · 핵심 선수라 협상 필요"}</div>
                          </div>
                        </div>
                        <button type="button" class="gm-mini-btn is-active" data-poach-club="${c.id}" ${!isNat && state.budget < estPrice * 0.7 ? "disabled" : ""}>${isNat ? "차출" : "협상"}</button>
                      </div>
                    `;
                  })
                  .join("")}
              </div>`
            : `<div style="font-size:12px;color:var(--gm-muted);">${isNat ? "구단 이름을 입력하면 해당 구단 스타일의 자국 국적 선수를 즉시 차출합니다." : "구단 이름을 입력하면 해당 구단의 핵심 선수와 이적료·연봉을 협상할 수 있습니다."}</div>`
        }
      </section>
    `;

    document.getElementById("gm-callup-user-player")?.addEventListener("click", () => {
      if (!lifePlayer) return;
      const existing = state.squad.find((x) => x.isUserPlayer || x.name === lifePlayer.name);
      if (existing) {
        existing.ovr = clamp(Math.round(lifeOvr), 42, 99);
        existing.pot = clamp(Math.round(lifePlayer.potential || 99), existing.ovr, 99);
        existing.age = Math.round(lifePlayer.age || existing.age);
        existing.pos = lifePlayer.position || existing.pos;
        existing.stamina = 100;
        existing.starter = true;
      } else if (state.squad.length >= SQUAD_LIMIT) {
        showToast(`선수단 정원(${SQUAD_LIMIT}명)이 가득 찼습니다. 먼저 선수를 방출하세요.`);
        return;
      } else {
        const summoned = makePlayer(lifePlayer.position || "ST", lifeOvr, curClub.country, {
          name: lifePlayer.name,
          age: Math.round(lifePlayer.age || 20),
          ovr: clamp(Math.round(lifeOvr), 42, 99),
          pot: clamp(Math.round(lifePlayer.potential || 99), Math.round(lifeOvr), 99),
          forceNationality: true,
        });
        summoned.isUserPlayer = true;
        state.squad.unshift(summoned);
      }
      state.news.unshift(`⭐ ${lifePlayer.name}(OVR ${lifeOvr}) 선수가 ${curClub.localName}에 소집되었습니다!`);
      saveState();
      render();
      showToast(`${lifePlayer.name} 국가대표 소집 완료!`);
    });

    document.getElementById("gm-pull-youth").addEventListener("click", () => {
      if (state.youthPullsRemaining <= 0) return;
      if (state.squad.length >= SQUAD_LIMIT) {
        showToast(`선수단 정원(${SQUAD_LIMIT}명)이 가득 찼습니다. 먼저 선수를 방출하세요.`);
        return;
      }
      state.youthPullsRemaining--;
      const yLv = state.facilities.youth || 1;
      const ovr = clamp(54 + yLv * 2 + randInt(-2, 5), 52, 85);
      const pot = clamp(76 + yLv * 2 + randInt(0, 12), ovr + 5, 99);
      const country = curClub?.country || "kr";
      const youth = makePlayer(pick(POS_LIST), ovr, country, { age: randInt(16, 18), ovr, pot, forceNationality: isNat });
      state.squad.push(youth);
      state.news.unshift(`🌱 ${youth.name}(${youth.pos}, OVR ${youth.ovr}/POT ${youth.pot})를 대표 명단에 콜업했습니다!`);
      saveState();
      render();
      showToast(`유망주 ${youth.name} (POT ${youth.pot}) 콜업 완료!`);
    });

    document.getElementById("gm-refresh-market").addEventListener("click", () => {
      state.market = generateMarketPool(state);
      saveState();
      render();
      showToast("새로운 차출/이적 리스트를 불러왔습니다.");
    });

    main.querySelectorAll("[data-negotiate]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = state.market.find((x) => x.id === btn.dataset.negotiate);
        if (p) openTransferNegotiation(p, { fromMarket: true });
      });
    });

    main.querySelectorAll("[data-buy-player]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = state.market.findIndex((x) => x.id === btn.dataset.buyPlayer);
        if (idx < 0) return;
        const p = state.market[idx];
        if (state.squad.length >= SQUAD_LIMIT) {
          showToast(`선수단 정원(${SQUAD_LIMIT}명)이 가득 찼습니다.`);
          return;
        }
        ["price", "isFreeAgent", "fromClub", "askingPrice", "wageDemand", "agentFee", "interest", "minAccept", "sellerStance", "rivalClub", "sellerStrength", "fromClubId", "ambition", "moneyMotivation", "loyalty"].forEach((k) => delete p[k]);
        state.squad.push(p);
        state.market.splice(idx, 1);
        state.news.unshift(`📣 ${p.name}(${p.pos}, OVR ${p.ovr}) 선수를 대표팀에 차출했습니다!`);
        saveState();
        render();
        showToast(`${p.name} 대표팀 차출 완료!`);
      });
    });

    document.getElementById("gm-scout-search").addEventListener("input", (e) => {
      marketQuery = e.target.value;
      render();
      const inp = document.getElementById("gm-scout-search");
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });

    main.querySelectorAll("[data-poach-club]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const c = getClub(btn.dataset.poachClub);
        if (!c) return;
        const estOvr = clamp((c.strength || 70) + 4, 58, 94);

        if (!isNat) {
          if (state.squad.length >= SQUAD_LIMIT) {
            showToast(`선수단 정원(${SQUAD_LIMIT}명)이 가득 찼습니다.`);
            return;
          }
          const ace = makePlayer(pick(["ST", "LW", "CAM", "CM", "CB"]), estOvr, c.country, {
            age: randInt(21, 27),
            ovr: estOvr,
            pot: clamp(estOvr + 3, estOvr, 99),
          });
          attachMarketTerms(state, ace, {
            sellerStrength: c.strength || 70,
            fromClub: c.localName,
            fromClubId: c.id,
          });
          openTransferNegotiation(ace, { fromMarket: false });
          return;
        }

        if (state.squad.length >= SQUAD_LIMIT) {
          showToast(`선수단 정원(${SQUAD_LIMIT}명)이 가득 찼습니다.`);
          return;
        }
        const ace = makePlayer(pick(["ST", "LW", "CAM", "CM", "CB"]), estOvr, curClub.country, {
          age: randInt(21, 27),
          ovr: estOvr,
          pot: clamp(estOvr + 3, estOvr, 99),
          forceNationality: true,
        });
        state.squad.push(ace);
        state.news.unshift(`💎 ${c.localName} 스타일 자국 에이스 ${ace.name}(OVR ${ace.ovr}) 선수를 대표팀에 차출했습니다!`);
        saveState();
        render();
        showToast(`${ace.name} 차출 완료!`);
      });
    });
  }

  // ── Transfer negotiation modal ─────────────────────────────────────
  function openTransferNegotiation(player, opts = {}) {
    if (!player || !state) return;
    if (state.squad.length >= SQUAD_LIMIT) {
      showToast(`선수단 정원(${SQUAD_LIMIT}명)이 가득 찼습니다. 먼저 선수를 방출하세요.`);
      return;
    }
    const demand = player.wageDemand || estimatePlayerWage(player.ovr);
    negotiation = {
      player,
      fromMarket: opts.fromMarket !== false,
      stage: player.isFreeAgent ? "personal" : "club",
      ask: player.askingPrice ?? player.price ?? 0,
      minAccept: player.minAccept ?? Math.round((player.askingPrice || player.price || 0) * 0.8),
      fee: player.isFreeAgent ? 0 : null,
      agentFee: player.agentFee || 0,
      clubRounds: 0,
      personalRounds: 0,
      offer: {
        wage: Math.round(demand / 1000000) * 1000000,
        years: player.age >= 31 ? 2 : player.age <= 22 ? 5 : 4,
        role: "starter",
        bonus: 0,
      },
      message: player.isFreeAgent
        ? "자유계약 선수입니다. 개인 조건만 합의하면 바로 영입할 수 있습니다."
        : "판매 구단과 이적료를 먼저 협상하세요.",
      messageTone: "info",
      rival: player.rivalClub || null,
    };
    renderNegotiationModal();
  }

  function closeNegotiation() {
    negotiation = null;
    document.getElementById("gm-nego-modal")?.remove();
  }

  function readFeeInput() {
    const el = document.getElementById("gm-nego-fee");
    return Math.max(0, Math.round(Number(el?.value || 0) * 1e8));
  }

  function readPersonalOffer() {
    const wage = Math.max(0, Math.round(Number(document.getElementById("gm-nego-wage")?.value || 0) * 1e4));
    const years = clamp(Math.round(Number(document.getElementById("gm-nego-years")?.value || 3)), 1, 5);
    const role = document.getElementById("gm-nego-role")?.value || "starter";
    const bonus = Math.max(0, Math.round(Number(document.getElementById("gm-nego-bonus")?.value || 0) * 1e4));
    return { wage, years, role, bonus };
  }

  function updateNegoPreview() {
    if (!negotiation || negotiation.stage !== "personal") return;
    const p = negotiation.player;
    const offer = readPersonalOffer();
    negotiation.offer = offer;
    const need = 62 + Math.round((p.ambition || 0.5) * 6);
    const interest = computeTransferInterest(p, state, offer);
    const fill = document.getElementById("gm-nego-interest-fill");
    const val = document.getElementById("gm-nego-interest-val");
    const reasonsEl = document.getElementById("gm-nego-reasons");
    const bonusEl = document.getElementById("gm-nego-bonus-val");
    const totalEl = document.getElementById("gm-nego-total");
    if (val) val.textContent = `${interest}% / 필요 ${need}%`;
    if (fill) {
      fill.style.width = `${interest}%`;
      fill.style.background =
        interest >= need
          ? "linear-gradient(90deg,#22a085,#10b981)"
          : interest >= need - 10
          ? "linear-gradient(90deg,#d97706,#fbbf24)"
          : "linear-gradient(90deg,#e11d48,#fb7185)";
    }
    if (reasonsEl) {
      reasonsEl.innerHTML =
        interest >= need
          ? "✅ 선수가 이 조건을 받아들일 것으로 보입니다."
          : "❗ " +
            (transferInterestReasons(p, state, offer).join(" · ") || "아직 구단의 비전에 확신이 부족합니다.");
    }
    if (bonusEl) bonusEl.textContent = formatMoney(offer.bonus);
    if (totalEl) totalEl.textContent = formatMoney((negotiation.fee || 0) + (negotiation.agentFee || 0) + offer.bonus);
  }

  function renderNegotiationModal() {
    if (!negotiation || !state) return;
    const p = negotiation.player;
    const win = getTransferWindow(state);
    const attraction = clubAttractionScore(state);
    const demand = p.wageDemand || estimatePlayerWage(p.ovr);
    const interest = computeTransferInterest(p, state, negotiation.offer);
    const need = 62 + Math.round((p.ambition || 0.5) * 6);
    const wageBill = state.squad.reduce((a, x) => a + (x.wage || 0), 0);
    const wageBudget = getWageBudget(state);
    const competitors = state.squad.filter(
      (x) => POS_GROUP[x.pos] === POS_GROUP[p.pos] && x.ovr >= p.ovr - 3
    ).length;
    const step = negotiation.stage === "club" ? "1" : "2";
    const msgCls =
      negotiation.messageTone === "ok"
        ? "is-ok"
        : negotiation.messageTone === "bad"
        ? "is-bad"
        : negotiation.messageTone === "warn"
        ? "is-warn"
        : "";

    let modal = document.getElementById("gm-nego-modal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "gm-nego-modal";
      modal.className = "gm-modal-backdrop";
      document.body.appendChild(modal);
    }

    const clubPanel = `
      <div class="gm-nego-section">
        <div class="gm-nego-row">
          <div>
            <div class="gm-nego-label">판매 구단 요구액</div>
            <div class="gm-nego-ask">${formatMoney(negotiation.ask)}</div>
          </div>
          <span class="gm-stance is-warn">${escapeHtml(p.sellerStance || "협상 가능")}</span>
        </div>
        <div class="gm-nego-label">이적료 제안 (억 원)</div>
        <input type="number" class="gm-input" id="gm-nego-fee" min="0" step="1" value="${Math.round((negotiation.ask / 1e8) * 10) / 10}" />
        <div class="gm-nego-quick">
          <button type="button" class="gm-mini-btn" data-fee-adj="-10">-10%</button>
          <button type="button" class="gm-mini-btn" data-fee-adj="-5">-5%</button>
          <button type="button" class="gm-mini-btn" data-fee-set="ask">요구액</button>
          <button type="button" class="gm-mini-btn" data-fee-adj="10">+10%</button>
        </div>
        <div class="gm-nego-note">에이전트 수수료 ${formatMoney(negotiation.agentFee)} 별도 · 보유 예산 ${formatMoney(state.budget)}</div>
        <div class="gm-nego-note ${win.open ? "" : "is-warn"}">${win.open ? "이적시장이 열려 있어 정상 협상이 가능합니다." : "이적시장 마감 기간이라 판매 구단이 프리미엄을 요구합니다."}</div>
        ${negotiation.rival ? `<div class="gm-nego-note is-bad">⚔️ ${escapeHtml(negotiation.rival)}도 이 선수를 노리고 있습니다. 협상이 길어지면 빼앗길 수 있습니다.</div>` : ""}
        <button type="button" class="gm-btn is-primary" id="gm-nego-offer-club">📨 구단에 제안하기</button>
      </div>
    `;

    const personalPanel = `
      <div class="gm-nego-section">
        <div class="gm-nego-row">
          <div>
            <div class="gm-nego-label">선수 요구 연봉</div>
            <div class="gm-nego-ask">${formatMoney(demand)}</div>
          </div>
          <div style="text-align:right;">
            <div class="gm-nego-label">합의된 이적료</div>
            <b>${formatMoney(negotiation.fee || 0)}</b>
          </div>
        </div>
        <div class="gm-nego-label">제시 연봉 (만 원)</div>
        <input type="number" class="gm-input" id="gm-nego-wage" min="0" step="100" value="${Math.round(negotiation.offer.wage / 1e4)}" />
        <div class="gm-nego-quick">
          <button type="button" class="gm-mini-btn" data-wage-adj="0">요구액</button>
          <button type="button" class="gm-mini-btn" data-wage-adj="5">+5%</button>
          <button type="button" class="gm-mini-btn" data-wage-adj="10">+10%</button>
          <button type="button" class="gm-mini-btn" data-wage-adj="20">+20%</button>
        </div>
        <div class="gm-grid-2">
          <div class="gm-field">
            <label>계약 기간</label>
            <select class="gm-select" id="gm-nego-years">
              ${[1, 2, 3, 4, 5].map((y) => `<option value="${y}" ${negotiation.offer.years === y ? "selected" : ""}>${y}년</option>`).join("")}
            </select>
          </div>
          <div class="gm-field">
            <label>역할 보장</label>
            <select class="gm-select" id="gm-nego-role">
              <option value="starter" ${negotiation.offer.role === "starter" ? "selected" : ""}>주전 보장</option>
              <option value="rotation" ${negotiation.offer.role === "rotation" ? "selected" : ""}>로테이션</option>
              <option value="backup" ${negotiation.offer.role === "backup" ? "selected" : ""}>백업</option>
            </select>
          </div>
        </div>
        <div class="gm-nego-label">사이닝 보너스 (만 원, 선택)</div>
        <input type="number" class="gm-input" id="gm-nego-bonus" min="0" step="100" value="${Math.round(negotiation.offer.bonus / 1e4)}" />
        <div class="gm-nego-gauge">
          <div class="gm-nego-row">
            <span class="gm-nego-label">선수 의향</span>
            <b id="gm-nego-interest-val">${interest}% / 필요 ${need}%</b>
          </div>
          <div class="gm-interest-bar"><i id="gm-nego-interest-fill" style="width:${interest}%"></i></div>
          <div class="gm-nego-reasons" id="gm-nego-reasons">${
            interest >= need
              ? "✅ 선수가 이 조건을 받아들일 것으로 보입니다."
              : "❗ " +
                (transferInterestReasons(p, state, negotiation.offer).join(" · ") || "아직 구단의 비전에 확신이 부족합니다.")
          }</div>
        </div>
        <div class="gm-nego-note">동일 포지션 경쟁: OVR ${p.ovr - 3} 이상 ${competitors}명 · 주전 보장과 출전 시간이 협상에 영향을 줍니다.</div>
        <div class="gm-nego-note">총 지출: 이적료 ${formatMoney(negotiation.fee || 0)} + 에이전트 ${formatMoney(negotiation.agentFee)} + 보너스 <b id="gm-nego-bonus-val">${formatMoney(negotiation.offer.bonus)}</b> = <b id="gm-nego-total">${formatMoney((negotiation.fee || 0) + negotiation.agentFee + negotiation.offer.bonus)}</b> · 예산 ${formatMoney(state.budget)}</div>
        <div class="gm-nego-note ${wageBill + negotiation.offer.wage > wageBudget ? "is-bad" : ""}">현재 연간 주급 ${formatMoney(wageBill)} / 구단 한도 ${formatMoney(wageBudget)}</div>
        <button type="button" class="gm-btn is-primary" id="gm-nego-offer-personal">✍️ 개인 조건 제안하기</button>
        ${
          negotiation.fee != null && !p.isFreeAgent
            ? `<button type="button" class="gm-btn-sm" id="gm-nego-back">← 구단 협상으로 돌아가기</button>`
            : ""
        }
      </div>
    `;

    modal.innerHTML = `
      <div class="gm-modal-box gm-nego-box">
        <div class="gm-card-head">
          <h3>🤝 ${escapeHtml(p.name)} 영입 협상</h3>
          <button type="button" class="gm-btn-sm" id="gm-nego-close">닫기</button>
        </div>
        <div class="gm-nego-steps">
          <span class="${step === "1" ? "is-active" : "is-done"}">1 구단 협상</span>
          <span class="${step === "2" ? "is-active" : ""}">2 선수 개인 조건</span>
        </div>
        <div class="gm-nego-player">
          <div class="gm-ovr-pill">${p.ovr}</div>
          <div class="gm-player-info">
            <div class="gm-player-name">${escapeHtml(p.name)} <span style="font-size:11px;color:var(--gm-muted);">${p.age}세 · ${p.pos} · POT ${p.pot}</span></div>
            <div class="gm-player-sub">${escapeHtml(p.fromClub || "자유계약")} · 계약 ${p.contract}년 · 가치 ${formatMoney(p.value)}</div>
          </div>
        </div>
        <div class="gm-market-summary">
          <span>구단 매력도 <b>${attraction}</b></span>
          <span>주급 한도 <b>${formatMoney(wageBudget)}</b></span>
          <span>현재 주급 <b>${formatMoney(wageBill)}</b></span>
          <span class="${win.open ? "is-ok" : "is-warn"}">${win.open ? win.label : win.label + " (+18%)"}</span>
        </div>
        ${negotiation.message ? `<div class="gm-nego-msg ${msgCls}">${escapeHtml(negotiation.message)}</div>` : ""}
        ${negotiation.stage === "club" ? clubPanel : personalPanel}
      </div>
    `;

    modal.onclick = (e) => {
      if (e.target === modal) closeNegotiation();
    };
    document.getElementById("gm-nego-close").addEventListener("click", closeNegotiation);

    if (negotiation.stage === "club") {
      document.getElementById("gm-nego-offer-club").addEventListener("click", submitClubOffer);
      modal.querySelectorAll("[data-fee-adj]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const el = document.getElementById("gm-nego-fee");
          if (!el) return;
          const cur = Math.max(0, Number(el.value || 0));
          el.value = String(Math.max(0, Math.round(cur * (1 + Number(btn.dataset.feeAdj) / 100) * 10) / 10));
        });
      });
      modal.querySelectorAll("[data-fee-set]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const el = document.getElementById("gm-nego-fee");
          if (el) el.value = String(Math.round((negotiation.ask / 1e8) * 10) / 10);
        });
      });
    } else {
      ["gm-nego-wage", "gm-nego-bonus"].forEach((id) => {
        document.getElementById(id)?.addEventListener("input", updateNegoPreview);
      });
      ["gm-nego-years", "gm-nego-role"].forEach((id) => {
        document.getElementById(id)?.addEventListener("change", updateNegoPreview);
      });
      document.getElementById("gm-nego-offer-personal").addEventListener("click", submitPersonalOffer);
      document.getElementById("gm-nego-back")?.addEventListener("click", () => {
        negotiation.stage = "club";
        negotiation.message = "다시 판매 구단과 이적료 협상을 진행합니다.";
        negotiation.messageTone = "info";
        renderNegotiationModal();
      });
      modal.querySelectorAll("[data-wage-adj]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const el = document.getElementById("gm-nego-wage");
          if (!el) return;
          const adj = Number(btn.dataset.wageAdj);
          const base = adj === 0 ? demand : Math.max(0, Number(el.value || 0) * 1e4 * (1 + adj / 100));
          el.value = String(Math.max(0, Math.round(base / 1e4)));
          updateNegoPreview();
        });
      });
      updateNegoPreview();
    }
  }

  function submitClubOffer() {
    const n = negotiation;
    if (!n) return;
    const p = n.player;
    const fee = readFeeInput();
    const total = fee + (n.agentFee || 0);
    if (state.budget < total) {
      n.message = `예산이 부족합니다. 필요 금액 ${formatMoney(total)} / 보유 ${formatMoney(state.budget)}`;
      n.messageTone = "bad";
      renderNegotiationModal();
      return;
    }

    if (fee >= n.ask * 0.995) {
      n.fee = fee;
      n.stage = "personal";
      n.message = `구단이 ${formatMoney(fee)} 이적료 제안을 수락했습니다. 이제 선수와 개인 조건을 협상하세요.`;
      n.messageTone = "ok";
    } else if (fee >= n.minAccept) {
      n.fee = fee;
      n.ask = Math.round(((n.ask + fee) / 2) / 5000000) * 5000000;
      n.clubRounds++;
      p.askingPrice = n.ask;
      n.minAccept = Math.round(n.ask * 0.8);
      n.message =
        n.clubRounds >= 3
          ? `구단이 마지막으로 ${formatMoney(n.ask)}를 요구합니다. 이 금액 이상이면 수락하겠다고 합니다.`
          : `구단이 ${formatMoney(fee)} 제안을 거절하고 ${formatMoney(n.ask)}를 역제안했습니다. (${n.clubRounds}/3)`;
      n.messageTone = "warn";
    } else {
      n.clubRounds++;
      n.ask = Math.round((n.ask * (n.clubRounds >= 3 ? 1.08 : 1.04)) / 5000000) * 5000000;
      n.minAccept = Math.round(n.ask * 0.8);
      p.askingPrice = n.ask;
      n.message =
        n.clubRounds >= 3
          ? `구단이 협상 중단을 선언했습니다. 요구액이 ${formatMoney(n.ask)}로 올랐습니다.`
          : `구단이 ${formatMoney(fee)} 제안을 거절했습니다. 요구액이 ${formatMoney(n.ask)}로 상승했습니다.`;
      n.messageTone = "bad";
    }

    if (n.stage === "club" && n.rival && n.clubRounds >= 2 && Math.random() < 0.4) {
      const rival = n.rival;
      state.market = state.market.filter((x) => x.id !== p.id);
      state.news.unshift(`😖 ${p.name} 선수가 ${rival}의 더 나은 제안을 받아들여 영입 경쟁에서 밀렸습니다.`);
      saveState();
      negotiation = null;
      document.getElementById("gm-nego-modal")?.remove();
      render();
      showToast(`${p.name} 선수가 ${rival}로 향했습니다.`);
      return;
    }
    renderNegotiationModal();
  }

  function submitPersonalOffer() {
    const n = negotiation;
    if (!n) return;
    const p = n.player;
    const offer = readPersonalOffer();
    n.offer = offer;
    const interest = computeTransferInterest(p, state, offer);
    const need = 62 + Math.round((p.ambition || 0.5) * 6);
    const total = (n.fee || 0) + (n.agentFee || 0) + offer.bonus;
    const wageBill = state.squad.reduce((a, x) => a + (x.wage || 0), 0);
    const wageBudget = getWageBudget(state);

    if (state.budget < total) {
      n.message = `예산이 부족합니다. 필요 금액 ${formatMoney(total)} / 보유 ${formatMoney(state.budget)}`;
      n.messageTone = "bad";
      renderNegotiationModal();
      return;
    }
    if (wageBill + offer.wage > wageBudget) {
      n.message = `구단 주급 한도(${formatMoney(wageBudget)})를 초과합니다. 다른 선수를 방출하거나 연봉을 낮춰야 합니다.`;
      n.messageTone = "bad";
      renderNegotiationModal();
      return;
    }

    if (interest >= need) {
      completeTransfer();
      return;
    }

    n.personalRounds++;
    const reasons = transferInterestReasons(p, state, offer);
    if (n.personalRounds >= 3) {
      p.interest = clamp((p.interest || 50) - 12, 1, 99);
      n.message = `선수가 협상 중단을 선언했습니다. ${reasons.join(" · ") || "구단의 비전에 확신이 부족합니다."}`;
      n.messageTone = "bad";
    } else if (need - interest <= 9) {
      const newDemand = Math.round(((p.wageDemand || estimatePlayerWage(p.ovr)) * 1.05) / 1000000) * 1000000;
      p.wageDemand = newDemand;
      n.offer.wage = Math.max(n.offer.wage, newDemand);
      n.message = `선수가 ${formatMoney(newDemand)} 연봉을 요구하며 역제안했습니다. (+5%)`;
      n.messageTone = "warn";
    } else {
      n.message = `선수가 제안을 거절했습니다. ${reasons.join(" · ") || "구단의 비전에 확신이 부족합니다."}`;
      n.messageTone = "bad";
    }
    renderNegotiationModal();
  }

  function completeTransfer() {
    const n = negotiation;
    if (!n) return;
    const p = n.player;
    const fee = n.fee || 0;
    const agent = n.agentFee || 0;
    const bonus = n.offer.bonus || 0;
    const total = fee + agent + bonus;
    if (state.budget < total) {
      n.message = `예산이 부족합니다. 필요 금액 ${formatMoney(total)} / 보유 ${formatMoney(state.budget)}`;
      n.messageTone = "bad";
      renderNegotiationModal();
      return;
    }
    if (state.squad.length >= SQUAD_LIMIT) {
      n.message = `선수단 정원(${SQUAD_LIMIT}명)이 가득 찼습니다. 먼저 선수를 방출하세요.`;
      n.messageTone = "bad";
      renderNegotiationModal();
      return;
    }

    const fromLabel = p.fromClub || "자유계약";
    state.budget -= total;
    p.wage = n.offer.wage;
    p.contract = n.offer.years;
    p.rolePromise = n.offer.role;
    p.morale = n.offer.role === "backup" ? 72 : 88;
    p.starter = n.offer.role === "starter" && state.squad.filter((x) => x.starter).length < 11;
    [
      "price",
      "askingPrice",
      "isFreeAgent",
      "fromClub",
      "fromClubId",
      "sellerStrength",
      "wageDemand",
      "agentFee",
      "interest",
      "ambition",
      "moneyMotivation",
      "loyalty",
      "minAccept",
      "sellerStance",
      "rivalClub",
    ].forEach((k) => delete p[k]);
    state.squad.push(p);
    state.market = state.market.filter((x) => x.id !== p.id);
    state.news.unshift(
      `✍️ ${p.name}(${p.pos}, OVR ${p.ovr}) 영입 완료! 이적료 ${formatMoney(fee)} · 에이전트 ${formatMoney(agent)} · 연봉 ${formatMoney(p.wage)} · ${p.contract}년 계약 (${fromLabel})`
    );
    saveState();
    negotiation = null;
    document.getElementById("gm-nego-modal")?.remove();
    render();
    showToast(`${p.name} 영입 협상 성공!`);
  }

  // ── Outgoing transfer offers ───────────────────────────────────────
  function openSellNegotiation(player) {
    if (!state || !player) return;
    if (state.squad.length <= 13) {
      showToast("최소 13명의 선수가 필요합니다.");
      return;
    }
    const win = getTransferWindow(state);
    const ageMult = player.age <= 21 ? 1.18 : player.age <= 25 ? 1.08 : player.age <= 28 ? 1 : player.age <= 31 ? 0.78 : 0.5;
    const contractMult = player.contract <= 1 ? 0.55 : player.contract === 2 ? 0.85 : player.contract >= 4 ? 1.05 : 1;
    const form = player.apps > 0 ? clamp((player.goals + player.assists) / player.apps, 0, 1) : 0.25;
    const coreValue = player.value * ageMult * contractMult * (1 + form * 0.15) * (win.open ? 1 : 0.85);
    const pool = (getBridge()?.r6?.clubs || []).filter((c) => !c.isNational && c.id !== state.clubId);
    const offers = [];
    const used = new Set();
    for (let i = 0; i < 3 && pool.length; i++) {
      let c = pick(pool);
      let guard = 0;
      while (used.has(c.id) && guard++ < 20) c = pick(pool);
      used.add(c.id);
      const mult = [0.88, 0.98, 1.08][i] * (0.95 + Math.random() * 0.1);
      offers.push({
        club: c,
        fee: Math.max(10000000, Math.round((coreValue * mult) / 1000000) * 1000000),
      });
    }
    offers.sort((a, b) => b.fee - a.fee);
    const isCore =
      player.starter &&
      [...state.squad].sort((a, b) => b.ovr - a.ovr).slice(0, 3).some((x) => x.id === player.id);

    const modal = document.createElement("div");
    modal.id = "gm-sell-modal";
    modal.className = "gm-modal-backdrop";
    modal.innerHTML = `
      <div class="gm-modal-box gm-nego-box">
        <div class="gm-card-head">
          <h3>💸 ${escapeHtml(player.name)} 매각 협상</h3>
          <button type="button" class="gm-btn-sm" id="gm-sell-close">닫기</button>
        </div>
        <div class="gm-nego-player">
          <div class="gm-ovr-pill">${player.ovr}</div>
          <div class="gm-player-info">
            <div class="gm-player-name">${escapeHtml(player.name)} <span style="font-size:11px;color:var(--gm-muted);">${player.age}세 · ${player.pos} · POT ${player.pot}</span></div>
            <div class="gm-player-sub">가치 ${formatMoney(player.value)} · 계약 ${player.contract}년 · ${player.goals}골 ${player.assists}도움</div>
          </div>
        </div>
        <div class="gm-market-summary">
          <span>${win.open ? "🟢 이적시장 열림" : "🔴 시장 마감 (-15%)"}</span>
          <span>나이 보정 <b>${Math.round(ageMult * 100)}%</b></span>
          <span>계약 보정 <b>${Math.round(contractMult * 100)}%</b></span>
          <span>현재 주급 <b>${formatMoney(player.wage)}</b></span>
        </div>
        ${
          isCore
            ? `<div class="gm-nego-note is-warn">⚠️ 핵심 선수입니다. 매각하면 팬 지지도와 이사회 신뢰, 선수단 사기가 하락합니다.</div>`
            : ""
        }
        <div class="gm-list">
          ${offers
            .map(
              (o, i) => `
              <div class="gm-list-item">
                <div class="gm-player-main">
                  ${clubLogoHtml(o.club.id, true)}
                  <div class="gm-player-info">
                    <div class="gm-player-name">${escapeHtml(o.club.localName)}</div>
                    <div class="gm-player-sub">제안 이적료 ${formatMoney(o.fee)}</div>
                  </div>
                </div>
                <button type="button" class="gm-mini-btn is-active" data-accept-offer="${i}">수락</button>
              </div>
            `
            )
            .join("")}
        </div>
        <div class="gm-nego-note">마음에 드는 제안이 없으면 기다렸다가 다시 협상할 수 있습니다. 계약 기간이 짧거나 나이가 많을수록 이적료가 낮아집니다.</div>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => modal.remove();
    modal.onclick = (e) => {
      if (e.target === modal) close();
    };
    document.getElementById("gm-sell-close").addEventListener("click", close);
    modal.querySelectorAll("[data-accept-offer]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const o = offers[Number(btn.dataset.acceptOffer)];
        if (!o) return;
        const idx = state.squad.findIndex((x) => x.id === player.id);
        if (idx < 0) return;
        state.squad.splice(idx, 1);
        state.budget += o.fee;
        if (isCore) {
          state.boardTrust = clamp(state.boardTrust - 2, 0, 100);
          state.fanSupport = clamp(state.fanSupport - 3, 0, 100);
          state.teamMorale = clamp(state.teamMorale - 2, 20, 100);
        }
        state.news.unshift(
          `💸 ${player.name} 선수를 ${o.club.localName}에 ${formatMoney(o.fee)}에 매각했습니다.${isCore ? " (핵심 선수 이탈)" : ""}`
        );
        saveState();
        close();
        render();
        showToast(`${player.name} 매각 완료 (+${formatMoney(o.fee)})`);
      });
    });
  }

  function renderFacilitiesTab(main) {
    const annualWages = state.squad.reduce((a, p) => a + p.wage, 0);

    main.innerHTML = `
      <section class="gm-card">
        <div class="gm-card-head">
          <h2>구단 재정 현황</h2>
          <span class="gm-badge is-blue">${formatMoney(state.budget)}</span>
        </div>
        <div class="gm-grid-2">
          <div class="gm-kpi"><small>선수단 총 연간 주급</small><strong>${formatMoney(annualWages)}</strong></div>
          <div class="gm-kpi"><small>경기당 홈 입장 수익</small><strong>${formatMoney((80000000 + state.facilities.stadium * 95000000) * (state.manager.trait === "tycoon" ? 1.25 : 1))}</strong></div>
        </div>
      </section>

      <section class="gm-card">
        <div class="gm-card-head">
          <h2>🏟️ 구단 시설 투자 (Lv.1 ~ Lv.10)</h2>
        </div>
        <div class="gm-list">
          ${FACILITY_INFO.map((f) => {
            const lv = state.facilities[f.key] || 1;
            const cost = lv >= 10 ? 0 : Math.round(Math.pow(lv, 2.2) * 800000000);
            return `
              <div class="gm-list-item">
                <div class="gm-player-info">
                  <div class="gm-player-name">${f.name} <span class="gm-badge">Lv.${lv} / 10</span></div>
                  <div class="gm-player-sub">${f.desc}</div>
                </div>
                <button type="button" class="gm-mini-btn is-active" data-upgrade-fac="${f.key}" ${lv >= 10 || state.budget < cost ? "disabled" : ""}>
                  ${lv >= 10 ? "MAX" : formatMoney(cost)}
                </button>
              </div>
            `;
          }).join("")}
        </div>
      </section>
    `;

    main.querySelectorAll("[data-upgrade-fac]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const key = btn.dataset.upgradeFac;
        const lv = state.facilities[key] || 1;
        if (lv >= 10) return;
        const cost = Math.round(Math.pow(lv, 2.2) * 800000000);
        if (state.budget < cost) {
          showToast("예산이 부족합니다.");
          return;
        }
        state.budget -= cost;
        state.facilities[key] = lv + 1;
        state.news.unshift(`구단 시설 업그레이드! Lv.${lv + 1} 달성.`);
        saveState();
        render();
        showToast(`시설 레벨 Lv.${lv + 1} 업그레이드 완료!`);
      });
    });
  }

  function renderLeagueTab(main) {
    const league = getLeague(state.leagueId);
    const sorted = sortTable(state.table);
    const totalGames = state.manager.wins + state.manager.draws + state.manager.losses;
    const winRate = totalGames ? ((state.manager.wins / totalGames) * 100).toFixed(1) : "0.0";

    main.innerHTML = `
      <section class="gm-card">
        <div class="gm-card-head">
          <h2>${escapeHtml(league?.name || "리그 순위표")} (${league?.tier || 1}부)</h2>
          <span class="gm-badge">상위 2팀 승격 / 하위 2팀 강등</span>
        </div>
        <div class="gm-table-wrap">
          <table class="gm-table">
            <thead>
              <tr><th>#</th><th style="text-align:left;">팀</th><th>경기</th><th>승</th><th>무</th><th>패</th><th>득실</th><th>승점</th></tr>
            </thead>
            <tbody>
              ${sorted
                .map((row, idx) => {
                  const pos = idx + 1;
                  const c = getClub(row.clubId);
                  const isMe = row.clubId === state.clubId;
                  const zoneCls = pos <= 2 ? "is-zone-up" : pos >= sorted.length - 1 ? "is-zone-down" : "";
                  return `
                    <tr class="${isMe ? "is-my-club" : ""} ${zoneCls}">
                      <td><b>${pos}</b></td>
                      <td class="is-team">${clubLogoHtml(row.clubId, true)}<span>${escapeHtml(c?.localName || row.clubId)}</span></td>
                      <td>${row.played}</td>
                      <td>${row.won}</td>
                      <td>${row.drawn}</td>
                      <td>${row.lost}</td>
                      <td>${row.gf - row.ga}</td>
                      <td><b>${row.points}</b></td>
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </section>

      <section class="gm-card">
        <div class="gm-card-head">
          <h3>감독 통산 기록 & 트로피 진열장</h3>
          <span class="gm-badge is-gold">승률 ${winRate}% (${state.manager.wins}승 ${state.manager.draws}무 ${state.manager.losses}패)</span>
        </div>
        ${
          state.trophies.length
            ? `<div class="gm-list">
                ${state.trophies.map((t) => `<div class="gm-list-item"><span>🏆 <b>${t.year} ${escapeHtml(t.name)}</b></span><span class="gm-badge">${escapeHtml(t.club)}</span></div>`).join("")}
              </div>`
            : `<div style="font-size:12px;color:var(--gm-muted);">아직 획득한 우승 트로피가 없습니다.</div>`
        }
        ${
          state.history.length
            ? `<div class="gm-list" style="margin-top:6px;">
                ${state.history
                  .map(
                    (h) => `
                      <div class="gm-list-item">
                        <div>
                          <div style="font-size:13px;font-weight:800;">${h.year} · ${escapeHtml(h.clubName)} (${h.rank}위, ${h.points}점)</div>
                          <div style="font-size:11px;color:var(--gm-muted);">${escapeHtml(h.leagueName)} · ${h.record} · 컵:${escapeHtml(h.cupResult)} · 대륙:${escapeHtml(h.contResult)}</div>
                        </div>
                        <span class="gm-badge is-blue">${escapeHtml(h.moveNote)}</span>
                      </div>
                    `
                  )
                  .join("")}
              </div>`
            : ""
        }
      </section>
    `;
  }

  function renderEditorTab(main) {
    const curClub = getClub(state.clubId);
    const clubs = getAllClubs(moveTeamFilter);
    const q = moveClubQuery.trim().toLowerCase();
    const moveTargets = q
      ? clubs
          .filter((c) => c.localName?.toLowerCase().includes(q) || c.name?.toLowerCase().includes(q))
          .slice(0, 20)
      : moveTeamFilter === "national"
      ? NT_TEAMS.slice(0, 25)
      : [...clubs].sort((a, b) => (b.strength || 0) - (a.strength || 0)).slice(0, 12);

    main.innerHTML = `
      <section class="gm-card">
        <div class="gm-card-head">
          <h2>⚡ 팀 · 선수단 치트 & 에디터</h2>
          <span class="gm-badge">즉시 반영</span>
        </div>
        <div class="gm-btn-row">
          <button type="button" class="gm-btn is-primary" id="gm-ch-money-100b">💰 예산 +1,000억</button>
          <button type="button" class="gm-btn is-blue" id="gm-ch-money-1t">💎 예산 +1조</button>
          <button type="button" class="gm-btn is-gold" id="gm-ch-fac-max">🏟️ 전 시설 Lv.10 MAX</button>
        </div>
        <div class="gm-btn-row">
          <button type="button" class="gm-btn is-primary" id="gm-ch-squad-99">🔥 우리팀 전 선수 OVR 99</button>
          <button type="button" class="gm-btn" id="gm-ch-heal">💊 전 선수 체력·사기·신뢰 100%</button>
          <button type="button" class="gm-btn" id="gm-ch-youth-reset">🌱 유스 콜업 5회 충전</button>
        </div>
        <div class="gm-grid-2">
          <div class="gm-field">
            <label>예산 직접 수정 (원)</label>
            <input type="number" class="ke-input gm-input" id="gm-ch-budget-inp" value="${Math.round(state.budget)}" />
          </div>
          <div class="gm-field" style="justify-content:flex-end;">
            <button type="button" class="gm-btn is-primary" id="gm-ch-budget-apply">예산 적용</button>
          </div>
        </div>
      </section>

      <section class="gm-card">
        <div class="gm-card-head"><h3>➕ 커스텀 슈퍼스타 선수 직접 생성 추가</h3></div>
        <div class="gm-grid-3">
          <div class="gm-field">
            <label>선수 이름</label>
            <input type="text" class="gm-input" id="gm-newp-name" value="커스텀 에이스" />
          </div>
          <div class="gm-field">
            <label>포지션</label>
            <select class="gm-select" id="gm-newp-pos">${POS_LIST.map((p) => `<option value="${p}">${p}</option>`).join("")}</select>
          </div>
          <div class="gm-field">
            <label>나이 (16~40)</label>
            <input type="number" class="gm-input" id="gm-newp-age" min="16" max="40" value="19" />
          </div>
          <div class="gm-field">
            <label>OVR (40~99)</label>
            <input type="number" class="gm-input" id="gm-newp-ovr" min="40" max="99" value="92" />
          </div>
          <div class="gm-field">
            <label>잠재력 POT (40~99)</label>
            <input type="number" class="gm-input" id="gm-newp-pot" min="40" max="99" value="99" />
          </div>
          <div class="gm-field" style="justify-content:flex-end;">
            <button type="button" class="gm-btn is-primary" id="gm-newp-add">선수단에 추가</button>
          </div>
        </div>
      </section>

      <section class="gm-card">
        <div class="gm-card-head">
          <h3>✈️ 감독 구단 · 국가대표 즉시 부임 / 이동</h3>
          <button type="button" class="gm-btn-sm is-primary" data-move-club="nt-kr">🇰🇷 대한민국 국가대표 부임</button>
        </div>
        <div class="gm-btn-row">
          <button type="button" class="gm-btn-sm ${moveTeamFilter === "all" ? "is-primary" : ""}" data-move-filter="all">전체</button>
          <button type="button" class="gm-btn-sm ${moveTeamFilter === "national" ? "is-primary" : ""}" data-move-filter="national">🌍 국가대표팀만 (${NT_TEAMS.length})</button>
          <button type="button" class="gm-btn-sm ${moveTeamFilter === "club" ? "is-primary" : ""}" data-move-filter="club">🏟️ 클럽 구단만</button>
        </div>
        <input type="search" class="gm-input" id="gm-move-search" placeholder="부임할 국가대표 또는 구단 검색 (예: 대한민국, 일본, 아스널)..." value="${escapeHtml(moveClubQuery)}" />
        <div class="gm-list" style="max-height:240px;overflow-y:auto;">
          ${moveTargets
            .map(
              (c) => `
                <div class="gm-list-item">
                  <div class="gm-player-main">
                    ${clubLogoHtml(c.id, true)}
                    <div class="gm-player-info">
                      <div class="gm-player-name">${escapeHtml(c.localName)} (전력 ${c.strength || 60})</div>
                      <div class="gm-player-sub">${escapeHtml(getLeague(c.league)?.name || c.league)}</div>
                    </div>
                  </div>
                  <button type="button" class="gm-mini-btn is-active" data-move-club="${c.id}">즉시 부임</button>
                </div>
              `
            )
            .join("")}
        </div>
      </section>
    `;

    document.getElementById("gm-ch-money-100b").addEventListener("click", () => {
      state.budget += 100000000000;
      saveState();
      render();
      showToast("예산 +1,000억 추가!");
    });
    document.getElementById("gm-ch-money-1t").addEventListener("click", () => {
      state.budget += 1000000000000;
      saveState();
      render();
      showToast("예산 +1조 추가!");
    });
    document.getElementById("gm-ch-fac-max").addEventListener("click", () => {
      for (const f of FACILITY_INFO) state.facilities[f.key] = 10;
      saveState();
      render();
      showToast("구단 5대 시설 모두 Lv.10 MAX 달성!");
    });
    document.getElementById("gm-ch-squad-99").addEventListener("click", () => {
      for (const p of state.squad) {
        p.ovr = 99;
        p.pot = 99;
        p.stamina = 100;
        p.morale = 100;
        p.value = estimatePlayerValue(99, p.age, 99);
      }
      saveState();
      render();
      showToast("우리 팀 전 선수 OVR 99 / POT 99 적용!");
    });
    document.getElementById("gm-ch-heal").addEventListener("click", () => {
      for (const p of state.squad) {
        p.stamina = 100;
        p.morale = 100;
      }
      state.teamMorale = 100;
      state.boardTrust = 100;
      state.fanSupport = 100;
      saveState();
      render();
      showToast("선수단 체력·사기 & 보드진·팬 신뢰도 100%!");
    });
    document.getElementById("gm-ch-youth-reset").addEventListener("click", () => {
      state.youthPullsRemaining += 5;
      saveState();
      render();
      showToast("유스 콜업 횟수 +5회 충전!");
    });
    document.getElementById("gm-ch-budget-apply").addEventListener("click", () => {
      state.budget = Math.max(0, Math.round(Number(document.getElementById("gm-ch-budget-inp").value || 0)));
      saveState();
      render();
      showToast("구단 예산을 적용했어요!");
    });
    document.getElementById("gm-newp-add").addEventListener("click", () => {
      const name = (document.getElementById("gm-newp-name").value || "커스텀 선수").trim();
      const pos = document.getElementById("gm-newp-pos").value;
      const age = clamp(Math.round(Number(document.getElementById("gm-newp-age").value || 19)), 16, 40);
      const ovr = clamp(Math.round(Number(document.getElementById("gm-newp-ovr").value || 90)), 40, 99);
      const pot = clamp(Math.round(Number(document.getElementById("gm-newp-pot").value || 99)), ovr, 99);
      const np = makePlayer(pos, ovr, curClub?.country || "kr", { name, age, ovr, pot, forceNationality: !!curClub?.isNational });
      state.squad.push(np);
      saveState();
      render();
      showToast(`${np.name}(${pos}, OVR ${ovr}) 선수단에 추가!`);
    });
    main.querySelectorAll("[data-move-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        moveTeamFilter = btn.dataset.moveFilter;
        render();
      });
    });
    document.getElementById("gm-move-search").addEventListener("input", (e) => {
      moveClubQuery = e.target.value;
      render();
      const inp = document.getElementById("gm-move-search");
      if (inp) {
        inp.focus();
        inp.setSelectionRange(inp.value.length, inp.value.length);
      }
    });
    main.querySelectorAll("[data-move-club]").forEach((btn) => {
      btn.addEventListener("click", () => {
        startNextSeason(state, btn.dataset.moveClub);
        activeNav = "home";
        saveState();
        render();
        showToast("새 구단 감독으로 부임했습니다!");
      });
    });
  }

  function openPlayerEditModal(playerId) {
    const p = state?.squad.find((x) => x.id === playerId);
    if (!p) return;
    editingPlayerId = playerId;

    const modal = document.createElement("div");
    modal.id = "gm-player-modal";
    modal.className = "gm-modal-backdrop";
    modal.innerHTML = `
      <div class="gm-modal-box">
        <div class="gm-card-head">
          <h3>✏️ 선수 능력치 & 정보 수정</h3>
          <button type="button" class="gm-btn-sm" id="gm-pm-close">닫기</button>
        </div>
        <div class="gm-grid-2">
          <div class="gm-field">
            <label>이름</label>
            <input type="text" class="gm-input" id="gm-pm-name" value="${escapeHtml(p.name)}" />
          </div>
          <div class="gm-field">
            <label>포지션</label>
            <select class="gm-select" id="gm-pm-pos">${POS_LIST.map((pos) => `<option value="${pos}" ${p.pos === pos ? "selected" : ""}>${pos}</option>`).join("")}</select>
          </div>
          <div class="gm-field">
            <label>나이 (16~45)</label>
            <input type="number" class="gm-input" id="gm-pm-age" min="16" max="45" value="${p.age}" />
          </div>
          <div class="gm-field">
            <label>현재 OVR (40~99)</label>
            <input type="number" class="gm-input" id="gm-pm-ovr" min="40" max="99" value="${p.ovr}" />
          </div>
          <div class="gm-field">
            <label>잠재력 POT (40~99)</label>
            <input type="number" class="gm-input" id="gm-pm-pot" min="40" max="99" value="${p.pot}" />
          </div>
          <div class="gm-field">
            <label>체력 / 남은 계약(년)</label>
            <div class="gm-grid-2">
              <input type="number" class="gm-input" id="gm-pm-stam" min="1" max="100" value="${p.stamina}" />
              <input type="number" class="gm-input" id="gm-pm-cont" min="0" max="10" value="${p.contract}" />
            </div>
          </div>
        </div>
        <button type="button" class="gm-btn is-primary" id="gm-pm-save">✅ 저장하기</button>
      </div>
    `;
    document.body.appendChild(modal);

    const close = () => modal.remove();
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
    document.getElementById("gm-pm-close").addEventListener("click", close);
    document.getElementById("gm-pm-save").addEventListener("click", () => {
      p.name = (document.getElementById("gm-pm-name").value || p.name).trim();
      p.pos = document.getElementById("gm-pm-pos").value;
      p.age = clamp(Math.round(Number(document.getElementById("gm-pm-age").value || p.age)), 16, 45);
      p.ovr = clamp(Math.round(Number(document.getElementById("gm-pm-ovr").value || p.ovr)), 40, 99);
      p.pot = clamp(Math.round(Number(document.getElementById("gm-pm-pot").value || p.pot)), p.ovr, 99);
      p.stamina = clamp(Math.round(Number(document.getElementById("gm-pm-stam").value || 100)), 1, 100);
      p.contract = clamp(Math.round(Number(document.getElementById("gm-pm-cont").value || 3)), 0, 10);
      p.value = estimatePlayerValue(p.ovr, p.age, p.pot);
      saveState();
      close();
      render();
      showToast(`${p.name} 선수 정보를 수정했어요!`);
    });
  }

  function stopLiveTimers() {
    if (liveTickTimer) {
      clearInterval(liveTickTimer);
      liveTickTimer = null;
    }
    if (liveRafId && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(liveRafId);
      liveRafId = null;
    }
  }

  function startLiveTimers() {
    stopLiveTimers();
    if (!liveMatch || liveMatch.finished) return;

    const msPerMin = liveMatch.speed === 4 ? 75 : liveMatch.speed === 2 ? 170 : 340;
    if (!liveMatch.paused && !liveMatch.halftimeWaiting) {
      liveTickTimer = setInterval(() => {
        tickLiveMinute();
      }, msPerMin);
    }

    if (typeof requestAnimationFrame === "function") {
      const loop = () => {
        if (!liveMatch) return;
        stepPitchPhysics();
        drawPitchFrame();
        if (!liveMatch.finished) {
          liveRafId = requestAnimationFrame(loop);
        }
      };
      liveRafId = requestAnimationFrame(loop);
    }
  }

  function getFormationCoords(formationKey) {
    return FORMATION_COORDS[formationKey] || FORMATION_COORDS["4-3-3"];
  }

  function startLiveMatch(s) {
    if (!s || s.seasonOver || s.round >= s.schedule.length) return;
    const bridge = getBridge();
    const roundMatches = s.schedule[s.round] || [];
    const match = roundMatches.find((m) => m.home === s.clubId || m.away === s.clubId);

    if (!match) {
      showToast("이번 라운드는 부전승(휴식)입니다. 타 팀 경기를 진행합니다.");
      playOneRound(s);
      saveState();
      render();
      return;
    }

    let starters = s.squad.filter((p) => p.starter);
    if (starters.length !== 11) {
      autoPickStarters(s.squad, s.formation);
      starters = s.squad.filter((p) => p.starter);
    }

    const mySide = match.home === s.clubId ? "home" : "away";
    const oppId = mySide === "home" ? match.away : match.home;
    const myClub = getClub(s.clubId);
    const oppClub = getClub(oppId) || { id: oppId, localName: oppId, strength: 65, country: "intl" };
    const league = getLeague(s.leagueId);

    // Align our 11 starters to formation slots
    const slots = (FORMATIONS[s.formation] || FORMATIONS["4-3-3"]).slots;
    const myCoords = getFormationCoords(s.formation);
    const remaining = [...starters];
    const orderedMy = slots.map((slot, idx) => {
      let pickIdx = remaining.findIndex((p) => p.pos === slot);
      if (pickIdx < 0) pickIdx = remaining.findIndex((p) => POS_GROUP[p.pos] === POS_GROUP[slot]);
      if (pickIdx < 0) pickIdx = 0;
      const pl = remaining.splice(pickIdx, 1)[0];
      const base = myCoords[idx] || [0.3, 0.5];
      const x = mySide === "home" ? base[0] : 1 - base[0];
      const y = base[1];
      return {
        playerId: pl.id,
        name: pl.name,
        pos: pl.pos,
        ovr: pl.ovr,
        stamina: pl.stamina,
        goals: 0,
        assists: 0,
        rating: 6.5,
        slotIdx: idx,
        x,
        y,
        tx: x,
        ty: y,
      };
    });

    // Generate 11 opponent players (sometimes a different formation)
    const oppFormationKey = Math.random() < 0.35 ? pick(Object.keys(FORMATIONS).filter((k) => k !== s.formation)) : "4-3-3";
    const oppSlots = FORMATIONS[oppFormationKey].slots;
    const oppCoords = getFormationCoords(oppFormationKey);
    const oppLineup = oppSlots.map((slot, idx) => {
      const base = oppCoords[idx] || [0.3, 0.5];
      const x = mySide === "home" ? 1 - base[0] : base[0];
      const y = base[1];
      return {
        name: genName(oppClub.country || "intl"),
        pos: slot,
        ovr: clamp((oppClub.strength || 65) + randInt(-3, 3), 45, 95),
        slotIdx: idx,
        x,
        y,
        tx: x,
        ty: y,
      };
    });

    liveMatch = {
      roundIndex: s.round,
      mySide,
      homeClubId: match.home,
      awayClubId: match.away,
      homeName: getClub(match.home)?.localName || match.home,
      awayName: getClub(match.away)?.localName || match.away,
      oppFormation: oppFormationKey,
      oppStrength: oppClub.strength || 65,
      compName: `${league?.name || ""} ${s.round + 1}R`,
      hg: 0,
      ag: 0,
      minute: 0,
      speed: 1,
      paused: false,
      halftimeDone: false,
      halftimeWaiting: false,
      finished: false,
      cameraMode: "tv3d",
      cam: { x: 0, y: -64, z: 36, lx: 0, ly: 0, lz: 0 },
      ball: { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5, z: 0, vz: 0, trail: [], ownerTeam: mySide, ownerIdx: 9, phase: "kickoff" },
      stats: { possHome: 1, possAway: 1, shotsHome: 0, shotsAway: 0, onTargetHome: 0, onTargetAway: 0, xgHome: 0, xgAway: 0, passHome: 0, passAway: 0, passHomeS: 0, passAwayS: 0, passShots: 0, clearHome: 0, clearAway: 0, dribbleHome: 0, dribbleAway: 0, assistHome: 0, assistAway: 0 },
      shoutCooldown: 0,
      activeShout: null,
      htBoost: { att: 0, def: 0 },
      subsUsed: 0,
      maxSubs: 5,
      subbedOutIds: [],
      subbedHistory: [],
      myLineup: orderedMy,
      oppLineup,
      myScorers: [],
      goalBanner: null,
      goalBannerTicks: 0,
      logs: [{ min: 0, text: COMMENTARY.kickoff, type: "info" }],
    };

    render();
    startLiveTimers();
  }

  function computeLivePowers(s, lm) {
    const avgOvr = lm.myLineup.reduce((a, p) => a + p.ovr * (0.75 + 0.25 * (p.stamina / 100)), 0) / Math.max(1, lm.myLineup.length);
    const traitBonus = s.manager.trait === "tactician" ? 3 : 0;
    const facStad = lm.mySide === "home" ? (s.facilities.stadium - 1) * 0.3 : 0;
    let attMod = traitBonus + facStad + lm.htBoost.att;
    let defMod = traitBonus + facStad + lm.htBoost.def;

    if (s.tactic === "gegenpress") { attMod += 2.2; defMod -= 0.4; }
    else if (s.tactic === "tikitaka") { attMod += 1.4; defMod += 1.2; }
    else if (s.tactic === "counter") {
      if (lm.oppStrength - avgOvr >= 3) attMod += 3.5;
      defMod += 1.6;
    } else if (s.tactic === "wingplay") { attMod += 1.8; }

    if (lm.activeShout && SHOUTS[lm.activeShout]) {
      attMod += SHOUTS[lm.activeShout].attMod;
      defMod += SHOUTS[lm.activeShout].defMod;
    }

    return {
      myAtt: avgOvr + attMod + (lm.mySide === "home" ? 2.0 : 0),
      myDef: avgOvr + defMod + (lm.mySide === "home" ? 2.0 : 0),
      oppAtt: lm.oppStrength + (lm.mySide === "away" ? 2.2 : 0),
      oppDef: lm.oppStrength + (lm.mySide === "away" ? 2.2 : 0),
    };
  }

  function pickMyPlayerWeighted(lineup, weightsByPos) {
    const pool = [];
    for (const p of lineup) {
      const w = weightsByPos[p.pos] || 1;
      for (let i = 0; i < w; i++) pool.push(p);
    }
    return pick(pool) || pick(lineup);
  }

  function tickLiveMinute(silent = false) {
    if (!liveMatch || liveMatch.finished) return;
    if (!silent && (liveMatch.paused || liveMatch.halftimeWaiting)) return;

    const lm = liveMatch;
    lm.minute++;

    if (lm.goalBannerTicks > 0) {
      lm.goalBannerTicks--;
      if (lm.goalBannerTicks === 0) lm.goalBanner = null;
    }

    if (lm.shoutCooldown > 0) {
      lm.shoutCooldown--;
      if (lm.shoutCooldown === 0) lm.activeShout = null;
    }

    // Halftime pause at 45' (only when playing interactively)
    if (!silent && lm.minute === 45 && !lm.halftimeDone) {
      lm.halftimeDone = true;
      lm.halftimeWaiting = true;
      lm.paused = true;
      stopLiveTimers();
      lm.logs.unshift({ min: 45, text: "전반전이 종료되었습니다. 하프타임 라커룸 대화를 선택하세요.", type: "info" });
      updateLiveMatchDOM();
      drawPitchFrame();
      return;
    }

    // Stamina drain per minute
    const shoutMult = lm.activeShout && SHOUTS[lm.activeShout] ? SHOUTS[lm.activeShout].staminaMult : 1;
    const medReduce = (state.facilities.medical - 1) * 0.02;
    const tacDrain = state.tactic === "gegenpress" ? 0.42 : 0.27;
    const drain = Math.max(0.12, (tacDrain - medReduce) * shoutMult);
    for (const mp of lm.myLineup) {
      mp.stamina = clamp(mp.stamina - drain, 20, 100);
    }

    const pw = computeLivePowers(state, lm);
    const myPossProb = clamp(0.5 + (pw.myAtt + pw.myDef - pw.oppAtt - pw.oppDef) * 0.012, 0.25, 0.78);
    const myHasBall = Math.random() < myPossProb;
    const possSide = myHasBall ? lm.mySide : lm.mySide === "home" ? "away" : "home";

    if (possSide === "home") lm.stats.possHome++;
    else lm.stats.possAway++;

    // Update ball target & owner on pitch
    const activeLineup = myHasBall ? lm.myLineup : lm.oppLineup;
    const zoneRoll = Math.random();
    const ownerIdx = zoneRoll < 0.2 ? randInt(1, 4) : zoneRoll < 0.65 ? randInt(5, 7) : randInt(8, 10);
    const owner = activeLineup[ownerIdx] || activeLineup[9];
    lm.ball.ownerTeam = possSide;
    lm.ball.ownerIdx = ownerIdx;
    lm.ball.tx = clamp(owner.tx + (possSide === "home" ? 0.06 : -0.06), 0.05, 0.95);
    lm.ball.ty = clamp(owner.ty + (Math.random() - 0.5) * 0.12, 0.1, 0.9);
    lm.ball.vz = Math.max(lm.ball.vz || 0, 0.08 + Math.random() * 0.12);
    lm.ball.phase = "play";

    // Possession narration: passes, dribbles, clearances (FM-style "living commentary")
    const hasBall = myHasBall
      ? possSide === lm.mySide
      : possSide === (lm.mySide === "home" ? "away" : "home");

    if (hasBall) {
      if (possSide === "home") lm.stats.passHome++;
      else lm.stats.passAway++;
      if (Math.random() < 0.75) {
        if (possSide === "home") lm.stats.passHomeS++;
        else lm.stats.passAwayS++;
      }
      if (Math.random() < 0.05) {
        if (possSide === "home") lm.stats.dribbleHome++;
        else lm.stats.dribbleAway++;
        lm.logs.unshift({ min: lm.minute, text: subst(pickText(DRIBBLE), { name: pickMyPlayerWeighted(lm.myLineup, { DEF: 8, CDM: 6, CM: 4, CAM: 4, LW: 2, RW: 2, ST: 2 }).name }), type: "info" });
      }
      if (Math.random() < 0.12) {
        lm.logs.unshift({ min: lm.minute, text: subst(pickText(COMMENTARY.possession), { owner: owner.name, tacticLabel: TACTICS[state.tactic]?.label }), type: "info" });
      }
    } else if (Math.random() < 0.1) {
      if (possSide === "home") lm.stats.clearAway++;
      else lm.stats.clearHome++;
      const keeper = (myHasBall ? lm.myLineup[0] : lm.oppLineup[0]) || pick(myHasBall ? lm.myLineup : lm.oppLineup);
      lm.logs.unshift({ min: lm.minute, text: subst(pickText(CLEAR), { name: keeper?.name || owner.name }), type: "info" });
    }

    // Live pass: occasionally set a pass trajectory toward the next player
    if (hasBall && Math.random() < 0.07) {
      const line = myHasBall ? lm.myLineup : lm.oppLineup;
      const idx = Math.min(line.length - 1, (lm.ball.ownerIdx + 1) % line.length);
      const target = line[idx] || line[0];
      lm.ball.phase = "pass";
      lm.ball.passTarget = { tx: target.tx, ty: target.ty };
      lm.ball.vz = 0.25;
      lm.ball.vx = (target.tx - lm.ball.x) * 0.3;
      lm.ball.vy = (target.ty - lm.ball.y) * 0.3;
      lm.logs.unshift({ min: lm.minute, text: subst(pickText(DRIBBLE), { name: owner.name }), type: "info" });
    }

    // Chance & Shot generation (~19% per minute -> ~17 total shots per 90')
    const eventRoll = Math.random();
    if (eventRoll < 0.19) {
      const shooter = myHasBall
        ? pickMyPlayerWeighted(lm.myLineup, { ST: 6, LW: 4, RW: 4, CAM: 4, CM: 2, CDM: 1 })
        : pick(lm.oppLineup.slice(5));
      const assister = myHasBall
        ? pickMyPlayerWeighted(lm.myLineup.filter((x) => x.playerId !== shooter.playerId), { CAM: 5, CM: 4, LW: 4, RW: 4, LB: 2, RB: 2, ST: 2 })
        : null;

      const attEdge = myHasBall ? pw.myAtt - pw.oppDef : pw.oppAtt - pw.myDef;
      const xg = clamp(0.09 + attEdge * 0.004 + Math.random() * 0.14, 0.03, 0.38);
      if (possSide === "home") {
        lm.stats.shotsHome++;
        lm.stats.xgHome += xg;
      } else {
        lm.stats.shotsAway++;
        lm.stats.xgAway += xg;
      }

      // Move ball toward goal with arc
      lm.ball.tx = possSide === "home" ? 0.96 : 0.04;
      lm.ball.ty = 0.5 + (Math.random() - 0.5) * 0.14;
      lm.ball.vz = 0.46 + Math.random() * 0.2;
      lm.ball.vx = (lm.ball.tx - lm.ball.x) * 0.2;
      lm.ball.vy = clamp((lm.ball.ty - lm.ball.y) * 0.2, -0.18, 0.18);
      lm.ball.phase = "shot";

      const onTargetProb = clamp(0.38 + attEdge * 0.008, 0.22, 0.58);
      if (Math.random() < onTargetProb) {
        if (possSide === "home") lm.stats.onTargetHome++;
        else lm.stats.onTargetAway++;

        const goalProb = clamp(0.21 + attEdge * 0.008, 0.08, 0.36);
        if (Math.random() < goalProb) {
          if (possSide === "home") lm.hg++;
          else lm.ag++;

          if (myHasBall) {
            shooter.goals++;
            shooter.rating = clamp(shooter.rating + 1.0, 5.0, 10.0);
            lm.myScorers.push(shooter.name);
            if (assister) {
              assister.assists++;
              assister.rating = clamp(assister.rating + 0.5, 5.0, 10.0);
              if (possSide === "home") lm.stats.assistHome++;
              else lm.stats.assistAway++;
            }
            lm.goalBanner = { team: myClubName(state), scorer: shooter.name, isMyGoal: true };
            lm.goalBannerTicks = 4;
            const subText = assister ? ` ${subst(pickText(ASSISTS), { name: assister.name })}` : "";
            lm.logs.unshift({
              min: lm.minute,
              text: subst(pickText(GOAL_BANNERS.my), { name: shooter.name, pos: shooter.pos }) + subText,
              type: "goal",
            });
          } else {
            const oppName = lm.mySide === "home" ? lm.awayName : lm.homeName;
            lm.goalBanner = { team: oppName, scorer: shooter.name, isMyGoal: false };
            lm.goalBannerTicks = 4;
            lm.logs.unshift({
              min: lm.minute,
              text: subst(pickText(GOAL_BANNERS.opp), { name: shooter.name, pos: shooter.pos }),
              type: "opp-goal",
            });
            if (possSide === "home") lm.stats.assistAway++;
            else lm.stats.assistHome++;
          }
        } else {
          // Saved by GK or off target
          if (Math.random() < 0.4) {
            const saver = (myHasBall ? lm.myLineup[0] : lm.oppLineup[0]) || pick(myHasBall ? lm.myLineup : lm.oppLineup);
            if (saver) {
              saver.rating = clamp(saver.rating + 0.3, 5.0, 10.0);
              if (!myHasBall && saver === lm.myLineup[0]) {
                saver.vx = clamp(lm.ball.x - saver.tx + 0.5, -0.3, 0.3);
                saver.vy = clamp(lm.ball.y - saver.ty + 0.5, -0.3, 0.3);
              }
            }
            lm.logs.unshift({ min: lm.minute, text: subst(pickText(COMMENTARY.saved), { name: saver?.name || shooter.name }), type: "info" });
          } else {
            lm.logs.unshift({ min: lm.minute, text: subst(pickText(COMMENTARY.offTarget), { name: shooter.name }), type: "info" });
          }
        }
      } else if (Math.random() < 0.45) {
        lm.logs.unshift({ min: lm.minute, text: subst(pickText(COMMENTARY.offTarget), { name: shooter.name }), type: "info" });
      }
    } else if (eventRoll > 0.94) {
      lm.logs.unshift({
        min: lm.minute,
        text: subst(pickText(COMMENTARY.possession), { owner: owner.name, tacticLabel: TACTICS[state.tactic]?.label }),
        type: "info",
      });
    }

    lm.logs = lm.logs.slice(0, 60);

    if (lm.minute >= 90) {
      lm.finished = true;
      lm.paused = true;
      lm.halftimeWaiting = false;
      stopLiveTimers();
      lm.logs.unshift({ min: 90, text: `⏱️ 경기 종료! 최종 스코어 ${lm.homeName} ${lm.hg} : ${lm.ag} ${lm.awayName}`, type: "info" });
      // Final detailed game report (realistic FM-style)
      const totShotsF = Math.max(1, lm.stats.shotsHome + lm.stats.shotsAway);
      const shotPct = Math.round((lm.stats.shotsHome / totShotsF) * 100);
      const totPassF = Math.max(1, lm.stats.passHome + lm.stats.passAway);
      const passPct = Math.round((lm.stats.passHome / totPassF) * 100);
      const totClearF = Math.max(1, lm.stats.clearHome + lm.stats.clearAway);
      const clearPct = Math.round((lm.stats.clearHome / totClearF) * 100);
      lm.logs.unshift({
        min: 90,
        text: `📊 최종 보고서 ${lm.homeName} ${lm.hg} : ${lm.ag} ${lm.awayName} · 슈판 ${lm.stats.shotsHome}(${shotPct}%) · 패스 연결 ${lm.stats.passHome}(${passPct}%) · 수비 타드 ${lm.stats.clearHome}(${clearPct}%)`,
        type: "info",
      });
    }

    if (!silent) {
      updateLiveMatchDOM();
    }
  }

  function myClubName(s) {
    return getBridge()?.r6?.clubMap?.[s.clubId]?.localName || s.clubId;
  }

  function skipLiveToEnd() {
    if (!liveMatch || liveMatch.finished) return;
    stopLiveTimers();
    liveMatch.halftimeDone = true;
    liveMatch.halftimeWaiting = false;
    liveMatch.paused = false;
    while (liveMatch.minute < 90 && !liveMatch.finished) {
      tickLiveMinute(true);
    }
    liveMatch.goalBanner = null;
    updateLiveMatchDOM();
    drawPitchFrame();
  }

  function applyShout(shoutKey) {
    if (!liveMatch || liveMatch.finished) return;
    if (liveMatch.shoutCooldown > 0) {
      showToast(`지시 쿨타임이 ${liveMatch.shoutCooldown}분 남았습니다.`);
      return;
    }
    const sh = SHOUTS[shoutKey];
    if (!sh) return;
    liveMatch.activeShout = shoutKey;
    liveMatch.shoutCooldown = 8;
    liveMatch.logs.unshift({ min: liveMatch.minute, text: `📣 [${sh.label}] ${sh.msg}`, type: "shout" });
    updateLiveMatchDOM();
  }

  function applyHalftimeTalk(mode) {
    if (!liveMatch || !liveMatch.halftimeWaiting) return;
    if (mode === "praise") {
      liveMatch.htBoost = { att: 1.8, def: 1.8 };
      liveMatch.logs.unshift({ min: 45, text: "👏 라커룸 대화: 감독의 따뜻한 격려에 선수들이 힘을 얻었습니다!", type: "shout" });
    } else if (mode === "tactics") {
      liveMatch.htBoost = { att: 2.2, def: 2.2 };
      liveMatch.logs.unshift({ min: 45, text: "📋 라커룸 대화: 세부 전술 지시가 선수들에게 명확히 전달되었습니다.", type: "shout" });
    } else {
      liveMatch.htBoost = { att: 3.4, def: -0.5 };
      liveMatch.logs.unshift({ min: 45, text: "🔥 라커룸 대화: 감독의 불호령! 후반전 공격에 불을 붙입니다!", type: "shout" });
    }
    for (const mp of liveMatch.myLineup) {
      mp.stamina = clamp(mp.stamina + 8, 25, 100);
    }
    liveMatch.halftimeWaiting = false;
    liveMatch.paused = false;
    updateLiveMatchDOM();
    startLiveTimers();
  }

  function makeSubstitution(outPlayerId, inPlayerId) {
    if (!liveMatch || liveMatch.finished) return false;
    if (liveMatch.subsUsed >= liveMatch.maxSubs) {
      showToast("교체 카드(5장)를 모두 사용했습니다.");
      return false;
    }
    const lineIdx = liveMatch.myLineup.findIndex((p) => p.playerId === outPlayerId);
    const outSquad = state.squad.find((p) => p.id === outPlayerId);
    const inSquad = state.squad.find((p) => p.id === inPlayerId);
    if (lineIdx < 0 || !outSquad || !inSquad) return false;

    const prev = liveMatch.myLineup[lineIdx];
    outSquad.starter = false;
    outSquad.stamina = Math.round(prev.stamina);
    inSquad.starter = true;

    liveMatch.subbedHistory.push({
      playerId: prev.playerId,
      goals: prev.goals,
      assists: prev.assists,
      rating: prev.rating,
      stamina: Math.round(prev.stamina),
    });
    liveMatch.subbedOutIds.push(outPlayerId);
    liveMatch.subsUsed++;

    liveMatch.myLineup[lineIdx] = {
      playerId: inSquad.id,
      name: inSquad.name,
      pos: inSquad.pos,
      ovr: inSquad.ovr,
      stamina: inSquad.stamina,
      goals: 0,
      assists: 0,
      rating: 6.5,
      slotIdx: prev.slotIdx,
      x: prev.x,
      y: prev.y,
      tx: prev.tx,
      ty: prev.ty,
    };

    liveMatch.logs.unshift({
      min: liveMatch.minute,
      text: `🔄 선수 교체 (${liveMatch.subsUsed}/5): ${prev.name} OUT ↔ ${inSquad.name} (${inSquad.pos}, OVR ${inSquad.ovr}) IN`,
      type: "shout",
    });
    updateLiveMatchDOM();
    return true;
  }

  function finalizeLiveMatch() {
    if (!liveMatch) return;
    if (!liveMatch.finished) {
      skipLiveToEnd();
    }
    const lm = liveMatch;

    // Commit live player stats back to state.squad
    for (const mp of lm.myLineup) {
      const sp = state.squad.find((x) => x.id === mp.playerId);
      if (sp) {
        sp.apps++;
        sp.goals += mp.goals;
        sp.assists += mp.assists;
        sp.ratingSum += mp.rating;
        sp.stamina = clamp(Math.round(mp.stamina + 6), 25, 100);
      }
    }
    for (const subOut of lm.subbedHistory) {
      const sp = state.squad.find((x) => x.id === subOut.playerId);
      if (sp) {
        sp.apps++;
        sp.goals += subOut.goals;
        sp.assists += subOut.assists;
        sp.ratingSum += subOut.rating;
        sp.stamina = clamp(Math.round(subOut.stamina + 12), 30, 100);
      }
    }
    for (const sp of state.squad) {
      if (!sp.starter && !lm.subbedOutIds.includes(sp.id)) {
        sp.stamina = clamp(sp.stamina + 16, 40, 100);
      }
    }

    applyRoundOutcome(state, {
      hg: lm.hg,
      ag: lm.ag,
      myScorers: lm.myScorers,
    });

    stopLiveTimers();
    liveMatch = null;
    saveState();
    render();
    showToast(`${lm.homeName} ${lm.hg} : ${lm.ag} ${lm.awayName} · 최종 경기 기록 반영 완료! (슈판 ${lm.stats.shotsHome}, 패스 ${lm.stats.passHome}, 수비타드 ${lm.stats.clearHome})`);
  }

  // 직접 플레이에 넘길 후보 명단: 능력치 높은 순 9명, 골키퍼는 한 명까지
  function benchFor(excluded = []) {
    const rest = state.squad.filter((p) => !p.starter && !excluded.includes(p.id)).sort((a, b) => b.ovr - a.ovr);
    const gk = rest.find((p) => p.pos === "GK");
    return [...(gk ? [gk] : []), ...rest.filter((p) => p.pos !== "GK").slice(0, gk ? 8 : 9)]
      .map((p) => ({ name: p.name, pos: p.pos, ovr: p.ovr, stamina: Math.round(p.stamina), playerId: p.id }));
  }

  // 컵 경기 직접 뛰기: 결과를 cupObj.played에 남겨 두면 이번 라운드가 끝날 때 advanceCupRound가 그 결과로 대진을 진행한다.
  function launchCupMatch() {
    const tie = nextCupTie(state);
    if (!tie) return;
    if (!window.__KICKRU_ARCADE__?.open) {
      showToast("직접 플레이 엔진을 불러오는 중입니다. 잠시 후 다시 시도해 주세요.");
      return;
    }
    if (state.squad.filter((p) => p.starter).length !== 11) autoPickStarters(state.squad, state.formation);
    const slots = (FORMATIONS[state.formation] || FORMATIONS["4-3-3"]).slots;
    const coords = getFormationCoords(state.formation);
    const remaining = state.squad.filter((p) => p.starter);
    const lineup = slots.map((slot, i) => {
      let k = remaining.findIndex((p) => p.pos === slot);
      if (k < 0) k = remaining.findIndex((p) => POS_GROUP[p.pos] === POS_GROUP[slot]);
      const p = remaining.splice(Math.max(0, k), 1)[0];
      return { name: p.name, pos: p.pos, ovr: p.ovr, stamina: Math.round(p.stamina), playerId: p.id,
        shape: { x: (coords[i][0] - 0.5) * 105, y: (coords[i][1] - 0.5) * 68, role: POS_GROUP[slot] } };
    });
    const opp = getClub(tie.oppId);
    const season = state.year, round = state.round;
    window.__KICKRU_ARCADE__.open({
      mode: "manager", knockout: true, noRestart: true,
      competition: `${tie.cupObj.name} ${tie.stage}`,
      myName: getClub(state.clubId).localName, oppName: opp?.localName || tie.oppId,
      myPlayers: lineup, myBench: benchFor(), subsLeft: 5,
      myStrength: computeTeamStats(state).total, oppStrength: getClubStrength(state, tie.oppId),
      onFinish: (res) => {
        if (state.year !== season || state.round !== round) return; // 그사이 다른 저장을 불러왔으면 버린다
        tie.cupObj.played = {
          count: tie.count, my: res.myScore, opp: res.oppScore, pens: res.pens,
          goals: res.goals.filter((g) => g.team === "my" && !g.ownGoal).map((g) => ({ id: g.playerId, name: g.name, assistId: g.assistId })),
          apps: [...lineup.map((p) => p.playerId), ...res.subs.map((x) => x.inId)],
        };
        // 끝까지 뛴 선수, 교체로 나간 선수, 퇴장 선수 모두 뛴 만큼 지친다
        for (const e of [...res.energy, ...res.subs.map((x) => ({ playerId: x.outId, energy: x.energy }))]) {
          const p = state.squad.find((x) => x.id === e.playerId);
          if (p) p.stamina = clamp(e.energy + 25, 40, 100);
        }
        saveState();
        render();
        showToast(`${tie.cupObj.name} ${tie.stage} ${res.myScore}:${res.oppScore}${res.pens ? ` (승부차기 ${res.pens.my}:${res.pens.opp})` : ""} ${res.won ? "승리! 다음 라운드 진출" : "패배"} · 이번 라운드를 진행하면 대진에 반영됩니다`);
      },
      onCancel: () => showToast("컵 경기를 나중에 뛸 수 있습니다. 그냥 진행하면 자동으로 치릅니다."),
    });
  }

  // 라이브 매치를 직접 조작하는 아케이드 경기로 인계한다.
  function launchArcadeMatch() {
    if (!liveMatch || liveMatch.finished) return;
    if (!window.__KICKRU_ARCADE__?.open) {
      showToast("직접 플레이 엔진을 불러오는 중입니다. 잠시 후 다시 시도해 주세요.");
      return;
    }
    const lm = liveMatch;
    stopLiveTimers();
    lm.paused = true;

    const isHome = lm.mySide === "home";
    const baseMy = isHome ? lm.hg : lm.ag;
    const baseOpp = isHome ? lm.ag : lm.hg;

    const formation = getFormationCoords(state.formation);
    const slots = (FORMATIONS[state.formation] || FORMATIONS["4-3-3"]).slots;
    window.__KICKRU_ARCADE__.open({
      mode: "manager",
      competition: lm.compName,
      myName: isHome ? lm.homeName : lm.awayName,
      oppName: isHome ? lm.awayName : lm.homeName,
      mySide: lm.mySide,
      myPlayers: lm.myLineup.map((p, i) => ({
        shape: {
          x: (formation[i][0] - 0.5) * 105,
          y: (formation[i][1] - 0.5) * 68,
          role: POS_GROUP[slots[i]],
        },
        name: p.name,
        pos: p.pos,
        ovr: p.ovr,
        stamina: Math.round(p.stamina),
        playerId: p.playerId,
      })),
      oppPlayers: lm.oppLineup.map((p) => ({ name: p.name, pos: p.pos, ovr: p.ovr })),
      myStrength: computeTeamStats(state).total,
      oppStrength: lm.oppStrength,
      myBench: benchFor(lm.subbedOutIds),
      subsLeft: lm.maxSubs - lm.subsUsed,
      startScore: { my: baseMy, opp: baseOpp },
      startMinute: Math.round(lm.minute),
      colorSeed: isHome ? 0 : 4,
      onFinish: (res) => {
        lm.hg = isHome ? res.myScore : res.oppScore;
        lm.ag = isHome ? res.oppScore : res.myScore;
        // 경기 중 교체를 명단에 반영한다 (나간 선수도 출전으로 기록)
        for (const sub of res.subs || []) {
          const mp = lm.myLineup.find((x) => x.playerId === sub.outId);
          if (mp) mp.stamina = sub.energy;
          makeSubstitution(sub.outId, sub.inId);
        }
        for (const e of res.energy || []) {
          const mp = lm.myLineup.find((x) => x.playerId === e.playerId);
          if (mp) mp.stamina = clamp(e.energy, 25, 100);
        }
        for (const ev of res.goals) {
          if (ev.team !== "my" || ev.ownGoal || !ev.playerId) continue;
          const helper = ev.assistId && [...lm.myLineup, ...lm.subbedHistory].find((x) => x.playerId === ev.assistId);
          if (helper) helper.assists++;
          const mp = lm.myLineup.find((x) => x.playerId === ev.playerId) || lm.subbedHistory.find((x) => x.playerId === ev.playerId);
          if (mp) {
            mp.goals++;
            mp.rating = clamp(mp.rating + 0.4, 4.5, 10);
            lm.myScorers.push(mp.name || state.squad.find((x) => x.id === mp.playerId)?.name || ev.name);
          }
        }
        lm.stats.shotsHome += isHome ? res.stats.shotsMy : res.stats.shotsOpp;
        lm.stats.shotsAway += isHome ? res.stats.shotsOpp : res.stats.shotsMy;
        lm.stats.onTargetHome += isHome ? res.stats.onTargetMy : res.stats.onTargetOpp;
        lm.stats.onTargetAway += isHome ? res.stats.onTargetOpp : res.stats.onTargetMy;
        lm.minute = 90;
        lm.finished = true;
        lm.halftimeWaiting = false;
        lm.paused = false;
        lm.logs.unshift({ min: 90, text: `🎮 감독이 직접 뛴 경기 종료: ${lm.homeName} ${lm.hg} : ${lm.ag} ${lm.awayName}`, type: "info" });
        finalizeLiveMatch();
      },
      onCancel: () => {
        lm.paused = false;
        startLiveTimers();
        updateLiveMatchDOM();
        showToast("직접 플레이를 취소하고 실시간 중계로 돌아왔습니다.");
      },
    });
  }

  function stepPitchPhysics() {
    if (!liveMatch || liveMatch.paused || liveMatch.halftimeWaiting) return;
    const lm = liveMatch;
    const now = Date.now() * 0.004;

    // Smooth ball movement + 3D parabolic arc physics (pass / shot / play)
    if (lm.ball.phase === "pass" && lm.ball.passTarget) {
      const t = lm.ball.passTarget;
      const moveX = (t.tx - lm.ball.x) * 0.25;
      const moveY = (t.ty - lm.ball.y) * 0.25;
      lm.ball.x = clamp(lm.ball.x + moveX, 0.04, 0.96);
      lm.ball.y = clamp(lm.ball.y + moveY, 0.1, 0.9);
      lm.ball.z = (lm.ball.z || 0) + Math.max(lm.ball.vz || 0.12, 0.1);
      lm.ball.vz = (lm.ball.vz || 0) - 0.008;
      if (Math.hypot(moveX, moveY) < 0.04 || (lm.ball.z || 0) <= 0.05) {
        lm.ball.phase = "play";
        lm.ball.passTarget = null;
      }
    } else {
      const speed = lm.ball.phase === "shot" ? 1.25 : 1;
      lm.ball.x += (lm.ball.tx - lm.ball.x) * 0.16 * speed;
      lm.ball.y += (lm.ball.ty - lm.ball.y) * 0.16 * speed;
      lm.ball.z = (lm.ball.z || 0) + (lm.ball.vz || 0);
      lm.ball.vz = (lm.ball.vz || 0) - 0.016;
    }
    if (lm.ball.z <= 0) {
      lm.ball.z = 0;
      lm.ball.vz = Math.abs(lm.ball.vz) > 0.04 ? Math.abs(lm.ball.vz) * 0.42 : 0;
      if (lm.ball.phase === "shot") lm.ball.phase = "play";
    }

    lm.ball.trail = lm.ball.trail || [];
    lm.ball.trail.push({ x: lm.ball.x, y: lm.ball.y, z: lm.ball.z });
    if (lm.ball.trail.length > 7) lm.ball.trail.shift();

    // Update smooth 3D camera position
    const bwx = (lm.ball.x - 0.5) * 105;
    const bwy = (lm.ball.y - 0.5) * 68;
    let tCam = { x: bwx * 0.42, y: -64, z: 36, lx: bwx * 0.62, ly: bwy * 0.25, lz: 0 };
    if (["player3d", "sub3d"].includes(lm.cameraMode)) {
      const line = lm.ball.ownerTeam === lm.mySide ? lm.myLineup : lm.oppLineup;
      const focusIdx = Math.max(0, Math.min(line.length - 1, Math.abs(lm.ball.ownerIdx ?? 8) % 11));
      const focus = line[focusIdx] || line[0];
      const lookX = bwx;
      const lookY = bwy;
      if (lm.cameraMode === "player3d") {
        const fx = (clamp(focus.tx - 0.28, 0.04, 0.96) - 0.5) * 105;
        const fy = (clamp(focus.ty - 0.28, 0.08, 0.92) - 0.5) * 68;
        tCam = { x: fx, y: fy, z: 18, lx: lookX, ly: lookY, lz: 1 };
      } else {
        const best = pickMyPlayerWeighted(lm.myLineup, { DEF: 10, CDM: 6, CM: 4, CAM: 4, LW: 2, RW: 2, ST: 2 }) || lm.myLineup[0];
        const fx = (clamp(best.tx - 0.5, 0.04, 0.96) - 0.5) * 105;
        const fy = (clamp(best.ty - 0.5, 0.08, 0.92) - 0.5) * 68;
        tCam = { x: fx, y: fy, z: 22, lx: lookX, ly: lookY, lz: 1.5 };
      }
    } else if (lm.cameraMode === "zoom3d") {
      tCam = { x: bwx * 0.72, y: bwy * 0.28 - 38, z: 20, lx: bwx * 0.9, ly: bwy * 0.65, lz: 0.9 };
    } else if (lm.cameraMode === "end3d") {
      const dir = lm.mySide === "home" ? 1 : -1;
      tCam = { x: -dir * 74, y: bwy * 0.35, z: 25, lx: bwx * 0.35 + dir * 12, ly: bwy * 0.5, lz: 0.6 };
    }
    if (!lm.cam) lm.cam = { ...tCam };
    for (const k of ["x", "y", "z", "lx", "ly", "lz"]) {
      lm.cam[k] += (tCam[k] - lm.cam[k]) * 0.08;
    }

    const myCoords = getFormationCoords(state.formation);
    const oppCoords = getFormationCoords("4-3-3");
    const ballShift = (lm.ball.x - 0.5) * 0.24;
    const shoutPush = lm.activeShout === "attackAll" ? 0.08 : lm.activeShout === "parkBus" ? -0.08 : 0;

    lm.myLineup.forEach((p, idx) => {
      const base = myCoords[idx] || [0.3, 0.5];
      let targetX = lm.mySide === "home" ? base[0] : 1 - base[0];
      if (idx > 0) {
        targetX += ballShift + (lm.mySide === "home" ? shoutPush : -shoutPush);
      }
      p.tx = clamp(targetX, 0.04, 0.94);
      p.ty = clamp(base[1] + Math.sin(now + idx * 1.7) * 0.025 + (lm.ball.y - 0.5) * (idx === 0 ? 0.05 : 0.14), 0.08, 0.92);
      const nx = p.x + (p.tx - p.x) * 0.1;
      const ny = p.y + (p.ty - p.y) * 0.1;
      p.vx = nx - p.x;
      p.vy = ny - p.y;
      p.x = nx;
      p.y = ny;
      if (p.vx || p.vy) {
        p.tx = clamp(p.tx + (p.vx || 0), 0.04, 0.96);
        p.ty = clamp(p.ty + (p.vy || 0), 0.08, 0.92);
        p.vx = 0;
        p.vy = 0;
      }
    });

    lm.oppLineup.forEach((p, idx) => {
      const base = oppCoords[idx] || [0.3, 0.5];
      let targetX = lm.mySide === "home" ? 1 - base[0] : base[0];
      if (idx > 0) {
        targetX += ballShift;
      }
      p.tx = clamp(targetX, 0.04, 0.94);
      p.ty = clamp(base[1] + Math.cos(now + idx * 1.9) * 0.025 + (lm.ball.y - 0.5) * (idx === 0 ? 0.05 : 0.14), 0.08, 0.92);
      const nx = p.x + (p.tx - p.x) * 0.1;
      const ny = p.y + (p.ty - p.y) * 0.1;
      p.vx = nx - p.x;
      p.vy = ny - p.y;
      p.x = nx;
      p.y = ny;
      if (p.vx || p.vy) {
        p.tx = clamp(p.tx + (p.vx || 0), 0.04, 0.96);
        p.ty = clamp(p.ty + (p.vy || 0), 0.08, 0.92);
        p.vx = 0;
        p.vy = 0;
      }
    });
  }

  function createProjector3D(lm, W, H) {
    const cam = lm.cam || { x: 0, y: -64, z: 36, lx: 0, ly: 0, lz: 0 };
    const norm = (v) => {
      const len = Math.hypot(v[0], v[1], v[2]) || 1;
      return [v[0] / len, v[1] / len, v[2] / len];
    };
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const fwd = norm([cam.lx - cam.x, cam.ly - cam.y, cam.lz - cam.z]);
    const right = norm(cross(fwd, [0, 0, 1]));
    const up = cross(right, fwd);
    const fov = W * (lm.cameraMode === "zoom3d" ? 1.05 : lm.cameraMode === "end3d" ? 0.88 : 0.92);

    return (wx, wy, wz = 0) => {
      const dx = wx - cam.x;
      const dy = wy - cam.y;
      const dz = wz - cam.z;
      const cx = dx * right[0] + dy * right[1] + dz * right[2];
      const cy = dx * up[0] + dy * up[1] + dz * up[2];
      const cz = dx * fwd[0] + dy * fwd[1] + dz * fwd[2];
      const depth = Math.max(5, cz);
      return {
        sx: W / 2 + (cx / depth) * fov,
        sy: H / 2 - (cy / depth) * fov,
        scale: fov / depth,
        depth: cz,
      };
    };
  }

  function drawPitchFrame() {
    const canvas = document.getElementById("gm-pitch-canvas");
    if (!canvas || !liveMatch) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (liveMatch.cameraMode === "classic2d") {
      drawPitch2D(ctx, canvas.width, canvas.height);
    } else {
      drawPitch3D(ctx, canvas.width, canvas.height);
    }
  }

  function drawPitch3D(ctx, W, H) {
    const lm = liveMatch;
    const proj = createProjector3D(lm, W, H);
    const poly = (pts, fill, stroke, lw = 1.5) => {
      const p2 = pts.map(([x, y, z = 0]) => proj(x, y, z));
      ctx.beginPath();
      p2.forEach((p, i) => (i === 0 ? ctx.moveTo(p.sx, p.sy) : ctx.lineTo(p.sx, p.sy)));
      ctx.closePath();
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
      if (stroke) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw;
        ctx.stroke();
      }
    };
    const line3D = (a, b, stroke = "rgba(255,255,255,0.84)", lw = 1.6) => {
      const pa = proj(a[0], a[1], a[2] || 0);
      const pb = proj(b[0], b[1], b[2] || 0);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(pa.sx, pa.sy);
      ctx.lineTo(pb.sx, pb.sy);
      ctx.stroke();
    };

    // 1. Night stadium sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#090f1d");
    sky.addColorStop(0.45, "#15233c");
    sky.addColorStop(1, "#0d1f16");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Stadium floodlight glow
    for (const fx of [W * 0.18, W * 0.82]) {
      const g = ctx.createRadialGradient(fx, 18, 2, fx, 18, 120);
      g.addColorStop(0, "rgba(255,255,235,0.38)");
      g.addColorStop(1, "rgba(255,255,235,0)");
      ctx.fillStyle = g;
      ctx.fillRect(fx - 120, 0, 240, 140);
    }

    // 2. Far-side stadium stand & LED advertising boards
    poly([[-64, 38, 0], [64, 38, 0], [68, 55, 16], [-68, 55, 16]], "#1e293b", "#334155", 1);
    poly([[-56, 36.2, 0], [56, 36.2, 0], [56, 36.2, 2.2], [-56, 36.2, 2.2]], "#0f172a", "#38bdf8", 1.2);
    // Crowd dots on far stand
    for (let i = 0; i < 90; i++) {
      const cx = -60 + ((i * 19.7) % 120);
      const cy = 40 + ((i * 5.3) % 13);
      const cz = 2 + ((cy - 40) * 0.9);
      const cp = proj(cx, cy, cz);
      ctx.fillStyle = i % 3 === 0 ? "#10b981" : i % 3 === 1 ? "#f8fafc" : "#64748b";
      ctx.fillRect(cp.sx - 1.5, cp.sy - 1.5, 3, 2.5);
    }
    // Side stands
    poly([[-64, -38, 0], [-64, 38, 0], [-78, 44, 15], [-78, -44, 15]], "#172030", "#334155", 1);
    poly([[64, -38, 0], [64, 38, 0], [78, 44, 15], [78, -44, 15]], "#172030", "#334155", 1);

    // 3. Outer grass apron & striped pitch
    poly([[-58, -38, 0], [58, -38, 0], [58, 38, 0], [-58, 38, 0]], "#14532d", null);
    const stripes = 12;
    const sw = 105 / stripes;
    for (let i = 0; i < stripes; i++) {
      const x0 = -52.5 + i * sw;
      const x1 = x0 + sw;
      poly([[x0, -34, 0], [x1, -34, 0], [x1, 34, 0], [x0, 34, 0]], i % 2 === 0 ? "#1d6f3b" : "#227e43", null);
    }

    // LED text along far touchline (hidden in end3d so it doesn't overlap midfield)
    const ledMid = proj(0, 36.2, 1.1);
    if (lm.cameraMode !== "end3d" && ledMid.depth > 5) {
      ctx.fillStyle = "#38bdf8";
      ctx.font = `bold ${Math.max(8, Math.round(ledMid.scale * 1.1))}px sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(`KICKRU 3D LIVE  •  ${lm.homeName} vs ${lm.awayName}  •  ${lm.compName}`, ledMid.sx, ledMid.sy);
    }

    // 4. Pitch markings (3D projected)
    poly([[-52.5, -34, 0.02], [52.5, -34, 0.02], [52.5, 34, 0.02], [-52.5, 34, 0.02]], null, "rgba(255,255,255,0.86)", 2);
    line3D([0, -34, 0.02], [0, 34, 0.02], "rgba(255,255,255,0.82)", 1.8);

    // Center circle
    ctx.strokeStyle = "rgba(255,255,255,0.82)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i <= 28; i++) {
      const ang = (i / 28) * Math.PI * 2;
      const p = proj(Math.cos(ang) * 9.15, Math.sin(ang) * 9.15, 0.02);
      if (i === 0) ctx.moveTo(p.sx, p.sy);
      else ctx.lineTo(p.sx, p.sy);
    }
    ctx.stroke();

    // Penalty boxes & 6-yard boxes
    poly([[-52.5, -20.16, 0.02], [-36, -20.16, 0.02], [-36, 20.16, 0.02], [-52.5, 20.16, 0.02]], null, "rgba(255,255,255,0.82)", 1.6);
    poly([[52.5, -20.16, 0.02], [36, -20.16, 0.02], [36, 20.16, 0.02], [52.5, 20.16, 0.02]], null, "rgba(255,255,255,0.82)", 1.6);
    poly([[-52.5, -9.16, 0.02], [-47, -9.16, 0.02], [-47, 9.16, 0.02], [-52.5, 9.16, 0.02]], null, "rgba(255,255,255,0.75)", 1.3);
    poly([[52.5, -9.16, 0.02], [47, -9.16, 0.02], [47, 9.16, 0.02], [52.5, 9.16, 0.02]], null, "rgba(255,255,255,0.75)", 1.3);

    // 5. 3D Goals helper
    const drawGoal3D = (side) => {
      const gx = side * 52.5;
      const bx = side * 55.2;
      const gw = 4.2;
      const gh = 3.1;
      // Netting sides & roof & back
      poly([[gx, -gw, 0], [bx, -gw, 0], [bx, -gw, gh], [gx, -gw, gh]], "rgba(255,255,255,0.14)", "rgba(255,255,255,0.4)", 1);
      poly([[gx, gw, 0], [bx, gw, 0], [bx, gw, gh], [gx, gw, gh]], "rgba(255,255,255,0.14)", "rgba(255,255,255,0.4)", 1);
      poly([[bx, -gw, 0], [bx, gw, 0], [bx, gw, gh], [bx, -gw, gh]], "rgba(255,255,255,0.18)", "rgba(255,255,255,0.45)", 1);
      poly([[gx, -gw, gh], [bx, -gw, gh], [bx, gw, gh], [gx, gw, gh]], "rgba(255,255,255,0.12)", "rgba(255,255,255,0.35)", 1);
      // Posts & Crossbar
      line3D([gx, -gw, 0], [gx, -gw, gh], "#ffffff", 2.6);
      line3D([gx, gw, 0], [gx, gw, gh], "#ffffff", 2.6);
      line3D([gx, -gw, gh], [gx, gw, gh], "#ffffff", 2.8);
    };

    drawGoal3D(-1);
    drawGoal3D(1);

    // 6. Collect all 22 players + ball & Z-sort (back to front)
    const nowPhase = Date.now() * 0.015;
    const entities = [];
    const pushTeam = (players, isMine) => {
      const teamKey = isMine ? lm.mySide : lm.mySide === "home" ? "away" : "home";
      players.forEach((p, idx) => {
        const wx = (p.x - 0.5) * 105;
        const wy = (p.y - 0.5) * 68;
        const pr = proj(wx, wy, 0);
        entities.push({
          kind: "player",
          p,
          idx,
          isMine,
          isOwner: lm.ball.ownerTeam === teamKey && lm.ball.ownerIdx === idx,
          wx,
          wy,
          pr,
        });
      });
    };
    pushTeam(lm.oppLineup, false);
    pushTeam(lm.myLineup, true);

    const bwx = (lm.ball.x - 0.5) * 105;
    const bwy = (lm.ball.y - 0.5) * 68;
    const bwz = (lm.ball.z || 0) * 12;
    const bGround = proj(bwx, bwy, 0);
    const bAir = proj(bwx, bwy, bwz);
    entities.push({ kind: "ball", bwx, bwy, bwz, bGround, bAir, pr: bAir });

    entities.sort((a, b) => b.pr.depth - a.pr.depth);

    // Ball motion trail
    if (lm.ball.trail && lm.ball.trail.length > 1) {
      ctx.beginPath();
      lm.ball.trail.forEach((pt, idx) => {
        const tp = proj((pt.x - 0.5) * 105, (pt.y - 0.5) * 68, (pt.z || 0) * 12);
        if (idx === 0) ctx.moveTo(tp.sx, tp.sy);
        else ctx.lineTo(tp.sx, tp.sy);
      });
      ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    // Passing arcs (dashes from current ball to pass target)
    if (lm.ball.phase === "pass" && lm.ball.passTarget) {
      const a = proj((lm.ball.x - 0.5) * 105, (lm.ball.y - 0.5) * 68, (lm.ball.z || 0) * 12);
      const b = proj((lm.ball.passTarget.tx - 0.5) * 105, (lm.ball.passTarget.ty - 0.5) * 68, 0);
      ctx.beginPath();
      ctx.moveTo(a.sx, a.sy);
      ctx.lineTo(b.sx, b.sy);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.42)";
      ctx.lineWidth = 1.8;
      ctx.setLineDash([7, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    for (const item of entities) {
      if (item.pr.depth < 3) continue;
      if (item.kind === "ball") {
        // Ball ground shadow
        const shR = clamp(0.42 * item.bGround.scale, 2.5, 9);
        ctx.fillStyle = "rgba(0,0,0,0.4)";
        ctx.beginPath();
        ctx.ellipse(item.bGround.sx, item.bGround.sy, shR * 1.15, shR * 0.6, 0, 0, Math.PI * 2);
        ctx.fill();

        // 3D ball in air
        const r = clamp(0.45 * item.bAir.scale, 3.2, 10);
        const grad = ctx.createRadialGradient(item.bAir.sx - r * 0.3, item.bAir.sy - r * 0.3, r * 0.1, item.bAir.sx, item.bAir.sy, r);
        grad.addColorStop(0, "#ffffff");
        grad.addColorStop(1, "#cbd5e1");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(item.bAir.sx, item.bAir.sy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else {
        const { p, idx, isMine, isOwner, pr } = item;
        const h = clamp(2.85 * pr.scale, 13, 44);
        const w = h * 0.44;
        const sx = pr.sx;
        const sy = pr.sy;

        // Ground shadow
        ctx.fillStyle = "rgba(0,0,0,0.34)";
        ctx.beginPath();
        ctx.ellipse(sx, sy, w * 0.82, w * 0.34, 0, 0, Math.PI * 2);
        ctx.fill();

        // Owner / Stamina ring on grass
        if (isOwner) {
          ctx.strokeStyle = "#fde047";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(sx, sy, w * 1.05, w * 0.46, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else if (isMine && typeof p.stamina === "number") {
          ctx.strokeStyle = p.stamina > 60 ? "rgba(110,231,183,0.75)" : p.stamina > 40 ? "#fbbf24" : "#f87171";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.ellipse(sx, sy, w * 0.92, w * 0.4, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (p.stamina / 100));
          ctx.stroke();
        }

        // Running stride animation
        const spd = Math.min(1, Math.hypot(p.vx || 0, p.vy || 0) * 140);
        const stride = lm.paused ? 0 : Math.sin(nowPhase + idx * 1.3) * (w * 0.38) * Math.max(0.25, spd);

        const kit = idx === 0 ? (isMine ? "#f59e0b" : "#9333ea") : isMine ? "#10b981" : "#ef4444";
        const shorts = isMine ? "#064e3b" : "#7f1d1d";

        // Legs (left & right)
        ctx.strokeStyle = "#f1c27d";
        ctx.lineWidth = Math.max(1.8, w * 0.24);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(sx - w * 0.18, sy - h * 0.32);
        ctx.lineTo(sx - w * 0.18 + stride, sy - 1);
        ctx.moveTo(sx + w * 0.18, sy - h * 0.32);
        ctx.lineTo(sx + w * 0.18 - stride, sy - 1);
        ctx.stroke();

        // Shorts
        ctx.fillStyle = idx === 0 ? "#1e293b" : shorts;
        ctx.fillRect(sx - w * 0.38, sy - h * 0.44, w * 0.76, h * 0.16);

        // Arms
        ctx.strokeStyle = kit;
        ctx.lineWidth = Math.max(1.6, w * 0.22);
        ctx.beginPath();
        ctx.moveTo(sx - w * 0.42, sy - h * 0.72);
        ctx.lineTo(sx - w * 0.56, sy - h * 0.48 - stride * 0.6);
        ctx.moveTo(sx + w * 0.42, sy - h * 0.72);
        ctx.lineTo(sx + w * 0.56, sy - h * 0.48 + stride * 0.6);
        ctx.stroke();

        // Jersey Torso
        ctx.fillStyle = kit;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(sx - w * 0.42, sy - h * 0.78, w * 0.84, h * 0.36, 3) : ctx.rect(sx - w * 0.42, sy - h * 0.78, w * 0.84, h * 0.36);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.65)";
        ctx.lineWidth = 1;
        ctx.stroke();

        // Head + Hair
        const headR = Math.max(2.6, h * 0.13);
        ctx.fillStyle = "#f1c27d";
        ctx.beginPath();
        ctx.arc(sx, sy - h * 0.9, headR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#1e293b";
        ctx.beginPath();
        ctx.arc(sx, sy - h * 0.93, headR, Math.PI, Math.PI * 2);
        ctx.fill();

        // Shirt number
        if (h >= 16) {
          ctx.fillStyle = "#fff";
          ctx.font = `bold ${Math.max(8, Math.round(h * 0.25))}px sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(String(idx + 1), sx, sy - h * 0.59);
        }

        // Nameplate for ball owner or scorers
        if (isOwner || (isMine && p.goals > 0)) {
          const label = p.name.slice(0, 6) + (p.goals > 0 ? ` ⚽${p.goals}` : "");
          ctx.fillStyle = "rgba(15,23,42,0.82)";
          ctx.fillRect(sx - 26, sy - h - 16, 52, 13);
          ctx.fillStyle = isOwner ? "#fde047" : "#ffffff";
          ctx.font = "bold 9px sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(label, sx, sy - h - 9.5);
        }
      }
    }
  }

  function drawPitch2D(ctx, W, H) {
    const pad = 16;
    const pw = W - pad * 2;
    const ph = H - pad * 2;

    const stripes = 10;
    for (let i = 0; i < stripes; i++) {
      ctx.fillStyle = i % 2 === 0 ? "#1f6a3a" : "#247641";
      ctx.fillRect((W / stripes) * i, 0, W / stripes + 1, H);
    }

    ctx.strokeStyle = "rgba(255,255,255,0.72)";
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, pad, pw, ph);

    ctx.beginPath();
    ctx.moveTo(W / 2, pad);
    ctx.lineTo(W / 2, H - pad);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(W / 2, H / 2, ph * 0.17, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, 3, 0, Math.PI * 2);
    ctx.fill();

    const boxW = pw * 0.15;
    const boxH = ph * 0.52;
    const goalW = pw * 0.055;
    const goalH = ph * 0.26;
    ctx.strokeRect(pad, H / 2 - boxH / 2, boxW, boxH);
    ctx.strokeRect(W - pad - boxW, H / 2 - boxH / 2, boxW, boxH);
    ctx.strokeRect(pad, H / 2 - goalH / 2, goalW, goalH);
    ctx.strokeRect(W - pad - goalW, H / 2 - goalH / 2, goalW, goalH);

    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.fillRect(pad - 6, H / 2 - 26, 6, 52);
    ctx.fillRect(W - pad, H / 2 - 26, 6, 52);

    const drawTeam = (players, isMine) => {
      const color = isMine ? "#10b981" : "#ef4444";
      const gkColor = isMine ? "#f59e0b" : "#9333ea";
      const teamKey = isMine ? liveMatch.mySide : liveMatch.mySide === "home" ? "away" : "home";

      players.forEach((p, idx) => {
        const px = pad + p.x * pw;
        const py = pad + p.y * ph;
        const isOwner = liveMatch.ball.ownerTeam === teamKey && liveMatch.ball.ownerIdx === idx;

        if (isOwner) {
          ctx.strokeStyle = "#fde047";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(px, py, 14, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (isMine && typeof p.stamina === "number") {
          ctx.strokeStyle = p.stamina > 60 ? "#6ee7b7" : p.stamina > 40 ? "#fbbf24" : "#f87171";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(px, py, 11.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (p.stamina / 100));
          ctx.stroke();
        }
        ctx.fillStyle = idx === 0 ? gkColor : color;
        ctx.beginPath();
        ctx.arc(px, py, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#fff";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = "#fff";
        ctx.font = "bold 9px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(idx + 1), px, py + 0.5);

        if (isOwner || (isMine && p.goals > 0)) {
          ctx.fillStyle = "rgba(0,0,0,0.65)";
          const label = p.name.slice(0, 6) + (p.goals > 0 ? ` ⚽${p.goals}` : "");
          ctx.fillRect(px - 24, py + 12, 48, 12);
          ctx.fillStyle = "#fff";
          ctx.font = "bold 9px sans-serif";
          ctx.fillText(label, px, py + 18);
        }
      });
    };

    drawTeam(liveMatch.oppLineup, false);
    drawTeam(liveMatch.myLineup, true);

    const bx = pad + liveMatch.ball.x * pw;
    const by = pad + liveMatch.ball.y * ph - (liveMatch.ball.z || 0) * 18;
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath();
    ctx.arc(bx + 2, pad + liveMatch.ball.y * ph + 2, 5.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(bx, by, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (lm.ball.phase === "pass" && lm.ball.passTarget) {
      const pA = pad + lm.ball.x * pw;
      const pB = pad + lm.ball.passTarget.tx * pw;
      ctx.strokeStyle = "rgba(0,0,0,0.45)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(pA, pad + lm.ball.y * ph);
      ctx.lineTo(pB, pad + lm.ball.passTarget.ty * ph);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function renderLiveMatchView(root) {
    const lm = liveMatch;
    const bench = state.squad.filter((p) => !p.starter && !lm.subbedOutIds.includes(p.id));

    root.innerHTML = `
      <div class="gm-shell" style="padding-bottom:24px;">
        <header class="gm-appbar">
          <div class="gm-appbar-left">
            <h1>📺 FM 실황 매치 센터</h1>
            <span class="gm-badge">${escapeHtml(lm.compName)}</span>
          </div>
          <div class="gm-appbar-actions">
            <button type="button" class="gm-btn-sm" id="gm-live-arcade" ${lm.finished ? "disabled" : ""}>🎮 직접 플레이</button>
            <button type="button" class="gm-btn-sm is-primary" id="gm-live-exit">✅ ${lm.finished ? "경기장 나가기 (결과 반영)" : "스킵 후 결과 반영"}</button>
          </div>
        </header>

        <main class="gm-main">
          <div class="gm-live-header">
            <div class="gm-live-side">
              ${clubLogoHtml(lm.homeClubId, true)}
              <div>
                <b>${escapeHtml(lm.homeName)}</b>
                <div style="font-size:10px;opacity:0.75;">${lm.mySide === "home" ? "🟢 우리 팀 (홈)" : "🔴 상대 팀 (홈)"}</div>
              </div>
            </div>
            <div class="gm-live-center">
              <span class="gm-live-clock" id="gm-lv-clock">${lm.minute}'</span>
              <div class="gm-live-score" id="gm-lv-score">${lm.hg} : ${lm.ag}</div>
            </div>
            <div class="gm-live-side is-away">
              <div>
                <b>${escapeHtml(lm.awayName)}</b>
                <div style="font-size:10px;opacity:0.75;">${lm.mySide === "away" ? "🟢 우리 팀 (원정)" : "🔴 상대 팀 (원정)"}</div>
              </div>
              ${clubLogoHtml(lm.awayClubId, true)}
            </div>
          </div>

          <div class="gm-cam-bar">
            <div class="gm-cam-group">
              <button type="button" class="gm-cam-btn ${lm.cameraMode === "tv3d" ? "is-active" : ""}" data-cam="tv3d">🎥 3D TV 중계</button>
              <button type="button" class="gm-cam-btn ${lm.cameraMode === "zoom3d" ? "is-active" : ""}" data-cam="zoom3d">🦅 3D 다이내믹 줌</button>
              <button type="button" class="gm-cam-btn ${lm.cameraMode === "end3d" ? "is-active" : ""}" data-cam="end3d">🏟️ 3D 골대 뒤</button>
              <button type="button" class="gm-cam-btn ${lm.cameraMode === "player3d" ? "is-active" : ""}" data-cam="player3d">🎯 3D 플레이어 이면</button>
              <button type="button" class="gm-cam-btn ${lm.cameraMode === "sub3d" ? "is-active" : ""}" data-cam="sub3d">🦥 3D 패스/드리블 이면</button>
              <button type="button" class="gm-cam-btn ${lm.cameraMode === "classic2d" ? "is-active" : ""}" data-cam="classic2d">📋 2D 전술판</button>
            </div>
            <span class="gm-badge is-blue" id="gm-cam-label">3D 스타디움 엔진</span>
          </div>

          <div class="gm-pitch-wrap">
            <canvas id="gm-pitch-canvas" width="640" height="400"></canvas>
            <div class="gm-goal-banner" id="gm-goal-banner">
              <strong id="gm-gb-title">GOAL!!</strong>
              <span id="gm-gb-sub"></span>
            </div>
            <div class="gm-ht-overlay" id="gm-ht-overlay" style="display:${lm.halftimeWaiting ? "flex" : "none"};">
              <h3>⏸️ 하프타임 라커룸 대화 (45')</h3>
              <p>후반전을 앞두고 선수들에게 어떤 메시지를 전할까요?</p>
              <div class="gm-ht-choices">
                <button type="button" class="gm-btn-sm is-primary" data-ht-talk="praise">👏 전반 잘했다 (안정/사기↑)</button>
                <button type="button" class="gm-btn-sm" style="background:#3182f6;color:#fff;border-color:#3182f6;" data-ht-talk="tactics">📋 전술에 집중하자 (균형↑)</button>
                <button type="button" class="gm-btn-sm" style="background:#e11d48;color:#fff;border-color:#e11d48;" data-ht-talk="thrash">🔥 정신 차려라! (공격력 급상승)</button>
              </div>
            </div>
          </div>

          <div class="gm-live-ticker" id="gm-lv-ticker">
            <span>🎙️</span>
            <span id="gm-lv-ticker-text">${escapeHtml(lm.logs[0]?.text || "")}</span>
          </div>

          <section class="gm-card">
            <div class="gm-speed-bar">
              <div class="gm-speed-group">
                <button type="button" class="gm-mini-btn" id="gm-spd-pause">${lm.paused ? "▶️ 재개" : "⏸ 일시정지"}</button>
                <button type="button" class="gm-mini-btn ${lm.speed === 1 ? "is-active" : ""}" data-speed="1">1x</button>
                <button type="button" class="gm-mini-btn ${lm.speed === 2 ? "is-active" : ""}" data-speed="2">2x</button>
                <button type="button" class="gm-mini-btn ${lm.speed === 4 ? "is-active" : ""}" data-speed="4">4x</button>
                <button type="button" class="gm-mini-btn is-danger" id="gm-spd-skip">⏭ 즉시 종료</button>
              </div>
              <span class="gm-badge" id="gm-lv-shout-cd">${lm.shoutCooldown > 0 ? `지시 대기 ${lm.shoutCooldown}분` : "터치라인 지시 가능"}</span>
            </div>

            <div class="gm-shout-grid">
              ${Object.entries(SHOUTS)
                .map(([k, v]) => `<button type="button" class="gm-mini-btn ${lm.activeShout === k ? "is-active" : ""}" data-shout="${k}">${v.label}</button>`)
                .join("")}
            </div>

            <div class="gm-grid-2">
              <div class="gm-field">
                <label>실시간 포메이션 변경</label>
                <select class="gm-select" id="gm-lv-form">
                  ${Object.entries(FORMATIONS)
                    .map(([k, v]) => `<option value="${k}" ${state.formation === k ? "selected" : ""}>${v.label}</option>`)
                    .join("")}
                </select>
              </div>
              <div class="gm-field">
                <label>실시간 전술 철학 변경</label>
                <select class="gm-select" id="gm-lv-tac">
                  ${Object.entries(TACTICS)
                    .map(([k, v]) => `<option value="${k}" ${state.tactic === k ? "selected" : ""}>${v.label}</option>`)
                    .join("")}
                </select>
              </div>
            </div>
          </section>

          <section class="gm-card">
            <div class="gm-card-head">
              <h3>🔄 실시간 선수 교체 (<span id="gm-lv-sub-count">${lm.subsUsed}</span>/5)</h3>
            </div>
            <div class="gm-grid-3" id="gm-sub-controls">
              <div class="gm-field">
                <label>나갈 선수 (선발)</label>
                <select class="gm-select" id="gm-sub-out">
                  ${lm.myLineup.map((p) => `<option value="${p.playerId}">${escapeHtml(p.name)} (${p.pos} · 체력 ${Math.round(p.stamina)}%)</option>`).join("")}
                </select>
              </div>
              <div class="gm-field">
                <label>들어갈 선수 (벤치)</label>
                <select class="gm-select" id="gm-sub-in">
                  ${bench.length ? bench.map((p) => `<option value="${p.id}">${escapeHtml(p.name)} (${p.pos} · OVR ${p.ovr} · 체력 ${p.stamina}%)</option>`).join("") : `<option value="">교체 가능 선수 없음</option>`}
                </select>
              </div>
              <div class="gm-field" style="justify-content:flex-end;">
                <button type="button" class="gm-btn is-primary" id="gm-sub-exec" style="min-height:38px;" ${bench.length === 0 || lm.subsUsed >= 5 ? "disabled" : ""}>🔄 교체 실행</button>
              </div>
            </div>
          </section>

          <section class="gm-card">
            <div class="gm-card-head"><h3>📊 실시간 경기 기록 & 문자 중계</h3></div>
            <div class="gm-stat-bars" id="gm-lv-stats"></div>
            <div class="gm-commentary-log" id="gm-lv-logs"></div>
          </section>

          <section class="gm-card">
            <div class="gm-card-head"><h3>🟢 우리 팀 출전 선수 실시간 컨디션</h3></div>
            <div class="gm-list" id="gm-lv-lineup"></div>
          </section>
        </main>
      </div>
    `;

    document.getElementById("gm-live-exit").addEventListener("click", finalizeLiveMatch);
    document.getElementById("gm-live-arcade").addEventListener("click", launchArcadeMatch);
    document.getElementById("gm-spd-pause").addEventListener("click", () => {
      if (liveMatch.finished || liveMatch.halftimeWaiting) return;
      liveMatch.paused = !liveMatch.paused;
      updateLiveMatchDOM();
      startLiveTimers();
    });
    root.querySelectorAll("[data-speed]").forEach((btn) => {
      btn.addEventListener("click", () => {
        liveMatch.speed = Number(btn.dataset.speed);
        liveMatch.paused = false;
        updateLiveMatchDOM();
        startLiveTimers();
      });
    });
    document.getElementById("gm-spd-skip").addEventListener("click", skipLiveToEnd);

    root.querySelectorAll("[data-cam]").forEach((btn) => {
      btn.addEventListener("click", () => {
        liveMatch.cameraMode = btn.dataset.cam;
        const bwx = (liveMatch.ball.x - 0.5) * 105;
        const bwy = (liveMatch.ball.y - 0.5) * 68;
        if (liveMatch.cameraMode === "zoom3d") {
          liveMatch.cam = { x: bwx * 0.72, y: bwy * 0.28 - 38, z: 20, lx: bwx * 0.9, ly: bwy * 0.65, lz: 0.9 };
        } else if (liveMatch.cameraMode === "end3d") {
          const dir = liveMatch.mySide === "home" ? 1 : -1;
          liveMatch.cam = { x: -dir * 74, y: bwy * 0.35, z: 25, lx: bwx * 0.35 + dir * 12, ly: bwy * 0.5, lz: 0.6 };
        } else {
          liveMatch.cam = { x: bwx * 0.42, y: -64, z: 36, lx: bwx * 0.62, ly: bwy * 0.25, lz: 0 };
        }
        updateLiveMatchDOM();
        drawPitchFrame();
      });
    });

    root.querySelectorAll("[data-shout]").forEach((btn) => {
      btn.addEventListener("click", () => applyShout(btn.dataset.shout));
    });
    root.querySelectorAll("[data-ht-talk]").forEach((btn) => {
      btn.addEventListener("click", () => applyHalftimeTalk(btn.dataset.htTalk));
    });
    document.getElementById("gm-lv-form").addEventListener("change", (e) => {
      state.formation = e.target.value;
      liveMatch.logs.unshift({ min: liveMatch.minute, text: `📐 포메이션을 ${FORMATIONS[state.formation]?.label}(으)로 변경했습니다.`, type: "shout" });
      updateLiveMatchDOM();
    });
    document.getElementById("gm-lv-tac").addEventListener("change", (e) => {
      state.tactic = e.target.value;
      liveMatch.logs.unshift({ min: liveMatch.minute, text: `🧠 전술을 ${TACTICS[state.tactic]?.label}(으)로 변경했습니다.`, type: "shout" });
      updateLiveMatchDOM();
    });
    document.getElementById("gm-sub-exec").addEventListener("click", () => {
      const outId = document.getElementById("gm-sub-out")?.value;
      const inId = document.getElementById("gm-sub-in")?.value;
      if (outId && inId) makeSubstitution(outId, inId);
    });

    updateLiveMatchDOM();
    drawPitchFrame();
  }

  function updateLiveMatchDOM() {
    const lm = liveMatch;
    if (!lm) return;

    const clockEl = document.getElementById("gm-lv-clock");
    const scoreEl = document.getElementById("gm-lv-score");
    const tickerEl = document.getElementById("gm-lv-ticker-text");
    const exitBtn = document.getElementById("gm-live-exit");
    const pauseBtn = document.getElementById("gm-spd-pause");
    const shoutCdEl = document.getElementById("gm-lv-shout-cd");
    const htOverlay = document.getElementById("gm-ht-overlay");
    const goalBanner = document.getElementById("gm-goal-banner");

    if (clockEl) clockEl.textContent = lm.finished ? "FT (90')" : lm.halftimeWaiting ? "HT (45')" : `${lm.minute}'`;
    if (scoreEl) scoreEl.textContent = `${lm.hg} : ${lm.ag}`;
    if (tickerEl) tickerEl.textContent = lm.logs[0]?.text || "";
    if (exitBtn) exitBtn.textContent = lm.finished ? "✅ 경기장 나가기 (결과 반영)" : "⏭️ 스킵 후 결과 반영";
    if (pauseBtn) pauseBtn.textContent = lm.paused ? "▶️ 재개" : "⏸ 일시정지";
    if (shoutCdEl) shoutCdEl.textContent = lm.shoutCooldown > 0 ? `지시 대기 ${lm.shoutCooldown}분` : "터치라인 지시 가능";
    if (htOverlay) htOverlay.style.display = lm.halftimeWaiting ? "flex" : "none";

    if (goalBanner) {
      if (lm.goalBanner) {
        goalBanner.classList.add("is-show");
        document.getElementById("gm-gb-title").textContent = lm.goalBanner.isMyGoal ? "⚽ GOAL!!" : "🚨 실점";
        document.getElementById("gm-gb-sub").textContent = `${lm.goalBanner.team} · ${lm.goalBanner.scorer}`;
      } else {
        goalBanner.classList.remove("is-show");
      }
    }

    document.querySelectorAll("[data-cam]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.cam === lm.cameraMode);
    });
    const camLbl = document.getElementById("gm-cam-label");
    if (camLbl) {
      camLbl.textContent =
        {
          tv3d: "3D TV 중계",
          zoom3d: "3D 다이내믹 줌",
          end3d: "3D 골대 뒤",
          classic2d: "2D 클래식 전술판",
          player3d: "3D 플레이어 이면",
          sub3d: "3D 패스/드리블 이면",
        }[lm.cameraMode] || "3D 스타디움 엔진";
    }
    document.querySelectorAll("[data-speed]").forEach((btn) => {
      btn.classList.toggle("is-active", Number(btn.dataset.speed) === lm.speed);
    });
    document.querySelectorAll("[data-shout]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.shout === lm.activeShout);
    });

    // Stats bars
    const statsEl = document.getElementById("gm-lv-stats");
    if (statsEl) {
      const totPoss = Math.max(1, lm.stats.possHome + lm.stats.possAway);
      const pHome = Math.round((lm.stats.possHome / totPoss) * 100);
      const pAway = 100 - pHome;
      const totShots = Math.max(1, lm.stats.shotsHome + lm.stats.shotsAway);
      const sHomePct = Math.round((lm.stats.shotsHome / totShots) * 100);
      const totXg = Math.max(0.01, lm.stats.xgHome + lm.stats.xgAway);
      const xHomePct = Math.round((lm.stats.xgHome / totXg) * 100);
      const passHomePct = lm.stats.passHome ? Math.round((lm.stats.passHomeS / lm.stats.passHome) * 100) : 0;
      const passAwayPct = lm.stats.passAway ? Math.round((lm.stats.passAwayS / lm.stats.passAway) * 100) : 0;

      statsEl.innerHTML = `
        <div class="gm-stat-bar-row">
          <div class="gm-stat-bar-nums"><span>${pHome}%</span><span>점유율</span><span>${pAway}%</span></div>
          <div class="gm-stat-bar-track"><div class="gm-stat-bar-home" style="width:${pHome}%"></div><div class="gm-stat-bar-away" style="width:${pAway}%"></div></div>
        </div>
        <div class="gm-stat-bar-row">
          <div class="gm-stat-bar-nums"><span>${lm.stats.shotsHome} (${lm.stats.onTargetHome})</span><span>슈팅 (유효)</span><span>${lm.stats.shotsAway} (${lm.stats.onTargetAway})</span></div>
          <div class="gm-stat-bar-track"><div class="gm-stat-bar-home" style="width:${sHomePct}%"></div><div class="gm-stat-bar-away" style="width:${100 - sHomePct}%"></div></div>
        </div>
        <div class="gm-stat-bar-row">
          <div class="gm-stat-bar-nums"><span>${lm.stats.xgHome.toFixed(2)}</span><span>기대 득점 (xG)</span><span>${lm.stats.xgAway.toFixed(2)}</span></div>
          <div class="gm-stat-bar-track"><div class="gm-stat-bar-home" style="width:${xHomePct}%"></div><div class="gm-stat-bar-away" style="width:${100 - xHomePct}%"></div></div>
        </div>
        <div class="gm-stat-bar-row">
          <div class="gm-stat-bar-nums"><span>${lm.stats.passHomeS}/${lm.stats.passHome} (${passHomePct}%)</span><span>패스 정확률·연결</span><span>${lm.stats.passAwayS}/${lm.stats.passAway} (${passAwayPct}%)</span></div>
          <div class="gm-stat-bar-track"><div class="gm-stat-bar-home" style="width:${passHomePct}%"></div><div class="gm-stat-bar-away" style="width:${100 - passHomePct}%"></div></div>
        </div>
        <div class="gm-stat-bar-row">
          <div class="gm-stat-bar-nums"><span>${lm.stats.clearHome} 골</span><span>수비 타드</span><span>${lm.stats.clearAway} 골</span></div>
          <div class="gm-stat-bar-track"><div class="gm-stat-bar-home" style="width:${lm.stats.clearHome ? clamp(lm.stats.clearHome / (lm.stats.clearHome + lm.stats.clearAway + 1), 0, 1) * 100 : 50}%"></div><div class="gm-stat-bar-away" style="width:${lm.stats.clearAway ? clamp(lm.stats.clearAway / (lm.stats.clearHome + lm.stats.clearAway + 1), 0, 1) * 100 : 50}%"></div></div>
        </div>

      `;
    }

    // Logs
    const logsEl = document.getElementById("gm-lv-logs");
    if (logsEl) {
      logsEl.innerHTML = lm.logs
        .map((l) => {
          const cls = l.type === "goal" ? "is-goal" : l.type === "opp-goal" ? "is-opp-goal" : l.type === "shout" ? "is-shout" : "";
          return `<div class="gm-comm-item ${cls}"><b>${l.min}'</b> ${escapeHtml(l.text)}</div>`;
        })
        .join("");
    }

    // Substitution dropdown refresh
    const subCntEl = document.getElementById("gm-lv-sub-count");
    if (subCntEl) subCntEl.textContent = String(lm.subsUsed);
    const subOutSel = document.getElementById("gm-sub-out");
    const subInSel = document.getElementById("gm-sub-in");
    const subExecBtn = document.getElementById("gm-sub-exec");
    if (subOutSel && subInSel && subExecBtn) {
      const prevOut = subOutSel.value;
      const prevIn = subInSel.value;
      const bench = state.squad.filter((p) => !p.starter && !lm.subbedOutIds.includes(p.id));
      subOutSel.innerHTML = lm.myLineup
        .map((p) => `<option value="${p.playerId}">${escapeHtml(p.name)} (${p.pos} · 체력 ${Math.round(p.stamina)}%)</option>`)
        .join("");
      if (lm.myLineup.some((p) => p.playerId === prevOut)) subOutSel.value = prevOut;
      subInSel.innerHTML = bench.length
        ? bench.map((p) => `<option value="${p.id}">${escapeHtml(p.name)} (${p.pos} · OVR ${p.ovr} · 체력 ${p.stamina}%)</option>`).join("")
        : `<option value="">교체 가능 선수 없음</option>`;
      if (bench.some((p) => p.id === prevIn)) subInSel.value = prevIn;
      subExecBtn.disabled = bench.length === 0 || lm.subsUsed >= lm.maxSubs || lm.finished;
    }

    // Lineup list
    const lineupEl = document.getElementById("gm-lv-lineup");
    if (lineupEl) {
      lineupEl.innerHTML = lm.myLineup
        .map((p) => {
          const grp = POS_GROUP[p.pos];
          const posCls = grp === "GK" ? "is-gk" : grp === "DEF" ? "is-def" : grp === "ATT" ? "is-att" : "";
          return `
            <div class="gm-list-item is-starter">
              <div class="gm-player-main">
                <span class="gm-pos-tag ${posCls}">${p.pos}</span>
                <div class="gm-ovr-pill">${p.ovr}</div>
                <div class="gm-player-info">
                  <div class="gm-player-name">${escapeHtml(p.name)} ${p.goals ? `<span class="gm-badge">⚽ ${p.goals}</span>` : ""} ${p.assists ? `<span class="gm-badge is-blue">🅰️ ${p.assists}</span>` : ""}</div>
                  <div class="gm-player-sub">체력 ${Math.round(p.stamina)}% · 실시간 평점 ${p.rating.toFixed(1)}</div>
                </div>
              </div>
            </div>
          `;
        })
        .join("");
    }
  }

  function ensureManagerDOM() {
    if (!document.body) return null;
    let gmRoot = document.getElementById("gm-root");
    if (!gmRoot) {
      gmRoot = document.createElement("div");
      gmRoot.id = "gm-root";
      document.body.appendChild(gmRoot);
    }

    let fab = document.getElementById("gm-fab-mode");
    if (!fab) {
      fab = document.createElement("button");
      fab.type = "button";
      fab.id = "gm-fab-mode";
      fab.className = "gm-fab-mode";
      fab.textContent = "👔 감독 모드";
      fab.title = "내가 감독이 되어 구단 육성하기";
      fab.addEventListener("click", enterManagerMode);
      document.body.appendChild(fab);
    }
    fab.style.display = document.body.classList.contains("is-manager-mode") ? "none" : "inline-flex";
    return gmRoot;
  }

  function enterManagerMode() {
    if (!getBridge()?.r6) {
      alert("구단 데이터를 불러오는 중입니다. 잠시 후 다시 시도해 주세요.");
      return;
    }
    if (!state) state = loadState();
    document.body.classList.add("is-manager-mode");
    ensureManagerDOM();
    render();
    if (liveMatch && !liveMatch.finished && !liveMatch.paused) {
      startLiveTimers();
    }
  }

  function exitManagerMode() {
    stopLiveTimers();
    document.body.classList.remove("is-manager-mode");
    ensureManagerDOM();
  }

  function mountModeButtons() {
    const actions = document.querySelector(".t-appbar-actions");
    if (actions && !document.getElementById("gm-topbar-btn")) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = "gm-topbar-btn";
      btn.className = "gm-mode-btn";
      btn.textContent = "👔 감독 모드";
      btn.title = "구단 감독 모드로 전환";
      btn.addEventListener("click", enterManagerMode);
      actions.insertBefore(btn, actions.firstChild);
    }
  }

  function mountAllAfterHydration() {
    ensureManagerDOM();
    mountModeButtons();
    if (!mountAllAfterHydration._observing) {
      mountAllAfterHydration._observing = true;
      const observer = new MutationObserver(() => {
        ensureManagerDOM();
        mountModeButtons();
      });
      observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  function init() {
    window.__KICKRU_MANAGER__ = {
      enter: enterManagerMode,
      exit: exitManagerMode,
      getState: () => state,
      getClub,
      getLeague,
      getAllClubs,
      loadCareerState,
      saveState,
      getLiveMatch: () => liveMatch,
      startLiveMatch,
      skipLiveToEnd,
      finalizeLiveMatch,
      buildNewCareer,
      playOneRound,
      nextCupTie,
      launchCupMatch,
      finishSeason,
      startNextSeason,
      generateMarketPool,
      computeTeamStats,
    };

    const tryMount = () => {
      if (window.__KICKRU_BRIDGE__ && document.querySelector(".t-appbar-actions")) {
        // Wait one animation frame after React mounts to avoid hydration mismatch
        if (typeof requestAnimationFrame === "function") {
          requestAnimationFrame(() => mountAllAfterHydration());
        } else {
          mountAllAfterHydration();
        }
        return true;
      }
      return false;
    };

    if (!tryMount()) {
      const timer = setInterval(() => {
        if (tryMount()) clearInterval(timer);
      }, 60);
      setTimeout(() => {
        clearInterval(timer);
        mountAllAfterHydration();
      }, 4000);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
