import { Message } from 'whatsapp-web.js';
import { getOrCreateState, updateState, resetState, BotState } from './stateMachine';
import { scrapeAvailableFood, addToPlateAndVerify, processFinalOrder, closeUserPage } from '../automation/dineEase';  
import prisma from '../db/prisma';

// In-memory cache to map A, B, C choices to the scraped food items
export const pendingOptionsCache = new Map<number, any[]>();

export const handleIncomingMessage = async (message: Message) => {
    console.log(`\n[DEBUG] Received message: "${message.body}" from: ${message.from}`);
    // Basic filtering: Ignore groups and broadcasts
    if (message.from.endsWith('@g.us') || message.from === 'status@broadcast') {
        console.log(`[DEBUG] Ignored message from ${message.from} (Group/Broadcast)`);
        return;
    }

    // The user's ID is the phone number without @c.us etc
    const whatsappNumber = message.from.split('@')[0];
    const text = message.body.trim().toUpperCase();

    let employeeId: number | null = null;
    try {
        const session = await getOrCreateState(whatsappNumber);
        if (!session) {
            return;
        }

        const { employee, state } = session;
        employeeId = employee.id;

        if (text === 'RESET CREDENTIALS') {
            await closeUserPage(employee.id);
            await prisma.employee.update({
                where: { id: employee.id },
                data: { dineEaseUsername: null, dineEasePassword: null }
            });
            await message.reply('Your saved credentials have been erased.\n\nPlease reply with "HI" to start again.');
            await resetState(employee.id);
            return;
        }

        switch (state.state) {
            case BotState.IDLE:
                // Typically started by the cron job, but we can have manual trigger
                if (text === 'START' || text === 'HI' || text === 'HELLO') {
                    if (!employee.dineEaseUsername || !employee.dineEasePassword) {
                        await message.reply('Welcome! To automate your DineEase orders, I need your DineEase login details.\n\nPlease enter your DineEase *Username*:');
                        await updateState(employee.id, { state: BotState.AWAITING_USERNAME });
                    } else {
                        await message.reply('🍱 Tomorrow\'s Food\n\nPlease choose your meal:\n\nA. Breakfast\nB. Lunch\nC. Dinner');
                        await updateState(employee.id, { state: BotState.MENU_SENT });
                    }
                } else {
                    await message.reply('I am the DineEase Bot. Reply with "HI" or "START" to begin your food order.');
                }
                break;

            case BotState.AWAITING_USERNAME:
                // The actual message body contains the username, preserve case if needed
                await prisma.employee.update({
                    where: { id: employee.id },
                    data: { dineEaseUsername: message.body.trim() }
                });
                await message.reply('Great! Now please enter your DineEase *Password*:');
                await updateState(employee.id, { state: BotState.AWAITING_PASSWORD });
                break;

            case BotState.AWAITING_PASSWORD:
                await prisma.employee.update({
                    where: { id: employee.id },
                    data: { dineEasePassword: message.body.trim() }
                });
                // Password saved, proceed to menu
                await message.reply('Credentials saved successfully! (Note: Delete your password message for security if you wish).\n\n🍱 Tomorrow\'s Food\n\nPlease choose your meal:\n\nA. Breakfast\nB. Lunch\nC. Dinner');
                await updateState(employee.id, { state: BotState.MENU_SENT });
                break;

            case BotState.MENU_SENT:
                if (['A', 'B', 'C'].includes(text)) {
                    const mealMap: { [key: string]: string } = { 'A': 'Breakfast', 'B': 'Lunch', 'C': 'Dinner' };
                    const selectedMeal = mealMap[text];
                    
                    await message.reply(`Searching DineEase menu for ${selectedMeal}...\nPlease wait a moment.`);
                    
                    // State transitions to MEAL_SELECTED
                    await updateState(employee.id, { state: BotState.MEAL_SELECTED, selectedMeal });
                    
                    // Trigger web automation to scrape food
                    const foodOptions = await scrapeAvailableFood(employee, selectedMeal);
                    
                    if (!foodOptions || foodOptions.length === 0) {
                        await message.reply(`Sorry, no food options found for ${selectedMeal}.`);
                        await resetState(employee.id);
                        return;
                    }

                    // Save options to in-memory cache for the next step
                    pendingOptionsCache.set(employee.id, foodOptions);

                    // Format options
                    let optionsText = `🍛 ${selectedMeal} Options\n\n`;
                    foodOptions.forEach((food: any, idx: number) => {
                        const letter = String.fromCharCode(65 + idx); // A, B, C...
                        optionsText += `${letter}. *${food.name}* - ${food.price}\n   _${food.desc}_\n\n`;
                    });
                    
                    await message.reply(optionsText);
                    await updateState(employee.id, { state: BotState.FOOD_SELECTION_PENDING });
                } else {
                    await message.reply('Invalid choice. Please reply with A, B, or C.');
                }
                break;

            case BotState.FOOD_SELECTION_PENDING:
                if (text.length === 1 && text >= 'A' && text <= 'Z') {
                    const options = pendingOptionsCache.get(employee.id);
                    if (!options) {
                        await message.reply('Session expired. Please start over by sending "HI".');
                        await resetState(employee.id);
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
                    await updateState(employee.id, { selectedFood: selectedFood.name, cartTotal: parseFloat(selectedFood.price.replace(/[^0-9.]/g, '')) || 0 });

                    // Actually run the automation to add to plate
                    const result = await addToPlateAndVerify(employee, { ...state, selectedFood: selectedFood.name });
                    
                    if (!result.success) {
                        await message.reply(`Failed to add ${selectedFood.name} to plate: ${result.error}\n\nPlease try again later.`);
                        await resetState(employee.id);
                        return;
                    }

                    await updateState(employee.id, { state: BotState.FIRST_CONFIRMATION_PENDING });

                    const reviewMsg = `⚠️ REVIEW YOUR ORDER\n\nDate: Tomorrow\nMeal: ${state.selectedMeal}\nFood: ${selectedFood.name}\nQuantity: 1\nTotal: ${selectedFood.price}\n\nAre you sure you want to proceed?\n\nReply:\nP - PROCEED\nor\nC - CANCEL`;
                    await message.reply(reviewMsg);
                } else {
                    await message.reply('Please reply with a single letter (e.g., A, B, C) corresponding to your food choice.');
                }
                break;

            case BotState.FIRST_CONFIRMATION_PENDING:
                if (text === 'P' || text === 'PROCEED') {
                    await message.reply('Finalizing your order... Please wait.');
                    
                    // Trigger web automation to submit the cart
                    const result = await processFinalOrder(employee, state);
                    
                    if (result.success) {
                        await message.reply(`✅ Order Confirmed!\n\nReference ID: ${result.referenceId}\nYour meal has been booked for tomorrow.`);
                    } else {
                        await message.reply(`❌ Order Failed.\nReason: ${result.error}\n\nPlease try again later.`);
                    }
                    await resetState(employee.id);
                } else if (text === 'C' || text === 'CANCEL') {
                    await closeUserPage(employee.id);
                    await message.reply('Order cancelled. Reply with "HI" to start again.');
                    await resetState(employee.id);
                } else {
                    await message.reply('Please reply with P to confirm your order, or C to cancel.');
                }
                break;

            default:
                // Unhandled state
                break;
        }
    } catch (error) {
        console.error('Error handling message:', error);
        await message.reply('⚠️ An unexpected error occurred. The process has been stopped.');
        if (employeeId) {
            await resetState(employeeId);
        }
    }
};
