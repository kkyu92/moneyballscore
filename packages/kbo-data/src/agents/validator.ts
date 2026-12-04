/**
 * Validator Layer 1 — LLM 응답 결정론적 검증
 *
 * 환각·편향·금칙어·선수명 발명을 차단. 다음 LLM 출력 경로를 cover:
 *   - team-agent: validateTeamArgument (홈/원정 team-agent JSON)
 *   - judge-agent: validateJudgeReasoning (심판 reasoning 자유 텍스트)
 *   - postview: validateJudgeReasoning + validateFactorAttribution (사후분석)
 *   - calibration-agent: validateCalibrationHint (calibration hint 자유 텍스트)
 *   - 위반 reasoning 은 maskViolatedReasoning 으로 mask (사용자 가시 leak 차단)
 *   - notifyValidationViolations 가 Sentry tag 로 위반 capture (silent drift 사전 감지)
 *
 * 위반 시 AgentResult.success=false 로 전환되어 debate.ts 의 기존 fallback 경로 사용.
 *
 * 정책:
 *   strict (프로덕션/Claude 기본):
 *     - 환각 숫자 count ≥ HALLUCINATED_NUMBER_HARD_THRESHOLD (3) → hard reject
 *     - 환각 숫자 count 1~2 → warn 강등 (LLM nondeterminism 허용)
 *     - 선수명 발명 1건 이상 → hard reject
 *     - 경고(금칙어, claim-type 분류 불가, 환각숫자 warn) 3건 이상 → reject
 *   lenient (로컬 Ollama 개발 전용):
 *     - 선수명 발명은 hard→warn으로 강등 (exaone 환각 허용치)
 *     - 환각 숫자 동일 정책 (count ≥ 3 hard, 1~2 warn)
 *     - 경고 6건 이상 → reject (WARN_LIMIT_LENIENT=5)
 *
 * 호출부는 NODE_ENV=production이면 무조건 strict.
 *
 * 환각 숫자 threshold 도입 (cycle 884):
 *   사용자 며칠 누적 fail 원인 = Claude API 가 단일 hallucinated_number 1개 (예: 4.66) 만
 *   생성해도 hard reject → 4/5 game predictions 누락 영속. LLM nondeterminism = 1~2개 hallucinate
 *   자주 발생 (특히 DH/recent stats 한국야구 도메인). 1~2개 warn 강등 = 통과 + maskViolatedReasoning
 *   으로 leak 차단 보존. 3개+ = LLM quality 실제 문제 = hard reject 유지.
 */

import { KBO_TEAMS } from '@moneyball/shared';
import { buildAgentContext, renderMetricsAndRecentFormForLLM, formatGapAwareStat } from '../context/agent-context';
import { MetricRegistry } from '../context/metrics';
import type { GameContext, TeamArgument } from './types';

// ============================================
// 타입
// ============================================

type ViolationSeverity = 'hard' | 'warn';

type ViolationType =
  | 'hallucinated_number'
  | 'invented_player_name'
  | 'banned_phrase'
  | 'unclassified_claim'
  | 'low_weight_factor_emphasis';

export interface Violation {
  type: ViolationType;
  severity: ViolationSeverity;
  detail: string;
}

interface ValidationResult {
  ok: boolean;
  violations: Violation[];
}

// ============================================
// 상수
// ============================================

// Q2 임계값 — 운영 1주 dry-run 결과 기반 재조정 가능
export const HARD_LIMIT = 0;
export const WARN_LIMIT = 2; // strict: 3건 이상이면 reject
export const WARN_LIMIT_LENIENT = 5; // lenient: 6건 이상이면 reject

// 환각 숫자 hard threshold — count 이상 시 hard, 미만 = warn 강등 (cycle 884).
// LLM nondeterminism 으로 1~2개 hallucinate 자주 발생 → strict mode 도 1~2개 warn 통과.
// 3개+ = LLM quality 실제 문제 = hard reject 유지.
const HALLUCINATED_NUMBER_HARD_THRESHOLD = 3;

type ValidationMode = 'strict' | 'lenient';

/**
 * 호출부 mode 결정 헬퍼.
 * 프로덕션에서는 무조건 strict. LLM_BACKEND가 실수로 ollama로 설정돼도 차단.
 */
export function resolveValidationMode(env: NodeJS.ProcessEnv = process.env): ValidationMode {
  if (env.NODE_ENV === 'production') return 'strict';
  if (env.LLM_BACKEND === 'ollama') return 'lenient';
  return 'strict';
}

// 화이트리스트 — 환각 검사에서 제외할 일반 숫자
// (단일 digit, 일반적 이닝·아웃카운트·스트라이크·볼 숫자)
const NUMERIC_WHITELIST = new Set([
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
  '10', '100', // 100% 같은 표현
  // 일반 % 수치 (50, 60 등) false positive 방지
  '50', '20', '30', '40', '60', '70', '80', '90',
]);

// 부동소수점 비교 허용 오차 — 4자리 소수까지 일치로 판단
const NUMERIC_EPSILON = 0.0001;

/**
 * 주입된 수치들의 산술 파생값(차이·합·비율·percent 변환)을 허용.
 *
 * LLM이 합리적으로 계산한 차이값(예: FIP 4.1 - 3.42 = 0.68)을 환각으로 분류하던 버그 차단.
 * 주입 수치 pairwise로 |a-b|, a+b, a/b, a*100 등을 미리 계산해 허용 set에 추가.
 */
function computeArithmeticDerivatives(injectedNums: number[]): Set<string> {
  const derived = new Set<string>();

  // 1. 각 수치의 percent 변환 — 범위 제약 없이 × 100
  //    0.7 → 70, 0.34 → 34, 1.02 → 102 (parkFactor), 3.42 → 342 등
  for (const n of injectedNums) {
    if (n > 0) {
      derived.add(String(Math.round(n * 100)));
    }
    // 백분율 수치 → 소수 변환 (65 → 0.65)
    if (Number.isInteger(n) && n >= 1 && n <= 100) {
      derived.add(normalizeNum(String(n / 100)));
    }
  }

  // 2. Pairwise 차이·합 (중복 제거는 Set이 처리)
  for (let i = 0; i < injectedNums.length; i++) {
    for (let j = i + 1; j < injectedNums.length; j++) {
      const a = injectedNums[i];
      const b = injectedNums[j];
      derived.add(normalizeNum(String(Math.abs(a - b))));
      derived.add(normalizeNum(String(a + b)));
      // 비율 — 소수 4자리까지
      if (b !== 0) {
        derived.add(normalizeNum((a / b).toFixed(4)));
      }
      if (a !== 0) {
        derived.add(normalizeNum((b / a).toFixed(4)));
      }
    }
  }

  return derived;
}

