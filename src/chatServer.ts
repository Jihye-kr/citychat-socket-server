import type { Server } from "socket.io";
import { ChatStore } from "./chatStore";
import { parseChat, parseRoomId } from "./parseChat";
import { OutgoingChat } from "./types";

export function registerChatHandlers(io: Server, store: ChatStore): void {
  io.on("connection", (socket) => {
    const roomId = parseRoomId(socket.handshake.query.roomId);
    if (roomId === null) {
      socket.disconnect(true);
      return;
    }
    const room = String(roomId);
    socket.join(room);

    socket.on("sendMessage", async (payload: unknown) => {
      const chat = parseChat(payload);
      if (!chat) {
        console.warn("형식이 맞지 않는 메시지를 무시했습니다:", socket.id);
        return;
      }

      try {
        const saved = await store.save(roomId, chat);
        const message: OutgoingChat = { ...chat, ...saved };
        io.to(room).emit("receiveMessage", message);
      } catch (error) {
        console.error(error);
      }
    });
  });
}
