let nodeCryptoPromise;

async function getNodeCrypto() {
  if (!nodeCryptoPromise) {
    nodeCryptoPromise = import('crypto');
  }
  return nodeCryptoPromise;
}

/**
 * Read a File/Blob/Buffer into an ArrayBuffer.
 * @param {Blob|ArrayBuffer|Uint8Array|Buffer} source
 * @returns {Promise<ArrayBuffer>}
 */
export async function toArrayBuffer(source) {
  if (!source) throw new TypeError('source is required');

  if (source instanceof ArrayBuffer) return source;
  if (ArrayBuffer.isView(source)) {
    return source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
  }

  if (typeof Blob !== 'undefined' && source instanceof Blob) {
    return await source.arrayBuffer();
  }

  if (typeof Buffer !== 'undefined' && Buffer.isBuffer(source)) {
    return source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength);
  }

  throw new TypeError('Unsupported source type');
}

/**
 * Compute SHA-256 hash in hexadecimal.
 * @param {Blob|ArrayBuffer|Uint8Array|Buffer} source
 * @returns {Promise<string>}
 */
export async function computeSHA256(source) {
  const buffer = await toArrayBuffer(source);

  if (globalThis.crypto?.subtle) {
    const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  const { createHash } = await getNodeCrypto();
  const hash = createHash('sha256');
  hash.update(Buffer.from(buffer));
  return hash.digest('hex');
}

function defaultNameBuilder(meta, originalName = 'upload.bin') {
  const { category = '附件', year = new Date().getFullYear(), userHash = 'anonymous' } = meta || {};
  const safeName = originalName.replace(/[^a-zA-Z0-9_.-]+/g, '_');
  return `${category}_${year}_${safeName}`;
}

function buildPath(meta, filename) {
  const name = defaultNameBuilder(meta, filename);
  return [meta?.rootDir || '/alist/业绩库', meta?.userHash || 'anonymous', name]
    .map((part) => String(part).replace(/^\/+|\/+/g, ''))
    .join('/');
}

async function streamUploadParts(fetchImpl, parts, buffer, onProgress) {
  let uploaded = 0;
  for (const part of parts) {
    const chunk = buffer.slice(part.start, part.end);
    const response = await fetchImpl(part.url, {
      method: part.method || 'PUT',
      body: chunk,
      headers: part.headers || {}
    });
    if (!response.ok) {
      throw new Error(`Failed to upload chunk ${part.partNumber}: ${response.status}`);
    }
    uploaded += chunk.byteLength;
    onProgress(uploaded);
  }
}

class BaseUploader {
  constructor(options = {}) {
    this.fetchImpl = options.fetch || globalThis.fetch;
    if (typeof this.fetchImpl !== 'function') {
      throw new Error('fetch implementation is required');
    }
  }

  request(url, init = {}) {
    return this.fetchImpl(url, init);
  }
}

export class AliyunDriveUploader extends BaseUploader {
  constructor(options = {}) {
    super(options);
    this.endpoint = options.endpoint || '/api/upload/ali';
    this.refreshToken = options.refreshToken;
    this.chunkSize = options.chunkSize || 4 * 1024 * 1024;
    this.hashManifest = options.hashManifest || new Map();
  }

  async upload(file, meta = {}, { signal, onProgress = () => {} } = {}) {
    const buffer = await toArrayBuffer(file);
    const size = buffer.byteLength;
    const hash = await computeSHA256(buffer);
    const originalName = (typeof file === 'object' && file && 'name' in file) ? file.name : meta.filename;

    if (this.hashManifest.has(hash)) {
      return { hash, url: this.hashManifest.get(hash), skipped: true };
    }

    const instant = await this.#checkInstant(hash, size, meta, signal);
    if (instant?.hit && instant.url) {
      this.hashManifest.set(hash, instant.url);
      return { hash, url: instant.url, skipped: true };
    }

    const session = await this.#initMultipart(hash, size, meta, originalName, signal);
    const partInfoList = session.partInfoList || [];
    const partSize = session.partSize || this.chunkSize;
    const parts = partInfoList.map((info, index) => ({
      partNumber: info.partNumber || index + 1,
      url: info.uploadUrl,
      method: info.method || 'PUT',
      headers: info.headers || {},
      start: index * partSize,
      end: Math.min(size, (index + 1) * partSize)
    }));

    if (parts.length === 0) {
      parts.push({
        partNumber: 1,
        url: session.uploadUrl,
        method: 'PUT',
        headers: session.headers || {},
        start: 0,
        end: size
      });
    }

    await streamUploadParts(this.fetchImpl, parts, buffer, (uploaded) => onProgress(uploaded / size));

    const completion = await this.#completeUpload({
      uploadId: session.uploadId,
      fileId: session.fileId,
      meta,
      hash,
      objectKey: session.objectKey,
      signal
    });

    this.hashManifest.set(hash, completion.url);
    return { hash, url: completion.url, skipped: false };
  }

  async #checkInstant(hash, size, meta, signal) {
    const response = await this.request(`${this.endpoint}/instant`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hash, size, meta, refreshToken: this.refreshToken })
    });

    if (!response.ok) {
      throw new Error('Aliyun instant upload check failed');
    }
    return response.status === 204 ? null : await response.json();
  }

  async #initMultipart(hash, size, meta, originalName, signal) {
    const objectKey = buildPath(meta, originalName);
    const response = await this.request(`${this.endpoint}/multipart`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hash,
        size,
        meta: { ...meta, objectKey },
        refreshToken: this.refreshToken,
        chunkSize: this.chunkSize
      })
    });

    if (!response.ok) {
      throw new Error('Aliyun multipart init failed');
    }
    const payload = await response.json();
    return { ...payload, objectKey };
  }

  async #completeUpload(payload) {
    const response = await this.request(`${this.endpoint}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        uploadId: payload.uploadId,
        fileId: payload.fileId,
        hash: payload.hash,
        meta: payload.meta,
        objectKey: payload.objectKey,
        refreshToken: this.refreshToken
      })
    });

    if (!response.ok) {
      throw new Error('Aliyun complete upload failed');
    }
    return response.json();
  }
}

export class MinioUploader extends BaseUploader {
  constructor(options = {}) {
    super(options);
    this.presignEndpoint = options.presignEndpoint || '/api/upload/minio/presign';
    this.hashManifest = options.hashManifest || new Map();
    this.cdnBase = options.cdnBase;
  }

  async upload(file, meta = {}, { signal, onProgress = () => {} } = {}) {
    const buffer = await toArrayBuffer(file);
    const hash = await computeSHA256(buffer);
    const originalName = (typeof file === 'object' && file && 'name' in file) ? file.name : meta.filename || 'upload.bin';

    if (this.hashManifest.has(hash)) {
      return { hash, url: this.hashManifest.get(hash), skipped: true };
    }

    const key = buildPath(meta, originalName);
    const presignResponse = await this.request(this.presignEndpoint, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key, hash, meta })
    });

    if (!presignResponse.ok) {
      throw new Error('MinIO presign failed');
    }

    const { url, fields } = await presignResponse.json();

    const form = new FormData();
    Object.entries(fields || {}).forEach(([fieldKey, value]) => form.append(fieldKey, value));
    form.append(
      'file',
      new Blob([buffer], { type: meta.mimeType || 'application/octet-stream' }),
      originalName
    );

    const uploadResponse = await this.request(url, { method: 'POST', body: form, signal });
    if (!uploadResponse.ok) {
      throw new Error(`MinIO upload failed: ${uploadResponse.status}`);
    }

    const directUrl = fields?.directUrl || (this.cdnBase ? `${this.cdnBase}/${key}` : url.replace(/\?.*/, ''));
    this.hashManifest.set(hash, directUrl);

    onProgress(1);
    return { hash, url: directUrl, skipped: false };
  }
}

export function createUploader(options = {}) {
  if (options.provider === 'minio') {
    return new MinioUploader(options);
  }
  return new AliyunDriveUploader(options);
}
