const NUMBER_WORDS: Record<string, number> = {
  zero: 0, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11,
  twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100, century: 100,
};
const WORD_PATTERN = new RegExp(`\\b(${Object.keys(NUMBER_WORDS).join('|')})\\b`, 'g');

/** Every number in a text, whether written as digits or as a word. */
export function numbersIn(text: string): Set<number> {
  // In "1 four and 2 six", four and six are kinds of boundary, not amounts.
  const lower = text.toLowerCase().replace(/\b(\d+|one|a) (?:four|six)\b/g, '$1');
  const digits = (lower.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  const words = (lower.match(WORD_PATTERN) ?? []).map((word) => NUMBER_WORDS[word]!);
  return new Set([...digits, ...words]);
}

/**
 * The guardrail against invented stats. An answer passes only if every number in it, and every
 * player it names, is in the facts we computed, and it mentions what it has to mention.
 */
export function isGrounded(answer: string, facts: unknown, knownPlayers: string[], mustMention: string[] = []): boolean {
  const factText = JSON.stringify(facts);
  const allowed = numbersIn(factText);
  const lowerAnswer = answer.toLowerCase();
  const lowerFacts = factText.toLowerCase();
  const surname = (player: string) => player.toLowerCase().split(' ').at(-1)!;
  return (
    [...numbersIn(answer)].every((number) => allowed.has(number)) &&
    knownPlayers.every((player) => !lowerAnswer.includes(surname(player)) || lowerFacts.includes(surname(player))) &&
    mustMention.every((text) => lowerAnswer.includes(text.toLowerCase()))
  );
}
