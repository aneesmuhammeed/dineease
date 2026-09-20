const fs = require('fs');

const filePath = 'c:/Users/anees/WhtsappBot/src/bot/handlers.ts';
let content = fs.readFileSync(filePath, 'utf8');

// 1. Rename TIMESET to SETTIME command
content = content.replace("if (text === 'TIMESET')", "if (text === 'SETTIME')");

// 2. Remove pollKeyCache declaration
content = content.replace("export const pollKeyCache = new Map<number, any>();\n", "");

// 3. Remove all pollKeyCache.set calls
content = content.replace(/pollKeyCache\.set\(employee\.id, sentMsg\?\.key\);\n\s*/g, "");

// 4. Remove all delete logic
content = content.replace(/const prevMealKey = pollKeyCache\.get\(employee\.id\);\n\s*if \(prevMealKey\) await whatsappSocket\.sendMessage\(from, \{ delete: prevMealKey \}\);\n\s*/g, "");
content = content.replace(/const prevLunchKey = pollKeyCache\.get\(employee\.id\);\n\s*if \(prevLunchKey\) await whatsappSocket\.sendMessage\(from, \{ delete: prevLunchKey \}\);\n\s*/g, "");
content = content.replace(/const prevDinnerKey = pollKeyCache\.get\(employee\.id\);\n\s*if \(prevDinnerKey\) await whatsappSocket\.sendMessage\(from, \{ delete: prevDinnerKey \}\);\n\s*/g, "");

// 5. Some variable assignments for sentMsg might now be unused if we removed pollKeyCache.set, but it's fine (e.g. `const sentMsg = await whatsappSocket.sendMessage(...)`)
content = content.replace(/const sentMsg = await whatsappSocket\.sendMessage/g, "await whatsappSocket.sendMessage");

fs.writeFileSync(filePath, content);
console.log('Done cleaning up delete logic and renaming command.');
