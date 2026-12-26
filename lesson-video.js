/* Gemini practice controller, integrated and verified against the course. */
(() => {
  'use strict';
  const blank = () => ({slot:null, cfg:null, stopAudio:null, v:null, rng:null, kind:'anim', mode:'watch', idx:0, phase:'idle', open:''});
  let S = blank();
  const q = name => S.slot?.querySelector('[data-v=' + name + ']');
  const turns = () => S.cfg?.turns || [];
  const hasText = () => Boolean(S.cfg?.textVideo?.src);
  const isText = () => S.kind === 'text' && hasText();
  const activeSrc = () => isText() ? S.cfg.textVideo.src : S.cfg.src;
  const animation = () => turns()[S.idx];
  const response = () => turns()[S.idx+1];
  const lastRound = () => S.idx+2 >= turns().length;
  const animRange = t => t?.lines.length ? {s:t.lines[0].start,e:t.lines.at(-1).stop} : null;
  // Gemini's current-round resume and role/next-step wiring.
  const saved = () => window.DoramaResume?.read(S.id,turns().length) || 0;
  const persistResume = done => {
    if(done || S.idx===0) window.DoramaResume?.clear(S.id);
    else window.DoramaResume?.write(S.id,S.idx,turns().length);
  };
  const syncResume = () => {
    const idx=saved();
    const total=Math.ceil(turns().length/2);
    const offer=!isText() && idx>0 && (S.mode==='watch' || (S.idx===0&&S.phase==='idle'));
    q('resume-box').hidden=!offer;
    if(offer) q('resume-label').textContent=`前回の続き（${1+(idx>>1)}/${total}）から始めますか？`;
  };
  const studentName = () => {
    const name=turns()[1]?.speaker || '';
    if(name.includes('山本')) return '優子';
    if(name==='王' || name==='王明') return '王明先生';
    if(name==='店员' || name==='店員') return '店員';
    if(name==='司机') return '運転手';
    return name;
  };
  const stopOther = () => S.stopAudio?.();
  const hide = (name,hidden) => { q(name).hidden=hidden; };
  const syncView = () => {
    if (!S.slot) return;
    const text=isText(), rp=S.mode==='practice', waiting=S.phase==='wait', done=S.phase==='done', error=S.phase==='error';
    S.slot.querySelector('.dv')?.setAttribute('aria-label',text?'字幕動画':'アニメ');
    S.v.setAttribute('aria-label',text?'この課の字幕動画（ピンイン・ハイライト付き）':'この課の会話アニメ');
    if(q('poster-label')) q('poster-label').textContent=text?'字幕動画を見る':'アニメを見る';
    if(q('kind-switch')) hide('kind-switch',!hasText());
    q('kind-anim')?.setAttribute('aria-pressed',String(!text));
    q('kind-text')?.setAttribute('aria-pressed',String(text));
    if(q('mode-switch')) hide('mode-switch',text);
    if(q('text-size')){
      hide('text-size',!text);
      if(text){
        const mb=S.cfg.textVideo.sizeMB;
        const size=typeof mb==='number'?`約${mb.toFixed(1)} MB`:'';
        const wifi=typeof mb==='number' && mb>7?'・Wi-Fi環境おすすめ':'';
        q('text-size').textContent=`ピンイン・語句ハイライト付き${size?`（${size}${wifi}）`:''}`;
      }
    }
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
    syncResume();
    hide('role',!rp || !studentName() || done);
    q('role').textContent=`あなたは${studentName()}の役です。相手のセリフを聞いて、中国語で答えましょう。`;
    hide('step',!rp || !waiting);
    const label=q('next').textContent;
    q('step').textContent=response() ? `言い終わったら「${label}」を押しましょう。` : `聞き終わったら「${label}」を押しましょう。`;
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
    q('status').textContent=error?(text?'字幕動画を再生できませんでした。通信環境を確認するか、「アニメ」や「全文を聞く」をお使いください。':'動画を再生できませんでした。もう一度お試しください。「全文を聞く」でも学習できます。'):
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
  const setKind = kind => {
    if (!S.slot) return;
    const next=kind==='text' && hasText() ? 'text' : 'anim';
    if (S.kind===next) return;
    S.rng.cancel();
    S.v.pause();
    S.kind=next;
    S.mode='watch';
    S.open='';
    S.idx=0;
    S.phase='idle';
    S.v.disableRemotePlayback=false;
    S.v.muted=false;
    S.v.loop=q('loop').checked;
    S.v.preload='none';
    S.v.src=activeSrc();
    S.v.load();
    q('poster').hidden=false;
    syncView();
  };
  const setMode = (mode,idx=0) => {
    if (!S.slot || (mode==='practice' && isText())) return;
    S.mode=mode; S.open=''; S.idx=idx; S.phase='idle';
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
    S={...blank(),id:Number(id),slot,cfg,v,stopAudio,rng:window.DoramaRange(v,onEnd)};
    const on=(name,f)=>q(name).addEventListener('click',f);
    v.addEventListener('play',stopOther);
    v.addEventListener('error',()=>{if(S.v===v){S.rng.cancel();S.phase='error';syncView();}});
    if(q('kind-anim')) on('kind-anim',()=>setKind('anim'));
    if(q('kind-text')) on('kind-text',()=>setKind('text'));
    on('watch',()=>setMode('watch'));
    on('practice',()=>{if(S.mode!=='practice')setMode('practice');});
    on('resume',()=>{
      const idx=saved();
      if(idx) {setMode('practice',idx);q('listen').focus({preventScroll:true});}
    });
    on('resume-start',()=>{
      window.DoramaResume?.clear(S.id);
      setMode('practice');
      q('listen').focus({preventScroll:true});
    });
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
      if(lastRound()){S.phase='done';persistResume(true);}
      else {S.idx+=2;persistResume(false);playTurn();return;}
      syncView();
      q('reset').focus({preventScroll:true});
    });
    on('reset',()=>{window.DoramaResume?.clear(S.id);setMode('practice');q('listen').focus({preventScroll:true});});
    syncView();
  }
  window.DoramaVideo={mount,pause,dispose};
})();
