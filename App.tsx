
import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  PieChart, Pie, Cell, ResponsiveContainer,
  Tooltip, BarChart, Bar, XAxis, YAxis, Legend
} from 'recharts';
import {
  Plus, Trash2, Wallet, Lightbulb, Calculator, ChevronRight,
  Calendar, ArrowRight, ShieldCheck, BarChart3, Heart, Users, Info, Zap, AlertCircle, Plane, TrendingUp,
  Download, Upload
} from 'lucide-react';
import { BudgetItem, CategoryType, BudgetState, FilingStatus, FourOhOneKType } from './types';
import { INITIAL_DATA, INITIAL_SALARY, INITIAL_COMMISSIONS } from './constants';
import { Card } from './components/Card';
import { getBudgetInsights, categorizeTransactions } from './services/geminiService';
import { auth, db, googleProvider, signInWithPopup, signOut, onAuthStateChanged } from './services/firebase';
import { User } from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';

const COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#6366f1', '#14b8a6'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

// 2024 Tax Constants
const SS_WAGE_CAP = 168600;
const SS_RATE = 0.062;
const MEDICARE_RATE = 0.0145;
const ADD_MEDICARE_RATE = 0.009;

const ADD_MEDICARE_THRESHOLD = {
  [FilingStatus.SINGLE]: 200000,
  [FilingStatus.MARRIED_JOINT]: 250000
};

const STANDARD_DEDUCTION = {
  [FilingStatus.SINGLE]: 14600,
  [FilingStatus.MARRIED_JOINT]: 29200
};

const CHILD_TAX_CREDIT = 2000;

const TAX_BRACKETS = {
  [FilingStatus.SINGLE]: [
    { limit: 11600, rate: 0.10 }, { limit: 47150, rate: 0.12 }, { limit: 100525, rate: 0.22 },
    { limit: 191950, rate: 0.24 }, { limit: 243725, rate: 0.32 }, { limit: 609350, rate: 0.35 },
    { limit: Infinity, rate: 0.37 }
  ],
  [FilingStatus.MARRIED_JOINT]: [
    { limit: 23200, rate: 0.10 }, { limit: 94300, rate: 0.12 }, { limit: 201050, rate: 0.22 },
    { limit: 383900, rate: 0.24 }, { limit: 487450, rate: 0.32 }, { limit: 731200, rate: 0.35 },
    { limit: Infinity, rate: 0.37 }
  ]
};

const CustomAnnualTooltip = ({ active, payload }: any) => {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    return (
      <div className="bg-white p-4 border border-slate-200 shadow-xl rounded-lg min-w-[200px]">
        <div className="flex items-center gap-2 mb-3 border-b border-slate-100 pb-2">
          <div className="w-3 h-3 rounded-full" style={{ backgroundColor: data.color }}></div>
          <p className="text-xs font-black text-slate-800 uppercase tracking-tighter">{data.name}</p>
        </div>
        <div className="space-y-2">
          {data.breakdown ? data.breakdown.map((item: any, idx: number) => (
            <div key={idx} className="flex justify-between items-center text-[10px]">
              <span className="text-slate-500 font-medium">{item.label}</span>
              <span className="text-slate-900 font-bold tabular-nums">${Math.round(item.val).toLocaleString()}</span>
            </div>
          )) : (
            <p className="text-[10px] text-slate-900 font-bold tabular-nums">${Math.round(data.value).toLocaleString()}</p>
          )}
          <div className="pt-2 border-t border-slate-50 flex justify-between items-center text-[11px] font-black">
            <span className="text-slate-800">Total</span>
            <span className="text-slate-900">${Math.round(data.value).toLocaleString()}</span>
          </div>
        </div>
      </div>
    );
  }
  return null;
};

