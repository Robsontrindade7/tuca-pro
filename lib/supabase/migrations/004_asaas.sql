alter table public.guardians add column asaas_customer_id text;

alter table public.charges
  add column asaas_payment_id text,
  add column asaas_invoice_url text,
  add column asaas_bank_slip_url text;

create unique index charges_asaas_payment_idx
  on public.charges (asaas_payment_id) where asaas_payment_id is not null;

create or replace view public.charge_overview with (security_invoker = true) as
select c.id, c.organization_id, c.installment_number, c.due_date, c.amount_cents,
       c.status,
       case when c.status = 'pending'
                 and c.due_date < (now() at time zone 'America/Sao_Paulo')::date
            then 'overdue' else c.status end as display_status,
       s.full_name as student_name,
       sub.installments,
       c.asaas_payment_id,
       c.asaas_invoice_url
from public.charges c
join public.subscriptions sub on sub.id = c.subscription_id
join public.students s on s.id = sub.student_id;