const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();let bad={old:0,now:0};
const busy=await b.newPage();
await Promise.all(['old','now'].map(async kind=>{const p=await b.newPage();await p.goto('http://127.0.0.1:8000/#lesson/1/reading');await p.locator('.skip').waitFor({state:'attached'});
for(let i=0;i<150;i++){await p.locator('[data-action="help"]').first().click();await p.locator('[data-action="help-close"]').last().click();
if(kind==='now') await p.evaluate(()=>new Promise(d=>requestAnimationFrame(()=>requestAnimationFrame(d))));
await p.locator('.skip').focus();await p.keyboard.press('Enter');const id=await p.evaluate(()=>document.activeElement.id+'|'+document.activeElement.dataset.action);if(!id.startsWith('main'))bad[kind]++, bad.where=id;}}));
console.log('LOOP '+JSON.stringify(bad));await b.close();})();