/* Gemini resume helper, with Claude's validation and retention rules. */
(() => {
  'use strict';
  const P = 'dorama-roleplay-v1:', mem = Object.create(null);
  const ttl = 14 * 24 * 60 * 60 * 1000;
  const key = id => P + String(Number(id));
  const valid = (n,max) => Number.isInteger(n) && n >= 2 && n % 2 === 0 && n < max;
  const clear = id => {
    const k=key(id); delete mem[k];
    try { localStorage.removeItem(k); } catch (_) {}
  };
  window.DoramaResume = {
    read(id,max) {
      const k=key(id);
      let raw=mem[k];
      try { raw ||= localStorage.getItem(k); } catch (_) {}
      if (!raw) return 0;
      try {
        const {lesson,idx,total,when}=JSON.parse(raw);
        const age=Date.now()-when;
        if(lesson===Number(id) && total===max && Number.isFinite(when) && age>=0 && age<=ttl && valid(idx,max)) return idx;
      } catch (_) {}
      clear(id);
      return 0;
    },
    write(id,idx,max) {
      if(!valid(idx,max)) return;
      const k=key(id), raw=JSON.stringify({lesson:Number(id),idx,total:max,when:Date.now()});
      mem[k]=raw;
      try { localStorage.setItem(k,raw); } catch (_) {}
    },
    clear
  };
})();
