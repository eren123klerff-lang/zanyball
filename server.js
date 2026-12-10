const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const htmlPath = path.join(__dirname, 'zanyball.html');

const httpServer = http.createServer((req, res) => {
  fs.readFile(htmlPath, (err, data) => {
    if (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('zanyball.html bulunamadi.');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server: httpServer });

let nextId = 1;
const players = new Map(); // id -> { id, name, team: 'red'|'spectators'|'blue', x, y, vx, vy, kickHeld, kickTrigger, ws }
let ballState = { x: 480, y: 270, vx: 0, vy: 0 };

function getRoster() {
  return Array.from(players.values()).map(p => ({
    id: p.id,
    name: p.name,
    team: p.team
  }));
}

function broadcast(payload, exceptId = null) {
  const raw = JSON.stringify(payload);
  for (const [id, p] of players.entries()) {
    if (id === exceptId) continue;
    if (p.ws && p.ws.readyState === 1) {
      p.ws.send(raw);
    }
  }
}

wss.on('connection', (ws) => {
  const id = nextId++;
  const defaultName = `Player_${id}`;

  // Odaya giren herkes otomatik SPECTATORS sütununa atılır
  const entry = {
    id,
    name: defaultName,
    team: 'spectators',
    x: 480,
    y: 270,
    vx: 0,
    vy: 0,
    kickHeld: false,
    kickTrigger: false,
    ws
  };
  players.set(id, entry);

  ws.send(JSON.stringify({
    type: 'welcome',
    id,
    roster: getRoster(),
    ball: ballState
  }));

  broadcast({
    type: 'roster',
    roster: getRoster()
  });

  ws.on('message', (msg) => {
    let data;
    try { data = JSON.parse(msg.toString()); } catch { return; }

    const p = players.get(id);
    if (!p) return;

    if (data.type === 'set_name' && typeof data.name === 'string') {
      const clean = data.name.trim().slice(0, 16);
      if (clean) {
        p.name = clean;
        broadcast({ type: 'roster', roster: getRoster() });
      }
    }

    if (data.type === 'move_team' && ['red', 'spectators', 'blue'].includes(data.team)) {
      const target = data.id ? players.get(data.id) || p : p;
      target.team = data.team;
      if (data.team === 'blue') { target.x = 260; target.y = 270; target.vx = 0; target.vy = 0; }
      else if (data.team === 'red') { target.x = 700; target.y = 270; target.vx = 0; target.vy = 0; }
      else { target.x = -999; target.y = -999; target.vx = 0; target.vy = 0; }
      broadcast({ type: 'roster', roster: getRoster() });
    }

    if (data.type === 'state') {
      p.x = Number(data.x) || p.x;
      p.y = Number(data.y) || p.y;
      p.vx = Number(data.vx) || 0;
      p.vy = Number(data.vy) || 0;
      p.kickHeld = Boolean(data.kickHeld);
      p.kickTrigger = Boolean(data.kickTrigger);

      if (data.ball && p.team !== 'spectators') {
        ballState = {
          x: Number(data.ball.x) || ballState.x,
          y: Number(data.ball.y) || ballState.y,
          vx: Number(data.ball.vx) || 0,
          vy: Number(data.ball.vy) || 0
        };
      }

      broadcast({
        type: 'peer_state',
        id: p.id,
        team: p.team,
        x: p.x,
        y: p.y,
        vx: p.vx,
        vy: p.vy,
        kickHeld: p.kickHeld,
        kickTrigger: p.kickTrigger,
        ball: ballState
      }, id);
    }
  });

  ws.on('close', () => {
    players.delete(id);
    broadcast({ type: 'roster', roster: getRoster() });
  });
});

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`ZANYBALL sunucusu calisiyor -> http://localhost:${PORT}`);
});