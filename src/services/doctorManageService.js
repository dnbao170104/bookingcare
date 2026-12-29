const { Op } = require("sequelize");
const db = require("../models");

// Lưu hoặc cập nhật lịch làm việc của bác sĩ theo ngày (giữ currentNumber nếu slot đã tồn tại)
const saveBulkSchedule = async (payload = {}, lang = "vi") => {
  const { doctorId, date, slots } = payload;

  if (!doctorId || !date || !Array.isArray(slots)) {
    return {
      errCode: 1,
      message:
        lang === "en"
          ? "Missing required fields: doctorId, date, slots"
          : "Thiếu thông tin bắt buộc: doctorId, date, slots",
    };
  }

  const cleanDoctorId = Number(doctorId);
  const cleanDate = String(date).trim();

  if (!db.Schedule) {
    return { errCode: 2, message: "Schedule model not found" };
  }

  const normalizedSlots = slots
    .map((s) => ({
      timeType: String(s.timeType || s.key || "").trim(),
      maxNumber:
        s.maxNumber !== undefined && s.maxNumber !== null && s.maxNumber !== ""
          ? Math.max(1, Number(s.maxNumber) || 1)
          : 1,
    }))
    .filter((s) => Boolean(s.timeType));

  const selectedTimeTypes = normalizedSlots.map((s) => s.timeType);

  // Xóa các slot của ngày đó không còn được chọn (chỉ xóa nếu currentNumber === 0)
  await db.Schedule.destroy({
    where: {
      doctorId: cleanDoctorId,
      date: cleanDate,
      currentNumber: 0,
      ...(selectedTimeTypes.length > 0
        ? { timeType: { [Op.notIn]: selectedTimeTypes } }
        : {}),
    },
  });

  // Upsert từng khung giờ được chọn
  for (const item of normalizedSlots) {
    const existing = await db.Schedule.findOne({
      where: {
        doctorId: cleanDoctorId,
        date: cleanDate,
        timeType: item.timeType,
      },
    });

    if (existing) {
      await existing.update({
        maxNumber: Math.max(
          Number(existing.currentNumber) || 0,
          item.maxNumber,
        ),
      });
    } else {
      await db.Schedule.create({
        doctorId: cleanDoctorId,
        date: cleanDate,
        timeType: item.timeType,
        currentNumber: 0,
        maxNumber: item.maxNumber,
      });
    }
  }

  return {
    errCode: 0,
    message:
      lang === "en"
        ? "Doctor schedule saved successfully"
        : "Lưu lịch khám của bác sĩ thành công",
  };
};

// Lấy danh sách bệnh nhân đặt lịch theo bác sĩ + ngày (+ trạng thái tùy chọn)
const getListPatientForDoctor = async (query = {}, lang = "vi") => {
  const { doctorId, date, statusId } = query;

  if (!doctorId || !date) {
    return {
      errCode: 1,
      message:
        lang === "en"
          ? "Missing doctorId or date"
          : "Thiếu doctorId hoặc ngày khám",
      data: [],
    };
  }

  const where = {
    doctorId: Number(doctorId),
    date: String(date).trim(),
  };
  if (statusId && statusId !== "ALL") {
    where.statusId = String(statusId).trim();
  }

  const bookings = await db.Booking.findAll({
    where,
    raw: true,
    order: [
      ["timeType", "ASC"],
      ["id", "ASC"],
    ],
  });

  const patientIds = [
    ...new Set(bookings.map((b) => b.patientId).filter(Boolean)),
  ];

  const [patients, allcodes] = await Promise.all([
    patientIds.length > 0 && db.User
      ? db.User.findAll({
          where: { id: patientIds },
          attributes: [
            "id",
            "email",
            "firstName",
            "lastName",
            "phoneNumber",
            "address",
          ],
          raw: true,
        })
      : [],
    db.Allcode
      ? db.Allcode.findAll({
          where: { type: ["TIME", "STATUS"] },
          attributes: ["key", "type", "valueVi", "valueEn"],
          raw: true,
        })
      : [],
  ]);

  const patientMap = new Map(patients.map((u) => [Number(u.id), u]));
  const timeMap = new Map(
    allcodes.filter((a) => a.type === "TIME").map((a) => [String(a.key), a]),
  );
  const statusMap = new Map(
    allcodes.filter((a) => a.type === "STATUS").map((a) => [String(a.key), a]),
  );

  const data = bookings.map((b) => {
    const user = patientMap.get(Number(b.patientId)) || {};
    const timeCode = timeMap.get(String(b.timeType)) || {};
    const statusCode = statusMap.get(String(b.statusId)) || {};

    const fullName =
      b.patientName ||
      [user.lastName, user.firstName].filter(Boolean).join(" ") ||
      `Bệnh nhân #${b.patientId}`;

    return {
      ...b,
      patientName: fullName,
      phoneNumber: b.phoneNumber || user.phoneNumber || "",
      email: b.email || user.email || "",
      timeLabel:
        lang === "en"
          ? timeCode.valueEn || timeCode.valueVi || b.timeType
          : timeCode.valueVi || timeCode.valueEn || b.timeType,
      statusLabel:
        lang === "en"
          ? statusCode.valueEn || statusCode.valueVi || b.statusId
          : statusCode.valueVi || statusCode.valueEn || b.statusId,
    };
  });

  return { errCode: 0, message: "OK", data };
};

