"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.resetState = exports.updateState = exports.getOrCreateState = exports.BotState = void 0;
const prisma_1 = __importDefault(require("../db/prisma"));
var BotState;
(function (BotState) {
    BotState["IDLE"] = "IDLE";
    BotState["AWAITING_USERNAME"] = "AWAITING_USERNAME";
    BotState["AWAITING_PASSWORD"] = "AWAITING_PASSWORD";
    BotState["MENU_SENT"] = "MENU_SENT";
    BotState["MEAL_SELECTED"] = "MEAL_SELECTED";
    BotState["FOOD_SELECTION_PENDING"] = "FOOD_SELECTION_PENDING";
    BotState["FIRST_CONFIRMATION_PENDING"] = "FIRST_CONFIRMATION_PENDING";
    BotState["SECOND_CONFIRMATION_PENDING"] = "SECOND_CONFIRMATION_PENDING";
})(BotState || (exports.BotState = BotState = {}));
const getOrCreateState = async (whatsappNumber) => {
    let employee = await prisma_1.default.employee.findUnique({
        where: { whatsappNumber }
    });
    if (!employee || !employee.isActive) {
        // Auto-register for testing purposes
        employee = await prisma_1.default.employee.create({
            data: {
                name: 'Test User',
                whatsappNumber,
                isActive: true
            }
        });
        console.log(`Auto-registered new test user: ${whatsappNumber}`);
    }
    let state = await prisma_1.default.conversationState.findUnique({
        where: { employeeId: employee.id }
    });
    if (!state) {
        state = await prisma_1.default.conversationState.create({
            data: {
                employeeId: employee.id,
                state: BotState.IDLE
            }
        });
    }
    return { employee, state };
};
exports.getOrCreateState = getOrCreateState;
const updateState = async (employeeId, updateData) => {
    return prisma_1.default.conversationState.update({
        where: { employeeId },
        data: updateData
    });
};
exports.updateState = updateState;
const resetState = async (employeeId) => {
    return prisma_1.default.conversationState.update({
        where: { employeeId },
        data: {
            state: BotState.IDLE,
            selectedMeal: null,
            selectedFood: null,
            cartTotal: null
        }
    });
};
exports.resetState = resetState;
//# sourceMappingURL=stateMachine.js.map