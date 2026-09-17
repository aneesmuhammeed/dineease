import cron from 'node-cron';
import prisma from '../db/prisma';
import { whatsappSocket } from '../bot/client';
import { BotState, updateState } from '../bot/stateMachine';

export const startDailyScheduler = () => {
    // Run every day at 6:00 PM (18:00)
    cron.schedule('0 18 * * *', async () => {
        console.log('Running daily food reminder job...');
        
        const activeEmployees = await prisma.employee.findMany({
            where: { isActive: true }
        });

        for (const employee of activeEmployees) {
            try {
                const chatId = `${employee.whatsappNumber}@s.whatsapp.net`;
                await whatsappSocket.sendMessage(chatId, { text: '🍱 Tomorrow\'s Food\n\nPlease choose your meal:\n\nA. Breakfast\nB. Lunch\nC. Dinner' });
                
                // Update state to MENU_SENT, ensure there is a ConversationState record
                await prisma.conversationState.upsert({
                    where: { employeeId: employee.id },
                    update: { state: BotState.MENU_SENT, selectedMeal: null, selectedFood: null },
                    create: { employeeId: employee.id, state: BotState.MENU_SENT }
                });
            } catch (error) {
                console.error(`Failed to send reminder to ${employee.whatsappNumber}`, error);
            }
        }
    });
    console.log('Daily scheduler started. Job will run at 6:00 PM.');
};
