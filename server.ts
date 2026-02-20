import express from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// 遊戲狀態介面
interface Player {
  id: string;
  name: string;
  room: string;
  hp: number;
  maxHp: number;
  ws: WebSocket;
}

interface Room {
  id: string;
  name: string;
  description: string;
  exits: Record<string, string>; // direction -> roomId
}

// 簡單的遊戲世界資料
const world: Record<string, Room> = {
  'start': {
    id: 'start',
    name: '新手村廣場',
    description: '這裡是冒險開始的地方。廣場中央有一座古老的噴泉。北邊通往森林，東邊是商店街。',
    exits: { 'north': 'forest_entrance', 'east': 'market' }
  },
  'forest_entrance': {
    id: 'forest_entrance',
    name: '森林入口',
    description: '樹木茂密，空氣中瀰漫著潮濕的氣息。南邊回到廣場，北邊深入森林。',
    exits: { 'south': 'start', 'north': 'deep_forest' }
  },
  'market': {
    id: 'market',
    name: '商店街',
    description: '熱鬧的街道，兩旁擺滿了各式各樣的攤位。西邊回到廣場。',
    exits: { 'west': 'start' }
  },
  'deep_forest': {
    id: 'deep_forest',
    name: '森林深處',
    description: '光線昏暗，四周傳來奇怪的聲音。這裡似乎很危險。南邊是森林入口。',
    exits: { 'south': 'forest_entrance' }
  }
};

// 遊戲狀態
const players: Record<string, Player> = {};

