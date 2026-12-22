// Shared two-role dialogue practice. The existing watch and practice controllers keep their own state.
(() => {
  'use strict';
  const base = window.DoramaVideo;
  // The scene and opening cue describe the conversation, without revealing the answer.
  const scenes = {
    1:['出会いと別れのあいさつです。','優子にあいさつしましょう。'],
    2:['先生に初めて会う場面です。','先生に自己紹介しましょう。'],
    3:['今日の日付と曜日を聞く場面です。','先生に今日の日付を聞きましょう。'],
    4:['授業の前に時間を聞く場面です。','先生に今の時刻を聞きましょう。'],
    5:['家族について話す場面です。','優子に家族の人数を聞きましょう。'],
    6:['一日の過ごし方について話します。','あいさつして、起きる時間を聞きましょう。'],
    7:['趣味について話す場面です。','優子に好きなことを聞きましょう。'],
    8:['飲み物と食べ物を選ぶ場面です。','優子に飲みたいものを聞きましょう。'],
    9:['レストランで料理を注文します。','店員さんを呼びましょう。'],
    10:['お店で買い物をする場面です。','店員さんに値段を聞きましょう。'],
    11:['タクシーで北京空港に向かう場面です。','運転手に行き先を伝えましょう。'],
    12:['場所や道順を聞く場面です。','お手洗いの場所を聞きましょう。'],
    13:['上海ディズニーランドの話をします。','行ったことがあるか聞きましょう。'],
    14:['春節と誕生日をお祝いします。','新年のあいさつをしましょう。']
  };
  function dialogue(id,cfg) {
    if(!scenes[id] || !cfg?.src || !cfg.turns?.length) return null;
    const speakers=[...new Set(cfg.turns.map(t=>t.speaker))];
    const yuko=speakers.find(s=>s==='山本'||s==='山本优子');
    const partner=speakers.find(s=>s!==yuko);
    const label={王:'王先生',王明:'王先生',店员:'店員',店員:'店員',司机:'運転手'}[partner];
    if(speakers.length!==2 || !label || !yuko) return null;
    // A turn can include several consecutive recordings by the same speaker.
    const turns=[];
    for(const t of cfg.turns) {
      if(!t.lines?.length || t.lines.some(l=>l.speaker!==t.speaker || !l.audio)) return null;
      if(turns.at(-1)?.speaker===t.speaker) turns.at(-1).lines.push(...t.lines);
      else turns.push({speaker:t.speaker,lines:[...t.lines]});
    }
    const taxi=id===11;
    const left=taxi?'driver':'partner', right=taxi?'passenger':'yuko';
    const roles={
      [left]:{speaker:partner,name:label,other:right},
      [right]:{speaker:yuko,name:taxi?'乗客（優子）':'優子',other:left}
    };
    const path='media/roleplay/'+String(id).padStart(2,'0')+'/';
    const images=taxi ? {
      driver:'media/trial11/driver.webp',passenger:'media/trial11/passenger.webp',scene:'media/trial11/taxi.webp'
    } : {partner:path+'partner.webp',yuko:path+'yuko.webp',scene:path+'scene.webp'};
    return {id,roles,left,right,turns,images,src:cfg.src,scene:scenes[id][0],opening:scenes[id][1]};
  }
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
  function attach(slot, cfg, silence) {
    const {id,roles,left,right,turns,images,scene,opening}=cfg;
    const intro=key=>roles[key].speaker===turns[0].speaker?'あなたから話し始めます':
      (key===left?'優子':roles[left].name)+'の話を聞いて答えます';
    const pair=roles[left].name+'と'+(id===11?'乗客':'優子');
    const entry = document.createElement('button');
    entry.type = 'button';
    entry.className = 'rp-entry';
    entry.dataset.rp = 'open';
    entry.setAttribute('aria-haspopup','dialog');
    entry.innerHTML = `<span class="rp-symbol">${icon('talk')}</span><span>役で会話する<small>${pair}で役を交代できます</small></span>${icon('right')}`;
    slot.querySelector('.dv').after(entry);
    const d = document.createElement('dialog');
    d.className = 'rp-dialog';
    d.lang = 'ja';
    d.setAttribute('aria-labelledby','rp-title');
    const roleCard = (key,sub) => `<button class="rp-role" data-rp="${key}">
      <img alt="" src="${images[key]}"><span>${roles[key].name}<small>${sub}</small></span>${icon('right')}</button>`;
    d.innerHTML = `
      <div class="rp-head">
        <div><span class="rp-lesson">第${id}課</span><strong id="rp-title">会話練習</strong></div>
        <button data-rp="close" aria-label="練習を閉じる">${icon('exit')}</button>
      </div>
      <div class="rp-stage">
        <video playsinline webkit-playsinline disablepictureinpicture disableremoteplayback preload="none" aria-label="相手のセリフ"></video>
        <img alt="${id===11?'空港へ向かうタクシーの運転手と優子':pair}" src="${images.scene}">
      </div>
      <audio preload="none"></audio>
      <div class="rp-main">
        <div data-rp="pick">
          <h2>どちらの役で話しますか？</h2>
          <p>${scene}</p>
          ${roleCard(left,intro(left))}
          ${roleCard(right,intro(right))}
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
      audio.onended=null;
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
        const group=turns[index].lines;
        set('jp',group.map(l=>l.jp).join('\n'));
        // Keep the short phrases together when the answer wraps on a phone.
        q('ch').replaceChildren();
        if(level===2) for(const [n,line] of group.entries()) {
          if(n) q('ch').append(document.createElement('br'));
          for(const phrase of line.ch.match(/[^，。！？]+[，。！？]?/gu) || [line.ch]) {
            const part=document.createElement('span');
            part.textContent=phrase;
            q('ch').append(part);
          }
        }
        set('py',level===2 ? group.map(l=>l.py).join('\n') : '');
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
      focus(left);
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
      const mine=turns.filter(l=>l.speaker===me.speaker);
      const now=turns[i];
      const n=turns.slice(0,i).filter(l=>l.speaker===me.speaker).length;
      set('role','あなたの役　'+me.name);
      set('count',Math.min(n+1,mine.length)+' / '+mine.length);
      if(!now) {
        panel('done','おつかれさまでした！','次は'+other.name+'の役で話してみましょう。');
        show('last',turns.at(-1).speaker!==me.speaker);
        focus('swap');
      } else if(now.speaker===me.speaker) {
        const prompt=i===0?opening:
          now.lines.length>1?'続けて二つのセリフを言いましょう。':
          i===turns.length-1 && id===11?'最後に、お礼を言いましょう。':
          i===turns.length-1?'最後のセリフを声に出しましょう。':'中国語で声に出して答えましょう。';
        panel('own','あなたの番です',prompt);
        show('again',i>0);
        hints(0);
        focus('next');
      } else {
        panel('listen',other.name+'の番です',now.lines.length>1?'二つのセリフを続けて聞きましょう。':i===turns.length-1?'最後のひと言を聞きましょう。':'相手のセリフを聞きましょう。');
        show('pause',true);
        show('retry',false);
        // Keep Enter from advancing or pausing the next line on a held key.
        q('status').tabIndex=-1;
        focus('status');
        if(film.error) film.load();
        // DoramaRange fires 30 ms early. Keep the recorded stop within its trailing gap.
        const last=now.lines.at(-1);
        range.play(now.lines[0].start,Math.min(last.stop+.03,last.end));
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
    function modelFailed() {
      stopModel();
      set('error','再生できませんでした。もう一度お試しください。');
    }
    audio.addEventListener('error',()=>{
      if(phase==='own'&&!q('answer').hidden && audio.onended) modelFailed();
    });
    on('model',()=>{
      const playing=!!audio.onended;
      stopModel();
      if(playing || phase!=='own') return;
      const request=modelId, group=turns[index].lines;
      let next=0;
      async function playLine() {
        if(request!==modelId || phase!=='own') return;
        if(next>=group.length) {stopModel();return;}
        audio.src=group[next++].audio;
        audio.onended=playLine;
        try { await audio.play(); }
        catch { if(request===modelId) modelFailed(); }
      }
      modelButton(true);
      playLine();
    });
    on('hint',()=>hints(q('hints').hidden?1:0));
    on('reveal',()=>hints(2));
    on('next',()=>{if(phase==='own') step(index+1);});
    on('again',()=>step(index-1));
    on('last',()=>step(turns.length-1));
    on('retry',()=>step(index));
    on('pause',pause);
    on('back',pick);
    for(const key of [left,right]) on(key,()=>begin(key));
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
      const cfg=dialogue(Number(id),window.DRAMA_LESSON_VIDEO?.[id]);
      if(cfg && slot?.querySelector('.dv')) {
        trial=attach(slot,cfg,()=>{base.pause();options.stopAudio?.();});
      }
    },
    dispose(){clear();base.dispose();},
    pause(){trial?.pause();base.pause();}
  };
})();
