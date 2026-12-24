// Shared two-role dialogue practice. The existing watch and practice controllers keep their own state.
// 2026-12-24: the student can record their own turn (voice-recorder.js) and compare it with the model, and
// 「まねして言う」 goes through the lines one by one. Recordings stay in this page's memory; nothing is scored.
(() => {
  'use strict';
  const base = window.DoramaVideo;
  const recorder = window.DoramaRecorder || {can:()=>false,cancel(){}};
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
    check:'M4 12l5 5L20 6',
    mic:'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3ZM5 11a7 7 0 0 0 14 0M12 18v3'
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
    entry.innerHTML = `<span class="rp-symbol">${icon('talk')}</span><span>役で会話する<small>まねして言う練習や、録音もできます</small></span>${icon('right')}`;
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
          <div class="rp-copy">
            <h2>1文ずつ練習する</h2>
            <button class="rp-role" data-rp="start-copy"><span>まねして言う<small>お手本を1文聞いて、1文言います</small></span>${icon('right')}</button>
          </div>
          <small class="rp-note">${recorder.can()?
            '自分の声を録音して、お手本と聞き比べられます。はじめて録音するときは、マイクの使用を「許可」してください。録音はこの端末の中だけで使い、保存も送信もしません。練習を閉じると消えます。採点はありません。':
            'このブラウザーでは録音できませんが、声に出す練習はできます。録音するときは、Chrome、Edge、Safari で開いてください。採点はありません。'}</small>
        </div>
        <div data-rp="session" hidden>
          <div class="rp-meta">
            <span data-rp="role"></span><span data-rp="count"></span>
          </div>
          <h2 role="status" aria-live="polite" data-rp="status"></h2>
          <p data-rp="message"></p>
          <div data-rp="copy" hidden>
            <div class="rp-line">
              <p lang="zh-Hans" data-rp="line-ch"></p>
              <p lang="zh-Latn-pinyin" data-rp="line-py"></p>
              <p data-rp="line-jp"></p>
            </div>
            <div class="rp-tools">
              <button data-rp="line-model">お手本</button>
              <button data-rp="line-mine" hidden>自分の声</button>
              <button data-rp="line-both" hidden>聞き比べる</button>
            </div>
            <button class="rp-primary" data-rp="line-next"></button>
            <button class="rp-plain" data-rp="line-prev">前の文にもどる</button>
          </div>
          <div data-rp="own" hidden>
            <div class="rp-rec" data-rp="recbox">
              <button class="rp-mic" data-rp="mic"></button>
              <p data-rp="micnote" role="status"></p>
            </div>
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
            <button class="rp-plain" data-rp="return" hidden>やめて、もどる</button>
          </div>
          <div data-rp="listen" hidden>
            <button data-rp="pause">${icon('stop')} 一時停止</button>
            <button data-rp="retry" class="rp-primary" hidden>${icon('repeat')} このセリフをもう一度聞く</button>
          </div>
          <div data-rp="done" hidden>
            <button class="rp-mic" data-rp="whole" hidden></button>
            <button class="rp-primary" data-rp="swap">${icon('swap')} 役を交代してもう一度</button>
            <button data-rp="repeat">${icon('repeat')} 同じ役でもう一度</button>
            <button data-rp="last">最後のセリフをもう一度聞く</button>
            <div data-rp="review" hidden></div>
          </div>
          <button data-rp="back">練習を選び直す</button>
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
    // copying: まねして言う　redo: 終わったあとの録音し直し　taking: '' | 'wait' | 'rec' | 'busy'　tour: 通して聞く
    let copying=false, redo=false, taking='', tour=false, visit=0, glowing=0;
    const lines=turns.flatMap(t=>t.lines), recs=new Map(), box=q('recbox');
    const set1 = i => copying ? [lines[i]] : turns[i].lines;
    const range = window.DoramaRange(film,reason => {
      if(tour!==false) { if(reason==='done') tourStep(tour+1); else results(); return; }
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
      for(const b of q('review').querySelectorAll('.is-playing')) b.classList.remove('is-playing');
      set('error','');
    }
    function stopAll() {
      visit++;
      tour=false;
      stopModel();
      range.cancel();
      film.muted=true;
      stage.classList.remove('is-playing');
      recorder.cancel();
      setTaking('');
      note('');
    }
    // One list of sounds with the shared player: recordings of the lesson or the student's own voice.
    function playList(list,done) {
      stopModel();
      const request=modelId;
      let next=0;
      async function one() {
        if(request!==modelId) return;
        if(next>=list.length) {stopModel();done?.();return;}
        audio.src=list[next++];
        audio.onended=one;
        try { await audio.play(); }
        catch { if(request===modelId) soundFailed(); }
      }
      one();
    }
    function soundFailed() {
      if(tour!==false) {results();}
      stopModel();
      if(phase==='own'&&!q('answer').hidden) set('error','再生できませんでした。もう一度お試しください。');
      else if(phase==='done') set('message','再生できませんでした。もう一度お試しください。');
      else note('再生できませんでした。もう一度お試しください。');
    }

    /* 録音 */
    function note(text) { set('micnote',text); show('micnote',!!text); }
    function setTaking(state) {
      taking=state;
      const mic=q('mic'), on=state==='rec';
      for(const b of q('session').querySelectorAll('button')) if(b!==mic) b.disabled=!!state;
      mic.disabled=state==='wait'||state==='busy';
      mic.classList.toggle('is-live',on);
      mic.style.setProperty('--level',0);
      mic.innerHTML=on ? icon('stop')+' 話し終わった' : icon('mic')+(state==='wait'?' マイクの準備中…':state==='busy'?' 録音をまとめています…':recs.has(index)?' もう一度録音する':' 録音して話す');
    }
    function forget() {
      for(const url of recs.values()) URL.revokeObjectURL(url);
      recs.clear();
    }
    async function take() {
      if(taking==='rec') return endTake();
      if(taking) return;
      stopModel();
      note('');
      setTaking('wait');
      const now=visit;
      try { await recorder.start(level=>q('mic').style.setProperty('--level',level),endTake); }
      catch(e) {
        recorder.cancel();
        if(now!==visit || e.name==='AbortError') return;
        setTaking('');
        note((e.name==='NotAllowedError'||e.name==='SecurityError' ? 'マイクが許可されていません。ブラウザーの設定で許可すると録音できます。アプリの中で開いているときは、Chrome や Safari で開いてください。':
          e.name==='NotFoundError' ? 'マイクが見つかりません。':'マイクを使えませんでした。ほかのアプリがマイクを使っていないか、確かめてください。')+'録音しなくても、声に出して次へ進めます。');
        return;
      }
      if(now!==visit) return recorder.cancel();
      setTaking('rec');
      note('録音中です。言い終わったら、ボタンを押してください。');
      focus('mic');
    }
    async function endTake() {
      if(taking!=='rec') return;
      const now=visit;
      setTaking('busy');
      const got=await recorder.finish();
      if(now!==visit || !got) return;
      setTaking('');
      if(got.quiet) {
        note('声が小さくて、録音できませんでした。マイクに近づいて、もう一度言ってみましょう。');
        focus('mic');
        return;
      }
      if(recs.has(index)) URL.revokeObjectURL(recs.get(index));
      recs.set(index,got.url);
      note('');
      if(copying) {setTaking('');copyTools();set('status','聞き比べてみましょう');focus('line-next');compare();}
      else if(redo) results();
      else step(index+1);
    }

    /* まねして言う */
    const timed=Object.values(window.DRAMA_VOICE_DATA?.entries||{}).flatMap(v=>Object.values(v));
    function glow() {
      cancelAnimationFrame(glowing);
      const words=[...q('line-ch').children], request=modelId;
      const tick=()=>{
        const on=request===modelId && phase==='copy', t=audio.currentTime;
        for(const w of words) w.classList.toggle('rp-now',on && w.dataset.from!==undefined && t>=w.dataset.from && t<=w.dataset.to);
        if(on) glowing=requestAnimationFrame(tick);
      };
      tick();
    }
    function model(done) { playList(set1(index).map(l=>l.audio),done); glow(); }
    function mine(done) { playList([recs.get(index)],done); }
    function compare() { model(()=>mine()); }
    function copyTools() {
      const has=recs.has(index);
      show('line-mine',has); show('line-both',has);
      set('line-next',redo?'一覧にもどる':index===lines.length-1?'練習を終える':recs.has(index)||!recorder.can()?'次の文へ':'録音しないで次の文へ');
      show('line-prev',index>0&&!redo);
    }
    function copyStep(i) {
      stopAll();
      if(i>=lines.length) return results();
      index=i;
      const line=lines[i], words=timed.find(e=>e.audio===line.audio)?.words;
      panel('copy','お手本を聞いて、まねしましょう','');
      set('role','まねして言う');
      set('count',(i+1)+' / '+lines.length);
      q('line-ch').replaceChildren(...(words||[{text:line.ch}]).map(w=>{
        const part=document.createElement('span');
        part.textContent=w.text;
        if(w.start!==undefined) {part.dataset.from=w.start;part.dataset.to=w.end;}
        return part;
      }));
      set('line-py',line.py); set('line-jp',line.jp);
      d.querySelector('.rp-line').after(box);
      box.hidden=!recorder.can();
      setTaking('');
      copyTools();
      q('status').tabIndex=-1;
      focus('status');
      model(()=>{ if(!taking&&recorder.can()) focus('mic'); });
    }
    function startCopy() { copying=true; redo=false; forget(); copyStep(0); }

    /* 終わったあと */
    function results() {
      stopAll();
      const other=copying?null:roles[roles[role].other];
      index=copying?lines.length:turns.length;
      redo=false;
      if(copying) panel('done','おつかれさまでした！','最後まで練習できました。');
      else panel('done','おつかれさまでした！','次は'+other.name+'の役で話してみましょう。');
      const some=recs.size>0;
      show('swap',!copying);
      show('last',!copying && turns.at(-1).speaker!==roles[role].speaker);
      q('repeat').innerHTML=icon('repeat')+(copying?' はじめからもう一度':' 同じ役でもう一度');
      show('whole',some&&!copying);
      q('whole').innerHTML=icon('sound')+' 自分の声で通して聞く';
      show('review',some);
      q('review').replaceChildren();
      if(some) {
        const title=document.createElement('h2');
        title.textContent='お手本と聞き比べる';
        q('review').append(title);
        (copying?lines:turns).forEach((t,i)=>{
          if(!copying && t.speaker!==roles[role].speaker) return;
          const row=document.createElement('div'), text=document.createElement('p'), tools=document.createElement('div');
          row.className='rp-row'; text.lang='zh-Hans'; tools.className='rp-tools';
          text.textContent=set1(i).map(l=>l.ch).join('');
          const add=(label,run,on)=>{const b=document.createElement('button');b.textContent=label;b.dataset.say=on;b.addEventListener('click',run);tools.append(b);};
          const alone=(label,list)=>e=>{const b=e.currentTarget, stop=b.classList.contains('is-playing');if(tour!==false) results();else {stopModel();if(!stop&&b.isConnected) {playList(list());b.classList.add('is-playing');}}};
          add('お手本',alone('model',()=>set1(i).map(l=>l.audio)),'model');
          if(recs.has(i)) add('自分の声',alone('mine',()=>[recs.get(i)]),'mine');
          add(recs.has(i)?'録音し直す':'録音する',()=>again(i),'redo');
          row.append(text,tools);
          q('review').append(row);
        });
      }
      focus(copying?'repeat':some?'whole':'swap');
    }
    function again(i) {
      if(copying) {redo=true;copyStep(i);redo=true;copyTools();return;}
      stopAll();
      redo=true;
      index=i;
      panel('own','この文を録音し直します','');
      ownBox();
      for(const key of ['next','again','hint']) show(key,false);
      show('return',true);
      hints(2);
      focus('mic');
    }
    function ownBox() { q('own').prepend(box); box.hidden=!recorder.can(); setTaking(''); }
    function tourStep(k) {
      stage.classList.remove('is-playing');
      if(k>=turns.length) return results();
      tour=k;
      const now=turns[k], me=now.speaker===roles[role].speaker;
      set('status',(me?roles[role]:roles[roles[role].other]).name+(me?'（あなた）':''));
      set('message',now.lines.map(l=>l.ch).join(''));
      if(me && recs.has(k)) playList([recs.get(k)],()=>tourStep(k+1));
      else range.play(now.lines[0].start,Math.min(now.lines.at(-1).stop+.03,now.lines.at(-1).end));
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
      for(const key of ['own','listen','done','copy']) show(key,key===name);
      set('status',status||'');
      set('message',message||'');
      d.dataset.phase=name;
      d.scrollTop=0;
    }
    function pick() {
      stopAll();
      forget();
      copying=redo=false;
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
        results();
      } else if(now.speaker===me.speaker) {
        const prompt=i===0?opening:
          now.lines.length>1?'続けて二つのセリフを言いましょう。':
          i===turns.length-1 && id===11?'最後に、お礼を言いましょう。':
          i===turns.length-1?'最後のセリフを声に出しましょう。':'中国語で声に出して答えましょう。';
        panel('own','あなたの番です',prompt);
        ownBox();
        show('next',true);
        show('hint',true);
        show('return',false);
        show('again',i>0);
        hints(0);
        focus(recorder.can()?'mic':'next');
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
      copying=redo=false;
      forget();
      step(0);
    }
    function pause() {
      if(!d.open) return;
      if(phase==='listen') suspended(false);
      else if(tour!==false) results();
      else if(taking) {
        visit++;
        recorder.cancel(true);
        setTaking('');
        note('画面を離れたので、録音を止めました。もう一度録音してください。');
      }
      else stopModel();
    }
    function close() {
      phase='closed';
      stopAll();
      recorder.cancel(true);
      forget();
      if(d.open) d.close();
    }
    film.addEventListener('playing',()=>{
      if((phase==='listen'||tour!==false)&&!film.paused) stage.classList.add('is-playing');
    });
    film.addEventListener('error',()=>{if(phase==='listen') suspended(true);else if(tour!==false) results();});
    audio.addEventListener('error',()=>{ if(audio.onended) soundFailed(); });
    on('model',()=>{
      const playing=!!audio.onended;
      stopModel();
      if(playing || phase!=='own') return;
      playList(turns[index].lines.map(l=>l.audio));
      modelButton(true);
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
    on('repeat',()=>copying?startCopy():begin(role));
    on('mic',take);
    on('return',results);
    on('whole',()=>{
      if(tour!==false) return results();
      stopModel();
      q('whole').innerHTML=icon('stop')+' 止める';
      tourStep(0);
    });
    on('start-copy',startCopy);
    on('line-model',()=>{set('status','まねして言ってみましょう');model();});
    on('line-mine',()=>mine());
    on('line-both',compare);
    on('line-next',()=>redo?results():copyStep(index+1));
    on('line-prev',()=>copyStep(index-1));
    on('close',close);
    d.addEventListener('cancel',e=>{e.preventDefault();close();});
    d.addEventListener('keydown',e=>{if(e.repeat&&['Enter',' '].includes(e.key)) e.preventDefault();});
    const hid=()=>{if(document.hidden) pause();};
    entry.addEventListener('click',()=>{
      silence();
      if(!d.isConnected) document.body.append(d);
      if(!film.hasAttribute('src')) {film.preload='metadata';film.src=cfg.src;film.load();}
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
