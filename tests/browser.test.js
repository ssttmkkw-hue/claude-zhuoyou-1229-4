// 无头浏览器全流程检查（零依赖，直接走 Chrome 调试协议，file:// 打开）
// 运行：node tests/browser.test.js [截图目录]   可用 CHROME 指定浏览器路径
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), A = require('assert/strict');
const shots = process.argv[2], url = 'file://' + path.resolve(__dirname, '../index.html');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yd-'));
const ch = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', '--user-data-dir=' + dir, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ws0 = await new Promise(r => { let b = ''; ch.stderr.on('data', d => { b += d; const m = b.match(/ws:\/\/\S+/); if (m) r(m[0]); }); });
  const port = new URL(ws0).port, page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0; const wait = {}, errors = [], requests = [];
  ws.onmessage = m => { const d = JSON.parse(m.data);
    if (d.id) { wait[d.id](d.result || d); delete wait[d.id]; }
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
    if (d.method === 'Network.requestWillBeSent') requests.push(d.params.request.url); };
  const cmd = (method, params = {}) => new Promise(r => { wait[++id] = r; ws.send(JSON.stringify({ id, method, params })); });
  const ev = async x => { const r = await cmd('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw Error(x + ' → ' + JSON.stringify(r.exceptionDetails.exception)); return r.result.value; };
  const shot = async n => { if (!shots) return; fs.mkdirSync(shots, { recursive: true }); const r = await cmd('Page.captureScreenshot'); fs.writeFileSync(path.join(shots, n + '.png'), Buffer.from(r.data, 'base64')); };
  const size = (w, h, mobile = true) => cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  // 真实指针点击元素中心，并确认没有被遮挡
  const click = async s => {
    const p = await ev(`(()=>{const e=document.querySelector(${JSON.stringify(s)});if(!e)return null;e.scrollIntoView({block:'nearest'});const r=(e.querySelector('.hit')||e).getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,h=document.elementFromPoint(x,y);return{x,y,ok:e.contains(h)}})()`);
    A.ok(p, '找不到 ' + s); A.ok(p.ok, '被遮挡 ' + s);
    for (const type of ['mousePressed', 'mouseReleased']) await cmd('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
  };
  const layout = async n => {
    const r = await ev(`(()=>{const small=[...document.querySelectorAll('button,input')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&(r.width<43.5||r.height<43.5)}).map(e=>e.outerHTML.slice(0,80)+e.getBoundingClientRect().width+'x'+e.getBoundingClientRect().height);
      const play=document.querySelector('#app.play'),b=document.querySelector('.acts'),c=document.querySelector('.hit');
      return{over:document.documentElement.scrollWidth-innerWidth,small,bottom:play?innerHeight-b.getBoundingClientRect().bottom:0,cell:c?c.getBoundingClientRect().width:0,clip:play?play.scrollHeight-play.clientHeight:0}})()`);
    A.ok(r.over <= 0, n + ' 横向溢出 ' + r.over); A.deepEqual(r.small, [], n); A.ok(r.bottom >= 0 && r.clip <= 1, n + ' 底部被裁 ' + JSON.stringify(r)); return r;
  };
  const text = s => ev(`document.querySelector(${JSON.stringify(s)})?.innerText`);
  const state = () => ev(`JSON.parse(localStorage.getItem('yunduan.game'))`);
  await cmd('Page.enable'); await cmd('Runtime.enable'); await cmd('Network.enable');
  await size(390, 844);
  await cmd('Page.navigate', { url }); await sleep(400);

  // 各尺寸布局
  for (const [w, h] of [[320, 568], [360, 640], [390, 844], [430, 932]]) {
    await size(w, h);
    await cmd('Page.navigate', { url }); await sleep(250);
    await layout('首页' + w); await shot('home-' + w);
    await click('[data-a=tutorial]');
    for (let i = 0; i < 8; i++) { await layout('教程' + w + '-' + i); if (w === 390 || w === 320) await shot(`tut-${w}-${i + 1}`); await click('.tut .two button:last-child'); }
    await click('[data-v=lake]'); await ev(`document.querySelector('#seed').value='布局'`); await click('[data-a=new]');
    if (await ev('dlg.open')) await click('#dlg .risk');
    const r = await layout('对局' + w); console.log(`  ${w}×${h} 棋格 ${r.cell.toFixed(1)}px`);
    await click('[data-v=d0]'); await click('[data-c][tabindex="0"]'); await layout('预览' + w); await shot('play-' + w);
    await click('[data-a=confirm]');
  }
  // 教程试放：先放错，再重来接通；不影响存档
  const goTry = async () => { await cmd('Page.navigate', { url }); await sleep(250); await click('[data-a=tutorial]'); for (let i = 0; i < 3; i++) await click('[data-a=next]'); A.equal(await ev('app.className'), 'try'); };
  await size(390, 844); await goTry();
  const saved = JSON.stringify(await state());
  await click('[data-c="5"]'); A.match(await text('.say'), /接不通/); await click('[data-a=tryok]'); A.match(await text('.say'), /还没接通/);
  await click('[data-a=tryreset]'); await click('[data-c="22"]'); A.match(await text('.say'), /旋转/);
  for (let i = 0; i < 4 && !/两端/.test(await text('.say')); i++) await click('[data-c="22"]');
  await shot('try-preview'); await click('[data-a=tryok]'); A.match(await text('.say'), /得 4 分/); A.equal(await ev(`document.querySelectorAll('.bloom').length`), 2); await shot('try-done');
  A.equal(JSON.stringify(await state()), saved);
  A.equal(await ev(`document.querySelector('[data-c="22"]').getAttribute('aria-label')`), '第2列第4行，弯水渠，水渠朝上、左');
  A.equal(await ev(`document.querySelector('[data-c="21"]').getAttribute('aria-label')`), '第1列第4行，直水渠，水渠朝右、左，左侧水渠花园已连通');
  for (const [w, h] of [[568, 320], [844, 390]]) { await size(w, h); await goTry(); await layout('横屏试放' + w); await click('[data-c="22"]'); await click('[data-a=tryturn]'); await shot('land-try-' + w);
    A.ok(await ev('document.documentElement.scrollHeight<=innerHeight'), '横屏试放页需要滚动 ' + w);
    await click('[data-a=home]'); await click('[data-a=tutorial]');
    for (let i = 0; i < 8; i++) { await layout('横屏教程' + w + '-' + i); A.ok(await ev('document.documentElement.scrollHeight<=innerHeight'), `横屏教程第 ${i + 1} 页需要滚动 ${w}`); await shot(`land-tut-${w}-${i + 1}`); await click('.tut .two button:last-child'); }
    await click('[data-a=tutorial]'); }
  await click('[data-a=home]');
  console.log('✔ 教程试放、棋格读屏文字');

  console.log('✔ 四种手机尺寸：无横向溢出、按钮≥44px、无遮挡');

  // 横屏手机：棋盘在左、操作在右
  for (const [w, h] of [[568, 320], [667, 331], [844, 390], [932, 430]]) {
    await size(w, h); await cmd('Page.navigate', { url }); await sleep(250); await layout('横屏首页' + w); await shot('land-home-' + w);
    await click('[data-a=resume]'); await click('[data-v=d1]'); await click('[data-c][tabindex="0"]');
    const r = await layout('横屏对局' + w); console.log(`  横屏 ${w}×${h} 棋格 ${r.cell.toFixed(1)}px`); await shot('land-play-' + w);
    const b = await ev(`[document.querySelector('.stage').getBoundingClientRect().right,document.querySelector('.bar').getBoundingClientRect().left]`); A.ok(b[0] <= b[1], '横屏棋盘与操作区重叠');
    await click('[data-a=score]'); await layout('横屏明细' + w); await click('[data-a=back]');
  }
  // 模拟刘海与底部横条：按钮不得进入安全区
  for (const [w, h, i] of [[390, 844, { top: 47, bottom: 34, left: 0, right: 0 }], [844, 390, { top: 0, bottom: 21, left: 47, right: 47 }]]) {
    await size(w, h); await cmd('Emulation.setSafeAreaInsetsOverride', { insets: i }); await cmd('Page.navigate', { url }); await sleep(250); await click('[data-a=resume]'); await layout('安全区' + w);
    const b = await ev(`(()=>{const r=[...document.querySelectorAll('button,.board')].map(e=>e.getBoundingClientRect());return[Math.min(...r.map(x=>x.top)),innerWidth-Math.max(...r.map(x=>x.right)),innerHeight-Math.max(...r.map(x=>x.bottom)),Math.min(...r.map(x=>x.left))]})()`);
    [i.top, i.right, i.bottom, i.left].forEach((v, k) => A.ok(b[k] >= v - .5, `安全区${w} 第${k}边 ${b[k]} < ${v}`)); await shot('safe-' + w);
  }
  await cmd('Emulation.setSafeAreaInsetsOverride', { insets: {} });
  console.log('✔ 四种横屏尺寸与模拟安全区');

  // 退出确认、续局
  await click('[data-a=quit]'); await sleep(50); await shot('quit'); await click('#dlg .main'); A.equal(await ev('app.className'), 'play');
  await click('[data-a=quit]'); await click('#dlg button:nth-child(2)'); A.match(await text('.main'), /继续/);
  await click('[data-a=resume]'); A.equal((await state()).cur.length, 1);
  console.log('✔ 退出确认与续局');

  // 三种模式打完整局（只用界面点击）
  await size(390, 844);
  for (const mode of ['base', 'river', 'lake']) {
    await cmd('Page.navigate', { url }); await sleep(250);
    await click(`[data-v=${mode}]`); await ev(`document.querySelector('#seed').value='seed-${mode}'`); await click('[data-a=new]'); if (await ev('dlg.open')) await click('#dlg .risk');
    const rounds = await ev(`Engine.MODES.${mode}.rounds`);
    for (let r = 1; r <= rounds; r++) {
      if (r === 1) { await click('[data-a=end]'); A.equal((await state()).round, 1, '必放骰未放不得结束'); }
      for (const src of ['d0', 'd1', 'd2', 'd3', 'd4', 'd5', 's' + (r - 1), 'd0', 'd1', 'd2', 'd3']) {
        if (!await ev(`!!document.querySelector('[data-v=${src}]')&&!document.querySelector('[data-v=${src}]').classList.contains('off')`)) continue;
        await click(`[data-v=${src}]`);
        // 选接入最多、得分最高的位置
        const best = await ev(`(()=>{const s=JSON.parse(localStorage.getItem('yunduan.game')),p=Engine.placements(s,'${src}'),g=Engine.board(s).grid,id=Engine.idOf(s,'${src}');let b=null;for(const c in p)p[c].forEach((o,k)=>{const h=g.slice();h[c]={id,o,r:1};const v=Engine.score(h,s.mode).total;if(!b||v>b.v)b={c:+c,k,v}});return b})()`);
        if (!best) continue;
        await click(`[data-c="${best.c}"]`);
        for (let k = 0; k < best.k; k++) await click('[data-a=rotate]');
        await sleep(260);
        const n = (await state()).cur.length;
        await click('[data-a=confirm]');
        await ev(`document.querySelector('.acts .main').click()`); // 连点
        const s = await state(); A.equal(s.cur.length, n + 1); A.equal(s.round, r, '连点不得结束本轮');
      }
      if (r === 1) {
        const a = (await state()).cur; await click('[data-a=undo]'); A.equal((await state()).cur.length, a.length - 1); // 撤销
        const id = a[a.length - 1]; await click(`[data-v=${id.src}]`); await click(`[data-c="${id.c}"]`); await sleep(260);
        const want = await ev(`(()=>{const s=JSON.parse(localStorage.getItem('yunduan.game'));return Engine.placements(s,'${id.src}')[${id.c}].indexOf(${id.o})})()`);
        for (let k = 0; k < want; k++) await click('[data-a=rotate]');
        await click('[data-a=confirm]');
        const first = (await state()).cur[0]; await click(`[data-c="${first.c}"]`); A.match(await text('[data-a=undo]'), /取消/); // 改放并取消
        await click('[data-a=undo]'); A.equal((await state()).cur.length, a.length);
      }
      await sleep(460); if (r === rounds - 1) await shot('late-' + mode);
      if (r === 3) { await cmd('Page.navigate', { url }); await sleep(250); await click('[data-a=resume]'); A.equal(await text('.bar b'), `${r}/${rounds}`); } // 重开续局
      await click('[data-a=end]');
    }
    const s = await state(); A.equal(s.done, true);
    A.match(await text('h1'), /本局/); await layout('结算'); await shot('result-' + mode);
    const total = await ev(`Engine.score(${JSON.stringify(s.grid)},'${mode}').total`);
    A.equal((await text('.sum b')).replace('−', '-'), String(total));
    const sum = await ev(`[...document.querySelectorAll('.list button b')].reduce((a,b)=>a+Number(b.innerText.replace('−','-')),0)`); A.equal(sum, total);
    await click('[data-v=ch]'); A.equal(await ev(`document.querySelectorAll('.foc').length`), await ev(`Engine.score(${JSON.stringify(s.grid)},'${mode}').channel.length`));
    if (mode === 'base') await shot('focus');
    await click('[data-v=ch]');
    const read = await ev(`[...document.querySelectorAll('.board .cell[role=img]')].map(e=>[+e.dataset.c,e.getAttribute('aria-label'),e.hasAttribute('tabindex')])`); // 结算棋盘逐格可朗读
    A.equal(read.length, s.grid.filter((t, c) => t || [1, 3, 5, 7, 13, 21, 27, 35, 41, 43, 45, 47].includes(c)).length);
    read.forEach(([c, l, tab]) => { A.equal(tab, false); A.match(l, s.grid[c] ? /第\d轮/ : /空格.*花园/); });
    for (let r = rounds - 1; r >= 1; r--) { // 逐轮回看
      await click('[data-a=step][data-v="-1"]');
      const want = await ev(`Engine.score(${JSON.stringify(s.grid.map(t => t && t.r <= r ? t : null))},'${mode}').total`);
      A.equal((await text('.sum b')).replace('−', '-'), String(want)); A.match(await text('h1'), new RegExp(String(Math.abs(total))));
      A.equal(await ev(`document.querySelectorAll('.board .rn').length`), s.grid.filter(t => t && t.r <= r).length);
      if (r === 3) { await layout('回看'); await shot('replay-' + mode); await size(844, 390); await layout('横屏回看'); await shot('land-replay-' + mode); await size(390, 844); }
    }
    A.equal(await ev(`document.querySelector('[data-a=step][data-v="-1"]').disabled`), true);
    for (let r = 1; r < rounds; r++) await click('[data-a=step][data-v="1"]');
    A.equal((await text('.sum b')).replace('−', '-'), String(total));
    await sleep(460); await click('[data-a=retry]'); const t = await state(); A.equal(t.seed, s.seed); A.equal(t.round, 1);
    console.log(`✔ ${mode} 全局 ${rounds} 轮：${total} 分；明细合计一致；同种子重试`);
  }
  // 返回键：历史后退逐级返回，对局中先确认
  const back = async () => { await ev('history.back()'); await sleep(120); };
  const isHome = () => ev(`!!document.querySelector('.home')`);
  await cmd('Page.navigate', { url }); await sleep(250);
  await click('[data-a=tutorial]'); await click('[data-a=next]'); await back(); A.equal(await isHome(), true, '教程返回首页');
  await click('[data-a=resume]'); await click('[data-a=score]'); await back(); A.equal(await ev('app.className'), 'play', '明细返回对局');
  await back(); A.equal(await ev('dlg.open'), true); A.equal(await ev('app.className'), 'play'); await back(); A.equal(await ev('dlg.open'), false); A.equal(await ev('app.className'), 'play');
  await back(); await click('#dlg button:nth-child(2)'); await sleep(120); A.equal(await isHome(), true); A.equal(await ev('history.state'), null);
  await ev(`document.querySelector('[data-a=resume]').click();document.querySelector('[data-a=quit]').click();document.querySelector('#dlg button:nth-child(2)').click();document.querySelector('[data-a=resume]').click()`); // 退出后立刻再进
  await sleep(150); A.equal(await ev('dlg.open'), false); A.equal(await ev('app.className'), 'play'); await back(); A.equal(await ev('dlg.open'), true); await click('#dlg .main');
  const deep = await ev('history.length'); for (let i = 0; i < 3; i++) { await click('[data-a=quit]'); await click('#dlg button:nth-child(2)'); await sleep(100); await click('[data-a=resume]'); } A.equal(await ev('history.length'), deep, '历史记录不堆积');
  console.log('✔ 返回键逐级返回');

  // 战绩：三局各一条；从战绩重试不得直接覆盖未完成的对局
  await click('[data-v=d0]'); await click('[data-c][tabindex="0"]'); await sleep(260); await click('[data-a=confirm]');
  const unfinished = JSON.stringify(await state());
  await click('[data-a=quit]'); await click('#dlg button:nth-child(2)'); await sleep(100);
  await click('[data-a=records]'); A.equal(await ev(`document.querySelectorAll('[data-a=open]').length`), 3); await layout('战绩'); await shot('records');
  await click('[data-a=open][data-v="2"]'); A.match(await text('.top'), /seed-base/); await layout('战绩回看'); await sleep(460); await click('[data-a=retry]'); A.equal(await ev('dlg.open'), true); await click('#dlg .main'); A.equal(JSON.stringify(await state()), unfinished);
  await back(); A.equal(await text('h1'), '战绩'); await back(); A.equal(await isHome(), true);

  // 同题挑战：打开链接、接受、打完后比分；同种子次数
  const bot = async () => { for (let i = 0; i < 9 && !(await state()).done; i++) { // 引擎代打到只剩最后一次「结束」
    await ev(`(()=>{const s=JSON.parse(localStorage.getItem('yunduan.game'));for(;;){for(let p;(p=Engine.pending(s)).length;){const a=Engine.placements(s,'d'+p[0]),c=Object.keys(a)[0];Engine.place(s,'d'+p[0],+c,a[c][0])}if(s.round===Engine.MODES[s.mode].rounds)break;Engine.endRound(s)}localStorage.setItem('yunduan.game',JSON.stringify(s))})()`);
    await cmd('Page.navigate', { url: 'about:blank' }); await cmd('Page.navigate', { url }); await sleep(250); await click('[data-a=resume]'); await click('[data-a=end]'); } };
  await cmd('Page.navigate', { url: 'about:blank' }); await cmd('Page.navigate', { url: url + '#base/-3/' + encodeURIComponent('云<b>1') }); await sleep(250);
  A.match(await text('.invite'), /基础局，对方得了 −3 分/); A.equal(await ev(`document.querySelector('#seed').value`), '云<b>1'); A.equal(await ev('location.hash'), ''); await layout('挑战首页'); await shot('invite');
  await click('[data-a=new]'); await click('#dlg .risk'); A.equal((await state()).seed, '云<b>1'); A.equal((await state()).mode, 'base'); await bot();
  const first = await ev(`Engine.score(JSON.parse(localStorage.getItem('yunduan.game')).grid,'base').total`);
  A.match(await text('.versus'), first > -3 ? /你赢了/ : first === -3 ? /打平/ : /还差/); A.doesNotMatch(await text('.versus'), /玩过/);
  await sleep(460); await click('[data-a=retry]'); await bot(); A.match(await text('.versus'), /玩过 2 次/); await layout('同题结算'); await shot('versus');
  await ev(`Object.defineProperty(navigator,'clipboard',{value:{writeText:t=>(window.copied=t,Promise.resolve())},configurable:true})`); await click('[data-a=share]'); await sleep(30);
  A.match(await ev('copied'), /种子 云<b>1，我得了/); A.match(await text('#toast'), /已复制/);
  await ev(`Object.defineProperty(navigator,'clipboard',{value:undefined})`); await click('[data-a=share]'); A.match(await ev(`dlg.querySelector('textarea').value`), /种子 云<b>1/); await shot('copy'); await click('#dlg .main');
  // 对局中粘贴链接：回到首页，原对局保留；坏链接忽略
  await sleep(460); await click('[data-a=again]'); await ev(`location.hash='#river/40/abc'`); await sleep(150); A.match(await text('.invite'), /溪流扩展，对方得了 40 分/); A.equal((await state()).done, false);
  await click('[data-a=resume]'); A.equal(await ev('app.className'), 'play'); await click('[data-a=quit]'); await click('#dlg button:nth-child(2)'); await sleep(100);
  for (const h of ['#river/40/%E4%B', '#foo/1/x', '#base/x/1']) { await cmd('Page.navigate', { url: 'about:blank' }); await cmd('Page.navigate', { url: url + h }); await sleep(200); A.equal(await ev(`!!document.querySelector('.invite')`), false, h); }
  await click('[data-a=records]'); A.equal(await ev(`document.querySelectorAll('[data-a=open]').length`), 5); await click('[data-a=wipe]'); await click('#dlg .risk'); A.equal(await ev(`!!document.querySelector('[data-a=records]')`), false); A.equal((await state()).done, false);
  await click('[data-a=resume]');
  console.log('✔ 战绩、同题挑战链接与比分');

  // 键盘
  await ev(`document.querySelector('[data-v=d0]').focus()`);
  const press = async key => { const k = { Enter: ['Enter', 13, '\r'], r: ['KeyR', 82, 'r'], Escape: ['Escape', 27], ArrowRight: ['ArrowRight', 39], ArrowDown: ['ArrowDown', 40] }[key]; for (const type of ['keyDown', 'keyUp']) await cmd('Input.dispatchKeyEvent', { type, key, code: k[0], windowsVirtualKeyCode: k[1], text: type === 'keyDown' ? k[2] : undefined }); };
  await press('Enter'); await ev(`document.querySelector('[data-c][tabindex="0"]').focus()`); await press('Enter'); await press('r');
  A.equal(await ev(`!!document.querySelector('[data-a=confirm]')`), true); await press('Escape'); A.equal(await ev(`!!document.querySelector('[data-a=confirm]')`), false);
  await ev(`document.querySelector('[data-c="0"]').focus()`); await press('ArrowRight'); await press('ArrowDown'); A.equal(await ev('document.activeElement.dataset.c'), '8');
  await press('ArrowDown'); await press('Enter'); A.equal(await ev('app.className'), 'play');
  console.log('✔ 键盘操作');

  await size(1280, 800, false); await layout('桌面'); await click('[data-v=d1]'); await shot('desktop');
  // 存储不可用 + 减少动态
  await cmd('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const { identifier } = await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(window,'localStorage',{get(){throw new Error('blocked')}})` });
  await cmd('Page.navigate', { url }); await sleep(250); await click('[data-a=new]'); A.equal(await ev('app.className'), 'play');
  await click('[data-a=quit]'); await click('#dlg button:nth-child(2)'); A.equal(await ev(`getComputedStyle(document.querySelector('.t.wetR .r4')).animationName`), 'none');
  await cmd('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  console.log('✔ 存储不可用时可玩；减少动态效果生效');
  // 跨线桥只有水渠一线连通时，铜管不得显示为已连通；首页示例无漏口
  A.deepEqual(await ev(`(()=>{const g=Array(49).fill(null);for(let y=0;y<7;y++)g[y*7+1]={id:y===3?'over':'channelI',o:0};const d=document.createElement('div');d.innerHTML=Art.board(g);return[d.querySelectorAll('.wetR').length,d.querySelectorAll('.wetP').length]})()`), [7, 0]);
  // 坏存档
  await cmd('Page.navigate', { url }); await sleep(200); await ev(`localStorage.setItem('yunduan.game','{"v":1,"seed":"a"}')`); await cmd('Page.navigate', { url }); await sleep(200); A.equal(await text('h1'), '云端送水');
  A.deepEqual(errors, []); A.deepEqual(requests.filter(u => !/^(file|data):/.test(u)), []);
  console.log('✔ 无脚本错误、无网络请求');
})().then(() => 0, e => { console.error('✖', e.stack); return 1; }).then(c => { ch.on('exit', () => { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); process.exit(c); }); ch.kill(); });
