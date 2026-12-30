// Nothing Sini says about money, dates, times, phone numbers or what the hotel has goes out unchecked.
// The language model writes a sentence; this compares it with the hotel's own facts and with what the
// guest really said. What can be put right is put right here (a weekday, a mistyped phone digit). The
// rest is sent back to be written again, and the guest never hears it.

import { RATES } from './_receptionist.mjs';
import { FOUR, notesFour, checkFour } from './_fourleaf.mjs';
import { words, nth } from './_words.js';

// ---- Numbers, in figures and in words

const ENGLISH = {}; for (let i = 0; i < 100; i++) ENGLISH[words(i)] = ENGLISH[words(i).replace('-', ' ')] = i;
const HINDI = 'शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस चौवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे अट्ठानवे निन्यानवे'.split(' ');
// Hindi spelling varies from writer to writer, and speech recognition has its own.
const bare = (w) => w.normalize('NFD').replace(/[\u093C\u0901\u0902]/g, '').normalize('NFC').replace(/ये/g, 'ए');
const HINDI_N = Object.fromEntries(HINDI.map((w, i) => [bare(w), i]));
Object.assign(HINDI_N, { 'छे': 6, 'छः': 6, 'पच': 5, 'गयारह': 11, 'पदरह': 15, 'पनदरह': 15, 'पन्द्रह': 15, 'अठाइस': 28, 'अठठाईस': 28, 'अठाईस': 28, 'इकतिस': 31, 'इकत्तीस': 31, 'एकतीस': 31, 'इकीस': 21, 'एक्कीस': 21, 'उन्तीस': 29, 'उनत्तीस': 29, 'सताईस': 27, 'सताइस': 27, 'बाइस': 22, 'तेइस': 23 });
const hindiN = (w) => HINDI_N[bare(w)];
export function hindiWords(n){
  if (n < 100) return HINDI[n];
  if (n < 1000) return HINDI[Math.floor(n / 100)] + ' सौ' + (n % 100 ? ' ' + HINDI[n % 100] : '');
  if (n < 100000) return HINDI[Math.floor(n / 1000)] + ' हज़ार' + (n % 1000 ? ' ' + hindiWords(n % 1000) : '');
  return HINDI[Math.floor(n / 100000)] + ' लाख' + (n % 100000 ? ' ' + hindiWords(n % 100000) : '');
}

// "four thousand five hundred", "साढ़े चार हज़ार" -> 4,500, so only one form has to be checked.
const EN_ONE = Object.keys(ENGLISH).sort((a, b) => b.length - a.length).join('|');
const EN_AMOUNT = new RegExp(`\\b(?:(?:${EN_ONE}|hundred|thousand|lakh)[\\s-]+)*(?:hundred|thousand|lakh)(?:[\\s-]+(?:and[\\s-]+(?!(?:${EN_ONE})[\\s-]+(?:hundred|thousand|lakh)))?(?:${EN_ONE}|hundred|thousand))*\\b`, 'gi');
const HI_AMOUNT = /(?:[\u0900-\u0963\u0970-\u097F]+\s+){0,2}(?:हज़ार|हज़ार|हजार|सौ|लाख)(?:\s+[\u0900-\u0963\u0970-\u097F]+)*/g;
const comma = (n) => n.toLocaleString('en-IN');
function add(tokens, value){
  let total = 0, now = 0, seen = false;
  for (const t of tokens){
    if (/^(hundred|सौ)$/.test(t)){ now = (now || 1) * 100; seen = true; }
    else if (/^(thousand|हज़ार|हज़ार|हजार)$/.test(t)){ total += (now || 1) * 1000; now = 0; seen = true; }
    else if (/^(lakh|लाख)$/.test(t)){ total += (now || 1) * 100000; now = 0; seen = true; }
    else { const v = value(t); if (v === undefined) return null; now += v; }
  }
  return seen ? Math.round(total + now) : null;
}
export function figures(text){
  text = text.replace(EN_AMOUNT, (m) => {
    const t = m.toLowerCase().replace(/-/g, ' ').split(/\s+/).filter(w => w !== 'and'), v = add(t, w => ENGLISH[w]);
    return v === null ? m : comma(v);
  });
  return text.replace(HI_AMOUNT, (m) => {
    // The match can begin or end with ordinary words: try it without them.
    const t = m.split(/\s+/);
    for (let i = 0; i < t.length; i++) for (let j = t.length; j > i; j--){
      const part = t.slice(i, j); let half = 0, body = part;
      if (/^(साढ़े|साढ़े|साढे)$/.test(part[0])){ half = 0.5; body = part.slice(1); }
      else if (part[0] === 'डेढ़' || part[0] === 'डेढ़'){ half = 0.5; body = ['एक', ...part.slice(1)]; }
      else if (part[0] === 'ढाई'){ half = 0.5; body = ['दो', ...part.slice(1)]; }
      if (!body.length || hindiN(body[0]) === undefined) continue;
      const v = add(body, w => { const x = hindiN(w); if (x === undefined) return undefined; const y = x + half; half = 0; return y; });
      if (v !== null) return [...t.slice(0, i), comma(v), ...t.slice(j)].join(' ');
    }
    return m;
  });
}

// ---- Dates. Said in English with the weekday, always: on a phone, "iktees" (31) and "ikkees" (21) sound alike.

