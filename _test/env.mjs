import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));

// _test/ 旁邊就是 extension/；腳本不論從哪個工作目錄呼叫都找得到。
export const TEST = HERE;
export const EXT = path.resolve(HERE, "..", "extension");