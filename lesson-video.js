/* Gemini practice controller, integrated and verified against the course. */
(() => {
  'use strict';
  const blank = () => ({slot:null, cfg:null, stopAudio:null, v:null, rng:null, mode:'watch', idx:0, phase:'idle', open:''});
  let S = blank();
  const q = name => S.slot?.querySelector('[data-v=' + name + ']');
  const turns = () => S.cfg?.turns || [];
  const animation = () => turns()[S.idx];
  const response = () => turns()[S.idx+1];
  const lastRound = () => S.idx+2 >= turns().length;
  const animRange = t => t?.lines.length ? {s:t.lines[0].start,e:t.lines.at(-1).stop} : null;
  const stopOther = () => S.stopAudio?.();
  const hide = (name,hidden) => { q(name).hidden=hidden; };
  const syncView = () => {
    if (!S.slot) return;
    const rp=S.mode==='practice', waiting=S.phase==='wait', done=S.phase==='done', error=S.phase==='error';
    S.v.controls=!rp;
    q('watch').setAttribute('aria-pressed',String(!rp));
    q('practice').setAttribute('aria-pressed',String(rp));
    hide('panel',!rp);
    hide('watch-actions',rp);
    hide('cover',!rp || S.phase==='playing');
    hide('listen',waiting || done || S.phase==='playing');
    q('listen').textContent=error?'もう一度試す':'アニメのセリフを聞く';
    hide('again',!waiting);
    hide('hint',!waiting || !response());
    hide('answer',!waiting || !response());
    hide('next',!waiting);
    q('next').textContent=lastRound()?'練習を終える':'次へ';
    hide('reset',!done && S.idx===0);
    const ex=q('example'), all=response()?.lines||[];
    ex.replaceChildren();
    if(rp && waiting && S.open){
      for(const x of all){
        const row=document.createElement('div');
        row.className='dv-example-row';
        const parts=S.open==='hint'?[['ja',x.jp]]:[['zh-Hans',x.ch],['zh-Latn-pinyin',x.py],['ja',x.jp]];
        for(const [lang,val] of parts){
          if(!val)continue;
          const line=document.createElement('div');
          line.lang=lang;line.textContent=val;row.append(line);
        }
        ex.append(row);
      }
    }
    ex.hidden=!ex.textContent;
    q('hint').setAttribute('aria-expanded',String(!ex.hidden && S.open==='hint'));
    q('answer').setAttribute('aria-expanded',String(!ex.hidden && S.open==='answer'));
    const number=1+(S.idx>>1), total=Math.ceil(turns().length/2);
    q('status').textContent=error?'再生できませんでした。もう一度お試しください。':
      !rp?'':done?'練習おつかれさまでした。何度でも練習できます。':
      `${number} / ${total}　${waiting ? (response()?'あなたの番です。中国語で答えましょう。':'最後のセリフです。') : (S.phase==='playing'?'アニメのセリフを聞いています。':'アニメのセリフを聞きましょう。')}`;
  };
  const playTurn = () => {
    const range=animRange(animation());
    if (!range || !S.rng) return;
    stopOther();
    S.open='';
    S.phase='playing';
    syncView();
    S.rng.play(range.s,range.e);
  };
  const setMode = mode => {
    if (!S.slot) return;
    S.mode=mode; S.open=''; S.idx=0; S.phase='idle';
    S.rng.cancel();
    S.v.disableRemotePlayback=mode==='practice';
    S.v.loop=mode==='watch' && q('loop').checked;
    S.v.muted=mode!=='watch';
    if (mode==='practice' && S.v.preload==='none') S.v.preload='metadata';
    if (mode==='watch' && S.v.readyState) S.v.currentTime=0;
    syncView();
  };
  const onEnd = kind => {
    if (!S.slot || S.mode!=='practice' || S.phase!=='playing') return;
    S.phase=kind==='error'?'error':kind==='paused'?'idle':'wait';
    syncView();
    if(kind==='done') q(response()?'answer':'next').focus({preventScroll:true});
  };
  function pause() {
    if (!S.slot) return;
    S.rng.cancel();
    if (S.mode==='practice' && S.phase==='playing') {S.phase='idle';syncView();}
  }
  function dispose() {
    if (!S.slot) return;
    S.rng.cancel();
    S.v.removeAttribute('src');
    S.v.load();
    S.slot.replaceChildren();
    S=blank();
  }
  function mount(slot,id,{stopAudio}={}) {
    dispose();
    const cfg=window.DRAMA_LESSON_VIDEO?.[Number(id)];
    if (!slot || !cfg?.src) return;
    window.DoramaVideoMarkup(slot,cfg);
    const v=slot.querySelector('video');
    S={...blank(),slot,cfg,v,stopAudio,rng:window.DoramaRange(v,onEnd)};
    const on=(name,f)=>q(name).addEventListener('click',f);
    v.addEventListener('play',stopOther);
    v.addEventListener('error',()=>{if(S.v===v){S.rng.cancel();S.phase='error';syncView();}});
    on('watch',()=>setMode('watch'));
    on('practice',()=>setMode('practice'));
    on('replay',async()=>{
      stopOther();v.muted=false;
      if(v.error)v.load();
      try{v.currentTime=0;await v.play();S.phase='idle';syncView();}
      catch{S.phase='error';syncView();}
    });
    q('loop').addEventListener('change',()=>{if(S.mode==='watch') v.loop=q('loop').checked;});
    on('listen',()=>{if(v.error)v.load();playTurn();});
    on('again',playTurn);
    for (const key of ['hint','answer']) on(key,()=>{S.open=S.open===key?'':key;syncView();});
    on('next',()=>{
      S.open='';
      if(lastRound())S.phase='done';
      else {S.idx+=2;playTurn();return;}
      syncView();
      q('reset').focus({preventScroll:true});
    });
    on('reset',()=>{setMode('practice');q('listen').focus({preventScroll:true});});
    syncView();
  }
  window.DoramaVideo={mount,pause,dispose};
})();
