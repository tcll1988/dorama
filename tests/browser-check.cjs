const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require('playwright');
const base = process.argv[2] || 'http://127.0.0.1:8000/';
const output = process.argv[3] || 'browser-results.json';
const report = {base, startedAt:new Date().toISOString(), checks:{}, pageErrors:[], httpErrors:[]};
const errors = report.pageErrors, httpErrors = report.httpErrors;
let browser;
async function makePage(options={}) {
  const page = await browser.newPage({viewport:{width:1440,height:900}, ...options});
  page.setDefaultTimeout(12000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if(response.status()>=400) httpErrors.push(`${response.status()} ${response.url()}`); });
  await page.addInitScript(() => {
    const AudioConstructor=window.Audio;
    window.Audio=new Proxy(AudioConstructor,{construct(target,args){ const audio=new target(...args); window.__checkedAudio=audio; return audio; }});
  });
  return page;
}
async function route(page,id,view='reading') {
  await page.goto(base+`#lesson/${id}/${view}`);
  await page.waitForFunction(({id,view})=>document.querySelector('.tab.active')?.getAttribute('href')===`#lesson/${id}/${view}`,{id,view});
}
// ピンイン・日本語 are one-tap toggles; the other options are inside 「設定」, which starts closed.
async function setPref(page,key,value) {
  if(key==='py' || key==='jp') {
    const toggle=page.locator(`[data-action="toggle-pref"][data-pref="${key}"]`);
    if(await toggle.getAttribute('aria-pressed')!==String(value)) await toggle.click();
    return;
  }
  if(await page.locator('#more-settings').isHidden()) await page.locator('.more-settings').click();
  await page.locator(`[data-pref="${key}"][data-value="${value}"]`).click();
}
async function closeAudio(page) {
  await page.locator('[data-action="player-close"]').click();
  assert(await page.locator('#player').evaluate(el=>el.hidden));
  assert(await page.evaluate(()=>window.__checkedAudio.paused && !window.__checkedAudio.getAttribute('src')));
}
async function routesAndLayout() {
  const page=await makePage();
  try {
    let count=0;
    for(const [width,height] of [[1440,900],[1024,768],[768,1024],[390,844],[360,740],[844,390]]) {
      await page.setViewportSize({width,height});
      for(let id=1;id<=14;id++) for(const view of ['reading','words','grammar']) {
        await route(page,id,view);
        if(view==='grammar') await page.locator('.grammar-explanation').evaluateAll(items=>items.forEach(item=>item.open=true));
        const state=await page.evaluate(({id,view})=>({
          lines:document.querySelectorAll('.sentence').length,
          expected:DRAMA.itemsFor(DRAMA_COURSE.find(l=>l.id===id),view).length,
          tabs:document.querySelectorAll('.tab').length,
          lessons:document.querySelectorAll('.lesson-link').length,
          missing:document.querySelectorAll('.missing-audio').length,
          overflow:document.documentElement.scrollWidth>innerWidth,
          removed:[...document.querySelectorAll('#main a')].filter(a=>/\/(practice|homework|pronunciation)(?:\/|$)/.test(a.hash)).length
        }),{id,view});
        assert.equal(state.lines,state.expected);
        assert.equal(state.tabs,4); assert.equal(state.lessons,14); assert.equal(state.missing,0); assert.equal(state.removed,0);
        assert.equal(state.overflow,false,`overflow at ${width}x${height} ${id}/${view}`);
        count++;
      }
      console.log(`Layout/routes PASS ${width}x${height}`);
    }
    report.checks.routeViewportCombinations=count;
  } finally {await page.close();}
}
async function allAudio() {
  const page=await makePage();
  try {
    await route(page,1);
    const result=await page.evaluate(async()=>{
      const context=new AudioContext();let count=0;let versions=0;
      try {
        const items=Object.values(DRAMA_VOICE_DATA.entries).flatMap(choices=>Object.values(choices));
        for(let index=0;index<items.length;index+=4) await Promise.all(items.slice(index,index+4).map(async item=>{
          const url=item.audio+'?v='+item.audioVersion;
          const response=await fetch(url);
          if(!response.ok) throw new Error('audio HTTP '+response.status+' '+url);
          const bytes=await response.arrayBuffer();
          const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).map(b=>b.toString(16).padStart(2,'0')).join('');
          if(hash!==item.sha256 || !hash.startsWith(item.audioVersion)) throw new Error('Stale audio '+item.audio);
          versions++;
          const decoded=await context.decodeAudioData(bytes.slice(0));
          if(!(decoded.duration>0) || Math.abs(decoded.duration-item.duration)>0.15) throw new Error('wrong duration '+item.audio);
          count++;
        }));
        return {count,versions};
      } finally {await context.close();}
    });
    assert.equal(result.count,586);assert.equal(result.versions,586);
    report.checks.decodedAudio=result.count;report.checks.replacedAudioHashes=result.versions;
    let playback=0, alignedWords=0;
    for(let id=1;id<=14;id++) for(const view of ['reading','words','grammar']) for(const voice of view==='reading'?['characters']:['female','male']) {
      await route(page,id,view);
      if(voice!=='characters') await setPref(page,'voice',voice);
      const count=await page.locator('.sentence').count();
      for(let index=0;index<count;index++) {
        await page.evaluate(() => {
          window.__sawHighlight = false;
          if (!window.__highlightObserver) {
            window.__highlightObserver = new MutationObserver(() => {
              if (document.querySelector('.current-word')) window.__sawHighlight = true;
            });
            window.__highlightObserver.observe(document.querySelector('#main'), {attributes:true,subtree:true,attributeFilter:['class']});
          }
        });
        await page.locator(`[data-action="play-line"][data-index="${index}"]`).click();
        await page.waitForFunction(()=>window.__checkedAudio.currentTime>0.03 && !window.__checkedAudio.paused && !window.__checkedAudio.error);
        await page.waitForFunction(() => window.__sawHighlight);
        const metadata=await page.evaluate(({id,view,index})=>{
          const item=DRAMA.itemsFor(DRAMA_COURSE.find(l=>l.id===id),view)[index];
          const entry=DRAMA.audioEntry(item);
          return {id:item.id,revision:entry.audioVersion,path:entry.audio,words:entry.words,url:window.__checkedAudio.src};
        },{id,view,index});
        assert(new URL(metadata.url).pathname.endsWith('/'+metadata.path));
        if(metadata.revision) {
          assert.equal(new URL(metadata.url).searchParams.get('v'),metadata.revision);
          await page.locator('[data-action="player-toggle"]').click();
          const checked=await page.evaluate(async({id,index,words})=>{
            const audio=window.__checkedAudio;
            if(!audio.paused) throw new Error('pause did not pause');
            let count=0;
            for(const [wordIndex,word] of words.entries()) {
              if(word.punctuation) continue;
              await new Promise((resolve,reject)=>{
                const timer=setTimeout(()=>reject(new Error('seek timeout')),3000);
                audio.addEventListener('seeked',()=>{clearTimeout(timer);resolve();},{once:true});
                audio.currentTime=(word.start+word.end)/2;
              });
              const selected=document.querySelector('.current-word');
              if(selected?.dataset.word!==String(wordIndex) || selected.closest('.sentence').dataset.segment!==String(index)) throw new Error('wrong timed word '+id+' '+wordIndex);
              count++;
            }
            return count;
          },{id:metadata.id,index,words:metadata.words});
          alignedWords+=checked;
        }
        await closeAudio(page);
        playback++;
        report.checks.individualAudioPlayback=playback;
        report.checks.newTimedWords=alignedWords;
      }
      console.log(`Audio playback PASS lesson ${id} ${view} ${voice} (${count})`);
    }
    report.checks.individualAudioPlayback=playback;
    report.checks.newTimedWords=alignedWords;
    assert.equal(playback,586);
  } finally {await page.close();}
}
async function controls() {
  const page=await makePage();
  try {
    await route(page,2);
    for(const key of ['py','jp']) for(const value of ['false','true']) {
      await setPref(page,key,value);
      assert.equal(await page.locator('body').evaluate((el,key)=>el.classList.contains('hide-'+key),key),value==='false');
      await page.reload();await page.locator('.sentence').first().waitFor();
      assert.equal(await page.locator(`[data-action="toggle-pref"][data-pref="${key}"]`).getAttribute('aria-pressed'),value);
      assert.equal(await page.locator('body').evaluate((el,key)=>el.classList.contains('hide-'+key),key),value==='false');
    }
    for(const speed of [0.65,0.8,1,1.2,1.5]) {
      await setPref(page,'speed',speed);
      await page.locator('[data-action="play-line"]').first().click();
      await page.waitForFunction(()=>window.__checkedAudio.currentTime>0.03 && !window.__checkedAudio.paused);
      assert.equal(await page.evaluate(()=>window.__checkedAudio.playbackRate),speed);
      await closeAudio(page);
      await page.reload(); await page.locator('.sentence').first().waitFor();
      assert.equal(await page.locator(`[data-pref="speed"][data-value="${speed}"]`).getAttribute('aria-pressed'),'true');
    }
    await setPref(page,'speed',0.65);
    await page.locator('[data-action="play-line"]').first().click();
    await page.waitForFunction(()=>window.__checkedAudio.currentTime>0.05);
    await page.locator('[data-action="player-toggle"]').click();
    const frozen=await page.evaluate(()=>window.__checkedAudio.currentTime);
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(()=>window.__checkedAudio.currentTime),frozen);
    await page.locator('[data-action="player-toggle"]').click();
    await page.waitForFunction(t=>window.__checkedAudio.currentTime>t+0.03,frozen);
    for(const speed of [0.8,1,1.2,1.5,0.65]) {
      await page.locator('[data-action="speed-cycle"]').click();
      assert.equal(await page.evaluate(()=>window.__checkedAudio.playbackRate),speed);
      assert.equal(await page.locator(`[data-pref="speed"][data-value="${speed}"]`).getAttribute('aria-pressed'),'true');
    }
    await page.locator('[data-action="player-repeat"]').click();
    assert.equal(await page.locator('.sentence.is-playing').getAttribute('data-segment'),'0');
    assert((await page.evaluate(()=>window.__checkedAudio.currentTime))<0.4);
    await page.locator('[data-action="player-next"]').click();
    assert.equal(await page.locator('.sentence.is-playing').getAttribute('data-segment'),'1');
    await closeAudio(page);
    await page.locator('[data-action="play-line"]').first().click();
    await page.locator('.tab[href="#lesson/2/words"]').click();
    await page.waitForFunction(()=>document.querySelector('.tab.active')?.getAttribute('href')==='#lesson/2/words');
    assert(await page.locator('#player').evaluate(el=>el.hidden));
    assert(await page.evaluate(()=>window.__checkedAudio.paused));
    await route(page,1);
    await setPref(page,'speed',1.5);
    await page.evaluate(()=>{
      window.__continuous=[];
      window.__observedPlayer=new MutationObserver(()=>{
        const index=document.querySelector('.sentence.is-playing')?.dataset.segment;
        if(index!==undefined && window.__continuous.at(-1)!==index)window.__continuous.push(index);
      });
      window.__observedPlayer.observe(document.querySelector('#player'),{childList:true,subtree:true});
    });
    await page.locator('[data-action="play-all"]').click();
    await page.waitForFunction(()=>window.__checkedAudio.ended && document.querySelector('.sentence.is-playing')?.dataset.segment==='3',null,{timeout:20000});
    assert.deepEqual(await page.evaluate(()=>window.__continuous),['0','1','2','3']);
    assert(await page.locator('[data-action="player-next"]').isDisabled());
    await closeAudio(page);
    for(const removed of ['homework','practice','practice/2','pronunciation']) {
      await page.goto(base+'#lesson/5/'+removed);
      await page.waitForURL('**/#lesson/5/reading');
    }
    await page.goto(base+'#lesson/999/reading');
    await page.waitForFunction(()=>document.querySelector('.tab.active')?.getAttribute('href')==='#lesson/1/reading');
    await page.locator('.next-step a').click();
    await page.waitForURL('**/#lesson/1/words');
    await page.locator('.next-step a').click();
    await page.waitForURL('**/#lesson/1/grammar');
    await page.locator('.next-step a').click();
    await page.waitForURL('**/#lesson/1/review');
    await page.locator('.bottom-nav a').click();await page.waitForURL('**/#lesson/2/reading');
    await page.locator('.bottom-nav a').first().click();await page.waitForURL('**/#lesson/1/reading');
    await page.locator('[data-action="help"]').click();
    assert(await page.locator('#help-dialog').evaluate(el=>el.open));
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#help-dialog').evaluate(el=>el.open),false);
    await page.locator('[data-action="help"]').click();
    await page.locator('[data-action="help-close"]').last().click();
    assert.equal(await page.locator('#help-dialog').evaluate(el=>el.open),false);
    // Chromium sends a dialog's close event with the next frame, and focus then goes back to the help button.
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
    await page.locator('.skip').focus();await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'main');
    await page.setViewportSize({width:390,height:844});
    await page.locator('.back-home').click();await page.waitForURL('**/#home');
    await page.locator('.home-lesson[href="#lesson/14/reading"]').click();await page.waitForURL('**/#lesson/14/reading');
    report.checks.controls={preferencesPersist:true,allFiveSpeeds:true,inPlaySpeedCycle:true,pauseResume:true,repeat:true,next:true,close:true,routeStopsAudio:true,continuousWholeLesson:true,lastNextDisabled:true,legacyRoutes:4,invalidLessonFallback:true,tabsAndLessonNavigation:true,helpAndEscape:true,skipLink:true,mobileBackToList:true};
    console.log('Player, navigation, preferences, help and mobile controls PASS');
  } finally {await page.close();}
  const fallback=await makePage();
  try {
    await fallback.addInitScript(()=>{Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Blocked','SecurityError');}});});
    await route(fallback,1);
    await setPref(fallback,'py','false');
    assert(await fallback.locator('body').evaluate(el=>el.classList.contains('hide-py')));
    await fallback.locator('[data-action="play-line"]').first().click();
    await fallback.locator('.current-word').first().waitFor();
    report.checks.blockedStorageFallback=true;
  } finally {await fallback.close();}
}
async function voiceControls() {
  const page=await makePage();
  try {
    await route(page,1,'words');
    for(const voice of ['male','female']) {
      const button=page.locator(`[data-pref="voice"][data-value="${voice}"]`);
      if(await page.locator('#more-settings').isHidden()) await page.locator('.more-settings').click();
      await button.focus(); await page.keyboard.press('Space');
      assert.equal(await button.getAttribute('aria-pressed'),'true');
      await page.reload(); await page.locator('.sentence').first().waitFor();
      assert.equal(await button.getAttribute('aria-pressed'),'true');
      await page.locator('.tab[href="#lesson/1/grammar"]').click();
      assert.equal(await button.getAttribute('aria-pressed'),'true');
      await page.locator('.tab[href="#lesson/1/words"]').click();
    }
    for(const paused of [false,true]) {
      await page.locator('[data-action="play-line"]').first().click();
      await page.waitForFunction(()=>window.__checkedAudio.currentTime>0.03 && !window.__checkedAudio.paused);
      if(paused) await page.locator('[data-action="player-toggle"]').click();
      const next=await page.locator('[data-pref="voice"][aria-pressed="false"]').getAttribute('data-value');
      await setPref(page,'voice',next);
      assert(await page.locator('#player').evaluate(el=>el.hidden));
      assert(await page.evaluate(()=>window.__checkedAudio.paused && !window.__checkedAudio.getAttribute('src')));
      assert.equal(await page.locator('.current-word').count(),0);
      await page.locator('[data-action="play-line"]').first().click();
      await page.waitForFunction(()=>window.__checkedAudio.currentTime>0.03 && !window.__checkedAudio.paused);
      assert((await page.evaluate(()=>window.__checkedAudio.src)).includes(`/audio/${next}/`));
      await closeAudio(page);
    }
    // Listen through complete vocabulary and grammar queues in both voices.
    const sequences=[];
    for(const view of ['words','grammar']) for(const voice of ['female','male']) {
      await route(page,2,view);
      await setPref(page,'voice',voice);
      await setPref(page,'speed',1.5);
      const count=await page.locator('.sentence').count();
      await page.evaluate(()=>{
        window.__voicesPlayed=[];
        window.__checkedAudio.addEventListener('playing',()=>{
          const index=document.querySelector('.sentence.is-playing')?.dataset.segment;
          if(index!==undefined && window.__voicesPlayed.at(-1)?.index!==index)
            window.__voicesPlayed.push({index,src:window.__checkedAudio.src});
        });
      });
      await page.locator('[data-action="play-all"]').click();
      await page.waitForFunction(last=>window.__checkedAudio.ended && document.querySelector('.sentence.is-playing')?.dataset.segment===String(last),count-1,{timeout:90000});
      const played=await page.evaluate(()=>window.__voicesPlayed);
      assert.deepEqual(played.map(p=>p.index),Array.from({length:count},(_,i)=>String(i)));
      assert(played.every(p=>p.src.includes(`/audio/${voice}/`)));
      assert(await page.locator('[data-action="player-next"]').isDisabled());
      await closeAudio(page);
      sequences.push({view,voice,clips:count});
    }
    // Conversation voices stay tied to characters even when the preference is male.
    await route(page,1);
    assert.equal(await page.locator('[data-pref="voice"]').count(),0);
    for(let index=0;index<4;index++) {
      await page.locator(`[data-action="play-line"][data-index="${index}"]`).click();
      await page.waitForFunction(()=>window.__checkedAudio.currentTime>0.03 && !window.__checkedAudio.paused);
      const correct=await page.evaluate(index=>{
        const item=DRAMA_COURSE[0].reading[index];
        return window.__checkedAudio.src.includes('/audio/'+(item.speaker.includes('山本')?'female':'male')+'/');
      },index);
      assert(correct);await closeAudio(page);
    }
    // A failed request produces a useful message and the same clip can be retried.
    await page.route('**/audio/female/**',route=>route.abort());
    await route(page,1,'grammar');
    await setPref(page,'voice','female');
    await page.locator('[data-action="play-line"]').first().click();
    await page.waitForFunction(()=>document.querySelector('#status').textContent===DRAMA_CONFIG.text.msgLoadFailed);
    await page.unroute('**/audio/female/**');
    await page.locator('[data-action="play-line"]').first().click();
    await page.waitForFunction(()=>window.__checkedAudio.currentTime>0.03 && !window.__checkedAudio.paused);
    await closeAudio(page);
    await page.evaluate(()=>localStorage.setItem('drama-preferences',JSON.stringify({voice:'invalid'})));
    await page.reload(); await page.locator('.sentence').first().waitFor();
    assert.equal(await page.locator('[data-pref="voice"][data-value="female"]').getAttribute('aria-pressed'),'true');
    report.checks.voiceControls={keyboard:true,persistentAcrossPages:true,switchStopsPlayingAndPausedAudio:true,characterVoicesPreserved:true,continuousQueues:sequences,failedAudioRetry:true,invalidSavedVoiceFallback:true};
    console.log('Voice selection, both continuous queues and failed-audio recovery PASS');
  } finally {await page.close();}
}
async function grammarExperience() {
  const page=await makePage();
  try {
    let ranges=0, clips=0;
    async function checkLesson(id) {
      const page=await makePage();
      try {
      await route(page,id,'grammar');
      const sections=await page.evaluate(id=>DRAMA_GRAMMAR_GUIDE[id].map((guide,section)=>({
        title:guide.title,
        indices:DRAMA.itemsFor(DRAMA_COURSE[id-1],'grammar').flatMap((item,i)=>item.section===section+1?[i]:[])
      })),id);
      assert.equal(await page.locator('.grammar-goal:visible').count(),sections.length);
      assert.equal(await page.locator('.grammar-tip:visible').count(),sections.length);
      assert.equal(await page.locator('.grammar-explanation[open]').count(),0);
      for(const voice of ['female','male']) {
        await setPref(page,'voice',voice);
        for(const [section,entry] of sections.entries()) {
          // Note every clip as it starts and jump to its end, so the page itself moves through the whole section.
          await page.evaluate(()=>{
            window.__clips=[];
            window.__checkedAudio.onplaying=()=>{
              const audio=window.__checkedAudio, index=Number(document.querySelector('.sentence.is-playing')?.dataset.segment);
              if(window.__clips.at(-1)?.index===index) return;
              window.__clips.push({index,src:audio.src});
              if(audio.duration>0.1 && audio.currentTime<audio.duration-0.1) audio.currentTime=audio.duration-0.06;
            };
          });
          await page.locator(`[data-action="play-section"][data-section="${section}"]`).click();
          await page.waitForFunction(last=>window.__checkedAudio.ended && document.querySelector('.sentence.is-playing')?.dataset.segment===String(last),entry.indices.at(-1),{timeout:60000});
          const played=await page.evaluate(()=>{window.__checkedAudio.onplaying=null;return window.__clips;});
          assert.deepEqual(played.map(clip=>clip.index),entry.indices);
          assert(played.every(clip=>clip.src.includes('/audio/'+voice+'/')));
          assert(await page.locator('[data-action="player-next"]').isDisabled());
          clips+=played.length;
          await closeAudio(page);
          ranges++;
        }
      }
      console.log(`Grammar section queues PASS lesson ${id}`);
      } finally {await page.close();}
    }
    // Independent lessons use separate pages so this exhaustive check stays fast.
    await Promise.all(Array.from({length:4},(_,worker)=>(async()=>{
      for(let id=worker+1;id<=14;id+=4) await checkLesson(id);
    })()));
    assert.equal(ranges,50);assert.equal(clips,294);
    // A full section starting in the middle of a lesson stays within its boundaries.
    await route(page,4,'grammar');
    await setPref(page,'speed',1.5);
    await page.locator('[data-action="play-section"][data-section="1"]').click();
    await page.waitForFunction(()=>window.__checkedAudio.ended && document.querySelector('.sentence.is-playing')?.dataset.segment==='9',null,{timeout:20000});
    assert((await page.locator('.player-label small').innerText()).endsWith('2 / 2'));
    await page.locator('[data-action="player-repeat"]').click();
    await page.waitForFunction(()=>window.__checkedAudio.currentTime>0.03 && !window.__checkedAudio.paused);
    assert.equal(await page.locator('.sentence.is-playing').getAttribute('data-segment'),'9');
    assert(await page.locator('[data-action="player-next"]').isDisabled());
    await page.locator('[data-action="grammar-jump"][data-section="0"]').focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'grammar-title-0');
    assert(await page.evaluate(()=>window.__checkedAudio.paused && !window.__checkedAudio.getAttribute('src')));
    // Mobile settings should not hide the learning goal on arrival.
    await page.setViewportSize({width:390,height:844});
    await route(page,12,'grammar');
    assert(await page.locator('#more-settings').isHidden());
    await page.locator('.more-settings').click();
    await page.locator('.grammar-explanation').first().evaluate(el=>el.open=true);
    await page.locator('[data-pref="voice"][data-value="female"]').click();
    const position=await page.evaluate(()=>scrollY);
    await page.locator('[data-pref="voice"][data-value="male"]').click();
    assert(await page.locator('#more-settings').isVisible());
    assert(await page.locator('.grammar-explanation').first().evaluate(el=>el.open));
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.value),'male');
    assert(Math.abs(await page.evaluate(()=>scrollY)-position)<2);
    assert((await page.locator('#settings-state').innerText()).includes('男性'));
    for(const key of ['py','jp']) await setPref(page,key,'false');
    assert.equal(await page.locator('.sentence rt:visible').count(),0);
    assert.equal(await page.locator('.sentence .jp:visible').count(),0);
    assert.equal(await page.locator('.grammar-goal:visible').count(),2);
    await page.locator('.more-settings').click();
    assert(await page.locator('#more-settings').isHidden());
    await page.locator('[data-action="grammar-jump"][data-section="1"]').click();
    assert.equal(await page.evaluate(()=>document.activeElement.id),'grammar-title-1');
    // The heading must stop below the bar with the tabs, which stays on screen.
    const bar=await page.locator('.lesson-actions').boundingBox();
    assert((await page.locator('#grammar-title-1').boundingBox()).y>=bar.y+bar.height);
    assert.equal(await page.locator('.tab.active').getAttribute('href'),'#lesson/12/grammar');
    report.checks.grammarExperience={visibleGuides:25,sectionQueues:ranges,sectionClips:clips,wholeSectionPlayback:true,repeatAtBoundary:true,keyboardTopicNavigation:true,topicChangeStopsAudio:true,mobileSettings:true,voiceChangePreservesReadingPosition:true,displaySettings:true};
    console.log('Student grammar flow, all 50 section queues and mobile settings PASS');
  } finally {await page.close();}
}
async function gachaExperience() {
  const page = await makePage({ viewport: { width: 360, height: 800 }, reducedMotion: 'reduce' });
  const saveKey = 'dorama-word-gacha-v1';
  const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), saveKey);
  try {
    await route(page, 8, 'words');
    await setPref(page, 'voice', 'male');
    assert.match(await page.getByRole('link', { name: 'もじバトル' }).getAttribute('href'), /game\/index\.html\?lesson=8&voice=male$/);
    await page.getByRole('link', { name: '単語ガチャ' }).click();
    // On the live site the list of lessons is filled in a moment after the page opens.
    await page.waitForFunction(() => document.querySelector('#lesson-select')?.options.length > 1);
    assert.equal(await page.locator('#lesson-select').inputValue(), '8');
    assert.equal(await page.locator('#voice-select').inputValue(), 'male');
    assert.equal(await page.locator('#coin-count').innerText(), '3 コイン');
    assert.equal(await page.locator('#lesson-select option').count(), 14);
    const words = await page.evaluate(() => DRAMA_COURSE.find(lesson => lesson.id === 8).words);
    const wordByText = Object.fromEntries(words.map(word => [word.ch, word]));
    const draw = page.locator('#draw-button');
    const reveal = page.locator('#draw-word');
    const newCards = new Set();
    for (let i = 0; i < 3; i++) {
      // The machine drops a capsule; opening it shows the word.
      await draw.click();
      await page.locator('#open-capsule').click();
      await page.waitForFunction(() => document.querySelector('#machine').dataset.phase === 'idle');
      const hanzi = await reveal.innerText();
      assert(wordByText[hanzi], `Wrong lesson: ${hanzi}`);
      assert(!newCards.has(hanzi), `Duplicate draw: ${hanzi}`);
      newCards.add(hanzi);
    }
    assert(await draw.isDisabled());
    assert.equal(await page.locator('#coin-count').innerText(), '0 コイン');
    const picked = wordByText[await reveal.innerText()];
    for (const voice of ['male', 'female']) {
      await page.locator('#voice-select').selectOption(voice);
      await page.getByRole('button', { name: /発音を聞く/ }).click();
      const path = await page.evaluate(({ id, voice }) => DRAMA_VOICE_DATA.entries[id][voice].audio, { id: picked.id, voice });
      await page.waitForFunction(path => window.__checkedAudio.src.includes(path) && window.__checkedAudio.currentTime > 0.02, path);
    }
    await page.reload();
    assert.equal(await reveal.innerText(), picked.ch);
    assert.equal((await saved()).owned.length, 3);
    await page.getByRole('button', { name: '図鑑', exact: true }).click();
    assert.equal(await page.getByRole('button').and(page.locator('.collection-card')).count(), 3);
    await page.locator('button.collection-card').first().click();
    assert(await page.getByRole('dialog').isVisible());
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('dialog').count(), 0);

    await page.getByRole('button', { name: 'ガチャ', exact: true }).click();
    await page.locator('#to-review').click();
    const quizWord = wordByText[await page.locator('.question-word').innerText()];
    assert(newCards.has(quizWord.ch));
    await page.locator('.answer').filter({ hasNotText: quizWord.jp }).first().click();
    assert.equal((await saved()).coins, 0);
    assert.equal((await saved()).review[quizWord.id].retry, true);
    assert(await page.locator('#answer-feedback').isVisible());
    await page.getByRole('button', { name: '次の問題' }).click();
    const correct = wordByText[await page.locator('.question-word').innerText()];
    assert.notEqual(correct.id, quizWord.id);
    await page.getByRole('button', { name: correct.jp, exact: true }).click();
    assert.equal((await saved()).coins, 1);
    await page.getByRole('button', { name: '聞き取り', exact: true }).click();
    await page.getByRole('button', { name: /問題を聞く/ }).click();
    await page.waitForFunction(() => window.__checkedAudio.currentTime > 0.02);
    const audioWord = await page.evaluate(() => DRAMA_COURSE.find(lesson => lesson.id === 8).words.find(word =>
      window.__checkedAudio.src.includes(DRAMA_VOICE_DATA.entries[word.id].female.audio)).ch);
    await page.getByRole('button', { name: audioWord, exact: true }).click();
    assert.equal((await saved()).coins, 2);

    // A new lesson remains playable with zero coins and an empty collection.
    await page.evaluate(key => localStorage.setItem(key, JSON.stringify({ coins: 0, owned: [] })), saveKey);
    await page.goto(base + 'hanzi-gacha/index.html?lesson=1');
    await page.locator('#to-review').click();
    const freshGloss = await page.evaluate(() => DRAMA_COURSE[0].words.find(word => word.ch === document.querySelector('.question-word').textContent).jp);
    await page.getByRole('button', { name: freshGloss, exact: true }).click();
    assert.equal((await saved()).coins, 1);

    // Draw every card once in each lesson, including the final card and zero remaining.
    await page.evaluate(key => localStorage.setItem(key, JSON.stringify({ coins: 114, owned: [] })), saveKey);
    await page.reload();
    const lessonSizes = await page.evaluate(() => DRAMA_COURSE.map(lesson => lesson.words.length));
    for (const [index, size] of lessonSizes.entries()) {
      await page.locator('#lesson-select').selectOption(String(index + 1));
      await page.evaluate(async size => {
        const until = async phase => { while (document.querySelector('#machine').dataset.phase !== phase) await new Promise(done => setTimeout(done, 5)); };
        for (let n = 0; n < size; n++) {
          document.querySelector('#draw-button').click(); await until('ready');
          document.querySelector('#open-capsule').click(); await until('idle');
        }
      }, size);
      assert(await draw.isDisabled());
      assert.match(await draw.innerText(), /コンプリート/);
    }
    assert.equal((await saved()).owned.length, 114);
    assert.equal((await saved()).coins, 0);
    for (const width of [320, 360, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 820 });
      for (const view of ['draw', 'collection', 'review']) {
        await page.locator(`[data-view="${view}"]`).click();
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}/${view} overflows`);
      }
    }
    await page.locator('#back-link').click();
    assert.match(page.url(), /#lesson\/14\/words$/);
    report.checks.gachaExperience = { cards: 114, lessons: 14, views: 3, viewportWidths: 5, voices: 2, meaningAndListening: true, noDuplicates: true, reload: true, noCoinRecovery: true, lessonLinks: true };
    console.log('Dorama gacha PASS: 114 cards across 14 lessons, both voices and quiz modes');
  } finally { await page.close(); }
}

async function homeAndFirstScreen() {
  const progressKey='drama-progress-v1';
  const page=await makePage({viewport:{width:390,height:844}});
  try {
    // First visit: the lesson list, with nothing to resume.
    await page.goto(base);
    await page.locator('.home-lesson').nth(13).waitFor();
    assert.equal(await page.locator('.home-lesson').count(),14);
    assert.equal(await page.locator('.home-resume').count(),0);
    await page.locator('.home-lesson').last().scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>[...document.querySelectorAll('.home img')].every(img=>img.complete && img.naturalWidth>0));
    const listScroll=await page.evaluate(()=>scrollY);
    assert(listScroll>0);
    // Opening a lesson is enough to be able to resume it; the browser's Back returns to the same place in the list.
    await page.locator('.home-lesson[href="#lesson/11/reading"]').click();
    await page.locator('.tab[href="#lesson/11/words"]').click();
    await page.waitForURL('**/#lesson/11/words');
    await page.goBack();await page.locator('.tab.active[href="#lesson/11/reading"]').waitFor();
    await page.goBack();await page.locator('.home-resume').waitFor();
    assert(Math.abs(await page.evaluate(()=>scrollY)-listScroll)<120);
    assert.equal(await page.locator('.home-resume').getAttribute('href'),'#lesson/11/reading');
    // Records saved by the earlier version of the site keep working.
    await page.evaluate(key=>localStorage.setItem(key,JSON.stringify({lastLesson:9,lastView:'words',counts:{'drama-9-r-1':2,'drama-9-w-1':3}})),progressKey);
    await page.goto('about:blank');await page.goto(base);
    assert.equal(await page.locator('.home-resume').getAttribute('href'),'#lesson/9/words');
    const total=await page.evaluate(()=>DRAMA_COURSE[8].reading.length+DRAMA_COURSE[8].words.length);
    assert.equal(await page.locator('.home-lesson[href="#lesson/9/reading"] .lesson-prog').innerText(),`2/${total}`);
    await page.locator('.home-resume').click();await page.waitForURL('**/#lesson/9/words');
    assert.equal(await page.locator('[data-listen-id="drama-9-w-1"]').innerText(),'★ 3回');
    // Links and bookmarks that name a lesson open that lesson, not the list.
    await page.goto('about:blank');await page.goto(base+'index.html#lesson/7/grammar');
    await page.locator('.tab.active[href="#lesson/7/grammar"]').waitFor();
    assert.equal(await page.locator('.home').count(),0);
    // The first line and the first words are on the first screen, and the tabs stay when scrolling.
    for(const [width,height] of [[390,844],[375,667],[820,1180],[1366,768]]) {
      await page.setViewportSize({width,height});
      for(let id=1;id<=14;id++) {
        await route(page,id);
        const line=await page.locator('.sentence .cn').first().boundingBox();
        assert(line.y+30<height,`first line of lesson ${id} is below ${width}x${height}`);
        assert.equal(await page.locator('.dv-poster').isVisible(),true);
        await route(page,id,'words');
        const visible=await page.evaluate(()=>[...document.querySelectorAll('.sentence')].filter(row=>row.getBoundingClientRect().bottom<=innerHeight).length);
        assert(visible>=Math.min(3,await page.locator('.sentence').count()),`only ${visible} words of lesson ${id} at ${width}x${height}`);
        await page.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));
        const tab=await page.locator('.tab[href$="/grammar"]').boundingBox();
        assert(tab.y>=0 && tab.y+tab.height<height/2,`tabs left the screen in lesson ${id} at ${width}x${height}`);
        for(const name of ['もじバトル','単語ガチャ']) assert(await page.getByRole('link',{name}).isVisible());
      }
    }
    // Picture → video; the folded practice and the two-role practice both open.
    await page.setViewportSize({width:390,height:844});
    await route(page,2);
    assert.equal(await page.locator('[data-v="practice"]').isVisible(),false);
    await page.locator('.dv-poster').click();
    await page.waitForFunction(()=>{const v=document.querySelector('.dv video');return v.currentTime>0.1 && !v.paused && !v.muted;});
    assert.equal(await page.locator('.dv-poster').isVisible(),false);
    await page.locator('.dv-more > summary').click();
    await page.locator('[data-v="practice"]').click();
    assert(await page.locator('[data-v="listen"]').isVisible());
    await page.locator('[data-v="watch"]').click();
    assert.equal(await page.locator('[data-v="listen"]').isVisible(),false);
    await page.locator('.rp-entry').click();
    assert(await page.locator('.rp-dialog').evaluate(el=>el.open));
    await page.locator('.rp-dialog [data-rp="close"]').click();
    // Text video (字幕動画): folded switch, no autoplay/preload, blocks practice & resume, size/Wi-Fi hint, and mobile fit.
    const rpKey='dorama-roleplay-v1:5';
    await page.evaluate(key=>localStorage.setItem(key,JSON.stringify({lesson:5,idx:2,total:DRAMA_LESSON_VIDEO[5].turns.length,when:Date.now()})),rpKey);
    try {
      await route(page,5);
      assert.equal(await page.locator('[data-v="resume-box"]').isVisible(),true);
      assert((await page.locator('.dv-more > summary').innerText()).includes('字幕動画'));
      await page.locator('.dv-more > summary').click();
      await page.locator('[data-v="practice"]').click();
      assert.equal(await page.locator('[data-v="panel"]').isVisible(),true);
      assert.equal(await page.locator('[data-v="resume-box"]').isVisible(),true);
      await page.locator('[data-v="kind-text"]').click();
      assert.equal(await page.locator('[data-v="kind-text"]').getAttribute('aria-pressed'),'true');
      assert.equal(await page.locator('[data-v="kind-anim"]').getAttribute('aria-pressed'),'false');
      const textState=await page.evaluate(()=>{const v=document.querySelector('.dv video');return {src:v.src,preload:v.preload,paused:v.paused,label:v.getAttribute('aria-label')||''};});
      assert(textState.src.includes('media/text-video/05.mp4'),`unexpected text src: ${textState.src}`);
      assert.equal(textState.preload,'none');
      assert.equal(textState.paused,true);
      assert(textState.label.includes('字幕動画'),`unexpected text video label: ${textState.label}`);
      assert.equal(await page.locator('.dv-poster').isVisible(),true);
      assert.equal(await page.locator('[data-v="poster-label"]').innerText(),'字幕動画を見る');
      assert.equal(await page.locator('[data-v="mode-switch"]').isVisible(),false);
      assert.equal(await page.locator('[data-v="panel"]').isVisible(),false);
      assert.equal(await page.locator('[data-v="resume-box"]').isVisible(),false);
      const l5Size=await page.locator('[data-v="text-size"]').innerText();
      assert.equal(await page.locator('[data-v="text-size"]').isVisible(),true);
      assert(l5Size.includes('14.9 MB') && l5Size.includes('Wi-Fi'),`unexpected L5 text-size: ${l5Size}`);
      await page.locator('.dv-poster').click();
      await page.waitForFunction(()=>{const v=document.querySelector('.dv video');return v.currentTime>0.1 && !v.paused && !v.muted;});
      assert.equal(await page.locator('.dv-poster').isVisible(),false);
      await page.locator('[data-v="kind-anim"]').click();
      const animState=await page.evaluate(()=>{const v=document.querySelector('.dv video');return {src:v.src,preload:v.preload,paused:v.paused};});
      assert.equal(animState.paused,true);
      assert(animState.src.includes('media/lesson/05.mp4'),`unexpected anim src: ${animState.src}`);
      assert.equal(animState.preload,'none');
      assert.equal(await page.locator('.dv-poster').isVisible(),true);
      assert.equal(await page.locator('[data-v="poster-label"]').innerText(),'アニメを見る');
      assert.equal(await page.locator('[data-v="text-size"]').isVisible(),false);
      assert.equal(await page.locator('[data-v="mode-switch"]').isVisible(),true);
    } finally {
      await page.evaluate(key=>localStorage.removeItem(key),rpKey);
    }
    await route(page,1);
    await page.locator('.dv-more > summary').click();
    await page.locator('[data-v="kind-text"]').click();
    assert.equal(await page.locator('[data-v="text-size"]').isVisible(),true);
    const l1Size=await page.locator('[data-v="text-size"]').innerText();
    assert(l1Size.includes('1.6 MB') && !l1Size.includes('Wi-Fi'),`unexpected L1 text-size: ${l1Size}`);
    await route(page,5);
    await page.locator('.dv-more > summary').click();
    for(const [width,height] of [[320,568],[360,740]]) {
      await page.setViewportSize({width,height});
      for(const kind of ['anim','text']) {
        await page.locator(`[data-v="kind-${kind}"]`).click();
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),`text-video overflow at ${width}x${height} ${kind}`);
        for(const btn of ['kind-anim','kind-text']) {
          const box=await page.locator(`[data-v="${btn}"]`).boundingBox();
          assert(box && box.height>=44,`${btn} height ${box?.height} < 44 at ${width}x${height} ${kind}`);
        }
      }
    }
    report.checks.home={firstVisit:true,resume:true,earlierRecordsKept:true,lessonLinksOpenLesson:true,backKeepsPlace:true,firstScreen:'14 lessons × 4 sizes',stickyTabs:true,videoPicture:true,foldedPractice:true,textVideo:true};
    console.log('Lesson list, resume, first screens, sticky tabs and video picture PASS');
  } finally {await page.close();}
}

// 点读: tapping a word reads the word, tapping the rest of the line reads the line, on every tab.
async function tapToHear() {
  const page=await makePage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  try {
    await page.addInitScript(()=>{
      const play=HTMLMediaElement.prototype.play;
      window.__plays=[];
      HTMLMediaElement.prototype.play=function(){window.__plays.push(this.getAttribute('src'));return play.call(this);};
    });
    const total={words:0,lines:0,explained:0,links:0,quotes:0};
    for(let id=1;id<=14;id++) for(const view of ['reading','words','grammar']) for(const voice of view==='reading'?['characters']:['female','male']) {
      await route(page,id,view);
      if(voice!=='characters') await setPref(page,'voice',voice);
      if(view==='grammar') await page.locator('.grammar-explanation').evaluateAll(all=>all.forEach(item=>item.open=true));
      const result=await page.evaluate(({id,view})=>{
        const items=DRAMA.itemsFor(DRAMA_COURSE.find(l=>l.id===id),view), bad=[], n={words:0,lines:0,explained:0,links:0,quotes:0};
        const voice=view==='reading'?null:document.querySelector('[data-pref="voice"][aria-pressed="true"]').dataset.value;
        const say=(key,who)=>{const e=DRAMA.wordSound(key,who);return e && e.audio+'?v='+e.audioVersion;};
        const tap=el=>{window.__plays.length=0;el.click();return window.__plays.slice();};
        const lit=()=>[...document.querySelectorAll('.current-word')];
        const lineSound=item=>{const e=DRAMA.audioEntry(item,voice||undefined);return e.audio+'?v='+e.audioVersion;};
        document.querySelectorAll('.sentence').forEach((row,index)=>{
          const item=items[index], entry=DRAMA.audioEntry(item,voice||undefined), who=voice||Object.keys(DRAMA_VOICE_DATA.entries[item.id])[0];
          const words=[...row.querySelectorAll('.reading-word')], real=entry.words.filter(w=>!w.punctuation);
          if(words.length!==real.length) bad.push(item.id+' words');
          if(view==='words' || real.length===1) { if(row.querySelector('[role="button"]')) bad.push(item.id+' split'); }
          else if(words.filter(w=>w.tabIndex===0).length!==1) bad.push(item.id+' tab stops');
          words.forEach((el,i)=>{
            const got=tap(el.querySelector('.hanzi')), whole=view==='words' || real.length===1;
            const want=whole?lineSound(item):say(real[i].text+'|'+real[i].chars.map(c=>c.py.toLowerCase()).join(' '),who);
            if(got.length!==1 || got[0]!==want) bad.push(item.id+' '+real[i].text+' '+got);
            if(!whole && (lit().length!==1 || lit()[0]!==el || !document.querySelector('#player').hidden)) bad.push(item.id+' '+real[i].text+' lit');
            n.words++;
          });
          for(const spot of [row, row.querySelector('.jp'), row.querySelector('.reading-punctuation')].filter(Boolean)) {
            const got=tap(spot);
            if(got.length!==1 || got[0]!==lineSound(item) || !row.classList.contains('is-playing')) bad.push(item.id+' line '+got);
            n.lines++;
          }
          if(tap(row.querySelector('.pron-panel')).length) bad.push(item.id+' tips panel plays');
        });
        document.querySelectorAll('.grammar-source .tap-line').forEach(line=>{
          const item=items.find(x=>x.id===line.dataset.line), all=[...line.querySelectorAll('.tap-word')];
          all.forEach(el=>{
            const got=tap(el), real=DRAMA.audioEntry(item,voice).words.filter(w=>!w.punctuation), w=real[Number(el.dataset.word)];
            const want=all.length===1?lineSound(item):el.dataset.say?say(el.dataset.say,voice):say(w.text+'|'+w.chars.map(c=>c.py.toLowerCase()).join(' '),voice);
            if(got.length!==1 || got[0]!==want) bad.push(line.dataset.line+' explanation '+el.textContent+' '+got);
            n.explained++;
          });
          const got=tap(line), active=[...document.querySelectorAll('.is-playing')];
          if(got.length!==1 || got[0]!==lineSound(item) || active.length!==1 || active[0]!==line) bad.push(line.dataset.line+' explanation line');
          if(!document.querySelector('[data-action="player-next"]').disabled) bad.push(line.dataset.line+' next');
          n.explained++;
        });
        document.querySelectorAll('.tap-word[data-say]').forEach(el=>{
          if(el.closest('.tap-line')) return;
          const key=el.dataset.say, got=tap(el);
          const want=key.startsWith('drama-')?DRAMA_VOICE_DATA.entries[key][voice].audio+'?v='+DRAMA_VOICE_DATA.entries[key][voice].audioVersion:say(key,voice);
          if(got.length!==1 || got[0]!==want || lit()[0]!==el) bad.push('hint '+key+' '+got);
          n.quotes++;
        });
        document.querySelectorAll('.point-link').forEach(a=>{ if(!DRAMA_COURSE[id-1].grammar[Number(a.hash.split('/')[3])-1]) bad.push('link '+a.hash); n.links++; });
        if(document.querySelector('.tap-word:not([data-say]):not([data-word])')) bad.push('dead word');
        document.querySelector('[data-action="player-close"]')?.click();
        return {bad,n};
      },{id,view});
      assert.deepEqual(result.bad,[],`lesson ${id} ${view} ${voice}`);
      for(const key in total) total[key]+=result.n[key];
    }
    // Every link from the text goes to its explanation, and the way back leads to the same line.
    let trips=0;
    for(let id=2;id<=14;id++) {
      await route(page,id);
      const hrefs=await page.locator('.point-link').evaluateAll(all=>all.map(a=>a.getAttribute('href')));
      for(const [i,href] of hrefs.entries()) {
        const [,,,section,from]=href.split('/');
        await page.locator('.point-link').nth(i).tap();
        await page.waitForURL('**/'+href);
        await page.waitForFunction(id=>document.activeElement.id===id,`grammar-title-${section-1}`);
        const back=page.locator('.back-to-text');
        assert.equal(await back.count(),2);
        const box=await back.first().boundingBox(), bar=await page.locator('.lesson-actions').boundingBox();
        assert(box.y>=bar.y+bar.height-1 && box.y<400,'way back is not on the screen '+href);
        await back.first().tap();
        await page.waitForURL(`**/#lesson/${id}/reading/${from}`);
        await page.locator('.sentence.is-back').waitFor();
        const row=await page.locator(`.sentence.is-back[data-segment="${from-1}"]`).boundingBox();
        assert(row.y+row.height>120 && row.y<700,'line is not on the screen '+href);
        trips++;
      }
    }
    // Real taps: the word sounds to its end, a sentence stops it, and the other way round.
    await route(page,4);
    await page.evaluate(()=>{window.__plays.length=0;});
    const word=page.locator('.sentence').first().locator('.reading-word').nth(2);
    await word.tap();
    await page.waitForFunction(()=>document.querySelector('.current-word'));
    await page.waitForFunction(()=>!document.querySelector('.current-word'),null,{timeout:4000});
    await page.locator('.sentence .jp').first().tap();
    await page.waitForFunction(()=>window.__checkedAudio.currentTime>0.05 && !window.__checkedAudio.paused);
    await word.tap();
    assert(await page.evaluate(()=>window.__checkedAudio.paused && document.querySelector('#player').hidden));
    assert.equal(await page.evaluate(()=>window.__plays.length),3);
    // Keyboard: one stop per line, arrows move, Enter and Space read.
    await word.focus();
    await page.evaluate(()=>{const row=document.querySelector('.sentence');row.querySelector('[tabindex="0"]').focus();window.__plays.length=0;});
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.word),'1');
    await page.keyboard.press('Enter');await page.keyboard.press('Space');
    assert.equal(await page.evaluate(()=>window.__plays.length),2);
    // A file that cannot be loaded gives a message, and the page keeps working.
    await page.route('**/audio/**',route=>route.abort());
    await route(page,6);
    await page.locator('.sentence').first().locator('.reading-word').nth(3).tap();
    await page.waitForFunction(()=>document.querySelector('#status').textContent===DRAMA_CONFIG.text.msgLoadFailed);
    assert.equal(await page.locator('.current-word').count(),0);
    await page.unroute('**/audio/**');
    report.checks.tapToHear={...total,pointLinks:trips,keyboard:true,wordAndSentenceNeverOverlap:true};
    console.log('Tap to hear PASS '+JSON.stringify(report.checks.tapToHear));
  } finally {await page.close();}
}

