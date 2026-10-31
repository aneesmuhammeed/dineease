import cron from 'node-cron';
import prisma from '../db/prisma';
import { whatsappSocket, isWhatsAppConnected } from '../bot/client';
import { BotState } from '../bot/stateMachine';
import { hasOrderedMealOnWebsite } from '../automation/dineEase';

export const startDailyScheduler = () => {
    // Run every minute to check for dynamic times
    cron.schedule('* * * * *', async () => {
        if (!whatsappSocket || !isWhatsAppConnected) {
            return;
        }

        const now = new Date();

        const currentHour = now.getHours().toString().padStart(2, '0');
        const currentMin = now.getMinutes().toString().padStart(2, '0');
        const currentTime = `${currentHour}:${currentMin}`;
        const currentDate = now.toISOString().split('T')[0];

        try {
            const activeEmployees = await prisma.employee.findMany({
                where: { isActive: true }
            });

            for (const employee of activeEmployees) {
                // Skip if reminders are turned off
                if (!employee.lunchReminderTime && !employee.dinnerReminderTime) {
                    continue;
                }

                const chatId = employee.whatsappNumber.includes('@') 
                    ? employee.whatsappNumber 
                    : `${employee.whatsappNumber}@s.whatsapp.net`;

                // Check Lunch Reminder
                if (employee.lunchReminderTime === currentTime && employee.lastLunchReminderDate !== currentDate) {
                    // Food order check temporarily disabled for testing/setup
                    // const hasOrdered = await hasOrderedMealOnWebsite(employee, 'Lunch');
                    
                    await whatsappSocket.sendMessage(chatId, { text: "It's time to order your Lunch!\n\nPlease choose your meal:\n\nA. Breakfast\nB. Lunch\nC. Dinner\nD. Specials" });
                    
                    await prisma.conversationState.upsert({
                        where: { employeeId: employee.id },
                        update: { state: BotState.MENU_SENT, selectedMeal: null, selectedFood: null },
                        create: { employeeId: employee.id, state: BotState.MENU_SENT }
                    });
                    
                    await prisma.employee.update({
                        where: { id: employee.id },
                        data: { lastLunchReminderDate: currentDate }
                    });
                }

                // Check Dinner Reminder
                if (employee.dinnerReminderTime === currentTime && employee.lastDinnerReminderDate !== currentDate) {
                    // Food order check temporarily disabled for testing/setup
                    // const hasOrdered = await hasOrderedMealOnWebsite(employee, 'Dinner');
                    
                    await whatsappSocket.sendMessage(chatId, { text: "It's time to order your Dinner!\n\nPlease choose your meal:\n\nA. Breakfast\nB. Lunch\nC. Dinner\nD. Specials" });
                    
                    await prisma.conversationState.upsert({
                        where: { employeeId: employee.id },
                        update: { state: BotState.MENU_SENT, selectedMeal: null, selectedFood: null },
                        create: { employeeId: employee.id, state: BotState.MENU_SENT }
                    });
                    
                    await prisma.employee.update({
                        where: { id: employee.id },
                        data: { lastDinnerReminderDate: currentDate }
                    });
                }
            }
        } catch (error) {
            console.error('Error in dynamic scheduler:', error);
        }
    });
    console.log('Dynamic scheduler started. Checking every minute.');
};
