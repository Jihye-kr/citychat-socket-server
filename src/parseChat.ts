import { IncomingChat } from "./types";

/** DB의 chats.content 제한과 같다. */
const MAX_CONTENT_LENGTH = 2000;

const isPositiveInt = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) > 0;

export function parseRoomId(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return null;
  const roomId = Number(value);
  return isPositiveInt(roomId) ? roomId : null;
}

/** 클라이언트가 보낸 값은 믿을 수 없으므로, 형식이 맞지 않으면 null 을 돌려준다. */
export function parseChat(value: unknown): IncomingChat | null {
  if (typeof value !== "object" || value === null) return null;
  const { content, tags, sender, senderId, replyToId } = value as Record<
    string,
    unknown
  >;

  if (typeof content !== "string" || !content.trim()) return null;
  if (content.length > MAX_CONTENT_LENGTH) return null;
  if (!isPositiveInt(senderId)) return null;
  if (replyToId != null && !isPositiveInt(replyToId)) return null;
  if (
    tags !== undefined &&
    !(Array.isArray(tags) && tags.every((tag) => typeof tag === "string"))
  ) {
    return null;
  }

  return {
    content,
    tags: [...new Set((tags as string[] | undefined) ?? [])],
    sender: typeof sender === "string" ? sender : "",
    senderId,
    replyToId: (replyToId as number | null | undefined) ?? null,
  };
}
