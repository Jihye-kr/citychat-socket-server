import type { Server } from "socket.io";
import { ChatStore } from "./chatStore";
import { parseChat, parseRoomId } from "./parseChat";
import { hasProfanity } from "./profanity";
import { OutgoingChat, RejectedChat } from "./types";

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
      // 태그는 글과 따로 오므로 함께 검사한다.
      if ([chat.content, ...chat.tags].some(hasProfanity)) {
        const rejected: RejectedChat = {
          reason: "profanity",
          content: chat.content,
          replyToId: chat.replyToId,
        };
        socket.emit("messageRejected", rejected);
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