const MONTHS = 'January February March April May June July August September October November December'.split(' ');
const HI_MONTHS = ['जनवरी', 'फ़?रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर|सितम्बर', 'अक्टूबर|अक्तूबर', 'नवंबर|नवम्बर', 'दिसंबर|दिसम्बर'];
const MONTH = `${MONTHS.map(m => m + '|' + m.slice(0, 3)).join('|')}|Sept|${HI_MONTHS.join('|')}`;
const WEEKDAY = '(?:(?:on )?(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day|सोमवार|मंगलवार|बुधवार|गुरुवार|गुरूवार|शुक्रवार|शनिवार|रविवार|इतवार)';
const ORDINALS = Object.fromEntries(Array.from({ length: 31 }, (_, i) => [nth(i + 1).replace('-', '[\\s-]'), i + 1]));
const monthOf = (m) => { const i = MONTHS.findIndex(x => x.slice(0, 3).toLowerCase() === m.slice(0, 3).toLowerCase()); return i >= 0 ? i : HI_MONTHS.findIndex(x => new RegExp('^(?:' + x + ')$').test(m)); };
const today = () => { const [y, m, d] = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
export const dayOn = (k) => new Date(today().getTime() + k * 864e5);
// The next time that day comes round. 31 June is not a day.
function upcoming(day, month){
  const now = today();
  for (let k = 0; k < 24; k++){
    const m = month === undefined ? now.getUTCMonth() + k : month, y = month === undefined ? now.getUTCFullYear() : now.getUTCFullYear() + k, d = new Date(Date.UTC(y, m, day));
    if (d.getUTCDate() === day && d >= now) return d;
  }
  return null;
}
const weekday = (d) => d.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
const written = (d) => `${weekday(d)}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;

const WORD_DAY = new RegExp(`\\b(?:the )?(${Object.keys(ORDINALS).reverse().join('|')})(?: of)? (${MONTH})\\b`, 'gi');
const DAY_MONTH = new RegExp(`(?:${WEEKDAY},? (?:the )?)?(?<![\\d,:])(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTH})(?![a-z\\u0900-\\u0963\\u0970-\\u097F])(?:,? 20\\d\\d)?(?:,? \\(?${WEEKDAY}\\)?)?`, 'gi');
const MONTH_DAY = new RegExp(`(?:${WEEKDAY},? )?\\b(${MONTH}) (\\d{1,2})(?:st|nd|rd|th)?(?![\\d,:])`, 'gi');
const TAREEKH = /(?<![\d,:])(\d{1,2}) तारीख/g;
// Every date in one form, with the weekday it really falls on.
export function dates(text, found = []){
  const put = (m, d, month) => { const on = upcoming(+d, month); if (!on){ found.push(null); return m; } found.push(on); return written(on); };
  text = text.replace(WORD_DAY, (m, d, month) => ORDINALS[Object.keys(ORDINALS).find(k => new RegExp('^' + k + '$', 'i').test(d))] + ' ' + month);
  text = text.replace(MONTH_DAY, (m, month, d) => `${d} ${month}`);
  text = text.replace(DAY_MONTH, (m, d, month) => put(m, d, monthOf(month)));
  return text.replace(TAREEKH, (m, d) => put(m, d));
}

// ---- Phone numbers

const DIGIT = { zero: 0, oh: 0, o: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, 'जीरो': 0, 'वन': 1, 'टू': 2, 'थ्री': 3, 'फोर': 4, 'फाइव': 5, 'फाईव': 5, 'सिक्स': 6, 'सेवन': 7, 'एट': 8, 'ऐट': 8, 'नाइन': 9, 'नाईन': 9 };
const LIKE = { for: 4, 'फॉर': 4, to: 2, too: 2, 'टु': 2 };
const digitOf = (w) => { const b = bare(w), d = DIGIT[w] ?? DIGIT[b], h = hindiN(w); return d ?? (h < 10 ? h : undefined); };
// The runs of digits in what someone said: "nine eight double four" is one run, "9844".
export function runs(text){
  const out = [], all = text.toLowerCase().replace(/(\d)[\s,-]+(?=\d)/g, '$1').replace(/[^\p{L}\p{M}\p{N} ]+/gu, ' ').trim().split(/\s+/), of = (w) => /^\d+$/.test(w) ? w : digitOf(w); let run = '', times = 1;
  for (const [i, w] of all.entries()){
    if (/^(double|डबल)$/.test(w)){ times = 2; continue; }
    if (/^(triple|ट्रिपल)$/.test(w)){ times = 3; continue; }
    // "Four" and "two" are often written down as "for" and "to". In the middle of a number they are digits.
    const next = all[i + 1], d = of(w) ?? (run.length > 1 && LIKE[bare(w)] && !/^\d\d/.test(all[i - 1]) && !/^\d\d/.test(next || '') && (next === undefined ? run.length > 5 : of(next) !== undefined || LIKE[bare(next)]) ? LIKE[bare(w)] : undefined);
    if (d === undefined){ if (run) out.push(run); run = ''; } else run += String(d).repeat(times);
    times = 1;
  }
  if (run) out.push(run);
  return out;
}
const PHONE = /(?<!\d)(?:\+?91[\s-]?)?((?:\d[\s-]?){9}\d)(?!\d)/g;
const theirsIn = (text) => /\d{5} \d{5}/.test(text);
export function phoneOf(guest){ const all = guest.flatMap(t => runs(t)).filter(r => r.length >= 3).join(''); return all.length >= 10 ? all.slice(-10) : ''; }

// ---- What the hotel has and charges

const NIGHTS = 30, gst = (rate) => rate > 7500 ? 18 : 5, taxed = (n, rate) => Math.round(n * (100 + gst(rate)) / 100);
const ROOM = { hotel: [/deluxe|डीलक्स|डिलक्स/i, /premi(?:er|um)|प्रीमिय/i, /executive|एग्ज/i], resort: [/garden|cottage|गार्डन|कॉटेज/i, /villa|विला/i, /lake|लेक/i] };
const about = (type, i, nights) => { const rate = RATES[type][i][1], ns = nights ? [1, nights] : Array.from({ length: NIGHTS }, (_, k) => k + 1); return ns.flatMap(k => [rate * k, taxed(rate * k, rate)]); };
const together = (type, nights) => RATES[type].flatMap(([, x], i) => RATES[type].slice(i).flatMap(([, y]) => (nights ? [1, nights] : Array.from({ length: 10 }, (_, k) => k + 1)).flatMap(k => [(x + y) * k, taxed(x * k, x) + taxed(y * k, y)])));

const SURE = /\b(not|no|never|check(?![- ]?(?:in|out))|ask|sure|confirm|find out|unfortunately|only|wish|sorry)\b|n't\b|नहीं|नही|पता|पूछ|चेक कर|check कर|confirm कर|सिर्फ|माफ|sorry/i;
// Only this excuses a time: "I'll check".
const LATER = /\b(not sure|check(?![- ]?(?:in|out))|ask|confirm|find out|depends|if available|available)\b|पता नहीं|पूछ|चेक कर|check कर|confirm कर/i;
// Things guests ask for that this hotel's facts don't mention.
const ABSENT = [
  ['a jacuzzi or hot tub', /jacuz+i|hot tub|जकूज़?ी|जकूजी|जैकूज़?ी/i], ['a sauna or steam room', /\bsauna|steam (?:room|bath)|सौना|स्टीम/i], ['a theatre or cinema', /theat(?:re|er)|cinema|थिएटर|थियेटर|सिनेमा/i],
  ['a casino', /casino|कैसीनो|कसीनो/i], ['a sports court', /tennis|badminton|squash|basketball|cricket|टेनिस|बैडमिंटन|क्रिकेट/i], ['golf', /\bgolf|गोल्फ/i], ['a rooftop or terrace', /roof ?top|terrace|रूफ ?टॉप|टेरेस|छत/i],
  ['a disco or nightclub', /night ?club|\bdisco\b|\bdj\b|डिस्को|नाइट ?क्लब/i], ['a salon', /\bsalon|parlou?r|सैलून|पार्लर/i], ['a shop', /\bshops?\b|\bstore\b|\bmall\b|शॉप|दुकान/i], ['an ATM', /\batm\b|एटीएम/i], ['a pharmacy', /pharmacy|medical store|फार्मेसी/i],
  ['a kitchen', /\bkitchen(?:ette)?\b|किचन|रसोई/i], ['a bathtub', /bath ?tub|बाथ ?टब/i], ['a minibar', /mini ?bar|मिनी ?बार/i], ['a microwave', /microwave|माइक्रोवेव/i], ['a library', /library|लाइब्रेरी/i], ['a temple', /temple|मंदिर/i],
  ['a sea view or beach', /sea ?(?:view|facing|side)|\bocean|सी ?व्यू|समुद्र/i], ['a helipad', /helipad|हेलीपैड/i], ['live music', /live (?:music|band)|लाइव म्यूज़?िक/i], ['bicycles', /bicycles?|\bcycles?\b|साइकिल/i], ['yoga', /\byoga|योगा/i]
];
const HERE = { hotel: [/beach|बीच(?= पर)|bonfire|water sports|by the lake/i, 'a beach, lake, bonfires or water sports'], resort: [/meeting rooms?|मीटिंग रूम/i, 'meeting rooms'] };
// Ordinary words that can follow "we have" without being a claim about the building.
const KNOWN = new Set(('a an the some any all both one two three four five few lots of plenty and or with for in on at to from till until by per it that this them these those you your yours our ours us we me my so too also as well here there right now today tomorrow tonight day days night nights week year hour hours morning afternoon evening time late early free available open closed ready '
  + 'room rooms swimming dining twenty-four suite suites cottage villa deluxe premier executive garden pool lake view city balcony living area sit out sitout water plunge private separate breakfast wifi internet parking car ev charging charger station gym spa bar restaurant food veg non vegetarian jain meals meal menu service laundry ironing lift lifts elevator accessible wheelchair doctor call wake up calls power backup generator kids children play taxi taxis cab cabs sightseeing banquet hall events event team pets pet small fee charge extra bed cot space smoking area outside bags luggage storage pickup airport upi cards card cash gst invoice id check in out visitors lobby meeting business centre center sports most bonfire bonfires beach '
  + 'three-star choices choice options option types kinds kind different nice good lovely great big spacious comfortable quiet manager duty front desk staff people guests couples adults adult person family group booking bookings reservation record details number name rate rates price prices tax total been got just already only still everything anything something that\'s it\'s yes no okay oh hmm well').split(' '));

const FACILITY = [
  ['check-in', /check(?:ing)?[- ]?in\b|चेक[- ]?इन/i, ['12:00']], ['check-out', /check(?:ing)?[- ]?out|चेक[- ]?आउट/i, ['11:00']], ['breakfast', /breakfast|नाश्त|ब्रेकफास्ट/i, ['7:00', '10:30']],
  ['pool', /\bpool\b(?! villa)|पूल/i, ['7:00', '9:00']], ['spa', /\bspa\b|स्पा/i, ['9:00', '8:00']], ['bar', /\bbar\b|(?<![\u0900-\u0963\u0970-\u097F])बार(?![\u0900-\u0963\u0970-\u097F])/i, ['11:00']], ['gym', /\bgym|जिम/i, ['24:00', '12:00']], ['room service', /room service|रूम सर्विस/i, ['24:00', '12:00']]
];
const TIME = /(?<![\d,])(\d{1,2})(?::(\d\d))?\s*(?:a\.?m\b|p\.?m\b|noon|o'?clock|बजे|in the (?:morning|evening|afternoon)|at night)|(?<![\d,])(\d{1,2})(?::(\d\d))? ?(?:to|से|-|–) ?(?:रात |शाम |सुबह |साढ़े )?(\d{1,2})(?::(\d\d))?(?= ?(?:a\.?m|p\.?m|बजे|in the|at night|तक|[.,!?।]|$))/gi;
const BOOKED = /\b(?:is|it's|it’s|you're|all|room's|are|now) (?:all )?(?:booked|confirmed|reserved)\b|\bi(?:'ve| have) booked\b|(?:book|booking|बुक|confirm|बुकिंग)(?:ed)? (?:हो ग|कर दि|कर दी|है|confirm है|पक्क)|हो गया.*(?:book|बुक)/i;
const RELATIVE = /\b(today|tonight|tomorrow|day after|weekend|next|this|mon|tues|wednes|thurs|fri|satur|sun)|aaj|kal\b|parso|आज|कल|परसों|परसो|अगले|इस|टुमॉरो|टुडे|सोम|मंगल|बुध|गुरु|शुक्र|शनि|रवि|संडे|मंडे|date|day|तारीख|दिन/i;

// The small numbers a guest has said, which a date may use.
function daysSaid(text){
  const out = new Set(), t = ' ' + figures(text).toLowerCase().replace(/[^\p{L}\p{M}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ') + ' ';
  for (const m of t.matchAll(/(?<= )(\d{1,2})(?:st|nd|rd|th)?(?= )/g)) out.add(+m[1]);
  for (const [k, v] of Object.entries(ORDINALS)) if (new RegExp(' ' + k + ' ').test(t)) out.add(v);
  for (let i = 1; i <= 31; i++) if (t.includes(' ' + words(i).replace('-', ' ') + ' ')) out.add(i);
  const w = t.trim().split(' ').map(bare), TEN = { 'थरटी': 30, 'थर्टी': 30, 'टवेटी': 20, 'ट्वेटी': 20, 'ट्वेनटी': 20, 'ट्वेन्टी': 20 }, ONE = { 'फरसट': 1, 'फर्सट': 1, 'फर्स्ट': 1, 'सेकड': 2, 'थरड': 3, 'थर्ड': 3, 'फोरथ': 4, 'फोर्थ': 4, 'फिफथ': 5, 'फिफ्थ': 5, 'सिक्स्थ': 6, 'सेवंथ': 7, 'एथ': 8, 'एट्थ': 8, 'नाइंथ': 9, 'नाइन्थ': 9 };
  w.forEach((x, i) => { const h = HINDI_N[x]; if (h && h <= 31) out.add(h); if (TEN[x]){ const o = ONE[w[i + 1]] ?? DIGIT[w[i + 1]]; out.add(TEN[x] + (o || 0)); } });
  return out;
}

// ---- The check

// Puts a sentence into its one checked form. "wrong" says what has to be written again, if anything.
export function check(text, { type = 'hotel', guest = [], her = [] } = {}){
  const wrong = [], last = guest[guest.length - 1] || '', on = [];
  text = dates(figures(text.replace(/[‘’]/g, "'").replace(/[\u202f\u00a0]/g, ' ').replace(/[‑–—]/g, '-')), on);

  // The phone number is the guest's own, digit for digit.
  const theirs = phoneOf(guest), fixing = runs(last).some(r => r.length < 4);
  text = text.replace(PHONE, (m, d) => {
    const said = d.replace(/\D/g, '');
    if (!theirs){ wrong.push('The guest has not given a full ten-digit phone number yet. Do not say one; ask for it.'); return m; }
    const off = [...said].filter((c, i) => c !== theirs[i]).length, right = off && !(fixing && off < 3) ? theirs : said;
    return right.slice(0, 5) + ' ' + right.slice(5);
  });

  // Dates: only one the guest named, or one counted from today.
  const numbers = new Set(guest.flatMap(t => [...daysSaid(t)])), relative = guest.some(t => RELATIVE.test(t)), leaving = /check[- ]?out|leav|till|until|तक|चेक[- ]?आउट|निकल/i.test(text);
  for (const d of on){
    if (!d) wrong.push('That date does not exist. Ask the guest for the date again.');
    else if (!numbers.has(d.getUTCDate()) && !(relative && d - today() <= 8 * 864e5) && !leaving) wrong.push(`The guest never said ${written(d)}. Use only the date they gave${numbers.size ? '' : ', or ask for it'}.`);
  }

  const bareText = text.replace(PHONE, ' ').replace(DAY_MONTH, ' '), R = RATES[type], clear = SURE.test(text);
  if (FOUR) wrong.push(...checkFour(text, bareText, guest, her));
  else {
  // Prices.
  const nights = (bareText.match(/(\d{1,2}|one|two|three|four|five|six|seven) (?:nights?|रात)/i) || [])[1], n = nights ? +nights || ENGLISH[nights.toLowerCase()] : 0;
  const theirAmounts = new Set(guest.flatMap(t => (figures(t).match(/\d[\d,]*/g) || []).map(x => +x.replace(/,/g, ''))));
  let from = 0, rooms = [];
  for (const m of bareText.matchAll(/(₹\s?)?(?<![\d:])(\d[\d,]*\d|\d)(?![\d:])(\s?(?:rupees|rs\b|रुपये|रुपए))?/gi)){
    const v = +m[2].replace(/,/g, ''), money = m[1] || m[3];
    if (v < 1000 && !money || v >= 2020 && v <= 2030 && !m[2].includes(',') && !money) continue;
    const before = bareText.slice(from, m.index), now = ROOM[type].map((r, i) => r.test(before) ? i : -1).filter(i => i >= 0);
    if (now.length) rooms = now;
    from = m.index + m[0].length;
    const fits = rooms.length ? [...rooms.flatMap(i => about(type, i, n)), ...(rooms.length > 1 || /\btwo\b|\b2 (?!night|रात)|दो (?!रात)|both|दोनों/i.test(bareText) ? together(type, n) : [])] : [...R.flatMap((r, i) => about(type, i, n)), ...together(type, n)];
    if (fits.includes(v)) continue;
    if (theirAmounts.has(v) && SURE.test(text)) continue;
    wrong.push(`${m[2]} is not the right price${rooms.length ? ' for ' + rooms.map(i => R[i][0]).join(' and ') : ''}. Copy the exact price from PRICES.`);
  }
  for (const m of bareText.matchAll(/(\d+(?:\.\d+)?) ?(?:%|percent|प्रतिशत|परसेंट)/gi)) if (![5, 18].includes(+m[1])) wrong.push(`There is no ${m[1]}% anything. The only percentages are GST, 5% or 18%, and there are no discounts.`);

  // Times.
  const named = FACILITY.filter(f => f[1].test(text));
  if (named.length){
    const allowed = new Set(named.flatMap(f => f[2]));
    for (const m of text.replace(PHONE, ' ').matchAll(TIME)) for (const [h, min] of [[m[1], m[2]], [m[3], m[4]], [m[5], m[6]]]){
      if (!h) continue;
      const t = `${+h}:${min || (/साढ़े\s*$/.test(text.slice(0, text.indexOf(h, m.index))) ? '30' : '00')}`;
      if (!allowed.has(t) && !LATER.test(text)) wrong.push(`Wrong time for the ${named.map(f => f[0]).join(' or ')}. Use the times in FACTS.`);
    }
  }
  if (/\b\d+(?:\.\d+)? ?(?:km|kms|kilomet\w+|minutes?(?:'s?)? (?:drive|walk|away|from|by))|किलोमीटर|\d+ मिनट (?:दूर|की दूरी)/i.test(text)) wrong.push('You do not know any distance or travel time. Say you will check.');

  // What the hotel has.
  const claims = text.split(/(?<=[.!?।])\s+/).filter(s => !SURE.test(s) && !/\?\s*$/.test(s));
  for (const s of claims){
    const no = ABSENT.find(a => a[1].test(s)) || (HERE[type][0].test(s) ? [HERE[type][1]] : null);
    if (no){ wrong.push(`Nothing says the hotel has ${no[0]}. Say you are not sure and will check with the team.`); continue; }
    const has = s.match(/\b(?:we(?: do)?(?: also)? have|we've(?: also)? got|there's(?: also)?|there is(?: also)?|there are(?: also)?|it has|comes with|we(?: also)? offer)\s+([^,.!?;]{2,60}?)(?=[,.!?;]|$| (?:and|but|so|which|that|if|because|it's|open|available|for|with|on|in|at|from|till|until)\b)/i);
    const odd = has && has[1].toLowerCase().split(/[^\p{L}'-]+/u).slice(0, 6).filter(w => w && !KNOWN.has(w) && !KNOWN.has(w.replace(/s$/, '')) && !/ing$/.test(w));
    if (odd && odd.length && !her.some(h => h.toLowerCase().includes(odd[0]))) wrong.push(`Nothing says the hotel has "${has[1].trim()}". Say you are not sure and will check with the team.`);
  }
  if (!clear && /whats ?app|\bsms\b|\be-?mail|व्हाट्स ?ऐ?प|वॉट्स ?ऐ?प|ईमेल|एसएमएस/i.test(text)) wrong.push('You cannot send WhatsApp, SMS or email from this call. Say so.');
  if (/address|पता(?= (?:लिख|बता|दे|नोट|भेज))|एड्रेस|ऐड्रेस/i.test(text) && /लिखव|लिखा दे|बता दे|बता सक|भेज|दे देती|नोट कर|\b(?:i'll|i will|i can|let me) (?:give|tell|send|share|read)|(?:the|our) address is/i.test(text) && !/front desk|फ्रंट|reception/i.test(text)) wrong.push('You do not have the street address. Say only where the hotel is, and that the front desk will give the full address.');
  if (/\b(?:i can|i'll|let me|we can) (?:give|offer|do|get) you (?:a |some )?(?:small |special )?(?:discount|better (?:rate|price))|discount (?:दे दूँ|कर देती|मिल जाएगा)/i.test(text)) wrong.push('Never promise a discount. The rates are fixed.');

  }

  // Said in one breath, except the three rates and reading a booking back.
  if (text.split(/\s+/).length > (FOUR ? 55 : 24) && !theirsIn(text) && (text.match(/\d,\d{3}/g) || []).length < 2) wrong.push('Too long. Say only the answer, in under twelve words.');

  // "It's booked" only after she has read it back and the guest has said yes.
  if (BOOKED.test(text) && !/\?\s*$/.test(text) && !clear && !her.some(h => BOOKED.test(h) && !/\?/.test(h))){
    if (!theirs) wrong.push('It is not booked yet: you still need the ten-digit phone number. Ask for it.');
    else if (!her.some(h => /(?:book|बुक)[^.!।]*\?/i.test(h))) wrong.push('It is not booked yet. Read the whole booking back and ask if you should book it.');
  }
  // Saying the same thing over and over is the quickest way to sound like a machine. Worth one more try.
  const again = [], same = (s) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim(), before = her.flatMap(h => h.split(/(?<=[.!?।])\s+/)).map(same);
  if (/manager|मैनेजर/i.test(text) && her.some(h => /manager|मैनेजर/i.test(h)) && !/manager|मैनेजर|person|human|senior|बात करा/i.test(last)) again.push('You have already mentioned the manager. Do not mention the manager again; answer what the guest just said.');
  else if (same(text).split(' ').length > 2 && before.includes(same(text))) again.push('You already said exactly that. Look at what the guest said now and answer that, in different words.');
  return { text, wrong, again };
}

// What the code already knows and she would otherwise have to work out: totals for the rooms and nights
// being talked about, and anything the guest asks for that the facts don't mention.
const ASKING = /\?|\b(?:what|how|when|where|which|why|who|is there|are there|do you|can|could|will|would|rate|price|tell me|want to know|kya|kitn|kab|kahan|kaise)\b|क्या|कित|कब|कहाँ|कहां|कैसे|कौन|क्यों|बताइ|बताओ|चाहिए|दीजिए|कर दो/i;
const NIGHT = { ek: 1, 'एक': 1, 'वन': 1, do: 2, 'दो': 2, 'टू': 2, teen: 3, 'तीन': 3, 'थ्री': 3, chaar: 4, 'चार': 4, 'फोर': 4, paanch: 5, 'पांच': 5, 'पाँच': 5, 'फाइव': 5, 'छह': 6, 'सात': 7 };
export function notes(guest, her, type){
  if (FOUR) return notesFour(guest, her, { day: guest.some(t => daysSaid(t).size || RELATIVE.test(t)), nights: nightsSaid(guest), phone: phoneOf(guest) });
  const last = guest[guest.length - 1] || '', all = guest.join(' . '), out = [];
  const nights = nightsSaid([...guest, ...her.slice(-1)]);
  const asked = ROOM[type].map((r, i) => r.test(last) ? i : -1).filter(i => i >= 0), before = ROOM[type].map((r, i) => r.test(all) || her.slice(-1).some(h => r.test(h)) ? i : -1).filter(i => i >= 0);
  const price = /tax|gst|total|how much|cost|price|rate|amount|टैक्स|जीएसटी|टोटल|कितन|रेट|प्राइस|पैसे|बिल|bill/i.test(last), rooms = asked.length ? asked : before.length < 3 ? before : [];
  if (price && nights > 1 && nights <= NIGHTS) for (const i of rooms.length ? rooms : [0, 1, 2]){ const [room, rate] = RATES[type][i]; out.push(`${room}, ${nights} nights: ${comma(rate * nights)}, with GST ${comma(taxed(rate * nights, rate))}`); }
  if (price && /\b(two|2) rooms|both|दो (?:रूम|कमरे|room)|दोनों/i.test(all)) RATES[type].forEach(([p, x], i) => RATES[type].slice(i).forEach(([q, y]) => { const k = nights || 1; out.push(`${p === q ? 'two ' + p + 's' : p + ' and ' + q}, ${k} night${k > 1 ? 's' : ''}: ${comma((x + y) * k)}, with GST ${comma(taxed(x * k, x) + taxed(y * k, y))}`); }));
  // What the guest has already told her, so she never asks twice.
  const b = booking(guest, her, type), has = [b.date && 'from ' + b.date, b.nights && b.nights + (b.nights > 1 ? ' nights' : ' night'), b.guests && b.guests + ' guests', b.rooms > 1 && b.rooms + ' rooms in all', b.room].filter(Boolean);
  if (has.length > 1 || has.length && her.length > 1) out.push('they have already told you: ' + has.join(', '));
  // The guest has just answered her question, and asked nothing: what the booking still needs. What she
  // hasn't asked for yet comes first, so she never gets stuck on one question.
  const answered = /\?\s*$|बताइए|बताइये|बता दीजिए/.test(her[her.length - 1] || '') && !ASKING.test(last), sheAsked = (r) => her.some(h => r.test(h));
  if (answered && has.length && !her.some(h => BOOKED.test(h) && !/\?/.test(h))){
    const missing = [!b.date && ['which date', /date|कब/i], !b.room && ['which room', /which (?:room|one)|कौन ?सा/i], !b.nights && ['how many nights', /how many nights|कितनी रात/i], !b.guests && ['how many people', /how many (?:of you|people|guests)|कितने लोग/i], !b.name && ['their name', /\bname\b|नाम/i], !b.phone && ['their ten-digit phone number', /^$/]].filter(Boolean), first = missing.filter(([, r]) => !sheAsked(r)), need = (first.length ? first : missing.filter(x => x[0] !== 'their name')).map(x => x[0]);
    if (need.length) out.push(`the booking still needs ${need.join(', ')}. In one short sentence ask for ${need.slice(0, 2).join(' and ')}. No prices, no summary, and don't offer to book yet`);
    else if (b.phone && !her.some(h => /(?:book|बुक)[^.!।]*\?/i.test(h))) out.push('you have everything: read it all back once, and ask if you should book it');
  }
  if (/discount|reduce|cheaper|less(?:er)? price|best price|last price|थोड़ा कम|कम कर|कम हो|सस्ता|डिस्काउंट/i.test(last) && !/manager|मैनेजर/i.test(last)) out.push('they are bargaining: say warmly that the rate is fixed, and mention that breakfast and wifi are free, or a cheaper room. Do not bring up the manager');
  const no = unknown(last, type); if (no.length) out.push(`the facts don't mention ${no.join(' or ')}, so you're not sure and will check with the team`);
  const theirs = phoneOf(guest); if (theirs) out.push(`the guest's phone number is ${theirs.slice(0, 5)} ${theirs.slice(5)}`);
  else { const some = guest.slice(-2).flatMap(runs).filter(r => r.length >= 4).join(''); if (some) out.push(`the guest has given only ${some.length} digits of the phone number so far; ask for the full number again`); }
  return out;
}

