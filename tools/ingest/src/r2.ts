import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

export function makeClient(env: NodeJS.ProcessEnv): S3Client {
  return new S3Client({
    region: 'auto',
    forcePathStyle: true,
    endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: env.R2_ACCESS_KEY_ID!, secretAccessKey: env.R2_SECRET_ACCESS_KEY! },
  });
}

/** The content hash that `put` stored with the object, or null when there is no such object. */
export async function remoteHash(client: S3Client, bucket: string, key: string): Promise<string | null> {
  try {
    return (await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))).Metadata?.sha256 ?? '';
  } catch (e) {
    const err = e as { name?: string; $metadata?: { httpStatusCode?: number } };
    if (err.name === 'NotFound' || err.$metadata?.httpStatusCode === 404) return null;
    throw e;
  }
}

export async function put(
  client: S3Client,
  bucket: string,
  key: string,
  body: Uint8Array,
  contentType: string,
  sha256: string,
): Promise<void> {
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: 'no-cache', // ST-3: a new version keeps its name
      Metadata: { sha256 },
    }),
  );
}
