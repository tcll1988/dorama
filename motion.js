/*
 * ================================================================
 *  motion.js — 三个动效（2026-12-28）
 * ================================================================
 *  1. 原位展开：在レッスン一覧点一课，那张小图从原来的位置放大成这一课的视频封面；
 *               回到一覧时，再缩回那张小图。
 *  2. 流体高亮：切换「本文・単語・文法」时，下面的蓝线滑过去；
 *               「設定」里的选项，白色圆角底也滑过去。文字不动。
 *  3. 按钮回弹：▶、「全文を聞く」、「役で会話する」按下时缩小一点，松手弹回来。
 *
 *  app.js 只在三个地方用到这个文件：navigate（换页）、settle（页面画好后）、choose（改设定后）。
 *  想全部关掉：在 index.html 里删掉 motion.css 和 motion.js 那两行，网站就和加动效以前一样。
 *  手机设了「减弱动态效果」、电脑开了高对比度模式时，也和原来一样，没有动效。
 *
 *  想调快慢和幅度，只改下面这几行（时间的单位是毫秒）。
 * ================================================================
 */
window.DoramaMotion = (() => {
  'use strict';

  const OPEN = 420;          // 小图放大的时间
  const CLOSE = 340;         // 缩回去的时间
  const SLIDE = 420;         // 蓝线、白底滑动的时间
  const SPRING = 480;        // 按钮弹回来的时间
  const PRESS_ROUND = 0.84;  // 圆按钮按下时的大小（1 = 不变）
  const PRESS_WIDE = 0.955;  // 长按钮按下时的大小

  // 会回弹的按钮
  const PRESSABLE = '.line-play, .play-main, .listen-all, .words-play, .grammar-listen, .rp-entry, .dv-poster, .panel-title [data-action="play-all"]';
  const ROUND = '.line-play, .play-main, .dv-poster-play';

  if (typeof document === 'undefined' || !document.querySelector || !window.matchMedia) return undefined;

  const root = document.documentElement;
  const $ = (selector, from = document) => from.querySelector(selector);
  const $$ = (selector, from = document) => [...from.querySelectorAll(selector)];
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const contrast = window.matchMedia('(forced-colors: active)');
  const on = () => !calm.matches && !contrast.matches && typeof root.animate === 'function';

  // 弹簧：t 从 0 到 1，结果从 0 到 1，中间会稍微超过 1 再回来
  const spring = (t, damp, swing) => t >= 1 ? 1
    : 1 - Math.exp(-damp * t) * (Math.cos(swing * t) + damp / swing * Math.sin(swing * t));
  const FRAMES = 30;
  const frames = make => Array.from({ length: FRAMES + 1 }, (_, i) => make(i / FRAMES));


  /* ---------- 1. 原位展开 ---------- */

  let origin = null;      // 点的是哪一张：'.home-resume'（前回の続き）还是 '.home-lesson'
  let systemBack = false; // 手机自己的「返回」手势已经带动画时，不再重复
  let flight = null;

  const isHome = () => document.body.classList.contains('is-home');
  const lessonOf = hash => (String(hash).match(/^#lesson\/(\d+)\//) || [])[1];

  // 封面图在 16:9 的框里上下留边：算出图本身的位置
  function pictureBox(screen, picture) {
    const box = screen.getBoundingClientRect();
    const ratio = picture?.naturalWidth ? picture.naturalHeight / picture.naturalWidth : 418 / 944;
    const height = Math.min(box.height, box.width * ratio);
    return { left: box.left, top: box.top + (box.height - height) / 2, width: box.width, height };
  }

  // 至少有一半看得见（顶栏和标签挡住的不算）
  function visible(box) {
    const bar = $('.lesson-actions') || $('#topbar');
    const top = Math.max(0, Math.min(bar?.getBoundingClientRect().bottom || 0, innerHeight / 2));
    return box.width > 0 && Math.min(box.top + box.height, innerHeight) - Math.max(box.top, top) >= box.height / 2;
  }

  function thumbOf(id, preferred) {
    const cards = $$('.home a').filter(a => lessonOf(a.getAttribute('href')) === String(id));
    cards.sort((a, b) => b.matches(preferred || '.home-lesson') - a.matches(preferred || '.home-lesson'));
    return cards.map(a => $('img', a)).find(img => img && visible(img.getBoundingClientRect())) || null;
  }

  // 一张图从小图的位置飞到封面的位置（或反过来）。它只盖在页面上面，不挡手指，结束后就删掉。
  function fly(big, small, source, opening) {
    const layer = document.createElement('div');
    layer.className = 'motion-picture';
    layer.setAttribute('aria-hidden', 'true');
    layer.style.cssText = `left:${big.left + scrollX}px;top:${big.top + scrollY}px;width:${big.width}px;height:${big.height}px;`
      + `background-image:url("${source.thumb}")`;
    const picture = new Image();
    picture.alt = '';
    picture.src = source.scene;
    layer.append(picture);
    document.body.append(layer);

    // 小图是封面图正中间的一块，高度一样，所以只要等比缩小，再把左右裁掉
    const scale = small.height / big.height;
    const cut = Math.max(0, (big.width - small.width / scale) / 2);
    const x = small.left + small.width / 2 - big.left - big.width / 2;
    const y = small.top + small.height / 2 - big.top - big.height / 2;
    const atSmall = { transform: `translate(${x}px, ${y}px) scale(${scale})`, clipPath: `inset(0 ${cut}px round ${small.radius / scale}px)` };
    const atBig = { transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(0 0px round 0px)' };
    const run = layer.animate(opening ? [atSmall, atBig] : [atBig, atSmall], {
      duration: opening ? OPEN : CLOSE, easing: 'cubic-bezier(.22, .9, .28, 1)', fill: 'both'
    });
    return { layer, run };
  }

  function land() {
    if (!flight) return;
    clearTimeout(flight.limit);
    flight.cover?.forEach(a => a.cancel());
    flight.layer.remove();
    flight = null;
  }

  function openLesson(update) {
    const id = lessonOf(location.hash);
    const from = thumbOf(id, origin);
    const small = from && { ...plain(from.getBoundingClientRect()), radius: parseFloat(getComputedStyle(from).borderRadius) || 0 };
    const thumb = from?.getAttribute('src');
    update();
    const poster = $('.dv-poster');
    const scene = poster && $('img', poster);
    if (!small || !scene) return;
    const big = pictureBox(poster, scene);
    if (!visible(big)) return;
    flight = fly(big, small, { thumb, scene: scene.getAttribute('src') }, true);
    const mine = flight;
    mine.limit = setTimeout(() => { if (flight === mine) land(); }, OPEN + 2000);   // 万一浏览器没有报告结束，也一定删掉
    mine.cover = [...poster.children].map(e => e.animate([{ opacity: 0 }, { opacity: 0 }], OPEN + 2000));   // 图到达之前，封面先空着
    $('#main').animate([{ opacity: 0 }, { opacity: 1 }], { duration: OPEN * 0.6, easing: 'ease-out' });
    // 到位以后，等封面图也取到了，再把上面这一层淡出（▶ 这时出现）
    const ready = scene.complete ? Promise.resolve() : Promise.race([
      new Promise(done => { scene.onload = scene.onerror = done; }), new Promise(done => setTimeout(done, 1500))]);
    mine.run.onfinish = () => ready.then(() => {
      if (flight !== mine) return;
      mine.cover.forEach(a => a.cancel());
      mine.layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'both' }).onfinish = () => { if (flight === mine) land(); };
    });
  }

  function closeLesson(update) {
    const slot = $('#drama-video-slot');
    const screen = slot && $('.dv-screen', slot);
    const scene = screen && $('.dv-poster img', screen);
    const big = scene && pictureBox(screen, scene);
    const seen = big && visible(big);
    const source = scene?.getAttribute('src');
    const id = slot?.dataset.lesson;
    update();
    const to = seen && thumbOf(id, origin);
    if (!to) return;
    const small = { ...plain(to.getBoundingClientRect()), radius: parseFloat(getComputedStyle(to).borderRadius) || 0 };
    flight = fly(big, small, { thumb: to.getAttribute('src'), scene: source }, false);
    const mine = flight;
    mine.limit = setTimeout(() => { if (flight === mine) land(); }, CLOSE + 2000);
    $('.home').animate([{ opacity: 0 }, { opacity: 1 }], { duration: CLOSE * 0.6, easing: 'ease-out' });
    to.animate([{ opacity: 0 }, { opacity: 0 }], CLOSE);   // 图到达之前，原来的位置先空着
    // 直接用链接打开一课的学生，小图可能还没取来：等它到了再把上面这一层拿掉，不会空一下
    const ready = to.decode ? Promise.race([to.decode().catch(() => {}), new Promise(done => setTimeout(done, CLOSE + 1500))]) : Promise.resolve();
    mine.run.onfinish = () => ready.then(() => { if (flight === mine) land(); });
  }

  const plain = box => ({ left: box.left, top: box.top, width: box.width, height: box.height });

  // 换页：app.js 把「重新画页面」交给这里，画的内容和顺序不变
  function navigate(update) {
    const skip = systemBack;
    systemBack = false;
    land();
    if (!on() || skip) { update(); settle(); return; }
    const before = isHome() ? 'home' : 'lesson';
    const after = /^(#|#home)?$/.test(location.hash) ? 'home' : 'lesson';
    const line = lineState();
    if (before === 'home' && after === 'lesson') openLesson(update);
    else if (before === 'lesson' && after === 'home') closeLesson(update);
    else update();
    settle(line);
  }


  /* ---------- 2. 流体高亮 ---------- */

  // 滑动的蓝线 / 白底放在按钮下面一层，位置跟着选中的按钮
  function marker(track, className) {
    let mark = $(`:scope > .${className}`, track);
    if (!mark) {
      mark = document.createElement('span');
      mark.className = className;
      mark.setAttribute('aria-hidden', 'true');
      track.prepend(mark);
      sizes?.observe(track);
    }
    return mark;
  }

  function place(mark, target) {
    mark.style.width = `${target.offsetWidth}px`;
    mark.style.transform = `translateX(${target.offsetLeft}px)`;
    mark.target = { x: target.offsetLeft, w: target.offsetWidth };
  }

  // 前面的一边先到，后面的一边跟上，两边都轻轻回弹；不会滑出两端
  function slide(mark, from, to, track) {
    if (!from?.w || !to?.w || (from.x === to.x && from.w === to.w)) return;
    const low = Math.min(from.x, to.x, 2);
    const high = Math.max(from.x + from.w, to.x + to.w, track.clientWidth - 2);
    const forward = to.x > from.x;
    const edge = (a, b, first) => t => {
      let k = first ? spring(t, 9, 10) : spring(t, 6.5, 7);
      const over = Math.abs(b - a) * (k - 1);
      if (over > 6) k = 1 + 6 / Math.abs(b - a);
      return a + (b - a) * k;
    };
    const left = edge(from.x, to.x, !forward);
    const right = edge(from.x + from.w, to.x + to.w, forward);
    mark.getAnimations?.().forEach(a => a.cancel());
    mark.animate(frames(t => {
      const l = Math.max(low, left(t));
      const r = Math.min(high, right(t));
      return { transform: `translateX(${l.toFixed(2)}px)`, width: `${Math.max(8, r - l).toFixed(2)}px` };
    }), { duration: SLIDE, easing: 'linear' });
  }

  // 现在蓝线在哪一课的哪个位置（换页之前记下来）
  function lineState() {
    const tab = $('.tab.active');
    return tab && { lesson: lessonOf(tab.getAttribute('href')), x: tab.offsetLeft, w: tab.offsetWidth };
  }

  function settle(before) {
    root.classList.toggle('has-motion', on());
    if (!on()) {
      $$('.tab-line, .seg-thumb').forEach(mark => mark.remove());
      return;
    }
    const tabs = $('.tabs');
    const tab = $('.tab.active');
    if (tabs && tab) {
      const line = marker(tabs, 'tab-line');
      place(line, tab);
      if (before?.lesson === lessonOf(tab.getAttribute('href'))) slide(line, before, line.target, tabs);
    }
    $$('.seg').forEach(seg => {
      const chosen = $('[aria-pressed="true"]', seg);
      if (chosen) place(marker(seg, 'seg-thumb'), chosen);
    });
  }

  // 改了一项设定（スピード等）
  function choose(key) {
    if (!on()) return;
    const chosen = $(`.seg-option[data-pref="${key}"][aria-pressed="true"]`);
    const seg = chosen?.closest('.seg');
    if (!seg) return;
    const thumb = marker(seg, 'seg-thumb');
    const from = thumb.target;
    place(thumb, chosen);
    slide(thumb, from, thumb.target, seg);
  }

  // 打开「設定」、转屏、改窗口大小时，重新对准位置
  const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(entries => {
    for (const { target: track } of entries) {
      const mark = $(':scope > .tab-line, :scope > .seg-thumb', track);
      const chosen = $(':scope > .tab.active, :scope > [aria-pressed="true"]', track);
      if (!track.isConnected) sizes.unobserve(track);
      else if (mark && chosen && (mark.target?.x !== chosen.offsetLeft || mark.target?.w !== chosen.offsetWidth)) place(mark, chosen);
    }
  });


  /* ---------- 3. 按下微缩、松手回弹 ---------- */

  let pressed = null;

  const sizeOf = element => (element.matches(ROUND) ? PRESS_ROUND : PRESS_WIDE);

  function bounce(element) {
    const small = sizeOf(element);
    element.animate(frames(t => ({ transform: `scale(${(small + (1 - small) * spring(t, 6.5, 15)).toFixed(4)})` })), { duration: SPRING, easing: 'linear' });
  }

  function press(event) {
    if (!on() || event.button > 0) return;
    const button = event.target.closest?.(PRESSABLE);
    if (!button || button.disabled) return;
    release();
    const element = button.matches('.dv-poster') ? $('.dv-poster-play', button) : button;   // 封面只缩 ▶，图不动
    const hold = element.animate([{ transform: 'scale(1)' }, { transform: `scale(${sizeOf(element)})` }], { duration: 80, easing: 'ease-out', fill: 'forwards' });
    pressed = { element, hold, since: performance.now() };
  }

  // 点得很快时也至少缩到底，再弹回来
  function release(event) {
    if (!pressed) return;
    const { element, hold, since } = pressed;
    pressed = null;
    if (event?.type !== 'pointerup') {   // 手指是在滑动页面：平稳地恢复，不弹
      hold.cancel();
      element.animate([{ transform: `scale(${sizeOf(element)})` }, { transform: 'scale(1)' }], { duration: 120, easing: 'ease-out' });
      return;
    }
    setTimeout(() => {
      hold.cancel();
      if (element.isConnected) bounce(element);
    }, Math.max(0, 80 - (performance.now() - since)));
  }

  // 播放条每次点都会重画：让新画出来的那个按钮弹回来
  document.addEventListener('click', event => {
    const button = on() && event.target.closest?.('.play-main');
    if (button) setTimeout(() => {
      const fresh = $('.player:not([hidden]) .play-main');
      if (fresh && fresh !== button) bounce(fresh);
    }, 0);
  }, true);

  document.addEventListener('pointerdown', press, { passive: true });
  document.addEventListener('pointerup', release, { passive: true });
  document.addEventListener('pointercancel', release, { passive: true });

  // 手指碰到一课的卡片时，先把封面图取来
  document.addEventListener('pointerdown', event => {
    const id = on() && lessonOf(event.target.closest?.('.home a')?.getAttribute('href'));
    if (id) new Image().src = Number(id) === 11 ? 'media/trial11/taxi.webp' : `media/roleplay/${id.padStart(2, '0')}/scene.webp`;
  }, { passive: true });

  // 点了页面里的链接：记下点的是哪张图；滚动位置由 app.js 管，浏览器不要先滚一次，不然封面的位置会算错
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[href^="#"]');
    if (!link || !on()) return;
    if (link.closest('.home')) origin = link.matches('.home-resume') ? '.home-resume' : '.home-lesson';
    if (link.closest('.sidebar, .bottom-nav')) origin = null;
    try { history.scrollRestoration = 'manual'; } catch { /* 不支持时照原来的样子 */ }
  }, true);
  window.addEventListener('pagehide', () => { try { history.scrollRestoration = 'auto'; } catch { /* 同上 */ } });
  window.addEventListener('popstate', event => { systemBack = event.hasUAVisualTransition === true; }, true);

  calm.addEventListener?.('change', () => settle());
  contrast.addEventListener?.('change', () => settle());

  return {
    navigate, settle, choose,
    get on() { return on(); }
  };
})();
