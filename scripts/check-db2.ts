import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
    const employees = await prisma.employee.findMany();
    console.log(`Employees:`, employees);
    
    const states = await prisma.conversationState.findMany();
    console.log(`Conversation States:`, states);
}

main().catch(console.error).finally(() => prisma.$disconnect());
