export function makeEar({ send, duck, learning = false }){
    const quiet = new Int16Array(800), sure = learning ? 0.01 : 0.02, fade = learning ? 0.4 : 1;      // the page's own cancelling leaves less behind
    let leak = 0.06, learned = 0, noise = 0.001, run = 0, clear = 0, seen = 0, good = 0, openUntil = 0, before = [], low = false, loud = 0, after = [];
    const setLow = (on) => { if (low !== on){ low = on; after = []; duck(on); } };
    const ear = {
      open: false, since: 0, note: '',
      rest(){ run = 0; clear = 0; before = []; setLow(false); },
      // level: how loud the microphone is. mine: how loud Ava has been in the last half second, 0 if silent.
      // raw: the same moment before the page cancelled her voice, on phones where it does that.
      hear(pcm, level, mine, talking, now, raw = 0){
        if (!talking){
          noise = Math.min(0.006, Math.max(0.0003, noise * (level > noise ? 1.02 : 0.9)));
          ear.open = false; openUntil = 0; ear.rest(); send(pcm); return;
        }
        if (learning && mine > 0.02){
          // The canceller needs a few seconds of her voice to know the room. Until it is clearly
          // working, what's left of her could pass for a guest, so nothing gets through.
          seen++;
          good = level < raw * 0.15 || raw < 0.01 ? good + 1 : Math.max(0, good - 4);
          if (good >= 25 || seen >= 140) learning = false;
        }
        const bar = learning ? 1 : Math.min(0.08, Math.max(0.006, noise * 3, mine * leak * 2)), voice = level > bar;
        // Faint sound is passed on for the service to judge. Only a clear voice lowers hers.
        clear = level > Math.max(sure, bar * 1.5) ? Math.min(6, clear + 1) : Math.max(0, clear - fade);
        if (mine > 0.02 && !low && now > openUntil && !learning){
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
          if (after.length === 6 && (after[2] + after[3] + after[4] + after[5]) / 4 < loud * 0.4){ leak = Math.min(0.2, leak * 1.4); run = 0; clear = 0; setLow(false); }
          else if (now > openUntil) setLow(false);
        } else if (clear >= (fade < 1 ? 3 : 4)){ loud = level; setLow(true); }
        ear.open = now < openUntil;
        if (ear.open) send(pcm);
        else { before.push(pcm); if (before.length > 3) before.shift(); send(quiet); }
      }
    };
    return ear;
  }
