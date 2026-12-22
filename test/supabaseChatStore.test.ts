import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { SupabaseChatStore } from "../src/chatStore";

test("메시지, 새 태그, 연결 정보를 Supabase 에 저장한다", async () => {
  const requests: { method: string; path: string; body: unknown }[] = [];
  const supabase = createClient("http://supabase.test", "test-key", {
    global: {
      fetch: async (input, init) => {
        const url = new URL(String(input));
        const method = init?.method ?? "GET";
        const path = url.pathname.replace("/rest/v1", "");
        requests.push({
          method,
          path,
          body: init?.body ? JSON.parse(String(init.body)) : null,
        });
        if (method === "GET") return Response.json([]);
        if (path === "/chats") return Response.json({ id: 10, sent_at: "t" });
        if (path === "/tags") return Response.json({ id: 20 });
        return new Response(null, { status: 201 });
      },
    },
  });

  const saved = await new SupabaseChatStore(supabase).save(3, {
    content: "안녕 #새태그",
    tags: ["새태그"],
    sender: "지혜",
    senderId: 7,
    replyToId: 5,
  });

  assert.deepEqual(saved, { id: 10, sent_at: "t" });
  assert.deepEqual(requests, [
    {
      method: "POST",
      path: "/chats",
      body: {
        content: "안녕 #새태그",
        content_type: "text",
        user_id: 7,
        chat_room_id: 3,
        parent_chat_id: 5,
      },
    },
    { method: "GET", path: "/tags", body: null },
    { method: "POST", path: "/tags", body: { tag_name: "새태그" } },
    { method: "POST", path: "/chat_tags", body: { chat_id: 10, tag_id: 20 } },
  ]);
});

test("다른 메시지가 같은 태그를 먼저 만들었으면 그 태그에 연결한다", async () => {
  const links: unknown[] = [];
  let created = false;
  const supabase = createClient("http://supabase.test", "test-key", {
    global: {
      fetch: async (input, init) => {
        const path = new URL(String(input)).pathname.replace("/rest/v1", "");
        const method = init?.method ?? "GET";
        if (path === "/chats") return Response.json({ id: 10, sent_at: "t" });
        if (path === "/tags" && method === "GET") {
          return Response.json(created ? [{ id: 20 }] : []);
        }
        if (path === "/tags") {
          created = true;
          return Response.json({ code: "23505", message: "duplicate" }, { status: 409 });
        }
        links.push(JSON.parse(String(init?.body)));
        return new Response(null, { status: 201 });
      },
    },
  });

  await new SupabaseChatStore(supabase).save(3, {
    content: "#새태그",
    tags: ["새태그"],
    sender: "지혜",
    senderId: 7,
    replyToId: null,
  });

  assert.deepEqual(links, [{ chat_id: 10, tag_id: 20 }]);
});
