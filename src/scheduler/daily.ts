import cron from 'node-cron';
import { Employee } from '@prisma/client';
import prisma from '../db/prisma';
import { whatsappSocket, isWhatsAppConnected } from '../bot/client';
import { BotState } from '../bot/stateMachine';
import { checkMealBooked } from '../automation/dineEase';

type Meal = 'Lunch' | 'Dinner';

// Reminders that fall in the same minute are handled a few people at a time,
// so one slow portal login does not hold everyone else up.
const BATCH_SIZE = 5;

const MENU_TEXT = 'Please choose your meal:\n\nA. Breakfast\nB. Lunch\nC. Dinner\nD. Specials';

const toChatId = (whatsappNumber: string) =>
    whatsappNumber.includes('@') ? whatsappNumber : `${whatsappNumber}@s.whatsapp.net`;

/**
 * Atomically takes today's reminder slot for this meal. Returns false if another run
 * (or an earlier attempt today) already took it, which keeps a slow check from ever
 * causing a second reminder.
 */
async function claimSlot(employee: Employee, meal: Meal, today: string): Promise<boolean> {
    const result =
        meal === 'Lunch'
            ? await prisma.employee.updateMany({
                  where: { id: employee.id, OR: [{ lastLunchReminderDate: null }, { lastLunchReminderDate: { not: today } }] },
                  data: { lastLunchReminderDate: today }
              })
            : await prisma.employee.updateMany({
                  where: { id: employee.id, OR: [{ lastDinnerReminderDate: null }, { lastDinnerReminderDate: { not: today } }] },
                  data: { lastDinnerReminderDate: today }
              });
    return result.count === 1;
}

/** All checks first, the message last. */
async function remind(employee: Employee, meal: Meal, today: string): Promise<void> {
    if (!(await claimSlot(employee, meal, today))) return;

    const status = await checkMealBooked(employee, meal);
    if (status.booked) {
        console.log(`[Reminder] Skipped ${meal} for ${employee.name}: already booked/closed (${status.reason}${status.detail ? `: ${status.detail}` : ''}).`);
        return;
    }
    if (status.reason === 'unchecked') {
        console.log(`[Reminder] Could not verify ${meal} for ${employee.name} (${status.detail}); sending anyway.`);
    }

    // Everything can change while the portal check runs.
    if (!whatsappSocket || !isWhatsAppConnected) {
        console.warn(`[Reminder] WhatsApp disconnected before sending ${meal} reminder to ${employee.name}.`);
        return;
    }

    await whatsappSocket.sendMessage(toChatId(employee.whatsappNumber), {
        text: `It's time to order your ${meal}!\n\n${MENU_TEXT}`
    });

    await prisma.conversationState.upsert({
        where: { employeeId: employee.id },
        update: { state: BotState.MENU_SENT, selectedMeal: null, selectedFood: null },
        create: { employeeId: employee.id, state: BotState.MENU_SENT }
    });
}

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

            // One entry per person, so two meals due in the same minute share one portal login.
            const due = activeEmployees
                .map((employee) => {
                    const meals: Meal[] = [];
                    if (employee.lunchReminderTime === currentTime && employee.lastLunchReminderDate !== currentDate) meals.push('Lunch');
                    if (employee.dinnerReminderTime === currentTime && employee.lastDinnerReminderDate !== currentDate) meals.push('Dinner');
                    return { employee, meals };
                })
                .filter((d) => d.meals.length > 0);

            for (let i = 0; i < due.length; i += BATCH_SIZE) {
                await Promise.allSettled(
                    due.slice(i, i + BATCH_SIZE).map(async ({ employee, meals }) => {
                        for (const meal of meals) {
                            try {
                                await remind(employee, meal, currentDate);
                            } catch (error) {
                                // One person's failure must not stop anyone else's reminder.
                                console.error(`[Reminder] ${meal} reminder failed for ${employee.name}:`, error);
                            }
                        }
                    })
                );
            }
        } catch (error) {
            console.error('Error in dynamic scheduler:', error);
        }
    });
    console.log('Dynamic scheduler started. Checking every minute.');
};
