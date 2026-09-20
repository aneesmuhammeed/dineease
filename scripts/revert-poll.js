const fs = require('fs');

const filePath = 'c:/Users/anees/WhtsappBot/src/bot/handlers.ts';
let content = fs.readFileSync(filePath, 'utf8');

// 1. Remove pollHelper import
content = content.replace("import { getDecryptedPollVote, getSelectedOptionName } from './pollHelper';\n", '');

// 2. Fix the initial pollUpdateMessage check
content = content.replace(
    /if \(!body && !msg\.message\?\.pollUpdateMessage\) return;/,
    `if (!body) return;`
);

// 3. Remove the entire poll update extraction block
const tryBlockRegex = /let employeeId: number \| null = null;\s*try {\s*const session = await getOrCreateState\(whatsappNumber\);\s*if \(!session\) return;\s*const { employee, state } = session;[\s\S]*?employeeId = employee\.id;/;
const cleanTryBlock = `
    let employeeId: number | null = null;
    try {
        const session = await getOrCreateState(whatsappNumber);
        if (!session) return;
        const { employee, state } = session;

        employeeId = employee.id;
`;
content = content.replace(tryBlockRegex, cleanTryBlock);

// 4. Revert TIMESET to text
content = content.replace(
    /await whatsappSocket\.sendMessage\(from, \{ poll: \{ name: 'Which meal reminder would you like to set\?', values: \['Lunch', 'Dinner'\], selectableCount: 1 \} \}\);/,
    `await whatsappSocket.sendMessage(from, { text: 'Which meal reminder would you like to set?\\n\\nA. Lunch\\nB. Dinner' });`
);

// 5. Revert LUNCH to text
content = content.replace(
    /await whatsappSocket\.sendMessage\(from, \{ poll: \{ name: 'Select Lunch Reminder Time:', values: \['05:30 PM', '08:00 PM', '09:30 PM', 'Custom time'\], selectableCount: 1 \} \}\);/,
    `await whatsappSocket.sendMessage(from, { text: 'Select Lunch Reminder Time:\\n\\nA. 05:30 PM\\nB. 08:00 PM\\nC. 09:30 PM\\nD. Custom time' });`
);

// 6. Revert DINNER to text
content = content.replace(
    /await whatsappSocket\.sendMessage\(from, \{ poll: \{ name: 'Select Dinner Reminder Time:', values: \['10:00 AM', '12:30 PM', '03:30 PM', 'Custom time'\], selectableCount: 1 \} \}\);/,
    `await whatsappSocket.sendMessage(from, { text: 'Select Dinner Reminder Time:\\n\\nA. 10:00 AM\\nB. 12:30 PM\\nC. 03:30 PM\\nD. Custom time' });`
);

fs.writeFileSync(filePath, content);
console.log('Reverted to text polls.');