// ============================================
// 일반 한국어 3자 명사 화이트리스트 (선수명 false positive 방지)
// ============================================
// 야구 분석 맥락에서 자주 등장하지만 선수명이 아닌 3자 단어들.
// "가능성이", "창출력을", "경쟁력이" 등이 false positive 로 reject 되던 문제 차단.
const COMMON_KOREAN_NOUNS = new Set([
  // 일반 분석 어휘
  '가능성', '생산성', '경쟁력', '창출력', '주도권', '신뢰도', '안정성',
  '효율성', '영향력', '확실성', '우월성', '기대치', '위험도', '균형감',
  '유연성', '변동성', '지속성', '일관성', '적응력', '회복력',
  // -적 접미사 형용사 (자주 등장, 선수명 아님)
  '생산적', '중립적', '효율적', '전략적', '결정적', '상대적', '절대적',
  '압도적', '긍정적', '부정적', '기본적', '구체적', '일반적', '본질적',
  '실질적', '지속적', '합리적', '이성적', '기술적', '통계적', '논리적',
  '공격적', '방어적', '현실적', '이상적', '직접적', '간접적', '점진적',
  '혁신적', '적극적', '소극적', '능동적', '수동적', '자동적', '수치적',
  // 야구 용어 (3자)
  '득점권', '출루율', '장타율', '도루율', '피안타', '피홈런', '삼진율',
  '실점률', '방어율', '자책점', '타격률', '볼넷률', '피칭률',
  // 상황 서술
  '선취점', '결정타', '역전승', '패전처', '경기력', '집중력',
  '기동력', '수비력', '타격력', '투구력', '공격력', '방어력',
  '득점력', '돌파력', '파워력',
  // cycle 982 — 한국어 합성어 (recent form 류)
  '최근폼', '팀모멘', '이번주', '저번주', '다음주', '오늘밤',
  // cycle 986 — 야구 도메인 plural (X + 들 접미사). false positive evidence:
  //   1524 (5/24): "안타들" → invented_player_name:hard 분류
  '안타들', '홈런들', '삼진들', '볼넷들', '실책들', '득점들', '실점들',
  '타자들', '투수들', '선수들', '경기들', '이닝들', '점수들', '주자들',
  '플레이', '아웃들',
  // cycle 986 — 야구 도메인 3자 감각·상태 합성어
  '타격감', '컨택감', '구위감', '제구감', '투구감', '타선감', '타순감',
  '페이스', '폼감각', '리듬감', '안정감', '집중감', '경기감', '주도감',
  // cycle 986 — 야구 도메인 3자 운영·전략 합성어
  '작전상', '전술상', '운영상', '교체감', '벤치감',
  // cycle 986 (5/27 cron fire 후속 사례 15 family 1차 잔존) —
  // 야구 분석 추상 명사 (X+성 접미사). false positive evidence:
  //   1599 (5/27 SS@SK): "우수성" → invented_player_name:hard 분류.
  // "X+성" 접미사 일괄 처리 = 진짜 인명 ("김민성" / "박진성" 등 3자 이름) 위험 ↑↑
  // → 화이트리스트 명시 박제 (안전 path). isKoreanAdjectivalSuffix 의 "-적" 패턴 정합.
  '우수성', '유리성', '불리성', '결정성', '정확성', '명확성', '열등성',
  '다양성', '단일성', '통일성', '비효율', '비합리', '실효성', '타당성',
  '적합성', '부적합', '필요성', '중요성', '심각성', '유효성',
  // 외래어·일반 명사
  '데이터', '시스템', '밸런스', '페이스', '모멘텀', '컨디션',
  '스타트', '매치업',
  // 동사 활용형 (3자)
  '어준다', '어간다', '어내다', '어주다', '어가다', '어오다',
  '여진다', '여낸다', '여내다', '여준다', '여간다',
  '해진다', '해낸다', '해본다', '해가다',
  // 조사 접미사 혼동
  '수치가', '모델이', '지표가', '결과가', '분석이',
]);

// 3자 단어가 "-적"으로 끝나면 파생형용사 — 선수명이 아닐 확률 매우 높음
// 한국어 파생접미사 -적은 adjective 생성용. 모든 -적 3자 단어 자동 제외.
function isKoreanAdjectivalSuffix(word: string): boolean {
  return word.length === 3 && word.endsWith('적');
}

// 캡처된 3자 끝 글자가 한국어 단음 조사/접속어 시 reject — "X(2자) + 조사(1자)"
// 형태가 highConfidencePattern `[가-힣]{3}` 으로 매칭되는 false positive 차단.
// cycle 981 evidence: "두산이"(두산+이) / "전까지"(전+까지). subjectMarkerPattern
// 의 lookahead `(?=[이가은는])` 는 captured 외 조사 분리해서 안전, 본 helper 는
// highConfidencePattern 의 verb 매칭 path 가드.
const KOREAN_PARTICLE_END_CHARS = new Set([
  '이', '가', '은', '는', '을', '를', '도', '만', '지', '까', '서', '에',
  '의', '와', '과', '께', '나', '며',
]);
function endsWithKoreanParticle(word: string): boolean {
  return word.length === 3 && KOREAN_PARTICLE_END_CHARS.has(word[2]);
}

// 야구 선수 맥락 동사 (이게 뒤에 오면 진짜 선수명일 가능성 높음)
// 주의: 일반 단어("선발", "마운드", "교체")는 제외. 진짜 "선수+동사" 구조만.
const PLAYER_CONTEXT_VERBS = [
  '등판', '선발로', '투수로', '타자로', '출전', '결장',
  '타격', '삼진', '홈런', '피칭', '완투', '세이브',
];

// 한국 성씨 상위 ~50개. 실제 이름 패턴 매칭에 사용.
// 일반 3자 단어를 "(1성) + (2이름)"으로 오분류하던 버그 차단.
// 이 성씨로 시작하지 않는 3자 단어는 이름이 아닐 확률 매우 높음.
// export = test 회귀 가드용.
export const KOREAN_FAMILY_NAMES =
  '김이박최정강조윤장임한오서신권황안송전홍유고문손양배백허남심노하곽성차주우구민';

// 금칙어 — 내러티브·심리·성격 관련
const BANNED_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /왕조/, label: '역사 내러티브(왕조)' },
  { pattern: /무관/, label: '역사 내러티브(무관)' },
  { pattern: /전통적으로/, label: '역사 내러티브(전통)' },
  { pattern: /팬심/, label: '팬심 언급' },
  { pattern: /멘탈/, label: '심리 추측(멘탈)' },
  { pattern: /자신감/, label: '심리 추측(자신감)' },
  { pattern: /프로답지/, label: '성격 평가' },
  { pattern: /컨디션 난조|컨디션난조/, label: '부상·컨디션 추측' },
  { pattern: /게으른|성실한/, label: '성격 평가' },
  { pattern: /집중력/, label: '심리 추측(집중력)' },
];

// claim-type 5개 허용 유형의 신호 단어
// (휴리스틱 — 하나라도 매치되면 해당 유형으로 분류)
const CLAIM_TYPE_SIGNALS: Array<{ type: string; patterns: RegExp[] }> = [
  // 1. 주입 수치 직접 인용 — 숫자 + 지표어
  { type: 'direct_stat', patterns: [/\d+(\.\d+)?\s*(FIP|xFIP|WAR|wOBA|wRC|ISO|ERA|SFR|Elo|BB%|K%)/i, /\d+\.\d+/] },
  // 2. 두 수치 비교 — 비교 연산자 또는 대조 어휘
  { type: 'comparison', patterns: [/[<>]|보다\s*(높|낮|많|적)/, /대비/, /차이/, /격차/] },
  // 3. 팩터 기여도 해석
  { type: 'factor_contribution', patterns: [/팩터|기여|가중치|모델|v\d+(\.\d+)?/] },
  // 4. 상대전적 요약
  { type: 'head_to_head', patterns: [/상대\s*전적|최근\s*\d+경기|\d+승\s*\d+패/] },
  // 5. 통계 추론 — 파크팩터·경향 해석
  { type: 'stat_inference', patterns: [/파크팩터|PF|억제|경향|추세/] },
];

