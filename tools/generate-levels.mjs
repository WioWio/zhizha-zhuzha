const CAP = 4;

const PALETTE = ['pink', 'brown', 'orange', 'green', 'blue', 'purple', 'lavender', 'yellow', 'red'];

const SPECS = [
  { colors: ['pink', 'blue', 'green', 'orange'], steps: 18, min: 7, max: 11, done: 1 },
  { colors: ['red', 'yellow', 'purple', 'lavender'], steps: 26, min: 9, max: 13, done: 1 },
  { colors: ['pink', 'blue', 'yellow', 'green', 'purple'], steps: 28, min: 10, max: 15, done: 1 },
  { colors: ['red', 'orange', 'blue', 'lavender', 'brown'], steps: 34, min: 12, max: 17, done: 0 },
  { colors: ['pink', 'green', 'yellow', 'brown', 'purple'], steps: 36, min: 13, max: 18, done: 0 },
  { colors: ['pink', 'red', 'orange', 'green', 'blue', 'purple'], steps: 40, min: 14, max: 19, done: 0 },
  { colors: ['yellow', 'lavender', 'brown', 'green', 'blue', 'red'], steps: 46, min: 15, max: 21, done: 0 },
  { colors: ['pink', 'orange', 'yellow', 'purple', 'blue', 'brown'], steps: 52, min: 16, max: 22, done: 0 },
  { colors: ['red', 'pink', 'green', 'lavender', 'orange', 'blue'], steps: 58, min: 17, max: 24, done: 0 },
];

function clone(state) {
  return state.map((tube) => tube.slice());
}

function key(state) {
  return state.map((tube) => tube.join('.')).join('|');
}

function topRun(tube) {
  if (!tube.length) return { color: null, count: 0 };
  const color = tube[tube.length - 1];
  let count = 0;
  for (let i = tube.length - 1; i >= 0 && tube[i] === color; i -= 1) count += 1;
  return { color, count };
}

function isDone(tube) {
  return tube.length === CAP && tube.every((color) => color === tube[0]);
}

function isSolved(state) {
  return state.every((tube) => tube.length === 0 || isDone(tube));
}

function same(a, b) {
  return key(a) === key(b);
}

function forwardMoves(state) {
  const moves = [];
  for (let x = 0; x < state.length; x += 1) {
    const src = state[x];
    const run = topRun(src);
    if (!run.count || isDone(src)) continue;
    for (let y = 0; y < state.length; y += 1) {
      if (x === y) continue;
      const dst = state[y];
      const space = CAP - dst.length;
      if (space <= 0) continue;
      if (dst.length && dst[dst.length - 1] !== run.color) continue;
      if (!dst.length && run.count === src.length) continue;
      moves.push({ x, y, k: Math.min(run.count, space), color: run.color });
    }
  }
  return moves;
}

function applyForward(state, move) {
  const next = clone(state);
  const chunk = next[move.x].splice(next[move.x].length - move.k, move.k);
  if (chunk.some((color) => color !== move.color)) throw new Error('bad chunk');
  next[move.y].push(...chunk);
  return next;
}

function backwardMoves(state) {
  const moves = [];
  for (let y = 0; y < state.length; y += 1) {
    const dest = state[y];
    const run = topRun(dest);
    if (!run.count) continue;
    for (let k = 1; k <= run.count; k += 1) {
      const revealsForeign = k === run.count && k !== dest.length;
      if (revealsForeign) continue;
      for (let x = 0; x < state.length; x += 1) {
        if (x === y) continue;
        const src = state[x];
        if (src.length + k > CAP) continue;
        const srcRun = topRun(src);
        const sourceRun = src.length === 0 || srcRun.color === run.color ? srcRun.count + k : k;
        const space = CAP - dest.length + k;
        if (Math.min(sourceRun, space) !== k) continue;
        const srcAll = src.length === 0 || src.every((color) => color === run.color);
        if (k === dest.length && srcAll) continue;
        moves.push({ x, y, k, color: run.color });
      }
    }
  }
  return moves;
}

function applyBackward(state, move) {
  const next = clone(state);
  const chunk = next[move.y].splice(next[move.y].length - move.k, move.k);
  next[move.x].push(...chunk);
  return next;
}

