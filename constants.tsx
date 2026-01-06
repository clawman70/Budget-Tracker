
import { CategoryType, BudgetItem } from './types';

export const INITIAL_DATA: BudgetItem[] = [
  // Deductions (Monthly)
  { id: '1', name: 'Social Security', amount: 880, type: CategoryType.DEDUCTION },
  { id: '2', name: 'Medicare', amount: 291, type: CategoryType.DEDUCTION },
  { id: '3', name: 'Federal Tax', amount: 2940, type: CategoryType.DEDUCTION },
  { id: '4', name: '401(k)', amount: 833.33, type: CategoryType.DEDUCTION },
  { id: '5', name: 'Insurance', amount: 413, type: CategoryType.DEDUCTION },
  { id: '6', name: 'HSA', amount: 358, type: CategoryType.DEDUCTION },

  // Fixed Expenses
  { id: '8', name: 'Auto Insurance', amount: 380, type: CategoryType.FIXED },
  { id: '9', name: 'Home Insurance', amount: 350, type: CategoryType.FIXED },
  { id: '10', name: 'Mortgage', amount: 1785, type: CategoryType.FIXED },
  { id: '28', name: 'Property Tax', amount: 800, type: CategoryType.FIXED },
  { id: '11', name: 'Natural Gas', amount: 150, type: CategoryType.FIXED },
  { id: '12', name: 'Electricity', amount: 400, type: CategoryType.FIXED },
  { id: '13', name: 'Verizon', amount: 70, type: CategoryType.FIXED },
  { id: '14', name: 'City of Keller', amount: 170, type: CategoryType.FIXED },
  { id: '16', name: 'Cell Phone', amount: 340, type: CategoryType.FIXED },
  { id: '17', name: 'House Keeper', amount: 300, type: CategoryType.FIXED },
  { id: '18', name: 'Misc Subscriptions', amount: 120, type: CategoryType.FIXED },
  { id: '19', name: 'Pest Control', amount: 27.50, type: CategoryType.FIXED },

  // Variable Expenses
  { id: '20', name: 'Dining', amount: 200, type: CategoryType.VARIABLE },
  { id: '21', name: 'Groceries', amount: 750, type: CategoryType.VARIABLE },
  { id: '22', name: 'Clothing', amount: 250, type: CategoryType.VARIABLE },
  { id: '23', name: 'Entertainment', amount: 150, type: CategoryType.VARIABLE },
  { id: '24', name: 'Gifts Given', amount: 75, type: CategoryType.VARIABLE },
  { id: '25', name: 'Fuel', amount: 250, type: CategoryType.VARIABLE },
  { id: '26', name: 'Misc', amount: 100, type: CategoryType.VARIABLE },
  { id: '27', name: 'Hair Cuts', amount: 75, type: CategoryType.VARIABLE },
];

export const INITIAL_SALARY = 250000;
export const INITIAL_COMMISSIONS = 80000;
