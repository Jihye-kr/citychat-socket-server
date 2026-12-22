import { AddressInfo } from "net";
import http from "http";
import { Server } from "socket.io";
import { io, Socket } from "socket.io-client";
import { registerChatHandlers } from "../src/chatServer";
import { ChatStore } from "../src/chatStore";

export const sleep = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

export async function startServer(store: ChatStore) {
  const httpServer = http.createServer();
  const server = new Server(httpServer);
  registerChatHandlers(server, store);
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  const { port } = httpServer.address() as AddressInfo;
  const clients: Socket[] = [];

  return {
    /** 앱의 chatrooms/[id]/page.tsx 와 같은 방식으로 접속한다. */
    async join(roomId: string): Promise<Socket> {
      const socket = io(`http://localhost:${port}`, {
        query: { roomId },
        transports: ["websocket"],
        forceNew: true,
        reconnectionDelay: 500,
        reconnectionDelayMax: 500,
        randomizationFactor: 0,
      });
      clients.push(socket);
      await new Promise<void>((resolve) => socket.once("connect", resolve));
      return socket;
    },
    async close() {
      clients.forEach((socket) => socket.close());
      await server.close();
    },
  };
}

export async function waitFor(
  condition: () => boolean,
  timeoutMs = 3000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error("기다리던 상태가 되지 않았습니다.");
    await sleep(10);
  }
}
