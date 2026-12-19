import { S3Client } from "@aws-sdk/client-s3";
import { env } from "../../config/env";
import { httpError } from "../../utils/http-error";

let cachedClient: S3Client | null = null;

export function getBucketName(): string {
  if (!env.B2_BUCKET_NAME) {
    throw httpError("File storage is not configured on this server", 503);
  }
  return env.B2_BUCKET_NAME;
}

export function getS3Client(): S3Client {
  if (!env.B2_REGION || !env.B2_ENDPOINT || !env.B2_KEY_ID || !env.B2_APPLICATION_KEY) {
    throw httpError("File storage is not configured on this server", 503);
  }

  if (!cachedClient) {
    cachedClient = new S3Client({
      region: env.B2_REGION,
      endpoint: env.B2_ENDPOINT,
      credentials: {
        accessKeyId: env.B2_KEY_ID,
        secretAccessKey: env.B2_APPLICATION_KEY
      },
      // Prevent AWS SDK v3 from baking empty-body CRC32 checksums into presigned PUT URLs,
      // which Backblaze B2 rejects when the browser uploads the real file bytes.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED"
    });
  }

  return cachedClient;
}
