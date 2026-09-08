import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ExternalConfig } from './external.config';
import { STORAGE_PROVIDER, type StorageProvider } from './providers';
import { providerCall, unavailable } from './provider-http';
@Injectable()
export class S3StorageProvider implements StorageProvider {
  private readonly client?: S3Client;
  constructor(private readonly config: ExternalConfig) {
    if (config.enabled('STORAGE_PROVIDER'))
      this.client = new S3Client({
        region: config.get('AWS_REGION'),
        maxAttempts: 3,
        requestHandler: { connectionTimeout: 5000, requestTimeout: 10000 },
        ...(config.get('AWS_ACCESS_KEY')
          ? {
              credentials: {
                accessKeyId: config.get('AWS_ACCESS_KEY'),
                secretAccessKey: config.get('AWS_SECRET_KEY'),
                ...(config.get('AWS_SESSION_TOKEN')
                  ? { sessionToken: config.get('AWS_SESSION_TOKEN') }
                  : {}),
              },
            }
          : {}),
      });
  }
  private sdk() {
    return this.client || unavailable();
  }
  async upload(key: string, body: Buffer, contentType: string) {
    await providerCall('s3', () =>
      this.sdk().send(
        new PutObjectCommand({
          Bucket: this.config.get('AWS_BUCKET'),
          Key: key,
          Body: body,
          ContentType: contentType,
          ContentLength: body.length,
          ServerSideEncryption: 'AES256',
        }),
      ),
    );
  }
  async downloadUrl(key: string) {
    return providerCall('s3', () =>
      getSignedUrl(
        this.sdk(),
        new GetObjectCommand({
          Bucket: this.config.get('AWS_BUCKET'),
          Key: key,
          ResponseContentDisposition: 'attachment',
        }),
        { expiresIn: 300 },
      ),
    );
  }
  async delete(key: string) {
    await providerCall('s3', () =>
      this.sdk().send(
        new DeleteObjectCommand({
          Bucket: this.config.get('AWS_BUCKET'),
          Key: key,
        }),
      ),
    );
  }
}
export type StoragePurpose =
  'documents' | 'invoices' | 'complaints' | 'reports';
@Injectable()
export class StorageService {
  constructor(
    @Inject(STORAGE_PROVIDER) private readonly provider: StorageProvider,
  ) {}
  private owner(ownerId: string) {
    if (!/^[a-zA-Z0-9-]{1,64}$/.test(ownerId))
      throw new BadRequestException('Invalid storage owner');
  }
  private key(ownerId: string, key: string) {
    this.owner(ownerId);
    if (
      !new RegExp(
        `^${ownerId}/(documents|invoices|complaints|reports)/[a-f0-9-]{36}\\.(pdf|png|jpg)$`,
      ).test(key)
    )
      throw new BadRequestException('Invalid storage key');
  }
  async upload(
    ownerId: string,
    purpose: StoragePurpose,
    body: Buffer,
    contentType: string,
  ) {
    this.owner(ownerId);
    if (!['documents', 'invoices', 'complaints', 'reports'].includes(purpose))
      throw new BadRequestException('Invalid storage purpose');
    if (
      !Buffer.isBuffer(body) ||
      !body.length ||
      body.length > 10 * 1024 * 1024
    )
      throw new BadRequestException('File must be between 1 byte and 10 MiB');
    const allowed = {
      'application/pdf': { extension: 'pdf', signature: Buffer.from('%PDF-') },
      'image/png': {
        extension: 'png',
        signature: Buffer.from('89504e470d0a1a0a', 'hex'),
      },
      'image/jpeg': {
        extension: 'jpg',
        signature: Buffer.from('ffd8ff', 'hex'),
      },
    };
    const type = allowed[contentType as keyof typeof allowed];
    if (
      !type ||
      !body.subarray(0, type.signature.length).equals(type.signature)
    )
      throw new BadRequestException('Unsupported or mismatched file type');
    const key = `${ownerId}/${purpose}/${randomUUID()}.${type.extension}`;
    await this.provider.upload(key, body, contentType);
    return { key };
  }
  async downloadUrl(ownerId: string, key: string) {
    this.key(ownerId, key);
    return this.provider.downloadUrl(key);
  }
  async delete(ownerId: string, key: string) {
    this.key(ownerId, key);
    await this.provider.delete(key);
  }
}
