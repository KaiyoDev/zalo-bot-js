import type {
  BanUserOptions,
  DemoteAdminOptions,
  PromoteAdminOptions,
  UnbanUserOptions,
} from "../core/options";
import type { ApiClient } from "./client";

export async function banChatMember(
  client: ApiClient,
  chatId: string,
  userId: string,
  options?: BanUserOptions,
): Promise<boolean> {
  await client.post(
    "banChatMember",
    {
      chat_id: chatId,
      user_id: userId,
      reason: options?.reason,
    },
    options?.requestOptions,
  );
  return true;
}

export async function unbanChatMember(
  client: ApiClient,
  chatId: string,
  userId: string,
  options?: UnbanUserOptions,
): Promise<boolean> {
  await client.post(
    "unbanChatMember",
    {
      chat_id: chatId,
      user_id: userId,
    },
    options?.requestOptions,
  );
  return true;
}

export async function promoteChatAdmin(
  client: ApiClient,
  chatId: string,
  userId: string,
  options?: PromoteAdminOptions,
): Promise<boolean> {
  await client.post(
    "promoteChatAdmin",
    {
      chat_id: chatId,
      user_id: userId,
      role: options?.role,
    },
    options?.requestOptions,
  );
  return true;
}

export async function demoteChatAdmin(
  client: ApiClient,
  chatId: string,
  userId: string,
  options?: DemoteAdminOptions,
): Promise<boolean> {
  await client.post(
    "demoteChatAdmin",
    {
      chat_id: chatId,
      user_id: userId,
    },
    options?.requestOptions,
  );
  return true;
}
