import type { SupabaseClient } from "@supabase/supabase-js";
import { IncomingChat, SavedChat } from "./types";

const UNIQUE_VIOLATION = "23505";

export interface ChatStore {
  /** 메시지와 태그를 저장한다. 메시지를 저장하지 못하면 예외를 던진다. */
  save(roomId: number, chat: IncomingChat): Promise<SavedChat>;
}

export class SupabaseChatStore implements ChatStore {
  constructor(private supabase: SupabaseClient) {}

  async save(roomId: number, chat: IncomingChat): Promise<SavedChat> {
    const { data, error } = await this.supabase
      .from("chats")
      .insert({
        content: chat.content,
        content_type: "text",
        user_id: chat.senderId,
        chat_room_id: roomId,
        parent_chat_id: chat.replyToId,
      })
      .select("id, sent_at")
      .single();

    if (error || !data) {
      throw new Error(`채팅 저장 실패: ${error?.message ?? "결과 없음"}`);
    }

    for (const tagName of chat.tags) {
      await this.saveTag(data.id, tagName);
    }
    return data;
  }

  // 태그를 저장하지 못해도 이미 저장된 메시지는 전달되어야 하므로 로그만 남긴다.
  private async saveTag(chatId: number, tagName: string): Promise<void> {
    const { data: existing, error: findError } = await this.findTag(tagName);
    if (findError) return logTagError(tagName, findError.message);

    let tagId = existing?.id;
    if (!tagId) {
      const { data: created, error: createError } = await this.supabase
        .from("tags")
        .insert({ tag_name: tagName })
        .select("id")
        .single();
      if (createError?.code === UNIQUE_VIOLATION) {
        // 조회한 뒤에 다른 메시지가 같은 태그를 먼저 만들었다.
        const { data: other } = await this.findTag(tagName);
        tagId = other?.id;
      } else {
        tagId = created?.id;
      }
      if (!tagId) {
        return logTagError(tagName, createError?.message ?? "결과 없음");
      }
    }

    const { error: linkError } = await this.supabase
      .from("chat_tags")
      .insert({ chat_id: chatId, tag_id: tagId });
    if (linkError) logTagError(tagName, linkError.message);
  }

  private findTag(tagName: string) {
    return this.supabase
      .from("tags")
      .select("id")
      .eq("tag_name", tagName)
      .limit(1)
      .maybeSingle();
  }
}

function logTagError(tagName: string, message: string): void {
  console.error(`태그 저장 실패 (#${tagName}):`, message);
}
