export type RegisterEmployee = {
  id: string;
  employee_code?: string | null;
  full_name?: string | null;
  department?: string | null;
  is_active?: boolean;
  employment_status?: string | null;
  permanent_effective_date?: string | null;
};

export type RegisterAttendance = {
  employee_id: string;
  attendance_date: string;
  status?: string | null;
};

export type RegisterOvertime = {
  employee_id: string;
  overtime_date: string;
  hours?: number | string | null;
};

export type MonthlyRegisterHtmlInput = {
  employees: RegisterEmployee[];
  attendance: RegisterAttendance[];
  overtimeEntries: RegisterOvertime[];
  month: string;
  employeeFilterId?: string | null;
};

const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const WEEKDAYS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const PRESENT_STATUSES = ["P","P1","P2","TS1","TS2"];
const HALF_PRESENT_STATUSES = ["A2","C/L2","O/L2","S/L2","H/L","LL/2"];
const DUTY_HOURS: Record<string, number> = {P:8,P1:7,P2:6,TS1:7,TS2:6,A:0,A2:0,"C/L":0,"C/L2":4,"O/L":0,"O/L2":4,"S/L":0,"S/L2":4,H:0,"L/O":0,"W/O":0,"L/L":0,"H/L":4,"LL/2":4};

const presentDayValue = (status: string) => PRESENT_STATUSES.includes(status) ? 1 : HALF_PRESENT_STATUSES.includes(status) ? 0.5 : 0;
const absentDayValue = (status: string) => status === "A" ? 1 : status === "A2" ? 0.5 : 0;
const leaveHours = (records: { status: string }[], codes: Record<string, number>) => records.reduce((sum, row) => sum + (codes[row.status] || 0), 0);
const casualLeaveHours = (records: { status: string }[]) => leaveHours(records, {"C/L":8,"C/L2":4,P1:1,P2:2});
const officialLeaveHours = (records: { status: string }[]) => leaveHours(records, {"O/L":8,"O/L2":4});
const sickLeaveHours = (records: { status: string }[]) => leaveHours(records, {"S/L":8,"S/L2":4});
const otherLeaveHours = (records: { status: string }[]) => leaveHours(records, {"H/L":4,"LL/2":4});
const formatDays = (value: number) => Number(value.toFixed(2)).toLocaleString("en-US", {maximumFractionDigits:2});
function formatLeaveUnits(hours: number) {
  let remaining = Math.max(0, Math.round(hours * 100) / 100);
  const days = Math.floor(remaining / 8);
  remaining -= days * 8;
  const halfDays = Math.floor(remaining / 4);
  remaining -= halfDays * 4;
  const parts: string[] = [];
  if (days) parts.push(days + " " + (days === 1 ? "Day" : "Days"));
  if (halfDays) parts.push("Half Day");
  if (remaining > 0) parts.push(remaining + " " + (remaining === 1 ? "Hour" : "Hours"));
  return parts.join(" + ") || "0";
}
function sortEmployees<T extends RegisterEmployee>(rows: T[]) {
  return [...rows].sort((a,b) => {
    const x = Number(a.employee_code), y = Number(b.employee_code);
    const xv = !!a.employee_code && Number.isFinite(x), yv = !!b.employee_code && Number.isFinite(y);
    if (xv && yv) return x - y;
    if (xv) return -1;
    if (yv) return 1;
    return (a.employee_code || "").localeCompare(b.employee_code || "");
  });
}
function dateForDay(year: number, monthIndex: number, day: number) {
  return year + "-" + String(monthIndex + 1).padStart(2,"0") + "-" + String(day).padStart(2,"0");
}
function weekday(date: string) {
  return WEEKDAYS[new Date(date + "T00:00:00Z").getUTCDay()];
}
function clEligibleRecords(employee: RegisterEmployee, records: RegisterAttendance[]) {
  if (employee.employment_status === "trainee") return [];
  const effective = employee.permanent_effective_date || "";
  return effective ? records.filter(row => row.attendance_date >= effective) : records;
}
function esc(value: unknown) {
  return String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
}

