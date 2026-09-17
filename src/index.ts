import 'dotenv/config';
import { initWhatsApp, whatsappClient } from './bot/client';
import { handleIncomingMessage } from './bot/handlers';
import { startDailyScheduler } from './scheduler/daily';
import { startTimeoutSweeper } from './bot/timeouts';

import express from 'express';

process.on('uncaughtException', (err) => {
    console.error('CRITICAL: Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('CRITICAL: Unhandled Rejection at:', promise, 'reason:', reason);
});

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
    
    // 5. Dummy Express Server for Render Free Tier (Web Services require a port)
    const app = express();
    const port = process.env.PORT || 3000;
    app.get('/', (req, res) => res.send('DineEase Bot is Running!'));
    app.listen(port, () => console.log(`Dummy web server listening on port ${port}`));
};

main().catch(console.error);