function assertReversible(state, move) {
  const prev = applyBackward(state, move);
  const legal = forwardMoves(prev).find((item) => item.x === move.x && item.y === move.y && item.k === move.k);
  if (!legal) throw new Error(`not reversible ${JSON.stringify(move)} from ${key(prev)}`);
  const back = applyForward(prev, legal);
  if (!same(back, state)) throw new Error('roundtrip failed');
}

function solved(colors) {
  return [...colors.map((color) => Array(CAP).fill(color)), [], []];
}

function scramble(colors, steps) {
  let state = solved(colors);
  for (let i = 0; i < steps; i += 1) {
    const moves = backwardMoves(state);
    if (!moves.length) break;
    const weighted = [];
    for (const move of moves) {
      const src = state[move.x];
      const stacks = src.length > 0 && src[src.length - 1] !== move.color;
      const copies = stacks ? 5 : 1;
      for (let c = 0; c < copies; c += 1) weighted.push(move);
    }
    const move = weighted[Math.floor(Math.random() * weighted.length)];
    assertReversible(state, move);
    state = applyBackward(state, move);
  }
  return state;
}

function tidy(state) {
  const filled = state.filter((tube) => tube.length);
  const empty = state.filter((tube) => !tube.length);
  for (let i = filled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [filled[i], filled[j]] = [filled[j], filled[i]];
  }
  return [...filled, ...empty];
}

function solve(start, nodeLimit) {
  if (isSolved(start)) return [];
  const queue = [start];
  const parent = new Map([[key(start), null]]);
  let head = 0;
  while (head < queue.length) {
    if (parent.size > nodeLimit) return null;
    const state = queue[head];
    head += 1;
    for (const move of forwardMoves(state)) {
      const next = applyForward(state, move);
      const nextKey = key(next);
      if (parent.has(nextKey)) continue;
      parent.set(nextKey, { prev: key(state), move });
      if (isSolved(next)) {
        const path = [];
        let cursor = nextKey;
        while (parent.get(cursor)) {
          path.push(parent.get(cursor).move);
          cursor = parent.get(cursor).prev;
        }
        path.reverse();
        return path;
      }
      queue.push(next);
    }
  }
  return null;
}

function stats(state) {
  return {
    empty: state.filter((tube) => tube.length === 0).length,
    done: state.filter((tube) => isDone(tube)).length,
  };
}

function countsOk(state, colors) {
  const counts = Object.fromEntries(colors.map((color) => [color, 0]));
  for (const tube of state) {
    for (const color of tube) {
      if (!(color in counts)) return false;
      counts[color] += 1;
    }
  }
  return colors.every((color) => counts[color] === CAP);
}

const levels = [];
for (let index = 0; index < SPECS.length; index += 1) {
  const spec = SPECS[index];
  let best = null;
  const started = Date.now();
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const state = tidy(scramble(spec.colors, spec.steps + attempt));
    if (!countsOk(state, spec.colors) || isSolved(state)) continue;
    const info = stats(state);
    if (info.empty < 1 || info.done > spec.done) continue;
    const path = solve(state, 180000);
    if (!path) continue;
    const score = path.length < spec.min ? (spec.min - path.length) * 5 : path.length > spec.max ? (path.length - spec.max) * 2 : 0;
    const emptyBonus = info.empty >= 2 ? 0 : 3;
    const candidate = { state, moves: path.length, empty: info.empty, done: info.done, score: score + emptyBonus };
    if (!best || candidate.score < best.score || (candidate.score === best.score && candidate.empty > best.empty)) {
      best = candidate;
    }
    if (candidate.score === 0) break;
  }
  if (!best) throw new Error(`no level for ${index + 1}`);
  let cursor = clone(best.state);
  for (const move of solve(best.state, 180000)) cursor = applyForward(cursor, move);
  if (!isSolved(cursor)) throw new Error(`replay failed on ${index + 1}`);
  levels.push(best);
  console.log(
    `level ${index + 1}: moves=${best.moves} empty=${best.empty} done=${best.done} in ${Date.now() - started}ms`,
  );
}

console.log(JSON.stringify(levels.map((level) => level.state)));
