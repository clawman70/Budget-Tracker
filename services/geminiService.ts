import { GoogleGenAI } from "@google/genai";
import { BudgetState } from "../types";

export const getBudgetInsights = async (state: BudgetState) => {
  // Initialize with the API key from environment variables.
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

  const totalIncome = (state.annualSalary + state.annualCommissions) / 12;
  const fixedTotal = state.items.filter(i => i.type === 'FIXED').reduce((sum, i) => sum + i.amount, 0);
  const variableTotal = state.items.filter(i => i.type === 'VARIABLE').reduce((sum, i) => sum + i.amount, 0);
  const deductionsTotal = state.items.filter(i => i.type === 'DEDUCTION').reduce((sum, i) => sum + i.amount, 0);
  const savingsTotal = state.items.filter(i => i.type === 'SAVINGS_GOAL').reduce((sum, i) => sum + i.amount, 0);

  const takeHome = totalIncome - deductionsTotal;
  const currentSurplus = takeHome - fixedTotal - variableTotal;

  const prompt = `
    Analyze this personal budget for someone with an annual base salary of $${state.annualSalary} and commissions of $${state.annualCommissions}.
    
    Monthly Figures:
    - Gross Monthly Income: $${totalIncome.toFixed(2)}
    - Taxes/Deductions: $${deductionsTotal.toFixed(2)}
    - Fixed Expenses: $${fixedTotal.toFixed(2)}
    - Variable Expenses: $${variableTotal.toFixed(2)}
    - Target Savings Goals: $${savingsTotal.toFixed(2)}
    - Current Liquid Surplus: $${currentSurplus.toFixed(2)}
    
    Itemized Expenses:
    ${state.items.map(i => `- ${i.name}: $${i.amount} (${i.type})`).join('\n')}

    Please provide a concise analysis:
    1. Financial health score (1-100)
    2. Top 3 suggestions for optimizing the budget.
    3. Insights on the "Surplus" vs "Savings Goals" balance.
    Keep the tone professional and expert.
  `;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: prompt,
    });
    // Correctly extract text output from response.text property.
    return response.text;
  } catch (error) {
    console.error("Gemini Error:", error);
    return "I'm sorry, I couldn't analyze the budget at this moment. Please check your connection or try again later.";
  }
};

export const categorizeTransactions = async (transactions: any[], categories: any[]) => {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

  const categoryNames = categories.map(c => ({ id: c.id, name: c.name }));
  const transactionItems = transactions.map(t => ({ id: t.id, description: t.description, amount: t.amount }));

  const prompt = `
    You are a financial AI. Categorize the following transactions into the provided categories. 
    Only use the Category IDs provided. If a transaction doesn't fit well, pick the closest one.
    
    Categories:
    ${JSON.stringify(categoryNames)}
    
    Transactions:
    ${JSON.stringify(transactionItems)}
    
    Return ONLY a JSON array of objects mapping transaction ID to category ID, like this:
    [{"transactionId": "...", "categoryId": "..."}]
  `;

  try {
    const result = await ai.models.generateContent({
      model: 'gemini-1.5-flash',
      contents: prompt,
    });

    const text = result.text;
    const cleaned = text.replace(/```json/g, '').replace(/```/g, '').trim();
    return JSON.parse(cleaned);
  } catch (error) {
    console.error("Categorization Error:", error);
    return [];
  }
};