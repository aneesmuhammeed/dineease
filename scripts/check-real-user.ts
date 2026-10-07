import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function checkRealUserAgain() {
    const number = "262779151904940"; 
    const employee = await prisma.employee.findFirst({
        where: { whatsappNumber: number }
    });
    
    console.log("Real user DB state:");
    console.log("lunchReminderTime:", employee?.lunchReminderTime);
    console.log("lastLunchReminderDate:", employee?.lastLunchReminderDate);
    
}

checkRealUserAgain().catch(console.error).finally(() => prisma.$disconnect());
