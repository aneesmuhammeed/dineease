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
    
    // Check if the current time matches!
    const now = new Date();
    const currentHour = now.getHours().toString().padStart(2, '0');
    const currentMin = now.getMinutes().toString().padStart(2, '0');
    const currentTime = `${currentHour}:${currentMin}`;
    
    console.log(`Current Time according to script: ${currentTime}`);
}

checkRealUserAgain().catch(console.error).finally(() => prisma.$disconnect());
