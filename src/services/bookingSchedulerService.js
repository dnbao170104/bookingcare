const { Op } = require("sequelize");
const db = require("../models");
const { sendReminderEmail } = require("./emailService");

const CONFIRM_WINDOW_MS = 60 * 1000; // 1 phút
const REMINDER_LEAD_MS = 2 * 60 * 60 * 1000; // Nhắc trước giờ khám 2 tiếng

const SLOT_START_TIME = {
  T1: "08:00",
  T2: "09:00",
  T3: "10:00",
  T4: "11:00",
  T5: "13:00",
  T6: "14:00",
  T7: "15:00",
  T8: "16:00",
};

const SLOT_LABELS = {
  T1: "08:00 - 09:00",
  T2: "09:00 - 10:00",
  T3: "10:00 - 11:00",
  T4: "11:00 - 12:00",
  T5: "13:00 - 14:00",
  T6: "14:00 - 15:00",
  T7: "15:00 - 16:00",
  T8: "16:00 - 17:00",
};

// Chuyển date ("YYYY-MM-DD" hoặc "DD/MM/YYYY") + timeType ("T1".."T8") thành Date (+07:00)
const parseAppointmentDateTime = (dateStr, timeType) => {
  if (!dateStr) return null;
  const raw = String(dateStr).trim();
  let year;
  let month;
  let day;

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    [year, month, day] = raw.split("-").map(Number);
  } else if (/^\d{2}\/\d{2}\/\d{4}$/.test(raw)) {
    [day, month, year] = raw.split("/").map(Number);
  } else {
    return null;
  }

  const hhmm = SLOT_START_TIME[String(timeType || "").trim()] || "08:00";
  const [hour, minute] = hhmm.split(":").map(Number);

  // Tạo mốc thời gian theo múi giờ Việt Nam (+07:00)
  const isoString = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+07:00`;
  const dt = new Date(isoString);
  return Number.isNaN(dt.getTime()) ? null : dt;
};

// Xác nhận lịch qua token
const verifyBookingByToken = async (bookingId, token) => {
  if (!bookingId || !token) {
    return { errCode: 1, message: "Thiếu mã đặt lịch hoặc token xác nhận" };
  }

  const booking = await db.Booking.findOne({
    where: {
      id: Number(bookingId),
      token: String(token).trim(),
    },
  });

  if (!booking) {
    return { errCode: 2, message: "Liên kết xác nhận không hợp lệ" };
  }

  if (booking.statusId === "S4") {
    return {
      errCode: 3,
      message: "Lịch hẹn đã quá thời hạn xác nhận (1 phút) hoặc đã bị hủy",
    };
  }

  const createdAtMs = new Date(booking.createdAt).getTime();
  if (
    Date.now() - createdAtMs > CONFIRM_WINDOW_MS &&
    booking.statusId === "S1"
  ) {
    await releaseExpiredBooking(booking);
    return {
      errCode: 3,
      message: "Đã quá 1 phút xác nhận, khung giờ đã được giải phóng",
    };
  }

  await booking.update({
    statusId: "S2",
    isConfirmed: db.Booking.rawAttributes?.isConfirmed ? true : undefined,
    confirmedAt: db.Booking.rawAttributes?.confirmedAt ? new Date() : undefined,
  });

  return {
    errCode: 0,
    message: "Xác nhận lịch khám thành công",
    data: { id: booking.id, statusId: "S2" },
  };
};

// Giải phóng 1 lịch hết hạn chưa xác nhận
const releaseExpiredBooking = async (booking) => {
  await booking.update({ statusId: "S4" });

  if (db.Schedule && booking.doctorId && booking.date && booking.timeType) {
    const slot = await db.Schedule.findOne({
      where: {
        doctorId: booking.doctorId,
        date: booking.date,
        timeType: booking.timeType,
      },
    });
    if (slot) {
      const nextCount = Math.max(0, (Number(slot.currentNumber) || 0) - 1);
      await slot.update({ currentNumber: nextCount });
    }
  }
};

// Job 1: Quét mỗi 15 giây các lịch S1 quá 1 phút chưa xác nhận để nhả khung giờ
const releaseUnconfirmedBookingsJob = async () => {
  if (!db.Booking) return;
  const cutoff = new Date(Date.now() - CONFIRM_WINDOW_MS);

  const expiredList = await db.Booking.findAll({
    where: {
      statusId: "S1",
      createdAt: { [Op.lt]: cutoff },
    },
  });

  for (const item of expiredList) {
    await releaseExpiredBooking(item);
  }
};

// Job 2: Quét mỗi 1 phút các lịch S2 sắp tới giờ khám để gửi email nhắc nhở
const sendUpcomingRemindersJob = async () => {
  if (!db.Booking) return;

  const whereClause = {
    statusId: "S2",
  };
  if (db.Booking.rawAttributes?.remindedAt) {
    whereClause.remindedAt = null;
  }

  const confirmedBookings = await db.Booking.findAll({
    where: whereClause,
    raw: true,
  });

  const nowMs = Date.now();

  for (const b of confirmedBookings) {
    const apptDate = parseAppointmentDateTime(b.date, b.timeType);
    if (!apptDate) continue;

    const diffMs = apptDate.getTime() - nowMs;
    // Nằm trong cửa sổ sắp tới (từ lúc còn cách tối đa REMINDER_LEAD_MS cho tới khi chưa qua giờ khám)
    if (diffMs > 0 && diffMs <= REMINDER_LEAD_MS) {
      let patientEmail = b.email || "";
      let patientName = b.patientName || "Bệnh nhân";

      if (!patientEmail && db.User && b.patientId) {
        const user = await db.User.findOne({
          where: { id: b.patientId },
          raw: true,
        });
        patientEmail = user?.email || "";
        if (!b.patientName && user) {
          patientName =
            [user.lastName, user.firstName].filter(Boolean).join(" ") ||
            patientName;
        }
      }

      if (!patientEmail || patientEmail.endsWith("@bookingcare.local")) {
        continue;
      }

      let doctorName = `Bác sĩ #${b.doctorId}`;
      if (db.User && b.doctorId) {
        const doc = await db.User.findOne({
          where: { id: b.doctorId },
          raw: true,
        });
        if (doc) {
          doctorName =
            [doc.lastName, doc.firstName].filter(Boolean).join(" ") ||
            doc.email;
        }
      }

      let clinicName = "Phòng khám chuyên khoa";
      let clinicAddress = "";
      if (db.Doctor_Infor && b.doctorId) {
        const info = await db.Doctor_Infor.findOne({
          where: { doctorId: b.doctorId },
          raw: true,
        });
        clinicName = info?.nameClinic || clinicName;
        clinicAddress = info?.addressClinic || "";
      }

      await sendReminderEmail({
        toEmail: patientEmail,
        patientName,
        doctorName,
        clinicName,
        clinicAddress,
        date: b.date,
        timeLabel: SLOT_LABELS[b.timeType] || b.timeType,
      });

      if (db.Booking.rawAttributes?.remindedAt) {
        await db.Booking.update(
          { remindedAt: new Date() },
          { where: { id: b.id } },
        );
      }
    }
  }
};

let jobsStarted = false;
const startBookingJobs = () => {
  if (jobsStarted) return;
  jobsStarted = true;

  setInterval(() => {
    releaseUnconfirmedBookingsJob().catch((err) =>
      console.error("Release expired booking job error:", err),
    );
  }, 15 * 1000);

  setInterval(() => {
    sendUpcomingRemindersJob().catch((err) =>
      console.error("Reminder email job error:", err),
    );
  }, 60 * 1000);
};

module.exports = {
  verifyBookingByToken,
  startBookingJobs,
  releaseUnconfirmedBookingsJob,
  sendUpcomingRemindersJob,
};
