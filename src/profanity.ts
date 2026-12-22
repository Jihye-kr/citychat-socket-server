import { composeJamo } from "./composeJamo";

// 글자 사이에 끼워 넣은 숫자, 기호, ㅋㅎ. 띄어쓰기는 "다시 발표" 같은 말이 걸려서 넣지 않는다.
const GAP = "[^가-힣ㄱ-ㅊㅌㅍㅏ-ㅣa-z\\s]{0,3}";
// 초성만 쓴 욕은 띄어 써도 잡는다.
const JAMO_GAP = "[^가-힣ㄱ-ㅎㅏ-ㅣa-z]{0,2}";
const WORD_START = "(?<![가-힣0-9])";
// 앞에 다른 초성이 붙으면 다른 말의 일부로 본다. ㅋ과 ㅎ은 웃음이라 괜찮다.
const JAMO_START = "(?<![ㄱ-ㅊㅌㅍ])";
const JAMO_END = "(?![ㄱ-ㅊㅌㅍ])";
const ANIMALS = "고양이|강아지|오리|새|곰|사자|호랑이|토끼|돼지|거북이|길고양이";

/** 욕과 글자가 같지만 욕이 아닌 말. 검사하기 전에 지운다. */
const HARMLESS = [
  /https?:\/\/\S+/g,
  /시발(?:점|역(?!시)|지점|택시|자동차|열차)/g,
  // 다시발표, 즉시발송, 8시 발차, 날씨발표
  /(?:(?![아야개나와])[가-힣]|\d\s?)[시씨]\s?발(?=견|표|행|생|매|송|언|판|차|사|동|급|전|굴|령|신|휘|각|명|달|효|레|목|자국|걸음|권|주|의|상|등)/g,
  /\d\s?시\s?발/g,
  /슈발리/g,
  // 질병신고, 문병신청
  /[가-힣]병신(?=고|청|분증)/g,
  /병신고/g,
  /\d{4}년?\s?병신년|병신년(?=\s?(?:새해|정월|\d|띠|생))/g,
];

const PROFANITY = [
  // 시발
  "[시씨]발",
  `${WORD_START}[시씨]이*${GAP}[발벌팔펄]`,
  `[아야개나와][시씨]이*${GAP}[발벌팔펄]`,
  `${WORD_START}[쉬쒸씌쓰슈]${GAP}[발벌팔펄]`,
  `(?:^|[^가-힣\\s]\\s*|(?:^|\\s)(?:아|야|와|아오|이런|진짜)\\s)[시씨] 발(?![가-힣])`,
  `${WORD_START}(?:아|아오|에이|이런)\\s?시바(?![가-힣])`,
  `${WORD_START}씨바(?![가-힣])`,
  "[시씨]바(?:새끼|놈|년|알)",
  `${WORD_START}[시씨ㅅㅆ]8(?!\\d)`,
  `${JAMO_START}(?:[ㅅㅆ]${JAMO_GAP}ㅂ)+(?:ㄴ|ㄹㅁ|ㅅㄲ)?${JAMO_END}`,
  `${WORD_START}[시씨](?:ㅂ|bal)`,
  "(?<![a-z])(?:s?sibal|shibal|tlqkf)",
  // 병신
  `[병븅뷩빙]${GAP}신`,
  `${JAMO_START}ㅂ${JAMO_GAP}ㅅ${JAMO_END}`,
  "ㅄ",
  // 새끼
  `개${GAP}새${GAP}끼`,
  `${WORD_START}개(?:[세섀쉐색시]끼|[새색쉐]기|쉐이|자식)`,
  `${WORD_START}(?:이|저|그|요|네|니|야|야이|뭔|어떤)\\s?새끼(?!손|발|줄|\\s?(?:${ANIMALS}))`,
  "(?:병신|미친|양아치|또라이|돌아이|호로|후레|망할|쓰레기|거지|씹|좆)\\s?새끼",
  "^\\s*새끼(?:야|들아)",
  "새[꺄캬]",
  "ㅅㄲ",
  // 그 밖의 욕설
  "미친\\s?(?:놈|넘|년)",
  "ㅁㅊㄴ",
  `지${GAP}랄`,
  `${JAMO_START}ㅈ${JAMO_GAP}[ㄹㄴ]${JAMO_END}`,
  `${WORD_START}존${GAP}[나내]`,
  "[좆좃]",
  `${JAMO_START}ㅈ(?:같|까|됐|밥)`,
  `${WORD_START}족같`,
  `${WORD_START}조까(?![지짓])`,
  "썅|쌍[놈년]",
  "[니느]\\s?애미|느금마|니미(?:럴|씨)|엠창",
  "씹(?:새|할|년|놈|창|탱|팔|발)",
  "뒤질래|뒈[지져질]",
  "엿먹(?:어라|이나)",
  "창[녀년]",
  // 영어
  "(?<![a-z])(?:mother)?f[^a-z0-9]{0,2}[u*x@v][^a-z0-9]{0,2}c[^a-z0-9]{0,2}k",
  "(?<![a-z])(?:bull)?sh[i1!*]t(?:ty|s)?(?![a-z])",
  "(?<![a-z])b[i1!*]tch",
  "(?<![a-z])a[s$]{2}hole",
].map((pattern) => new RegExp(pattern));

/** 분명한 욕설이 들어 있는지 본다. 뜻이 여러 가지인 말은 막지 않고 신고로 처리한다. */
export function hasProfanity(text: string): boolean {
  const plain = text
    .normalize("NFC")
    // 전각 문자(ｆｕｃｋ)를 반각으로 바꾼다.
    .replace(/[！-～]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
    // 화면에 보이지 않는 문자
    .replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g, "")
    .toLowerCase();
  // "ㅅ1발"의 1은 ㅣ 대신 쓴 것이다.
  const composed = composeJamo(plain.replace(/([ㄱ-ㅎ])[1l|!](?=[가-힣ㄱ-ㅎ])/g, "$1ㅣ"));

  return [plain, composed].some((candidate) => {
    const checked = HARMLESS.reduce(
      (rest, harmless) => rest.replace(harmless, "□"),
      candidate
    );
    return PROFANITY.some((pattern) => pattern.test(checked));
  });
}
