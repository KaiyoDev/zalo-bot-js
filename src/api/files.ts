import { asJsonObject, toFileInfo } from "../core/helpers";
import type {
  FileInfo,
  GetFileDownloadUrlOptions,
  GetFileInfoOptions,
  UploadFileOptions,
} from "../core/options";
import type { ApiClient } from "./client";

/**
 * @deprecated Not part of the published Zalo Bot API. Neither the official
 * documentation nor the vendor reference client defines an upload endpoint, and no
 * documented response ever returns a file_id, so this cannot be driven from a
 * real payload.
 */
export async function uploadFile(
  client: ApiClient,
  fileUrl: string,
  options?: UploadFileOptions,
): Promise<FileInfo | undefined> {
  const result = await client.post(
    "uploadFile",
    {
      file_url: fileUrl,
    },
    options?.requestOptions,
  );
  return toFileInfo(asJsonObject(result));
}

/**
 * @deprecated Not part of the published Zalo Bot API. Neither the official
 * documentation nor the vendor reference client defines a file-info endpoint, and no
 * documented response ever returns a file_id, so this cannot be driven from a
 * real payload.
 */
export async function getFileInfo(
  client: ApiClient,
  fileId: string,
  options?: GetFileInfoOptions,
): Promise<FileInfo | undefined> {
  const result = await client.post(
    "getFileInfo",
    {
      file_id: fileId,
    },
    options?.requestOptions,
  );
  return toFileInfo(asJsonObject(result));
}

/**
 * @deprecated Not part of the published Zalo Bot API. Neither the official
 * documentation nor the vendor reference client defines a file-download endpoint, and no
 * documented response ever returns a file_id, so this cannot be driven from a
 * real payload.
 */
export async function getFileDownloadUrl(
  client: ApiClient,
  fileId: string,
  options?: GetFileDownloadUrlOptions,
): Promise<string | undefined> {
  const result = await client.post(
    "getFileDownloadUrl",
    {
      file_id: fileId,
    },
    options?.requestOptions,
  );
  const payload = asJsonObject(result);
  const candidate = payload?.file_url;
  return typeof candidate === "string" ? candidate : undefined;
}
