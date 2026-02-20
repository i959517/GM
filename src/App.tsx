import { useState, useEffect, useRef } from 'react';
import { Send, User, MapPin, Compass, Shield, Heart } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

interface RoomInfo {
  name: string;
  description: string;
  exits: string[];
  players: string[];
}

interface LogMessage {
  id: string;
  type: 'system' | 'message' | 'chat';
  content: string;
  timestamp: number;
}

export default function App() {
  const [connected, setConnected] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const [username, setUsername] = useState('');
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<LogMessage[]>([]);
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const logEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    connect();
    return () => {
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, []);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const connect = () => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;
    const ws = new WebSocket(wsUrl);

    ws.onopen = () => {
      setConnected(true);
      addLog('system', '已連接到伺服器。');
    };

    ws.onclose = () => {
      setConnected(false);
      setLoggedIn(false);
      addLog('system', '與伺服器斷開連接。嘗試重新連接...');
      setTimeout(connect, 3000);
    };

    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'room') {
          setRoom(data.room);
        } else if (data.type === 'message' || data.type === 'system' || data.type === 'chat') {
          addLog(data.type, data.message);
        }
      } catch (e) {
        console.error('Failed to parse message', e);
      }
    };

    wsRef.current = ws;
  };

  const addLog = (type: LogMessage['type'], content: string) => {
    setMessages(prev => [...prev, {
      id: Math.random().toString(36).substring(7),
      type,
      content,
      timestamp: Date.now()
    }]);
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !wsRef.current) return;
    
    wsRef.current.send(JSON.stringify({
      type: 'login',
      name: username
    }));
    setLoggedIn(true);
  };

  const sendCommand = (cmd: string) => {
    if (!wsRef.current) return;
    
    // 簡單判斷是否為聊天
    if (cmd.startsWith('/say ') || cmd.startsWith('說 ')) {
      const content = cmd.replace(/^(\/say |說 )/, '');
      wsRef.current.send(JSON.stringify({
        type: 'chat',
        content
      }));
    } else {
      wsRef.current.send(JSON.stringify({
        type: 'command',
        content: cmd
      }));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    sendCommand(input);
    setInput('');
  };

  if (!connected) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-950 text-zinc-400">
        <div className="animate-pulse">正在連接伺服器...</div>
      </div>
    );
  }

  if (!loggedIn) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-950 p-4">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-zinc-900 p-8 rounded-2xl shadow-xl border border-zinc-800 w-full max-w-md"
        >
          <h1 className="text-3xl font-bold text-zinc-100 mb-2 text-center">文字冒險 RPG</h1>
          <p className="text-zinc-500 text-center mb-8">輸入你的名字開始冒險</p>
          <form onSubmit={handleLogin} className="space-y-4">
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="你的名字..."
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all"
              autoFocus
            />
            <button
              type="submit"
              className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-medium py-3 rounded-xl transition-colors"
            >
              開始遊戲
            </button>
          </form>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col md:flex-row bg-zinc-950 overflow-hidden">
      {/* Main Game Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header */}
        <header className="bg-zinc-900 border-b border-zinc-800 p-4 flex items-center justify-between shadow-sm z-10">
          <div className="flex items-center gap-3">
            <MapPin className="w-5 h-5 text-indigo-400" />
            <h2 className="font-bold text-lg text-zinc-100">{room?.name || '未知區域'}</h2>
          </div>
          <div className="flex items-center gap-4 text-sm text-zinc-400">
            <div className="flex items-center gap-1">
              <Heart className="w-4 h-4 text-rose-500" />
              <span>100/100</span>
            </div>
            <div className="flex items-center gap-1">
              <Shield className="w-4 h-4 text-emerald-500" />
              <span>Lv.1</span>
            </div>
          </div>
        </header>

        {/* Log Window */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 scroll-smooth">
          <AnimatePresence initial={false}>
            {messages.map((msg) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                className={`p-3 rounded-lg max-w-3xl ${
                  msg.type === 'system' ? 'bg-zinc-900/50 text-yellow-500/90 border border-yellow-500/10' :
                  msg.type === 'chat' ? 'bg-zinc-800/50 text-zinc-300 border border-zinc-700/50' :
                  'bg-transparent text-zinc-100'
                }`}
              >
                <div className="text-xs opacity-50 mb-1">
                  {new Date(msg.timestamp).toLocaleTimeString()}
                </div>
                <div className="whitespace-pre-wrap leading-relaxed">{msg.content}</div>
              </motion.div>
            ))}
          </AnimatePresence>
          <div ref={logEndRef} />
        </div>

        {/* Input Area */}
        <div className="bg-zinc-900 border-t border-zinc-800 p-4">
          <form onSubmit={handleSubmit} className="flex gap-2 max-w-4xl mx-auto">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="輸入指令 (move north, look, say hello...)"
              className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/50 transition-all font-mono"
            />
            <button
              type="submit"
              className="bg-zinc-800 hover:bg-zinc-700 text-zinc-100 p-3 rounded-xl transition-colors"
            >
              <Send className="w-5 h-5" />
            </button>
          </form>
        </div>
      </div>

      {/* Sidebar (Info Panel) */}
      <div className="w-full md:w-80 bg-zinc-900 border-l border-zinc-800 flex flex-col">
        {/* Room Description */}
        <div className="p-6 border-b border-zinc-800">
          <h3 className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-3 flex items-center gap-2">
            <Compass className="w-3 h-3" />
            區域描述
          </h3>
          <p className="text-zinc-300 text-sm leading-relaxed">
            {room?.description || '正在獲取區域資訊...'}
          </p>
        </div>

        {/* Exits */}
        <div className="p-6 border-b border-zinc-800">
          <h3 className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-3">
            可用出口
          </h3>
          <div className="flex flex-wrap gap-2">
            {room?.exits.map((exit) => (
              <button
                key={exit}
                onClick={() => sendCommand(`move ${exit}`)}
                className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs rounded-lg transition-colors border border-zinc-700"
              >
                {exit}
              </button>
            ))}
            {(!room?.exits || room.exits.length === 0) && (
              <span className="text-zinc-600 text-sm italic">無處可去</span>
            )}
          </div>
        </div>

        {/* Players List */}
        <div className="p-6 flex-1 overflow-y-auto">
          <h3 className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-3 flex items-center gap-2">
            <User className="w-3 h-3" />
            附近玩家
          </h3>
          <div className="space-y-2">
            {room?.players.map((player, i) => (
              <div key={i} className="flex items-center gap-2 text-sm text-zinc-300 p-2 rounded hover:bg-zinc-800/50 transition-colors">
                <div className="w-2 h-2 rounded-full bg-emerald-500"></div>
                {player}
              </div>
            ))}
            {(!room?.players || room.players.length === 0) && (
              <span className="text-zinc-600 text-sm italic">只有你一個人...</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