const count = (w) => +w || ENGLISH[w] || NIGHT[w] || (hindiN(w) < 60 ? hindiN(w) : 0) || 0;
function nightsSaid(texts){ let n = 0; for (const t of texts) for (const m of t.toLowerCase().matchAll(/([\p{L}\p{M}]+|\d{1,2}) (?:nights?|raat|रातें|रातों|रात|नाइट्स?|नाईट)/gu)) n = count(m[1]) || n; return n; }
// How far the booking has got.
export function booking(guest, her, type = 'hotel'){
  const all = guest.join(' . '), low = all.toLowerCase(), on = [], said = guest.map(t => dates(figures(t), on)).join(' . '), date = on.filter(Boolean).pop();
  const word = [[2, /day after tomorrow|parso|परसों|परसो/i], [1, /tomorrow|\bkal\b|कल|टुमॉरो/i], [0, /\btoday|tonight|\baaj\b|आज/i]].find(x => x[1].test(said));
  // A bare answer ("two", "दो लोग") belongs to the question she had just asked.
  const answer = (q) => { for (let i = 0; i < her.length; i++) if (q.test(her[i]) && guest[i + (guest.length > her.length ? guest.length - her.length : 0)]){ const g = guest[i + (guest.length > her.length ? guest.length - her.length : 0)].toLowerCase().replace(/[^\p{L}\p{M}\p{N} ]+/gu, ' ').trim().split(/\s+/); const v = g.length < 5 && g.map(count).find(Boolean); if (v) return v; } return 0; };
  const people = [...low.matchAll(/([\p{L}\p{M}]+|\d{1,2}) (?:people|persons?|guests?|adults?|of us|log\b|लोग|लोगों|जने|गेस्ट|एडल्ट)/gu)].map(m => count(m[1])).filter(Boolean).pop();
  const last = guest.map(t => [...t.toLowerCase().matchAll(/([\p{L}\p{M}]+|\d{1,2}) (?:rooms?|रूम|कमरे|कमरा)(?![\p{L}\p{M}])/gu)].map(m => count(m[1])).reduce((a, b) => a + b, 0)).filter(Boolean).pop() || 0;
  const mine = ROOM[type].map((r, i) => r.test(all) ? i : -1).filter(i => i >= 0);
  const named = /\b(?:my name is|name is|i am|i'm|this is|naam)\b|मेरा नाम|नाम .{2,30} है/i.test(all) || her.some((h, i) => /\bname\b|नाम/i.test(h) && /\?|बताइए|बताइये/.test(h) && i < her.length && guest.length >= her.length && guest[guest.length - her.length + i] && !/\?/.test(guest[guest.length - her.length + i]));
  return { date: date || word ? written(date || dayOn(word[0])).replace(/^\S+ /, '') : '', nights: nightsSaid(guest) || answer(/how many nights|कितनी रात/i), guests: people || answer(/how many (?:of you|people|guests)|कितने लोग/i), rooms: last, room: mine.length ? RATES[type][mine[mine.length - 1]][0] : '', name: named, phone: phoneOf(guest) };
}

// ---- Keeping it short

const PLAIN = [[/(?:^|\s)(?:please|कृपया)(?:\s+(?:बताइए|बताइये|बताएं|बताएँ|बता दीजिए))?(?:\s+कि)?\s*,?(?=\s|$)/gi, ' '], [/धन्यवाद/g, 'शुक्रिया'], [/अलविदा/g, 'नमस्ते'], [/(?:मुझे )?(?:माफ़|माफ|क्षमा) (?:कीजिए|कीजिएगा|करें|करना)/g, 'sorry'], [/प्रति रात/g, 'एक रात का'], [/उपलब्ध (?=हैं|है)/g, ''],
  [/मेहमानों|मेहमान/g, 'लोग'], [/तारीखें|तारीख़ें/g, 'dates'], [/तारीख़?/g, 'date'], [/(^|\s)कुल(?=\s)/g, '$1'], [/(^|\s)व(?=\s)/g, '$1और'], [/सहित/g, 'मिलाकर'], [/क्रमशः/g, ''], [/फ़ोन|फोन/g, 'phone'], [/नंबर|नम्बर/g, 'number'], [/रूम्स|रूम/g, 'room'], [/होटल/g, 'hotel'], [/टीम/g, 'team'], [/बुकिंग/g, 'booking'], [/बुक(?= )/g, 'book'], [/टैक्स/g, 'tax'], [/मुफ़्त|मुफ्त|नि:?शुल्क/g, 'free']];
// Everyday words instead of the ones on a form.
export function brief(sentence){
  if (/[\u0900-\u0963]/.test(sentence)) for (const [a, b] of PLAIN) sentence = sentence.replace(a, b);
  return sentence.replace(/\s+([,.!?।])/g, '$1').replace(/^[\s,]+/, '').replace(/\s+/g, ' ').trim();
}

// Something the guest is asking for that isn't in the facts: she is told before she answers.
export function unknown(said, type){
  const no = ABSENT.filter(a => a[1].test(said)).map(a => a[0]);
  if (HERE[type || 'hotel'][0].test(said)) no.push(HERE[type || 'hotel'][1]);
  return no;
}

// ---- The words to say

const one = (d) => words(+d), slowly = (s) => [...s].map(one).join(' ');
export function spoken(text){
  const hindi = /[\u0900-\u0963]/.test(text), say = (n) => hindi ? hindiWords(n) : words(n);
  return text
    .replace(PHONE, (m, d) => { const s = d.replace(/\D/g, ''); return slowly(s.slice(0, 5)) + ', ' + slowly(s.slice(5)); })
    .replace(DAY_MONTH, (m, d, month) => { const on = upcoming(+d, monthOf(month)); return on ? `${weekday(on)}, ${nth(+d)} ${MONTHS[on.getUTCMonth()]}` : m; })
    .replace(/\b(room(?: number| no\.?)?|कमरा(?: नंबर)?|रूम(?: नंबर)?) (\d{3,4})\b/gi, (m, room, x) => room + ' ' + slowly(x))
    .replace(/\b112\b/g, 'one one two')
    .replace(/\b24 ?(?:x|\/) ?7\b/gi, hindi ? 'चौबीस घंटे' : 'twenty-four seven')
    .replace(/(\d) ?₹/g, hindi ? '$1 रुपये' : '$1 rupees').replace(/₹\s?(\d[\d,]*)/g, hindi ? '$1 रुपये' : '$1 rupees')
    .replace(/(\d)\s?[-–]\s?(?=\d)/g, hindi ? '$1 से ' : '$1 to ')
    .replace(/\b12(?::00)?\s?(?:noon|p\.?m\.?)(?![a-z])/gi, hindi ? 'दोपहर बारह बजे' : 'twelve noon')
    .replace(/\b(\d{1,2}(?::\d\d)?)\s?a\.?m\b\.?(?=\s|[,!?।]|$)/gi, hindi ? 'सुबह $1 बजे' : '$1 in the morning')
    .replace(/\b(\d{1,2})((?::\d\d)?)\s?p\.?m\b\.?(?=\s|[,!?।]|$)/gi, (m, h, min) => hindi ? `${+h < 4 ? 'दोपहर' : +h < 8 ? 'शाम' : 'रात'} ${h}${min} बजे` : h + min + (+h < 5 ? ' in the afternoon' : +h < 9 ? ' in the evening' : ' at night'))
    .replace(/(?:साढ़े )?\b(\d{1,2}):(\d{2})\b/g, (m, h, min) => hindi ? (min === '30' ? 'साढ़े ' + HINDI[+h] : min === '00' ? HINDI[+h] : HINDI[+h] + ' ' + HINDI[+min]) : words(+h) + (min === '00' ? '' : ' ' + words(+min)))
    .replace(/\b(\d{1,2})(?:st|nd|rd|th)\b/gi, (m, d) => nth(+d))
    .replace(/(\d)\s?%/g, '$1 percent')
    .replace(/\d[\d,]*\d|\d/g, (x) => { const v = x.replace(/,/g, ''); return !x.includes(',') && (v.length > 5 || v[0] === '0' && v.length > 1) ? slowly(v) : say(+v); })
    .replace(/[*_#`"“”()[\]]/g, '').replace(/\s+/g, ' ').trim();
}
