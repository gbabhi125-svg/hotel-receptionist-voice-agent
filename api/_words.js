// Two small helpers that keep Sini's languages apart.

const HINDI = new Set(('hai hain hoon kya kyun kitna kitne kitni kab kaise kahan kaun kaunsa nahi nahin haan chahiye karo karna kardo kijiye dijiye dena '
  + 'milta milti milega milegi baje aap aapka aapke aapki aapko mujhe mera meri mere humein thoda thodi bahut theek thik batao bataiye bolo '
  + 'raat subah shaam aur ka ki ke ko mein toh bhi abhi yeh woh wala wali rupaye rukna rehna sakte sakta sakti raha rahi rahe hota hoti log sasta mehenga').split(' '));

// Any Hindi at all in it?
export const hasHindi = (text) => (String(text || '').toLowerCase().match(/[\p{L}\p{M}']+/gu) || []).some(w => /[\u0900-\u097F]/.test(w) || HINDI.has(w));

// Is this a Hindi (or mixed) sentence? One stray Hindi word in an English sentence doesn't count.
export function isHindi(text){
  const words = String(text || '').toLowerCase().match(/[\p{L}\p{M}']+/gu) || [];
  const n = words.filter(w => /[\u0900-\u097F]/.test(w) || HINDI.has(w)).length;
  return n > 0 && n / words.length >= 0.25;
}

const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = '  twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const FIRSTS = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' };

function words(n){
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
  if (n < 1000) return ONES[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' ' + words(n % 100) : '');
  if (n < 100000) return words(Math.floor(n / 1000)) + ' thousand' + (n % 1000 ? ' ' + words(n % 1000) : '');
  return words(Math.floor(n / 100000)) + ' lakh' + (n % 100000 ? ' ' + words(n % 100000) : '');
}
const digits = (s) => [...s].map(d => ONES[+d]).join(' ');
const nth = (n) => words(n).replace(/[a-z]+$/, w => FIRSTS[w] || (w.endsWith('y') ? w.slice(0, -1) + 'ieth' : w + 'th'));

// Her voice reads digits in Hindi ("open till gyaarah at night"), so an English line gets its
// numbers spelled out before it is spoken. Hindi lines keep them.
export function englishNumbers(text){
  if (isHindi(text)) return text;
  return text
    .replace(/₹\s?(\d[\d,]*)/g, '$1 rupees')
    .replace(/(\d)\s?[-–]\s?(?=\d)/g, '$1 to ')
    .replace(/\b(ending(?: in| with)?|digits(?: are)?|on) (\d{4})\b/gi, (m, lead, n) => lead + ' ' + digits(n))
    .replace(/\b24\s?[/x]\s?7\b/gi, 'twenty-four seven')
    .replace(/\b(\d{1,2}):(\d{2})\b/g, (m, h, min) => words(+h) + (min === '00' ? '' : min[0] === '0' ? ' oh ' + ONES[+min[1]] : ' ' + words(+min)))
    .replace(/\b(room(?: number| no\.?)?) (\d{3,4})\b/gi, (m, room, n) => room + ' ' + digits(n))
    .replace(/\b(\d{1,2})(?:st|nd|rd|th)\b/gi, (m, n) => nth(+n))
    .replace(/\b(19|20)(\d{2})\b(?!\s?rupees)/g, (m, a, b) => words(+a) + ' ' + (b[0] === '0' ? 'oh ' + ONES[+b[1]] : words(+b)))
    .replace(/\d[\d,]*\d|\d/g, (n) => {
      const plain = n.replace(/,/g, '');
      return !n.includes(',') && (plain.length > 5 || plain[0] === '0' && plain.length > 1 || plain === '112') ? digits(plain) : words(+plain);
    })
    .replace(/%/g, ' percent');
}

// The guest is done: a goodbye or thanks anywhere, or just "no" to "anything else?".
const DONE = /\b(bye|goodbye|good ?night|thanks|thank you|that'?s (all|it)|nothing else|hang up|dhanyavaad|shukriya|alvida)\b|बाय|धन्यवाद|शुक्रिया|अलविदा|थैंक|बस इतना/i;
const NO = /^(no|nope|nahi|nahin|नहीं|जी नहीं|नहीं जी|बस)[\s.,!।]*$/i;
export const saidBye = (heard) => DONE.test(heard) || NO.test(heard.trim());
