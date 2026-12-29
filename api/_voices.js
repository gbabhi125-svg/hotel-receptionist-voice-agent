// Which voice speaks for Sini.

// English, Hindi and any mix: Cartesia Sonic, run through Deepgram's Voice Agent, so it needs no
// extra key. These are Indian voices that move between the two languages inside a sentence and
// read Hindi written in English letters.
export const AVA_MODEL = 'sonic-3.6';
export const AVA_VOICES = {
  meera: 'a81fccdc-5595-4dfc-ae76-4de6a515b8a2',
  diya: 'd2d3584d-1b44-428e-aab1-30255d28d978',
  narrator: 'c1abd502-9231-4558-a054-10ac950c356d',
  preeti: '92da9281-7cf3-4c61-be0f-face03a3312f',
  shailika: 'b3610b4c-0fd6-4912-89d1-ace6cb6054dd',
  arushi: '95d51f79-c397-46f9-b49a-23763d3eaa2d',
  siya: '4459a9a5-69d6-4680-b970-e13dc51845b6',
  aadhya: 'f91ab3e6-5071-4e15-b016-cde6f2bcd222',
  esha: '72656902-fb4b-4c31-af52-c3b68e2cae26',
  anita: '209d9a43-03eb-40d8-a7b7-51a6d54c052f',
  kavita: '56e35e2d-6eb6-4226-ab8b-9776515a7094'
};

// Other languages: one Deepgram Flux voice each. Malayalam and Punjabi have none.
export const VOICES = { 'kn-IN': 'flux-manjunath-kn', 'ta-IN': 'flux-kavya-ta', 'te-IN': 'flux-sravani-te', 'mr-IN': 'flux-pooja-mr', 'bn-IN': 'flux-afsana-bn', 'gu-IN': 'flux-bhavna-gu' };

export const isBilingual = (lang) => lang === 'en-IN' || lang === 'hi-IN';

// The "speak" part of a Voice Agent session, or null if the language has no voice. In Hindi mode she
// has a full Indian accent in English too, so that is the normal way. The "light" accent speaks
// English in English mode and only uses Hindi mode for Hindi.
export function speakProvider(lang, name, { accent = 'full', hindi = lang === 'hi-IN' } = {}){
  if (isBilingual(lang)) return { type: 'cartesia', model_id: AVA_MODEL, voice: { mode: 'id', id: AVA_VOICES[name] || AVA_VOICES.meera }, language: accent !== 'light' || hindi ? 'hi' : 'en' };
  return VOICES[lang] ? { type: 'deepgram', version: 'v2', model: VOICES[lang] } : null;
}
