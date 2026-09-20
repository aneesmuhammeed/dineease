const fs = require('fs');

const filePath = 'c:/Users/anees/WhtsappBot/src/bot/handlers.ts';
let content = fs.readFileSync(filePath, 'utf8');

// Add imports for pollHelper
if (!content.includes('getDecryptedPollVote')) {
    content = "import { getDecryptedPollVote, getSelectedOptionName } from './pollHelper';\n" + content;
}

// Fix early return and const text
content = content.replace(
    /if \(from\.endsWith\('@g\.us'\) \|\| from === 'status@broadcast' \|\| !body\) \{[\s\S]*?return;\n    \}/,
    `if (from.endsWith('@g.us') || from === 'status@broadcast') return;\n    if (!body && !msg.message?.pollUpdateMessage) return;`
);

content = content.replace(
    /const text = body\.trim\(\)\.toUpperCase\(\);/,
    `let text = body.trim().toUpperCase();`
);

// Inject Poll Update Handling before the session try block
const pollInject = `
    let employeeId: number | null = null;
    try {
        const session = await getOrCreateState(whatsappNumber);
        if (!session) return;
        const { employee, state } = session;
        
        if (msg.message?.pollUpdateMessage) {
            const originalMsg = pollKeyCache.get(employee.id);
            if (originalMsg) {
                const botJid = whatsappSocket.user?.id || '';
                const vote = getDecryptedPollVote(msg, originalMsg, botJid);
                
                let selectedOption = null;
                if (state.state === BotState.TIMESET_MEAL_SELECTION) {
                    selectedOption = getSelectedOptionName(vote, ['Lunch', 'Dinner']);
                } else if (state.state === BotState.TIMESET_LUNCH_POLL) {
                    selectedOption = getSelectedOptionName(vote, ['05:30 PM', '08:00 PM', '09:30 PM', 'Custom time']);
                } else if (state.state === BotState.TIMESET_DINNER_POLL) {
                    selectedOption = getSelectedOptionName(vote, ['10:00 AM', '12:30 PM', '03:30 PM', 'Custom time']);
                }
                
                if (selectedOption) {
                    if (selectedOption === 'Lunch') text = 'LUNCH';
                    if (selectedOption === 'Dinner') text = 'DINNER';
                    if (selectedOption === '05:30 PM' || selectedOption === '10:00 AM') text = 'A';
                    if (selectedOption === '08:00 PM' || selectedOption === '12:30 PM') text = 'B';
                    if (selectedOption === '09:30 PM' || selectedOption === '03:30 PM') text = 'C';
                    if (selectedOption === 'Custom time') text = 'D';
                } else {
                    return; // Ignore empty/invalid votes
                }
            } else {
                return;
            }
        }
`;

content = content.replace(
    /let employeeId: number \| null = null;[\s\S]*?const { employee, state } = session;/,
    pollInject
);

// Update TIMESET command to send native poll
content = content.replace(
    /await whatsappSocket\.sendMessage\(from, \{ text: 'Which meal reminder would you like to set\?\\n\\nA. Lunch\\nB. Dinner' \}\);/,
    `await whatsappSocket.sendMessage(from, { poll: { name: 'Which meal reminder would you like to set?', values: ['Lunch', 'Dinner'], selectableCount: 1 } });`
);

// Update LUNCH poll
content = content.replace(
    /await whatsappSocket\.sendMessage\(from, \{ text: 'Select Lunch Reminder Time:\\n\\nA\. 05:30 PM\\nB\. 08:00 PM\\nC\. 09:30 PM\\nD\. Custom time' \}\);/,
    `await whatsappSocket.sendMessage(from, { poll: { name: 'Select Lunch Reminder Time:', values: ['05:30 PM', '08:00 PM', '09:30 PM', 'Custom time'], selectableCount: 1 } });`
);

// Update DINNER poll
content = content.replace(
    /await whatsappSocket\.sendMessage\(from, \{ text: 'Select Dinner Reminder Time:\\n\\nA\. 10:00 AM\\nB\. 12:30 PM\\nC\. 03:30 PM\\nD\. Custom time' \}\);/,
    `await whatsappSocket.sendMessage(from, { poll: { name: 'Select Dinner Reminder Time:', values: ['10:00 AM', '12:30 PM', '03:30 PM', 'Custom time'], selectableCount: 1 } });`
);

fs.writeFileSync(filePath, content);
console.log('Poll patches applied!');
