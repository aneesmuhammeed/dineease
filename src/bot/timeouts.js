"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.startTimeoutSweeper = void 0;
const node_cron_1 = __importDefault(require("node-cron"));
const prisma_1 = __importDefault(require("../db/prisma"));
const client_1 = require("./client");
const stateMachine_1 = require("./stateMachine");
// Expire confirmations after 10 minutes
const TIMEOUT_MS = 10 * 60 * 1000;
const startTimeoutSweeper = () => {
    // Run every minute
    node_cron_1.default.schedule('* * * * *', async () => {
        const threshold = new Date(Date.now() - TIMEOUT_MS);
        const expiredSessions = await prisma_1.default.conversationState.findMany({
            where: {
                state: {
                    in: [stateMachine_1.BotState.FIRST_CONFIRMATION_PENDING, stateMachine_1.BotState.SECOND_CONFIRMATION_PENDING, stateMachine_1.BotState.FOOD_SELECTION_PENDING]
                },
                lastUpdatedAt: {
                    lt: threshold
                }
            },
            include: { employee: true }
        });
        for (const session of expiredSessions) {
            try {
                const chatId = `${session.employee.whatsappNumber}@c.us`;
                await client_1.whatsappClient.sendMessage(chatId, '⌛ Your booking confirmation expired.\n\nNo order was submitted.');
                await (0, stateMachine_1.resetState)(session.employee.id);
                console.log(`Reset expired session for ${session.employee.whatsappNumber}`);
            }
            catch (error) {
                console.error(`Failed to send timeout msg to ${session.employee.whatsappNumber}`, error);
            }
        }
    });
};
exports.startTimeoutSweeper = startTimeoutSweeper;
//# sourceMappingURL=timeouts.js.map