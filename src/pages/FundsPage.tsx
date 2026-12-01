import { ActionIcon, Box, Group, SegmentedControl, Title } from "@mantine/core";
import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import type { CategoryBudget, MonthlyBudget } from "../domain/budget";
import type { SavingsBucket, SavingsMovement } from "../domain/savings";
import type { Transaction } from "../domain/transaction";
import { BudgetPage } from "./BudgetPage";
import { SavingsPage } from "./SavingsPage";
import { PageLayout } from "../ui/layout";
import { useAsyncAction } from '../hooks/useAsyncAction';
import type { LedgerMutation } from '../context/AppDataContext';

export type FundsTab = 'budget' | 'savings';

type FundsPageProps = {
  transactions: Transaction[];
  budgets: MonthlyBudget[];
  categoryBudgets: CategoryBudget[];
  savingsBuckets: SavingsBucket[];
  savingsMovements: SavingsMovement[];
  openingDisposableBalance: number;
  amountsHidden: boolean;
  tab: FundsTab;
  budgetMonth: string;
  onBack?: () => void;
  onTabChange: (tab: FundsTab) => void;
  onBudgetMonthChange: (month: string) => void;
  onToggleAmountsHidden: () => Promise<void>;
  mutateLedger: LedgerMutation;
  onCalibrateBalance: (value: number) => Promise<void>;
  onOpenMonth: (month: string) => void;
  onOpenCategory: (month: string, category: string) => void;
};

export function FundsPage(props: FundsPageProps) {
  const { tab, budgetMonth } = props;
  const { busy, run } = useAsyncAction();

  return (
    <PageLayout scrollId={tab === 'savings' ? 'funds:savings' : `funds:budget:${budgetMonth}`} header={
      <>
        <Group justify="space-between" wrap="nowrap">
          {props.onBack ? <ActionIcon color="dark" variant="subtle" size="lg" aria-label="返回" onClick={props.onBack}><ArrowLeft size={22} /></ActionIcon> : <Box w={36} aria-hidden />}
          <Title order={2} size="h4">资金</Title>
          {tab === 'savings' ? <ActionIcon color="gray" variant="subtle" size="lg" disabled={busy} aria-label={props.amountsHidden ? '显示余额和储蓄金额' : '隐藏余额和储蓄金额'} onClick={() => void run(props.onToggleAmountsHidden)}>{props.amountsHidden ? <EyeOff size={18} /> : <Eye size={18} />}</ActionIcon> : <Box w={36} aria-hidden />}
        </Group>
        <SegmentedControl
          fullWidth
          aria-label="资金功能"
          data={[
            { label: "储蓄", value: "savings" },
            { label: "预算", value: "budget" },
          ]}
          value={tab}
          onChange={(value) => props.onTabChange(value as FundsTab)}
        />
      </>
    }>
        {tab === "budget" ? (
          <BudgetPage
            transactions={props.transactions}
            budgets={props.budgets}
            categoryBudgets={props.categoryBudgets}
            month={budgetMonth}
            onMonthChange={props.onBudgetMonthChange}
            mutateLedger={props.mutateLedger}
            onOpenMonth={props.onOpenMonth}
            onOpenCategory={props.onOpenCategory}
          />
        ) : (
          <SavingsPage
            transactions={props.transactions}
            buckets={props.savingsBuckets}
            movements={props.savingsMovements}
            openingDisposableBalance={props.openingDisposableBalance}
            amountsHidden={props.amountsHidden}
            mutateLedger={props.mutateLedger}
            onCalibrateBalance={props.onCalibrateBalance}
          />
        )}
    </PageLayout>
  );
}
