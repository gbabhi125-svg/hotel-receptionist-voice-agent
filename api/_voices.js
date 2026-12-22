// Which voice speaks for Ava. Malayalam and Punjabi have none.

export const VOICES = { 'kn-IN': 'flux-manjunath-kn', 'ta-IN': 'flux-kavya-ta', 'te-IN': 'flux-sravani-te', 'mr-IN': 'flux-pooja-mr', 'bn-IN': 'flux-afsana-bn', 'gu-IN': 'flux-bhavna-gu' };
// These speak Hindi, English and a mix of both clearly, so Ava keeps one voice throughout. The
// English-only voices can't read Hindi at all.
export const AVA_VOICES = ['pallavi', 'shreya', 'ritu', 'anjali'];

export function voiceFor(lang, name){
  if (lang === 'en-IN' || lang === 'hi-IN') return `flux-${AVA_VOICES.includes(name) ? name : 'pallavi'}-hi`;
  return VOICES[lang] || null;
}
