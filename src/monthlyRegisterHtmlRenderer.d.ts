export type RegisterEmployee = {
  id: string;
  employee_code: string;
  full_name: string;
  department: string | null;
  is_active: boolean;
  employment_status?: string | null;
  permanent_effective_date?: string | null;
};
export type RegisterAttendance = {
  employee_id: string;
  attendance_date: string;
  status: string;
};
export type RegisterOvertime = {
  employee_id: string;
  overtime_date: string;
  hours: number | string | null;
};
export type MonthlyRegisterHtmlInput = {
  employees: RegisterEmployee[];
  attendance: RegisterAttendance[];
  overtimeEntries: RegisterOvertime[];
  month: string;
  employeeFilterId?: string | null;
};
export declare function renderMonthlyRegisterHtml(input: MonthlyRegisterHtmlInput): string;
