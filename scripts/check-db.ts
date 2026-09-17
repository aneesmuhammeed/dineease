import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
    const count = await prisma.baileysAuth.count();
    console.log(`BaileysAuth count: ${count}`);
    
    if (count > 0) {
        const sample = await prisma.baileysAuth.findFirst();
        console.log(`Sample key: ${sample?.id}`);
    }
}

main().catch(console.error).finally(() => prisma.$disconnect());