// 役で会話する with recording, and まねして言う. Chromium supplies a pretend microphone that beeps once a second.
async function speakingPractice() {
  const url=new URL(base), context=await browser.newContext({viewport:{width:390,height:844},permissions:['microphone']});
  const watch=async page=>{
    page.setDefaultTimeout(20000);
    page.on('pageerror',error=>errors.push(error.message));
    page.on('request',request=>{ if(request.method()!=='GET' || !/^(blob:|data:)/.test(request.url()) && new URL(request.url()).origin!==url.origin) sent.push(request.method()+' '+request.url()); });
    await page.addInitScript(()=>{
      window.__mics=0;window.__made=new Set();window.__heard=[];
      const media=navigator.mediaDevices, get=media?.getUserMedia?.bind(media);
      if(get) media.getUserMedia=async c=>{const s=await get(c);window.__mics++;s.getTracks().forEach(t=>{const stop=t.stop.bind(t);let off=false;t.stop=()=>{if(!off){off=true;window.__mics--;}stop();};});return s;};
      const make=URL.createObjectURL, drop=URL.revokeObjectURL;
      URL.createObjectURL=b=>{const u=make.call(URL,b);window.__made.add(u);return u;};
      URL.revokeObjectURL=u=>{window.__made.delete(u);drop.call(URL,u);};
      const play=HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play=function(){ if(this.tagName==='AUDIO' && this.closest('.rp-dialog')) {window.__heard.push(this.src.startsWith('blob:')?'mine':'model');this.playbackRate=3;} return play.call(this); };
    });
  };
  const sent=[], page=await context.newPage();
  let turns=0, lines=0;
  const at=(name,p=page)=>p.locator(`.rp-dialog [data-rp="${name}"]`);
  const waitPhase=(name,p=page)=>p.waitForFunction(n=>document.querySelector('.rp-dialog').dataset.phase===n,name,{timeout:40000});
  const fitsOn=async(where,p=page)=>assert(await p.locator('.rp-dialog').evaluate(d=>d.scrollWidth<=d.clientWidth && [...d.querySelectorAll('button')].filter(b=>b.offsetParent).every(b=>b.offsetHeight>=44 && b.scrollWidth<=b.clientWidth+1)),'layout '+where);
  const recordOn=async(ms=1300,p=page)=>{
    await at('mic',p).click();
    await p.locator('.rp-dialog .rp-mic.is-live').waitFor();
    assert(await at('back',p).isDisabled());
    await p.waitForTimeout(ms);
    await at('mic',p).click();
  };
  const phase=waitPhase, fits=fitsOn, record=recordOn;
  try {
    await watch(page);
    // Independent lessons use separate pages so this check stays fast.
    const oneLesson=async(id,page)=>{
      const at=name=>page.locator(`.rp-dialog [data-rp="${name}"]`), phase=name=>waitPhase(name,page), fits=where=>fitsOn(where,page), record=()=>recordOn(1300,page);
      await route(page,id);
      assert.equal(await page.locator('.rp-entry').count(),1);
      await page.locator('.rp-entry').click();
      // One sentence at a time: hear, record, compare. Every lesson shows every line; two are recorded.
      await at('start-copy').click();
      const all=await page.evaluate(id=>DRAMA_LESSON_VIDEO[id].turns.flatMap(t=>t.lines.map(l=>l.ch)),id);
      for(const [i,ch] of all.entries()) {
        await page.waitForFunction(n=>document.querySelector('.rp-dialog [data-rp="count"]').textContent===n,`${i+1} / ${all.length}`);
        assert.equal(await at('line-ch').innerText(),ch);
        if(i===0) await page.locator('.rp-line .rp-now').first().waitFor();
        if(i<2) {
          await fits(`copy ${id}`);
          await page.evaluate(()=>{window.__heard.length=0;});
          await record();
          await page.waitForFunction(()=>window.__heard.join()==='model,mine');
          assert(await at('line-mine').isVisible() && await at('line-both').isVisible());
          assert.equal(await page.evaluate(()=>window.__mics),0,'microphone left on');
        }
        lines++;
        await at('line-next').click();
      }
      await phase('done');
      assert.equal(await page.locator('.rp-row').count(),all.length);
      assert.equal(await page.locator('.rp-row [data-say="mine"]').count(),Math.min(2,all.length));
      await fits(`copy end ${id}`);
      await at('back').click();
      assert.equal(await page.evaluate(()=>window.__made.size),0,'recordings kept after leaving');
      // Take a role: first line recorded, the others said without recording; then hear the whole talk.
      const roles=await page.locator('.rp-dialog [data-rp="pick"] > .rp-role').count();
      assert.equal(roles,2);
      const role=page.locator('.rp-dialog [data-rp="pick"] > .rp-role').nth(id%2);
      await role.click();
      await phase('own');
      assert.equal(await at('ch').isVisible(),false);
      await fits(`own ${id}`);
      await record();
      turns++;
      for(;;) {
        await page.waitForFunction(()=>/^(own|done)$/.test(document.querySelector('.rp-dialog').dataset.phase) && !document.querySelector('.rp-dialog .rp-mic').disabled,null,{timeout:40000});
        if(await page.locator('.rp-dialog').getAttribute('data-phase')==='done') break;
        await at('next').click();
      }
      assert.equal(await page.locator('.rp-row [data-say="mine"]').count(),1);
      await fits(`role end ${id}`);
      await at('back').click();
      await at('close').click();
      assert.equal(await page.evaluate(()=>window.__made.size+window.__mics),0);
    };
    await Promise.all([0,1,2,3].map(async worker=>{
      const own=await context.newPage();
      await watch(own);
      for(let id=worker+1;id<=14;id+=4) await oneLesson(id,own);
      await own.close();
    }));
    // The whole talk with the student's own voice, and recording one line again.
    await route(page,10);
    await page.locator('.rp-entry').click();
    await page.locator('.rp-dialog [data-rp="yuko"]').click();
    await phase('own'); await record();
    await page.waitForFunction(()=>document.querySelector('.rp-dialog').dataset.phase==='own' && document.querySelector('.rp-dialog [data-rp="count"]').textContent==='2 / 2',null,{timeout:40000});
    await record(); await phase('done');
    await page.evaluate(()=>{window.__heard.length=0;window.__seen=[];new MutationObserver(()=>{const t=document.querySelector('.rp-dialog [data-rp="status"]').textContent;if(window.__seen.at(-1)!==t)window.__seen.push(t);}).observe(document.querySelector('.rp-dialog [data-rp="status"]'),{childList:true,characterData:true,subtree:true});});
    await at('whole').click();
    await page.waitForFunction(()=>window.__seen.at(-1)==='おつかれさまでした！',null,{timeout:60000});
    assert.deepEqual(await page.evaluate(()=>window.__seen),['優子（あなた）','店員','優子（あなた）','店員','おつかれさまでした！']);
    assert.deepEqual(await page.evaluate(()=>window.__heard),['mine','mine']);
    await page.locator('.rp-row [data-say="redo"]').first().click();
    await phase('own'); assert(await at('ch').isVisible()); assert.equal(await at('next').isVisible(),false);
    await record(); await phase('done');
    assert.equal(await page.evaluate(()=>window.__made.size),2);
    await page.locator('.rp-row [data-say="redo"]').last().click(); await at('return').click(); await phase('done');
    // Closing in the middle of a recording switches the microphone off.
    await at('repeat').click(); await phase('own');
    await at('mic').click(); await page.locator('.rp-dialog .rp-mic.is-live').waitFor();
    await at('close').click();
    assert.equal(await page.evaluate(()=>window.__made.size+window.__mics),0,'close leaves something on');
    for(const [width,height] of [[320,640],[375,667],[844,390],[1366,768]]) {
      await page.setViewportSize({width,height});
      await page.locator('.rp-entry').click(); await fits(`pick ${width}`);
      await at('start-copy').click(); await phase('copy'); await fits(`copy ${width}`);
      await at('back').click(); await at('close').click();
    }
    assert.deepEqual(sent,[],'nothing leaves the page');
  } finally {await context.close();}
  // Refused, and no microphone support at all: a message in Japanese, and the practice still works to the end.
  for(const kind of ['refused','unsupported']) {
    const other=await browser.newContext({viewport:{width:390,height:844},permissions:[]}), page=await other.newPage();
    try {
      await watch(page);
      await page.addInitScript(kind=>{
        if(kind==='refused') navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('','NotAllowedError');};
        else delete window.MediaRecorder;
      },kind);
      await route(page,2);
      await page.locator('.rp-entry').click();
      if(kind==='unsupported') assert((await page.locator('.rp-note').innerText()).includes('録音できません'));
      await page.locator('.rp-dialog [data-rp="yuko"]').click(); await phase('own',page);
      if(kind==='refused') {
        await at('mic',page).click(); await at('micnote',page).filter({hasText:'許可されていません'}).waitFor();
        assert(await at('mic',page).isEnabled());
      } else assert.equal(await at('mic',page).isVisible(),false);
      await at('next',page).click();
      await page.waitForFunction(()=>document.querySelector('.rp-dialog').dataset.phase==='own' && document.querySelector('.rp-dialog [data-rp="count"]').textContent==='2 / 2',null,{timeout:40000});
      await at('next',page).click(); await phase('done',page);
      assert.equal(await at('whole',page).isVisible(),false); assert.equal(await at('review',page).isVisible(),false);
      await at('back',page).click(); await at('start-copy',page).click();
      for(let i=0;i<4;i++) await at('line-next',page).click();
      await phase('done',page);
    } finally {await other.close();}
  }
  report.checks.speaking={lessons:14,linesShown:lines,roleTurnsRecorded:turns,wholeTalk:true,recordAgain:true,recordingsDropped:true,microphoneOff:true,nothingSent:true,refused:true,unsupported:true};
  console.log('Speaking practice PASS');
}