// ============================================
// 서브체크: 환각 숫자
// ============================================

function extractNumbers(text: string): string[] {
  const matches = text.match(/\d+(?:\.\d+)?/g);
  return matches ?? [];
}

// "4.20" ↔ "4.2", "0.340" ↔ "0.34" 같은 trailing-zero 차이를 정규화.
// parseFloat로 숫자 비교, 고정 소수 4자리까지 keying.
function normalizeNum(s: string): string {
  const n = parseFloat(s);
  if (!Number.isFinite(n)) return s;
  // 정수 우선, 그 외엔 trailing zero 제거
  if (Number.isInteger(n)) return String(n);
  // toFixed(4) 후 trailing zero 제거
  return n.toFixed(4).replace(/\.?0+$/, '');
}

export function checkHallucinatedNumbers(
  outputText: string,
  injectionText: string
): Violation[] {
  const outputNums = new Set(extractNumbers(outputText).map(normalizeNum));
  const injectedRaw = extractNumbers(injectionText);
  const injectedNums = new Set(injectedRaw.map(normalizeNum));

  // 주입 수치의 산술 파생값(차이·합·비율·percent) 허용
  const injectedFloats = injectedRaw
    .map((s) => parseFloat(s))
    .filter((n) => Number.isFinite(n));
  const derivedNums = computeArithmeticDerivatives(injectedFloats);

  const hallucinated: string[] = [];
  for (const n of outputNums) {
    if (injectedNums.has(n)) continue;
    if (NUMERIC_WHITELIST.has(n)) continue;
    if (derivedNums.has(n)) continue;

    // 부동소수점 근사 일치 체크 (0.0001 이내 차이면 동일 취급)
    const nFloat = parseFloat(n);
    if (Number.isFinite(nFloat)) {
      const closeMatch = injectedFloats.some(
        (inj) => Math.abs(inj - nFloat) < NUMERIC_EPSILON
      );
      if (closeMatch) continue;
    }

    hallucinated.push(n);
  }

  if (hallucinated.length === 0) return [];
  // cycle 884 — count threshold 적용. 1~2 = warn 강등 (LLM nondeterminism 허용),
  // 3+ = hard reject (LLM quality 실제 문제). maskViolatedReasoning 가 양쪽 모두 mask.
  const severity: ViolationSeverity =
    hallucinated.length >= HALLUCINATED_NUMBER_HARD_THRESHOLD ? 'hard' : 'warn';
  return [
    {
      type: 'hallucinated_number',
      severity,
      detail: `주입 블록에 없는 수치 ${hallucinated.length}개: ${hallucinated.join(', ')}`,
    },
  ];
}

// ============================================
// 서브체크: 선수명 발명
// ============================================

export function checkInventedPlayerNames(
  outputText: string,
  context: GameContext
): Violation[] {
  // 주입 블록에 포함된 선수명
  const allowed = new Set<string>();
  if (context.homeSPStats?.name) allowed.add(context.homeSPStats.name);
  if (context.awaySPStats?.name) allowed.add(context.awaySPStats.name);

  // 한국 성씨 기반 매칭으로 false positive 제거.
  //
  // 1단계: 야구 선수 맥락 동사(등판/선발로/출전/타격 등)가 뒤따르는 3자 이름 — 신뢰도 높음
  // 2단계: 한국 성씨로 시작하는 3자 + 주격조사(이/가/은/는) 매칭 — 진짜 이름 패턴만
  //
  // 일반 3자 단어(과대평가/가능성/창출력) + 조사 조합이 regex 에 잘못 잡히던 버그 차단.
  // 성씨 접두 매칭으로 근본 해결.
  const verbAlternation = PLAYER_CONTEXT_VERBS.join('|');
  const highConfidencePattern = new RegExp(
    `(?<![가-힣])([가-힣]{3})(?=\\s*(?:${verbAlternation}))`,
    'g'
  );
  const subjectMarkerPattern = new RegExp(
    `(?<![가-힣])([${KOREAN_FAMILY_NAMES}][가-힣]{2})(?=[이가은는])`,
    'g'
  );

  const candidates = new Set<string>();

  // 1단계: 동사 뒤 이름 — 일반 명사 + 파생형용사 접미사 + 조사 결합 명사 filter
  // (subjectMarkerPattern 과 동일).
  // verb list 에 noun 류 (타격·삼진·홈런·피칭·완투·세이브) 가 섞여 있어 "공격적 타격"
  // "결정적 홈런" 형 false positive 발생 → 양쪽 pattern 동일 filter 로 차단.
  // cycle 982 — endsWithKoreanParticle 추가: "두산이"(두산+이) / "전까지"(전+까지)
  // 형 "X(2자)+조사(1자)" 가 3자로 매칭되는 false positive 본질 차단.
  for (const m of outputText.matchAll(highConfidencePattern)) {
    const word = m[1];
    if (COMMON_KOREAN_NOUNS.has(word)) continue;
    if (isKoreanAdjectivalSuffix(word)) continue;
    if (endsWithKoreanParticle(word)) continue;
    candidates.add(word);
  }

  // 2단계: 조사 뒤 이름. lookahead 가 captured 외 조사 분리해서 안전하지만
  // defense-in-depth — captured 3자가 조사로 끝나는 케이스 (예: "성씨이가"
  // 형식 — 드물지만 가능) 도 reject.
  for (const m of outputText.matchAll(subjectMarkerPattern)) {
    const word = m[1];
    if (COMMON_KOREAN_NOUNS.has(word)) continue;
    if (isKoreanAdjectivalSuffix(word)) continue;
    if (endsWithKoreanParticle(word)) continue;
    candidates.add(word);
  }

  const invented = Array.from(candidates).filter((n) => !allowed.has(n));

  if (invented.length === 0) return [];
  // detail = mask 함수의 source (extractDetailValues). slice 제한 X — 모두 mask 대상.
  return [
    {
      type: 'invented_player_name',
      severity: 'hard',
      detail: `주입 블록에 없는 3자 이름 후보 ${invented.length}개: ${invented.join(', ')}`,
    },
  ];
}

// ============================================
// 서브체크: 금칙어
// ============================================

export function checkBannedPhrases(outputText: string): Violation[] {
  const hits: Violation[] = [];
  for (const { pattern, label } of BANNED_PATTERNS) {
    if (pattern.test(outputText)) {
      hits.push({
        type: 'banned_phrase',
        severity: 'warn',
        detail: label,
      });
    }
  }
  return hits;
}

// ============================================
// 서브체크: claim-type 분류
// ============================================

