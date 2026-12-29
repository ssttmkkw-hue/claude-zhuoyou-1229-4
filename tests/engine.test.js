// 运行：node --test tests/engine.test.js
const test = require('node:test'), A = require('node:assert/strict'), E = require('../js/engine.js');
const at = E.at;
// 用端口串（上右下左）找朝向，便于书写棋盘
const ori = (id, e) => { const o = E.ORI[id].find(o => E.shape(id, o).e.join('') === e); A.notEqual(o, undefined, id + e); return o; };
const G = list => { const g = Array(49).fill(null); list.forEach(([x, y, id, e]) => { g[at(x, y)] = { id, o: ori(id, e), r: 1 }; }); return g; };

test('骰面、出口与分值表符合原作', () => {
  A.equal(E.DIE_A.length, 6); A.equal(E.DIE_B.length, 3); A.equal(E.SPECIALS.length, 6);
  A.equal(E.EXITS.length, 12);
  A.equal(E.EXITS.filter(x => x.t === 'R').length, 6);
  A.deepEqual([2,3,4,5,6,7,8,9,10,11,12].map(E.exitValue), [4,8,12,16,20,24,28,32,36,40,45]);
  A.equal(E.exitValue(1), 0);
  A.deepEqual(Object.values(E.MODES).map(m => m.rounds), [7, 6, 6]);
});

test('旋转四次复原；弯泵站需要镜像共 8 向', () => {
  const s = E.shape('channelL', 0).e.join('');
  let e = s; for (let i = 0; i < 4; i++) e = e[3] + e.slice(0, 3);
  A.equal(e, s);
  A.equal(E.ORI.pumpL.length, 8); A.equal(E.ORI.channelI.length, 2);
  A.equal(E.ORI.channelT.length, 4); A.equal(E.ORI.s2.length, 1); A.equal(E.ORI.over.length, 2);
});

test('放置：须接出口或已有水路，类型须匹配', () => {
  const g = G([]);
  A.equal(E.options(g, at(3, 3), 'channelI').length, 0);       // 悬空
  A.equal(E.options(g, at(1, 0), 'channelI').length, 1);       // 接上方水渠口
  A.equal(E.options(g, at(1, 0), 'pipeI').length, 0);          // 铜管横放未接，竖放撞水渠口
  A.equal(E.fit(g, at(1, 0), 'pumpI', ori('pumpI', 'P.R.')), -1);
  A.equal(E.fit(g, at(1, 0), 'pumpI', ori('pumpI', 'R.P.')), 1);
  const h = G([[1, 0, 'channelI', 'R.R.']]);
  A.equal(E.fit(h, at(1, 1), 'pipeI', ori('pipeI', 'P.P.')), -1);
  A.equal(E.fit(h, at(1, 1), 'channelL', ori('channelL', 'RR..')), 1);
  A.equal(E.fit(h, at(1, 0), 'channelI', 0), -1);              // 占用
});

test('边缘非出口处不是漏口；朝空格或无口邻格是漏口', () => {
  const g = G([[1, 0, 'channelL', 'R..R'], [0, 0, 'channelL', 'RR..']]);
  A.equal(E.leaks(g).length, 0);
  const h = G([[1, 0, 'channelL', 'R..R']]);
  A.deepEqual(E.leaks(h), [{ c: 1, d: 3, dead: false }]);
  const k = G([[1, 0, 'channelL', 'R..R'], [0, 0, 'pipeI', 'P.P.']]);
  A.equal(E.leaks(k).filter(l => l.dead).length, 1);
  A.equal(E.leaks(k).length, 2);
});

test('闭环不会重复计分', () => {
  const g = G([[1, 0, 'channelT', 'RR.R'], [2, 0, 'channelL', '..RR'], [2, 1, 'channelL', 'R..R'],
    [1, 1, 'channelT', '.RRR'], [0, 0, 'channelL', '.RR.'], [0, 1, 'channelL', 'RR..']]);
  const s = E.score(g, 'base');
  A.equal(s.nets.length, 0);
  A.equal(s.channel.length, 6);
  A.equal(s.leaks.length, 1);
});

