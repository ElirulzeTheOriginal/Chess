// King is worth twice the Queen (18 points)
const PIECE_POINTS = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 18 };

const CHAOS_POOL = [
  { id: 'explosive', name: '💥 Explosive Captures: Captures destroy adjacent non-king pieces!' },
  { id: 'early_promo', name: '👑 Fast Promotion: Pawns promote on Rank 6 (or 3 for Black)!' },
  { id: 'knight_step', name: '🐴 Sidestep Knights: Knights can also step 1 square orthogonally!' },
  { id: 'pacifist', name: '🕊️ Ceasefire: No captures allowed for the next 2 turns!' },
  { id: 'reinforce', name: '🪂 Reinforcements: A random pawn just parachuted onto the board!' }
];

let board = [];
let turn = 'w';
let selected = null;
let legalMoves = [];
let gameMode = 'giveaway_timer';
let gameOver = false;
let turnCount = 0;
let activeChaos = [];
let pacifistTurns = 0;
let checks = { w: 0, b: 0 };
let lastMove = null;

// Timers
let wTime = 180;
let bTime = 180;
let totalMatchTime = 180;
let timerInterval = null;

function initBoard() {
  const back = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
  board = Array.from({ length: 8 }, () => Array(8).fill(null));
  for (let c = 0; c < 8; c++) {
    board[0][c] = 'b' + back[c];
    board[1][c] = 'bP';
    board[6][c] = 'wP';
    board[7][c] = 'w' + back[c];
  }
}

function startNewGame(isRemote = false) {
  gameMode = document.getElementById('modeSelect').value;
  const mins = parseInt(document.getElementById('timeSelect').value, 10);
  wTime = bTime = totalMatchTime = mins;
  turn = 'w';
  selected = null;
  legalMoves = [];
  gameOver = false;
  turnCount = 0;
  activeChaos = [];
  pacifistTurns = 0;
  checks = { w: 0, b: 0 };
  lastMove = null;
  initBoard();

  document.getElementById('chaosPanel').style.display =
    gameMode === 'totally_normal' ? 'block' : 'none';
  document.getElementById('chaosRulesList').innerHTML =
    '<div>Standard Chess... for now. Rule draft every 3 turns!</div>';

  startClock();
  updateStatus();
  render();

  if (!isRemote && conn && conn.open) {
    conn.send({ type: 'start', mode: gameMode, mins });
  }
}

function startClock() {
  clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    if (gameOver) return;
    if (turn === 'w') wTime--;
    else bTime--;

    updateClocks();

    if (wTime <= 0 || bTime <= 0) {
      if (gameMode === 'giveaway_timer') {
        evaluateGiveawayWinner();
      } else {
        endGame(wTime <= 0 ? 'Black wins on time!' : 'White wins on time!');
      }
    }
  }, 1000);
}

function updateClocks() {
  const fmt = s => {
    s = Math.max(0, s);
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };
  const flipped = myColor === 'b';
  const topEl = document.getElementById('topClock');
  const botEl = document.getElementById('bottomClock');
  topEl.textContent = fmt(flipped ? wTime : bTime);
  botEl.textContent = fmt(flipped ? bTime : wTime);

  const topColor = flipped ? 'w' : 'b';
  topEl.classList.toggle('active', turn === topColor && !gameOver);
  botEl.classList.toggle('active', turn !== topColor && !gameOver);
}

function calcPoints(color) {
  let pts = 0;
  let count = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p[0] === color) {
        pts += PIECE_POINTS[p[1]];
        count++;
      }
    }
  }
  return { pts, count };
}

function evaluateGiveawayWinner() {
  const w = calcPoints('w');
  const b = calcPoints('b');
  if (w.pts < b.pts) endGame(`Time's up! White wins with fewer points (${w.pts} vs ${b.pts})!`);
  else if (b.pts < w.pts) endGame(`Time's up! Black wins with fewer points (${b.pts} vs ${w.pts})!`);
  else if (w.count < b.count) endGame(`Points tied (${w.pts})! White wins with fewer pieces (${w.count} vs ${b.count})!`);
  else if (b.count < w.count) endGame(`Points tied (${b.pts})! Black wins with fewer pieces (${b.count} vs ${w.count})!`);
  else endGame(`Time's up! Exact tie on points (${w.pts}) and pieces!`);
}

