"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const client_1 = require("./bot/client");
const handlers_1 = require("./bot/handlers");
const daily_1 = require("./scheduler/daily");
const timeouts_1 = require("./bot/timeouts");
const express_1 = __importDefault(require("express"));
const main = async () => {
    // 1. Initialize WhatsApp Client
    (0, client_1.initWhatsApp)();
    // 2. Setup Message Listener
    client_1.whatsappClient.on('message', async (message) => {
        await (0, handlers_1.handleIncomingMessage)(message);
    });
    // 3. Start the daily 6 PM scheduler
    (0, daily_1.startDailyScheduler)();
    // 4. Start the timeout sweeper
    (0, timeouts_1.startTimeoutSweeper)();
    // 5. Dummy Express Server for Render Free Tier (Web Services require a port)
    const app = (0, express_1.default)();
    const port = process.env.PORT || 3000;
    app.get('/', (req, res) => res.send('DineEase Bot is Running!'));
    app.listen(port, () => console.log(`Dummy web server listening on port ${port}`));
};
main().catch(console.error);
//# sourceMappingURL=index.js.map