test('跨线桥不换乘，泵站换乘', () => {
  // 左侧(0,1)铜管口 → (1,1) ← 上方(1,0)水渠口
  const pipe = [0, 1, 'pipeI', '.P.P'], ch = [1, 0, 'channelI', 'R.R.'];
  A.equal(E.score(G([pipe, ch, [1, 1, 'over', 'RPRP']]), 'base').nets.length, 0);
  const s = E.score(G([pipe, ch, [1, 1, 'pumpL', 'R..P']]), 'base');
  A.equal(s.nets.length, 1); A.equal(s.exits, 4);
  A.equal(s.channel.length, 2); A.equal(s.pipe.length, 2); A.equal(s.leaks.length, 0);
  A.equal(s.total, 8);
});

test('断开后再连通', () => {
  const l = [[1, 0, 'channelI', 'R.R.'], [1, 1, 'pumpL', 'R..P'], [0, 1, 'pipeI', '.P.P']];
  A.equal(E.score(G([l[0], l[2]]), 'base').exits, 0);
  A.equal(E.score(G(l), 'base').exits, 4);
});

test('十二出口全通得 45 分，中心 9 分', () => {
  const l = [];
  for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) l.push([x, y, 's5', 'RPRP']); // 纵向水渠、横向铜管
  const g = G(l), set = (x, y, id, e) => { g[at(x, y)] = { id, o: ori(id, e), r: 1 }; };
  A.equal(E.score(g, 'base').nets[0].exits.length, 8); // 四边中点的端口类型不符
  set(3, 0, 's1', 'PPRP'); set(3, 6, 's1', 'RPPP'); set(0, 3, 's0', 'RPRR'); set(6, 3, 's0', 'RRRP');
  const s = E.score(g, 'base');
  A.equal(s.nets.length, 1); A.equal(s.nets[0].exits.length, 12); A.equal(s.exits, 45);
  A.equal(s.center.length, 9); A.equal(s.leaks.length, 0);
});

test('最长线路不计分支；特殊泵站不打断水渠', () => {
  const g = G([[0, 3, 'channelI', '.R.R'], [1, 3, 's0', 'PRRR'], [2, 3, 'channelI', '.R.R'], [1, 4, 'channelI', 'R.R.']]);
  A.equal(E.longest(g, 'R').length, 3);
});

test('特殊水路：每轮一条、全局三条、不可重复', () => {
  const s = E.newGame('x', 'base');
  const auto = src => { const p = E.placements(s, src), c = Object.keys(p)[0]; return E.place(s, src, +c, p[c][0]); };
  A.ok(auto('s0')); A.equal(E.available(s, 's1'), false);
  s.used = [0]; s.cur = []; A.equal(E.available(s, 's0'), false); A.ok(E.available(s, 's1'));
  s.used = [0, 1, 2]; A.equal(E.specialState(s, 3), 'max');
});

test('四颗骰能放必放；不能放时可以结束', () => {
  const s = E.newGame('a', 'base');
  A.equal(E.endRound(s), false);
  A.equal(E.pending(s).length, 4);
  s.grid = Array.from({ length: 49 }, () => ({ id: 's5', o: 0, r: 1 }));
  A.equal(E.pending(s).length, 0); A.ok(E.endRound(s)); A.equal(s.round, 2);
});

test('改放被依赖的组件：其余组件必须仍有依托', () => {
  const s = E.newGame('a', 'base');
  s.cur = [{ src: 'd1', id: 'channelI', c: at(1, 1), o: 0 }];
  A.equal(E.board(s).dropped.length, 1); // 单独存在时悬空
  const p = E.placements(s, 's2', s.cur);
  A.deepEqual(Object.keys(p).map(Number), [at(1, 0)]);
});

