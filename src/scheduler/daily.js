"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.startDailyScheduler = void 0;
const node_cron_1 = __importDefault(require("node-cron"));
const prisma_1 = __importDefault(require("../db/prisma"));
const client_1 = require("../bot/client");
const stateMachine_1 = require("../bot/stateMachine");
const startDailyScheduler = () => {
    // Run every day at 6:00 PM (18:00)
    node_cron_1.default.schedule('0 18 * * *', async () => {
        console.log('Running daily food reminder job...');
        const activeEmployees = await prisma_1.default.employee.findMany({
            where: { isActive: true }
        });
        for (const employee of activeEmployees) {
            try {
                const chatId = `${employee.whatsappNumber}@c.us`;
                await client_1.whatsappClient.sendMessage(chatId, '🍱 Tomorrow\'s Food\n\nPlease choose your meal:\n\nA. Breakfast\nB. Lunch\nC. Dinner');
                // Update state to MENU_SENT, ensure there is a ConversationState record
                await prisma_1.default.conversationState.upsert({
                    where: { employeeId: employee.id },
                    update: { state: stateMachine_1.BotState.MENU_SENT, selectedMeal: null, selectedFood: null },
                    create: { employeeId: employee.id, state: stateMachine_1.BotState.MENU_SENT }
                });
            }
            catch (error) {
                console.error(`Failed to send reminder to ${employee.whatsappNumber}`, error);
            }
        }
    });
    console.log('Daily scheduler started. Job will run at 6:00 PM.');
};
exports.startDailyScheduler = startDailyScheduler;
//# sourceMappingURL=daily.js.map