const App: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<BudgetState>(() => {
    const defaultState: BudgetState = {
      items: INITIAL_DATA.filter(i =>
        !['social security', 'medicare', 'federal tax', 'hsa', '401(k)', '401k', 'insurance'].includes(i.name.toLowerCase())
      ),
      annualSalary: INITIAL_SALARY,
      annualCommissions: INITIAL_COMMISSIONS,
      fourOhOneKPercent: 4,
      fourOhOneKType: FourOhOneKType.CONVENTIONAL,
      bonusTaxPercent: 22,
      bonusMonth: 2,
      dependents: 1,
      filingStatus: FilingStatus.MARRIED_JOINT,
      monthlyHsa: 358.00,
      monthlyInsurance: 413.00,
      monthlySavingsGoal: 2500.00,
      transactions: []
    };

    try {
      const saved = localStorage.getItem('wealthtrack_data');
      if (saved) {
        const parsed = JSON.parse(saved);
        return { ...defaultState, ...parsed };
      }
    } catch (e) {
      console.error("Failed to load saved data", e);
    }
    return defaultState;
  });

  const [aiInsight, setAiInsight] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<number>(new Date().getMonth());
  const [isCategorizing, setIsCategorizing] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      if (u && db && Object.keys(db).length > 0) {
        // Load data from Firestore
        try {
          const docRef = doc(db, 'budgets', u.uid);
          const docSnap = await getDoc(docRef);
          if (docSnap.exists()) {
            setState(docSnap.data() as BudgetState);
          }
        } catch (err) {
          console.error("Failed to load from cloud:", err);
        }
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    localStorage.setItem('wealthtrack_data', JSON.stringify(state));

    // Sync to cloud if logged in and configured
    if (user && db && Object.keys(db).length > 0) {
      const syncToCloud = async () => {
        setIsSyncing(true);
        try {
          await setDoc(doc(db, 'budgets', user.uid), state);
        } catch (err) {
          console.error("Cloud Sync Error:", err);
        } finally {
          setIsSyncing(false);
        }
      };
      const timeout = setTimeout(syncToCloud, 2000); // Debounce sync
      return () => clearTimeout(timeout);
    }
  }, [state, user]);

  const totals = useMemo(() => {
    const salary = Number(state.annualSalary) || 0;
    const commissions = Number(state.annualCommissions) || 0;
    const totalGrossPotential = salary + commissions;
    const monthlyBaseGross = salary / 12;
    const status = state.filingStatus || FilingStatus.SINGLE;

    const monthlyHSA = Number(state.monthlyHsa) || 0;
    const monthlyInsurance = Number(state.monthlyInsurance) || 0;
    const contribRate = (Number(state.fourOhOneKPercent) || 0) / 100;
    const monthly401kFromBase = monthlyBaseGross * contribRate;
    const isConventional = state.fourOhOneKType === FourOhOneKType.CONVENTIONAL;

    // FICA
    const ficaTaxableSalaryAnnual = Math.max(0, salary - (monthlyHSA * 12) - (monthlyInsurance * 12));
    const annualSS_Base = Math.min(ficaTaxableSalaryAnnual, SS_WAGE_CAP) * SS_RATE;
    const monthlySS_Avg = annualSS_Base / 12;

    const medThreshold = ADD_MEDICARE_THRESHOLD[status] || 200000;
    const annualMedicareBase_Base = ficaTaxableSalaryAnnual * MEDICARE_RATE;
    const annualMedicareSurplus_Base = Math.max(0, ficaTaxableSalaryAnnual - medThreshold) * ADD_MEDICARE_RATE;
    const monthlyMedicare_Avg = (annualMedicareBase_Base + annualMedicareSurplus_Base) / 12;

    // Federal Income Tax
    const preTaxDeductionsAnnual = (monthlyHSA * 12) + (monthlyInsurance * 12) + (isConventional ? (monthly401kFromBase * 12) : 0);
    const standardDeduction = STANDARD_DEDUCTION[status] || 14600;
    const taxableBaseIncome = Math.max(0, salary - preTaxDeductionsAnnual - standardDeduction);

    let annualFederalTaxBase = 0;
    let prevLimit = 0;
    const brackets = TAX_BRACKETS[status] || TAX_BRACKETS[FilingStatus.SINGLE];
    for (const bracket of brackets) {
      if (taxableBaseIncome > prevLimit) {
        const taxableInBracket = Math.min(taxableBaseIncome - prevLimit, bracket.limit - prevLimit);
        annualFederalTaxBase += taxableInBracket * bracket.rate;
        prevLimit = bracket.limit;
      } else break;
    }
    const totalCredits = (Number(state.dependents) || 0) * CHILD_TAX_CREDIT;
    annualFederalTaxBase = Math.max(0, annualFederalTaxBase - totalCredits);
    const monthlyFederalTax = annualFederalTaxBase / 12;

    const otherMonthlyDeductions = state.items
      .filter(i => i.type === CategoryType.DEDUCTION)
      .reduce((s, i) => s + (Number(i.amount) || 0), 0);

    const totalMonthlyDeductions = otherMonthlyDeductions + monthly401kFromBase + monthlySS_Avg + monthlyMedicare_Avg + monthlyFederalTax + monthlyHSA + monthlyInsurance;
    const monthlyTakeHome = monthlyBaseGross - totalMonthlyDeductions;

    // Transaction Aggregation
    const currentMonthTransactions = state.transactions.filter(t => {
      const d = new Date(t.date);
      return d.getMonth() === selectedMonth;
    });

    const getActualForCategory = (categoryId: string) => {
      const fromTransactions = currentMonthTransactions
        .filter(t => t.categoryId === categoryId)
        .reduce((sum, t) => sum + t.amount, 0);
      const item = state.items.find(i => i.id === categoryId);
      return fromTransactions > 0 ? fromTransactions : (item?.actualAmount || 0);
    };

    // Bonus Specific Calculations
    const annual401kFromBonus = commissions * contribRate;
    const bonusTaxes = commissions * ((Number(state.bonusTaxPercent) || 0) / 100);

    // Calculate FICA for bonus based on the month it is paid
    const ficaTaxableBeforeBonus = (monthlyBaseGross * state.bonusMonth) - (monthlyHSA * state.bonusMonth) - (monthlyInsurance * state.bonusMonth);
    const bonusSS = Math.max(0, Math.min(commissions, SS_WAGE_CAP - ficaTaxableBeforeBonus)) * SS_RATE;
    const medTaxableBefore = ficaTaxableBeforeBonus;
    const medTaxableAfter = ficaTaxableBeforeBonus + commissions;
    const bonusMedicareBase = commissions * MEDICARE_RATE;
    const bonusAdditionalMedicare = (Math.max(0, medTaxableAfter - medThreshold) - Math.max(0, medTaxableBefore - medThreshold)) * ADD_MEDICARE_RATE;
    const bonusMedicare = bonusMedicareBase + bonusAdditionalMedicare;

    const netAnnualBonus = commissions - bonusTaxes - annual401kFromBonus - bonusSS - bonusMedicare;

    const fixed = state.items.filter(i => i.type === CategoryType.FIXED).reduce((s, i) => s + (Number(i.amount) || 0), 0);
    const variable = state.items.filter(i => i.type === CategoryType.VARIABLE).reduce((s, i) => s + (Number(i.amount) || 0), 0);
    const totalSpending = fixed + variable;

    const fixedActual = state.items.filter(i => i.type === CategoryType.FIXED).reduce((s, i) => s + getActualForCategory(i.id), 0);
    const variableActual = state.items.filter(i => i.type === CategoryType.VARIABLE).reduce((s, i) => s + getActualForCategory(i.id), 0);
    const totalActualSpending = fixedActual + variableActual;

    const monthlySavingsGoal = Number(state.monthlySavingsGoal) || 0;
    const monthlySurplus = monthlyTakeHome - totalSpending - monthlySavingsGoal;

    const annualRecurringSurplus = monthlySurplus * 12;

    // Annual Variable Items (Travel, Home Improvement, etc.)
    const annualVariableTotal = state.items
      .filter(i => i.type === CategoryType.ANNUAL_VARIABLE)
      .reduce((s, i) => s + (Number(i.amount) || 0), 0);

    const totalAnnualSurplus = (annualRecurringSurplus + netAnnualBonus) - annualVariableTotal;

    const annualEmployee401k = (salary * contribRate) + annual401kFromBonus;
    const annualEmployerMatch401k = totalGrossPotential * Math.min(0.04, contribRate);

    // Full Annual Inclusive Summary
    const totalAnnualEconomicValue = totalGrossPotential + annualEmployerMatch401k;

    const annualInclusiveFederalTax = (monthlyFederalTax * 12) + bonusTaxes;
    const annualInclusiveSS = (monthlySS_Avg * 12) + bonusSS;
    const annualInclusiveMedicare = (monthlyMedicare_Avg * 12) + bonusMedicare;
    const annualInclusiveDeductions = (monthlyInsurance + otherMonthlyDeductions) * 12;
    const annualTotalOverhead = annualInclusiveFederalTax + annualInclusiveSS + annualInclusiveMedicare + annualInclusiveDeductions;

    const annualInclusiveSpent = (totalSpending * 12) + annualVariableTotal;
    const annualInclusiveSaved = annualEmployee401k + annualEmployerMatch401k + (monthlyHSA * 12) + (monthlySavingsGoal * 12);
    const annualInclusiveUnallocated = totalAnnualSurplus;

    // Timeline calculation
    let currentIncome = 0;
    let ssMonth = null;
    let medicareMonth = null;
    for (let m = 0; m < 12; m++) {
      currentIncome += monthlyBaseGross;
      if (m === state.bonusMonth) currentIncome += commissions;

      // Calculate taxable portion for FICA (HSA/Insurance deductions)
      const cumulativeFicaTaxable = currentIncome - (monthlyHSA * (m + 1)) - (monthlyInsurance * (m + 1));

      if (ssMonth === null && cumulativeFicaTaxable >= SS_WAGE_CAP) ssMonth = m;
      if (medicareMonth === null && cumulativeFicaTaxable >= medThreshold) medicareMonth = m;
    }

    return {
      totalGrossPotential,
      monthlyBaseGross,
      monthly401kFromBase,
      annual401kFromBonus,
      bonusSS,
      bonusMedicare,
      annualEmployee401k,
      annualEmployerMatch401k,
      annualHSA: monthlyHSA * 12,
      monthlyHSA,
      monthlyInsurance,
      monthlySavingsGoal,
      annualSavingsGoal: monthlySavingsGoal * 12,
      monthlySS_Avg,
      monthlyMedicare_Avg,
      monthlyFederalTax,
      totalMonthlyDeductions,
      monthlyTakeHome,
      netAnnualBonus,
      bonusTaxes,
      fixed,
      variable,
      totalSpending,
      monthlySurplus,
      annualRecurringSurplus,
      annualVariableTotal,
      totalAnnualSurplus,
      ssMonth,
      medicareMonth,
      totalAnnualEconomicValue,
      annualTotalOverhead,
      annualInclusiveSpent,
      annualInclusiveSaved,
      annualInclusiveUnallocated,
      annualInclusiveFederalTax,
      annualInclusiveSS,
      annualInclusiveMedicare,
      annualInclusiveDeductions,
      fixedTotalAnnual: fixed * 12,
      variableTotalAnnual: variable * 12,
      fixedActual,
      variableActual,
      totalActualSpending,
      getActualForCategory,
      currentMonthTransactions
    };
  }, [state]);

  const wealthData = useMemo(() => [
    { name: '401(k)', 'Your Contribution': totals.annualEmployee401k, 'Employer Match': totals.annualEmployerMatch401k },
    { name: 'HSA', 'Your Contribution': totals.annualHSA, 'Employer Match': 0 },
    { name: 'Other Savings', 'Your Contribution': totals.annualSavingsGoal, 'Employer Match': 0 }
  ], [totals]);

  const surplusData = useMemo(() => [
    {
      name: 'Surplus',
      'Monthly Surplus (12x)': Math.max(0, totals.annualRecurringSurplus),
      'Annual Bonus Net': Math.max(0, totals.netAnnualBonus),
      'Annual Strategic Spend': -totals.annualVariableTotal
    }
  ], [totals]);

  const chartData = useMemo(() => [
    { name: 'Fixed Expenses', value: totals.fixed },
    { name: 'Variable Expenses', value: totals.variable },
    { name: 'Monthly Taxes/Deductions', value: totals.totalMonthlyDeductions },
    { name: 'Savings Goal', value: totals.monthlySavingsGoal },
    { name: 'Monthly Surplus', value: Math.max(0, totals.monthlySurplus) }
  ], [totals]);

  // Updated Annual Summary Chart Data with Breakdown lists for the Tooltip
  const annualAllocationData = useMemo(() => [
    {
      name: 'Taxes & Deductions',
      value: totals.annualTotalOverhead,
      color: '#64748b',
      breakdown: [
        { label: 'Federal Income Tax', val: totals.annualInclusiveFederalTax },
        { label: 'Social Security', val: totals.annualInclusiveSS },
        { label: 'Medicare', val: totals.annualInclusiveMedicare },
        { label: 'Benefits / Other', val: totals.annualInclusiveDeductions }
      ]
    },
    {
      name: 'Spent',
      value: totals.annualInclusiveSpent,
      color: '#ef4444',
      breakdown: [
        { label: 'Monthly Fixed', val: totals.fixedTotalAnnual },
        { label: 'Monthly Variable', val: totals.variableTotalAnnual },
        { label: 'Annual Strategic', val: totals.annualVariableTotal }
      ]
    },
    {
      name: 'Saved',
      value: totals.annualInclusiveSaved,
      color: '#3b82f6',
      breakdown: [
        { label: '401(k) + Match', val: totals.annualEmployee401k + totals.annualEmployerMatch401k },
        { label: 'HSA Savings', val: totals.annualHSA },
        { label: 'Cash Savings', val: totals.annualSavingsGoal }
      ]
    },
    {
      name: 'Unallocated',
      value: totals.annualInclusiveUnallocated,
      color: '#10b981'
    }
  ], [totals]);

  const handleAddItem = (type: CategoryType) => {
    const newItem: BudgetItem = { id: Date.now().toString(), name: 'New Item', amount: 0, type };
    setState(prev => ({ ...prev, items: [...prev.items, newItem] }));
  };

  const handleUpdateItem = (id: string, updates: Partial<BudgetItem>) => {
    setState(prev => ({ ...prev, items: prev.items.map(item => item.id === id ? { ...item, ...updates } : item) }));
  };

  const handleDeleteItem = (id: string) => {
    setState(prev => ({ ...prev, items: prev.items.filter(item => item.id !== id) }));
  };

  const runAiAnalysis = async () => {
    setIsAnalyzing(true);
    const insight = await getBudgetInsights(state);
    setAiInsight(insight || null);
    setIsAnalyzing(false);
  };

  const handleExportData = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(state, null, 2));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", `wealthtrack_budget_${new Date().toISOString().split('T')[0]}.json`);
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
  };

  const handleImportData = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const json = JSON.parse(e.target?.result as string);
        if (json && typeof json === 'object') {
          setState(json);
          alert('Data imported successfully.');
        }
      } catch (err) {
        alert('Failed to parse the file. Please ensure it is a valid WealthTrack JSON export.');
      }
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleImportActuals = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const json = JSON.parse(e.target?.result as string);
        if (Array.isArray(json)) {
          // Expected format: [{ name: "Item Name", actualAmount: 100 }, ...]
          const updates = new Map(json.map((item: any) => [item.name?.toLowerCase(), item.actualAmount]));

          setState(prev => ({
            ...prev,
            items: prev.items.map(item => {
              const newVal = updates.get(item.name.toLowerCase());
              return newVal !== undefined ? { ...item, actualAmount: Number(newVal) } : item;
            })
          }));
          alert('Actuals imported successfully.');
        } else {
          alert('Invalid format. Expected an array of items.');
        }
      } catch (err) {
        alert('Failed to parse the file.');
      }
    };
    reader.readAsText(file);
    if (event.target) event.target.value = '';
  };

  const handleImportCSV = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const text = e.target?.result as string;
        const lines = text.split(/\r?\n/);
        const newTransactions: any[] = [];

        if (lines.length < 2) {
          alert("The CSV file seems to be empty or has only one line.");
          return;
        }

        // Detect column indices from header
        const header = lines[0].split(',').map(s => s.trim().replace(/^"|"$/g, '').toLowerCase());

        let dateIdx = header.findIndex(h => h.includes('date'));
        let descIdx = header.findIndex(h => h.includes('desc') || h.includes('memo') || h.includes('merchant') || h.includes('name'));
        let amtIdx = header.findIndex(h => h.includes('amount') || h.includes('value'));

        // Fallback to 0, 1, 2 if not found
        if (dateIdx === -1) dateIdx = 0;
        if (descIdx === -1) descIdx = 1;
        if (amtIdx === -1) amtIdx = header.length > 2 ? 2 : -1;

        if (amtIdx === -1) {
          alert("Could not find an 'Amount' column. Please ensure your CSV has headers or uses the standard 'Date, Description, Amount' format.");
          return;
        }

        for (let i = 1; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line) continue;

          // Better split that handles quotes
          const columns = line.split(/,(?=(?:(?:[^"]*"){2})*[^"]*$)/);
          const cleaned = columns.map(s => s.trim().replace(/^"|"$/g, ''));

          if (cleaned.length > Math.max(dateIdx, descIdx, amtIdx)) {
            const dateStr = cleaned[dateIdx];
            const desc = cleaned[descIdx];
            const amtStr = cleaned[amtIdx];

            const dateObj = new Date(dateStr);
            const parsedAmt = parseFloat(amtStr.replace(/[$,\s]/g, ''));

            if (!isNaN(dateObj.getTime()) && desc && !isNaN(parsedAmt)) {
              newTransactions.push({
                id: Math.random().toString(36).substr(2, 9),
                date: dateObj.toISOString().split('T')[0],
                description: desc,
                merchant: desc.split(' ')[0],
                amount: Math.abs(parsedAmt)
              });
            }
          }
        }

        if (newTransactions.length === 0) {
          alert("No valid transactions found. Please ensure your CSV has headers and valid dates/amounts (e.g., Column 1: Date, Column 2: Desc, Column 3: Amount).");
          return;
        }

        setState(prev => ({
          ...prev,
          transactions: [...prev.transactions, ...newTransactions]
        }));
        alert(`Imported ${newTransactions.length} transactions. You can now use AI to categorize them.`);
      } catch (err) {
        console.error("CSV Import Error:", err);
        alert("An error occurred while parsing the CSV. Please check the format.");
      }
    };
    reader.readAsText(file);
    if (event.target) event.target.value = '';
  };

  const triggerAiCategorization = async () => {
    setIsCategorizing(true);
    try {
      const uncategorized = state.transactions.filter(t => !t.categoryId);
      if (uncategorized.length === 0) {
        alert("No uncategorized transactions found.");
        return;
      }

      const categories = state.items;
      const mappings = await categorizeTransactions(uncategorized, categories);

      setState(prev => ({
        ...prev,
        transactions: prev.transactions.map(t => {
          const mapping = mappings.find((m: any) => m.transactionId === t.id);
          return mapping ? { ...t, categoryId: mapping.categoryId } : t;
        })
      }));
      alert("AI Categorization complete.");
    } catch (err) {
      alert("Failed to categorize transactions.");
    } finally {
      setIsCategorizing(false);
    }
  };

  return (
    <div className="min-h-screen pb-20 lg:pb-0 bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 py-6 px-6 shadow-sm">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-6">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-emerald-500 rounded-lg"><Wallet className="w-8 h-8 text-white" /></div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">WealthTrack</h1>
              <p className="text-slate-500 text-sm">Professional Financial Insights</p>
            </div>
          </div>
          <div className="flex items-center gap-3 bg-slate-100 p-1 rounded-xl border border-slate-200 overflow-x-auto max-w-[50%] md:max-w-none">
            {MONTHS.map((month, idx) => (
              <button
                key={month}
                onClick={() => setSelectedMonth(idx)}
                className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase whitespace-nowrap transition-all ${selectedMonth === idx
                  ? 'bg-white text-emerald-600 shadow-sm'
                  : 'text-slate-400 hover:text-slate-600'
                  }`}
              >
                {month.slice(0, 3)}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-6">
            <div className="flex items-center gap-4 border-l border-slate-200 pl-6 ml-6">
              {user ? (
                <div className="flex items-center gap-3">
                  <div className="text-right hidden md:block">
                    <p className="text-xs font-bold text-slate-900">{user.displayName}</p>
                    <p className="text-[10px] text-slate-400 font-medium">{isSyncing ? 'Syncing...' : 'Cloud Synced'}</p>
                  </div>
                  <img src={user.photoURL || ''} alt="Profile" className="w-8 h-8 rounded-full border border-slate-200" />
                  <button onClick={() => signOut(auth)} className="p-2 text-slate-400 hover:text-rose-500 transition-colors">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => signInWithPopup(auth, googleProvider)}
                  className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 hover:border-emerald-500 text-slate-700 rounded-lg text-xs font-bold transition-all shadow-sm"
                >
                  <Users className="w-4 h-4 text-emerald-500" /> Login with Google
                </button>
              )}
            </div>
            <button
              onClick={runAiAnalysis} disabled={isAnalyzing}
              className="flex items-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-300 transition-colors rounded-lg text-white font-semibold shadow-sm"
            >
              <Lightbulb className={`w-5 h-5 ${isAnalyzing ? 'animate-pulse' : ''}`} />
              {isAnalyzing ? 'Analyzing...' : 'AI Insights'}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 lg:px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-8 space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card title={`${MONTHS[selectedMonth]} Take Home`}>
              <p className="text-2xl font-bold text-slate-900 mt-1">${totals.monthlyTakeHome.toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
              <p className="text-[10px] text-slate-400 mt-1 uppercase font-bold tracking-tight">Salary Only (Post-Taxes)</p>
            </Card>
            <Card title="Monthly Actual Spending">
              <p className="text-2xl font-bold text-rose-500 mt-1">${totals.totalActualSpending.toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
              <p className="text-[10px] text-slate-400 mt-1 uppercase font-bold tracking-tight">Totals from {totals.currentMonthTransactions.length} transactions</p>
            </Card>
            <Card title={`${MONTHS[selectedMonth]} Surplus`}>
              <p className={`text-2xl font-bold mt-1 ${totals.monthlyTakeHome - totals.totalActualSpending - totals.monthlySavingsGoal >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                ${(totals.monthlyTakeHome - totals.totalActualSpending - totals.monthlySavingsGoal).toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </p>
              <p className="text-[10px] text-slate-400 mt-1 uppercase font-bold tracking-tight">Budgeted: ${totals.monthlySurplus.toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
            </Card>
          </div>

          {aiInsight && (
            <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-6 shadow-sm relative animate-in fade-in slide-in-from-top-4 duration-500">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-bold text-emerald-900 flex items-center gap-2"><Lightbulb className="w-5 h-5" />AI Wealth Advisor</h3>
                <button onClick={() => setAiInsight(null)} className="text-emerald-400 hover:text-emerald-600 transition-colors"><Trash2 className="w-4 h-4" /></button>
              </div>
              <div className="text-emerald-800 text-sm whitespace-pre-line leading-relaxed font-medium">{aiInsight}</div>
            </div>
          )}

          <Card title="Projected Net Annual Surplus" action={<BarChart3 className="w-4 h-4 text-emerald-500" />}>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-8 h-48 relative">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={surplusData} layout="vertical" margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="name" hide />
                    <Tooltip
                      cursor={{ fill: 'transparent' }}
                      formatter={(v: number) => `$${v.toLocaleString()}`}
                    />
                    <Legend verticalAlign="top" align="left" iconType="circle" wrapperStyle={{ paddingBottom: '20px', fontSize: '12px' }} />
                    <Bar dataKey="Monthly Surplus (12x)" stackId="a" fill="#10b981" barSize={40} radius={[4, 0, 0, 4]} />
                    <Bar dataKey="Annual Bonus Net" stackId="a" fill="#3b82f6" barSize={40} radius={[0, 4, 4, 0]} />
                    <Bar dataKey="Annual Strategic Spend" stackId="a" fill="#ef4444" barSize={40} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="lg:col-span-4 flex justify-center">
                <div className="bg-slate-500/10 p-6 rounded-2xl border border-slate-200 text-center w-full max-w-[240px]">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">True Annual Surplus</p>
                  <p className="text-4xl font-bold text-emerald-500">${Math.round(totals.totalAnnualSurplus).toLocaleString()}</p>
                </div>
              </div>
            </div>
          </Card>

          <Card title="Estimated Annual Savings" action={<ShieldCheck className="w-4 h-4 text-emerald-500" />}>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={wealthData} layout="vertical" margin={{ left: 20 }}>
                    <XAxis type="number" hide />
                    <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} width={80} fontSize={11} fontWeight="600" />
                    <Tooltip formatter={(v: number) => `$${v.toLocaleString()}`} />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: '10px', paddingTop: '10px' }} />
                    <Bar dataKey="Your Contribution" stackId="b" fill="#10b981" barSize={20} radius={[0, 4, 4, 0]} />
                    <Bar dataKey="Employer Match" stackId="b" fill="#3b82f6" barSize={20} radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="lg:col-span-5">
                <div className="bg-white border border-slate-200 p-6 rounded-xl shadow-sm text-center">
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-2">Total Savings Baseline</p>
                  <p className="text-4xl font-bold text-slate-900 mb-4">${Math.round(totals.annualEmployee401k + totals.annualEmployerMatch401k + totals.annualHSA + totals.annualSavingsGoal).toLocaleString()}</p>
                  <div className="flex justify-between text-[10px] font-bold uppercase border-t pt-4">
                    <div className="text-left"><span className="text-slate-400">Match:</span> <span className="text-blue-500 font-black">${totals.annualEmployerMatch401k.toLocaleString()}</span></div>
                    <div className="text-right"><span className="text-slate-400">Employee:</span> <span className="text-emerald-500 font-black">${Math.round(totals.annualEmployee401k + totals.annualHSA + totals.annualSavingsGoal).toLocaleString()}</span></div>
                  </div>
                </div>
              </div>
            </div>
          </Card>

          <Card title="Professional Financial Configuration" action={<ChevronRight className="w-4 h-4 text-slate-400" />}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-12 gap-y-8">
              <div className="space-y-5">
                <h4 className="text-[11px] font-bold text-slate-400 uppercase tracking-widest border-b border-slate-100 pb-2">Earnings & Household</h4>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase">Base Salary (Annual)</label>
                    <input type="number" value={state.annualSalary || ''} onChange={(e) => setState(p => ({ ...p, annualSalary: parseFloat(e.target.value) || 0 }))} className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase">Target Bonus (Annual)</label>
                    <input type="number" value={state.annualCommissions || ''} onChange={(e) => setState(p => ({ ...p, annualCommissions: parseFloat(e.target.value) || 0 }))} className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1.5 flex items-center gap-1 uppercase"><Heart className="w-3 h-3 text-rose-500" /> Filing Status</label>
                    <select value={state.filingStatus} onChange={(e) => setState(p => ({ ...p, filingStatus: e.target.value as FilingStatus }))} className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500">
                      <option value={FilingStatus.SINGLE}>Single</option>
                      <option value={FilingStatus.MARRIED_JOINT}>Married Joint</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1.5 flex items-center gap-1 uppercase"><Users className="w-3 h-3" /> Dependents</label>
                    <input type="number" value={state.dependents} onChange={(e) => setState(p => ({ ...p, dependents: parseInt(e.target.value) || 0 }))} className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500" />
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 mb-1.5 flex items-center gap-1 uppercase"><Calendar className="w-3 h-3 text-blue-500" /> Bonus Payment Month</label>
                  <select value={state.bonusMonth} onChange={(e) => setState(p => ({ ...p, bonusMonth: parseInt(e.target.value) }))} className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500">
                    {MONTHS.map((month, idx) => <option key={month} value={idx}>{month}</option>)}
                  </select>
                </div>
              </div>
              <div className="space-y-5">
                <h4 className="text-[11px] font-bold text-slate-400 uppercase tracking-widest border-b border-slate-100 pb-2">Savings Strategy</h4>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase">401(k) %</label>
                    <input type="number" value={state.fourOhOneKPercent || ''} onChange={(e) => setState(p => ({ ...p, fourOhOneKPercent: parseFloat(e.target.value) || 0 }))} className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase">401(k) Type</label>
                    <select value={state.fourOhOneKType} onChange={(e) => setState(p => ({ ...p, fourOhOneKType: e.target.value as FourOhOneKType }))} className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500">
                      <option value={FourOhOneKType.CONVENTIONAL}>Conventional (Pre-tax)</option>
                      <option value={FourOhOneKType.ROTH}>Roth (Post-tax)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase">Monthly HSA</label>
                    <input type="number" value={state.monthlyHsa || ''} onChange={(e) => setState(p => ({ ...p, monthlyHsa: parseFloat(e.target.value) || 0 }))} className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase">Monthly Insurance</label>
                    <input type="number" value={state.monthlyInsurance || ''} onChange={(e) => setState(p => ({ ...p, monthlyInsurance: parseFloat(e.target.value) || 0 }))} className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase">Monthly Savings Goal</label>
                    <input type="number" value={state.monthlySavingsGoal || ''} onChange={(e) => setState(p => ({ ...p, monthlySavingsGoal: parseFloat(e.target.value) || 0 }))} className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500" />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-slate-500 mb-1.5 uppercase">Bonus Tax Rate %</label>
                    <input type="number" value={state.bonusTaxPercent || ''} onChange={(e) => setState(p => ({ ...p, bonusTaxPercent: parseFloat(e.target.value) || 0 }))} className="w-full px-4 py-2 bg-white border border-slate-200 rounded-lg text-sm font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500" />
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-8 pt-8 border-t border-slate-100">
              <h4 className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-4">Data Portability</h4>
              <div className="flex gap-4">
                <button
                  onClick={handleExportData}
                  className="flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition-colors"
                >
                  <Download className="w-3.5 h-3.5" /> Export Budget (JSON)
                </button>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" /> Import Budget
                </button>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleImportData}
                  accept=".json"
                  className="hidden"
                />

                <div className="relative">
                  <input
                    type="file"
                    onChange={handleImportCSV}
                    accept=".csv"
                    id="csv-upload"
                    className="hidden"
                  />
                  <label
                    htmlFor="csv-upload"
                    className="flex items-center gap-2 px-4 py-2 bg-blue-100 hover:bg-blue-200 text-blue-800 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" /> Import Statement (CSV)
                  </label>
                </div>
              </div>
              <p className="text-[9px] text-slate-400 mt-2 italic">Use these tools to back up your data or transfer your profile between browsers.</p>
            </div>
          </Card>

          <Card title="Variable Annual Expenses (Travel, Gifts, Home, etc.)" action={<Plane className="w-4 h-4 text-emerald-500" />}>
            <p className="text-[10px] text-slate-400 mb-4 font-bold uppercase tracking-tight">Deducted from Total Annual Surplus (not reflected in monthly cash flow)</p>
            <CategorySection
              title="Annual Strategic Allocations"
              items={state.items.filter(i => i.type === CategoryType.ANNUAL_VARIABLE)}
              onUpdate={handleUpdateItem}
              onDelete={handleDeleteItem}
              onAdd={() => handleAddItem(CategoryType.ANNUAL_VARIABLE)}
              total={totals.annualVariableTotal}
              colorClass="text-emerald-600"
            />
          </Card>

          <CategorySection
            title="Calculated Monthly Taxes & Deductions"
            items={state.items.filter(i => i.type === CategoryType.DEDUCTION)}
            onUpdate={handleUpdateItem} onDelete={handleDeleteItem} onAdd={() => handleAddItem(CategoryType.DEDUCTION)}
            total={totals.totalMonthlyDeductions} colorClass="text-rose-500"
            calculatedItems={[
              { name: 'Federal Income Tax', amount: totals.monthlyFederalTax, description: `Based on taxable income brackets` },
              { name: 'Social Security', amount: totals.monthlySS_Avg, description: `6.2% of FICA-taxable` },
              { name: 'Medicare', amount: totals.monthlyMedicare_Avg, description: `1.45% of FICA-taxable` },
              { name: `401(k) (${state.fourOhOneKType})`, amount: totals.monthly401kFromBase, description: `${state.fourOhOneKPercent}% of Base` },
              { name: 'HSA Contribution', amount: totals.monthlyHSA, description: 'Pre-tax health savings' },
              { name: 'Health Insurance', amount: totals.monthlyInsurance, description: 'Pre-tax premium' }
            ]}
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <CategorySection title="Fixed Monthly" items={state.items.filter(i => i.type === CategoryType.FIXED)} onUpdate={handleUpdateItem} onDelete={handleDeleteItem} onAdd={() => handleAddItem(CategoryType.FIXED)} total={totals.fixed} colorClass="text-slate-900" />
            <CategorySection title="Variable Monthly" items={state.items.filter(i => i.type === CategoryType.VARIABLE)} onUpdate={handleUpdateItem} onDelete={handleDeleteItem} onAdd={() => handleAddItem(CategoryType.VARIABLE)} total={totals.variable} colorClass="text-blue-500" />
          </div>
        </div>

        <div className="lg:col-span-4 space-y-8">
          <Card title={`${MONTHS[selectedMonth]} Transactions`} action={
            <button
              onClick={triggerAiCategorization}
              disabled={isCategorizing || state.transactions.length === 0}
              className="flex items-center gap-2 px-3 py-1 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-300 text-white rounded-lg text-[10px] font-bold transition-all"
            >
              <Zap className={`w-3 h-3 ${isCategorizing ? 'animate-spin' : ''}`} />
              {isCategorizing ? 'Categorizing...' : 'AI Categorize'}
            </button>
          }>
            <div className="max-h-[400px] overflow-y-auto pr-2 space-y-2">
              {totals.currentMonthTransactions.length === 0 ? (
                <div className="py-12 text-center">
                  <p className="text-xs text-slate-400 font-medium italic">No transactions for {MONTHS[selectedMonth]}.</p>
                </div>
              ) : (
                totals.currentMonthTransactions.map((t: any) => {
                  const category = state.items.find(i => i.id === t.categoryId);
                  return (
                    <div key={t.id} className="flex items-center justify-between p-3 bg-white border border-slate-100 rounded-xl hover:border-emerald-200 transition-colors group">
                      <div className="flex gap-3 items-center">
                        <div className="w-8 h-8 bg-slate-50 flex items-center justify-center rounded-lg text-slate-400 group-hover:bg-emerald-50 group-hover:text-emerald-500 transition-colors">
                          <ArrowRight className="w-4 h-4 rotate-45" />
                        </div>
                        <div className="overflow-hidden">
                          <p className="text-xs font-bold text-slate-900 leading-none mb-1 truncate">{t.merchant}</p>
                          <p className="text-[9px] text-slate-400 font-medium uppercase tracking-tighter truncate">{t.description}</p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-xs font-black text-slate-900 mb-1">${t.amount.toLocaleString()}</p>
                        <div className="flex items-center gap-1 justify-end">
                          <span className={`text-[9px] px-1.5 py-0.5 rounded flex items-center gap-1 font-bold ${category ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-50 text-slate-400'}`}>
                            {category ? category.name : 'Uncategorized'}
                          </span>
                          <button
                            onClick={() => setState(p => ({ ...p, transactions: p.transactions.filter(tr => tr.id !== t.id) }))}
                            className="opacity-0 group-hover:opacity-100 p-1 text-slate-300 hover:text-rose-500 transition-all"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </Card>
          <Card title="Annual Cash Flow Allocation" action={<TrendingUp className="w-4 h-4 text-emerald-500" />}>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={annualAllocationData}
                    innerRadius={60}
                    outerRadius={85}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {annualAllocationData.map((entry, index) => (
                      <Cell key={`annual-cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip content={<CustomAnnualTooltip />} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="text-center mb-6">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Total Annual Economic Value</p>
              <p className="text-3xl font-black text-slate-900">${Math.round(totals.totalAnnualEconomicValue).toLocaleString()}</p>
            </div>
            <div className="space-y-4">
              {annualAllocationData.map((entry) => (
                <div key={entry.name} className="group cursor-help">
                  <div className="flex items-center justify-between mb-1.5">
                    <div className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: entry.color }}></div>
                      <span className="text-xs font-bold text-slate-600 uppercase tracking-tight">{entry.name}</span>
                    </div>
                    <span className="text-xs font-black text-slate-900">${Math.round(entry.value).toLocaleString()}</span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                    <div
                      className="h-full transition-all duration-1000"
                      style={{
                        width: `${(entry.value / totals.totalAnnualEconomicValue) * 100}%`,
                        backgroundColor: entry.color
                      }}
                    ></div>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card title="Annual Bonus Net Yield">
            <div className="space-y-5">
              <div className="flex justify-between items-center">
                <span className="text-sm text-slate-400 font-medium">Gross Lump Sum ({MONTHS[state.bonusMonth]})</span>
                <span className="text-sm font-bold text-slate-900">${state.annualCommissions.toLocaleString()}</span>
              </div>
              <div className="space-y-2 border-t border-slate-100 pt-5">
                <div className="flex justify-between items-center text-xs text-rose-500 font-bold">
                  <span className="flex items-center gap-1"><ArrowRight className="w-3 h-3 rotate-45" /> Est. Fed Tax ({state.bonusTaxPercent}%)</span>
                  <span>-${totals.bonusTaxes.toLocaleString()}</span>
                </div>
                <div className="flex justify-between items-center text-xs text-rose-500 font-bold">
                  <span className="flex items-center gap-1"><ArrowRight className="w-3 h-3 rotate-45" /> Social Security</span>
                  <span>-${totals.bonusSS.toLocaleString()}</span>
                </div>
                <div className="flex justify-between items-center text-xs text-rose-500 font-bold">
                  <span className="flex items-center gap-1"><ArrowRight className="w-3 h-3 rotate-45" /> Medicare</span>
                  <span>-${totals.bonusMedicare.toLocaleString()}</span>
                </div>
                <div className="flex justify-between items-center text-xs text-rose-500 font-bold">
                  <span className="flex items-center gap-1"><ArrowRight className="w-3 h-3 rotate-45" /> 401(k) ({state.fourOhOneKPercent}%)</span>
                  <span>-${totals.annual401kFromBonus.toLocaleString()}</span>
                </div>
              </div>
              <div className="bg-emerald-50/50 p-5 rounded-xl flex justify-between items-center border border-dashed border-emerald-200">
                <span className="text-sm font-bold text-slate-800">Net Windfall</span>
                <span className="text-xl font-black text-emerald-600">${totals.netAnnualBonus.toLocaleString()}</span>
              </div>
              <div className="p-4 bg-blue-50/50 rounded-xl border border-blue-100 flex items-start gap-3">
                <Info className="w-4 h-4 text-blue-500 shrink-0 mt-0.5" />
                <p className="text-[10px] text-blue-900 leading-relaxed font-medium">Bonus taxes include the supplemental withholding rate plus FICA (SS/Medicare) deductions based on current earnings.</p>
              </div>
            </div>
          </Card>

          <Card title="Monthly Allocation">
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={chartData} innerRadius={60} outerRadius={85} paddingAngle={4} dataKey="value">
                    {chartData.map((_, index) => <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />)}
                  </Pie>
                  <Tooltip formatter={(v: number) => `$${v.toLocaleString()}`} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-3 mt-4">
              {chartData.map((entry, index) => (
                <div key={entry.name} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 font-semibold text-slate-500">
                    <div className="w-2 h-2 rounded-full" style={{ backgroundColor: COLORS[index % COLORS.length] }}></div>
                    {entry.name}
                  </div>
                  <span className="font-bold text-slate-900">${entry.value.toLocaleString()}</span>
                </div>
              ))}
            </div>
          </Card>

          <Card title="Tax Threshold Timeline" action={<Zap className="w-4 h-4 text-amber-500" />}>
            <div className="space-y-6">
              <div className="flex items-start gap-4">
                <div className="p-2 bg-amber-100 rounded-lg text-amber-600"><AlertCircle className="w-5 h-5" /></div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">SS Limit Reached ($168.6k)</p>
                  <p className="text-lg font-bold text-slate-900">{totals.ssMonth !== null ? MONTHS[totals.ssMonth] : 'Not Reached'}</p>
                  <p className="text-[9px] text-slate-500 mt-1 italic">6.2% tax stops after this threshold.</p>
                </div>
              </div>
              <div className="flex items-start gap-4 border-t border-slate-50 pt-4">
                <div className="p-2 bg-rose-100 rounded-lg text-rose-600"><Zap className="w-5 h-5" /></div>
                <div>
                  <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Medicare Surplus Applies</p>
                  <p className="text-lg font-bold text-slate-900">{totals.medicareMonth !== null ? MONTHS[totals.medicareMonth] : 'Not Reached'}</p>
                  <p className="text-[9px] text-slate-500 mt-1 italic">Addl. 0.9% tax starts after this threshold.</p>
                </div>
              </div>
            </div>
          </Card>

          <Card title="Financial Resilience">
            <div className="space-y-5">
              <div className="flex justify-between items-center">
                <span className="text-sm text-slate-500 font-bold">Monthly Savings Cap</span>
                <span className="text-sm font-black text-slate-900">{totals.monthlyTakeHome > 0 ? (((Math.max(0, totals.monthlySurplus) + totals.monthlySavingsGoal) / totals.monthlyTakeHome) * 100).toFixed(1) : 0}%</span>
              </div>
              <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                <div className="bg-emerald-500 h-full transition-all duration-700" style={{ width: `${Math.min(Math.max(totals.monthlyTakeHome > 0 ? ((Math.max(0, totals.monthlySurplus) + totals.monthlySavingsGoal) / totals.monthlyTakeHome) * 100 : 0, 0), 100)}%` }}></div>
              </div>
              <div className="p-4 bg-amber-50 rounded-xl border border-amber-100 flex items-start gap-3">
                <Calculator className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <p className="text-[11px] text-amber-900 italic leading-relaxed">"Company match adds <span className="font-bold text-emerald-600">${totals.annualEmployerMatch401k.toLocaleString()}</span> to your wealth growth automatically."</p>
              </div>
            </div>
          </Card>
        </div>
      </main>
    </div>
  );
};

interface CategorySectionProps {
  title: string;
  items: BudgetItem[];
  onUpdate: (id: string, updates: Partial<BudgetItem>) => void;
  onDelete: (id: string) => void;
  onAdd: () => void;
  total: number;
  colorClass: string;
  calculatedItems?: { name: string; amount: number; description?: string }[];
}

const CategorySection: React.FC<CategorySectionProps> = ({
  title, items, onUpdate, onDelete, onAdd, total, colorClass, calculatedItems
}) => {
  return (
    <Card title={title} action={<div className="flex items-center gap-4">
      <div className="flex flex-col items-end">
        <span className="text-[10px] text-slate-400 font-bold uppercase">Budget</span>
        <span className={`text-sm font-bold ${colorClass}`}>${total.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
      </div>
      {(items.some(i => i.actualAmount !== undefined && i.actualAmount !== 0)) && (
        <div className="flex flex-col items-end border-l border-slate-100 pl-4">
          <span className="text-[10px] text-slate-400 font-bold uppercase">Actual</span>
          <span className="text-sm font-bold text-slate-900">${items.reduce((acc, i) => acc + (i.actualAmount || 0), 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
        </div>
      )}
      <button onClick={onAdd} className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors ml-2"><Plus className="w-4 h-4" /></button>
    </div>}>
      <table className="w-full text-left">
        <thead>
          <tr className="text-[10px] text-slate-400 font-bold uppercase border-b border-slate-100">
            <th className="pb-2 pl-2">Category</th>
            <th className="pb-2 text-right">Budget</th>
            <th className="pb-2 text-right">Actual</th>
            <th className="pb-2 text-right">Draft</th>
            <th className="pb-2 w-10"></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {calculatedItems?.map((ci, idx) => (
            <tr key={idx} className="bg-emerald-50/10">
              <td className="py-3 px-2">
                <div className="flex flex-col">
                  <span className="text-[11px] font-bold text-emerald-900">{ci.name}</span>
                  <span className="text-[9px] text-emerald-600 uppercase font-black tracking-tight">{ci.description}</span>
                </div>
              </td>
              <td className="py-3 text-right font-black text-emerald-900 tabular-nums text-xs">
                ${ci.amount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </td>
              <td className="py-3 text-right text-slate-300 text-xs">-</td>
              <td className="py-3 text-right text-slate-300 text-xs">-</td>
              <td className="py-3 text-right w-10"><Calculator className="w-3.5 h-3.5 text-emerald-300 inline" /></td>
            </tr>
          ))}
          {items.map(item => {
            const variance = (item.actualAmount || 0) > 0 ? (item.amount - (item.actualAmount || 0)) : 0;
            const hasActual = (item.actualAmount || 0) > 0;
            return (
              <tr key={item.id} className="group hover:bg-slate-50 transition-colors">
                <td className="py-2.5 px-2">
                  <input type="text" value={item.name} onChange={(e) => onUpdate(item.id, { name: e.target.value })} className="w-full bg-transparent text-xs text-slate-700 outline-none focus:text-emerald-600 font-semibold" />
                </td>
                <td className="py-2.5 text-right">
                  <input type="number" value={item.amount === 0 ? '' : item.amount} onFocus={(e) => e.target.select()} onChange={(e) => onUpdate(item.id, { amount: parseFloat(e.target.value) || 0 })} className="w-24 bg-transparent text-xs text-right font-black text-slate-900 outline-none focus:text-emerald-600 tabular-nums" placeholder="0.00" />
                </td>
                <td className="py-2.5 text-right">
                  <input
                    type="number"
                    value={item.actualAmount === 0 || item.actualAmount === undefined ? '' : item.actualAmount}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => onUpdate(item.id, { actualAmount: parseFloat(e.target.value) || 0 })}
                    className="w-24 bg-transparent text-xs text-right font-medium text-slate-600 outline-none focus:text-emerald-600 tabular-nums placeholder:text-slate-200"
                    placeholder="0.00"
                  />
                </td>
                <td className="py-2.5 text-right text-xs font-bold tabular-nums">
                  {hasActual ? (
                    <span className={`${variance >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                      {variance > 0 ? '+' : ''}{variance.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                    </span>
                  ) : (
                    <span className="text-slate-200">-</span>
                  )}
                </td>
                <td className="py-2.5 text-right w-10">
                  <button onClick={() => onDelete(item.id)} className="opacity-0 group-hover:opacity-100 p-1 text-slate-300 hover:text-rose-500 transition-all"><Trash2 className="w-3.5 h-3.5" /></button>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </Card>
  );
};

export default App;
