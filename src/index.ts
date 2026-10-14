import 'dotenv/config';
import dns from 'node:dns';
import { Agent, setGlobalDispatcher } from 'undici';
import { initWhatsApp, whatsappSocket, currentQR } from './bot/client';
import { handleIncomingMessage } from './bot/handlers';
import { startDailyScheduler } from './scheduler/daily';
import { startTimeoutSweeper } from './bot/timeouts';

import express from 'express';

dns.setDefaultResultOrder('ipv4first');
setGlobalDispatcher(new Agent({
    connect: { timeout: 30000 }
}));

process.on('uncaughtException', (err) => {
    console.error('CRITICAL: Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('CRITICAL: Unhandled Rejection at:', promise, 'reason:', reason);
});

const main = async () => {
    // 1. Initialize WhatsApp Client
    initWhatsApp();

    // 2. Setup Message Listener (Handled inside initWhatsApp now)

    // 3. Start the daily 6 PM scheduler
    startDailyScheduler();

    // 4. Start the timeout sweeper
    startTimeoutSweeper();
    
    // 5. Dummy Express Server for Render Free Tier (Web Services require a port)
    const app = express();
    const port = process.env.PORT || 3000;
    app.get('/', (req, res) => res.send('DineEase Bot is Running!'));
    
    app.get('/qr', (req, res) => {
        if (currentQR) {
            res.send(`
                <html>
                    <body style="display:flex; justify-content:center; align-items:center; height:100vh; font-family:sans-serif; background-color:#f0f0f0;">
                        <div style="text-align:center; background:white; padding:40px; border-radius:10px; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
                            <h2>Scan with WhatsApp</h2>
                            <img src="https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(currentQR)}" alt="QR Code" />
                            <p style="color:#666; margin-top:20px;">If it doesn't work, refresh this page.</p>
                        </div>
                    </body>
                </html>
            `);
        } else {
            res.send('No QR code available right now. The bot might already be connected, or it is still loading.');
        }
    });

    app.listen(port, () => console.log(`Dummy web server listening on port ${port}`));
};

main().catch(console.error);
