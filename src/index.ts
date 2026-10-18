import 'dotenv/config';
import dns from 'node:dns';
import { Agent, setGlobalDispatcher } from 'undici';
import { initWhatsApp, whatsappSocket, currentQR, isWhatsAppConnected, resetWhatsAppSession } from './bot/client';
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

    // 2. Start the daily scheduler
    startDailyScheduler();

    // 3. Start the timeout sweeper
    startTimeoutSweeper();
    
    // 4. Express Server for Render Web Service & QR Management
    const app = express();
    const port = process.env.PORT || 3000;

    app.get('/', (req, res) => {
        const statusHtml = isWhatsAppConnected 
            ? '<span style="color:#10b981; font-weight:bold;">CONNECTED 🟢</span>'
            : (currentQR 
                ? '<span style="color:#f59e0b; font-weight:bold;">AWAITING QR SCAN 🟡</span>' 
                : '<span style="color:#ef4444; font-weight:bold;">DISCONNECTED / INITIALIZING 🔴</span>');

        res.send(`
            <!DOCTYPE html>
            <html>
                <head>
                    <title>DineEase WhatsApp Bot Dashboard</title>
                    <meta name="viewport" content="width=device-width, initial-scale=1">
                    <style>
                        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0f172a; color: #f8fafc; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; padding: 20px; box-sizing: border-box; }
                        .card { background: #1e293b; border-radius: 16px; padding: 32px; max-width: 480px; width: 100%; box-shadow: 0 10px 25px rgba(0,0,0,0.4); text-align: center; border: 1px solid #334155; }
                        h1 { font-size: 24px; margin-bottom: 8px; color: #38bdf8; }
                        p { color: #94a3b8; font-size: 15px; line-height: 1.5; }
                        .badge { display: inline-block; padding: 8px 16px; background: #0f172a; border-radius: 9999px; margin: 16px 0; border: 1px solid #334155; }
                        .btn { display: block; padding: 12px 20px; border-radius: 8px; font-size: 15px; font-weight: 600; text-decoration: none; margin: 10px 0; cursor: pointer; transition: all 0.2s; border: none; }
                        .btn-primary { background: #2563eb; color: white; }
                        .btn-primary:hover { background: #1d4ed8; }
                        .btn-danger { background: #dc2626; color: white; }
                        .btn-danger:hover { background: #b91c1c; }
                    </style>
                </head>
                <body>
                    <div class="card">
                        <h1>🤖 DineEase WhatsApp Bot</h1>
                        <p>Status Monitor & Session Manager</p>
                        <div class="badge">Status: ${statusHtml}</div>
                        <br/>
                        <a href="/qr" class="btn btn-primary">📱 Open QR Code Scanner</a>
                        <form action="/reset" method="POST" onsubmit="return confirm('Are you sure you want to clear session and re-authenticate?');">
                            <button type="submit" class="btn btn-danger" style="width:100%;">🔄 Re-authenticate / Reset Session</button>
                        </form>
                    </div>
                </body>
            </html>
        `);
    });

    app.get('/status', (req, res) => {
        res.json({
            connected: isWhatsAppConnected,
            hasQR: !!currentQR,
            uptime: Math.floor(process.uptime()),
            timestamp: new Date().toISOString()
        });
    });
    
    app.get('/qr', (req, res) => {
        if (isWhatsAppConnected) {
            res.send(`
                <!DOCTYPE html>
                <html>
                    <head>
                        <title>WhatsApp Bot Connected</title>
                        <meta name="viewport" content="width=device-width, initial-scale=1">
                        <meta http-equiv="refresh" content="15">
                        <style>
                            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0f172a; color: #f8fafc; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; padding: 20px; }
                            .card { background: #1e293b; border-radius: 16px; padding: 36px; max-width: 440px; text-align: center; border: 1px solid #334155; }
                            .icon { font-size: 54px; margin-bottom: 12px; }
                            h2 { color: #10b981; margin: 0 0 10px; }
                            p { color: #94a3b8; font-size: 15px; }
                            .btn { display: inline-block; padding: 10px 18px; border-radius: 8px; font-weight: 600; text-decoration: none; margin-top: 20px; border: none; cursor: pointer; }
                            .btn-secondary { background: #334155; color: #f8fafc; }
                            .btn-danger { background: #ef4444; color: white; }
                        </style>
                    </head>
                    <body>
                        <div class="card">
                            <div class="icon">✅</div>
                            <h2>WhatsApp is Connected!</h2>
                            <p>The bot is currently authenticated and ready to handle incoming messages and scheduled reminders.</p>
                            <a href="/" class="btn btn-secondary">Back to Dashboard</a>
                            <br/><br/>
                            <form action="/reset" method="POST" onsubmit="return confirm('Do you want to log out and link another phone number?');">
                                <button type="submit" class="btn btn-danger">Relink / Switch WhatsApp Account</button>
                            </form>
                        </div>
                    </body>
                </html>
            `);
        } else if (currentQR) {
            res.send(`
                <!DOCTYPE html>
                <html>
                    <head>
                        <title>Scan WhatsApp QR Code</title>
                        <meta name="viewport" content="width=device-width, initial-scale=1">
                        <meta http-equiv="refresh" content="8">
                        <style>
                            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0f172a; color: #f8fafc; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; padding: 20px; }
                            .card { background: #1e293b; border-radius: 16px; padding: 32px; max-width: 440px; text-align: center; border: 1px solid #334155; }
                            h2 { color: #38bdf8; margin-top: 0; }
                            p { color: #94a3b8; font-size: 14px; margin-bottom: 20px; }
                            .qr-wrapper { background: white; padding: 16px; border-radius: 12px; display: inline-block; box-shadow: 0 4px 12px rgba(0,0,0,0.3); }
                            .qr-wrapper img { display: block; width: 260px; height: 260px; }
                            .step { text-align: left; background: #0f172a; padding: 12px 16px; border-radius: 8px; margin-top: 20px; font-size: 13px; color: #cbd5e1; }
                            .step ol { margin: 6px 0 0; padding-left: 20px; }
                            .note { font-size: 12px; color: #64748b; margin-top: 14px; }
                        </style>
                    </head>
                    <body>
                        <div class="card">
                            <h2>📱 Scan with WhatsApp</h2>
                            <p>Open WhatsApp on your phone and link this device:</p>
                            <div class="qr-wrapper">
                                <img src="https://api.qrserver.com/v1/create-qr-code/?size=260x260&margin=0&data=${encodeURIComponent(currentQR)}" alt="WhatsApp QR Code" />
                            </div>
                            <div class="step">
                                <strong>Instructions:</strong>
                                <ol>
                                    <li>Open WhatsApp on your phone</li>
                                    <li>Tap <strong>Settings</strong> or <strong>Three Dots ⋮</strong></li>
                                    <li>Select <strong>Linked Devices</strong> &gt; <strong>Link a Device</strong></li>
                                    <li>Point your camera at this QR code</li>
                                </ol>
                            </div>
                            <div class="note">🔄 This page automatically refreshes every 8 seconds with the newest QR.</div>
                        </div>
                    </body>
                </html>
            `);
        } else {
            res.send(`
                <!DOCTYPE html>
                <html>
                    <head>
                        <title>Connecting WhatsApp...</title>
                        <meta name="viewport" content="width=device-width, initial-scale=1">
                        <meta http-equiv="refresh" content="5">
                        <style>
                            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0f172a; color: #f8fafc; display: flex; justify-content: center; align-items: center; min-height: 100vh; margin: 0; padding: 20px; }
                            .card { background: #1e293b; border-radius: 16px; padding: 36px; max-width: 440px; text-align: center; border: 1px solid #334155; }
                            h2 { color: #f59e0b; margin-top: 0; }
                            p { color: #94a3b8; font-size: 15px; }
                            .spinner { border: 4px solid #334155; border-top: 4px solid #38bdf8; border-radius: 50%; width: 40px; height: 40px; animation: spin 1s linear infinite; margin: 20px auto; }
                            @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
                            .btn { display: inline-block; padding: 10px 18px; border-radius: 8px; font-weight: 600; text-decoration: none; margin-top: 15px; border: none; cursor: pointer; background: #dc2626; color: white; }
                        </style>
                    </head>
                    <body>
                        <div class="card">
                            <div class="spinner"></div>
                            <h2>Waiting for QR Code...</h2>
                            <p>The bot is connecting to WhatsApp or generating a new session QR code.</p>
                            <p style="font-size: 13px; color: #64748b;">This page will automatically refresh every 5 seconds until ready.</p>
                            <form action="/reset" method="POST">
                                <button type="submit" class="btn">Force Session Reset</button>
                            </form>
                        </div>
                    </body>
                </html>
            `);
        }
    });

    const handleReset = async (req: express.Request, res: express.Response) => {
        try {
            await resetWhatsAppSession();
            res.send(`
                <!DOCTYPE html>
                <html>
                    <head>
                        <meta http-equiv="refresh" content="3;url=/qr">
                        <title>Resetting Session</title>
                        <style>
                            body { font-family: sans-serif; background: #0f172a; color: white; display: flex; justify-content: center; align-items: center; height: 100vh; }
                            .box { text-align: center; }
                        </style>
                    </head>
                    <body>
                        <div class="box">
                            <h2>Session Cleared!</h2>
                            <p>Restarting WhatsApp connection and generating a new QR code... Redirecting to /qr in 3 seconds...</p>
                        </div>
                    </body>
                </html>
            `);
        } catch (e) {
            res.status(500).send('Error resetting session: ' + e);
        }
    };

    app.post('/reset', handleReset);
    app.get('/reset', handleReset);

    // Self-ping to help prevent Render Free Tier from idling if RENDER_EXTERNAL_URL is available
    if (process.env.RENDER_EXTERNAL_URL) {
        const pingUrl = `${process.env.RENDER_EXTERNAL_URL}/status`;
        console.log(`[KeepAlive] Enabling self-ping for Render: ${pingUrl}`);
        setInterval(async () => {
            try {
                await fetch(pingUrl);
            } catch (err) {
                // Ignore ping failures
            }
        }, 10 * 60 * 1000); // every 10 minutes
    }

    app.listen(port, () => console.log(`DineEase bot web server listening on port ${port}`));
};

main().catch(console.error);
