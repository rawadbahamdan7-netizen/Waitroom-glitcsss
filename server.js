const express = require('express');
const { WebSocketServer } = require('ws');
const http = require('http');
const path = require('path');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.static(__dirname));
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'index.html')));

const rooms = {};

function send(ws, data) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(data));
}

wss.on('connection', (ws) => {
  ws.roomCode = null;
  ws.role = null;
  ws.name = null;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    switch (msg.type) {

      case 'create_room': {
        const code = String(Math.floor(1000 + Math.random() * 9000));
        rooms[code] = { hostWs: ws, guests: [] };
        ws.roomCode = code;
        ws.role = 'host';
        send(ws, { type: 'room_created', code });
        break;
      }

      case 'join_room': {
        const { code, name } = msg;
        if (!rooms[code]) { send(ws, { type: 'error', msg: 'الكود غير صحيح' }); return; }
        if (rooms[code].guests.length >= 2) { send(ws, { type: 'error', msg: 'الغرفة ممتلئة' }); return; }
        if (rooms[code].guests.find(g => g.name === name)) { send(ws, { type: 'error', msg: 'الاسم مستخدم' }); return; }
        ws.roomCode = code;
        ws.role = 'guest';
        ws.name = name;
        rooms[code].guests.push({ name, ws });
        send(ws, { type: 'joined', code, name });
        send(rooms[code].hostWs, {
          type: 'guests_update',
          guests: rooms[code].guests.map(g => g.name)
        });
        break;
      }

      case 'press_button': {
        const code = ws.roomCode;
        if (!code || !rooms[code]) return;
        const now = new Date();
        const time = now.toTimeString().slice(0, 8);
        send(rooms[code].hostWs, { type: 'notification', notif: { name: ws.name, time } });
        break;
      }

      case 'end_session': {
        const code = ws.roomCode;
        if (!code || !rooms[code]) return;
        wss.clients.forEach(c => {
          if (c.roomCode === code && c !== ws && c.readyState === 1)
            c.send(JSON.stringify({ type: 'session_ended' }));
        });
        delete rooms[code];
        break;
      }
    }
  });

  ws.on('close', () => {
    const code = ws.roomCode;
    if (!code || !rooms[code]) return;
    if (ws.role === 'host') {
      wss.clients.forEach(c => {
        if (c.roomCode === code && c.readyState === 1)
          c.send(JSON.stringify({ type: 'session_ended' }));
      });
      delete rooms[code];
    } else if (ws.role === 'guest') {
      rooms[code].guests = rooms[code].guests.filter(g => g.ws !== ws);
      send(rooms[code].hostWs, {
        type: 'guests_update',
        guests: rooms[code].guests.map(g => g.name)
      });
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`✅ WaitRoom running on port ${PORT}`));
