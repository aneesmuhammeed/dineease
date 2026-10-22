import cron from 'node-cron';
import prisma from '../db/prisma';
import { whatsappSocket, isWhatsAppConnected } from './client';
import { BotState, resetState } from './stateMachine';

// Expire confirmations after 10 minutes
const TIMEOUT_MS = 10 * 60 * 1000; 

export const startTimeoutSweeper = () => {
    // Run every minute
    cron.schedule('* * * * *', async () => {
        if (!whatsappSocket || !isWhatsAppConnected) {
            return;
        }

        try {
            const threshold = new Date(Date.now() - TIMEOUT_MS);

            const expiredSessions = await prisma.conversationState.findMany({
                where: {
                    state: {
                        in: [BotState.FIRST_CONFIRMATION_PENDING, BotState.SECOND_CONFIRMATION_PENDING, BotState.FOOD_SELECTION_PENDING]
                    },
                    lastUpdatedAt: {
                        lt: threshold
                    }
                },
                include: { employee: true }
            });

            for (const session of expiredSessions) {
                try {
                    const chatId = session.employee.whatsappNumber.includes('@')
                        ? session.employee.whatsappNumber
                        : `${session.employee.whatsappNumber}@s.whatsapp.net`;

                    await whatsappSocket.sendMessage(chatId, { text: '⌛ Your booking session expired.\n\nNo order was submitted. Reply with *HI* to start again.' });
                    await resetState(session.employee.id);
                    console.log(`Reset expired session for ${session.employee.whatsappNumber}`);
                } catch (error) {
                    console.error(`Failed to send timeout msg to ${session.employee.whatsappNumber}`, error);
                    try {
                        await resetState(session.employee.id);
                    } catch {}
                }
            }
        } catch (dbError) {
            console.error('Error in timeout sweeper:', dbError);
        }
    });
};
