"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleIncomingMessage = exports.pendingOptionsCache = void 0;
const whatsapp_web_js_1 = require("whatsapp-web.js");
const stateMachine_1 = require("./stateMachine");
const dineEase_1 = require("../automation/dineEase");
const prisma_1 = __importDefault(require("../db/prisma"));
// In-memory cache to map A, B, C choices to the scraped food items
exports.pendingOptionsCache = new Map();
const handleIncomingMessage = async (message) => {
    console.log(`\n[DEBUG] Received message: "${message.body}" from: ${message.from}`);
    // Basic filtering: Ignore groups and broadcasts
    if (message.from.endsWith('@g.us') || message.isGroupMsg || message.from === 'status@broadcast') {
        console.log(`[DEBUG] Ignored message from ${message.from} (Group/Broadcast)`);
        return;
    }
    // The user's ID is the phone number without @c.us etc
    const whatsappNumber = message.from.split('@')[0];
    const text = message.body.trim().toUpperCase();
    try {
        const session = await (0, stateMachine_1.getOrCreateState)(whatsappNumber);
        if (!session) {
            return;
        }
        const { employee, state } = session;
        if (text === 'RESET CREDENTIALS') {
            await (0, dineEase_1.closeUserPage)(employee.id);
            await prisma_1.default.employee.update({
                where: { id: employee.id },
                data: { dineEaseUsername: null, dineEasePassword: null }
            });
            await message.reply('Your saved credentials have been erased.\n\nPlease reply with "HI" to start again.');
            await (0, stateMachine_1.resetState)(employee.id);
            return;
        }
        switch (state.state) {
            case stateMachine_1.BotState.IDLE:
                // Typically started by the cron job, but we can have manual trigger
                if (text === 'START' || text === 'HI' || text === 'HELLO') {
                    if (!employee.dineEaseUsername || !employee.dineEasePassword) {
                        await message.reply('Welcome! To automate your DineEase orders, I need your DineEase login details.\n\nPlease enter your DineEase *Username*:');
                        await (0, stateMachine_1.updateState)(employee.id, { state: stateMachine_1.BotState.AWAITING_USERNAME });
                    }
                    else {
                        await message.reply('🍱 Tomorrow\'s Food\n\nPlease choose your meal:\n\nA. Breakfast\nB. Lunch\nC. Dinner');
                        await (0, stateMachine_1.updateState)(employee.id, { state: stateMachine_1.BotState.MENU_SENT });
                    }
                }
                else {
                    await message.reply('I am the DineEase Bot. Reply with "HI" or "START" to begin your food order.');
                }
                break;
            case stateMachine_1.BotState.AWAITING_USERNAME:
                // The actual message body contains the username, preserve case if needed
                await prisma_1.default.employee.update({
                    where: { id: employee.id },
                    data: { dineEaseUsername: message.body.trim() }
                });
                await message.reply('Great! Now please enter your DineEase *Password*:');
                await (0, stateMachine_1.updateState)(employee.id, { state: stateMachine_1.BotState.AWAITING_PASSWORD });
                break;
            case stateMachine_1.BotState.AWAITING_PASSWORD:
                await prisma_1.default.employee.update({
                    where: { id: employee.id },
                    data: { dineEasePassword: message.body.trim() }
                });
                // Password saved, proceed to menu
                await message.reply('Credentials saved successfully! (Note: Delete your password message for security if you wish).\n\n🍱 Tomorrow\'s Food\n\nPlease choose your meal:\n\nA. Breakfast\nB. Lunch\nC. Dinner');
                await (0, stateMachine_1.updateState)(employee.id, { state: stateMachine_1.BotState.MENU_SENT });
                break;
            case stateMachine_1.BotState.MENU_SENT:
                if (['A', 'B', 'C'].includes(text)) {
                    const mealMap = { 'A': 'Breakfast', 'B': 'Lunch', 'C': 'Dinner' };
                    const selectedMeal = mealMap[text];
                    await message.reply(`Searching DineEase menu for ${selectedMeal}...\nPlease wait a moment.`);
                    // State transitions to MEAL_SELECTED
                    await (0, stateMachine_1.updateState)(employee.id, { state: stateMachine_1.BotState.MEAL_SELECTED, selectedMeal });
                    // Trigger web automation to scrape food
                    const foodOptions = await (0, dineEase_1.scrapeAvailableFood)(employee, selectedMeal);
                    if (!foodOptions || foodOptions.length === 0) {
                        await message.reply(`Sorry, no food options found for ${selectedMeal}.`);
                        await (0, stateMachine_1.resetState)(employee.id);
                        return;
                    }
                    // Save options to in-memory cache for the next step
                    exports.pendingOptionsCache.set(employee.id, foodOptions);
                    // Format options
                    let optionsText = `🍛 ${selectedMeal} Options\n\n`;
                    foodOptions.forEach((food, idx) => {
                        const letter = String.fromCharCode(65 + idx); // A, B, C...
                        optionsText += `${letter}. *${food.name}* - ${food.price}\n   _${food.desc}_\n\n`;
                    });
                    await message.reply(optionsText);
                    await (0, stateMachine_1.updateState)(employee.id, { state: stateMachine_1.BotState.FOOD_SELECTION_PENDING });
                }
                else {
                    await message.reply('Invalid choice. Please reply with A, B, or C.');
                }
                break;
            case stateMachine_1.BotState.FOOD_SELECTION_PENDING:
                if (text.length === 1 && text >= 'A' && text <= 'Z') {
                    const options = exports.pendingOptionsCache.get(employee.id);
                    if (!options) {
                        await message.reply('Session expired. Please start over by sending "HI".');
                        await (0, stateMachine_1.resetState)(employee.id);
                        return;
                    }
                    const selectedIdx = text.charCodeAt(0) - 65; // A=0, B=1, ...
                    if (selectedIdx < 0 || selectedIdx >= options.length) {
                        await message.reply('Invalid choice. Please select a valid letter.');
                        return;
                    }
                    const selectedFood = options[selectedIdx];
                    await message.reply(`Adding *${selectedFood.name}* to the plate... Please wait.`);
                    // Temporarily update DB so addToPlateAndVerify has context
                    await (0, stateMachine_1.updateState)(employee.id, { selectedFood: selectedFood.name, cartTotal: parseFloat(selectedFood.price.replace(/[^0-9.]/g, '')) || 0 });
                    // Actually run the automation to add to plate
                    const result = await (0, dineEase_1.addToPlateAndVerify)(employee, { ...state, selectedFood: selectedFood.name });
                    if (!result.success) {
                        await message.reply(`Failed to add ${selectedFood.name} to plate: ${result.error}\n\nPlease try again later.`);
                        await (0, stateMachine_1.resetState)(employee.id);
                        return;
                    }
                    await (0, stateMachine_1.updateState)(employee.id, { state: stateMachine_1.BotState.FIRST_CONFIRMATION_PENDING });
                    const reviewMsg = `⚠️ REVIEW YOUR ORDER\n\nDate: Tomorrow\nMeal: ${state.selectedMeal}\nFood: ${selectedFood.name}\nQuantity: 1\nTotal: ${selectedFood.price}\n\nAre you sure you want to proceed?\n\nReply:\nP - PROCEED\nor\nC - CANCEL`;
                    await message.reply(reviewMsg);
                }
                else {
                    await message.reply('Please reply with a single letter (e.g., A, B, C) corresponding to your food choice.');
                }
                break;
            case stateMachine_1.BotState.FIRST_CONFIRMATION_PENDING:
                if (text === 'P' || text === 'PROCEED') {
                    await message.reply('Finalizing your order... Please wait.');
                    // Trigger web automation to submit the cart
                    const result = await (0, dineEase_1.processFinalOrder)(employee, state);
                    if (result.success) {
                        await message.reply(`✅ Order Confirmed!\n\nReference ID: ${result.referenceId}\nYour meal has been booked for tomorrow.`);
                    }
                    else {
                        await message.reply(`❌ Order Failed.\nReason: ${result.error}\n\nPlease try again later.`);
                    }
                    await (0, stateMachine_1.resetState)(employee.id);
                }
                else if (text === 'C' || text === 'CANCEL') {
                    await (0, dineEase_1.closeUserPage)(employee.id);
                    await message.reply('Order cancelled. Reply with "HI" to start again.');
                    await (0, stateMachine_1.resetState)(employee.id);
                }
                else {
                    await message.reply('Please reply with P to confirm your order, or C to cancel.');
                }
                break;
            default:
                // Unhandled state
                break;
        }
    }
    catch (error) {
        console.error('Error handling message:', error);
        await message.reply('⚠️ An unexpected error occurred. The process has been stopped.');
        await (0, stateMachine_1.resetState)(employee.id);
    }
};
exports.handleIncomingMessage = handleIncomingMessage;
//# sourceMappingURL=handlers.js.map