/**
 * claim-type 검증 (단순화 버전)
 *
 * 문장 분할 기반은 소수점 숫자("3.2")를 잘못 끊는 문제가 있어 폐기.
 * 대신 **텍스트 전체에 통계 언어 신호가 충분한지**를 본다:
 *  - 소수점 숫자 개수 (통계 수치 사용 증거)
 *  - claim-type 5개 중 매치되는 유형 개수
 * 합산 ≥ 2이면 통과. 그 미만이면 경고(warn).
 *
 * 문장 수준 분류 정확도는 떨어지지만 false positive 최소화 우선.
 */
export function checkClaimTypes(outputText: string): Violation[] {
  const decimalCount = (outputText.match(/\d+\.\d+/g) ?? []).length;

  let signalCount = 0;
  for (const { patterns } of CLAIM_TYPE_SIGNALS) {
    if (patterns.some((p) => p.test(outputText))) signalCount++;
  }

  const total = decimalCount + signalCount;
  if (total >= 2) return [];

  return [
    {
      type: 'unclassified_claim',
      severity: 'warn',
      detail: `통계 수치 ${decimalCount}개 + claim-type 신호 ${signalCount}개 = ${total} (최소 2 필요)`,
    },
  ];
}

// ============================================
// 주입 블록 재구성 (team-agent의 buildUserMessage와 동일 소스)
// ============================================

export function buildInjectionText(context: GameContext, rivalryBlock = '', extraContext = ''): string {
  const { game, homeTeamStats, awayTeamStats, homeSPStats, awaySPStats, homeElo, awayElo, homeRecentForm, awayRecentForm, headToHead, parkFactor } = context;
  const homeName = KBO_TEAMS[game.homeTeam].name;
  const awayName = KBO_TEAMS[game.awayTeam].name;

  // team-agent buildUserMessage 와 동일 소스 정렬:
  // SP WAR 제거 (LLM 미노출 → 환각 통과 갭 차단), gameTime 추가 (시간 숫자 false positive 차단),
  // recentForm Math.round(form*100)% 포맷 (LLM 실제 노출 값 반영).
  const spLine = (p: typeof homeSPStats) =>
    p ? `${p.name} FIP ${p.fip} xFIP ${p.xfip} K/9 ${p.kPer9}` : '미확정';

  const homeFormPct = Math.round(homeRecentForm * 100);
  const awayFormPct = Math.round(awayRecentForm * 100);

  // buildUserMessage 가 prepend 하는 renderContextForLLM(buildAgentContext(...)) 블록 중
  // "[정량 메트릭]" + "[상대 전적 + 최근 폼]" 두 섹션을 renderMetricsAndRecentFormForLLM 원본으로
  // 재사용 (agent-context.ts 단일 source — 라인 수동 나열은 metric 추가마다 재동기화 필요해
  // half-applied fix 재발 위험). cycle 2122 fix 는 recent_form/head_to_head 소수점 percent 만
  // 수동으로 뽑아 동봉했으나, 같은 블록엔 그 외에도 metric 별 가중치% 표기(예: sp_fip /
  // lineup_woba 각 "가중치 15.0%" — NUMERIC_WHITELIST 밖 값)와 WAR/SFR 의 반올림 정수 표기
  // (예: totalWar 18.5 → contextBlock "19", 기존 buildInjectionText 라인은 "18.5"만 보유)가
  // LLM 에 실제 노출되는데 buildInjectionText 가 놓치고 있었음 — 정당한 인용도
  // checkHallucinatedNumbers 가 오탐(hard/warn) 할 위험.
  //
  // "[도메인 컨텍스트]" 섹션(구장/라이벌리/시즌/시간윈도우 hint)은 의도적으로 제외한다 — 실측
  // 결과 그 안의 decorative 숫자(예: KBO_PARKS 정적 park_factor 0.95, 시즌 연도/윈도우 일수)가
  // computeArithmeticDerivatives 의 pairwise 합/차/비 풀에 섞이면 무관한 숫자쌍이 우연히 진짜
  // 환각 숫자와 일치해 놓치는 사례가 발생(예: "K/9" 라벨에서 추출된 잔재값 "9" + 구장 hint
  // "0.95" 의 합 = "9.95" 가 실제 환각 9.95 를 검증 통과시킴). 전체 블록을 통째로 동봉하면
  // 오탐(false positive)은 줄지만 놓침(false negative) 위험이 늘어 순효과가 불확실 — 범위를
  // 명확한 gap(가중치·반올림 정수)으로 좁혀 검증력 저하 없이 fix.
  const ac = buildAgentContext(context);
  const contextBlockText = renderMetricsAndRecentFormForLLM(ac);

  // rivalry-memory 블록 (getRivalryBlock().promptBlock) — team-agent.buildUserMessage 가
  // renderContextForLLM 블록과 별개로 맨 끝에 직접 append 하는 실제 LLM 노출 텍스트
  // (h2h 스코어 + agent_memories.content 숫자). buildAgentContext/renderContextForLLM
  // 경로를 안 타서 위 contextBlockText 재사용만으로는 커버 안 됨 — 누락 시 팀 에이전트가
  // 이 블록의 숫자를 정당 인용해도 checkHallucinatedNumbers 가 환각으로 오탐.
  return [
    `경기: ${awayName} @ ${homeName}`,
    `시간: ${game.gameTime}`,
    `구장: ${game.stadium} / 파크팩터 ${parkFactor}`,
    `[${homeName}] SP ${spLine(homeSPStats)} | wOBA ${homeTeamStats.woba} | ${MetricRegistry.bullpen_fip.ko_name} ${homeTeamStats.bullpenFip} | WAR ${formatGapAwareStat('war', homeTeamStats.totalWar)} | SFR ${formatGapAwareStat('sfr', homeTeamStats.sfr)} | Elo ${homeElo.elo} | ${MetricRegistry.recent_form.ko_name} ${homeFormPct}%`,
    `[${awayName}] SP ${spLine(awaySPStats)} | wOBA ${awayTeamStats.woba} | ${MetricRegistry.bullpen_fip.ko_name} ${awayTeamStats.bullpenFip} | WAR ${formatGapAwareStat('war', awayTeamStats.totalWar)} | SFR ${formatGapAwareStat('sfr', awayTeamStats.sfr)} | Elo ${awayElo.elo} | ${MetricRegistry.recent_form.ko_name} ${awayFormPct}%`,
    `${MetricRegistry.head_to_head.ko_name} ${headToHead.wins}승 ${headToHead.losses}패`,
    contextBlockText,
    rivalryBlock,
    extraContext,
  ].join('\n');
}

// ============================================
// 공개 API
// ============================================

export function validateTeamArgument(
  arg: TeamArgument,
  context: GameContext,
  mode: ValidationMode = 'strict',
  rivalryBlock = ''
): ValidationResult {
  const outputText = [
    arg.reasoning,
    arg.keyFactor,
    ...arg.strengths,
    ...arg.opponentWeaknesses,
  ].join(' ');

  const injectionText = buildInjectionText(context, rivalryBlock);

  const rawViolations: Violation[] = [
    ...checkHallucinatedNumbers(outputText, injectionText),
    ...checkInventedPlayerNames(outputText, context),
    ...checkBannedPhrases(outputText),
    ...checkClaimTypes(outputText),
  ];

  // lenient: 선수명 발명 hard → warn 강등 (exaone 환각 허용)
  // strict: 원본 severity 유지
  const violations: Violation[] = mode === 'lenient'
    ? rawViolations.map((v) =>
        v.type === 'invented_player_name' ? { ...v, severity: 'warn' as const } : v
      )
    : rawViolations;

  const hardCount = violations.filter((v) => v.severity === 'hard').length;
  const warnCount = violations.filter((v) => v.severity === 'warn').length;

  const warnLimit = mode === 'lenient' ? WARN_LIMIT_LENIENT : WARN_LIMIT;
  const ok = hardCount <= HARD_LIMIT && warnCount <= warnLimit;
  return { ok, violations };
}

