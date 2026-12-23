export function makeEar({ send, duck }){
    const quiet = new Int16Array(800);
    let floor = 0.002, run = 0, openUntil = 0, before = [], low = false, loud = 0, after = [];
    const setLow = (on) => { if (low !== on){ low = on; after = []; duck(on); } };
    const ear = {
      open: false, since: 0, note: '',
      rest(){ run = 0; before = []; setLow(false); },
      hear(pcm, level, talking, now){
        if (!talking){ ear.open = false; openUntil = 0; ear.rest(); send(pcm); return; }
        const bar = Math.min(0.012, Math.max(0.004, floor * 2)), voice = level > bar;
        if (!voice) floor = Math.max(0.0005, floor * (level > floor ? 1.06 : 0.99));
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
          if (after.length === 6 && (after[2] + after[3] + after[4] + after[5]) / 4 < loud * 0.4){ floor = Math.max(floor, Math.min(0.006, loud / 2)); run = 0; setLow(false); }
          else if (now > openUntil) setLow(false);
        } else if (run >= 3){ loud = level; setLow(true); }
        ear.open = now < openUntil;
        if (ear.open) send(pcm);
        else { before.push(pcm); if (before.length > 8) before.shift(); send(quiet); }
      }
    };
    return ear;
  }
