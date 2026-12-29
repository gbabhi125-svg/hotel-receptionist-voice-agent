// Small helpers that keep Sini's languages apart.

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

// Which language is the call in now ("open" until the guest has said something that shows it)? Real Hindi words or a whole English question decide. A filler,
// a name, a room, a number or "okay" doesn't, so the call stays in the language it was in. Speech
// recognition writes English words in Hindi letters too ("डीलक्स रूम प्लीज"), so letters prove nothing.
const HINDI_SAID = new Set(('hai hain hoon tha thi kya kyun kyu kitna kitne kitni kab kaise kaisa kahan kaun kaunsa nahi nahin mat chahiye karo karna kar kardo kijiye karwana dijiye dena milta milti mil milega milegi batao bataiye bolo boliye baje aap aapka aapke aapki aapko mujhe mera meri mere hum humein humko thoda thodi bahut '
  + 'raat subah shaam kal aaj parso ka ki ke ko mein toh bhi abhi yeh woh wala wali rukna rehna sakte sakta sakti raha rahi rahe hota hoti hoga hogi sasta mehenga liye lagega paise paisa kamra khana nashta paani jaldi baat log bacha bachcha bachche liya sirf dono aur bas itna pakka chalega chalegi sahi dikhao dekho lena bhaiya bhai jaise wahi yahi '
  + 'हैं हूँ हूं था थी थे क्या क्यों क्यूँ कितना कितने कितनी कब कैसे कैसा कहाँ कहां कौन कौनसा नहीं नही मत चाहिए चाहिये करो करना कर करें करके कीजिए दीजिए देना दीजिये मिलता मिलती मिल मिलेगा मिलेगी बताओ बताइए बताइये बोलो बोलिए बोल बजे आप आपका आपके आपकी आपको मुझे मुझको मेरा मेरी मेरे मैं हम हमें हमको हमारा थोड़ा थोड़ी बहुत '
  + 'रात रातें सुबह शाम कल आज परसों का की के को में से पर तो भी अभी यह ये वह वो वाला वाली रुकना रहना सकते सकता सकती रहा रही रहे होता होती होगा होगी सस्ता महंगा लिए लगेगा लगता पैसे पैसा कमरा किराया खाना नाश्ता पानी जल्दी बात लोग बच्चा बच्चे सिर्फ दोनों कुछ कोई खाली गया भैया भाई साहब और').split(' '));
const PASS = /\bwhat about\b|\bhow about\b|\b(theek|thik|thek) hai\b|ठीक है|\b(my name is|name is|this is|it'?s)\b/g;
const ASKS = /^(?:(?:and|so|okay|ok|yes|no|yeah|hi|hello|hey|sorry|please|acha|namaste|नमस्ते|अच्छा|ओके) )*(what|what's|whats|when|where|which|who|why|how|how's|is|are|do|does|did|can|could|will|would|should|may|have|any|tell|show|give|send|cancel|change|call|connect|repeat|speak|व्हाट|वॉट|वेन|वेयर|विच|हाउ|इज|इज़|आर|डू|डज|कैन|कुड|विल) /;
const WANTS = /\b(i|we) (want|need|would|am|have|had|will|can|can't|cannot|don't|do|was|complained)\b|\bi'(d|ll|m|ve)\b|\b(there is|there's|there are|not working)\b|आई (वांट|वॉन्ट|नीड|हैव)/;
const NO_HINDI = /\b(don'?t|do not|can'?t|cannot|not|no|why)\b.*\bhindi\b|\bhindi (nahi|nahin|mat)\b|हिंदी (नहीं|मत)|हिन्दी (नहीं|मत)/, NO_ENGLISH = /\benglish (nahi|nahin|mat|nai)\b|\b(don'?t|do not|can'?t|cannot|no)\b.*\benglish\b|(इंग्लिश|अंग्रेज़ी|अंग्रेजी) (नहीं|मत)/;
const TO_HINDI = /\b(speak|talk|in|use|know|understand)\b.*\bhindi\b|\bhindi (mein|me|main|please|bol|aati|में)|(हिंदी|हिन्दी) (में|बोल|आती|प्लीज)/, TO_ENGLISH = /\b(speak|talk|in|use|switch to)\b.*\benglish\b|\benglish (mein|me|main|please|bol|में)|(इंग्लिश|अंग्रेज़ी|अंग्रेजी) (में|बोल|प्लीज)/;
export function callLanguage(said, now){
  const text = ' ' + String(said || '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}' ]+/gu, ' ').replace(/\s+/g, ' ').trim() + ' ', t = text.trim();
  if (NO_ENGLISH.test(t)) return 'Hindi';
  if (NO_HINDI.test(t)) return 'English';
  if (TO_ENGLISH.test(t)) return 'English';
  if (TO_HINDI.test(t)) return 'Hindi';
  const rest = t.replace(PASS, ' ').replace(/\s+/g, ' ').trim(), all = rest.split(' '), hindi = all.filter(w => HINDI_SAID.has(w)).length;
  const english = all.length > 2 && (ASKS.test(rest + ' ') || WANTS.test(rest));
  if (hindi && !(english && hindi < 2 && all.length > 4)) return 'Hindi';
  return english ? 'English' : now || 'English';
}

const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = '  twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const FIRSTS = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' };