// Motion (motion.js): the list picture opens into the lesson's cover from its own place and goes back, the line and the
// white base end exactly on the chosen item, a pressed button returns to its size, and "less motion" turns all of it off.
async function motionEffects() {
  const page=await makePage({viewport:{width:390,height:844}});
  try {
    const near=(a,b,what)=>a.forEach((v,i)=>assert(Math.abs(v-b[i])<=1,`${what}: ${a} / ${b}`));
    const rect=selector=>page.locator(selector).first().evaluate(el=>{const r=el.getBoundingClientRect();return [r.left,r.top,r.width,r.height];});
    const landed=()=>page.waitForFunction(()=>!document.querySelector('.motion-picture'),null,{timeout:6000});
    await page.goto(base);
    await page.locator('.home-lesson').nth(13).waitFor();
    for(const id of [1,5,11,14]) {
      const card=`.home-lesson[href="#lesson/${id}/reading"]`;
      await page.locator(card).scrollIntoViewIfNeeded();
      await page.evaluate(card=>document.querySelector(card+' img').decode(),card);
      const place=await page.evaluate(()=>scrollY), small=await rect(card+' img');
      // Click and hold the picture at its first moment, all inside the page, so that nothing moves in between.
      const start=await page.evaluate(card=>new Promise((done,fail)=>{
        document.querySelector(card).click();
        let tries=0;
        (function look(){
          const el=document.querySelector('.motion-picture');
          if(!el) return tries++<120 ? requestAnimationFrame(look) : fail(new Error('no picture for '+card));
          const move=el.getAnimations()[0]; move.pause(); move.currentTime=0;
          const r=el.getBoundingClientRect(), scale=r.height/el.offsetHeight, cut=parseFloat(getComputedStyle(el).clipPath.split(' ')[1])*scale;
          move.play();
          done([r.left+cut,r.top,r.width-2*cut,r.height]);
        })();
      }),card);
      near(start,small,`lesson ${id} does not open from its picture`);
      await page.locator(`.tab.active[href="#lesson/${id}/reading"]`).waitFor();
      await landed();
      assert.equal(await page.locator('.dv-poster-play').evaluate(el=>getComputedStyle(el).opacity),'1');
      await page.locator('.back-home').click();
      await page.locator('.home').waitFor(); await landed();
      assert(Math.abs(await page.evaluate(()=>scrollY)-place)<=1,`list moved after lesson ${id}`);
    }
    // Opening another page before the picture lands leaves nothing behind.
    await page.locator('.home-lesson[href="#lesson/14/reading"]').click();
    await page.evaluate(()=>{location.hash='#lesson/3/words';});
    await page.locator('.tab.active[href="#lesson/3/words"]').waitFor();
    assert.equal(await page.locator('.motion-picture').count(),0);
    const settled=()=>page.waitForFunction(()=>document.querySelectorAll('.tab-line,.seg-thumb').length && [...document.querySelectorAll('.tab-line,.seg-thumb')].every(el=>!el.getAnimations().length));
    for(const view of ['grammar','reading','words']) {
      await page.locator(`.tab[href="#lesson/3/${view}"]`).click();
      await page.locator(`.tab.active[href="#lesson/3/${view}"]`).waitFor(); await settled();
      assert.equal(await page.locator('.tab-line').count(),1);
      const [left,,width]=await rect('.tab-line'), tab=await rect('.tab.active');
      near([left,width],[tab[0],tab[2]],`line under ${view}`);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    for(const [key,value] of [['speed',0.65],['speed',1.5],['repeat',3],['voice','male'],['voice','female'],['speed',1]]) {
      await setPref(page,key,value); await settled();
      const spot=await page.locator(`.seg-option[data-pref="${key}"][data-value="${value}"]`).evaluate(el=>{
        const box=e=>{const r=e.getBoundingClientRect();return [r.left,r.width];};
        return {pressed:el.getAttribute('aria-pressed'),option:box(el),base:box(el.parentElement.querySelector('.seg-thumb'))};
      });
      assert.equal(spot.pressed,'true'); near(spot.base,spot.option,`white base ${key} ${value}`);
    }
    await route(page,3);
    const button=page.locator('.line-play').first(); await button.scrollIntoViewIfNeeded();
    const size=(await button.boundingBox()).width;
    // Wait for the state, not for a fixed time: with every suite running at once the machine draws few frames a second.
    await button.hover(); await page.mouse.down();
    await page.waitForFunction(size=>document.querySelector('.line-play').getBoundingClientRect().width<size-2,size);
    await page.mouse.up();
    await page.waitForFunction(()=>window.__checkedAudio.currentTime>0.03 && !window.__checkedAudio.paused);
    await page.waitForFunction(()=>!document.querySelector('.line-play').getAnimations().length);
    assert(Math.abs((await button.boundingBox()).width-size)<0.5,'button keeps another size');
    await closeAudio(page);
  } finally {await page.close();}
  // A lesson opened by its own link: the list picture comes late, and the flying picture waits on top of its place until then.
  const late=await makePage({viewport:{width:390,height:844}});
  try {
    let send; const asked=new Promise(done=>{send=done;});
    await late.route('**/media/home/11.webp',async r=>{await asked;await r.continue();});
    await route(late,11);
    await late.locator('.dv-poster img').evaluate(img=>img.decode());
    await late.locator('.back-home').click();
    await late.locator('.home-resume').waitFor();
    // The picture has arrived and is still there, although the list picture is not.
    await late.waitForFunction(()=>document.querySelector('.motion-picture')?.getAnimations()[0]?.playState==='finished');
    assert.equal(await late.locator('.home-resume img').evaluate(img=>img.naturalWidth),0);
    send();
    await late.waitForFunction(()=>!document.querySelector('.motion-picture'),null,{timeout:6000});
    assert(await late.locator('.home-resume img').evaluate(img=>img.complete && img.naturalWidth>0));
  } finally {await late.close();}
  const calm=await makePage({viewport:{width:390,height:844},reducedMotion:'reduce'});
  try {
    await calm.goto(base);
    await calm.evaluate(()=>{window.__pictures=0;new MutationObserver(list=>list.forEach(m=>m.addedNodes.forEach(n=>{if(n.className==='motion-picture')window.__pictures++;}))).observe(document.body,{childList:true});});
    await calm.locator('.home-lesson').first().click();
    await calm.locator('.tab.active[href="#lesson/1/reading"]').waitFor();
    await calm.locator('.back-home').click(); await calm.locator('.home').waitFor();
    assert.equal(await calm.evaluate(()=>window.__pictures+document.querySelectorAll('.tab-line,.seg-thumb,.has-motion').length),0);
  } finally {await calm.close();}
  report.checks.motion={opensFromItsPicture:[1,5,11,14],listPlaceKept:true,quickChangeLeavesNothing:true,waitsForLatePicture:true,lineAndBaseOnTarget:true,buttonReturns:true,reducedMotionOff:true};
  console.log('Motion effects PASS');
}

// 文法页的思维导图：每条录音在图里正好一次，点哪句读哪句（两种声音），字不重叠；遮住、打开、跳转、键盘、关掉拼音也都试。
async function grammarMaps() {
  const page=await makePage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  try {
    await page.addInitScript(()=>{
      const play=HTMLMediaElement.prototype.play;
      window.__plays=[];
      HTMLMediaElement.prototype.play=function(){window.__plays.push(this.getAttribute('src'));return play.call(this);};
    });
    let maps=0, sentences=0;
    for(let id=1;id<=14;id++) for(const voice of ['female','male']) {
      await route(page,id,'grammar'); await setPref(page,'voice',voice);
      const result=await page.evaluate(({id,voice})=>{
        const items=DRAMA.itemsFor(DRAMA_COURSE.find(l=>l.id===id),'grammar'), bad=[];
        const words=[...document.querySelectorAll('.gm-word')];
        if(words.map(w=>w.dataset.line).sort().join()!==items.map(i=>i.id).sort().join()) bad.push('recordings of lesson '+id);
        for(const word of words) {
          const entry=DRAMA.audioEntry(items.find(i=>i.id===word.dataset.line),voice);
          window.__plays.length=0;
          word.querySelector('.gm-hit').dispatchEvent(new MouseEvent('click',{bubbles:true}));
          const lit=[...document.querySelectorAll('.is-playing')];
          if(window.__plays.join()!==entry.audio+'?v='+entry.audioVersion || lit.length!==1 || lit[0]!==word) bad.push(word.dataset.line+' '+window.__plays);
        }
        const maps=[...document.querySelectorAll('.gm svg')];
        for(const map of maps) {
          const frame=map.parentElement.getBoundingClientRect();
          const boxes=[...map.querySelectorAll('text')].filter(t=>!t.closest('.gm-cover-box')).map(t=>({name:t.textContent,...t.getBoundingClientRect().toJSON()}));
          boxes.forEach((a,i)=>{
            if(a.left<frame.left+2 || a.right>frame.right-2) bad.push('outside '+a.name);
            for(const b of boxes.slice(i+1)) {
              const x=Math.min(a.right,b.right)-Math.max(a.left,b.left), y=Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top);
              if(x>2 && y>9) bad.push(`overlap ${a.name} / ${b.name}`);
            }
          });
        }
        return {maps:maps.length,jumps:document.querySelectorAll('.gm-jump').length,words:words.length,bad};
      },{id,voice});
      assert.deepEqual(result.bad,[]); assert.equal(result.jumps,result.maps);
      if(voice==='female') {maps+=result.maps; sentences+=result.words;}
    }
    assert.equal(maps,25); assert.equal(sentences,147);

    await route(page,2,'grammar');
    const words=page.locator('.gm-word'), cover=page.locator('.gm-cover');
    await page.locator('.gm-jump').tap();
    const title=await page.locator('.gm h4').boundingBox(), tabs=await page.locator('.lesson-actions').boundingBox();
    assert(title.y>=tabs.y+tabs.height && title.y<844/2,`map title at ${title.y}`);
    assert((await cover.boundingBox()).height>=44);
    await cover.tap();
    assert.equal(await page.locator('.gm-word.is-covered').count(),3); assert.equal(await cover.textContent(),'答えを見る');
    await words.nth(0).tap();
    assert.equal(await page.locator('.gm-word.is-covered').count(),2);
    await words.nth(1).focus(); await page.keyboard.press('Enter');
    assert.equal(await page.locator('.gm-word.is-covered').count(),1);
    assert(await words.nth(1).evaluate(el=>el.classList.contains('is-playing')));
    await cover.tap();
    assert.equal(await page.locator('.gm-word.is-covered').count(),0); assert.equal(await cover.textContent(),'中国語をかくす');
    await setPref(page,'py',false);
    assert.equal(await page.locator('.gm-py').first().evaluate(el=>getComputedStyle(el).visibility),'hidden');
    await setPref(page,'py',true);
    for(const width of [320,844,1440]) {
      await page.setViewportSize({width,height:740});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`map overflow at ${width}`);
    }
    report.checks.maps={maps,sentences,voices:2,coverAndReveal:true,jump:true,keyboard:true,followsPinyinSetting:true};
    console.log('Grammar maps PASS');
  } finally {await page.close();}
}