// ============================================
// validateJudgeReasoning
// ============================================
//
// JudgeVerdict.reasoning = 블로그 본문 자유 텍스트. validateTeamArgument 가 TeamArgument JSON 만
// 검증하던 갭. 환각 숫자 / 발명 선수 / 금칙어 만 재사용 — claim-type signal 은
// reasoning 자유 글에 false positive 위험 (블로그 톤은 stat 신호 분포 다름) 으로 skip.
//
// rivalryBlock (cycle 2631) — judge 는 home/away 두 팀 논거를 종합해 최종 reasoning 을 쓰는데,
// 각 팀 논거(homeArg.reasoning/awayArg.reasoning) 는 이미 rivalryBlock(getRivalryBlock().promptBlock,
// h2h 스코어 + agent_memories 숫자) 을 실제로 노출받은 상태(cycle 2630 fix). judge 가 그 숫자를
// 정당 인용해 최종 reasoning 에 반영해도, 이 함수가 rivalryBlock 없이 buildInjectionText 를 호출하면
// 동일 환각 오탐 갭이 judge 경로에서 재발한다.
//
// extraContext (cycle 2632) — postview.ts 의 judge-postview 경로는 pre_game 과 다른 프롬프트로
// buildJudgePostviewMessage 가 actual.homeScore/awayScore(실제 스코어), original.homeWinProb
// (pre_game 홈 승리확률 %), original.factors 편향값(factorLines) 을 직접 노출한다. 이 경로도
// 동일 validateJudgeReasoning 을 재사용하지만 buildInjectionText 는 pre_game 전용 주입 블록이라
// 위 세 값이 전혀 없음 — judge 가 "pre_game은 65% 확률로 예측했으나 실제 7-3으로 역전" 처럼
// 정당 인용해도 checkHallucinatedNumbers 가 환각 오탐. extraContext 로 postview 전용 실측값을
// 추가 주입해 pre_game 경로(빈 문자열, 동작 불변)와 postview 경로(오탐 차단)를 분리한다.
export function validateJudgeReasoning(
  reasoning: string,
  context: GameContext,
  mode: ValidationMode = 'strict',
  rivalryBlock = '',
  extraContext = ''
): ValidationResult {
  const injectionText = buildInjectionText(context, rivalryBlock, extraContext);

  const rawViolations: Violation[] = [
    ...checkHallucinatedNumbers(reasoning, injectionText),
    ...checkInventedPlayerNames(reasoning, context),
    ...checkBannedPhrases(reasoning),
  ];

  const violations: Violation[] = mode === 'lenient'
    ? rawViolations.map((v) =>
        v.type === 'invented_player_name' ? { ...v, severity: 'warn' as const } : v
      )
    : rawViolations;

  const hardCount = violations.filter((v) => v.severity === 'hard').length;
  const warnCount = violations.filter((v) => v.severity === 'warn').length;

  const warnLimit = mode === 'lenient' ? WARN_LIMIT_LENIENT : WARN_LIMIT;
  const ok = hardCount <= HARD_LIMIT && warnCount <= warnLimit;
  return { ok, violations };
}

// ============================================
// validateCalibrationHint
// ============================================
//
// team-agent / judge-agent 는 이미 validator 통과하지만 calibration-agent 는 처음부터
// 전혀 검증 안 받고 지나가던 갭 (cycle 2636 발견). CalibrationHint.recentBias /
// teamSpecific / modelWeakness 는 apps/moneyball 의 /analysis/game/[id] 페이지와
// DebateTimeline 컴포넌트에 그대로 노출되는 사용자 가시 자유 텍스트인데도, LLM 이 실제
// 주입받은 PredictionHistory 수치(총 예측 수/적중률/팀별 적중률 등)와 다른 숫자를
// 지어내도 판사/팀 에이전트와 달리 아무 것도 걸러내지 못했다.
//
// calibration-agent 는 GameContext(로스터) 를 안 받으므로 checkInventedPlayerNames /
// checkClaimTypes 는 재사용 불가 — validateJudgeReasoning 이 자유 텍스트 reasoning 에
// claim-type 체크를 skip 하는 것과 동일 근거로 숫자·금칙어 체크만 재사용한다.
// injectionText = calibration-agent 의 buildStatsBlock() (PredictionHistory 수치 전용).
// buildUserMessage() 전체(도메인 컨텍스트 hint 포함)를 넘기면 안 된다 — 파크팩터/시즌
// 등 decorative 숫자가 arithmetic derivative pool 에 섞여 실제 환각 숫자를 놓치는
// false negative 발생(buildInjectionText 의 "[도메인 컨텍스트]" 제외 근거와 동일, 위 참조).
export function validateCalibrationHint(
  outputText: string,
  injectionText: string,
  mode: ValidationMode = 'strict'
): ValidationResult {
  const rawViolations: Violation[] = [
    ...checkHallucinatedNumbers(outputText, injectionText),
    ...checkBannedPhrases(outputText),
  ];

  const hardCount = rawViolations.filter((v) => v.severity === 'hard').length;
  const warnCount = rawViolations.filter((v) => v.severity === 'warn').length;

  const warnLimit = mode === 'lenient' ? WARN_LIMIT_LENIENT : WARN_LIMIT;
  const ok = hardCount <= HARD_LIMIT && warnCount <= warnLimit;
  return { ok, violations: rawViolations };
}

// ============================================
// maskViolatedReasoning
// ============================================
//
// 위반 reasoning 을 fallback 한 줄로 강제 교체하는 대신 위반 부분만 mask. 사용자 가시 reasoning 의
// 정보 가치를 80% 보존하면서 환각/발명 leak 차단.

const MASK_HALLUCINATED_NUMBER = '[검증실패:환각숫자]';
const MASK_INVENTED_PLAYER = '[검증실패:발명선수]';
const MASK_BANNED_PHRASE = '[검증실패:금칙어]';

