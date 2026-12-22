const INITIALS = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
const VOWELS = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ";
const FINALS = " ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ";
const FIRST_SYLLABLE = "가".charCodeAt(0);

/** 흩어 쓴 자모를 글자로 합친다. "ㅅㅣㅂㅏㄹ"과 "시바ㄹ"은 "시발"이 된다. */
export function composeJamo(text: string): string {
  return text
    .replace(/([ㄱ-ㅎ])([ㅏ-ㅣ])/g, (pair, initial, vowel) => {
      const index = INITIALS.indexOf(initial);
      if (index === -1) return pair;
      return String.fromCharCode(
        FIRST_SYLLABLE + (index * VOWELS.length + VOWELS.indexOf(vowel)) * FINALS.length
      );
    })
    .replace(/([가-힣])([ㄱ-ㅎ])/g, (pair, syllable, final) => {
      const code = syllable.charCodeAt(0);
      const hasFinal = (code - FIRST_SYLLABLE) % FINALS.length !== 0;
      const index = FINALS.indexOf(final);
      return hasFinal || index === -1 ? pair : String.fromCharCode(code + index);
    });
}
