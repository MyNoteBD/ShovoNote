alter table public.employees
  add column if not exists employment_status text not null default 'permanent'
  check (employment_status in ('permanent', 'trainee'));

update public.employees
set employment_status = 'trainee'
where employee_code in ('4741', '4742', '4744', '4745', '4746', '4748', '4749', '4751', '4753');