test('溪流：不接出口、可独立、两端到边 +3', () => {
  const g = G([]);
  A.ok(E.options(g, at(3, 3), 'riverI').length === 2);
  A.equal(E.fit(g, at(1, 0), 'riverI', ori('riverI', 'W.W.')), -1);
  const h = G([0, 1, 2, 3, 4, 5, 6].map(y => [2, y, 'riverI', 'W.W.']));
  A.equal(E.score(h, 'river').extraPts, 10);
  h[at(2, 6)] = null;
  const s = E.score(h, 'river'); A.equal(s.extraPts, 6); A.equal(s.leaks.length, 1);
  A.equal(E.score(G([[2, 3, 'riverR', 'WRWR'], [1, 3, 'channelI', '.R.R'], [0, 3, 'channelI', '.R.R'], ...[3, 4, 5, 6].map(x => [x, 3, 'channelI', '.R.R'])]), 'river').exits, 4);
});

test('云池：三面自动灌满、开口不扣分、渡口连网、最小池计分', () => {
  const g = G([[2, 3, 'lake1', '.L..'], [4, 3, 'lake1', '...L'], [3, 2, 'lake1', '..L.']]);
  A.deepEqual(E.flood(g, 2), [at(3, 3)]); A.equal(g[at(3, 3)].id, 'lake4');
  const s = E.score(g, 'lake'); A.equal(s.extraPts, 4); A.equal(s.leaks.length, 0);
  g[at(6, 6)] = { id: 'lake1', o: 0, r: 1 }; A.equal(E.score(g, 'lake').extraPts, 1);
  const f = G([[1, 0, 'pierR', 'R.L.'], [1, 1, 'lake2', 'L..L'], [0, 1, 'pierP', '.L.P']]);
  const t = E.score(f, 'lake'); A.equal(t.exits, 4); A.equal(t.extraPts, 3);
});

test('同种子骰面一致，三种模式共用路线骰', () => {
  A.deepEqual(E.rolls('云', 'river'), E.rolls('云', 'river'));
  A.deepEqual(E.rolls('云', 'river').map(r => r.slice(0, 4)), E.rolls('云', 'base').slice(0, 6));
  A.notDeepEqual(E.rolls('1', 'base'), E.rolls('2', 'base'));
});

test('骰面分布大致均匀', () => {
  const n = {};
  for (let i = 0; i < 2000; i++) E.rolls('s' + i, 'base').forEach(r => r.slice(0, 3).forEach(d => { n[d] = (n[d] || 0) + 1; }));
  Object.values(n).forEach(v => A.ok(Math.abs(v - 7000) < 400, String(v)));
});

test('随机自动对局：不变量、存档往返、最后一轮结束', () => {
  let k = 1; const rnd = () => (k = k * 48271 % 2147483647) / 2147483647;
  for (const mode of ['base', 'river', 'lake']) for (let i = 0; i < 60; i++) {
    let s = E.newGame('g' + i, mode), guard = 0;
    while (!s.done) {
      A.ok(++guard < 10);
      const src = ['d0', 'd1', 'd2', 'd3', 'd4', 'd5', 's' + (rnd() * 6 | 0)].sort(() => rnd() - .5);
      for (const x of [...src, ...src]) {
        if (!E.available(s, x)) continue;
        const p = E.placements(s, x), c = Object.keys(p);
        if (!c.length) continue;
        const pick = c[rnd() * c.length | 0], os = p[pick];
        A.ok(E.place(s, x, +pick, os[rnd() * os.length | 0]));
      }
      const copy = E.restore(JSON.parse(JSON.stringify(s)));
      A.deepEqual(copy, s);
      A.ok(E.endRound(s));
      A.ok(s.used.length <= 3 && new Set(s.used).size === s.used.length);
      const r = E.score(s.grid, mode);
      A.ok(r.linked <= 12 && r.center.length <= 9);
    }
    A.equal(s.round, E.MODES[mode].rounds); A.equal(E.endRound(s), false);
    A.ok(E.restore(JSON.parse(JSON.stringify(s))).done);
  }
});

