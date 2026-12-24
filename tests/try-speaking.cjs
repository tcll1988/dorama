// Before release only: pictures of every step, and the same steps in Firefox, WebKit and from a file.
const {chromium,firefox,webkit}=require('playwright'), path=require('path');
const web='http://127.0.0.1:8000/index.html', file='file://'+path.resolve('index.html');
let failed=0;
async function run(name,type,options,address,view,shots) {
  const b=await type.launch(options), log=[];
  try {
    const c=await b.newContext({viewport:view,deviceScaleFactor:1}), p=await c.newPage(); p.setDefaultTimeout(25000);
    p.on('pageerror',e=>log.push('ERROR '+e.message));
    await p.addInitScript(real=>{
      window.__play=[];const play=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){const r=play.call(this);const k=this.tagName+(this.src.startsWith('blob:')?' mine':'');r.then(()=>window.__play.push(k+' ok'),e=>window.__play.push(k+' '+e.name));return r;};
      if(!real && navigator.mediaDevices) navigator.mediaDevices.getUserMedia=async()=>{const a=new AudioContext();await a.resume();const o=a.createOscillator(),g=a.createGain(),d=a.createMediaStreamDestination();g.gain.value=.3;o.connect(g).connect(d);o.start();return d.stream;};
    },type!==webkit);
    const at=n=>p.locator(`.rp-dialog [data-rp="${n}"]`), shot=async n=>{if(shots) {const j=(await p.screenshot({type:'jpeg',quality:45})).toString('base64');for(let i=0,k=0;i<j.length;i+=30000,k++) console.log(`SHOT ${name}-${n} ${k} ${j.slice(i,i+30000)}`);}};
    const wait=n=>p.waitForFunction(n=>document.querySelector('.rp-dialog').dataset.phase===n,n);
    const rec=async n=>{await at('mic').click();await p.locator('.rp-mic.is-live').waitFor();await p.waitForTimeout(1200);if(n)await shot(n);await at('mic').click();};
    await p.goto(address+'#lesson/10/reading');await p.locator('.rp-entry').waitFor();await p.waitForTimeout(800);await shot('0-page');
    log.push('secure '+await p.evaluate(()=>isSecureContext)+' can '+await p.evaluate(()=>DoramaRecorder.can()));
    await p.locator('.rp-entry').click();await p.waitForTimeout(600);await shot('1-pick');
    if(type===webkit) { // no MediaRecorder in this build: the practice without recording
      await at('yuko').click();
      for(let i=0;i<2;i++) {await wait('own');log.push('mic shown '+await at('mic').isVisible());await at('next').click();await wait('listen');}
      await wait('done');await at('back').click();await at('start-copy').click();for(let i=0;i<4;i++) await at('line-next').click();await wait('done');
      log.push('whole practice without recording '+[...new Set(await p.evaluate(()=>window.__play))].join(', '));if(log.some(l=>l.startsWith('ERROR'))) failed++;console.log('== '+name+'\n'+log.join('\n'));return;
    }
    await p.locator('.rp-dialog').evaluate(d=>{d.scrollTop=9999;});await shot('1-pick-end');
    await at('start-copy').click();await p.waitForTimeout(700);await shot('2-copy');
    await rec('3-copy-rec');await at('line-mine').waitFor();await p.waitForTimeout(500);await shot('4-copy-compare');await p.waitForTimeout(5500);
    for(let i=0;i<4;i++) await at('line-next').click();
    await wait('done');await p.waitForTimeout(300);await shot('5-copy-end');
    await at('back').click();await at('yuko').click();await wait('own');await p.waitForTimeout(400);await shot('6-own');
    await rec('7-own-rec');await p.waitForTimeout(1500);await shot('8-partner');await wait('own');await rec();await wait('listen');await wait('done');
    await p.waitForTimeout(400);await shot('9-role-end');await p.locator('.rp-dialog').evaluate(d=>{d.scrollTop=9999;});await shot('9-role-end2');
    await at('whole').click();await p.waitForTimeout(1500);log.push('whole '+await at('status').innerText()+' '+await at('message').innerText());await shot('10-whole');
    log.push([...new Set(await p.evaluate(()=>window.__play))].join(', '));
    if(log.some(l=>l.startsWith('ERROR'))) failed++;
  } catch(e) {failed++;log.push('FAILED '+e.message.split('\n').slice(0,6).join(' | '));try{const p=b.contexts()[0].pages()[0];log.push('note: '+await p.evaluate(()=>[...document.querySelectorAll('.rp-dialog [role=status]')].map(x=>x.textContent).join(' / ')+' plays '+(window.__play||[]).join(',')));await p.screenshot({path:`shots/${name}-failed.png`});}catch{}}
  finally {await b.close();}
  console.log('== '+name+'\n'+log.join('\n'));
}
(async()=>{
  const fake={args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']};
  await Promise.all([run('phone',chromium,fake,web,{width:390,height:844},true),run('small',chromium,fake,web,{width:375,height:667},true),run('pc',chromium,fake,web,{width:1366,height:768},true)]);
  await run('file',chromium,fake,file,{width:1366,height:768});
  await run('firefox',firefox,{firefoxUserPrefs:{'media.navigator.streams.fake':true,'media.navigator.permission.disabled':true,'media.autoplay.default':0}},web,{width:390,height:844});
  await run('webkit',webkit,{},web,{width:390,height:844});
  process.exit(failed?1:0);
})();