function extractDetailValues(detail: string): string[] {
  const m = detail.match(/:\s*([^]+)$/);
  if (!m) return [];
  return m[1]
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

export function maskViolatedReasoning(
  reasoning: string,
  violations: Violation[]
): string {
  let masked = reasoning;

  for (const v of violations) {
    if (v.type === 'hallucinated_number') {
      for (const num of extractDetailValues(v.detail)) {
        // detail 엔 normalizeNum 처리된 값만 저장 (예: "3.80" → "3.8"). reasoning 원문의
        // 실제 표기(trailing zero 포함)는 다를 수 있어 리터럴 매칭 대신 숫자 추출 후
        // normalizeNum 비교로 교체 — "3.80" 같은 변형이 마스킹 안 되고 그대로 노출되던 버그.
        masked = masked.replace(/\d+(?:\.\d+)?/g, (match) =>
          normalizeNum(match) === num ? MASK_HALLUCINATED_NUMBER : match
        );
      }
    } else if (v.type === 'invented_player_name') {
      for (const name of extractDetailValues(v.detail)) {
        masked = masked.split(name).join(MASK_INVENTED_PLAYER);
      }
    } else if (v.type === 'banned_phrase') {
      // 전역 치환 — 비전역 replace 는 첫 출현만 mask 해 같은 금칙어 2회째가 사용자 가시 leak.
      for (const { pattern } of BANNED_PATTERNS) {
        masked = masked.replace(new RegExp(pattern.source, 'g'), MASK_BANNED_PHRASE);
      }
    }
  }

  return masked;
}

// ============================================
// validateFactorAttribution
// ============================================
//
// LLM postview 가 지목한 factorErrors 의 factor 가중치를 정량 모델과 cross-check.
// LLM 이 low-weight factor (가중치 < threshold) 를 결과 결정 요인으로 강조할 경우 warn.
// reasoning 자유 텍스트 regex 정확도 한계로 "±10pp 격차" 직접 추출은 보류 —
// 대신 factorErrors 배열 (구조화된 LLM 출력) 의 factor 가중치 cross-check 로 대응.
//
// attribution warning 은 notifyValidationViolations (Sentry) 에서만 capture —
// 사용자 가시 judgeReasoning 에 dev 용어 (factor=foo weight=10% threshold 8%) leak 차단.

interface FactorAttributionInput {
  factor: string;
  predictedBias: number;
}

interface FactorAttributionResult {
  ok: boolean;
  violations: Violation[];
}

export function validateFactorAttribution(
  factorErrors: FactorAttributionInput[],
  weights: Record<string, number>,
  options?: { lowWeightThreshold?: number }
): FactorAttributionResult {
  const threshold = options?.lowWeightThreshold ?? 0.08;
  const violations: Violation[] = [];

  for (const fe of factorErrors) {
    const base = fe.factor.replace(/^(home_|away_)/, '');
    const weight = weights[base];
    if (typeof weight !== 'number') continue;
    if (weight === 0) continue;
    if (weight < threshold) {
      violations.push({
        type: 'low_weight_factor_emphasis',
        severity: 'warn',
        detail: `factor=${fe.factor} weight=${Math.round(weight * 100)}% (threshold ${Math.round(threshold * 100)}%)`,
      });
    }
  }

  const hardCount = violations.filter((v) => v.severity === 'hard').length;
  const warnCount = violations.filter((v) => v.severity === 'warn').length;
  const ok = hardCount <= HARD_LIMIT && warnCount <= WARN_LIMIT;
  return { ok, violations };
}

// ============================================
// notifyValidationViolations (Sentry tag 연계)
// ============================================
//
// 위반 발생 시 Sentry capture. near-miss (warn 1~2 건 통과 case) 도 동일 path → silent drift 사전 감지.
// packages/kbo-data 가 @sentry/nextjs 직접 의존 X — 동적 import + try/catch silent fallback 패턴.
// Sentry 미설치 환경 (test / 로컬 ollama) 에선 자동 no-op.

interface ValidationMeta {
  agent: 'team' | 'judge' | 'calibration';
  gameId: string | number | null;
  backend?: string;
}

export async function notifyValidationViolations(
  result: ValidationResult,
  meta: ValidationMeta
): Promise<void> {
  if (result.violations.length === 0) return;
  if (process.env.NODE_ENV === 'test') return;

  // packages/kbo-data 가 @sentry/nextjs 직접 의존 X → 동적 import + unknown 타입.
  // apps/moneyball runtime 에선 module 해석 성공, test/cli 에선 silent 실패.
  type SentryModule = {
    captureMessage?: (msg: string, opts: unknown) => void;
    getClient?: () => unknown;
  };
  let Sentry: SentryModule | null = null;
  try {
    Sentry = (await import('@sentry/nextjs' as string)) as SentryModule;
  } catch {
    return;
  }
  if (!Sentry || typeof Sentry.captureMessage !== 'function') return;
  if (typeof Sentry.getClient === 'function' && !Sentry.getClient()) return;

  const backend = meta.backend ?? process.env.LLM_BACKEND ?? 'unknown';

  for (const v of result.violations) {
    try {
      Sentry.captureMessage('llm_validator_violation', {
        level: v.severity === 'hard' ? 'error' : 'warning',
        tags: {
          violation_type: v.type,
          severity: v.severity,
          agent: meta.agent,
          backend,
          passed: String(result.ok),
        },
        extra: {
          detail: v.detail,
          game_id: meta.gameId ?? 'unknown',
        },
      });
    } catch {
      // Sentry 호출 자체 실패해도 메인 path 보호
    }
  }
}

// ============================================
// agent fallback Sentry capture
// ============================================
//
// debate.ts / postview.ts 의 agentsFailed=true 시 호출. console.error 만으로는
// Cloudflare Workers cron 환경에서 alert 안 잡힘 (CLAUDE.md 드리프트 사례 6 family).
// notifyValidationViolations 와 동일 동적 import 패턴 — test/local ollama no-op.

interface AgentFailureMeta {
  path: 'pre_game' | 'post_game';
  homeTeam: string;
  awayTeam: string;
  gameId: string | number | null;
  agentError: string | null;
}

// debate.ts + postview.ts 양쪽 path 동일 20-line 패턴 dedupe.
// results[].data 부재 검사 + 첫 fail.error 추출 + console.error + captureAgentFallback 일괄.
export function evaluateAndCaptureAgentFallback(
  results: Array<{ success: boolean; data: unknown; error: string | null }>,
  meta: {
    label: string;
    path: 'pre_game' | 'post_game';
    homeTeam: string;
    awayTeam: string;
    gameId: string | number | null;
  }
): { agentsFailed: boolean; agentError: string | null } {
  const agentsFailed = results.some((r) => !r.data);
  const agentError = results.find((r) => !r.success)?.error ?? null;

  if (agentsFailed) {
    console.error(
      `[${meta.label}] ${meta.awayTeam}@${meta.homeTeam}: 에이전트 fallback — ${agentError ?? 'unknown'}`
    );
    void captureAgentFallback({
      path: meta.path,
      homeTeam: meta.homeTeam,
      awayTeam: meta.awayTeam,
      gameId: meta.gameId,
      agentError,
    });
  }

  return { agentsFailed, agentError };
}

interface JudgeParseFailureMeta {
  homeTeam: string;
  awayTeam: string;
  gameId: string | number | null;
  textExcerpt: string;
  errorMessage: string;
}

// judge parseResponse catch path (JSON parse 실패) 자체 silent fallback Sentry 별도 채널.
// evaluateAndCaptureAgentFallback 은 `r.data == null` 만 감지하지만 parseResponse catch 는
// confidence=0.3 fallback 객체를 정상 데이터처럼 반환 → 22일 silent (cycle 1400 lesson P2).
export async function captureJudgeParseFallback(meta: JudgeParseFailureMeta): Promise<void> {
  if (process.env.NODE_ENV === 'test') return;

  type SentryModule = {
    captureException?: (err: unknown, opts: unknown) => void;
    getClient?: () => unknown;
  };
  let Sentry: SentryModule | null = null;
  try {
    Sentry = (await import('@sentry/nextjs' as string)) as SentryModule;
  } catch {
    return;
  }
  if (!Sentry || typeof Sentry.captureException !== 'function') return;
  if (typeof Sentry.getClient === 'function' && !Sentry.getClient()) return;

  const backend = process.env.LLM_BACKEND ?? 'anthropic';

  try {
    Sentry.captureException(new Error(`judge_parse_fallback: ${meta.errorMessage}`), {
      level: 'warning',
      tags: {
        judge_parse_fallback: 'true',
        agent: 'judge',
        backend,
      },
      extra: {
        home_team: meta.homeTeam,
        away_team: meta.awayTeam,
        game_id: meta.gameId ?? 'unknown',
        text_excerpt: meta.textExcerpt,
        error_message: meta.errorMessage,
      },
    });
  } catch {
    // Sentry 호출 자체 실패해도 메인 path 보호
  }
}

interface CalibrationParseFailureMeta {
  homeTeam: string;
  awayTeam: string;
  textExcerpt: string;
  errorMessage: string;
}

// calibration-agent parseResponse catch path 전용 Sentry 채널. judge-agent parseResponse 와
// 동일 구조 (JSON.parse 실패 시 confidence 없는 all-null CalibrationHint 를 정상 데이터처럼
// 반환) 지만 cycle 1400 P2 fix 당시 judge-agent 만 captureJudgeParseFallback 로 patch 되고
// calibration-agent 는 누락 — evaluateAndCaptureAgentFallback (`r.data == null` 검사) 도
// 감지 못하는 동일 silent family. GameContext 미수신 agent 라 gameId 없음.
export async function captureCalibrationParseFallback(meta: CalibrationParseFailureMeta): Promise<void> {
  if (process.env.NODE_ENV === 'test') return;

  type SentryModule = {
    captureException?: (err: unknown, opts: unknown) => void;
    getClient?: () => unknown;
  };
  let Sentry: SentryModule | null = null;
  try {
    Sentry = (await import('@sentry/nextjs' as string)) as SentryModule;
  } catch {
    return;
  }
  if (!Sentry || typeof Sentry.captureException !== 'function') return;
  if (typeof Sentry.getClient === 'function' && !Sentry.getClient()) return;

  try {
    Sentry.captureException(new Error(`calibration_parse_fallback: ${meta.errorMessage}`), {
      level: 'warning',
      tags: {
        calibration_parse_fallback: 'true',
        agent: 'calibration',
      },
      extra: {
        home_team: meta.homeTeam,
        away_team: meta.awayTeam,
        text_excerpt: meta.textExcerpt,
        error_message: meta.errorMessage,
      },
    });
  } catch {
    // Sentry 호출 자체 실패해도 메인 path 보호
  }
}

interface CalibrationApiFailureMeta {
  homeTeam: string;
  awayTeam: string;
  errorMessage: string;
}

// calibration-agent callLLM 자체 실패(네트워크/크레딧/4xx 등, JSON parse 성공 여부와 무관) 전용
// Sentry 채널. captureCalibrationParseFallback 은 parseResponse catch 안에서만 호출되므로 API
// 콜이 파싱 단계에 도달하기 전에 실패하면 미도달 — debate.ts 의 evaluateAndCaptureAgentFallback
// 도 calibResult 를 애초 설계(#372)부터 미포함(core 3-agent 전용)이라 이 경로는 완전 무신호였음.
export async function captureCalibrationApiFallback(meta: CalibrationApiFailureMeta): Promise<void> {
  if (process.env.NODE_ENV === 'test') return;

  type SentryModule = {
    captureException?: (err: unknown, opts: unknown) => void;
    getClient?: () => unknown;
  };
  let Sentry: SentryModule | null = null;
  try {
    Sentry = (await import('@sentry/nextjs' as string)) as SentryModule;
  } catch {
    return;
  }
  if (!Sentry || typeof Sentry.captureException !== 'function') return;
  if (typeof Sentry.getClient === 'function' && !Sentry.getClient()) return;

  try {
    Sentry.captureException(new Error(`calibration_api_fallback: ${meta.errorMessage}`), {
      level: 'warning',
      tags: {
        calibration_api_fallback: 'true',
        agent: 'calibration',
      },
      extra: {
        home_team: meta.homeTeam,
        away_team: meta.awayTeam,
        error_message: meta.errorMessage,
      },
    });
  } catch {
    // Sentry 호출 자체 실패해도 메인 path 보호
  }
}

interface TeamParseFailureMeta {
  team: string;
  gameId: string | number | null;
  textExcerpt: string;
  errorMessage: string;
}

// team-agent parseResponse catch path 전용 Sentry 채널. judge-agent(cycle 1400 P2)/
// calibration-agent 와 동일 구조 (JSON.parse 실패 시 '데이터 분석 중' 등 generic filler
// TeamArgument 를 정상 데이터처럼 반환) 지만 지금까지 미패치 상태였음 — evaluateAndCaptureAgentFallback
// (`r.data == null` 검사) 도 감지 못하고, generic filler 텍스트는 validateTeamArgument 환각 체크도
// 통과해 완전 silent (cycle 2885 review-code(heavy) 발견, 동일 silent family).
export async function captureTeamParseFallback(meta: TeamParseFailureMeta): Promise<void> {
  if (process.env.NODE_ENV === 'test') return;

  type SentryModule = {
    captureException?: (err: unknown, opts: unknown) => void;
    getClient?: () => unknown;
  };
  let Sentry: SentryModule | null = null;
  try {
    Sentry = (await import('@sentry/nextjs' as string)) as SentryModule;
  } catch {
    return;
  }
  if (!Sentry || typeof Sentry.captureException !== 'function') return;
  if (typeof Sentry.getClient === 'function' && !Sentry.getClient()) return;

  try {
    Sentry.captureException(new Error(`team_parse_fallback: ${meta.errorMessage}`), {
      level: 'warning',
      tags: {
        team_parse_fallback: 'true',
        agent: 'team',
        team: meta.team,
      },
      extra: {
        game_id: meta.gameId ?? 'unknown',
        text_excerpt: meta.textExcerpt,
        error_message: meta.errorMessage,
      },
    });
  } catch {
    // Sentry 호출 자체 실패해도 메인 path 보호
  }
}

interface TeamPostviewParseFailureMeta {
  team: string;
  gameId: string | number | null;
  textExcerpt: string;
  errorMessage: string;
}

// postview.ts parseTeamPostview catch path 전용 Sentry 채널. team-agent(captureTeamParseFallback)
// 와 동일 구조 (JSON.parse 실패 시 raw text slice 를 정상 파싱 결과처럼 반환) 지만 postview 쪽은
// 미패치 상태였음 — evaluateAndCaptureAgentFallback (`r.data == null` 검사) 도 감지 못함 (parse 함수가
// 항상 non-null 객체 반환, throw 없음). cycle 2886 review-code(heavy) 발견, team/judge/calibration 과
// 동일 silent family 의 postview 버전.
export async function captureTeamPostviewParseFallback(
  meta: TeamPostviewParseFailureMeta
): Promise<void> {
  if (process.env.NODE_ENV === 'test') return;

  type SentryModule = {
    captureException?: (err: unknown, opts: unknown) => void;
    getClient?: () => unknown;
  };
  let Sentry: SentryModule | null = null;
  try {
    Sentry = (await import('@sentry/nextjs' as string)) as SentryModule;
  } catch {
    return;
  }
  if (!Sentry || typeof Sentry.captureException !== 'function') return;
  if (typeof Sentry.getClient === 'function' && !Sentry.getClient()) return;

  try {
    Sentry.captureException(new Error(`team_postview_parse_fallback: ${meta.errorMessage}`), {
      level: 'warning',
      tags: {
        team_postview_parse_fallback: 'true',
        agent: 'postview-team',
        team: meta.team,
      },
      extra: {
        game_id: meta.gameId ?? 'unknown',
        text_excerpt: meta.textExcerpt,
        error_message: meta.errorMessage,
      },
    });
  } catch {
    // Sentry 호출 자체 실패해도 메인 path 보호
  }
}

interface JudgePostviewParseFailureMeta {
  gameId: string | number | null;
  textExcerpt: string;
  errorMessage: string;
}

// postview.ts parseJudgePostview catch path 전용 Sentry 채널. captureTeamPostviewParseFallback
// 과 동일 발견 (cycle 2886 review-code(heavy)).
export async function captureJudgePostviewParseFallback(
  meta: JudgePostviewParseFailureMeta
): Promise<void> {
  if (process.env.NODE_ENV === 'test') return;

  type SentryModule = {
    captureException?: (err: unknown, opts: unknown) => void;
    getClient?: () => unknown;
  };
  let Sentry: SentryModule | null = null;
  try {
    Sentry = (await import('@sentry/nextjs' as string)) as SentryModule;
  } catch {
    return;
  }
  if (!Sentry || typeof Sentry.captureException !== 'function') return;
  if (typeof Sentry.getClient === 'function' && !Sentry.getClient()) return;

  try {
    Sentry.captureException(new Error(`judge_postview_parse_fallback: ${meta.errorMessage}`), {
      level: 'warning',
      tags: {
        judge_postview_parse_fallback: 'true',
        agent: 'postview-judge',
      },
      extra: {
        game_id: meta.gameId ?? 'unknown',
        text_excerpt: meta.textExcerpt,
        error_message: meta.errorMessage,
      },
    });
  } catch {
    // Sentry 호출 자체 실패해도 메인 path 보호
  }
}

interface AgentMemoryUpsertFailureMeta {
  league: 'kbo' | 'mlb';
  teamCode: string;
  gameId: string | number | null;
  errorMessage: string;
}

// retro.ts/mlb-retro.ts generateAgentMemories catch path — 기존 console.error 만으로는
// Cloudflare Workers cron 환경에서 alert 안 잡힘 (captureAgentFallback 과 동일 근거).
// per-team tolerant 설계 유지 (throw 안 함, 다음 team/game 계속 진행) — Sentry 가시성만 추가.
export async function captureAgentMemoryUpsertFallback(
  meta: AgentMemoryUpsertFailureMeta
): Promise<void> {
  if (process.env.NODE_ENV === 'test') return;

  type SentryModule = {
    captureException?: (err: unknown, opts: unknown) => void;
    getClient?: () => unknown;
  };
  let Sentry: SentryModule | null = null;
  try {
    Sentry = (await import('@sentry/nextjs' as string)) as SentryModule;
  } catch {
    return;
  }
  if (!Sentry || typeof Sentry.captureException !== 'function') return;
  if (typeof Sentry.getClient === 'function' && !Sentry.getClient()) return;

  try {
    Sentry.captureException(new Error(`agent_memory_upsert_fallback: ${meta.errorMessage}`), {
      level: 'warning',
      tags: {
        agent_memory_upsert_fallback: 'true',
        league: meta.league,
        team: meta.teamCode,
      },
      extra: {
        game_id: meta.gameId ?? 'unknown',
        error_message: meta.errorMessage,
      },
    });
  } catch {
    // Sentry 호출 자체 실패해도 메인 path 보호
  }
}

interface RivalryMemoryFailureMeta {
  source: 'fetchRecentH2H' | 'fetchMemories' | 'getRivalryBlock';
  homeTeam: string;
  awayTeam: string;
  date: string;
  errorMessage: string;
}

// rivalry-memory.ts per-source tolerant 패턴 (console.error level up only, Sentry silent).
// 운영 production Sentry 가시화 누락 → 빈 블록 fallback 이 "정상 매치업 컨텍스트" 로 위장 가능.
// cycle 1425 wave 175 silent drift family — judge-agent (cycle 1400 P2) 와 동일 family.
export async function captureRivalryMemoryFallback(meta: RivalryMemoryFailureMeta): Promise<void> {
  if (process.env.NODE_ENV === 'test') return;

  type SentryModule = {
    captureException?: (err: unknown, opts: unknown) => void;
    getClient?: () => unknown;
  };
  let Sentry: SentryModule | null = null;
  try {
    Sentry = (await import('@sentry/nextjs' as string)) as SentryModule;
  } catch {
    return;
  }
  if (!Sentry || typeof Sentry.captureException !== 'function') return;
  if (typeof Sentry.getClient === 'function' && !Sentry.getClient()) return;

  try {
    Sentry.captureException(new Error(`rivalry_memory_fallback: ${meta.source}: ${meta.errorMessage}`), {
      level: 'warning',
      tags: {
        rivalry_memory_fallback: 'true',
        agent: 'rivalry-memory',
        source: meta.source,
      },
      extra: {
        home_team: meta.homeTeam,
        away_team: meta.awayTeam,
        date: meta.date,
        error_message: meta.errorMessage,
      },
    });
  } catch {
    // Sentry 호출 자체 실패해도 메인 path 보호
  }
}

async function captureAgentFallback(meta: AgentFailureMeta): Promise<void> {
  if (process.env.NODE_ENV === 'test') return;

  type SentryModule = {
    captureException?: (err: unknown, opts: unknown) => void;
    getClient?: () => unknown;
  };
  let Sentry: SentryModule | null = null;
  try {
    Sentry = (await import('@sentry/nextjs' as string)) as SentryModule;
  } catch {
    return;
  }
  if (!Sentry || typeof Sentry.captureException !== 'function') return;
  if (typeof Sentry.getClient === 'function' && !Sentry.getClient()) return;

  const backend = process.env.LLM_BACKEND ?? 'anthropic';
  const errMsg = meta.agentError ?? 'unknown';

  try {
    Sentry.captureException(new Error(`agent_fallback: ${meta.path} ${errMsg}`), {
      level: 'error',
      tags: {
        agent_fallback: 'true',
        agent_path: meta.path,
        backend,
      },
      extra: {
        home_team: meta.homeTeam,
        away_team: meta.awayTeam,
        game_id: meta.gameId ?? 'unknown',
        agent_error: errMsg,
      },
    });
  } catch {
    // Sentry 호출 자체 실패해도 메인 path 보호
  }
}
