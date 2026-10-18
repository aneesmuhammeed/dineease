
import prisma from '../src/db/prisma';

async function reset() {
    console.log('Clearing Baileys WhatsApp session from database...');
    const result = await prisma.baileysAuth.deleteMany({
        where: {
            id: {
                startsWith: 'baileys-session-'
            }
        }
    });
    console.log(`Successfully deleted ${result.count} session records.`);
}

reset()
    .catch(console.error)
    .finally(() => prisma.$disconnect());
