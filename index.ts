import { Server } from "socket.io";
import http from "http";
import dotenv from "dotenv";
import { registerChatHandlers } from "./src/chatServer";
import { SupabaseChatStore } from "./src/chatStore";
import supabase from "./src/supabaseClient";

dotenv.config();

const server = http.createServer();

const io = new Server(server, {
  cors: {
    origin: [
      "http://localhost:3000", // ✅ 로컬 개발용
      "https://citychat-beta.vercel.app", // ✅ 실제 배포용
      "https://new-citychat.vercel.app", // ✅ 새 배포용
    ],
    methods: ["GET", "POST"],
    credentials: true,
  },
});

registerChatHandlers(io, new SupabaseChatStore(supabase));

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
  console.log(`✅ Socket server running on port ${PORT}`);
});
