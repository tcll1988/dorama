/**
 * 文法页「図でまとめる」：每个语法点最后放一张思维导图，开头放「図で見る」按钮。
 *
 * 图的内容在 data.js，颜色和字体用 app.css 开头的变量。
 * 图里每一句是 class="tap-line"、data-line=录音编号，点了由 app.js 播放（和「教科書の説明」一样），
 * 所以男女声、语速、重复、播放条都跟着页面的设置走，这里不另外放音频。
 * 全部关掉：index.html 删掉这三行（grammar-map.css、data.js、grammar-map.js）。
 */
window.DoramaMap = (() => {
  const TEXT = {
    title: '図でまとめる',
    hint: '図の中国語をタップすると、音声が流れます。中国語をかくして、思い出してみましょう。',
    cover: '中国語をかくす',
    show: '答えを見る',
    jump: '図で見る'
  };

  // 画布宽 340；中间的词在左时，各支从 BRANCH 开始，到 RIGHT 为止
  const WIDTH = 340, BRANCH = 84, RIGHT = 336;
  const SIZE = { zh: 21, py: 13.5, jp: 13.5 };
  const LINE = 46;   // 一行（拼音＋汉字）的高度

  const escape = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const bare = text => text.replace(/[。，？！、（）() ]/g, '');
  const sum = list => list.reduce((a, b) => a + b, 0);

  /* ---------- 文字和线 ---------- */

  const fonts = {};
  let pen2d;
  function textWidth(kind, text, size) {
    if (!pen2d) {
      pen2d = document.createElement('canvas').getContext('2d');
      const css = getComputedStyle(document.documentElement);
      Object.assign(fonts, { zh: css.getPropertyValue('--cn'), py: css.getPropertyValue('--latin'), jp: css.getPropertyValue('--jp') });
    }
    pen2d.font = `${size}px ${fonts[kind]}`;
    return pen2d.measureText(text).width;
  }

  const chinese = new Set(['zh', 'hub']);
  const text = (kind, x, y, content, size, anchor = 'start') =>
    `<text class="gm-${kind}"${chinese.has(kind) ? ' lang="zh-Hans"' : ''} x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}">${escape(content)}</text>`;

  // 一条枝：浅蓝粗线上面一条深蓝细线。先画完所有粗线再画细线，交叉的地方才干净
  const branches = paths => ['gm-band', 'gm-line'].map(name => paths.map(d => `<path class="${name}" d="${d}"/>`).join('')).join('');

  const svg = (height, content, label) =>
    `<svg viewBox="0 0 ${WIDTH} ${Math.ceil(height)}" role="group" aria-label="${escape(label)}">${content}</svg>`;

  /* ---------- 一句话 / 一个词 ---------- */

  // '我~Wǒ 是*~shì' → 一行行的词
  function parse(source) {
    const lines = [[]];
    for (const part of source.split(' ')) {
      if (part === '/') { lines.push([]); continue; }
      const [zh, py] = part.replace(/^\+/, '').split('~');
      lines.at(-1).push({ joined: part[0] === '+', key: zh.includes('*'), zh: zh.replace('*', ''), py: py.replace(/_/g, ' ') });
    }
    return lines;
  }
  const plain = source => bare(parse(source).flat().map(c => c.zh).join(''));

  // 写在枝上：拼音和汉字在线（y）的上面，日语在下面。太宽时整句一起缩小一点
  function wordHtml(word, ids, left, right, y, centered) {
    const lines = parse(word.text), room = right - left;
    let zhSize = SIZE.zh, pySize = SIZE.py;
    const measure = () => lines.map(line => line.map(c => Math.max(textWidth('zh', c.zh, zhSize), textWidth('py', c.py, pySize) + 1)));
    const total = (widths, line) => sum(widths) + sum(line.map((c, i) => i ? (c.joined ? 2 : 7) : 0));
    let widths = measure();
    const widest = Math.max(...widths.map((w, i) => total(w, lines[i])));
    if (widest > room) {
      zhSize *= room / widest;
      pySize = Math.max(12.5, pySize * room / widest);
      widths = measure();
    }

    let inner = '', longest = 0;
    lines.forEach((line, i) => {
      const length = total(widths[i], line), base = y - LINE * (lines.length - 1 - i);
      let x = centered ? (left + right - length) / 2 : left;
      longest = Math.max(longest, length);
      line.forEach((c, n) => {
        if (n) x += c.joined ? 2 : 7;
        const middle = x + widths[i][n] / 2;
        if (c.key) {
          const width = textWidth('zh', bare(c.zh), zhSize), start = middle - textWidth('zh', c.zh, zhSize) / 2;
          inner += `<rect class="gm-key" x="${start - 2}" y="${base - 28}" width="${width + 4}" height="25" rx="4"/>`;
        }
        inner += text('py', middle, base - 32, c.py, pySize, 'middle') + text('zh', middle, base - 9, c.zh, zhSize, 'middle');
        x += widths[i][n];
      });
    });

    const jp = word.jp.split('/'), top = y - LINE * lines.length, x = centered ? (left + right) / 2 : left;
    const coverX = centered ? x - longest / 2 - 4 : left - 2, label = `${plain(word.text)}　${jp.join('')}`;
    return `<g class="gm-word tap-line" tabindex="0" role="button" data-line="${escape(ids.get(plain(word.text)) || '')}" aria-label="${escape(label)}">
      <rect class="gm-hit" x="${left - 4}" y="${top - 1}" width="${room + 8}" height="${LINE * lines.length + 7 + jp.length * 17}" rx="6"/>
      <g class="gm-answer">${inner}</g>
      ${jp.map((t, i) => text('jp', x, y + 19 + i * 17, t, SIZE.jp, centered ? 'middle' : 'start')).join('')}
      <g class="gm-cover-box"><rect x="${coverX}" y="${top + 2}" width="${longest + 8}" height="${LINE * lines.length - 8}" rx="6"/>${text('tag', coverX + longest / 2 + 4, (top + y) / 2 + 4, '？', 17, 'middle')}</g>
    </g>`;
  }

  /* ---------- 中间的词 ---------- */

  const cellHeight = c => c === '…' ? 25 : 47;
  const uprightHeight = hub => sum([...hub].map(cellHeight)) + 8;

  function hubHtml(x, y, width, height, map, upright) {
    let html = `<rect class="gm-hub-box" x="${x}" y="${y}" width="${width}" height="${height}" rx="9"/>`;
    const middle = x + width / 2, length = [...map.hub].length;
    if (!upright) {
      return html + text('hub', middle, y + height / 2 + (length > 1 ? 9 : 13), map.hub, length > 2 ? 23 : length > 1 ? 26 : 36, 'middle')
        + text('py', middle, y - 8, map.py, SIZE.py, 'middle');
    }
    const py = map.py.split('/');
    let cell = y + 4;
    [...map.hub].forEach((c, i) => {
      html += c === '…' ? text('hub', middle, cell + 19, c, 24, 'middle')
        : text('hub', middle, cell + 26, c, 26, 'middle') + text('hub-py', middle, cell + 42, py[i], SIZE.py, 'middle');
      cell += cellHeight(c);
    });
    return html;
  }

  /* ---------- 整张图 ---------- */

  function clockHtml(x, y, [hour, minute]) {
    const hand = (degree, length) => `M${x} ${y}L${x + length * Math.sin(degree * Math.PI / 180)} ${y - length * Math.cos(degree * Math.PI / 180)}`;
    return `<circle class="gm-clock" cx="${x}" cy="${y}" r="18"/><path class="gm-hands" d="${hand((hour % 12 + minute / 60) * 30, 9)}${hand(minute * 6, 14)}"/>`
      + text('tag', x, y + 46, `${hour}:${String(minute).padStart(2, '0')}`, 14, 'middle');
  }

  // 中间的词在左，一个句型一支；同一支有几行时，从第一行往下接
  function treeHtml(map, ids, label) {
    const paths = [], starts = [];
    let y = 4, html = '';
    map.rows.forEach((row, index) => {
      const left = row.clock ? 146 : BRANCH + 10;
      if (index) y += 12;
      if (row.tag) {
        html += text('tag', left, y + 13, row.tag, SIZE.jp) + text('jp', left + textWidth('jp', row.tag, SIZE.jp) * 1.06 + 8, y + 13, row.note, 13);
        y += 19;
      }
      // 句子从左边开始写；单词分成等宽的格子
      const sentence = row.clock || row.lines.every(line => line.length === 1 && / [^+/]/.test(line[0].text));
      const columns = Math.max(row.columns || 0, ...row.lines.map(line => line.length));
      let first = 0;
      row.lines.forEach((line, n) => {
        y += LINE * Math.max(...line.map(word => parse(word.text).length)) + (row.clock && !n ? 4 : 0);
        if (n) {
          paths.push(`M${BRANCH} ${first}V${y - 12}Q${BRANCH} ${y} ${BRANCH + 12} ${y}H${RIGHT}`);
        } else {
          starts.push(first = y);
          if (row.clock) html += clockHtml(114, y - 26, row.clock);
        }
        if (sentence) {
          html += wordHtml(line[0], ids, left, RIGHT, y, false);
        } else {
          const unit = (RIGHT - left) / Math.max(columns, sum(line.map(word => word.span || 1)));
          let x = left;
          for (const word of line) {
            const end = x + unit * (word.span || 1);
            html += wordHtml(word, ids, x + 3, end - 3, y, true);
            x = end;
          }
        }
        y += Math.max(...line.map(word => word.jp.split('/').length)) * 17 + 9;
      });
    });

    const upright = [...map.hub].length > 1 && map.hub !== '(是)';
    const width = upright ? 50 : 54, height = upright ? uprightHeight(map.hub) : 54;
    const top = Math.max(upright ? 6 : 34, (starts[0] + starts.at(-1)) / 2 - 4 - height / 2);
    const arms = starts.map((end, i) => {
      const from = top + height / 2 + (i - (starts.length - 1) / 2) * Math.min(14, (height - 14) / starts.length);
      return `M${4 + width} ${from}C72 ${from} 66 ${end} ${BRANCH} ${end}H${RIGHT}`;
    });
    return svg(Math.max(y + 2, top + height + 6), branches([...arms, ...paths]) + hubHtml(4, top, width, height, map, upright) + html, label);
  }

  // 中间的词在正中，单词放在左右两列
  function sidesHtml(map, ids, label) {
    const pitch = 84, paths = [];
    let offset = 0, html = '', previous = 0;
    map.hubs.forEach((part, index) => {
      if (part.top) {
        html += text('tag', 54, 16, part.top[0], 14, 'middle') + text('tag', 286, 16, part.top[1], 14, 'middle');
        offset = 18;
      }
      const rows = part.words.length / 2, long = [...part.hub].length > 1;
      const width = part.upright ? 50 : long ? 76 : 60, height = part.upright ? uprightHeight(part.hub) : long ? 50 : 60;
      const center = offset + 54 + (rows - 1) * pitch / 2 - 6;
      part.words.forEach((word, i) => {
        const r = i >> 1, onRight = i % 2 === 1, y = offset + 54 + r * pitch;
        const from = center + (r - (rows - 1) / 2) * Math.min(15, (height - 16) / rows);
        const x = onRight ? 170 + width / 2 : 170 - width / 2, bend = onRight ? 240 : 100, middle = (x + bend) / 2;
        paths.push(`M${x} ${from}C${middle} ${from} ${middle} ${y} ${bend} ${y}H${onRight ? RIGHT : 4}`);
        html += wordHtml(word, ids, onRight ? 238 : 4, onRight ? RIGHT : 102, y, true);
      });
      if (index) paths.push(`M170 ${previous}V${center - height / 2 - 22}`);
      html += hubHtml(170 - width / 2, center - height / 2, width, height, part, part.upright);
      previous = center + height / 2;
      offset += rows * pitch + 14;
    });
    return svg(offset - 14, branches(paths) + html, label);
  }

  const wordsOf = map => map.hubs ? map.hubs.flatMap(part => part.words) : map.rows.flatMap(row => row.lines.flat());

  /* ---------- 放到页面上 ---------- */

  function setCover(slot, covered) {
    slot.querySelectorAll('.gm-word').forEach(word => word.classList.toggle('is-covered', covered));
    const button = slot.querySelector('.gm-cover');
    button.textContent = covered ? TEXT.show : TEXT.cover;
    button.setAttribute('aria-pressed', covered);
  }

  // items：这一课文法的录音条目（app.js 的 itemsFor）
  function mount(root, lessonId, items) {
    root?.querySelectorAll('.grammar-map-slot').forEach(slot => {
      const number = Number(slot.dataset.section) + 1, map = window.DRAMA_GRAMMAR_MAP?.[`${lessonId}-${number}`];
      const section = slot.closest('.grammar-section');
      if (!map || !section) return;
      const ids = new Map(items.filter(item => item.section === number).map(item => [bare(item.ch), item.id]));
      const label = section.querySelector('h3').textContent;
      slot.innerHTML = `
        <div class="gm">
          <div class="gm-head">
            <h4 tabindex="-1">${TEXT.title}</h4>
            <p>${TEXT.hint}</p>
            <button type="button" class="secondary gm-cover" aria-pressed="false">${TEXT.cover}</button>
          </div>
          ${map.hubs ? sidesHtml(map, ids, label) : treeHtml(map, ids, label)}
        </div>`;

      slot.querySelector('.gm-cover').addEventListener('click', event => setCover(slot, event.currentTarget.getAttribute('aria-pressed') !== 'true'));
      // 遮住的句子点一下就打开，同时由 app.js 播放
      slot.addEventListener('click', event => event.target.closest('.gm-word')?.classList.remove('is-covered'));
      slot.addEventListener('keydown', event => {
        const word = event.target.closest('.gm-word');
        if (!word || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        word.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      });

      const jump = document.createElement('button');
      jump.type = 'button';
      jump.className = 'secondary gm-jump';
      jump.textContent = TEXT.jump;
      jump.addEventListener('click', () => {
        const title = slot.querySelector('h4');
        title.focus({ preventScroll: true });
        title.scrollIntoView({ block: 'start', behavior: 'instant' });
      });
      section.querySelector('.grammar-listen')?.after(jump);
    });
  }

  // texts 给 tests/study-check.js 核对：这张图里的每一句（去掉标点）
  return { mount, texts: point => wordsOf(window.DRAMA_GRAMMAR_MAP[point]).map(word => plain(word.text)) };
})();
