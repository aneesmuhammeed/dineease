import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function checkState() {
    const number = "918078830836"; // India country code
    const employee = await prisma.employee.findFirst({
        where: { whatsappNumber: number },
        include: { conversationState: true }
    });
    
    console.log("Employee status:", employee?.conversationState);
}

checkState().catch(console.error).finally(() => prisma.$disconnect());
