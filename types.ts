
export enum CategoryType {
  FIXED = 'FIXED',
  VARIABLE = 'VARIABLE',
  INCOME = 'INCOME',
  SAVINGS_GOAL = 'SAVINGS_GOAL',
  DEDUCTION = 'DEDUCTION',
  ANNUAL_VARIABLE = 'ANNUAL_VARIABLE'
}

export enum FilingStatus {
  SINGLE = 'SINGLE',
  MARRIED_JOINT = 'MARRIED_JOINT'
}

export enum FourOhOneKType {
  CONVENTIONAL = 'CONVENTIONAL',
  ROTH = 'ROTH'
}

export interface Transaction {
  id: string;
  date: string; // ISO YYYY-MM-DD
  amount: number;
  description: string;
  merchant: string;
  categoryId?: string; // Links to BudgetItem.id
}

export interface BudgetItem {
  id: string;
  name: string;
  amount: number;
  actualAmount?: number;
  type: CategoryType;
}

export interface BudgetState {
  items: BudgetItem[];
  annualSalary: number;
  annualCommissions: number;
  fourOhOneKPercent: number;
  fourOhOneKType: FourOhOneKType;
  bonusTaxPercent: number;
  bonusMonth: number; // 0-11 for Jan-Dec
  dependents: number;
  filingStatus: FilingStatus;
  monthlyHsa: number;
  monthlyInsurance: number;
  monthlySavingsGoal: number;
  transactions: Transaction[];
}
