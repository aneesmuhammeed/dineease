import { Employee, ConversationState } from '@prisma/client';
import { Page } from 'playwright';
export declare const closeUserPage: (employeeId: number) => Promise<void>;
export declare const getOrCreateUserPage: (employee: Employee) => Promise<Page>;
export declare const scrapeAvailableFood: (employee: Employee, selectedMeal: string) => Promise<{
    name: string;
    desc: string;
    price: string;
}[]>;
export declare const addToPlateAndVerify: (employee: Employee, state: ConversationState) => Promise<{
    success: boolean;
    error?: never;
} | {
    success: boolean;
    error: any;
}>;
export declare const processFinalOrder: (employee: Employee, state: ConversationState) => Promise<{
    success: boolean;
    total: number;
    referenceId: string;
    error?: never;
} | {
    success: boolean;
    error: any;
    total?: never;
    referenceId?: never;
}>;
//# sourceMappingURL=dineEase.d.ts.map