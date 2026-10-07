import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function checkTimes() {
    const number = "918078830836"; 
    const employee = await prisma.employee.findFirst({
        where: { whatsappNumber: number }
    });
    
    console.log("Current employee DB state:");
    console.log("lunchReminderTime:", employee?.lunchReminderTime);
    console.log("dinnerReminderTime:", employee?.dinnerReminderTime);
    console.log("lastLunchReminderDate:", employee?.lastLunchReminderDate);
    console.log("lastDinnerReminderDate:", employee?.lastDinnerReminderDate);
}

checkTimes().catch(console.error).finally(() => prisma.$disconnect());
