alter table public.employees
  add column if not exists permanent_effective_date date,
  add column if not exists permanent_year_cl_allowance_days numeric(5,2) not null default 10
    check (permanent_year_cl_allowance_days >= 0 and permanent_year_cl_allowance_days <= 10);
