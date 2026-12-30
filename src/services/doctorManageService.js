const db = require("../models");
const scheduleService = require("./scheduleService");
const { sendBookingStatusEmail } = require("./emailService");

const getBookingEmailDetails = async (booking) => {
  const [patient, doctor, doctorInfo] = await Promise.all([
    db.User?.findByPk(booking.patientId, { raw: true }),
    db.User?.findByPk(booking.doctorId, { raw: true }),
    db.Doctor_Infor?.findOne({
      where: { doctorId: booking.doctorId },
      raw: true,
    }),
  ]);
  const specialty = doctorInfo?.specialtyId
    ? await db.Specialty?.findByPk(doctorInfo.specialtyId, { raw: true })
    : null;
  const timeCode = await db.Allcode?.findOne({
    where: { key: booking.timeType, type: "TIME" },
    raw: true,
  });

  return {
    toEmail: patient?.email || booking.email || "",
    patientName:
      booking.patientName ||
      [patient?.lastName, patient?.firstName].filter(Boolean).join(" ") ||
      "Bệnh nhân",
    doctorName:
      [doctor?.lastName, doctor?.firstName].filter(Boolean).join(" ") ||
      `Bác sĩ #${booking.doctorId}`,
    specialtyName: specialty?.name || "Đang cập nhật",
    clinicName: doctorInfo?.nameClinic || "Đang cập nhật",
    clinicAddress: doctorInfo?.addressClinic || "Đang cập nhật",
    date: booking.date || "Đang cập nhật",
    timeLabel:
      timeCode?.valueVi ||
      timeCode?.value ||
      booking.timeType ||
      "Đang cập nhật",
  };
};

// Lưu hoặc cập nhật lịch làm việc của bác sĩ theo ngày (giữ currentNumber nếu slot đã tồn tại)
const saveBulkSchedule = async (payload = {}, lang = "vi") =>
  scheduleService.saveDoctorSchedule(payload, lang);

const getDoctorScheduleForDate = async (doctorId, date, lang = "vi") =>
  scheduleService.getDoctorScheduleForDate(doctorId, date, lang);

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
            "image",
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
      image: user.image || "",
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

    const cancellationReason = String(
      payload.cancelReason || payload.reason || "",
    ).trim();
    const bookingUpdates = { statusId };
    const refundRequired =
      statusId === "S4" &&
      (booking.paymentStatus === "PAID" || booking.depositStatus === "PAID");
    if (statusId === "S4" && db.Booking.rawAttributes?.cancelReason) {
      bookingUpdates.cancelReason = cancellationReason || null;
    }
    if (refundRequired && db.Booking.rawAttributes?.paymentStatus) {
      bookingUpdates.paymentStatus = "REFUND_PENDING";
    }
    if (refundRequired && booking.depositStatus === "PAID") {
      bookingUpdates.depositStatus = "REFUND_PENDING";
    }
    await booking.update(bookingUpdates, { transaction });

    if (statusId === "S4" && prevStatus !== "S4") {
      if (db.Schedule) {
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

      if (refundRequired) {
        const invoice = await db.Invoice?.findOne({
          where: { bookingId: booking.id },
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (invoice) {
          await invoice.update(
            { paymentStatusKey: "REFUND_PENDING" },
            { transaction },
          );
        }
      }
    }
    await transaction.commit();

    if (prevStatus !== statusId) {
      try {
        const details = await getBookingEmailDetails(booking.get({ plain: true }));
        if (
          details.toEmail &&
          !String(details.toEmail).endsWith("@bookingcare.local")
        ) {
          await sendBookingStatusEmail({
            ...details,
            status: statusId === "S2" ? "CONFIRMED" : "CANCELLED",
            cancelReason:
              statusId === "S4"
                ? cancellationReason || booking.cancelReason
                : "",
            refundPending:
              statusId === "S4" &&
              (booking.paymentStatus === "REFUND_PENDING" ||
                booking.depositStatus === "REFUND_PENDING"),
            paymentStatus: booking.paymentStatus,
            paymentAmount: booking.amount,
            paymentProvider: booking.paymentProvider,
          });
        }
      } catch (error) {
        console.error("Send doctor booking status email error:", {
          bookingId: booking.id,
          statusId,
          message: error.message,
        });
      }
    }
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
  getDoctorScheduleForDate,
  getListPatientForDoctor,
  updateDoctorBookingStatus,
};
