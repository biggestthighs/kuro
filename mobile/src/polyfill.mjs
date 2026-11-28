// nodejs-mobile is Node 18: no global `crypto` (some torrent deps use globalThis.crypto). Imported first.
import { webcrypto } from 'node:crypto'
if (!globalThis.crypto) globalThis.crypto = webcrypto
