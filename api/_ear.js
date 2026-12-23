export function makeEar({ send, duck }){
    const quiet = new Int16Array(800);
    let leak = 0.06, learned = 0, noise = 0.001, run = 0, openUntil = 0, before = [], low = false, loud = 0, after = [];
    const setLow = (on) => { if (low !== on){ low = on; after = []; duck(on); } };
    const ear = {
      open: false, since: 0, note: '',
      rest(){ run = 0; before = []; setLow(false); },
      // level: how loud the microphone is. mine: how loud Ava has been in the last half second, 0 if silent.
      hear(pcm, level, mine, talking, now){
        if (!talking){
          noise = Math.min(0.006, Math.max(0.0003, noise * (level > noise ? 1.02 : 0.9)));
          ear.open = false; openUntil = 0; ear.rest(); send(pcm); return;
        }
        const bar = Math.min(0.08, Math.max(0.003, noise * 2.5, mine * leak * 2)), voice = level > bar;
        if (mine > 0.02 && !low && now > openUntil){
          const seen = level / mine, quick = learned++ < 25;
          leak = Math.min(0.2, Math.max(0.002, leak * (seen > leak ? (quick ? 1.15 : 1.05) : (quick ? 0.93 : 0.99))));
        }
        run = voice ? Math.min(6, run + 1) : Math.max(0, run - 1);
        if (voice && run >= 2){
          if (now > openUntil){
            ear.since = now;
            ear.note = `level ${level.toFixed(3)}, needed ${bar.toFixed(3)}`;
            before.forEach(send);
            before = [];
          }
          openUntil = now + 1500;
        }
        if (low){
          // If the sound faded along with her volume it was her own voice leaking back, not a guest.
          after.push(level);
          if (after.length === 6 && (after[2] + after[3] + after[4] + after[5]) / 4 < loud * 0.4){ leak = Math.min(0.2, leak * 1.4); run = 0; setLow(false); }
          else if (now > openUntil) setLow(false);
        } else if (run >= 3){ loud = level; setLow(true); }
        ear.open = now < openUntil;
        if (ear.open) send(pcm);
        else { before.push(pcm); if (before.length > 3) before.shift(); send(quiet); }
      }
    };
    return ear;
  }