function endGame(msg) {
  gameOver = true;
  clearInterval(timerInterval);
  document.getElementById('statusBox').innerHTML = `<strong>Game Over:</strong> ${msg}`;
  updateClocks();
}

function hasChaos(id) {
  return gameMode === 'totally_normal' && activeChaos.some(r => r.id === id);
}

function getPseudoMoves(r, c, bState = board) {
  const piece = bState[r][c];
  if (!piece) return [];
  const color = piece[0];
  const type = piece[1];
  const moves = [];

  const add = (nr, nc) => {
    if (nr < 0 || nr > 7 || nc < 0 || nc > 7) return false;
    const target = bState[nr][nc];
    if (target && target[0] === color) return false;
    if (target && pacifistTurns > 0) return false;
    moves.push({ from: [r, c], to: [nr, nc], capture: !!target });
    return !target;
  };

  if (type === 'P') {
    const dir = color === 'w' ? -1 : 1;
    const startRow = color === 'w' ? 6 : 1;
    if (bState[r + dir]?.[c] === null) {
      moves.push({ from: [r, c], to: [r + dir, c], capture: false });
      if (r === startRow && bState[r + 2 * dir]?.[c] === null) {
        moves.push({ from: [r, c], to: [r + 2 * dir, c], capture: false });
      }
    }
    for (const dc of [-1, 1]) {
      const target = bState[r + dir]?.[c + dc];
      if (target && target[0] !== color && pacifistTurns === 0) {
        moves.push({ from: [r, c], to: [r + dir, c + dc], capture: true });
      }
    }
  } else if (type === 'N') {
    const jumps = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
    jumps.forEach(([dr, dc]) => add(r + dr, c + dc));
    if (hasChaos('knight_step')) {
      [[-1,0],[1,0],[0,-1],[0,1]].forEach(([dr, dc]) => add(r + dr, c + dc));
    }
  } else if (type === 'K') {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr || dc) add(r + dr, c + dc);
      }
    }
  } else {
    const dirs = [];
    if (type === 'R' || type === 'Q') dirs.push([-1,0],[1,0],[0,-1],[0,1]);
    if (type === 'B' || type === 'Q') dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
    for (const [dr, dc] of dirs) {
      let nr = r + dr;
      let nc = c + dc;
      while (add(nr, nc)) {
        nr += dr;
        nc += dc;
      }
    }
  }
  return moves;
}

function isKingInCheck(color, bState) {
  let kr = -1;
  let kc = -1;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (bState[r][c] === color + 'K') {
        kr = r;
        kc = c;
      }
    }
  }
  if (kr === -1) return true;
  const opp = color === 'w' ? 'b' : 'w';
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (bState[r][c]?.[0] === opp) {
        const oppMoves = getPseudoMoves(r, c, bState);
        if (oppMoves.some(m => m.to[0] === kr && m.to[1] === kc)) return true;
      }
    }
  }
  return false;
}

function getAllLegalMoves(color) {
  let all = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (board[r][c]?.[0] === color) {
        const pseudo = getPseudoMoves(r, c, board);
        for (const m of pseudo) {
          const copy = board.map(row => [...row]);
          copy[m.to[0]][m.to[1]] = copy[m.from[0]][m.from[1]];
          copy[m.from[0]][m.from[1]] = null;
          if (gameMode === 'atomic' && m.capture) {
            let ownKingAlive = false;
            for (let rr = 0; rr < 8; rr++) {
              for (let cc = 0; cc < 8; cc++) {
                if (Math.abs(rr - m.to[0]) <= 1 && Math.abs(cc - m.to[1]) <= 1) {
                  if (copy[rr][cc]?.[1] !== 'P') copy[rr][cc] = null;
                }
                if (copy[rr][cc] === color + 'K') ownKingAlive = true;
              }
            }
            if (ownKingAlive) all.push(m);
          } else if (!isKingInCheck(color, copy)) {
            all.push(m);
          }
        }
      }
    }
  }

  // Forced capture rule for Mode 1
  if (gameMode === 'giveaway_timer') {
    const captures = all.filter(m => m.capture);
    if (captures.length > 0) return captures;
  }
  return all;
}

