// Progress photos live in IndexedDB on this device only. They are never uploaded,
// never put in localStorage and are left out of the normal backup file.
const DB = 'ot-photos', STORE = 'photos';
let dbp = null;
function db() {
  dbp ||= new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return dbp;
}
async function run(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => { const t = d.transaction(STORE, mode), req = fn(t.objectStore(STORE)); t.oncomplete = () => res(req?.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
}
export const listPhotos = async () => ((await run('readonly', s => s.getAll())) || []).sort((a, b) => a.date.localeCompare(b.date));
export const addPhoto = p => run('readwrite', s => s.put(p));
export const deletePhoto = id => run('readwrite', s => s.delete(id));
export const clearPhotos = () => run('readwrite', s => s.clear());

// Shrink to a sensible size before storing, so a month of photos stays a few megabytes.
export async function shrink(file, max = 1400) {
  let img;
  try { img = await createImageBitmap(file); }
  catch { img = await new Promise((res, rej) => { const i = new Image(), u = URL.createObjectURL(file); i.onload = () => { URL.revokeObjectURL(u); res(i); }; i.onerror = rej; i.src = u; }); }
  const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.82));
}