export function words(n){
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
  if (n < 1000) return ONES[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' ' + words(n % 100) : '');
  if (n < 100000) return words(Math.floor(n / 1000)) + ' thousand' + (n % 1000 ? ' ' + words(n % 1000) : '');
  return words(Math.floor(n / 100000)) + ' lakh' + (n % 100000 ? ' ' + words(n % 100000) : '');
}
// The same numbers the way people say them in Hindi, so prices never have to be worked out mid-call.
const HINDI_NUM = ('shunya ek do teen chaar paanch chhe saat aath nau das gyaarah baarah terah chaudah pandrah solah satrah athaarah unnees bees ikkees baais teis chaubees pachees chhabbees sattaais atthaais untees tees iktees battees taintees chauntees paintees chhattees saintees adtees untaalees chaalees iktaalees bayaalees taintaalees chavaalees paintaalees chhiyaalees saintaalees adtaalees unchaas pachaas ikyaavan baavan tirpan chauvan pachpan chhappan sattaavan atthaavan unsath saath iksath baasath tirsath chausath painsath chhiyaasath sadsath adsath unhattar sattar ikhattar bahattar tihattar chauhattar pachhattar chhihattar satattar athhattar unaasi assi ikyaasi bayaasi tiraasi chauraasi pachaasi chhiyaasi sataasi atthaasi navaasi nabbe ikyaanve baanve tiraanve chauraanve pachaanve chhiyaanve sattaanve atthaanve ninyaanve').split(' ');
export function hindiPrice(n){
  if (n >= 100000) return (HINDI_NUM[Math.floor(n / 100000)] + ' lakh ' + (n % 100000 ? hindiPrice(n % 100000) : '')).trim();
  const h = Math.floor(n / 1000), rest = n % 1000;
  if (rest === 500 && h > 2) return 'saadhe ' + HINDI_NUM[h] + ' hazaar';
  return [h ? HINDI_NUM[h] + ' hazaar' : '', rest >= 100 ? HINDI_NUM[Math.floor(rest / 100)] + ' sau' : '', rest % 100 ? HINDI_NUM[rest % 100] : ''].filter(Boolean).join(' ');
}
const digits = (s) => [...s].map(d => ONES[+d]).join(' ');
export const nth = (n) => words(n).replace(/[a-z]+$/, w => FIRSTS[w] || (w.endsWith('y') ? w.slice(0, -1) + 'ieth' : w + 'th'));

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

// What Sarvam's voices are given to say: phone numbers digit by digit, and in English every number in
// words. Hindi lines keep their digits, which the voice reads out in Hindi.
const MONTHS = 'January February March April May June July August September October November December'.split(' ');
export function forVoice(text){
  text = text.replace(/(?<!\d)(?:\+?91[\s-]?)?(\d)[\s-]?(\d)[\s-]?(\d)[\s-]?(\d)[\s-]?(\d)[\s-]?(\d)[\s-]?(\d)[\s-]?(\d)[\s-]?(\d)[\s-]?(\d)(?!\d)/g, (m, ...d) => digits(d.slice(0, 5).join('')) + ', ' + digits(d.slice(5, 10).join('')));
  text = text.replace(/\b(\d{1,2}) (Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\b\.?/g, (m, d, short) => d + ' ' + MONTHS.find(x => x.startsWith(short.slice(0, 3))));
  if (!/[\u0900-\u097F]/.test(text)) return englishNumbers(text
    .replace(/\b12(?::00)?\s?(?:noon|p\.m\.?|pm)(?![a-z])/gi, 'twelve noon')
    .replace(/\b(\d{1,2}(?::\d\d)?)\s?(?:a\.m\.?|am)(?![a-z])/gi, '$1 in the morning')
    .replace(/\b(\d{1,2})((?::\d\d)?)\s?(?:p\.m\.?|pm)(?![a-z])/gi, (m, h, min) => h + min + (+h < 5 ? ' in the afternoon' : +h < 9 ? ' in the evening' : ' at night'))
    .replace(new RegExp('\\b(\\d{1,2}) (' + MONTHS.join('|') + ')\\b', 'g'), (m, d, month) => nth(+d) + ' ' + month));
  return text.replace(/₹\s?(\d[\d,]*)/g, '$1 रुपये').replace(/(\d)\s?%/g, '$1 percent').replace(/\b(room(?: number)?) (\d{3,4})\b/gi, (m, room, n) => room + ' ' + digits(n));
}

// The guest is done: a goodbye or thanks anywhere, or just "no" to "anything else?".
const DONE = /\b(bye|goodbye|good ?night|thanks|thank you|that'?s (all|it)|nothing else|hang up|dhanyavaad|shukriya|alvida)\b|बाय|धन्यवाद|शुक्रिया|अलविदा|थैंक|बस इतना/i;
const NO = /^(no|nope|nahi|nahin|नहीं|जी नहीं|नहीं जी|बस)[\s.,!।]*$/i;
export const saidBye = (heard) => DONE.test(heard) || NO.test(heard.trim());

// Her own goodbye, in either language. She sometimes says it without calling end_call.
const HER_BYE = /\b(bye|goodbye|good ?night|have a (great|good|nice|lovely|wonderful|pleasant)|take care|shukriya|dhanyavaad|dhanyawad|namaste|alvida|phir milenge|shubh)\b|शुक्रिया|धन्यवाद|नमस्ते|अलविदा|फिर मिलेंगे|बाय/i;
export const bothSaidBye = (heard, herWords) => saidBye(heard) && HER_BYE.test(herWords) && !/\?\s*$/.test(herWords);