// 每课的復習：14 课 140 题像学生一样做一遍（单数题故意答错），再换到后面的日子，看哪些题会再出。
async function guideVideo() {
  for(const [width,height] of [[1366,768],[390,844],[320,640]]) {
    const page=await makePage({viewport:{width,height}});
    const asked=[];page.on('request',r=>{if(r.url().includes('guide.mp4')) asked.push(r.url());});
    try {
      await page.goto(base);
      const entry=page.locator('.home [data-guide-video]');await entry.waitFor();
      const box=await entry.boundingBox();
      assert(box.height>=44 && box.y+box.height<height,`guide video entry is not on the first screen at ${width}x${height}`);
      await entry.click();
      assert(await page.locator('.gv-dialog').evaluate(el=>el.open));
      const state=await page.locator('.gv-dialog').evaluate(el=>({wide:el.scrollWidth>el.clientWidth+1,page:document.documentElement.scrollWidth>innerWidth,
        small:[...el.querySelectorAll('button')].filter(b=>b.getBoundingClientRect().height<43.5||b.scrollWidth>b.clientWidth+1).length,credit:el.querySelector('.gv-credit').textContent}));
      assert.deepEqual([state.wide,state.page,state.small],[false,false,0]);
      assert(/VOICEVOX:雀松朱司.*VOICEVOX:春日部つむぎ/.test(state.credit));
      // Nothing is read or played before the student asks for it.
      assert.equal(asked.length,0);
      assert(await page.locator('.gv-dialog video').evaluate(v=>v.paused));
      for(const at of [7,2]) {
        await page.evaluate(()=>document.fullscreenElement && document.exitFullscreen());
        const chapter=page.locator('[data-gv-t]').nth(at), t=Number(await chapter.getAttribute('data-gv-t'));
        await chapter.evaluate(el=>el.click());
        await page.waitForFunction(t=>{const v=document.querySelector('.gv-dialog video');return !v.paused && v.currentTime>t+.1 && v.currentTime<t+20;},t,{timeout:30000});
        await page.waitForFunction(at=>document.querySelectorAll('[data-gv-t]')[at].getAttribute('aria-current')==='true',at);
      }
      assert(asked.length>0);
      await page.evaluate(()=>document.fullscreenElement && document.exitFullscreen());
      await page.locator('.gv-close').evaluate(el=>el.click());
      const closed=()=>page.locator('.gv-dialog').evaluate(el=>[el.open,el.querySelector('video').paused]);
      assert.deepEqual(await closed(),[false,true]);
      await page.waitForTimeout(500);assert.deepEqual(await closed(),[false,true]);
      // The help dialog has the same entry; the help closes, and so does a recording that is playing.
      await route(page,2);
      await page.locator('[data-action="help"]').click();
      await page.locator('#help-dialog [data-guide-video]').click();
      assert.deepEqual(await page.evaluate(()=>[document.querySelector('#help-dialog').open,document.querySelector('.gv-dialog').open]),[false,true]);
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('.gv-dialog').evaluate(el=>el.open),false);
    } finally { await page.close(); }
  }
  report.checks.guideVideo={sizes:3,firstScreen:true,loadsOnlyOnPlay:true,chaptersJump:true,credit:true,helpEntry:true};
  console.log('Guide video PASS');
}

