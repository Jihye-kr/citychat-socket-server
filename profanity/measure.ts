import { readFileSync } from "fs";
import path from "path";
import { hasProfanity } from "../src/profanity";

interface Sentences {
  /** 막아야 하는 글 */
  block: string[];
  /** 막으면 안 되는 글 */
  allow: string[];
}

const testset: Record<string, Sentences> = JSON.parse(
  readFileSync(path.join(__dirname, "testset.json"), "utf8")
);

// 비교 기준: 글에 단어가 그대로 들어 있는지만 보는 방법
const WORDS = [
  "시발", "씨발", "ㅅㅂ", "ㅆㅂ", "병신", "ㅂㅅ", "새끼", "지랄", "ㅈㄹ",
  "존나", "ㅈㄴ", "좆", "썅", "씹", "미친", "fuck", "shit", "bitch",
];
const wordListOnly = (text: string) =>
  WORDS.some((word) => text.toLowerCase().includes(word));

const percent = (count: number, total: number) =>
  `${((count / total) * 100).toFixed(1)}% (${count}/${total})`;

const showSentences = process.argv.includes("--show");

for (const [setName, { block, allow }] of Object.entries(testset)) {
  for (const [name, check] of Object.entries({
    "단어만 비교": wordListOnly,
    "지금 규칙": hasProfanity,
  })) {
    const missed = block.filter((text) => !check(text));
    const wronglyBlocked = allow.filter(check);
    console.log(
      `${setName} | ${name} | 놓친 욕설 ${percent(missed.length, block.length)}` +
        ` | 잘못 막은 글 ${percent(wronglyBlocked.length, allow.length)}`
    );
    if (showSentences && check === hasProfanity) {
      missed.forEach((text) => console.log("  놓침:", text));
      wronglyBlocked.forEach((text) => console.log("  잘못 막음:", text));
    }
  }
}
