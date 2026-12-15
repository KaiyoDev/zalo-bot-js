import type { DeleteChatKeyboardOptions, SetChatKeyboardOptions } from "../core/options";
import type { JsonObject } from "../types";
import type { ApiClient } from "./client";

export async function setChatKeyboard(
  client: ApiClient,
  chatId: string,
  keyboard: JsonObject,
  options?: SetChatKeyboardOptions,
): Promise<boolean> {
  await client.post(
    "setChatKeyboard",
    {
      chat_id: chatId,
      keyboard: JSON.stringify(keyboard),
    },
    options?.requestOptions,
  );
  return true;
}

export async function deleteChatKeyboard(
  client: ApiClient,
  chatId: string,
  options?: DeleteChatKeyboardOptions,
): Promise<boolean> {
  await client.post(
    "deleteChatKeyboard",
    {
      chat_id: chatId,
    },
    options?.requestOptions,
  );
  return true;
}
