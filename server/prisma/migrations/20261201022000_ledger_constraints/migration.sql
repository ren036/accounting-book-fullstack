ALTER TABLE "Transaction"
  ADD CONSTRAINT "Transaction_amount_valid" CHECK ("amountCents" BETWEEN 1 AND 9007199254740991),
  ADD CONSTRAINT "Transaction_budget_expense" CHECK ("type" = 'expense' OR NOT "includeInBudget");

ALTER TABLE "Budget"
  ADD CONSTRAINT "Budget_amount_valid" CHECK ("amountCents" BETWEEN 1 AND 9007199254740991);

ALTER TABLE "CategoryBudget"
  ADD CONSTRAINT "CategoryBudget_amount_valid" CHECK ("amountCents" BETWEEN 1 AND 9007199254740991);

ALTER TABLE "SavingsMovement"
  ADD CONSTRAINT "SavingsMovement_amount_valid" CHECK ("amountCents" BETWEEN 1 AND 9007199254740991);

ALTER TABLE "SavingsBucket"
  ADD CONSTRAINT "SavingsBucket_target_valid" CHECK ("targetCents" BETWEEN 1 AND 9007199254740991),
  ADD CONSTRAINT "SavingsBucket_kind_valid" CHECK (("id" = 'general-savings') = ("kind" = 'general'));

ALTER TABLE "BillTemplate"
  ADD CONSTRAINT "BillTemplate_amount_valid" CHECK ("amountCents" BETWEEN 1 AND 9007199254740991),
  ADD CONSTRAINT "BillTemplate_reminder_valid" CHECK (("frequency" IS NULL) = ("startDate" IS NULL));
