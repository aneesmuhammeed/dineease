import 'dotenv/config';
import { initWhatsApp, whatsappClient } from './bot/client';
import { handleIncomingMessage } from './bot/handlers';
import { startDailyScheduler } from './scheduler/daily';
import { startTimeoutSweeper } from './bot/timeouts';

const main = async () => {
    // 1. Initialize WhatsApp Client
    initWhatsApp();

    // 2. Setup Message Listener
    whatsappClient.on('message', async (message) => {
        await handleIncomingMessage(message);
    });

    // 3. Start the daily 6 PM scheduler
    startDailyScheduler();

    // 4. Start the timeout sweeper
    startTimeoutSweeper();
};

main().catch(console.error);