async function reviewPractice() {
  const page=await makePage({viewport:{width:320,height:640},hasTouch:true,isMobile:true});
  const today=date=>page.clock.setFixedTime(new Date(`${date}T10:00:00`));
  const log=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('dorama-review-v1')||'{}'));
  const ready=()=>page.waitForTimeout(300);   // 换画面后 280 毫秒内的点击不算
  const tap=selector=>page.locator(selector).first().tap();
  const open=async lesson=>{await page.goto(base+`#lesson/${lesson}/review`);await page.locator(`.tab.active[href="#lesson/${lesson}/review"]`).waitFor();await page.locator('.rv').waitFor();};
  // 现在画面上是哪一题（按题型和日语找），正确的那个按钮是第几个
  const now=()=>page.evaluate(()=>{
    const lesson=Number(location.hash.split('/')[1]), {cellsOf,locate,keyOf,textOf}=DoramaReview.check;
    const types={'思い出す':'say','かたまりで覚える':'word','えらぶ':'gram','まちがい直し':'fix','ならべる':'order','自分のこと':'mine','まねして言う':'copy'};
    const type=types[document.querySelector('.rv-type').textContent];
    const cue=document.querySelector('.rv-cue, .rv-stage .rv-meaning').textContent;
    const own=DRAMA_COURSE.find(l=>l.id===lesson), items=[...own.words,...own.reading,...DRAMA_VOICE_DATA.grammar[lesson]];
    const q=DRAMA_REVIEW[lesson].find(q=>q.type===type && (type==='mine' || (q.jp||items.find(i=>i.id===`drama-${lesson}-${q.id}`).jp)===cue));
    const id=`drama-${lesson}-${q.id}`, cells=q.id ? cellsOf(id) : [];
    const sound=text=>{const range=locate(cells,text);return cells.slice(...range).map(c=>c.py||'').join('').toLowerCase();};
    const shown=button=>q.pinyin ? button.textContent.trim() : [...button.querySelectorAll('.hanzi')].map(h=>h.textContent).join('');
    const option=q.hide ? [...document.querySelectorAll('[data-rv="option"]')].findIndex(b=>shown(b)===(q.pinyin ? sound(q.hide) : q.hide)) : -1;
    const entry=q.id && DRAMA.audioEntry({id});
    return {type,lesson,key:keyOf(lesson,q),option,
      star:q.bad ? q.bad.split('|').findIndex(w=>w.startsWith('*')) : -1,
      parts:q.parts ? q.parts.split('|').filter(w=>!w.endsWith('+')).map(w=>q.pinyin ? sound(w) : w) : [],
      text:textOf(cells), audio:entry && `${entry.audio}?v=${entry.audioVersion}`, count:document.querySelector('.rv-count').textContent};
  });
  const answer=async (wrong,check)=>{
    await ready();
    const q=await now(), plays=()=>page.evaluate(()=>window.__plays.splice(0));
    await check?.(q);
    if(q.type==='say') {
      await tap('[data-rv="show"]'); await ready(); await check?.(q);
      await plays(); await tap('[data-rv="sound"]'); assert.deepEqual(await plays(),[q.audio]);
      await tap(wrong ? '[data-rv="again"]' : '[data-rv="knew"]'); return {...q,wrong};
    }
    if(q.type==='mine') {await page.locator('.rv-pick button:not([disabled])').last().tap(); await check?.(q); await tap('[data-rv="said"]'); return {...q,wrong:false};}
    if(q.type==='copy') {
      await plays();
      for(let n=1;n<=3;n++) {await tap('[data-rv="listen"]'); await page.waitForFunction(n=>document.querySelectorAll('.rv-dots .is-on').length===n,n,{timeout:20000}); await ready();}
      assert.deepEqual(await plays(),[q.audio,q.audio,q.audio]); await check?.(q);
      await tap('[data-rv="done"]'); return {...q,wrong:false};
    }
    if(q.type==='fix') await page.locator('.rv-stage [data-rv="word"]').nth(wrong ? (q.star ? 0 : 1) : q.star).tap();
    else if(q.type==='order') {
      for(const part of wrong ? [...q.parts].reverse() : q.parts) {
        const tiles=await page.$$eval('[data-rv="tile"]',all=>all.map(b=>[...b.querySelectorAll('.hanzi')].map(h=>h.textContent).join('')||b.textContent.trim()));
        await page.locator('[data-rv="tile"]').nth(tiles.indexOf(part)).tap();
      }
      await check?.(q); await tap('[data-rv="check"]');
    } else {assert(q.option>=0,q.key); await page.locator('[data-rv="option"]').nth(wrong ? (q.option+1)%3 : q.option).tap();}
    await ready();
    assert.equal(await page.locator('.rv-answer').evaluate(el=>el.classList.contains('is-ok')),!wrong,`verdict of ${q.key}`);
    await check?.(q);
    await plays(); await tap('[data-rv="sound"]'); assert.deepEqual(await plays(),[q.audio]);
    await tap('[data-rv="next"]'); return {...q,wrong};
  };
  const fits=async q=>{
    const bad=await page.evaluate(()=>{
      const card=document.querySelector('.rv').getBoundingClientRect(), out=[];
      if(document.documentElement.scrollWidth>innerWidth) out.push('page overflow');
      for(const el of document.querySelectorAll('.rv button, .rv .rv-word, .rv .rv-gap, .rv-answer, .rv p')) {
        const box=el.getBoundingClientRect();
        if(box.left<card.left || box.right>card.right) out.push('outside '+el.textContent.trim());
        if(el.matches('button') && box.height<43.5) out.push('small '+el.textContent.trim());
        if(el.scrollWidth>el.clientWidth+1 && el.matches('button')) out.push('cut '+el.textContent.trim());
      }
      return out;
    });
    assert.deepEqual(bad,[],`${q.key} at ${page.viewportSize().width}`);
  };
  try {
    await page.addInitScript(()=>{
      // 记下放了哪条录音；这里不等读完（第 2 课另外用真的录音试）
      window.__plays=[]; const play=HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play=function(){window.__plays.push(this.getAttribute('src'));if(window.__realSound) return play.call(this);setTimeout(()=>this.onended?.(),20);return Promise.resolve();};
    });
    await today('2027-03-01');
    const seen=new Set(), missed={};
    for(let lesson=1;lesson<=14;lesson++) {
      await open(lesson); missed[lesson]=0;
      for(let i=0;i<10;i++) {
        const q=await answer(i%2===1,async q=>{assert.equal(q.count,`${i+1} / 10`);await fits(q);});
        assert(!seen.has(q.key),q.key); seen.add(q.key); missed[lesson]+=q.wrong;
        const saved=(await log())[q.key];
        assert.deepEqual([saved.due,saved.times],q.wrong ? ['2027-03-02',0] : ['2027-03-04',1],q.key);
      }
      await ready(); await fits({key:`result ${lesson}`});
      assert.equal(await page.locator('.rv-list li').count(),10); assert.equal(await page.locator('.rv-list .is-ng').count(),missed[lesson]);
      assert.equal(await page.locator('.rv-score').textContent(),`10問中 ${10-missed[lesson]}問できました！`);
    }
    assert.equal(seen.size,140);

    // 第二天：一覧上写出哪几课有题；只出昨天答错的
    await page.goto(base+'#home'); await page.locator('.home').waitFor(); assert.equal(await page.locator('.rv-home').count(),0);
    await today('2027-03-02'); await page.reload(); await page.locator('.rv-home').waitFor();
    assert.deepEqual(await page.locator('.rv-home a').evaluateAll(all=>all.map(a=>a.textContent.replace(/\s/g,''))),Object.entries(missed).map(([lesson,n])=>`第${lesson}課${n}問`));
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('.rv-home a')].every(a=>a.getBoundingClientRect().height>=44)));
    await tap('.rv-home a[href="#lesson/2/review"]'); await page.locator('.rv').waitFor();
    await page.evaluate(()=>{window.__realSound=true;});
    for(let i=0;i<missed[2];i++) assert.equal((await answer(false)).count,`${i+1} / ${missed[2]}`);
    await ready(); assert.equal(await page.locator('.rv-score').textContent(),'全部できました！');

    // 答对的 3 天后、7 天后再出，然后算记住；没到日子时再做一遍，不往后推
    const before=JSON.stringify(await log());
    await tap('[data-rv="redo"]'); for(let i=0;i<10;i++) await answer(false);
    assert.equal(JSON.stringify(await log()),before); await page.evaluate(()=>{window.__realSound=false;});
    for(const [date,n,left] of [['2027-03-04',10-missed[2],0],['2027-03-05',missed[2],0],['2027-03-11',10-missed[2],10-missed[2]],['2027-03-12',missed[2],10]]) {
      await today(date); await page.reload(); await page.locator('.rv').waitFor();
      for(let i=0;i<n;i++) await answer(false);
      await ready(); assert.equal(Object.entries(await log()).filter(([key,one])=>key.startsWith('2-') && !one.due).length,left,date);
    }
    await today('2027-06-01'); await page.reload(); await page.locator('.rv-score').waitFor();
    assert.equal(await page.locator('.rv-score').textContent(),'今日の復習はありません');

    // 中途离开，回来接着做；连点两下不会跳过去；关掉拼音时不换题
    await open(3); await page.evaluate(()=>document.querySelector('[data-action="reset-progress"]').click());
    assert.deepEqual(await log(),{}); for(let i=0;i<3;i++) await answer(false);
    await tap('.tab[href="#lesson/3/words"]'); await page.locator('.tab.active[href="#lesson/3/words"]').waitFor(); await open(3);
    assert.equal(await page.locator('.rv-count').textContent(),'4 / 10');
    await ready(); await page.evaluate(()=>{document.querySelector('[data-rv="option"]').click();document.querySelector('[data-rv="next"]').click();}); await ready();
    assert.equal(await page.locator('.rv-answer').count(),1); assert.equal(await page.locator('.rv-count').textContent(),'4 / 10');
    await tap('.rv [data-pref="py"]');
    assert(await page.locator('.rv rt').evaluateAll(all=>all.length && all.every(rt=>getComputedStyle(rt).display==='none')));
    assert.equal(await page.locator('.rv-answer').count(),1); await tap('.rv [data-pref="py"]');
    await page.locator('[data-rv="next"]').focus(); await page.keyboard.press('Enter'); await ready();
    assert.equal(await page.locator('.rv-count').textContent(),'5 / 10');
    for(const [width,height] of [[1440,900],[1024,768],[768,1024],[390,844],[844,390]]) {
      await page.setViewportSize({width,height});
      for(let lesson=1;lesson<=14;lesson++) {await open(lesson); await fits({key:`${lesson}`});}
    }

    // 文法的最后接到復習；index.html 删掉三行时，标签和链接都回到原来的样子
    await route(page,2,'grammar'); assert.equal(await page.locator('.next-step a').getAttribute('href'),'#lesson/2/review');
    const plain=await makePage();
    try {
      await plain.route('**/review/*.js*',request=>request.fulfill({contentType:'text/javascript',body:''}));
      await plain.goto(base+'#lesson/2/review'); await plain.locator('.tab.active[href="#lesson/2/reading"]').waitFor();
      assert.equal(await plain.locator('.tab').count(),3);
      await route(plain,2,'grammar'); assert.equal(await plain.locator('.next-step a').getAttribute('href'),'#lesson/2/reading');
    } finally {await plain.close();}
    report.checks.review={lessons:14,questions:seen.size,judged:true,schedule:'1-3-7 days',resume:true,doubleTap:true,followsPinyinSetting:true,switchedOff:true};
    console.log('Review PASS');
  } finally {await page.close();}
}

