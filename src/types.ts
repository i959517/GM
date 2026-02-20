export interface RoomInfo {
  name: string;
  description: string;
  exits: string[];
  players: string[];
}

export interface GameMessage {
  type: 'system' | 'message' | 'room' | 'chat';
  message?: string;
  room?: RoomInfo;
  content?: string; // For outgoing chat/command
}
