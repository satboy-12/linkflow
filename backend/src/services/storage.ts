import fs from 'node:fs';
import path from 'node:path';
import { getAdminStorage } from '../config/firebase.js';
import { env } from '../config/env.js';

export async function storeFileBuffer(params: {
  userId: string;
  storageKey: string;
  buffer: Buffer;
  mimeType: string;
  localFilename: string;
}): Promise<{ storagePath: string; publicUrl: string; backend: 'firebase_storage' | 'local' }> {
  const adminStorage = getAdminStorage();
  if (adminStorage) {
    const bucket = adminStorage.bucket();
    const file = bucket.file(params.storageKey);
    await file.save(params.buffer, {
      contentType: params.mimeType,
      resumable: false,
    });
    return {
      storagePath: `gs://${bucket.name}/${params.storageKey}`,
      publicUrl: `https://storage.googleapis.com/${bucket.name}/${params.storageKey}`,
      backend: 'firebase_storage',
    };
  }

  fs.mkdirSync(env.uploadDir, { recursive: true });
  const localPath = path.join(env.uploadDir, params.localFilename);
  fs.writeFileSync(localPath, params.buffer);
  return {
    storagePath: localPath,
    publicUrl: `/uploads/${params.localFilename}`,
    backend: 'local',
  };
}
