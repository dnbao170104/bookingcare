const db = require("../models");
const commissionService = require("./commissionService");

const invalid = (message) => ({ errCode: 1, message });

const normalizePrescriptions = (items) => {
  if (!Array.isArray(items) || items.length === 0) return null;
  const normalized = items.map((item) => ({
    medicineName: String(item?.medicineName || "").trim(),
    usage: String(item?.usage || "").trim(),
    quantity: Number(item?.quantity),
  }));
  if (
    normalized.some(
      (item) =>
        !item.medicineName ||
        item.medicineName.length > 255 ||
        !item.usage ||
        item.usage.length > 255 ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1,
    )
  ) {
    return null;
  }
  return normalized;
};

const completeDoctorVisit = async (
  bookingId,
  payload = {},
  actor = {},
  lang = "vi",
) => {
  const id = Number(bookingId || payload.bookingId);
  if (!Number.isInteger(id) || id < 1) {
    return invalid(lang === "en" ? "Invalid bookingId" : "Mã lịch hẹn không hợp lệ");
  }

  const description = String(payload.description || "").trim();
  const prescriptions = normalizePrescriptions(payload.prescriptions);
  if (!description) {
    return invalid(
      lang === "en"
        ? "Clinical notes are required"
        : "Vui lòng nhập chẩn đoán hoặc ghi chú khám",
    );
  }
  if (!prescriptions) {
    return invalid(
      lang === "en"
        ? "Add at least one valid prescription item"
        : "Vui lòng thêm ít nhất một thuốc hợp lệ vào toa",
    );
  }

  let files = payload.files ?? null;
  if (Array.isArray(files)) files = JSON.stringify(files);
  if (files !== null) files = String(files);
  if (files && files.length > 1_000_000) {
    return invalid(lang === "en" ? "Clinical files are too large" : "Tệp đính kèm quá lớn");
  }

  const transaction = await db.sequelize.transaction();
  try {
    const booking = await db.Booking.findByPk(id, {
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

    if (
      actor.roleId !== "R1" &&
      (actor.roleId !== "R2" || Number(booking.doctorId) !== Number(actor.id))
    ) {
      await transaction.rollback();
      return {
        errCode: 3,
        message: lang === "en" ? "Forbidden" : "Bạn không có quyền cập nhật lịch hẹn này",
      };
    }
    if (booking.statusId !== "S2" && booking.statusId !== "S3") {
      await transaction.rollback();
      return {
        errCode: 4,
        message:
          lang === "en"
            ? "Only confirmed bookings can be completed"
            : "Chỉ có thể hoàn tất lịch hẹn đã xác nhận",
      };
    }

    const finance = await commissionService.createCompletionFinance(
      booking,
      transaction,
      payload.commissionRate,
      lang,
    );
    if (finance.errCode) {
      await transaction.rollback();
      return finance;
    }

    const [history, historyCreated] = await db.History.findOrCreate({
      where: { bookingId: booking.id },
      defaults: {
        bookingId: booking.id,
        patientId: booking.patientId,
        doctorId: booking.doctorId,
        description,
        files,
      },
      transaction,
    });
    if (!historyCreated) {
      await history.update({ description, files }, { transaction });
    }

    await db.Prescription.destroy({
      where: { bookingId: booking.id },
      transaction,
    });
    const savedPrescriptions = await db.Prescription.bulkCreate(
      prescriptions.map((item) => ({
        ...item,
        bookingId: booking.id,
        patientId: booking.patientId,
        doctorId: booking.doctorId,
      })),
      { transaction },
    );

    if (booking.statusId !== "S3") {
      await booking.update({ statusId: "S3" }, { transaction });
    }
    await transaction.commit();

    return {
      errCode: 0,
      message:
        lang === "en"
          ? "Visit completed and clinical records saved"
          : "Đã hoàn tất khám, lưu bệnh sử và toa thuốc",
      data: {
        booking: booking.get({ plain: true }),
        history: history.get({ plain: true }),
        prescriptions: savedPrescriptions.map((item) => item.get({ plain: true })),
        invoice: finance.invoice.get({ plain: true }),
        commission: finance.commission.get({ plain: true }),
      },
    };
  } catch (error) {
    if (!transaction.finished) await transaction.rollback();
    throw error;
  }
};

const getDoctorClinicalRecord = async (bookingId, actor = {}, lang = "vi") => {
  const id = Number(bookingId);
  const booking = await db.Booking.findByPk(id);
  if (!booking) {
    return {
      errCode: 2,
      message: lang === "en" ? "Booking not found" : "Không tìm thấy lịch hẹn",
    };
  }
  if (
    actor.roleId !== "R1" &&
    (actor.roleId !== "R2" || Number(booking.doctorId) !== Number(actor.id))
  ) {
    return { errCode: 3, message: lang === "en" ? "Forbidden" : "Không có quyền truy cập" };
  }
  const [history, prescriptions] = await Promise.all([
    db.History.findOne({ where: { bookingId: id }, raw: true }),
    db.Prescription.findAll({
      where: { bookingId: id },
      order: [["id", "ASC"]],
      raw: true,
    }),
  ]);
  return { errCode: 0, data: { booking: booking.get({ plain: true }), history, prescriptions } };
};

const getPatientMedicalRecords = async (patientId) => {
  const histories = await db.History.findAll({
    where: { patientId: Number(patientId) },
    include: [
      {
        model: db.Booking,
        as: "bookingHistoryData",
        required: false,
        attributes: ["id", "date", "timeType", "statusId"],
      },
      {
        model: db.User,
        as: "doctorHistoryData",
        required: false,
        attributes: ["id", "firstName", "lastName"],
      },
    ],
    order: [["createdAt", "DESC"]],
  });
  const prescriptions = await db.Prescription.findAll({
    where: { patientId: Number(patientId) },
    order: [["createdAt", "DESC"]],
    raw: true,
  });
  const prescriptionsByBooking = new Map();
  prescriptions.forEach((item) => {
    const items = prescriptionsByBooking.get(item.bookingId) || [];
    items.push(item);
    prescriptionsByBooking.set(item.bookingId, items);
  });
  return {
    errCode: 0,
    data: histories.map((history) => {
      const item = history.get({ plain: true });
      return {
        ...item,
        prescriptions: prescriptionsByBooking.get(item.bookingId) || [],
      };
    }),
  };
};

module.exports = {
  completeDoctorVisit,
  getDoctorClinicalRecord,
  getPatientMedicalRecords,
};
