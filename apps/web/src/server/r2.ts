import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export const URL_TTL_SEC = 6 * 3600;

let client: S3Client | undefined;

function s3(): S3Client {
  client ??= new S3Client({
    region: 'auto',
    forcePathStyle: true, // host stays <account>.r2.cloudflarestorage.com (ST-4)
    endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: process.env.R2_ACCESS_KEY_ID!,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
    },
  });
  return client;
}

export function signGet(key: string): Promise<string> {
  return getSignedUrl(s3(), new GetObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key }), {
    expiresIn: URL_TTL_SEC,
  });
}
