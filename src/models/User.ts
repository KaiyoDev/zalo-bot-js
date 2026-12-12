import type { JsonObject } from "../types";

/** One Zalo user. `id` is a string even when the payload sends a number. */
export class User {
  constructor(
    public readonly id: string,
    public readonly displayName?: string,
    public readonly accountName?: string,
    public readonly accountType?: string,
    public readonly isBot?: boolean,
    public readonly canJoinGroups?: boolean,
    public readonly raw?: JsonObject,
  ) {}

  /**
   * Builds a user from a payload, or `undefined` when it carries no usable id.
   * A field with the wrong type is left undefined rather than converted.
   */
  static fromApi(data?: JsonObject): User | undefined {
    if (!data) {
      return undefined;
    }

    const id =
      typeof data.id === "string" && data.id
        ? data.id
        : typeof data.id === "number" && Number.isFinite(data.id)
          ? String(data.id)
          : undefined;
    if (!id) {
      return undefined;
    }

    return new User(
      id,
      typeof data.display_name === "string" ? data.display_name : undefined,
      typeof data.account_name === "string" ? data.account_name : undefined,
      typeof data.account_type === "string" ? data.account_type : undefined,
      typeof data.is_bot === "boolean" ? data.is_bot : undefined,
      typeof data.can_join_groups === "boolean" ? data.can_join_groups : undefined,
      data,
    );
  }
}
