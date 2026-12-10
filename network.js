let peer = null;
let conn = null;
let myColor = null;

function initPeer() {
  peer = new Peer();
  peer.on('open', id => {
    document.getElementById('myPeerId').value = id;
  });
  peer.on('connection', connection => {
    conn = connection;
    myColor = 'w';
    setupConnection();
    startNewGame(false);
  });
}

function connectToPeer() {
  const targetId = document.getElementById('joinPeerId').value.trim();
  if (!targetId) return;
  conn = peer.connect(targetId);
  myColor = 'b';
  setupConnection();
}

function setupConnection() {
  document.getElementById('netStatus').textContent =
    `Connected! Playing as ${myColor === 'w' ? 'White' : 'Black'}`;

  conn.on('data', data => {
    if (data.type === 'start') {
      document.getElementById('modeSelect').value = data.mode;
      document.getElementById('timeSelect').value = data.mins;
      startNewGame(true);
    } else if (data.type === 'move') {
      makeMove(data.move, true);
    }
  });
}

function copyId() {
  const el = document.getElementById('myPeerId');
  el.select();
  document.execCommand('copy');
  const netStatus = document.getElementById('netStatus');
  const prevText = netStatus.textContent;
  netStatus.textContent = 'Room ID copied to clipboard!';
  setTimeout(() => {
    netStatus.textContent = prevText;
  }, 2000);
}
