import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { hasProfanity } from "../src/profanity";

const { tune } = JSON.parse(
  readFileSync(path.join(__dirname, "../profanity/testset.json"), "utf8")
);

test("규칙을 다듬을 때 쓴 문장을 모두 맞게 나눈다", () => {
  assert.deepEqual(tune.block.filter((text: string) => !hasProfanity(text)), []);
  assert.deepEqual(tune.allow.filter(hasProfanity), []);
});

test("전각 문자, 보이지 않는 문자, 풀어 쓴 한글로 숨긴 욕설을 찾는다", () => {
  assert.ok(hasProfanity("ｆｕｃｋ"));
  assert.ok(hasProfanity("시\u200b발"));
  assert.ok(hasProfanity("시발".normalize("NFD")));
});

test("가장 긴 글도 바로 검사한다", () => {
  const startedAt = performance.now();
  for (const piece of ["시1", "ㅅ ", "개.새.", "f*", "가1시"]) {
    hasProfanity(piece.repeat(2000 / piece.length));
  }
  assert.ok(performance.now() - startedAt < 200);
});
