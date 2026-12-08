"use strict";

let dbPromise = null;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open("clipper", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("kv");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => { dbPromise = null; reject(req.error); };
    });
  }
  return dbPromise;
}

async function idbOp(mode, run) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("kv", mode);
    const req = run(tx.objectStore("kv"));
    if (mode === "readonly") {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    } else {
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    }
  });
}

const idbGet = (key) => idbOp("readonly", (s) => s.get(key));
const idbSet = (key, value) => idbOp("readwrite", (s) => s.put(value, key));
const idbDel = (key) => idbOp("readwrite", (s) => s.delete(key));