// 写汉字练习：真的用鼠标在格子上写，先描、再不看范字写。
async function writingPractice() {
  const page=await makePage({viewport:{width:390,height:844}});
  try {
    await page.goto(base);
    const before={'drama-progress-v1':JSON.stringify({lastLesson:8,lastView:'words',counts:{'drama-8-w-1':3}}),'drama-preferences':JSON.stringify({py:false,jp:true,speed:0.8,voice:'male',repeat:3,pause:false})};
    await page.evaluate(saved=>{for(const key in saved) localStorage.setItem(key,saved[key]);},before);
    await page.reload();   // 学习记录只在打开网页时读入；只换 # 后面的部分不会重新打开
    const medians=await page.evaluate(async()=>{
      const all={};
      for(const n of ['01','08']) new Function('DRAMA_STROKES',await (await fetch(`kanji-write/strokes/${n}.js`)).text())(part=>{for(const ch in part) all[ch]=part[ch].m;});
      return all;
    });
    const draw=async ch=>{
      for(const median of medians[ch]) {
        const box=await page.locator('.kw-target svg').boundingBox();
        const at=([x,y])=>[box.x+x*box.width/1024,box.y+(900-y)*box.height/1024];
        await page.mouse.move(...at(median[0])); await page.mouse.down();
        for(const point of median.slice(1)) await page.mouse.move(...at(point),{steps:3});
        await page.mouse.up();
      }
      await page.locator('.kw-feedback[data-result="right"]').waitFor();
    };
    const fits=async(name,selectors)=>{
      const bad=await page.evaluate(selectors=>{
        const dialog=document.querySelector('.kw-dialog'), out=[];
        if(dialog.scrollWidth>dialog.clientWidth) out.push('sideways scroll');
        for(const b of dialog.querySelectorAll('button')) if(!b.hidden && (b.getBoundingClientRect().height<43.5 || b.getBoundingClientRect().width<43.5)) out.push('small '+b.textContent);
        for(const s of selectors) { const r=document.querySelector(s).getBoundingClientRect(); if(r.top<0 || r.bottom>innerHeight+1) out.push(s+' off screen '+Math.round(r.bottom)+'/'+innerHeight); }
        return out;
      },selectors);
      assert.deepEqual(bad,[],name);
    };
    await route(page,8,'words');
    assert.equal(await page.evaluate(()=>!!window.HanziWriter),false);
    const tile=page.locator('.kw-tile').first(); await tile.scrollIntoViewIfNeeded();
    assert((await tile.boundingBox()).height>=44);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    for(const [width,height] of [[390,844],[375,667],[320,640],[844,390],[1366,768]]) {
      await page.setViewportSize({width,height});
      await page.locator('.kw-tile[data-char="喝"]').click();
      await page.locator('.kw-target svg').waitFor();
      await fits(`trace ${width}x${height}`,height>600?['.kw-pad']:[]);
      await page.locator('[data-kw="close"]').click();
      assert.equal(await page.locator('.kw-dialog').evaluate(el=>el.open),false);
    }
    await page.setViewportSize({width:390,height:844});
    await page.locator('.kw-tile[data-char="喝"]').click(); await page.locator('.kw-target svg').waitFor();
    await draw('喝'); await fits('after tracing',['.kw-pad','[data-kw="next"]']);
    await page.locator('[data-kw="next"]').click(); await page.locator('[data-kw="recall"]').click();
    await page.locator('.kw-word .is-blank').waitFor(); await page.locator('.kw-target svg').waitFor();
    await draw('喝'); await fits('after writing',['.kw-pad','[data-kw="next"]']);
    assert.equal(await page.locator('.kw-compare').count(),1);
    await page.locator('[data-kw="next"]').click(); await page.locator('[data-kw="back"]').click();
    await page.locator('.kw-tile[data-char="喝"] .kw-tile-done').waitFor();
    const after=await page.evaluate(()=>({...localStorage}));
    assert.deepEqual(JSON.parse(after['drama-writing-v1']),{'喝':{t:1,r:1,w:false}});
    assert.deepEqual(JSON.parse(after['drama-progress-v1']).counts,{'drama-8-w-1':3});
    assert.equal(after['drama-preferences'],before['drama-preferences']);
    // The link to another lesson closes the practice.
    await page.locator('.kw-tile').first().click(); await page.locator('.kw-target svg').waitFor();
    await page.evaluate(()=>{location.hash='#lesson/1/words';});
    await page.locator('.tab.active[href="#lesson/1/words"]').waitFor();
    assert.equal(await page.locator('.kw-dialog[open]').count(),0);
    assert.equal(await page.locator('.kw-tile').count(),2);
  } finally {await page.close();}
  report.checks.writing={tracedAndWritten:'喝',oldRecordsKept:true,sizes:5,closesOnRoute:true};
  console.log('Writing practice PASS');
}

(async()=>{
  browser=await chromium.launch({...(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {}),headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  try {
    const available={home:homeAndFirstScreen,guide:guideVideo,layout:routesAndLayout,audio:allAudio,controls,voices:voiceControls,grammar:grammarExperience,gacha:gachaExperience,tap:tapToHear,speaking:speakingPractice,motion:motionEffects,writing:writingPractice,review:reviewPractice,maps:grammarMaps};
    const selected=process.env.BROWSER_SUITES ? process.env.BROWSER_SUITES.split(',') : Object.keys(available);
    assert(selected.length && selected.every(name=>available[name]),'unknown BROWSER_SUITES');
    report.suites=selected;
    const suites=await Promise.allSettled(selected.map(name=>available[name]()));
    const failures=suites.filter(s=>s.status==='rejected').map(s=>s.reason.stack||String(s.reason));
    assert.deepEqual(failures,[]);
    assert.deepEqual(errors,[]);assert.deepEqual(httpErrors,[]);
    report.status='PASS';
  } finally {
    await browser.close();report.finishedAt=new Date().toISOString();fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
  }
  console.log(JSON.stringify(report,null,2));
})().catch(error=>{report.status='FAIL';report.error=error.stack;fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');console.error(error);process.exit(1);});
