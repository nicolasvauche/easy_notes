import PouchDB from 'pouchdb-core';
import memory from 'pouchdb-adapter-memory';
import replication from 'pouchdb-replication';

PouchDB.plugin(memory).plugin(replication);

let counter = 0;

/** A fresh in-memory database, standing for one device (or the server). */
export function memoryDb(name = 'device') {
    return new PouchDB(`${name}-${process.pid}-${++counter}`, { adapter: 'memory' });
}

/** Two-way sync, run once to completion (like reconnecting a device). */
export async function syncOnce(a, b) {
    await a.sync(b);
}

/** Lets the clock move on so updatedAt values differ. */
export const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