// Cập nhật trạng thái lịch khám của bác sĩ (ví dụ S3: Đã khám xong, S4: Hủy)
const updateDoctorBookingStatus = async (
  payload = {},
  lang = "vi",
  authenticatedDoctorId,
) => {
  const { bookingId, statusId } = payload;

  if (!bookingId || !["S2", "S4"].includes(statusId)) {
    return {
      errCode: 1,
      message:
        lang === "en"
          ? "Invalid status. Complete the visit with the clinical record endpoint."
          : "Trạng thái không hợp lệ. Hoàn tất khám cùng hồ sơ bệnh án.",
    };
  }

  const transaction = await db.sequelize.transaction();
  try {
    const booking = await db.Booking.findByPk(Number(bookingId), {
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    if (!booking) {
      await transaction.rollback();
      return {
        errCode: 2,
        message: lang === "en" ? "Booking not found" : "Không tìm thấy lịch hẹn",
      };
    }
    if (Number(booking.doctorId) !== Number(authenticatedDoctorId)) {
      await transaction.rollback();
      return {
        errCode: 3,
        message: lang === "en" ? "Forbidden" : "Bạn không có quyền cập nhật lịch hẹn này",
      };
    }

    const prevStatus = booking.statusId;
    const isAllowedTransition =
      (statusId === "S2" && ["S1", "S2"].includes(prevStatus)) ||
      (statusId === "S4" && ["S1", "S2", "S4"].includes(prevStatus));
    if (!isAllowedTransition) {
      await transaction.rollback();
      return {
        errCode: 4,
        message:
          lang === "en"
            ? "This appointment cannot transition to the requested status"
            : "Không thể chuyển lịch hẹn sang trạng thái đã chọn",
      };
    }

    await booking.update({ statusId }, { transaction });

    if (statusId === "S4" && prevStatus !== "S4" && db.Schedule) {
      const slot = await db.Schedule.findOne({
        where: {
          doctorId: booking.doctorId,
          date: booking.date,
          timeType: booking.timeType,
        },
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (slot) {
        await slot.update(
          {
            currentNumber: Math.max(
              0,
              (Number(slot.currentNumber) || 0) - 1,
            ),
          },
          { transaction },
        );
      }
    }
    await transaction.commit();
  } catch (error) {
    if (!transaction.finished) await transaction.rollback();
    throw error;
  }

  return {
    errCode: 0,
    message:
      lang === "en"
        ? "Updated appointment status"
        : "Cập nhật trạng thái lịch khám thành công",
  };
};

module.exports = {
  saveBulkSchedule,
  getListPatientForDoctor,
  updateDoctorBookingStatus,
};