export function renderMonthlyRegisterHtml(input: MonthlyRegisterHtmlInput): string {
  const [year, monthNumber] = input.month.split("-").map(Number);
  if (!Number.isInteger(year) || !Number.isInteger(monthNumber) || monthNumber < 1 || monthNumber > 12) {
    throw new Error("Monthly Register renderer needs month in YYYY-MM format.");
  }
  const monthIndex = monthNumber - 1;
  const first = dateForDay(year, monthIndex, 1);
  const last = dateForDay(year, monthIndex, new Date(Date.UTC(year, monthNumber, 0)).getUTCDate());
  const days = Array.from({length: Number(last.slice(-2))}, (_,i) => i + 1);
  const roster = sortEmployees(input.employees.filter(e => e.is_active && (!input.employeeFilterId || e.id === input.employeeFilterId)));
  const lookup = new Map(input.attendance.map(a => [a.employee_id + "|" + a.attendance_date, a]));
  const overtimeLookup = new Map(input.overtimeEntries.map(o => [o.employee_id + "|" + o.overtime_date, o]));
  const statusStyle = (status: string, date: string) => {
    if (!status) return new Date(date + "T00:00:00Z").getUTCDay() === 5 ? "background:#f1f2f2;color:#777;" : "";
    if (status === "H" || status === "W/O" || status === "L/L") return "background:#fde9e9;color:#a23b42;font-weight:bold;";
    if (["P1","P2","C/L","C/L2","O/L","O/L2","S/L","H/L","LL/2"].includes(status)) return "background:#fff1d8;color:#805b1c;font-weight:bold;";
    if (PRESENT_STATUSES.includes(status)) return "background:#e8f4eb;color:#1c6545;font-weight:bold;";
    if (status === "A" || status === "A2") return "background:#fce9e6;color:#a13b2d;font-weight:bold;";
    return "background:#f0f3f1;color:#53645b;font-weight:bold;";
  };
  const body = roster.map(emp => {
    const records = days.map(d => {
      const date = dateForDay(year, monthIndex, d);
      const status = lookup.get(emp.id + "|" + date)?.status || "";
      return {date,status};
    });
    const present = records.reduce((sum,x) => sum + presentDayValue(x.status),0);
    const eligibleRecords = clEligibleRecords(emp, input.attendance.filter(a => a.employee_id === emp.id && a.attendance_date >= first && a.attendance_date <= last));
    const casual = formatLeaveUnits(casualLeaveHours(eligibleRecords));
    const official = formatLeaveUnits(officialLeaveHours(records));
    const sick = formatLeaveUnits(sickLeaveHours(records));
    const otherLeave = formatLeaveUnits(otherLeaveHours(records));
    const absent = records.reduce((sum,x) => sum + absentDayValue(x.status),0);
    const duty = records.reduce((sum,x) => sum + (DUTY_HOURS[x.status] ?? 0),0);
    const ot = days.reduce((sum,d) => sum + Number(overtimeLookup.get(emp.id + "|" + dateForDay(year,monthIndex,d))?.hours || 0),0);
    const cells = records.map(x => '<td class="mark" style="' + statusStyle(x.status,x.date) + '">' + esc(x.status) + '</td>').join("");
    return '<tr><td class="code">' + esc(emp.employee_code) + '</td><td class="employee">' + esc(emp.full_name) + '</td><td class="dept">' + esc(emp.department || "") + '</td>' + cells +
      '<td class="total">' + formatDays(present) + '</td><td class="total">' + casual + '</td><td class="total">' + official + '</td><td class="total">' + sick + '</td><td class="total">' + otherLeave + '</td><td class="total">' + formatDays(absent) + '</td><td class="total">' + duty + '</td><td class="total">' + ot + '</td></tr>';
  }).join("");
  const dailyPresent = days.map(d => {
    const date = dateForDay(year,monthIndex,d);
    return '<td class="mark total">' + formatDays(roster.reduce((sum,emp) => sum + presentDayValue(lookup.get(emp.id + "|" + date)?.status || ""),0)) + '</td>';
  }).join("");
  const grandRecords = roster.flatMap(emp => days.map(d => ({status: lookup.get(emp.id + "|" + dateForDay(year,monthIndex,d))?.status || ""})));
  const grandPresent = grandRecords.reduce((sum,x) => sum + presentDayValue(x.status),0);
  const grandCasual = formatLeaveUnits(roster.reduce((sum,emp) => sum + casualLeaveHours(clEligibleRecords(emp,input.attendance.filter(a => a.employee_id === emp.id && a.attendance_date >= first && a.attendance_date <= last))),0));
  const grandOfficial = formatLeaveUnits(officialLeaveHours(grandRecords));
  const grandSick = formatLeaveUnits(sickLeaveHours(grandRecords));
  const grandOther = formatLeaveUnits(otherLeaveHours(grandRecords));
  const grandAbsent = formatDays(grandRecords.reduce((sum,x) => sum + absentDayValue(x.status),0));
  const grandDuty = grandRecords.reduce((sum,x) => sum + (DUTY_HOURS[x.status] ?? 0),0);
  const grandOT = input.overtimeEntries.filter(x => x.overtime_date >= first && x.overtime_date <= last && roster.some(e => e.id === x.employee_id)).reduce((sum,x) => sum + Number(x.hours || 0),0);
  const grandDailyPresent = days.map(d => {
    const date = dateForDay(year,monthIndex,d);
    return '<td class="mark total">' + formatDays(roster.reduce((sum,emp) => sum + presentDayValue(lookup.get(emp.id + "|" + date)?.status || ""),0)) + '</td>';
  }).join("");
  const grandFooter = '<tr class="grand-total"><td colspan="3">GRAND TOTAL</td>' + grandDailyPresent + '<td>' + formatDays(grandPresent) + '</td><td>' + grandCasual + '</td><td>' + grandOfficial + '</td><td>' + grandSick + '</td><td>' + grandOther + '</td><td>' + grandAbsent + '</td><td>' + grandDuty + '</td><td>' + grandOT + '</td></tr>';
  return '<!doctype html><html><head><meta charset="utf-8"><title>Attendance Register - ' + MONTHS[monthIndex] + ' ' + year + '</title><style>' +
    '@page{size:A3 landscape;margin:8mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#1f3329;margin:0}h1{font-size:19px;text-align:center;margin:0 0 4px;letter-spacing:.5px}h2{font-size:14px;text-align:center;margin:0 0 5px;color:#315744}.meta{text-align:center;font-size:9px;margin-bottom:10px;color:#52685e}.summary{display:flex;justify-content:space-between;font-size:9px;margin:5px 0 8px}.register{width:100%;border-collapse:collapse;table-layout:fixed}.register th,.register td{border:1px solid #9eada4;padding:3px 2px;text-align:center;font-size:8px;line-height:1.15}.register thead th{background:#e8f0ea;color:#254a38;font-weight:bold}.register th.day{width:19px}.register th.day span{display:block;font-size:6px;color:#66796d}.register th.day b{display:block;font-size:8px}.register .code{width:42px;font-weight:bold}.register .employee{width:125px;text-align:left;padding-left:5px;font-weight:bold}.register .dept{width:58px}.register .mark{width:19px}.register .total{background:#f0f4f1;font-weight:bold;width:48px}.register tbody tr:nth-child(even){background:#fafcfb}.register tfoot td{background:#eaf1ec;font-weight:bold}.register tfoot tr.grand-total td{background:#dcebe0;color:#173f2b;border-top:2px solid #557b62;font-size:8px}.legend{font-size:8px;margin-top:8px;line-height:1.7}.legend b{margin-right:8px}.footnote{font-size:7px;color:#607268;margin-top:5px}@media screen{body{padding:16px}.register{min-width:1100px}.sheet{overflow:auto}}' +
    '</style></head><body><h1>EMPLOYEE ATTENDANCE REGISTER</h1><h2>' + MONTHS[monthIndex].toUpperCase() + ' ' + year + '</h2><div class="meta">Monthly Attendance &amp; Duty Record · Snote</div><div class="summary"><span>Total Employees: <b>' + roster.length + '</b></span><span>Present Entries: <b>' + grandPresent + '</b></span><span>Total Duty Hours: <b>' + grandDuty + '</b></span><span>Total OT Hours: <b>' + grandOT + '</b></span></div><div class="sheet"><table class="register"><thead><tr><th rowspan="2">Control<br>No.</th><th rowspan="2">Employee Name</th><th rowspan="2">Dept.</th>' + days.map(d => '<th class="day"><span>' + weekday(dateForDay(year,monthIndex,d)) + '</span></th>').join("") + '<th rowspan="2">Present</th><th rowspan="2">C/L</th><th rowspan="2">O/L</th><th rowspan="2">S/L</th><th rowspan="2">Other Leave</th><th rowspan="2">Absent</th><th rowspan="2">Duty<br>Hrs</th><th rowspan="2">OT<br>Hrs</th></tr><tr>' + days.map(d => '<th class="day"><b>' + d + '</b></th>').join("") + '</tr></thead><tbody>' + body + '</tbody><tfoot><tr><td colspan="3">Daily Present</td>' + dailyPresent + '<td colspan="8">Daily employee presence totals</td></tr>' + grandFooter + '</tfoot></table></div><div class="legend"><b>Status Legend:</b> P = Present · P1/P2 = Short Leave · A = Absent · C/L = Casual Leave · C/L2 = Half-day Casual Leave · O/L = Official Leave · O/L2 = Half-day Official Leave · S/L = Sick Leave · H = Holiday · W/O = Weekly Off · L/L = Compensatory Off · H/L = Half-day Leave · L/O = Lay Off</div><div class="footnote">Blank cells indicate no attendance entry. Duty hours are calculated from saved attendance statuses. OT hours are shown separately.</div></body></html>';
}