async function startServer() {
  const app = express();
  const server = createServer(app);
  const wss = new WebSocketServer({ server });
  const PORT = 3000;

  // WebSocket 連線處理
  wss.on('connection', (ws) => {
    const playerId = Math.random().toString(36).substring(7);
    let player: Player | null = null;

    console.log(`Client connected: ${playerId}`);

    ws.on('message', (message) => {
      try {
        const data = JSON.parse(message.toString());
        
        // 處理登入
        if (data.type === 'login') {
          const name = data.name || `冒險者${playerId}`;
          player = {
            id: playerId,
            name,
            room: 'start',
            hp: 100,
            maxHp: 100,
            ws
          };
          players[playerId] = player;
          
          // 發送歡迎訊息
          ws.send(JSON.stringify({
            type: 'system',
            message: `歡迎來到文字冒險世界，${player.name}！`
          }));
          
          // 發送房間資訊 (給自己)
          // sendRoomInfo(player); // broadcastRoomInfo covers this if we call it for the room
          
          // 廣播給同房間的人
          broadcastToRoom(player.room, `${player.name} 進入了這裡。`, playerId, 'system');
          
          // 更新房間人員列表
          broadcastRoomInfo(player.room);
        }
        
        // 處理指令
        if (player && data.type === 'command') {
          handleCommand(player, data.content);
        }
        
        // 處理聊天
        if (player && data.type === 'chat') {
          broadcastToRoom(player.room, `${player.name}: ${data.content}`, undefined, 'chat');
        }

      } catch (e) {
        console.error('Error processing message:', e);
      }
    });

    ws.on('close', () => {
      if (player) {
        const roomId = player.room;
        broadcastToRoom(roomId, `${player.name} 離開了遊戲。`, playerId, 'system');
        delete players[playerId];
        broadcastRoomInfo(roomId);
      }
      console.log(`Client disconnected: ${playerId}`);
    });
  });

  function broadcastRoomInfo(roomId: string) {
    const room = world[roomId];
    if (!room) return;

    const roomPlayers = Object.values(players).filter(p => p.room === roomId);
    const playerNames = roomPlayers.map(p => p.name);

    roomPlayers.forEach(p => {
      p.ws.send(JSON.stringify({
        type: 'room',
        room: {
          name: room.name,
          description: room.description,
          exits: Object.keys(room.exits),
          players: playerNames.filter(name => name !== p.name) // Exclude self from "other players" list if desired, or include all?
          // The frontend logic: room.players.map...
          // If I exclude self, it matches "Nearby Players".
          // Let's exclude self for the list, or keep it consistent.
          // Previous implementation: players: otherPlayers (excluded self).
        }
      }));
    });
  }

  // Helper to send room info to a single player (replaces old sendRoomInfo)
  function sendRoomInfo(player: Player) {
    const room = world[player.room];
    if (!room) return;
    
    const otherPlayers = Object.values(players)
      .filter(p => p.room === player.room && p.id !== player.id)
      .map(p => p.name);

    player.ws.send(JSON.stringify({
      type: 'room',
      room: {
        name: room.name,
        description: room.description,
        exits: Object.keys(room.exits),
        players: otherPlayers
      }
    }));
  }

  function broadcastToRoom(roomId: string, message: string, excludeId?: string, type: 'message' | 'chat' | 'system' = 'message') {
    Object.values(players).forEach(p => {
      if (p.room === roomId && p.id !== excludeId) {
        p.ws.send(JSON.stringify({
          type,
          message
        }));
      }
    });
  }

  function handleCommand(player: Player, command: string) {
    const parts = command.trim().split(' ');
    const action = parts[0].toLowerCase();
    const target = parts[1];

    if (action === 'move' || action === 'go') {
      const room = world[player.room];
      // 簡單的方向對應
      const directionMap: Record<string, string> = {
        'n': 'north', 'north': 'north', '北': 'north',
        's': 'south', 'south': 'south', '南': 'south',
        'e': 'east', 'east': 'east', '東': 'east',
        'w': 'west', 'west': 'west', '西': 'west'
      };
      
      const dir = directionMap[target] || target;
      
      if (room.exits[dir]) {
        const oldRoom = player.room;
        const newRoom = room.exits[dir];

        // 離開舊房間通知
        broadcastToRoom(oldRoom, `${player.name} 往${dir}離開了。`, player.id, 'system');
        
        // 通知自己
        player.ws.send(JSON.stringify({
          type: 'system',
          message: `你往 ${dir} 走去。`
        }));
        
        // 移動
        player.room = newRoom;
        
        // 更新舊房間的人員列表
        broadcastRoomInfo(oldRoom);

        // 進入新房間通知
        broadcastToRoom(newRoom, `${player.name} 從某處過來了。`, player.id, 'system');
        
        // 更新新房間的人員列表 (包含自己)
        broadcastRoomInfo(newRoom);
      } else {
        player.ws.send(JSON.stringify({
          type: 'system',
          message: '那個方向沒有路。'
        }));
      }
    } else if (action === 'look') {
      sendRoomInfo(player);
    } else if (action === 'say' || action === '說') {
      const content = parts.slice(1).join(' ');
      if (content) {
        broadcastToRoom(player.room, `${player.name}: ${content}`, undefined, 'chat');
      } else {
        player.ws.send(JSON.stringify({
          type: 'system',
          message: '你想說什麼？'
        }));
      }
    } else if (action === 'attack' || action === '攻擊') {
      const targetName = parts.slice(1).join(' ');
      if (!targetName) {
        player.ws.send(JSON.stringify({
          type: 'system',
          message: '你要攻擊誰？'
        }));
        return;
      }

      const roomPlayers = Object.values(players).filter(p => p.room === player.room);
      const target = roomPlayers.find(p => p.name === targetName);

      if (target) {
        if (target.id === player.id) {
          player.ws.send(JSON.stringify({
            type: 'system',
            message: '你不能攻擊自己！'
          }));
          return;
        }

        const damage = Math.floor(Math.random() * 10) + 1;
        target.hp -= damage;

        broadcastToRoom(player.room, `${player.name} 攻擊了 ${target.name}，造成了 ${damage} 點傷害！`, undefined, 'message');
        
        // Notify target specifically about HP change if we had a way to sync stats
        // For now, just text feedback

        if (target.hp <= 0) {
          broadcastToRoom(player.room, `${target.name} 被擊倒了！`, undefined, 'system');
          target.hp = target.maxHp; // Respawn/Revive
          broadcastToRoom(player.room, `${target.name} 復活了。`, undefined, 'system');
        }
      } else {
        player.ws.send(JSON.stringify({
          type: 'system',
          message: `找不到 ${targetName}。`
        }));
      }
    } else if (action === 'help') {
      player.ws.send(JSON.stringify({
        type: 'system',
        message: '可用指令: move [方向], look, say [訊息], attack [玩家]'
      }));
    } else {
      player.ws.send(JSON.stringify({
        type: 'system',
        message: '未知指令。輸入 help 查看指令。'
      }));
    }
  }

  // Vite middleware setup
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Production static file serving
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  server.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
