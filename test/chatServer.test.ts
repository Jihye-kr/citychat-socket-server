import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { ChatStore } from "../src/chatStore";
import { IncomingChat, OutgoingChat } from "../src/types";
import { sleep, startServer, waitFor } from "./helpers";

class MemoryStore implements ChatStore {
  saved: { roomId: number; chat: IncomingChat }[] = [];
  fail = false;

  async save(roomId: number, chat: IncomingChat) {
    if (this.fail) throw new Error("저장 실패(시험)");
    this.saved.push({ roomId, chat });
    return { id: this.saved.length, sent_at: "2026-01-01T00:00:00.000Z" };
  }
}

// 앱이 보내는 모양 그대로
const appMessage = {
  content: "강남역 #맛집 추천해주세요",
  tags: ["맛집"],
  sender: "지혜",
  senderId: 7,
  replyToId: null,
};

let store: MemoryStore;
let server: Awaited<ReturnType<typeof startServer>>;

beforeEach(async () => {
  store = new MemoryStore();
  server = await startServer(store);
});
afterEach(() => server.close());

async function joinAndCollect(roomId: string) {
  const socket = await server.join(roomId);
  const received: OutgoingChat[] = [];
  socket.on("receiveMessage", (message) => received.push(message));
  return { socket, received };
}

test("메시지를 저장하고 같은 방의 모두에게 전달한다", async () => {
  const a = await joinAndCollect("1");
  const b = await joinAndCollect("1");
  a.socket.emit("sendMessage", appMessage);
  await waitFor(() => a.received.length === 1 && b.received.length === 1);

  assert.deepEqual(store.saved, [{ roomId: 1, chat: appMessage }]);
  assert.deepEqual(b.received[0], {
    ...appMessage,
    id: 1,
    sent_at: "2026-01-01T00:00:00.000Z",
  });
});

test("다른 방에는 전달하지 않는다", async () => {
  const a = await joinAndCollect("1");
  const other = await joinAndCollect("2");
  a.socket.emit("sendMessage", appMessage);
  await waitFor(() => a.received.length === 1);
  await sleep(50);
  assert.equal(other.received.length, 0);
});

test("잘못된 메시지를 무시하고 계속 동작한다", async () => {
  const a = await joinAndCollect("1");
  const invalid = [
    null,
    undefined,
    "문자열",
    {},
    { ...appMessage, content: "   " },
    { ...appMessage, content: "가".repeat(2001) },
    { ...appMessage, senderId: "7" },
    { ...appMessage, tags: "맛집" },
    { ...appMessage, tags: [1] },
    { ...appMessage, replyToId: "3" },
  ];
  invalid.forEach((payload) => a.socket.emit("sendMessage", payload));
  a.socket.emit("sendMessage", appMessage);
  await waitFor(() => a.received.length === 1);
  assert.equal(store.saved.length, 1);
});

test("욕설이 든 글은 저장하지 않고 보낸 사람에게만 알린다", async () => {
  const a = await joinAndCollect("1");
  const b = await joinAndCollect("1");
  const rejected: unknown[] = [];
  a.socket.on("messageRejected", (chat) => rejected.push(chat));
  b.socket.on("messageRejected", () => assert.fail("다른 사람에게 알렸다"));

  a.socket.emit("sendMessage", { ...appMessage, content: "시1발 늦었다", replyToId: 3 });
  a.socket.emit("sendMessage", { ...appMessage, content: "안녕", tags: ["ㅅㅂ"] });
  a.socket.emit("sendMessage", appMessage);
  await waitFor(() => b.received.length === 1 && rejected.length === 2);

  assert.deepEqual(rejected, [
    { reason: "profanity", content: "시1발 늦었다", replyToId: 3 },
    { reason: "profanity", content: "안녕", replyToId: null },
  ]);
  assert.deepEqual(store.saved, [{ roomId: 1, chat: appMessage }]);
});

test("저장에 실패한 메시지는 전달하지 않고 계속 동작한다", async () => {
  const a = await joinAndCollect("1");
  store.fail = true;
  a.socket.emit("sendMessage", appMessage);
  await sleep(50);
  assert.equal(a.received.length, 0);

  store.fail = false;
  a.socket.emit("sendMessage", appMessage);
  await waitFor(() => a.received.length === 1);
});

test("방 번호가 올바르지 않으면 연결을 끊는다", async () => {
  const socket = await server.join("강남");
  await waitFor(() => socket.disconnected);
});
