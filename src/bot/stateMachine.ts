import prisma from '../db/prisma';

export enum BotState {
    IDLE = 'IDLE',
    AWAITING_USERNAME = 'AWAITING_USERNAME',
    AWAITING_PASSWORD = 'AWAITING_PASSWORD',
    MENU_SENT = 'MENU_SENT',
    MEAL_SELECTED = 'MEAL_SELECTED',
    FOOD_SELECTION_PENDING = 'FOOD_SELECTION_PENDING',
    SPECIAL_SELECTION_PENDING = 'SPECIAL_SELECTION_PENDING',
    FIRST_CONFIRMATION_PENDING = 'FIRST_CONFIRMATION_PENDING',
    SECOND_CONFIRMATION_PENDING = 'SECOND_CONFIRMATION_PENDING',
    
    // Timeset states
    TIMESET_MEAL_SELECTION = 'TIMESET_MEAL_SELECTION',
    TIMESET_LUNCH_POLL = 'TIMESET_LUNCH_POLL',
    TIMESET_DINNER_POLL = 'TIMESET_DINNER_POLL',
    TIMESET_CUSTOM_LUNCH_TIME = 'TIMESET_CUSTOM_LUNCH_TIME',
    TIMESET_CUSTOM_DINNER_TIME = 'TIMESET_CUSTOM_DINNER_TIME',
    TURNOFF_REMINDER_SELECTION = 'TURNOFF_REMINDER_SELECTION'
}

export const getOrCreateState = async (whatsappNumber: string) => {
    let employee = await prisma.employee.findUnique({
        where: { whatsappNumber }
    });

    if (!employee) {
        const phoneDigits = whatsappNumber.replace(/[^0-9]/g, '');
        if (phoneDigits) {
            employee = await prisma.employee.findFirst({
                where: {
                    OR: [
                        { whatsappNumber: phoneDigits },
                        { whatsappNumber: { startsWith: phoneDigits } }
                    ]
                }
            });
            if (employee) {
                employee = await prisma.employee.update({
                    where: { id: employee.id },
                    data: { whatsappNumber }
                });
            }
        }
    }

    if (!employee) {
        // Auto-register for testing purposes
        employee = await prisma.employee.create({
            data: {
                name: 'Test User',
                whatsappNumber,
                isActive: true
            }
        });
        console.log(`Auto-registered new test user: ${whatsappNumber}`);
    } else if (!employee.isActive) {
        employee = await prisma.employee.update({
            where: { id: employee.id },
            data: { isActive: true }
        });
    }

    let state = await prisma.conversationState.findUnique({
        where: { employeeId: employee.id }
    });

    if (!state) {
        state = await prisma.conversationState.create({
            data: {
                employeeId: employee.id,
                state: BotState.IDLE
            }
        });
    }

    return { employee, state };
};

export const updateState = async (employeeId: number, updateData: any) => {
    return prisma.conversationState.update({
        where: { employeeId },
        data: updateData
    });
};

export const resetState = async (employeeId: number) => {
    return prisma.conversationState.update({
        where: { employeeId },
        data: {
            state: BotState.IDLE,
            selectedMeal: null,
            selectedFood: null,
            cartTotal: null
        }
    });
};