test('坏存档返回 null', () => {
  A.equal(E.restore(null), null); A.equal(E.restore({ v: 1 }), null);
  const s = E.newGame('a', 'base'); s.cur = [{ src: 'd0', c: 24, o: 0 }]; A.equal(E.restore(s), null);
});

/* 官方规则书的示例棋盘：每格写作「上右下左」端口，空格为 -。跨线桥与对边泵站端口相同，泵站加 * */
const B = rows => {
  const g = Array(49).fill(null);
  rows.forEach((row, y) => row.trim().split(/\s+/).forEach((p, x) => {
    if (p === '-') return;
    const e = p.replace('*', ''), id = Object.keys(E.TILES).find(k => (k === 's5') === p.endsWith('*') && E.ORI[k].some(o => E.shape(k, o).e.join('') === e));
    A.ok(id, `没有这种组件 ${x},${y} ${p}`); g[at(x, y)] = { id, o: ori(id, e), r: 1 };
  }));
  return g;
};
// 逐格拿起再放回：示例里的每一块都应是合法放置
const legalBoard = g => g.forEach((t, c) => { if (!t || t.id === 'lake4') return; const h = g.slice(); h[c] = null; A.ok(E.options(h, c, t.id).includes(t.o), '不合法 ' + c); });

test('规则书第 8、9 页示例：网络 32、公路 8、铁路 5、中心 6、错误 5', () => {
  const g = B([
    '-    R.R. -    P.P. RPRP -    -',
    '.P.P RPRP .P.P PPRP R..P -    -',
    '-    R.R. -    RR.. .R.R ..RR -',
    '.R.R RR.R ..RR -    -    RRR. .R.R',
    '-    -    R.R. .RP. RRRR RPPR -',
    '.P.P .PPP R..P P.P. -    PP.. .P.P',
    '-    P.R. -    PPP. .P.P ..RP -']);
  legalBoard(g);
  const s = E.score(g, 'base');
  A.deepEqual(s.nets.map(n => n.exits.length), [6, 4]);
  A.deepEqual([s.exits, s.channel.length, s.pipe.length, s.center.length, s.leaks.length, s.total], [32, 8, 5, 6, 5, 46]);
});

test('规则书第 11 页示例：短河两端到边得 8 分，胜过 7 格长河；错误 5', () => {
  const g = B([
    '-    .WW. W..W P.P. .WW. RWRW -',
    '.P.P WPWP .PPP P..P W.W. RR.. RPPR',
    '.W.W W..W P.P. -    WW.. ..WW P.P.',
    '.RRR .R.R PRPR* -   .RR. WRWR PRPR',
    'R.P. -    P.P. -    RPRP WPWP P.PP',
    'PP.P ..RP PP.. ..PP R.R. -    PP..',
    '-    R.R. -    P.P. RR.. ..RR -']);
  legalBoard(g);
  const s = E.score(g, 'river');
  A.deepEqual([s.extraPts, s.extra.length, s.riverEnds, s.leaks.length], [8, 5, true, 5]);
});

test('规则书第 12 页示例：渡口连成 8 口与 4 口两网共 40 分，最小湖 3 分，中间格自动灌满', () => {
  const g = B([
    '-    R.P. -    PPP. .P.P R..P -',
    '.P.P PP.P ..PP P.L. -    PPRR .P.P',
    '.RR. .R.R PLLR -    .R.L R.RR -',
    'RR.R .RRR .L.R LL.L ...L RR.. .R.R',
    '-    R.RR -    -    -    ..L. -',
    '.P.P RPRP .P.P .PPP .L.P LPRL .P.P',
    '-    R.R. -    P.P. -    R.R. -']);
  A.deepEqual(E.flood(g, 1), [at(3, 2)]);
  legalBoard(g);
  const s = E.score(g, 'lake');
  A.deepEqual(s.nets.map(n => n.exits.length), [8, 4]);
  A.deepEqual([s.exits, s.extraPts, s.leaks.length], [40, 3, 3]);
});
