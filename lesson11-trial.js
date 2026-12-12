// Local lesson 11 trial. The existing watch and practice controllers keep their own state.
(() => {
  'use strict';
  const base = window.DoramaVideo;
  const images = window.Dorama11Images || {
    driver:'media/trial11/driver.webp',
    passenger:'media/trial11/passenger.webp',
    taxi:'media/trial11/taxi.webp'
  };
  const paths = {
    exit:'M6 6l12 12M6 18L18 6',
    right:'M9 5l7 7-7 7',
    next:'M4 12h16m-7-7 7 7-7 7',
    swap:'M3 8h17l-4-4M21 16H4l4 4',
    repeat:'M3 4v6h6M3 10a9 9 0 1 1 2 8',
    light:'M9 17c0-3-4-4-4-9a7 7 0 0 1 14 0c0 5-4 6-4 9ZM10 21h4',
    sound:'M3 9h4l5-4v14l-5-4H3zM16 9q3 3 0 6M19 6q6 6 0 12',
    stop:'M6 6h12v12H6z',
    talk:'M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H10l-6 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM7 10h.1m5 0h.1m5 0h.1',
    check:'M4 12l5 5L20 6'
  };
  const icon = k => `<svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[k]}"/></svg>`;
  const roles = {
    driver:{name:'運転手',speaker:'司机',other:'passenger'},
    passenger:{name:'乗客（優子）',speaker:'山本',other:'driver'}
  };
  function attach(slot, cfg, silence) {
    const lines = cfg.turns.map(t => t.lines[0]);
    const entry = document.createElement('button');
    entry.type = 'button';
    entry.className = 'rp-entry';
    entry.dataset.rp = 'open';
    entry.setAttribute('aria-haspopup','dialog');
    entry.innerHTML = `<span class="rp-symbol">${icon('talk')}</span><span>役を選んで会話する<small>運転手と乗客で役を交代できます</small></span>${icon('right')}`;
    slot.prepend(entry);
    const d = document.createElement('dialog');
    d.className = 'rp-dialog';
    d.lang = 'ja';
    d.setAttribute('aria-labelledby','rp-title');
    const roleCard = (key,sub) => `<button class="rp-role" data-rp="${key}">
      <img alt="" src="${images[key]}"><span>${roles[key].name}<small>${sub}</small></span>${icon('right')}</button>`;
    d.innerHTML = `
      <div class="rp-head">
        <div><span class="rp-lesson">第11課</span><strong id="rp-title">会話練習</strong></div>
        <button data-rp="close" aria-label="練習を閉じる">${icon('exit')}</button>
      </div>
      <div class="rp-stage">
        <video playsinline webkit-playsinline disablepictureinpicture disableremoteplayback preload="none" aria-label="相手のセリフ"></video>
        <img alt="空港へ向かうタクシーの運転手と優子" src="${images.taxi}">
      </div>
      <audio preload="none"></audio>
      <div class="rp-main">
        <div data-rp="pick">
          <h2>どちらの役で話しますか？</h2>
          <p>タクシーで北京空港に向かう場面です。</p>
          ${roleCard('driver','優子の話を聞いて答えます')}
          ${roleCard('passenger','あなたから話し始めます')}
          <small class="rp-note">声に出してみましょう。録音・採点はありません。</small>
        </div>
        <div data-rp="session" hidden>
          <div class="rp-meta">
            <span data-rp="role"></span><span data-rp="count"></span>
          </div>
          <h2 role="status" aria-live="polite" data-rp="status"></h2>
          <p data-rp="message"></p>
          <div data-rp="own" hidden>
            <button class="rp-primary" data-rp="next">言えた！次へ ${icon('next')}</button>
            <div class="rp-tools">
              <button data-rp="again">${icon('repeat')} もう一度聞く</button>
              <button data-rp="hint" aria-expanded="false" aria-controls="rp-hints">${icon('light')} ヒント</button>
            </div>
            <div data-rp="hints" id="rp-hints" hidden>
              <p data-rp="jp"></p>
              <button data-rp="reveal" aria-controls="rp-answer" aria-expanded="false">中国語とピンインを見る ${icon('right')}</button>
              <div data-rp="answer" id="rp-answer" hidden>
                <p lang="zh-Hans" data-rp="ch"></p>
                <p lang="zh-Latn-pinyin" data-rp="py"></p>
                <button data-rp="model"></button>
                <small data-rp="error" role="alert"></small>
              </div>
            </div>
          </div>
          <div data-rp="listen" hidden>
            <button data-rp="pause">${icon('stop')} 一時停止</button>
            <button data-rp="retry" class="rp-primary" hidden>${icon('repeat')} このセリフをもう一度聞く</button>
          </div>
          <div data-rp="done" hidden>
            <button class="rp-primary" data-rp="swap">${icon('swap')} 役を交代してもう一度</button>
            <button data-rp="repeat">${icon('repeat')} 同じ役でもう一度</button>
            <button data-rp="last">最後のセリフをもう一度聞く</button>
          </div>
          <button data-rp="back">役を選び直す</button>
        </div>
      </div>`;
    const q = name => d.querySelector('[data-rp="'+name+'"]');
    const set = (name,value) => {q(name).textContent=value;};
    const show = (name,visible) => {q(name).hidden=!visible;};
    const focus = name => q(name).focus({preventScroll:true});
    const on = (key,fn) => q(key).addEventListener('click',fn);
    const audio = d.querySelector('audio');
    const film = d.querySelector('video');
    const stage = d.querySelector('.rp-stage');
    let role, index, phase, modelId=0;
    const range = window.DoramaRange(film,reason => {
      if(phase!=='listen') return;
      if(reason==='done') step(index+1);
      else suspended(reason==='error');
    });
    function modelButton(playing) {
      q('model').innerHTML=playing ? icon('stop')+' お手本を止める' : icon('sound')+' お手本を聞く';
      q('model').classList.toggle('is-playing',playing);
    }
    function stopModel() {
      modelId++;
      audio.pause();
      modelButton(false);
      set('error','');
    }
    function stopAll() {
      stopModel();
      range.cancel();
      film.muted=true;
      stage.classList.remove('is-playing');
    }
    function hints(level) {
      if(level<2) stopModel();
      q('hint').setAttribute('aria-expanded',String(level>0));
      q('hint').innerHTML=icon('light')+(level?' ヒントを隠す':' ヒント');
      q('reveal').setAttribute('aria-expanded',String(level===2));
      show('hints',level>0);
      show('reveal',level===1);
      show('answer',level===2);
      if(level>0) {
        const line=lines[index];
        set('jp',line.jp);
        // Keep the short phrases together when the answer wraps on a phone.
        q('ch').replaceChildren();
        if(level===2) for(const phrase of line.ch.match(/[^，。！？]+[，。！？]?/gu) || [line.ch]) {
          const part=document.createElement('span');
          part.textContent=phrase;
          q('ch').append(part);
        }
        set('py',level===2 ? line.py : '');
      }
      if(level===2) focus('model');
      if(level>0 && q('hints').getBoundingClientRect().bottom>d.getBoundingClientRect().bottom)
        q('hints').scrollIntoView({block:'nearest'});
    }
    function panel(name,status,message) {
      phase=name;
      show('pick',name==='pick');
      show('session',name!=='pick');
      for(const key of ['own','listen','done']) show(key,key===name);
      set('status',status||'');
      set('message',message||'');
      d.dataset.phase=name;
      d.scrollTop=0;
    }
    function pick() {
      stopAll();
      panel('pick');
      focus('driver');
    }
    function suspended(error) {
      stopAll();
      phase='paused';
      set('status',error?'再生できませんでした':'一時停止しました');
      set('message','同じセリフの最初から聞けます。');
      show('pause',false);
      show('retry',true);
      focus('retry');
    }
    function step(i) {
      stopAll();
      index=i;
      const me=roles[role], other=roles[me.other];
      const mine=lines.filter(l=>l.speaker===me.speaker);
      const now=lines[i];
      const n=lines.slice(0,i).filter(l=>l.speaker===me.speaker).length;
      set('role','あなたの役　'+me.name);
      set('count',Math.min(n+1,mine.length)+' / '+mine.length);
      if(!now) {
        panel('done','おつかれさまでした！','次は'+other.name+'の役で話してみましょう。');
        show('last',lines.at(-1).speaker!==me.speaker);
        focus('swap');
      } else if(now.speaker===me.speaker) {
        panel('own','あなたの番です',i===0?'運転手に行き先を伝えましょう。':i===lines.length-1?'最後に、お礼を言いましょう。':'中国語で声に出して答えましょう。');
        show('again',i>0);
        hints(0);
        focus('next');
      } else {
        panel('listen',other.name+'の番です',i===lines.length-1?'最後のひと言を聞きましょう。':'相手のセリフを聞きましょう。');
        show('pause',true);
        show('retry',false);
        // Keep Enter from advancing or pausing the next line on a held key.
        q('status').tabIndex=-1;
        focus('status');
        if(film.error) film.load();
        // DoramaRange fires 30 ms early. Keep the recorded stop within its trailing gap.
        range.play(now.start,Math.min(now.stop+.03,now.end));
      }
    }
    function begin(key) {
      role=key;
      step(0);
    }
    function pause() {
      if(!d.open) return;
      if(phase==='listen') suspended(false);
      else stopModel();
    }
    function close() {
      phase='closed';
      stopAll();
      if(d.open) d.close();
    }
    film.addEventListener('playing',()=>{
      if(phase==='listen'&&!film.paused) stage.classList.add('is-playing');
    });
    film.addEventListener('error',()=>{if(phase==='listen') suspended(true);});
    audio.addEventListener('ended',()=>modelButton(false));
    audio.addEventListener('error',()=>{
      if(phase==='own'&&!q('answer').hidden && audio.hasAttribute('src')){
        modelButton(false);
        set('error','再生できませんでした。もう一度お試しください。');
      }
    });
    on('model',async()=>{
      const playing=!audio.paused;
      stopModel();
      if(playing || phase!=='own') return;
      const request=modelId;
      audio.src=lines[index].audio;
      modelButton(true);
      try { await audio.play(); }
      catch {
        if(request!==modelId) return;
        modelButton(false);
        set('error','再生できませんでした。もう一度お試しください。');
      }
    });
    on('hint',()=>hints(q('hints').hidden?1:0));
    on('reveal',()=>hints(2));
    on('next',()=>{if(phase==='own') step(index+1);});
    on('again',()=>step(index-1));
    on('last',()=>step(lines.length-1));
    on('retry',()=>step(index));
    on('pause',pause);
    on('back',pick);
    on('driver',()=>begin('driver'));
    on('passenger',()=>begin('passenger'));
    on('swap',()=>begin(roles[role].other));
    on('repeat',()=>begin(role));
    on('close',close);
    d.addEventListener('cancel',e=>{e.preventDefault();close();});
    d.addEventListener('keydown',e=>{if(e.repeat&&['Enter',' '].includes(e.key)) e.preventDefault();});
    const hid=()=>{if(document.hidden) pause();};
    entry.addEventListener('click',()=>{
      silence();
      if(!d.isConnected) document.body.append(d);
      if(!film.hasAttribute('src')) {film.preload='metadata';film.src=cfg.src;}
      d.showModal();
      pick();
    });
    document.addEventListener('visibilitychange',hid);
    window.addEventListener('pagehide',pause);
    return {
      pause,
      destroy() {
        close();
        document.removeEventListener('visibilitychange',hid);
        window.removeEventListener('pagehide',pause);
        for(const el of [audio,film]) {el.removeAttribute('src');el.load();}
        d.remove();
        entry.remove();
      }
    };
  }
  // Extend the public lifecycle without editing the existing player or lesson data.
  let trial;
  function clear(){trial?.destroy();trial=null;}
  window.DoramaVideo={
    mount(slot,id,options={}) {
      clear();
      base.mount(slot,id,options);
      if(Number(id)===11 && slot?.querySelector('.dv')) {
        trial=attach(slot,window.DRAMA_LESSON_VIDEO[11],()=>{base.pause();options.stopAudio?.();});
      }
    },
    dispose(){clear();base.dispose();},
    pause(){trial?.pause();base.pause();}
  };
})();