function makeMove(move, isRemote = false) {
  if (gameOver) return;
  const [fr, fc] = move.from;
  const [tr, tc] = move.to;
  const piece = board[fr][fc];
  const color = piece[0];
  const opp = color === 'w' ? 'b' : 'w';

  board[tr][tc] = piece;
  board[fr][fc] = null;
  lastMove = move;

  // Pawn Promotion
  const promoRank = hasChaos('early_promo') ? (color === 'w' ? 2 : 5) : (color === 'w' ? 0 : 7);
  if (piece[1] === 'P' && ((color === 'w' && tr <= promoRank) || (color === 'b' && tr >= promoRank))) {
    board[tr][tc] = color + (gameMode === 'giveaway_timer' ? 'N' : 'Q');
  }

  // Atomic or Chaos Explosion
  if (move.capture && (gameMode === 'atomic' || hasChaos('explosive'))) {
    for (let r = tr - 1; r <= tr + 1; r++) {
      for (let c = tc - 1; c <= tc + 1; c++) {
        if (r >= 0 && r < 8 && c >= 0 && c < 8) {
          const target = board[r][c];
          if (!target) continue;
          if (gameMode === 'atomic' && target[1] !== 'P') board[r][c] = null;
          if (hasChaos('explosive') && target[1] !== 'K') board[r][c] = null;
        }
      }
    }
  }

  turnCount++;
  if (pacifistTurns > 0) pacifistTurns--;

  // Totally Normal Chess: Draft rule every 3 turns
  if (gameMode === 'totally_normal' && turnCount % 3 === 0) {
    triggerChaosRule();
  }

  // Check special win conditions
  if (gameMode === 'atomic') {
    const oppKing = board.flat().includes(opp + 'K');
    if (!oppKing) {
      render();
      return endGame(`${color === 'w' ? 'White' : 'Black'} blew up the enemy King!`);
    }
  }

  if (gameMode === 'koth' && piece[1] === 'K' && (tr === 3 || tr === 4) && (tc === 3 || tc === 4)) {
    render();
    return endGame(`${color === 'w' ? 'White' : 'Black'} reached the hill and wins!`);
  }

  if (gameMode === 'giveaway_timer') {
    const myRemaining = calcPoints(color);
    // Win immediately if only the King remains (1 piece, 18 points)
    if (myRemaining.count <= 1) {
      render();
      return endGame(`${color === 'w' ? 'White' : 'Black'} shed all non-King pieces and wins immediately!`);
    }
  }

  turn = opp;
  selected = null;
  legalMoves = [];

  if (isKingInCheck(turn, board)) {
    checks[color]++;
    if (gameMode === 'threecheck' && checks[color] >= 3) {
      render();
      return endGame(`${color === 'w' ? 'White' : 'Black'} delivered 3 checks and wins!`);
    }
  }

  const nextLegal = getAllLegalMoves(turn);
  if (nextLegal.length === 0) {
    render();
    if (isKingInCheck(turn, board)) {
      if (gameMode === 'giveaway_timer') {
        return evaluateGiveawayWinner();
      }
      return endGame(`Checkmate! ${color === 'w' ? 'White' : 'Black'} wins!`);
    } else {
      return endGame('Stalemate! Draw.');
    }
  }

  if (!isRemote && conn && conn.open) {
    conn.send({ type: 'move', move });
  }

  updateStatus();
  render();
}

