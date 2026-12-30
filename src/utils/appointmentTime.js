const db = require("../models");

const getVietnamDateAndMinutes = (now = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    minutes: Number(values.hour) * 60 + Number(values.minute),
  };
};

const parseStartMinutes = (label) => {
  const match = String(label || "").match(
    /(\d{1,2}):(\d{2})(?:\s*(AM|PM))?/i,
  );
  if (!match) return null;

  let hour = Number(match[1]);
  const minute = Number(match[2]);
  if (minute > 59 || hour > 23) return null;
  const meridiem = match[3]?.toUpperCase();
  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    hour = hour % 12 + (meridiem === "PM" ? 12 : 0);
  }
  return hour * 60 + minute;
};

const normalizeDateOnly = (value) => {
  const raw = String(value || "").trim();
  let date = raw;
  const usDateMatch = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (usDateMatch) {
    const first = Number(usDateMatch[1]);
    const second = Number(usDateMatch[2]);
    if (first <= 12 && second <= 12) return null;
    const month = first > 12 ? second : first;
    const day = first > 12 ? first : second;
    date = `${usDateMatch[3]}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  } else {
    const isoDateMatch = raw.match(/^(\d{4}-\d{2}-\d{2})(?:$|T|\s)/);
    if (!isoDateMatch) return null;
    date = isoDateMatch[1];
    if (/T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)) {
      const timestamp = new Date(raw);
      if (Number.isNaN(timestamp.getTime())) return null;
      const vietnamParts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Ho_Chi_Minh",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(timestamp);
      const values = Object.fromEntries(
        vietnamParts.map((part) => [part.type, part.value]),
      );
      date = `${values.year}-${values.month}-${values.day}`;
    }
  }

  const [year, month, day] = date.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
};

const isPastDate = (date, now = new Date()) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return true;
  return date < getVietnamDateAndMinutes(now).date;
};

const isSlotPastOrCurrent = (date, startMinutes, now = new Date()) => {
  const vietnamNow = getVietnamDateAndMinutes(now);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ""))) return true;
  if (date < vietnamNow.date) return true;
  if (date > vietnamNow.date) return false;
  return startMinutes === null || startMinutes <= vietnamNow.minutes;
};

const getTimeTypeStartMinutes = async (timeType, transaction) => {
  const code = await db.Allcode.findOne({
    where: { key: String(timeType), type: "TIME" },
    attributes: ["valueVi", "valueEn"],
    raw: true,
    transaction,
  });
  if (!code) return null;
  return (
    parseStartMinutes(code.valueVi) ??
    parseStartMinutes(code.valueEn)
  );
};

const isAppointmentInFuture = async (
  date,
  timeType,
  transaction,
  now = new Date(),
) => {
  const startMinutes = await getTimeTypeStartMinutes(timeType, transaction);
  return startMinutes !== null && !isSlotPastOrCurrent(date, startMinutes, now);
};

module.exports = {
  getTimeTypeStartMinutes,
  getVietnamDateAndMinutes,
  isAppointmentInFuture,
  isPastDate,
  normalizeDateOnly,
  isSlotPastOrCurrent,
  parseStartMinutes,
};
