export declare enum BotState {
    IDLE = "IDLE",
    AWAITING_USERNAME = "AWAITING_USERNAME",
    AWAITING_PASSWORD = "AWAITING_PASSWORD",
    MENU_SENT = "MENU_SENT",
    MEAL_SELECTED = "MEAL_SELECTED",
    FOOD_SELECTION_PENDING = "FOOD_SELECTION_PENDING",
    FIRST_CONFIRMATION_PENDING = "FIRST_CONFIRMATION_PENDING",
    SECOND_CONFIRMATION_PENDING = "SECOND_CONFIRMATION_PENDING"
}
export declare const getOrCreateState: (whatsappNumber: string) => Promise<{
    employee: {
        id: number;
        whatsappNumber: string;
        name: string;
        dineEaseUsername: string | null;
        dineEasePassword: string | null;
        isActive: boolean;
    };
    state: {
        id: number;
        employeeId: number;
        state: string;
        selectedMeal: string | null;
        selectedFood: string | null;
        cartTotal: number | null;
        lastUpdatedAt: Date;
    };
}>;
export declare const updateState: (employeeId: number, updateData: any) => Promise<{
    id: number;
    employeeId: number;
    state: string;
    selectedMeal: string | null;
    selectedFood: string | null;
    cartTotal: number | null;
    lastUpdatedAt: Date;
}>;
export declare const resetState: (employeeId: number) => Promise<{
    id: number;
    employeeId: number;
    state: string;
    selectedMeal: string | null;
    selectedFood: string | null;
    cartTotal: number | null;
    lastUpdatedAt: Date;
}>;
//# sourceMappingURL=stateMachine.d.ts.map