function triggerChaosRule() {
  const rule = CHAOS_POOL[Math.floor(Math.random() * CHAOS_POOL.length)];
  if (!activeChaos.some(r => r.id === rule.id)) {
    activeChaos.push(rule);
  }
  if (rule.id === 'pacifist') pacifistTurns = 2;
  if (rule.id === 'reinforce') {
    const empties = [];
    for (let r = 2; r <= 5; r++) {
      for (let c = 0; c < 8; c++) {
        if (!board[r][c]) empties.push([r, c]);
      }
    }
    if (empties.length > 0) {
      const [rr, cc] = empties[Math.floor(Math.random() * empties.length)];
      board[rr][cc] = (Math.random() < 0.5 ? 'w' : 'b') + 'P';
    }
  }
  const list = document.getElementById('chaosRulesList');
  list.innerHTML = activeChaos.map(r => `<div>• ${r.name}</div>`).join('');
}

function updateStatus() {
  const w = calcPoints('w');
  const b = calcPoints('b');
  const flipped = myColor === 'b';

  document.getElementById('topName').textContent = flipped ? 'White' : 'Black';
  document.getElementById('bottomName').textContent = flipped ? 'Black' : 'White';
  document.getElementById('topMeta').textContent = flipped
    ? `${w.pts} pts (${w.count} pcs)` : `${b.pts} pts (${b.count} pcs)`;
  document.getElementById('bottomMeta').textContent = flipped
    ? `${b.pts} pts (${b.count} pcs)` : `${w.pts} pts (${w.count} pcs)`;

  const allMoves = getAllLegalMoves(turn);
  const forcedCap = gameMode === 'giveaway_timer' && allMoves.some(m => m.capture);
  let extra = '';
  if (forcedCap) extra = ' ⚠️ <strong>FORCED CAPTURE!</strong>';
  if (gameMode === 'threecheck') extra += ` (Checks — W: ${checks.w}/3, B: ${checks.b}/3)`;
  if (pacifistTurns > 0) extra += ` 🕊️ Ceasefire (${pacifistTurns} turns left)`;

  document.getElementById('statusBox').innerHTML =
    `<strong>${turn === 'w' ? 'White' : 'Black'}</strong> to move.${extra}`;
}

function onSquareClick(r, c) {
  if (gameOver) return;
  if (myColor && turn !== myColor) return;

  const chosen = legalMoves.find(m => m.to[0] === r && m.to[1] === c);
  if (chosen) {
    makeMove(chosen);
    return;
  }

  const piece = board[r][c];
  if (piece && piece[0] === turn) {
    selected = [r, c];
    const all = getAllLegalMoves(turn);
    legalMoves = all.filter(m => m.from[0] === r && m.from[1] === c);
  } else {
    selected = null;
    legalMoves = [];
  }
  render();
}

function render() {
  const boardEl = document.getElementById('board');
  boardEl.innerHTML = '';
  const flipped = myColor === 'b';

  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 8; j++) {
      const r = flipped ? 7 - i : i;
      const c = flipped ? 7 - j : j;
      const sq = document.createElement('div');
      sq.className = `sq ${(r + c) % 2 === 0 ? 'light' : 'dark'}`;

      if (gameMode === 'koth' && (r === 3 || r === 4) && (c === 3 || c === 4)) {
        sq.classList.add('koth-center');
      }
      if (selected && selected[0] === r && selected[1] === c) {
        sq.classList.add('selected');
      }
      if (lastMove && ((lastMove.from[0] === r && lastMove.from[1] === c) || (lastMove.to[0] === r && lastMove.to[1] === c))) {
        sq.classList.add('last-move');
      }

      const moveHint = legalMoves.find(m => m.to[0] === r && m.to[1] === c);
      if (moveHint) {
        sq.classList.add(moveHint.capture ? 'legal-capture' : 'legal-move');
      }

      const p = board[r][c];
      if (p) sq.innerHTML = getPieceSVG(p);

      sq.onclick = () => onSquareClick(r, c);
      boardEl.appendChild(sq);
    }
  }
  updateClocks();
}

// Initialize App
document.getElementById('newGameBtn').onclick = () => {
  myColor = conn && conn.open ? myColor : null;
  startNewGame(false);
};

initPeer();
startNewGame();
