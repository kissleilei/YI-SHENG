/**
 * 媒体存储服务（2026-12-02）
 * 静态站没有服务器，图片/视频用 IndexedDB 存 Blob（容量大，通常几百 MB），
 * 加载时转成 objectURL 缓存到内存，供前台同步渲染。
 * key 约定：media:<类型>:<id>:<字段>，如 media:story:sty_1:cover
 */

const DB_NAME = 'yisheng_media';
const STORE = 'media';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;
/** key -> objectURL 内存缓存 */
const urlCache = new Map<string, string>();

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

/** 保存媒体文件（File/Blob）*/
export async function saveMedia(key: string, blob: Blob): Promise<string> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(blob, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  // 释放旧 URL 并生成新的
  const old = urlCache.get(key);
  if (old) URL.revokeObjectURL(old);
  const url = URL.createObjectURL(blob);
  urlCache.set(key, url);
  return url;
}

/** 读取媒体 objectURL（同步，从内存缓存）*/
export function mediaUrl(key: string): string | undefined {
  return urlCache.get(key);
}

/** 检查某 key 是否已有媒体 */
export function hasMedia(key: string): boolean {
  return urlCache.has(key);
}

/** 删除媒体 */
export async function deleteMedia(key: string): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  const old = urlCache.get(key);
  if (old) URL.revokeObjectURL(old);
  urlCache.delete(key);
}

/** 启动时加载所有媒体到内存缓存 */
export async function loadAllMedia(): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const store = tx.objectStore(STORE);
      const keysReq = store.getAllKeys();
      keysReq.onsuccess = () => {
        const keys = keysReq.result as string[];
        Promise.all(keys.map(key => new Promise<void>((res) => {
          const getReq = store.get(key);
          getReq.onsuccess = () => {
            const blob = getReq.result as Blob | undefined;
            if (blob) {
              const old = urlCache.get(key);
              if (old) URL.revokeObjectURL(old);
              urlCache.set(key, URL.createObjectURL(blob));
            }
            res();
          };
          getReq.onerror = () => res();
        }))).then(() => resolve());
      };
      keysReq.onerror = () => reject(keysReq.error);
    });
  } catch (e) {
    console.warn('[mediaStore] 加载失败，将使用默认图片', e);
  }
}

/** 压缩图片（canvas 缩放到最大边 1280，JPEG 0.82）*/
export async function compressImage(file: File, maxSize = 1280, quality = 0.82): Promise<Blob> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('图片解析失败'));
    image.src = dataUrl;
  });
  let { width, height } = img;
  if (width > maxSize || height > maxSize) {
    const ratio = Math.min(maxSize / width, maxSize / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0, width, height);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('图片压缩失败')), 'image/jpeg', quality);
  });
}
