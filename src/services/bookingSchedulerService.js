const db = require("../models");
const { sendReminderEmail } = require("./emailService");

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

  return {
    errCode: 5,
    message:
      "Không cần xác nhận qua email nữa. Vui lòng chờ bác sĩ cập nhật trạng thái lịch hẹn.",
    data: { id: booking.id, statusId: booking.statusId },
  };
};

// Quét mỗi phút các lịch đã xác nhận sắp tới giờ khám để gửi email nhắc nhở.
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
    sendUpcomingRemindersJob().catch((err) =>
      console.error("Reminder email job error:", err),
    );
  }, 60 * 1000);
};

module.exports = {
  verifyBookingByToken,
  startBookingJobs,
  sendUpcomingRemindersJob,
};
