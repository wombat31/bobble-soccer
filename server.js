const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;

// 1. Serve index.html
const server = http.createServer((req, res) => {
  const filePath = path.join(__dirname, 'index.html');
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(500);
      res.end('Error loading index.html');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(content);
  });
});

// 2. WebSocket Relay Server
const wss = new WebSocketServer({ server });
const rooms = new Map(); // roomCode -> { host: ws, guest: ws }

wss.on('connection', (ws) => {
  ws.roomCode = null;
  ws.role = null;

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch (e) {
      return;
    }

    // Host creates a room
    if (msg.t === 'create') {
      const code = msg.code;
      rooms.set(code, { host: ws, guest: null });
      ws.roomCode = code;
      ws.role = 'host';
      return;
    }

    // Guest joins a room
    if (msg.t === 'join') {
      const room = rooms.get(msg.code);
      if (!room) {
        ws.send(JSON.stringify({ t: 'err', m: `Room ${msg.code} not found.` }));
        return;
      }
      room.guest = ws;
      ws.roomCode = msg.code;
      ws.role = 'guest';
      // Tell guest they're in; guest will immediately send 'hi'
      ws.send(JSON.stringify({ t: 'joined' }));
      return;
    }

    // Relay all other packets directly to the opponent in the same room
    const room = rooms.get(ws.roomCode);
    if (!room) return;
    const target = ws.role === 'host' ? room.guest : room.host;
    if (target && target.readyState === 1) {
      target.send(raw.toString());
    }
  });

  ws.on('close', () => {
    if (!ws.roomCode) return;
    const room = rooms.get(ws.roomCode);
    if (!room) return;
    if (ws.role === 'host') rooms.delete(ws.roomCode);
    else if (ws.role === 'guest') room.guest = null;
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Server listening on port ${PORT}`);
});